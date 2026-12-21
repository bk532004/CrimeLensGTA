import { purgeExpiredQuestions } from './analytics.mjs'
import { DurableObject } from 'cloudflare:workers'
import { initQuota, reserveQuota } from './quota.mjs'
import { handleRequest } from './handler.mjs'
export class QuotaLedger extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    initQuota(ctx.storage)
  }
  async fetch(req) {
    if (req.method !== 'POST' || new URL(req.url).pathname !== '/reserve') return new Response(null,{status:404})
    const {day,visitor,tokenHash} = await req.json()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^[a-f0-9]{64}$/.test(visitor) || !/^[a-f0-9]{64}$/.test(tokenHash)) return new Response(null,{status:400})
    const ok = reserveQuota(this.ctx.storage,day,visitor,tokenHash)
    return Response.json({ok},{status:ok?200:429})
  }
}
export default {
  fetch(request,env) {return handleRequest(request,env)},
  async scheduled(_event,env,_ctx) {await purgeExpiredQuestions(env)}
}
