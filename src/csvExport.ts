import type { AnalysisResult } from "./publicAnalysis.ts"

type ExportRow = {
  police_service_id: string
  police_service: string
  year: number
  total_incidents: number | null
  crime_rate: number | null
  annual_change_pct: number | null
}

const SOURCE = 'Statistics Canada, Table 35-10-0180-01'

function csvText(value: string): string {
  // Protect spreadsheet consumers from formula injection in text fields.
  const safe = /^[\s]*[=+\-@]/.test(value) ? "'" + value : value
  return '"' + safe.replace(/"/g, '""') + '"'
}

function csvNumber(value: number | null): string {
  return value == null || !Number.isFinite(value) ? '' : String(value)
}

export function buildCrimeCsv(rows: ExportRow[], violation: string): string {
  const code = violation.match(/\[(\d+)\]\s*$/)?.[1] ?? ''
  const header = 'year,police_service_id,police_service,offence_code,offence,total_incidents,crime_rate_per_100k,published_annual_rate_change_pct,source'
  const lines = rows.map(row => [
    csvNumber(row.year), csvText(row.police_service_id), csvText(row.police_service),
    csvText(code), csvText(violation.replace(/\s*\[\d+\]\s*$/, '')),
    csvNumber(row.total_incidents), csvNumber(row.crime_rate),
    csvNumber(row.annual_change_pct), csvText(SOURCE),
  ].join(','))
  // UTF-8 BOM ensures labels open correctly in Windows Excel.
  return '\uFEFF' + [header, ...lines].join('\r\n') + '\r\n'
}

export function crimeCsvFilename(violation: string, period: string): string {
  const label = violation.replace(/\s*\[\d+\]\s*$/, '')
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '').slice(0, 64) || 'offence'
  const code = violation.match(/\[(\d+)\]\s*$/)?.[1]
  const safePeriod = period.replace(/[^0-9-]/g, '')
  return `crimelens-gta-${slug}${code ? '-' + code : ''}-${safePeriod}.csv`
}

export function downloadCrimeCsv(rows: ExportRow[], violation: string, period: string) {
  if (!rows.length) return
  const blob = new Blob([buildCrimeCsv(rows, violation)], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = crimeCsvFilename(violation, period)
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

function offenceFields(label: string) {
  return [csvText(label.match(/\[(\d+)\]\s*$/)?.[1] ?? ''), csvText(label.replace(/\s*\[\d+\]\s*$/, ''))]
}
export function buildAnalysisFiguresCsv(result: AnalysisResult): string {
  const header = 'offence_code,offence,police_service,start_year,end_year,start_rate_per_100k,end_rate_per_100k,cumulative_change_pct,end_incidents,published_end_year_annual_rate_change_pct,peak_rate_per_100k,peak_years,change_from_peak_pct,observed_year_count,source'
  const lines = result.facts.map(f => [
    ...offenceFields(f.violation), csvText(f.service), csvNumber(f.start_year), csvNumber(f.end_year),
    csvNumber(f.start_rate), csvNumber(f.end_rate), csvNumber(f.cumulative_change_pct),
    csvNumber(f.end_incidents), csvNumber(f.published_annual_change_pct), csvNumber(f.peak_rate),
    csvText(f.peak_years.join('; ')), csvNumber(f.from_peak_change_pct), csvNumber(f.observed_year_count), csvText(SOURCE),
  ].join(','))
  return '\uFEFF' + [header, ...lines].join('\r\n') + '\r\n'
}
export function buildAnalysisEvidenceCsv(result: AnalysisResult): string {
  const header = 'year,police_service_id,police_service,offence_code,offence,total_incidents,crime_rate_per_100k,published_annual_rate_change_pct,source'
  const lines = result.records.map(row => [
    csvNumber(row.year), csvText(row.police_service_id), csvText(row.police_service), ...offenceFields(row.violation),
    csvNumber(row.total_incidents), csvNumber(row.crime_rate), csvNumber(row.annual_change_pct), csvText(SOURCE),
  ].join(','))
  return '\uFEFF' + [header, ...lines].join('\r\n') + '\r\n'
}
export function downloadAnalysisCsv(result: AnalysisResult, kind: 'figures' | 'records') {
  if (kind === 'records' && !result.records.length) return
  const data = kind === 'figures' ? buildAnalysisFiguresCsv(result) : buildAnalysisEvidenceCsv(result)
  const url = URL.createObjectURL(new Blob([data], { type: 'text/csv;charset=utf-8;' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `crimelens-gta-analysis-${kind}-${result.request.startYear}-${result.request.endYear}.csv`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}
