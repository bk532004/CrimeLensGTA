import { useEffect, useMemo, useState } from 'react'
import { Activity, BarChart3, Database, Download, Map as MapIcon, RefreshCw, TrendingUp } from 'lucide-react'
import { GeoJSON, MapContainer, Marker, useMap } from 'react-leaflet'
import { divIcon, geoJSON as makeGeoJSON, type LatLngTuple, type PathOptions } from 'leaflet'
import type { FeatureCollection, Polygon, MultiPolygon } from 'geojson'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import 'leaflet/dist/leaflet.css'
import './App.css'
import CrimeAssistant from './CrimeAssistant'
import OffenceFilter from './OffenceFilter'
import { downloadCrimeCsv } from './csvExport'
import { createCrimeDataset, makeSnapshot, DEFAULT_OFFENCE, type CrimeDataset, type Service } from './publicData'
import type { CrimeRow } from './analysisFacts'

const RATE_UNIT = 'per 100,000 population'
const PALETTE = ['#dce9fa', '#a9c7ed', '#73a2dc', '#3875ba', '#174683']
const MISSING_COLOR = '#cbd5e1'
const SERVICE_COLORS: Record<string, string> = {
  '35206': '#168276', '35048': '#a16a26', '35041': '#6845b8',
  '35304': '#225ab1', '35335': '#be4763',
}

type BoundaryProps = { police_service_id: number | string; police_service: string }
type Boundaries = FeatureCollection<Polygon | MultiPolygon, BoundaryProps>

// Label anchors computed within the supplied municipal-land-based polygons.
const MAP_LABELS: { id: string; name: string; position: LatLngTuple }[] = [
  { id: '35206', name: 'Durham', position: [44.04726, -78.87339] },
  { id: '35048', name: 'Halton', position: [43.49692, -79.85837] },
  { id: '35041', name: 'Peel', position: [43.67572, -79.74163] },
  { id: '35304', name: 'Toronto', position: [43.74424, -79.41356] },
  { id: '35335', name: 'York', position: [43.98109, -79.49717] },
]

function formatNumber(value: number | null | undefined, decimals = 2) {
  return value == null || !Number.isFinite(value)
    ? 'Not available'
    : value.toLocaleString('en-CA', { maximumFractionDigits: decimals })
}

function formatChange(value: number | null | undefined) {
  return value == null || !Number.isFinite(value)
    ? 'Not available'
    : `${value > 0 ? '+' : ''}${formatNumber(value)}%`
}

function offenceLabel(value: string) {
  return value.replace(/\s*\[\d+\]\s*$/, '')
}

async function getJSON<T>(path: string, signal: AbortSignal): Promise<T> {
  const result = await fetch(import.meta.env.BASE_URL + path, { signal })
  if (!result.ok) throw new Error(`Request failed (${result.status}): ${path}`)
  return result.json() as Promise<T>
}

