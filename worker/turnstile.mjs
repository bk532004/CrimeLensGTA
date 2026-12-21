export const TURNSTILE_ACTION = 'crime_question'
export async function verifyTurnstile(token, secret, origin, verificationFetch = fetch) {
  const res = await verificationFetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: {'Content-Type':'application/x-www-form-urlencoded'},
    body: new URLSearchParams({secret, response:token}),
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw Error('Verification unavailable')
  const result = await res.json()
  return result?.success === true &&
    result.hostname === new URL(origin).hostname &&
    result.action === TURNSTILE_ACTION
}
