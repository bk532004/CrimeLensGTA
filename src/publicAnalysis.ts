import {
  makeFacts, categoryComparisonAnswer, verifiedAnalysisAnswer,
  type CrimeRow, type Fact,
} from './analysisFacts.ts'
import type { CrimeDataset } from './publicData.ts'

export type AnalysisMode = 'trend' | 'highest' | 'annual' | 'compare'
export type AnalysisRequest = {
  mode: AnalysisMode
  violations: string[]
  services: string[]
  startYear: number
  endYear: number
}
export type AnalysisResult = {
  request: AnalysisRequest
  facts: Fact[]
  records: CrimeRow[]
  answer: string
}
export const MODES: Record<AnalysisMode, string> = {
  trend: 'Historical trends and period changes',
  highest: 'Highest published rate',
  annual: 'Annual rate increases and decreases',
  compare: 'Compare offences and services',
}

export function analyse(dataset: CrimeDataset, request: AnalysisRequest): AnalysisResult {
  if (!Object.hasOwn(MODES, request.mode)) throw new Error('Choose a supported analysis.')
  const violations = [...new Set(request.violations)]
  const services = [...new Set(request.services)]
  const { endYear, mode } = request
  const startYear = mode === 'trend' ? request.startYear : endYear
  if (!violations.length || violations.length > 3 || violations.some(v => !dataset.byOffence.has(v))) {
    throw new Error('Choose one to three distinct published offence categories.')
  }
  if (!services.length || services.some(s => !dataset.metadata.services.some(item => item.police_service === s))) {
    throw new Error('Select at least one of the five police services.')
  }
  if (!dataset.metadata.years.includes(startYear) || !dataset.metadata.years.includes(endYear) || startYear > endYear) {
    throw new Error('Choose valid years, with the start year no later than the end year.')
  }
  const records = violations.flatMap(v => (dataset.byOffence.get(v) ?? []).filter(r =>
    services.includes(r.police_service) && r.year >= startYear && r.year <= endYear))
  const facts = makeFacts(records, violations, startYear, endYear, services)
  let answer: string
  if (mode === 'compare' && violations.length === 2 && services.length === 1) {
    answer = categoryComparisonAnswer(facts)
  } else {
    const prompt = mode === 'highest' ? 'Highest published rate' :
      mode === 'annual' ? 'Which services saw annual rate increases and decreases?' : 'Historical trends'
    answer = verifiedAnalysisAnswer(prompt, facts, records)
  }
  return { request: { mode, violations, services, startYear, endYear }, facts, records, answer }
}
