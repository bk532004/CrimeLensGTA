// Run once from the existing public-edition root with Node 24.
// Only modify authentication and quota reservation in the existing Worker;
// keep the working model, payload, response handling and deployment settings.
import {readFileSync, writeFileSync, existsSync} from 'node:fs'
const path = 'worker/handler.mjs'
let code = readFileSync(path,'utf8')
if (code.includes("import { verifyTurnstile } from './turnstile.mjs'")) {
  console.log('Public AI authentication already installed. No changes made.')
  process.exit(0)
}
function replaceOnce(pattern, text) {
  const matches = code.match(new RegExp(pattern.source, pattern.flags.replace('g','')+'g'))
  if (!matches || matches.length !== 1) throw Error('Expected Worker code not found exactly once: '+pattern.source+'. No handler changes written.')
  code = code.replace(pattern, () => text)
}
replaceOnce(/async function equalSecret\(a,b\) \{[\s\S]*?\n\}/, '')
replaceOnce(/export async function handleRequest\(req, env, upstreamFetch = fetch\)/,
  'export async function handleRequest(req, env, upstreamFetch = fetch, verificationFetch = fetch)')
replaceOnce(/  if \(!env\.OPENAI_API_KEY \|\|[^\n]*return response\(\{error:'AI demo unavailable'\},503,origin\)/,
  "  if (!env.OPENAI_API_KEY || typeof env.TURNSTILE_SECRET_KEY !== 'string' || !env.TURNSTILE_SECRET_KEY.trim() || typeof env.DEMO_ACCESS_CODE !== 'string' || env.DEMO_ACCESS_CODE.length < 16 || env.DEMO_ACCESS_CODE.length > 128 || !env.QUOTA) return response({error:'AI demo unavailable'},503,origin)")
replaceOnce(/    if \(!body \|\| typeof body\.access_code !== 'string' \|\| body\.access_code\.length > 128\) throw Error\(\)/,
  "    if (!body || typeof body.turnstile_token !== 'string' || !body.turnstile_token.trim() || body.turnstile_token.length > 2048) throw Error()")
replaceOnce(/  if \(!await equalSecret\(body\.access_code,env\.DEMO_ACCESS_CODE\)\) return response\(\{error:'Invalid access code'\},401,origin\)/,
  "  try {\n    if (!await verifyTurnstile(body.turnstile_token,env.TURNSTILE_SECRET_KEY,origin,verificationFetch)) return response({error:'Verification rejected'},403,origin)\n  } catch { return response({error:'Verification unavailable'},503,origin) }")
replaceOnce(/    const reservation = await ledger\.fetch\('https:\/\/quota\.internal\/reserve',\{method:'POST',body:JSON\.stringify\(\{day,visitor\}\)\}\)/,
  "    const tokenHash = Array.from(await digest(body.turnstile_token), b=>b.toString(16).padStart(2,'0')).join('')\n    const reservation = await ledger.fetch('https://quota.internal/reserve',{method:'POST',body:JSON.stringify({day,visitor,tokenHash})})")
code = "import { verifyTurnstile } from './turnstile.mjs'\n"+code
if (code.includes('body.access_code') || code.includes('equalSecret(')) throw Error('Old access-code logic is still present. No handler changes written.')
if (!existsSync('worker/turnstile.mjs')) throw Error('Missing worker/turnstile.mjs; extract the patch first.')
writeFileSync(path, code)
console.log('Installed public Turnstile authentication; existing OpenAI payload and model retained.')
