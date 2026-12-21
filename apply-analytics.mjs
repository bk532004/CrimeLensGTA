// Run in the public-edition project root, before creating the remote database.
// Preserve the actual working OpenAI model/payload AND all existing security logic.
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
const handlerPath='worker/handler.mjs'
const indexPath='worker/index.mjs'
let handler=readFileSync(handlerPath,'utf8')
let index=readFileSync(indexPath,'utf8')
const installed=handler.includes("import { beginAnalytics, finishAnalytics } from './analytics.mjs'")
if (installed && index.includes('purgeExpiredQuestions(env)')) {
  console.log('Analytics integration already installed.')
  process.exit(0)
}
if (installed) throw Error('Partial analytics integration detected; no files changed.')
function once(s, marker, replacement) {
  const pos=s.indexOf(marker)
  if(pos<0 || s.indexOf(marker,pos+marker.length)>=0) throw Error('Unrecognized or duplicate code marker: '+marker+'; no source modifications written.')
  return s.slice(0,pos)+replacement+s.slice(pos+marker.length)
}
if (!existsSync('worker/analytics.mjs') || !existsSync('worker/analytics-schema.sql')) throw Error('Extract analytics patch first.')
// Normalize CRLF for exact marker checks on Windows.
handler=handler.replace(/\r\n/g,'\n')
index=index.replace(/\r\n/g,'\n')
handler=once(handler,'export async function handleRequest(req, env, upstreamFetch = fetch, verificationFetch = fetch) {',
  'export async function handleRequest(req, env, upstreamFetch = fetch, verificationFetch = fetch) {\n  let event = null, usage = null, upstreamStatus = null\n  async function serve() {')
handler=once(handler,"    if (!reservation.ok) return response({error:'AI demo unavailable'},503,origin)",
  "    if (!reservation.ok) return response({error:'AI demo unavailable'},503,origin)\n    event = await beginAnalytics(env, body)")
handler=once(handler,"    if (!upstream.ok) return response({error:'AI demo unavailable'},502,origin)",
  "    upstreamStatus = upstream.status\n    if (!upstream.ok) return response({error:'AI demo unavailable'},502,origin)")
handler=once(handler,'    const data = await upstream.json()',
  '    const data = await upstream.json()\n    usage = data?.usage')
if (!handler.trimEnd().endsWith("} catch { return response({error:'AI demo unavailable'},503,origin) }\n}")) throw Error('Unrecognized end of handler; no source modifications written.')
handler=handler.trimEnd().slice(0,-1)+"  }\n  const result = await serve()\n  await finishAnalytics(event, result, usage, upstreamStatus)\n  return result\n}\n"
handler="import { beginAnalytics, finishAnalytics } from './analytics.mjs'\n"+handler
index=once(index,'export default {fetch(request,env) {return handleRequest(request,env)}}',
  "export default {\n  fetch(request,env) {return handleRequest(request,env)},\n  async scheduled(_event,env,_ctx) {await purgeExpiredQuestions(env)}\n}")
index="import { purgeExpiredQuestions } from './analytics.mjs'\n"+index
writeFileSync(handlerPath,handler)
writeFileSync(indexPath,index)
console.log('Analytics integration installed. Existing OpenAI and quota logic retained.')
