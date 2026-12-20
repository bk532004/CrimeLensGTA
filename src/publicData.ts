import type { CrimeRow } from './analysisFacts.ts'

export type Service = { police_service_id: string; police_service: string }
export type Metadata = { years: number[]; services: Service[]; violations: string[] }
export type CrimeDataset = {
  metadata: Metadata
  byOffence: ReadonlyMap<string, CrimeRow[]>
  count: number
}
export const DEFAULT_OFFENCE = 'Total, all violations [0]'
export const SERVICE_IDS: Readonly<Record<string, string>> = {
  '35206': 'Durham', '35048': 'Halton', '35041': 'Peel', '35304': 'Toronto', '35335': 'York',
}

function isNumericOrNull(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value))
}

// Inspect the fixed, publicly redistributable dataset once. Do not convert missing values to zero.
export function createCrimeDataset(input: unknown): CrimeDataset {
  if (!Array.isArray(input) || !input.length) throw new Error('The crime data file is empty or invalid.')
  const groups = new Map<string, CrimeRow[]>()
  const years = new Set<number>()
  const services = new Map<string, Service>()
  const keys = new Set<string>()
  for (const value of input) {
    if (!value || typeof value !== 'object') throw new Error('Invalid crime data row.')
    const row = value as CrimeRow
    if (typeof row.police_service_id !== 'string' || SERVICE_IDS[row.police_service_id] !== row.police_service ||
      !Number.isInteger(row.year) || row.year < 2015 || row.year > 2025 ||
      typeof row.violation !== 'string' || !/\[\d+\]\s*$/.test(row.violation) ||
      !isNumericOrNull(row.total_incidents) || !isNumericOrNull(row.crime_rate) ||
      !isNumericOrNull(row.annual_change_pct)) {
      throw new Error('The published data file contains an invalid record.')
    }
    const key = JSON.stringify([row.police_service_id, row.year, row.violation])
    if (keys.has(key)) throw new Error('The published data file contains duplicate records.')
    keys.add(key)
    years.add(row.year)
    services.set(row.police_service_id, { police_service_id: row.police_service_id, police_service: row.police_service })
    const group = groups.get(row.violation)
    if (group) group.push(row)
    else groups.set(row.violation, [row])
  }
  if (!groups.has(DEFAULT_OFFENCE) || services.size !== 5) throw new Error('The published data file does not cover all five police services.')
  for (const group of groups.values()) group.sort((a, b) => a.year - b.year || a.police_service.localeCompare(b.police_service))
  return {
    metadata: {
      years: [...years].sort((a, b) => a - b),
      services: [...services.values()].sort((a, b) => a.police_service.localeCompare(b.police_service)),
      violations: [...groups.keys()].sort((a, b) => a.localeCompare(b, 'en-CA')),
    },
    byOffence: groups,
    count: input.length,
  }
}

export function makeSnapshot(dataset: CrimeDataset, year: number, violation: string) {
  const history = dataset.byOffence.get(violation) ?? []
  const rows = history.filter(row => row.year === year).sort((a, b) => {
    if (a.crime_rate === null) return b.crime_rate === null ? a.police_service.localeCompare(b.police_service) : 1
    if (b.crime_rate === null) return -1
    return b.crime_rate - a.crime_rate || a.police_service.localeCompare(b.police_service)
  })
  return { year, violation, rows, history }
}
