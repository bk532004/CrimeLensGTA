import { useState, type FormEvent } from 'react'
import { BarChart3, Send, Database, Plus, X, Download } from 'lucide-react'
import './CrimeAssistant.css'
import OffenceFilter from './OffenceFilter'
import AiQuestionForm from './AiQuestionForm'
import { downloadAnalysisCsv } from './csvExport'
import { analyse, MODES, type AnalysisMode, type AnalysisRequest, type AnalysisResult } from './publicAnalysis'
import type { CrimeDataset } from './publicData'
import { SERVICES } from './analysisFacts'

type Props = {
  year: number
  violation: string
  selectedService?: string
  dataset: CrimeDataset | null
  ready: boolean
}

function offenceLabel(value: string) {
  return value.replace(/\s*\[\d+\]\s*$/, '')
}

function formatNumber(value: number | null, decimals = 2) {
  return value == null ? 'Not available' : value.toLocaleString('en-CA', {
    maximumFractionDigits: decimals,
  })
}
function formatPercent(value: number | null) {
  return value == null ? 'Not available' : `${value > 0 ? '+' : ''}${formatNumber(value)}%`
}
function AnswerText({ text }: { text: string }) {
  return <div className="crime-ai-answer-text">
    {text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith('**') && part.endsWith('**')
        ? <strong key={i}>{part.slice(2, -2)}</strong>
        : <span key={i}>{part}</span>
    )}
  </div>
}

