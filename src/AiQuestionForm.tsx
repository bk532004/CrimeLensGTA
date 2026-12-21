import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Brain, Send } from 'lucide-react'
import { CLARIFICATIONS, QUESTION_LIMIT, offenceCode, planToRequest, validatePlan } from './aiPlan'
import { MODES, type AnalysisRequest } from './publicAnalysis'

type Props = {
  year: number
  violation: string
  selectedService?: string
  offences: string[]
  ready: boolean
  onApply: (value: AnalysisRequest, question: string) => void
}

type TurnstileApi = {
  ready: (callback: () => void) => void
  render: (container: HTMLElement, options: {
    sitekey: string
    action: string
    size: 'compact'
    callback: (token: string) => void
    'expired-callback': () => void
    'error-callback': () => void
  }) => string
  reset: (id: string) => void
  remove: (id: string) => void
}
const turnstileApi = () => (window as Window & { turnstile?: TurnstileApi }).turnstile
let scriptPromise: Promise<TurnstileApi> | undefined
function loadTurnstile() {
  if (scriptPromise) return scriptPromise
  scriptPromise = new Promise<TurnstileApi>((resolve,reject) => {
    const existing = turnstileApi()
    if (existing) { existing.ready(() => resolve(existing)); return }
    const script = document.createElement('script')
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.async = false
    script.onload = () => {
      const api = turnstileApi()
      if (api) api.ready(() => resolve(api))
      else { script.remove(); reject(new Error('Verification could not load')) }
    }
    script.onerror = () => { script.remove(); reject(new Error('Verification could not load')) }
    document.head.appendChild(script)
  }).catch(e => { scriptPromise = undefined; throw e })
  return scriptPromise
}

