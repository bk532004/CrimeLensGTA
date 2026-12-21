import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createCrimeDataset, makeSnapshot, DEFAULT_OFFENCE } from '../src/publicData.ts'
import { analyse } from '../src/publicAnalysis.ts'
import { buildCrimeCsv } from '../src/csvExport.ts'

const raw = JSON.parse(readFileSync(new URL('../public/crime_data.json', import.meta.url), 'utf8'))
const dataset = createCrimeDataset(raw)
const vehicle = dataset.metadata.violations.find(v => v.endsWith('[220]'))
const fraud = dataset.metadata.violations.find(v => v.endsWith('[2160]'))
const services = dataset.metadata.services.map(s => s.police_service)

test('public snapshot covers all 17,145 records, 312 categories, 11 years and five services', () => {
  assert.equal(dataset.count, 17145)
  assert.equal(dataset.metadata.violations.length, 312)
  assert.equal(dataset.metadata.services.length, 5)
  assert.deepEqual(dataset.metadata.years, Array.from({length:11},(_,i)=>2015+i))
})
test('2025 and 2015 total offence snapshots match tested local dashboard', () => {
  const current = makeSnapshot(dataset, 2025, DEFAULT_OFFENCE)
  assert.equal(current.rows.length, 5)
  assert.equal(current.rows.reduce((s,r)=>s+r.total_incidents,0),313599)
  assert.equal(current.rows[0].police_service,'Toronto')
  assert.equal(current.rows[0].crime_rate,4921.89)
  assert.equal(current.rows.filter(r=>r.annual_change_pct>0).length,1)
  assert.equal(makeSnapshot(dataset,2015,DEFAULT_OFFENCE).rows.reduce((s,r)=>s+r.total_incidents,0),210923)
  assert.equal(current.history.length,55)
})
test('all year/offence selections preserve source rows and sort missing rates last', () => {
  let rows=0
  for (const offence of dataset.metadata.violations) for (const year of dataset.metadata.years) {
    const result=makeSnapshot(dataset,year,offence)
    rows+=result.rows.length
    assert(result.rows.every(r=>r.year===year && r.violation===offence))
    assert(result.rows.every((r,i,arr)=>i===0 || (arr[i-1].crime_rate??-Infinity)>=(r.crime_rate??-Infinity)))
  }
  assert.equal(rows,raw.length)
})
test('four historical trend calculations agree with the local accuracy patch', () => {
  const result=analyse(dataset,{mode:'trend',violations:[vehicle,fraud],services:['Peel','Toronto'],startYear:2015,endYear:2025})
  assert.equal(result.facts.length,4)
  assert.equal(result.records.length,44)
  const facts=new Map(result.facts.map(f=>[f.violation+' '+f.service,f]))
  assert.equal(facts.get(vehicle+' Peel').cumulative_change_pct,152.07)
  assert.equal(facts.get(vehicle+' Toronto').cumulative_change_pct,93.12)
  assert.equal(facts.get(fraud+' Peel').cumulative_change_pct,180.88)
  assert.equal(facts.get(fraud+' Toronto').cumulative_change_pct,69.79)
  assert.equal(facts.get(fraud+' Peel').published_annual_change_pct,5.68)
  assert.match(result.answer,/\+5\.68%/)
  assert.match(result.answer,/no language model generates the numerical findings/)
})
test('single-year comparisons, rankings, increases and declines', () => {
  const request={mode:'compare',violations:[vehicle,fraud],services:['Toronto'],startYear:2025,endYear:2025}
  const result=analyse(dataset,request)
  assert.equal(result.records.length,2)
  assert.match(result.answer,/214\.14/)
  const rank=analyse(dataset,{...request,mode:'highest',violations:[DEFAULT_OFFENCE],services})
  assert.match(rank.answer,/4,921\.89.*Toronto/)
  const direction=analyse(dataset,{...request,mode:'annual',violations:[DEFAULT_OFFENCE],services})
  assert.match(direction.answer,/Increased \(1\).*Peel/)
})
test('invalid years, unknown offence, empty selections and duplicates are detected', () => {
  const request={mode:'trend',violations:[vehicle],services:['Peel'],startYear:2015,endYear:2025}
  assert.throws(()=>analyse(dataset,{...request,startYear:2010}))
  assert.throws(()=>analyse(dataset,{...request,violations:['unknown']}))
  assert.throws(()=>analyse(dataset,{...request,services:[]}))
  assert.throws(()=>analyse(dataset,{...request,startYear:2025,endYear:2020}))
  assert.throws(()=>createCrimeDataset([...raw,raw[0]]),/duplicate/)
})
test('missing numbers remain missing in CSV and zero values are preserved', () => {
  const nullRow=raw.find(r=>r.crime_rate===null)
  const zeroRow=raw.find(r=>r.crime_rate===0)
  assert(nullRow&&zeroRow)
  const nullCsv=buildCrimeCsv([nullRow],nullRow.violation)
  const zeroCsv=buildCrimeCsv([zeroRow],zeroRow.violation)
  assert(nullCsv.includes(',,,'))
  assert(zeroCsv.includes(',0,0,'))
})
test('GeoJSON has five distinct polygon features with matching identifiers and names', () => {
  const geo=JSON.parse(readFileSync(new URL('../public/gta_boundaries.geojson', import.meta.url),'utf8'))
  assert.equal(geo.type,'FeatureCollection')
  assert.equal(geo.features.length,5)
  assert.equal(new Set(geo.features.map(f=>String(f.properties.police_service_id))).size,5)
  for(const service of dataset.metadata.services) {
    const shape=geo.features.find(f=>String(f.properties.police_service_id)===service.police_service_id)
    assert.equal(shape.properties.police_service,service.police_service)
    assert(['Polygon','MultiPolygon'].includes(shape.geometry.type))
  }
})