export default function CrimeAssistant({ year, violation, selectedService, dataset, ready }: Props) {
  const [mode, setMode] = useState<AnalysisMode>('trend')
  const [violations, setViolations] = useState<string[]>([violation])
  const [services, setServices] = useState<string[]>([...SERVICES])
  const [startYear, setStartYear] = useState(2015)
  const [endYear, setEndYear] = useState(year)
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState<AnalysisResult | null>(null)
  const [error, setError] = useState('')
  const [aiQuestion, setAiQuestion] = useState('')
  const years = dataset?.metadata.years ?? [2015, 2025]
  const offences = dataset?.metadata.violations ?? [violation]
  const codes = (code: string) => offences.find(v => v.endsWith(`[${code}]`))
  const vehicleTheft = codes('220')
  const fraud = codes('2160')
  const invalid = services.length === 0 || (mode === 'trend' && startYear > endYear)
  const request: AnalysisRequest = { mode, violations, services, startYear, endYear }

  function calculate(value: AnalysisRequest) {
    setAiQuestion('')
    setError('')
    if (!dataset || !ready) return
    try {
      setResult(analyse(dataset, value))
    } catch (err: unknown) {
      setResult(null)
      setError(err instanceof Error ? err.message : 'Unable to prepare this comparison.')
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    calculate(request)
  }
  function apply(value: AnalysisRequest, run: boolean) {
    setMode(value.mode)
    setViolations([...value.violations])
    setServices([...value.services])
    setStartYear(value.startYear)
    setEndYear(value.endYear)
    setRevision(r => r + 1)
    if (run) calculate(value)
    else { setResult(null); setError(''); setAiQuestion('') }
  }
  function addOffence() {
    const option = offences.find(item => !violations.includes(item))
    if (option && violations.length < 3) setViolations(items => [...items, option])
  }

  const changed = result && (
    result.request.mode !== mode ||
    result.request.endYear !== endYear ||
    (mode === 'trend' && result.request.startYear !== startYear) ||
    JSON.stringify(result.request.violations) !== JSON.stringify(violations) ||
    JSON.stringify(result.request.services) !== JSON.stringify(services)
  )
  return (
    <section className="panel crime-ai-panel" id="crime-ai" aria-labelledby="crime-ai-title">
      <div className="crime-ai-heading">
        <div className="crime-ai-title-group">
          <div className="crime-ai-icon"><BarChart3 size={24} strokeWidth={1.8} /></div>
          <div>
            <h2 id="crime-ai-title">CrimeLens statistical analyst</h2>
            <p>Compare offences, police services and historical crime rates.</p>
          </div>
        </div>
        <span className="crime-ai-local"><span aria-hidden="true" /> Browser-calculated statistics</span>
      </div>
      <div className="crime-ai-context">
        <div className="public-context-row">
          <div><strong>Current dashboard context</strong><div>{year} · {offenceLabel(violation)} · {selectedService ?? 'All five services'}</div></div>
          <button type="button" className="small-button" disabled={!ready} onClick={() => apply({
            mode: 'trend', violations: [violation], services: selectedService ? [selectedService] : [...SERVICES],
            startYear: 2015, endYear: year,
          }, false)}>Use dashboard filters</button>
        </div>
        <small>Manual analysis runs entirely in your browser. The optional AI pilot interprets questions but never generates numerical findings.</small>
      </div>
      <AiQuestionForm year={year} violation={violation} selectedService={selectedService} offences={offences} ready={ready} onApply={(value, question) => { apply(value, true); setAiQuestion(question) }} />
      <div className="crime-ai-examples">
        <span>One-click comparisons:</span>
        <button type="button" disabled={!ready} onClick={() => apply({ mode: 'highest', violations: [violation], services: [...SERVICES], startYear: year, endYear: year }, true)}>
          Highest rate for {year}
        </button>
        {vehicleTheft && <button type="button" disabled={!ready} onClick={() => apply({ mode: 'trend', violations: [vehicleTheft], services: ['Peel'], startYear: 2015, endYear: 2025 }, true)}>
          Peel vehicle theft, 2015–2025
        </button>}
        {vehicleTheft && fraud && <button type="button" disabled={!ready} onClick={() => apply({ mode: 'compare', violations: [vehicleTheft, fraud], services: ['Toronto'], startYear: 2025, endYear: 2025 }, true)}>
          Toronto vehicle theft vs. fraud, 2025
        </button>}
        <button type="button" disabled={!ready} onClick={() => apply({ mode: 'annual', violations: [violation], services: [...SERVICES], startYear: year, endYear: year }, true)}>
          Rate increases and decreases, {year}
        </button>
      </div>

      <form className="crime-ai-form public-analysis-form" onSubmit={submit}>
        <div className="public-analysis-grid">
          <label>Analysis
            <select value={mode} onChange={e => setMode(e.target.value as AnalysisMode)}>
              {Object.entries(MODES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          {mode === 'trend' && <label>Start year
            <select value={startYear} onChange={e => setStartYear(Number(e.target.value))}>
              {years.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </label>}
          <label>{mode === 'trend' ? 'End year' : 'Year'}
            <select value={endYear} onChange={e => setEndYear(Number(e.target.value))}>
              {years.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </label>
        </div>
        <fieldset className="public-analysis-fieldset">
          <legend>Offences (up to three)</legend>
          {violations.map((value, index) =>
            <div className="public-analysis-offence" key={`${revision}-${index}`}>
              <div className="filters public-analysis-picker">
                <OffenceFilter offences={offences.filter(v => v === value || !violations.includes(v))}
                  value={value} onChange={v => setViolations(items => items.map((item, i) => i === index ? v : item))} />
              </div>
              {violations.length > 1 && <button type="button" className="small-button" aria-label={`Remove ${offenceLabel(value)}`}
                onClick={() => { setViolations(items => items.filter((_, i) => i !== index)); setRevision(r => r + 1) }}><X size={15} /></button>}
            </div>
          )}
          {violations.length < 3 && <button type="button" className="small-button public-add" disabled={!ready} onClick={addOffence}><Plus size={14} /> Add offence</button>}
        </fieldset>
        <fieldset className="public-analysis-fieldset">
          <legend>Police services</legend>
          <div className="public-service-options">
            {SERVICES.map(service => <label key={service}>
              <input type="checkbox" checked={services.includes(service)}
                onChange={e => setServices(old => e.target.checked ? SERVICES.filter(s => old.includes(s) || s === service) : old.filter(s => s !== service))} />
              {service}
            </label>)}
          </div>
        </fieldset>
        <div className="crime-ai-actions">
          <span className="crime-ai-count">{!services.length ? 'Select at least one service.' : mode === 'trend' && startYear > endYear ? 'Start year must not follow end year.' : 'Offence categories are analysed separately.'}</span>
          <button type="submit" className="crime-ai-submit" disabled={!ready || invalid}><Send size={16} /> Analyse selected data</button>
        </div>
      </form>
      {!ready && <p className="crime-ai-note">Waiting for the public data to load.</p>}
      {error && <div className="crime-ai-error" role="alert">{error}</div>}
      {result && (
        <div className="crime-ai-result" aria-label="Statistical analysis result" aria-live="polite">
          <div className="crime-ai-result-top">
            <div>
              <strong>Calculated analysis</strong>
              <p>{result.request.startYear === result.request.endYear ? result.request.endYear : `${result.request.startYear}–${result.request.endYear}`} · {MODES[result.request.mode]}</p>
            </div>
            <button type="button" className="small-button" onClick={() => setResult(null)}>Clear answer</button>
          </div>
          {aiQuestion && <p className="crime-ai-note"><strong>OpenAI-interpreted question:</strong> {aiQuestion} — Numerical findings are calculated in this browser.</p>}
          {changed && <p className="crime-ai-note">Your analysis selections have changed. Run the analysis again to update these results.</p>}
          <div className="crime-ai-resolved">
            <strong>Offences actually analysed</strong>
            <div className="crime-ai-categories">{result.request.violations.map(v => <span key={v}>{v}</span>)}</div>
            <small>Police services: {result.request.services.join(', ')}</small>
          </div>
          <AnswerText text={result.answer} />
          <div className="crime-ai-facts">
            <h3>Calculated figures</h3>
            <p>Rates per 100,000 population. Period changes are cumulative; annual changes compare the end year with its previous calendar year.</p>
            <div className="public-analysis-downloads">
              <button type="button" className="small-button" onClick={() => downloadAnalysisCsv(result, "figures")}><Download size={15}/> Calculated figures CSV</button>
              <button type="button" className="small-button" disabled={!result.records.length} onClick={() => downloadAnalysisCsv(result, "records")}><Download size={15}/> Source records CSV</button>
            </div>
            <div className="crime-ai-facts-scroll">
              <table aria-label="Calculated figures">
                <thead><tr>
                  <th>Offence</th><th>Police service</th>
                  {result.request.startYear !== result.request.endYear && <th className="numeric">{result.request.startYear} rate</th>}
                  <th className="numeric">{result.request.endYear} rate</th>
                  {result.request.startYear !== result.request.endYear && <th className="numeric">Period change</th>}
                  <th className="numeric">{result.request.endYear} incidents</th>
                  <th className="numeric">{result.request.endYear} annual change</th>
                </tr></thead>
                <tbody>{result.facts.map(fact => <tr key={`${fact.violation}-${fact.service}`}>
                  <td>{offenceLabel(fact.violation)}</td><td>{fact.service}</td>
                  {fact.start_year !== fact.end_year && <td className="numeric">{formatNumber(fact.start_rate)}</td>}
                  <td className="numeric">{formatNumber(fact.end_rate)}</td>
                  {fact.start_year !== fact.end_year && <td className="numeric">{formatPercent(fact.cumulative_change_pct)}</td>}
                  <td className="numeric">{formatNumber(fact.end_incidents, 0)}</td>
                  <td className="numeric">{formatPercent(fact.published_annual_change_pct)}</td>
                </tr>)}</tbody>
              </table>
            </div>
          </div>
          <div className="crime-ai-source"><Database size={15} /><span>Statistics Canada, Table 35-10-0180-01 · {result.records.length} matching historical records</span></div>
          <details className="crime-ai-evidence">
            <summary>View the published-data records used for this analysis ({result.records.length})</summary>
            <div className="crime-ai-evidence-scroll">
              <table aria-label="Historical evidence records">
                <thead><tr><th>Year</th><th>Offence</th><th>Police service</th><th className="numeric">Incidents</th><th className="numeric">Rate per 100k</th><th className="numeric">Annual rate change</th></tr></thead>
                <tbody>{result.records.map(row => <tr key={`${row.violation}-${row.year}-${row.police_service_id}`}>
                  <td>{row.year}</td><td>{offenceLabel(row.violation)}</td><td>{row.police_service}</td>
                  <td className="numeric">{formatNumber(row.total_incidents, 0)}</td>
                  <td className="numeric">{formatNumber(row.crime_rate)}</td>
                  <td className="numeric">{formatPercent(row.annual_change_pct)}</td>
                </tr>)}</tbody>
              </table>
            </div>
          </details>
        </div>
      )}
      <p className="crime-ai-note">These are descriptive comparisons of police-reported statistics, not causal estimates, predictions, or measures of individual safety.</p>
    </section>
  )
}