function FitBoundaries({ boundaries, reset }: { boundaries: Boundaries; reset: number }) {
  const map = useMap()
  useEffect(() => {
    const bounds = makeGeoJSON(boundaries).getBounds()
    if (!bounds.isValid()) return
    let frame = 0
    const fit = () => {
      window.cancelAnimationFrame(frame)
      frame = window.requestAnimationFrame(() => {
        map.invalidateSize({ animate: false })
        map.fitBounds(bounds, { padding: [20, 20], maxZoom: 11, animate: false })
      })
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(map.getContainer())
    return () => {
      observer.disconnect()
      window.cancelAnimationFrame(frame)
    }
  }, [map, boundaries, reset])
  return null
}

function DashboardMap({
  geometry, rows, history, selected, onSelect, revision,
}: {
  geometry: Boundaries
  rows: CrimeRow[]
  history: CrimeRow[]
  selected: string
  onSelect: (id: string) => void
  revision: string
}) {
  const [reset, setReset] = useState(0)
  const byID = useMemo(() => new Map(rows.map(row => [row.police_service_id, row])), [rows])
  const labels = useMemo(() => MAP_LABELS.map(item => {
    const name = document.createElement('span')
    name.className = 'crime-map-label-text'
    name.textContent = item.name
    return {
      ...item,
      icon: divIcon({ html: name, className: 'crime-map-label', iconSize: [84, 26], iconAnchor: [42, 13] }),
    }
  }), [])

  // Fixed across years for a selected offence; calculated from all observed rates.
  const maxRate = Math.max(0, ...history.map(row => row.crime_rate ?? 0), ...rows.map(row => row.crime_rate ?? 0))
  const rawStep = maxRate > 0 ? maxRate / PALETTE.length : 1
  const magnitude = 10 ** (Math.floor(Math.log10(rawStep)) - 1)
  const step = Math.ceil(rawStep / magnitude) * magnitude
  const thresholds = PALETTE.map((_, i) => (i + 1) * step)
  const getColor = (value: number | null | undefined) => {
    if (value == null || !Number.isFinite(value)) return MISSING_COLOR
    const index = thresholds.findIndex(threshold => value <= threshold)
    return PALETTE[index < 0 ? PALETTE.length - 1 : index]
  }

  return (
    <>
      <div className="map-frame">
        <MapContainer center={[43.9, -79.35]} zoom={9} minZoom={6} maxZoom={15}
          zoomSnap={0.25} zoomDelta={0.5} scrollWheelZoom={false} className="crime-map">
          <FitBoundaries boundaries={geometry} reset={reset} />
          <GeoJSON
            key={`${revision}-${selected}`}
            data={geometry}
            style={(feature): PathOptions => {
              const id = String(feature?.properties?.police_service_id ?? '')
              const row = byID.get(id)
              const active = selected === id
              return {
                fillColor: getColor(row?.crime_rate),
                fillOpacity: selected && !active ? 0.58 : 0.94,
                color: active ? '#0f172a' : '#ffffff',
                weight: active ? 3 : 1.6,
              }
            }}
            onEachFeature={(feature, layer) => {
              const id = String(feature.properties?.police_service_id ?? '')
              const row = byID.get(id)
              const label = document.createElement('div')
              label.textContent = `${row?.police_service ?? feature.properties?.police_service ?? 'Service'}: ${formatNumber(row?.crime_rate)}${row?.crime_rate == null ? '' : ' / 100k'}`
              layer.bindTooltip(label, { sticky: true })
              layer.on('click', () => onSelect(id))
            }}
          />
          {labels.map(label => (
            <Marker key={label.id} position={label.position} icon={label.icon}
              interactive={false} keyboard={false} />
          ))}
        </MapContainer>
        <button className="map-reset" type="button" onClick={() => setReset(value => value + 1)}>
          <RefreshCw size={14} /> Reset view
        </button>
      </div>
      <div className="map-legend" aria-label="Crime rate legend">
        {PALETTE.map((color, i) => (
          <div className="legend-item" key={color}>
            <span style={{ background: color }} />
            <small>{i === 0 ? '0' : '>' + formatNumber(thresholds[i - 1], 6)}–{formatNumber(thresholds[i], 6)}</small>
          </div>
        ))}
        <div className="legend-item"><span style={{ background: MISSING_COLOR }} /><small>Missing</small></div>
      </div>
      <p className="map-note">Rates {RATE_UNIT}. Color scale held constant across years for this offence. Municipal land-based approximations, not official police jurisdiction boundaries.</p>
    </>
  )
}

function TrendChart({ rows, services, selected }: { rows: CrimeRow[]; services: Service[]; selected: string }) {
  const data = useMemo(() => {
    const years = new Map<number, Record<string, number | null>>()
    for (const row of rows) {
      const item = years.get(row.year) ?? { year: row.year }
      item[row.police_service_id] = row.crime_rate
      years.set(row.year, item)
    }
    return [...years.values()].sort((a, b) => Number(a.year) - Number(b.year))
  }, [rows])
  const shown = selected ? services.filter(service => service.police_service_id === selected) : services

  if (!rows.some(row => row.crime_rate != null && (!selected || row.police_service_id === selected))) {
    return <div className="empty-chart">No published rate data available for this selection.</div>
  }
  return (
    <>
      <div className="chart-wrap">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <LineChart data={data} margin={{ top: 12, right: 12, bottom: 4, left: 0 }}>
            <CartesianGrid stroke="#e5eaf1" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="year" stroke="#718096" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
            <YAxis stroke="#718096" tick={{ fontSize: 11 }} tickLine={false} axisLine={false}
              domain={[0, 'auto']} width={66} />
            <Tooltip labelStyle={{ color: '#17243a', fontWeight: 700 }} />
            {shown.map(service => (
              <Line key={service.police_service_id} dataKey={service.police_service_id}
                name={service.police_service} type="linear"
                stroke={SERVICE_COLORS[service.police_service_id] ?? '#64748b'}
                strokeWidth={2.5} dot={{ r: 2 }} activeDot={{ r: 5 }}
                connectNulls={false} isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="series-legend">
        {shown.map(service => (
          <span key={service.police_service_id}>
            <i style={{ background: SERVICE_COLORS[service.police_service_id] ?? '#64748b' }} />
            {service.police_service}
          </span>
        ))}
      </div>
    </>
  )
}

function App() {
  const [dataset, setDataset] = useState<CrimeDataset | null>(null)
  const [geometry, setGeometry] = useState<Boundaries | null>(null)
  const [year, setYear] = useState(2025)
  const [violation, setViolation] = useState(DEFAULT_OFFENCE)
  const [selected, setSelected] = useState('')
  const [setupError, setSetupError] = useState('')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      getJSON<unknown>('crime_data.json', controller.signal),
      getJSON<Boundaries>('gta_boundaries.geojson', controller.signal),
    ]).then(([data, shapes]) => {
      if (controller.signal.aborted) return
      const loaded = createCrimeDataset(data)
      if (shapes.type !== 'FeatureCollection' || shapes.features?.length !== 5 ||
          loaded.metadata.services.some(service => !shapes.features.some(feature =>
            String(feature.properties?.police_service_id) === service.police_service_id &&
            feature.properties?.police_service === service.police_service &&
            ['Polygon', 'MultiPolygon'].includes(feature.geometry?.type)))) {
        throw new Error('The boundary file does not match the five police services.')
      }
      setDataset(loaded)
      setGeometry(shapes)
      setSetupError('')
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setSetupError(error instanceof Error ? error.message : 'Unable to initialize dashboard.')
      }
    })
    return () => controller.abort()
  }, [retry])

  const metadata = dataset?.metadata
  const current = useMemo(() => dataset ? makeSnapshot(dataset, year, violation) : null, [dataset, year, violation])
  const rows = current?.rows ?? []
  const history = current?.history ?? []
  const availableIncidents = rows.filter(row => row.total_incidents != null)
  const availableRates = rows.filter(row => row.crime_rate != null)
  const availableChanges = rows.filter(row => row.annual_change_pct != null)
  const total = availableIncidents.length ? availableIncidents.reduce((sum, row) => sum + (row.total_incidents ?? 0), 0) : null
  const highest = availableRates.reduce<CrimeRow | undefined>((best, row) =>
    !best || Number(row.crime_rate) > Number(best.crime_rate) ? row : best, undefined)
  const increases = availableChanges.filter(row => Number(row.annual_change_pct) > 0).length
  const selectedName = metadata?.services.find(service => service.police_service_id === selected)?.police_service
  const error = setupError
  const ready = Boolean(metadata && geometry && current && !error)
  const selectService = (id: string) => setSelected(previous => previous === id ? '' : id)

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <div className="brand-mark"><Activity size={26} strokeWidth={2.4} /></div>
            <div><strong>CrimeLens <span>GTA</span></strong><small>Police-reported crime analytics</small></div>
          </div>
          <span className={`server-status ${ready ? 'is-online' : ''}`}>
            <span className="status-dot" /> {error ? 'Data unavailable' : ready ? 'Public data · 2015–2025' : 'Loading data'}
          </span>
        </div>
      </header>
      <main className="dashboard">
        <div className="page-heading">
          <div><p className="section-context">Greater Toronto Area · 2015–2025</p><h1>Crime overview</h1></div>
          <div className="filters filters-with-search">
            <label>Year<select value={year} onChange={event => setYear(Number(event.target.value))}>
              {(metadata?.years ?? [2025]).slice().sort((a, b) => b - a).map(value => <option key={value} value={value}>{value}</option>)}
            </select></label>
            <OffenceFilter
              offences={metadata?.violations ?? [DEFAULT_OFFENCE]}
              value={violation}
              onChange={setViolation}
            />
          </div>
        </div>
        {error && <div className="error-banner" role="alert"><div><strong>Unable to load the dashboard</strong><p>{error}. Check your connection and reload the published data.</p></div><button onClick={() => { setDataset(null); setGeometry(null); setSetupError(''); setRetry(value => value + 1) }}>Retry</button></div>}
        <div className="selection-caption"><span>{offenceLabel(violation)}</span><span>{current ? `${rows.length} service records` : 'Loading selected data…'}</span></div>
        <section className="stats-grid" aria-label="Crime statistics">
          <div className="stat-card"><div className="stat-label"><Database size={16} /> Reported incidents</div><strong>{current ? formatNumber(total, 0) : '—'}</strong><p>{current ? `${availableIncidents.length} of 5 services reporting` : 'Loading data'}</p></div>
          <div className="stat-card"><div className="stat-label"><BarChart3 size={16} /> Highest published rate</div><strong>{current && highest ? formatNumber(highest.crime_rate) : '—'}</strong><p>{highest ? `${highest.police_service} · per 100k` : 'Per 100,000 population'}</p></div>
          <div className="stat-card"><div className="stat-label"><TrendingUp size={16} /> Services with rate increases</div><strong>{current && availableChanges.length ? `${increases} / ${availableChanges.length}` : '—'}</strong><p>Compared with previous year</p></div>
        </section>
        <div className="analysis-grid">
          <section className="panel map-panel">
            <div className="panel-heading"><div><h2><MapIcon size={18} /> Regional crime rates</h2><p>Click a police-service area to focus the trend chart.</p></div></div>
            {geometry && current ? <DashboardMap geometry={geometry} rows={rows} history={history} selected={selected} onSelect={selectService} revision={`${year}-${violation}-${retry}`} /> : <div className="empty-map">{error ? 'Map data unavailable' : 'Loading geographic data…'}</div>}
          </section>
          <section className="panel trend-panel">
            <div className="panel-heading"><div><h2><TrendingUp size={18} /> Historical crime rates</h2><p>{selectedName ?? 'All five police services'} · {RATE_UNIT}</p></div>
              {selected && <button className="small-button" onClick={() => setSelected('')}>Show all</button>}
            </div>
            {current && metadata ? <TrendChart rows={history} services={metadata.services} selected={selected} /> : <div className="empty-chart">Loading historical series…</div>}
            <p className="map-note">Missing rates are left as gaps rather than treated as zero. Annual rate changes are from the published source.</p>
          </section>
        </div>
        <section className="panel table-panel">
          <div className="panel-heading"><div><h2>Police-service comparison</h2><p>{year} · {offenceLabel(violation)}</p></div><span className="muted">Sorted by published crime rate</span></div>
          <div className="export-toolbar">
            <span>Download the selected offence for all five services. Missing values remain blank.</span>
            <div className="export-actions">
              <button type="button" className="small-button export-button"
                disabled={!current || !rows.length}
                onClick={() => downloadCrimeCsv(rows, violation, String(year))}>
                <Download size={15} /> {year} CSV
              </button>
              <button type="button" className="small-button export-button"
                disabled={!current || !history.length}
                onClick={() => downloadCrimeCsv(history, violation, '2015-2025')}>
                <Download size={15} /> 2015–2025 CSV
              </button>
            </div>
          </div>
          <div className="table-scroll">
            <table>
              <thead><tr><th>Police service</th><th className="numeric">Incidents</th><th className="numeric">Rate per 100k</th><th className="numeric">Annual rate change</th></tr></thead>
              <tbody>
                {rows.map(row => (
                  <tr key={row.police_service_id} className={selected === row.police_service_id ? 'active-row' : ''}>
                    <td><button className="service-button" onClick={() => selectService(row.police_service_id)} aria-pressed={selected === row.police_service_id}>
                      <i style={{ background: SERVICE_COLORS[row.police_service_id] ?? '#64748b' }} />{row.police_service}</button></td>
                    <td className="numeric">{formatNumber(row.total_incidents, 0)}</td>
                    <td className="numeric">{formatNumber(row.crime_rate)}</td>
                    <td className={`numeric ${row.annual_change_pct == null || row.annual_change_pct === 0 ? '' : row.annual_change_pct > 0 ? 'increase' : 'decrease'}`}>{formatChange(row.annual_change_pct)}</td>
                  </tr>
                ))}
                {!rows.length && <tr><td colSpan={4} className="empty-table">{current ? 'No matching records.' : 'Loading statistics…'}</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
        <CrimeAssistant year={year} violation={violation} selectedService={selectedName} dataset={dataset} ready={ready} />
        <footer className="data-footer">
          <strong>Data and methodology</strong>
          <p>Adapted from Statistics Canada, <a href="https://doi.org/10.25318/3510018001-eng">Table 35-10-0180-01</a>, Incident-based crime statistics, by detailed violations, police services in Ontario, reference years 2015–2025 (snapshot exported December 19, 2026). This does not constitute an endorsement by Statistics Canada of this product.</p>
          <p>Boundaries derived independently using QGIS from <a href="https://data.ontario.ca/dataset/municipal-boundaries">Ontario municipal boundaries (lower- and single-tier)</a>. Contains information licensed under the <a href="https://www.ontario.ca/page/open-government-licence-ontario">Open Government Licence – Ontario</a>. Municipal land-based approximations, not official police jurisdictions; Caledon is excluded from Peel. Rates describe police-reported incidents, not neighbourhood risk or exact incident locations.</p>
          <p>Independent portfolio project. Public-data snapshot, not a live police feed; analysis runs in the browser; optional AI interprets questions only. Not affiliated with or endorsed by any police service.</p>
        </footer>
      </main>
    </div>
  )
}

export default App
