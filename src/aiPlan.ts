import type { AnalysisMode, AnalysisRequest } from './publicAnalysis.ts'
import { SERVICES } from './analysisFacts.ts'

export const MIN_YEAR = 2015
export const MAX_YEAR = 2025
export const QUESTION_LIMIT = 500
export const validModes: AnalysisMode[] = ['trend', 'highest', 'annual', 'compare']

export type AIPlan = {
  status: 'ready' | 'clarification' | 'unsupported'
  mode: AnalysisMode
  offence_codes: string[]
  services: string[]
  start_year: number
  end_year: number
  clarification_code: 'none' | 'offence' | 'service' | 'year' | 'analysis' | 'unsupported'
}
export const CLARIFICATIONS: Record<string, string> = {
  offence: 'Please specify one to three offence categories, using the published offence labels or codes when possible.',
  service: 'Please specify Toronto, Durham, Halton, Peel, York, or all five police services.',
  year: 'Please specify a year or period within 2015–2025.',
  analysis: 'Please specify whether you want historical trends, the highest rate, annual changes, or comparisons.',
  unsupported: 'This pilot only supports descriptive crime-rate, incident and offence comparisons for the five services in 2015–2025. Predictions, causes and individual-risk assessments are not supported.',
}
export function offenceCode(label: string) {
  return label.match(/\[(\d+)\]\s*$/)?.[1] ?? ''
}

export function validatePlan(input: unknown, catalog: string[]): AIPlan {
  if (!input || typeof input !== 'object') throw new Error('Invalid analysis plan.')
  const p = input as AIPlan
  if (!['ready', 'clarification', 'unsupported'].includes(p.status) ||
      !validModes.includes(p.mode) || !Array.isArray(p.offence_codes) || !Array.isArray(p.services) ||
      !Number.isInteger(p.start_year) || !Number.isInteger(p.end_year) ||
      !['none', 'offence', 'service', 'year', 'analysis', 'unsupported'].includes(p.clarification_code)) {
    throw new Error('Invalid analysis plan.')
  }
  if (p.status !== 'ready') {
    if (p.clarification_code === 'none') throw new Error('Invalid clarification.')
    return { status: p.status, mode: 'trend', offence_codes: [], services: [], start_year: 2015, end_year: 2025, clarification_code: p.clarification_code }
  }
  const codes = new Set(catalog.map(offenceCode))
  if (p.clarification_code !== 'none' || p.offence_codes.length < 1 || p.offence_codes.length > 3 ||
      p.offence_codes.some(c => typeof c !== 'string' || !codes.has(c)) ||
      new Set(p.offence_codes).size !== p.offence_codes.length ||
      p.services.length < 1 || p.services.length > 5 || p.services.some(s => !SERVICES.includes(s)) ||
      new Set(p.services).size !== p.services.length ||
      p.start_year < MIN_YEAR || p.end_year > MAX_YEAR || p.start_year > p.end_year ||
      (p.mode !== 'trend' && p.start_year !== p.end_year)) {
    throw new Error('The AI proposed an invalid or unsupported comparison. Use the manual filters instead.')
  }
  return { status: p.status, mode: p.mode, offence_codes: [...p.offence_codes], services: [...p.services], start_year: p.start_year, end_year: p.end_year, clarification_code: p.clarification_code }
}

export function planToRequest(plan: AIPlan, catalog: string[]): AnalysisRequest {
  const p = validatePlan(plan, catalog)
  if (p.status !== 'ready') throw new Error(CLARIFICATIONS[p.clarification_code])
  const byCode = new Map(catalog.map(label => [offenceCode(label), label]))
  return { mode: p.mode, violations: p.offence_codes.map(code => byCode.get(code)!), services: p.services, startYear: p.start_year, endYear: p.end_year }
}
