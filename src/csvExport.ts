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
