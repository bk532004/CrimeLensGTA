import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {handleRequest} from '../worker/handler.mjs'
import {purgeExpiredQuestions} from '../worker/analytics.mjs'

const schema=readFileSync(new URL('../worker/analytics-schema.sql',import.meta.url),'utf8')
const plan={status:'ready',mode:'trend',offence_codes:['220'],services:['Peel'],start_year:2015,end_year:2025,clarification_code:'none'}
const token='mock-turnstile-token'
const question='How did vehicle theft rates change in Peel from 2015 to 2025?'
const context={year:2025,offence_code:'0',services:['Toronto']}
const base={question,turnstile_token:token,context}
const req=(data=base, origin='https://bk532004.github.io')=>new Request('https://mock.example/analyse-question',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1'},body:JSON.stringify(data)})
const verify=async()=>Response.json({success:true,hostname:'bk532004.github.io',action:'crime_question'})
function reply(p=plan) {
  return Response.json({status:'completed',usage:{input_tokens:1200,output_tokens:200},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(p)}]}]})
}
function setup(t) {
  const db=new DatabaseSync(':memory:')
  db.exec(schema)
  t.after(()=>db.close())
  const ANALYTICS={prepare(sql){return {bind(...args){return {async run(){db.prepare(sql).run(...args);return {success:true}}}}}}}
  const env={ANALYTICS,OPENAI_API_KEY:'mock-api-key',DEMO_ACCESS_CODE:'mock-internal-hmac-secret-987654',TURNSTILE_SECRET_KEY:'mock-verification-secret',QUOTA:{
    idFromName:()=>123,get:()=>({fetch:async()=>Response.json({ok:true})})
  }}
  const rows=()=>db.prepare('SELECT * FROM ai_requests ORDER BY rowid').all()
  return {db,env,rows}
}
test('accepted request records outcome, scope and token counts without opt-in text or identity',async t=>{
  const {env,rows}=setup(t)
  const response=await handleRequest(req(),env,async(url,options)=>{
    assert.deepEqual(JSON.parse(JSON.parse(options.body).input),{question,context})
    assert.equal(rows()[0].outcome,'pending')
    assert.equal(rows()[0].question_text,null)
    return reply()
  },verify)
  assert.equal(response.status,200)
  assert.deepEqual((await response.json()).plan,plan)
  assert.equal(rows().length,1)
  const r=rows()[0]
  assert.equal(r.outcome,'ready')
  assert.equal(r.http_status,200)
  assert.equal(r.upstream_status,200)
  assert.equal(r.input_tokens,1200)
  assert.equal(r.output_tokens,200)
  assert.equal(r.question_text,null)
  assert.equal(r.mode,'trend')
  assert.equal(r.offence_codes,'["220"]')
  assert.equal(r.police_services,'["Peel"]')
  assert.equal(r.start_year,2015)
  assert.equal(r.end_year,2025)
  assert(r.created_utc.endsWith('Z'))
  for (const forbidden of ['192.0.2.1',token,env.OPENAI_API_KEY,env.DEMO_ACCESS_CODE,env.TURNSTILE_SECRET_KEY,question]) assert(!JSON.stringify(r).includes(forbidden))
})
test('only explicit boolean opt-in can retain an eligible successful question',async t=>{
  const {env,rows}=setup(t)
  for (const consent of [true,false,'true',null]) {
    const response=await handleRequest(req({...base,analytics_consent:consent}),env,async(url,options)=>{
      assert(!options.body.includes('analytics_consent'))
      assert.deepEqual(JSON.parse(JSON.parse(options.body).input),{question,context})
      return reply()
    },verify)
    assert.equal(response.status,200)
  }
  assert.deepEqual(rows().map(r=>r.question_text),[question,null,null,null])
})
test('opted-in text containing obvious contact details is excluded',async t=>{
  const {env,rows}=setup(t)
  for(const text of ['Vehicle theft in Peel; email example@example.com','Call 416-555-1234 about crime','Check https://example.com','password: abc']) {
    assert.equal((await handleRequest(req({...base,question:text,analytics_consent:true}),env,async()=>reply(),verify)).status,200)
  }
  assert(rows().every(r=>r.question_text===null))
})
test('clarification, unsupported, failed and malformed responses logged without question text',async t=>{
  const {env,rows}=setup(t)
  for (const mode of ['clarification','unsupported']) {
    const res=await handleRequest(req({...base,analytics_consent:true}),env,async()=>reply({...plan,status:mode,clarification_code:mode==='clarification'?'year':'unsupported'}),verify)
    assert.equal(res.status,200)
  }
  assert.equal((await handleRequest(req(base),env,async()=>new Response(null,{status:429}),verify)).status,502)
  assert.equal((await handleRequest(req(base),env,async()=>reply({...plan,offence_codes:['INVALID']}),verify)).status,503)
  assert.deepEqual(rows().map(r=>r.outcome),['clarification','unsupported','error','error'])
  assert.equal(rows()[0].clarification_code,'year')
  assert.equal(rows()[2].upstream_status,429)
  assert(rows().every(r=>r.question_text===null))
})
test('invalid verification, forbidden origin or quota rejection never creates request analytics',async t=>{
  const {env,rows}=setup(t)
  const never=()=>assert.fail('Should not incur paid call')
  assert.equal((await handleRequest(req(base),env,never,async()=>Response.json({success:false}))).status,403)
  assert.equal((await handleRequest(req(base,'https://wrong.example'),env,never,verify)).status,403)
  const full={...env,QUOTA:{idFromName:()=>123,get:()=>({fetch:async()=>new Response(null,{status:429})})}}
  assert.equal((await handleRequest(req(base),full,never,verify)).status,429)
  assert.equal(rows().length,0)
})
test('private D1 logging errors do not disrupt AI interpretation',async t=>{
  const {env}=setup(t)
  const broken={...env,ANALYTICS:{prepare(){throw Error('offline')}}}
  assert.equal((await handleRequest(req(base),broken,async()=>reply(),verify)).status,200)
  assert.equal((await handleRequest(req(base),{...env,ANALYTICS:null},async()=>reply(),verify)).status,200)
})
test('retention cleanup clears only expired optional text, retaining structured metrics',async t=>{
  const {env,db,rows}=setup(t)
  await handleRequest(req({...base,analytics_consent:true}),env,async()=>reply(),verify)
  await handleRequest(req({...base,analytics_consent:true}),env,async()=>reply(),verify)
  const now=Date.now(), day=86400000
  db.prepare('UPDATE ai_requests SET created_utc=? WHERE request_id=?').run(new Date(now-31*day).toISOString(),rows()[0].request_id)
  db.prepare('UPDATE ai_requests SET created_utc=? WHERE request_id=?').run(new Date(now-29*day).toISOString(),rows()[1].request_id)
  await purgeExpiredQuestions(env,now)
  assert.equal(rows().length,2)
  assert.equal(rows()[0].question_text,null)
  assert.equal(rows()[1].question_text,question)
  assert(rows().every(r=>r.outcome==='ready'&&r.offence_codes==='["220"]'))
})
