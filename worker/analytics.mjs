// Private D1 analytics. No public read route, credentials, IP addresses,
// verification tokens, hashes of visitor identities, or raw model output.
const RETENTION_MS = 30 * 24 * 60 * 60 * 1000
const outcomes = new Set(['ready','clarification','unsupported'])
function safeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000_000 ? value : null
}
// A conservative extra safeguard; this is not a guarantee of anonymization.
// Retain text only for an explicitly opted-in, validated ready plan.
function permittedQuestion(question) {
  if (typeof question !== 'string' || question.length > 500 || !question.trim()) return null
  if (/[\u0000-\u001f\u007f]/.test(question) ||
      /@|https?:\/\/|www\.|(?:\d[\s().+-]*){7,}|\b(?:sk-|api[ _-]?key|password|social insurance|sin number|email address|phone number|home address)\b/i.test(question)) return null
  return question.trim()
}
export async function beginAnalytics(env, body) {
  if (!env.ANALYTICS) return null
  const started = Date.now()
  const entry = {
    id: crypto.randomUUID(),
    started,
    question: body.analytics_consent === true ? permittedQuestion(body.question) : null,
    db: env.ANALYTICS,
  }
  try {
    const r = await entry.db.prepare(
      "INSERT INTO ai_requests (request_id,created_utc,outcome) VALUES (?,?,'pending')"
    ).bind(entry.id,new Date(started).toISOString()).run()
    if (r?.success === false) throw Error('D1 write failed')
    return entry
  } catch {
    console.warn('CRIMELENS ANALYTICS: request record unavailable')
    return null
  }
}

export async function finishAnalytics(entry, result, usage, upstreamStatus) {
  if (!entry) return
  try {
    // The only payload inspected here is our own bounded response,
    // whose plan has already passed the existing plan validation.
    const response = result?.ok ? await result.clone().json() : null
    const plan = response?.plan
    const outcome = outcomes.has(plan?.status) ? plan.status : 'error'
    const ready = outcome === 'ready'
    const r = await entry.db.prepare(
      "UPDATE ai_requests SET outcome=?,http_status=?,upstream_status=?,elapsed_ms=?,input_tokens=?,output_tokens=?,mode=?,offence_codes=?,police_services=?,start_year=?,end_year=?,clarification_code=?,question_text=? WHERE request_id=?"
    ).bind(
      outcome, safeInteger(result?.status), safeInteger(upstreamStatus),
      safeInteger(Date.now()-entry.started), safeInteger(usage?.input_tokens), safeInteger(usage?.output_tokens),
      ready ? plan.mode : null,
      ready ? JSON.stringify(plan.offence_codes) : null,
      ready ? JSON.stringify(plan.services) : null,
      ready ? plan.start_year : null, ready ? plan.end_year : null,
      outcome === 'clarification' || outcome === 'unsupported' ? plan.clarification_code : null,
      ready ? entry.question : null, entry.id
    ).run()
    if (r?.success === false) throw Error('D1 update failed')
  } catch {
    console.warn('CRIMELENS ANALYTICS: result record unavailable')
  }
}

export async function purgeExpiredQuestions(env, now=Date.now()) {
  if (!env.ANALYTICS) return
  // Keep the structured request metrics; clear only opted-in text.
  const cutoff = new Date(now-RETENTION_MS).toISOString()
  const r = await env.ANALYTICS.prepare(
    'UPDATE ai_requests SET question_text=NULL WHERE question_text IS NOT NULL AND created_utc<=?'
  ).bind(cutoff).run()
  if (r?.success === false) throw Error('Analytics retention cleanup failed')
}
