import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {DatabaseSync} from 'node:sqlite'
import {createCrimeDataset} from '../src/publicData.ts'
import {analyse} from '../src/publicAnalysis.ts'
import {validatePlan, planToRequest, offenceCode} from '../src/aiPlan.ts'
import {buildAnalysisFiguresCsv,buildAnalysisEvidenceCsv} from '../src/csvExport.ts'
import {handleRequest as handle,MODEL} from '../worker/handler.mjs'
import {initQuota,reserveQuota,LIMITS} from '../worker/quota.mjs'
import catalog from '../worker/offence-catalog.json' with {type:'json'}
const dataset = createCrimeDataset(JSON.parse(readFileSync(new URL('../public/crime_data.json',import.meta.url),'utf8')))
const valid = {status:'ready',mode:'trend',offence_codes:['220'],services:['Peel'],start_year:2015,end_year:2025,clarification_code:'none'}
const secret = 'test-only-not-a-real-secret-987654'
const origin = 'https://bk532004.github.io'
const turnstileSecret = 'mock-turnstile-secret'
const token = 'mock-verification-token'
const env = {OPENAI_API_KEY:'test-key',DEMO_ACCESS_CODE:secret,TURNSTILE_SECRET_KEY:turnstileSecret,QUOTA:{
  idFromName:()=>123,get:()=>({fetch:async()=>Response.json({ok:true})})
}}
const body = {question:'How did vehicle theft change in Peel from 2015 to 2025?',turnstile_token:token,context:{year:2025,offence_code:'0',services:['Durham','Halton','Peel','Toronto','York']}}
const req=(data=body,customOrigin=origin)=>new Request('https://mock.example/analyse-question',{method:'POST',headers:{Origin:customOrigin,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1'},body:JSON.stringify(data)})
const reply=(plan=valid)=>Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(plan)}]}]})

const verify = async (url, options) => {
  assert.equal(url,'https://challenges.cloudflare.com/turnstile/v0/siteverify')
  assert.equal(options.body.get('secret'),turnstileSecret)
  assert.equal(options.body.get('response'),token)
  return Response.json({success:true,hostname:'bk532004.github.io',action:'crime_question'})
}
const handleRequest = (request,e,upstream=async()=>reply(),verifier=verify) => handle(request,e,upstream,verifier)

