import { useEffect, useState, type FormEvent } from 'react'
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

export default function AiQuestionForm({ year, violation, selectedService, offences, ready, onApply }: Props) {
  const [endpoint, setEndpoint] = useState('')
  const [question, setQuestion] = useState('')
  const [accessCode, setAccessCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [resolved, setResolved] = useState<{ request: AnalysisRequest; question: string } | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    fetch(import.meta.env.BASE_URL + 'ai-config.json', { signal: controller.signal })
      .then(r => r.ok ? r.json() : null)
      .then(config => {
        if (!config?.endpoint || typeof config.endpoint !== 'string') return
        const url = new URL(config.endpoint)
        const local = ['localhost', '127.0.0.1'].includes(url.hostname) && ['localhost', '127.0.0.1'].includes(window.location.hostname)
        if ((url.protocol === 'https:' || (local && url.protocol === 'http:')) && !url.username && !url.password && !url.search && !url.hash && url.pathname === '/analyse-question') setEndpoint(url.href)
      }).catch(() => { /* Manual analysis remains available without AI. */ })
    return () => controller.abort()
  }, [])
  async function interpret(event: FormEvent) {
    event.preventDefault()
    if (!endpoint || !ready || busy || !accessCode || !question.trim()) return
    const submitted = question.trim()
    setBusy(true); setError(''); setResolved(null)
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: submitted, access_code: accessCode, context: {
          year, offence_code: offenceCode(violation),
          services: selectedService ? [selectedService] : ['Durham','Halton','Peel','Toronto','York'],
        }}),
        signal: AbortSignal.timeout(45000),
      })
      const body = await response.json()
      if (!response.ok) {
        const message = response.status === 401 ? 'The demo access code is incorrect.' :
          response.status === 429 ? 'The demo request allowance has been reached. Use the free controls below.' :
          'The AI demo is temporarily unavailable. You can still use the free controls below.'
        throw new Error(message)
      }
      const plan = validatePlan(body.plan, offences)
      if (plan.status !== 'ready') { setError(CLARIFICATIONS[plan.clarification_code]); return }
      setResolved({ request: planToRequest(plan, offences), question: submitted })
    } catch (e) {
      setError(e instanceof Error && e.name !== 'TypeError' ? e.message : 'Could not reach the AI demo. Please use the free controls below.')
    } finally { setBusy(false) }
  }
  if (!endpoint) return null
  return <div className="public-ai-demo">
    <div className="public-ai-demo-title"><Brain size={20} aria-hidden="true" /><div><h3>Ask CrimeLens AI</h3><p>Limited-access OpenAI pilot · answers calculated from the published snapshot.</p></div></div>
    <form onSubmit={interpret} className="public-ai-question-form">
      <label htmlFor="ai-question">Your question</label>
      <textarea id="ai-question" maxLength={QUESTION_LIMIT} value={question} rows={3} disabled={busy}
        onChange={e=>{ setQuestion(e.target.value); setResolved(null); setError('') }}
        placeholder="How did motor vehicle theft rates change in Peel between 2015 and 2025?" />
      <div className="public-ai-demo-controls">
        <label>Demo access code<input type="password" value={accessCode} maxLength={128} autoComplete="off"
          onChange={e=>setAccessCode(e.target.value)} disabled={busy} /></label>
        <button className="crime-ai-submit" type="submit" disabled={!ready || busy || !question.trim() || !accessCode}><Send size={16}/>{busy?'Interpreting…':'Interpret question'}</button>
      </div>
      <small>{question.length}/{QUESTION_LIMIT} characters. Only enter questions about public aggregate statistics. Your question and dashboard context are sent to OpenAI through the secure backend. The demo code is not sent to OpenAI.</small>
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
