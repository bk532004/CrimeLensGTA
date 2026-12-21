import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {DatabaseSync} from 'node:sqlite'
import {createCrimeDataset} from '../src/publicData.ts'
import {analyse} from '../src/publicAnalysis.ts'
import {validatePlan, planToRequest, offenceCode} from '../src/aiPlan.ts'
import {buildAnalysisFiguresCsv,buildAnalysisEvidenceCsv} from '../src/csvExport.ts'
import {handleRequest,MODEL} from '../worker/handler.mjs'
import {initQuota,reserveQuota,LIMITS} from '../worker/quota.mjs'
import catalog from '../worker/offence-catalog.json' with {type:'json'}
const dataset = createCrimeDataset(JSON.parse(readFileSync(new URL('../public/crime_data.json',import.meta.url),'utf8')))
const valid = {status:'ready',mode:'trend',offence_codes:['220'],services:['Peel'],start_year:2015,end_year:2025,clarification_code:'none'}
const secret = 'test-only-not-a-real-secret-987654'
const origin = 'https://bk532004.github.io'
const env = {OPENAI_API_KEY:'test-key',DEMO_ACCESS_CODE:secret,QUOTA:{
  idFromName:()=>123,get:()=>({fetch:async()=>Response.json({ok:true})})
}}
const body = {question:'How did vehicle theft change in Peel from 2015 to 2025?',access_code:secret,context:{year:2025,offence_code:'0',services:['Durham','Halton','Peel','Toronto','York']}}
const req=(data=body,customOrigin=origin)=>new Request('https://mock.example/analyse-question',{method:'POST',headers:{Origin:customOrigin,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1'},body:JSON.stringify(data)})
const reply=(plan=valid)=>Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(plan)}]}]})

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
test('worker requests only a bounded structured plan and never sends the demo code',async()=>{
  let calls=0
  const res=await handleRequest(req(),env,async(url,options)=>{
    calls++
    assert.equal(url,'https://api.openai.com/v1/responses')
    assert(!options.body.includes(secret))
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
test('bad access, origin, context, long question, quota, missing secrets fail before API call',async()=>{
  const never=()=>assert.fail('Paid call should not occur')
  const cases=[
    [req({...body,access_code:'wrong'}),env,401],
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
test('SQLite quota persists and enforces visitor/day/lifetime caps atomically',()=>{
  const db=new DatabaseSync(':memory:')
  const storage={sql:{exec:(sql,...args)=>{
    const st=db.prepare(sql)
    return sql.startsWith('SELECT')?st.all(...args):(st.run(...args),[])
  }},transactionSync(fn){db.exec('BEGIN');try{const v=fn();db.exec('COMMIT');return v}catch(e){db.exec('ROLLBACK');throw e}}}
  initQuota(storage)
  const day='2026-12-20'
  for(let i=0;i<LIMITS.visitorDaily;i++) assert(reserveQuota(storage,day,'a'))
  assert(!reserveQuota(storage,day,'a'))
  for(let i=LIMITS.visitorDaily;i<LIMITS.daily;i++) assert(reserveQuota(storage,day,'visitor'+i))
  assert(!reserveQuota(storage,day,'new'))
  initQuota(storage)
  for(let i=LIMITS.daily;i<LIMITS.lifetime;i++) assert(reserveQuota(storage,'next-day-'+i,'new'))
  assert(!reserveQuota(storage,'future-day','new'))
  assert.equal(db.prepare("SELECT count FROM counters WHERE id='lifetime'").get().count,LIMITS.lifetime)
  db.close()
})