test('worker catalogue matches snapshot, without duplicate codes',()=>{
  assert.deepEqual([...catalog].sort(),[...dataset.metadata.violations].sort())
  assert.equal(new Set(catalog.map(offenceCode)).size,312)
})
test('plan validation rejects wrong codes, duplicated codes, wrong years and services',()=>{
  for(const change of [{offence_codes:['unknown']},{offence_codes:['220','220']},{services:['Caledon']},{start_year:2010},{end_year:2026},{mode:'highest'},{services:[]},{clarification_code:'year'}]) assert.throws(()=>validatePlan({...valid,...change},catalog))
  const accepted=planToRequest(valid,catalog)
  const result=analyse(dataset,accepted)
  assert.equal(result.facts[0].cumulative_change_pct,152.07)
  assert.equal(result.records.length,11)
  assert.throws(()=>planToRequest({...valid,status:'unsupported',clarification_code:'unsupported'},catalog))
})
test('both CSV downloads preserve actual result scope and amounts',()=>{
  const r=analyse(dataset,planToRequest(valid,catalog))
  const figures=buildAnalysisFiguresCsv(r)
  const records=buildAnalysisEvidenceCsv(r)
  assert(figures.startsWith('\uFEFF'))
  assert(figures.includes('137.3,346.09,152.07,5338,-25.3'))
  assert.equal(figures.trim().split('\r\n').length,2)
  assert.equal(records.trim().split('\r\n').length,12)
  assert(records.includes('2025,"35041","Peel","220"'))
  assert(!records.includes('"Toronto"'))
  const compare=analyse(dataset,planToRequest({...valid,mode:'compare',offence_codes:['220','2160'],services:['Toronto'],start_year:2025},catalog))
  assert.equal(buildAnalysisFiguresCsv(compare).trim().split('\r\n').length,3)
  assert.equal(buildAnalysisEvidenceCsv(compare).trim().split('\r\n').length,3)
  const rows=[...dataset.byOffence.values()].flat()
  const missing=rows.find(row=>row.crime_rate===null)
  const zero=rows.find(row=>row.crime_rate===0&&row.total_incidents===0)
  assert(buildAnalysisEvidenceCsv({...compare,records:[missing]}).includes(',,,'))
  assert(buildAnalysisEvidenceCsv({...compare,records:[zero]}).includes(',0,0,'))
})
test('worker requests only a bounded structured plan and never sends verification credentials',async()=>{
  let calls=0
  const res=await handleRequest(req(),env,async(url,options)=>{
    calls++
    assert.equal(url,'https://api.openai.com/v1/responses')
    assert(!options.body.includes(secret))
    assert(!options.body.includes(turnstileSecret))
    assert(!options.body.includes(token))
    assert(!options.body.includes('5338'))
    const p=JSON.parse(options.body)
    assert.equal(p.model,MODEL)
    assert.equal(p.store,false)
    assert.equal(p.max_output_tokens,700)
    assert.equal(p.text.format.strict,true)
    assert(!p.tools)
    assert.deepEqual(JSON.parse(p.input),{question:body.question,context:body.context})
    return reply()
  })
  assert.equal(res.status,200)
  assert.equal(calls,1)
  assert.deepEqual((await res.json()).plan,valid)
})
test('missing token, bad origin, context, long question, quota, missing secrets fail before API call',async()=>{
  const never=()=>assert.fail('Paid call should not occur')
  const cases=[
    [req({...body,turnstile_token:undefined,access_code:secret}),env,400],
    [req({...body,turnstile_token:'x'.repeat(2049)}),env,400],
    [req(),{...env,TURNSTILE_SECRET_KEY:''},503],
    [req(body,'https://wrong.example'),env,403],
    [req({...body,question:'x'.repeat(501)}),env,400],
    [req({...body,context:{...body.context,year:2010}}),env,400],
    [req({...body,other:'x'.repeat(5000)}),env,400],
    [req(),{...env,OPENAI_API_KEY:''},503],
    [req(),{...env,QUOTA:{idFromName:()=>123,get:()=>({fetch:async()=>new Response(null,{status:429})})}},429],
    [req(),{...env,QUOTA:{idFromName:()=>123,get:()=>({fetch:async()=>{throw Error()}})}},503]
  ]
  for(const [request,e,expected] of cases) assert.equal((await handleRequest(request,e,never)).status,expected)
})
test('invalid, expired, wrong-host, wrong-action and failed verification cannot reserve quota or spend',async()=>{
  let quota=0, paid=0
  const guarded={...env,QUOTA:{idFromName:()=>123,get:()=>({fetch:async()=>{quota++;return Response.json({ok:true})}})}}
  const upstream=async()=>{paid++;return reply()}
  for (const result of [
    {success:false,'error-codes':['timeout-or-duplicate']},
    {success:true,hostname:'other.example',action:'crime_question'},
    {success:true,hostname:'bk532004.github.io',action:'other'},
    {success:true,hostname:'bk532004.github.io'},
    {success:'true',hostname:'bk532004.github.io',action:'crime_question'},
  ]) assert.equal((await handleRequest(req(),guarded,upstream,async()=>Response.json(result))).status,403)
  assert.equal((await handleRequest(req(),guarded,upstream,async()=>new Response(null,{status:500}))).status,503)
  assert.equal((await handleRequest(req(),guarded,upstream,async()=>{throw Error()})).status,503)
  assert.equal(quota,0)
  assert.equal(paid,0)
})
test('verified token reservation carries only a hash; replay rejection stops a second paid call',async()=>{
  const redeemed = new Set()
  let paid=0
  const guarded={...env,QUOTA:{idFromName:name=>{assert.equal(name,'crimelens-v1');return 123},get:()=>({fetch:async(url,options)=>{
    const v=JSON.parse(options.body)
    assert.match(v.tokenHash,/^[a-f0-9]{64}$/)
    assert.match(v.visitor,/^[a-f0-9]{64}$/)
    assert(!options.body.includes(token))
    if(redeemed.has(v.tokenHash)) return new Response(null,{status:429})
    redeemed.add(v.tokenHash)
    return Response.json({ok:true})
  }})}}
  const upstream=async()=>{paid++;return reply()}
  assert.equal((await handleRequest(req(),guarded,upstream)).status,200)
  assert.equal((await handleRequest(req(),guarded,upstream)).status,429)
  assert.equal(paid,1)
})
test('worker rejects malformed, incomplete and refused model output; clarification contains no generated prose',async()=>{
  const bad=await handleRequest(req(),env,async()=>reply({...valid,offence_codes:['999999']}))
  assert.equal(bad.status,503)
  assert.equal((await handleRequest(req(),env,async()=>Response.json({status:'incomplete'}))).status,502)
  assert.equal((await handleRequest(req(),env,async()=>Response.json({status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'no'}]}]}))).status,502)
  const ask=await handleRequest(req(),env,async()=>reply({...valid,status:'clarification',clarification_code:'year',text:'not included'}))
  assert.equal(ask.status,200)
  const plan=(await ask.json()).plan
  assert.deepEqual(plan.offence_codes,[])
  assert(!('text' in plan))
})
test('SQLite quota permits unlimited daily attempts and atomically enforces lifetime and replay caps',()=>{
  const db=new DatabaseSync(':memory:')
  const storage={sql:{exec:(sql,...args)=>{
    const st=db.prepare(sql)
    return sql.startsWith('SELECT')?st.all(...args):(st.run(...args),[])
  }},transactionSync(fn){db.exec('BEGIN');try{const v=fn();db.exec('COMMIT');return v}catch(e){db.exec('ROLLBACK');throw e}}}
  initQuota(storage)
  const day='2026-12-20'
  assert.equal(LIMITS.visitorDaily, Infinity)
  assert.equal(LIMITS.daily, Infinity)
  assert.equal(LIMITS.lifetime, 300)
  // A single visitor on a single day may exceed BOTH former caps.
  for(let i=0;i<40;i++) assert(reserveQuota(storage,day,'a','token'+i))
  assert.equal(db.prepare("SELECT count FROM counters WHERE id=?").get('day:'+day).count,40)
  assert.equal(db.prepare("SELECT count FROM counters WHERE id=?").get('visitor:'+day+':a').count,40)
  // Replayed token cannot reserve another paid attempt, even from another visitor.
  assert(!reserveQuota(storage,day,'another','token0'))
  initQuota(storage)
  // Reinitializing storage must NOT reset the existing lifetime counter.
  for(let i=40;i<LIMITS.lifetime;i++) assert(reserveQuota(storage,day,'a','token'+i))
  assert(!reserveQuota(storage,day,'a','new-token'))
  assert(!reserveQuota(storage,'future-day','new','future-token'))
  assert.equal(db.prepare("SELECT count FROM counters WHERE id='lifetime'").get().count,LIMITS.lifetime)
  db.close()
})