export default function AiQuestionForm({ year, violation, selectedService, offences, ready, onApply }: Props) {
  const [endpoint, setEndpoint] = useState('')
  const [siteKey, setSiteKey] = useState('')
  const [question, setQuestion] = useState('')
  const [analyticsConsent, setAnalyticsConsent] = useState(false)
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [verificationError, setVerificationError] = useState('')
  const [reload, setReload] = useState(0)
  const [resolved, setResolved] = useState<{ request: AnalysisRequest; question: string } | null>(null)
  const container = useRef<HTMLDivElement>(null)
  const widget = useRef<{ api: TurnstileApi; id: string } | null>(null)
  const inFlight = useRef(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch(import.meta.env.BASE_URL + 'ai-config.json', { signal: controller.signal })
      .then(r => r.ok ? r.json() : null)
      .then(config => {
        if (typeof config?.endpoint !== 'string' || !config.endpoint ||
            typeof config.turnstileSiteKey !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(config.turnstileSiteKey)) return
        const url = new URL(config.endpoint)
        const local = ['localhost', '127.0.0.1'].includes(url.hostname) && ['localhost', '127.0.0.1'].includes(window.location.hostname)
        if ((url.protocol === 'https:' || (local && url.protocol === 'http:')) && !url.username && !url.password && !url.search && !url.hash && url.pathname === '/analyse-question') {
          setEndpoint(url.href); setSiteKey(config.turnstileSiteKey)
        }
      }).catch(() => { /* Manual analysis remains available without AI. */ })
    return () => controller.abort()
  }, [])
  useEffect(() => {
    if (!siteKey || !endpoint || !container.current) return
    let disposed = false
    setToken(''); setVerificationError('')
    loadTurnstile().then(api => {
      if (disposed || !container.current) return
      const id = api.render(container.current, {
        sitekey: siteKey, action: 'crime_question', size: 'compact',
        callback: value => { if (!disposed) { setToken(value); setVerificationError('') } },
        'expired-callback': () => { if (!disposed) { setToken(''); setVerificationError('Verification expired. Refresh the check.') } },
        'error-callback': () => { if (!disposed) { setToken(''); setVerificationError('Verification could not complete. Refresh the check or use the free controls below.') } },
      })
      widget.current = {api, id}
    }).catch(() => { if (!disposed) setVerificationError('Verification could not load. Retry or use the free controls below.') })
    return () => {
      disposed = true
      const current = widget.current
      widget.current = null
      if (current) current.api.remove(current.id)
    }
  }, [siteKey, endpoint, reload])
  function refreshVerification() {
    setToken(''); setVerificationError('')
    const current = widget.current
    if (current) {
      try { current.api.reset(current.id) }
      catch { setReload(value => value + 1) }
    } else setReload(value => value + 1)
  }
  async function interpret(event: FormEvent) {
    event.preventDefault()
    if (!endpoint || !ready || inFlight.current || !token || !question.trim()) return
    inFlight.current = true
    const submitted = question.trim()
    const submittedToken = token
    const consent = analyticsConsent
    setAnalyticsConsent(false)
    setToken(''); setBusy(true); setError(''); setResolved(null)
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: submitted, turnstile_token: submittedToken, analytics_consent: consent, context: {
          year, offence_code: offenceCode(violation),
          services: selectedService ? [selectedService] : ['Durham','Halton','Peel','Toronto','York'],
        }}),
        signal: AbortSignal.timeout(55000),
      })
      if (!response.ok) {
        const message = response.status === 403 ? 'Verification was rejected. Complete a new check and try again.' :
          response.status === 429 ? 'The public AI request allowance has been reached. Use the free controls below.' :
          'The AI service is temporarily unavailable. You can still use the free controls below.'
        throw new Error(message)
      }
      const body = await response.json()
      const plan = validatePlan(body.plan, offences)
      if (plan.status !== 'ready') { setError(CLARIFICATIONS[plan.clarification_code]); return }
      setResolved({ request: planToRequest(plan, offences), question: submitted })
    } catch (e) {
      setError(e instanceof Error && e.name !== 'TypeError' ? e.message : 'Could not reach the AI service. Please use the free controls below.')
    } finally {
      refreshVerification()
      inFlight.current = false; setBusy(false)
    }
  }
  if (!endpoint || !siteKey) return null
  return <div className="public-ai-demo">
    <div className="public-ai-demo-title"><Brain size={20} aria-hidden="true" /><div><h3>Ask CrimeLens AI</h3><p>Free, limited public OpenAI pilot · calculations from the published snapshot.</p></div></div>
    <form onSubmit={interpret} className="public-ai-question-form">
      <label htmlFor="ai-question">Your question</label>
      <textarea id="ai-question" maxLength={QUESTION_LIMIT} value={question} rows={3} disabled={busy}
        onChange={e=>{ setQuestion(e.target.value); setResolved(null); setError('') }}
        placeholder="How did motor vehicle theft rates change in Peel between 2015 and 2025?" />
      <div className="public-ai-demo-controls">
        <div><div ref={container} aria-label="Cloudflare human verification" />
          {verificationError && <small role="status">{verificationError} <button type="button" className="small-button" disabled={busy} onClick={refreshVerification}>Refresh check</button></small>}
        </div>
        <button className="crime-ai-submit" type="submit" disabled={!ready || busy || !question.trim() || !token}><Send size={16}/>{busy?'Interpreting…':'Interpret question'}</button>
      </div>
      <label style={{display:'flex',alignItems:'flex-start',gap:8,fontWeight:400}}>
        <input type="checkbox" style={{width:'auto',marginTop:3}} checked={analyticsConsent} disabled={busy}
          onChange={e=>setAnalyticsConsent(e.target.checked)} />
        <span>Optional: allow the project owner to retain this question for service improvement for about 30 days (successful public-statistics questions only). Do not include personal information. Backups may retain text longer.</span>
      </label>
      <small>{question.length}/{QUESTION_LIMIT} characters. No daily AI request limit; subject to the shared pilot allowance. Enter only public aggregate-statistics questions. Your question and dashboard context are sent to OpenAI; Cloudflare Turnstile helps prevent abuse. Accepted AI requests are logged privately with outcome, timing and validated comparison details; question wording is saved only with optional consent. Manual analysis is always available.</small>
    </form>
    {error && <p className="crime-ai-error" role="alert">{error}</p>}
    {resolved && <div className="crime-ai-resolved" aria-live="polite">
      <strong>Review the interpreted comparison</strong>
      <div>{MODES[resolved.request.mode]} · {resolved.request.startYear === resolved.request.endYear ? resolved.request.endYear : `${resolved.request.startYear}–${resolved.request.endYear}`}</div>
      <div className="crime-ai-categories">{resolved.request.violations.map(v=><span key={v}>{v}</span>)}</div>
      <small>{resolved.request.services.join(', ')}</small>
      <button className="small-button public-ai-run" type="button" onClick={()=>{ onApply(resolved.request,resolved.question); setResolved(null) }}>Run this comparison</button>
    </div>}
  </div>
}
