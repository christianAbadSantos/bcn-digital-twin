import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
import Panel from './Panel.jsx'
import SourcesPanel from './SourcesPanel.jsx'
import AlertsPanel from './AlertsPanel.jsx'
import RoutePanel from './RoutePanel.jsx'
import Kpis from './Kpis.jsx'
import Dashboard from './Dashboard.jsx'
import Rail from './Rail.jsx'
import { useTwinData } from './useTwinData.js'
import { useLive } from './useLive.js'
import { SCENARIOS, recommendRoutes } from '../shared/engine.js'
import { detectTier } from './deviceTier.js'
import { useFiware } from './fiware.js'
import { useRodalies } from './useRodalies.js'
import { useReports, AuthButton, ReportButton, ReportDialog } from './reports.jsx'
import { useEmergency } from './useEmergency.js'
import EmergencyPanel from './EmergencyPanel.jsx'
import { useResidus } from './useResidus.js'
import ResidusPanel from './ResidusPanel.jsx'
import { useUrbanisme } from './urbanisme.js'
import UrbanismePanel from './UrbanismePanel.jsx'
import FloatPanel from './FloatPanel.jsx'
import AguaPanel, { useAgua, AguaLluvia, AguaBalance, AguaCausa, AguaCorte, AguaEscenaris } from './agua.jsx'
import { useFlota } from './useFlota.js'
import FlotaPanel from './FlotaPanel.jsx'
import BiciPanel from './BiciPanel.jsx'
import { useBici } from './useBici.js'
import { useAire } from './useAire.js'
import AirePanel from './AirePanel.jsx'
import SolPanel from './SolPanel.jsx'
import C15Panel from './C15Panel.jsx'
import { useC15 } from './useC15.js'
import EscenarioPanel from './EscenarioPanel.jsx'
import PreguntaPanel from './PreguntaPanel.jsx'
import { contextoGemelo } from '../shared/pregunta.js'
import { celdasGanadas, conServicio, resumen15, sinCeldasLejos } from '../shared/escenario.js'
import { grafoCarriles, longitudM, rutaBici } from '../shared/bici.js'
import { PLACES } from './geo.js'

// Cada vista se carga bajo demanda (maplibre y three pesan bastante)
const MapTwin = lazy(() => import('./MapTwin.jsx'))
const ThreeTwin = lazy(() => import('./ThreeTwin.jsx'))
// el entorno común de datos es otra aplicación (/cde/); el gemelo solo lee lo que tiene publicado
const CDE_URL = import.meta.env.VITE_CDE_URL || '/cde/'
const EDIFICIO_URL = import.meta.env.VITE_EDIFICIO_URL || '/edificio/'

const TILES3D_URL = import.meta.env.VITE_TILES3D_URL || ''
const GOOGLE_KEY = import.meta.env.VITE_GOOGLE_MAPS_KEY || ''
const HAS_TILES3D = Boolean(TILES3D_URL || GOOGLE_KEY)
const TIER = detectTier()

const CHIPS = {
  bld3d: 'Edificios 3D',
  terrain: 'Relieve 3D',
  sat: 'Ortofoto',
  tiles3d: 'Teselas 3D fotorrealistas',
  fiware: 'FIWARE',
  rodalies: 'Rodalies (real)',
  reports: 'Reportes',
  res: 'Residuos',
  urb: 'Urbanismo',
  agua: 'Agua y lluvia',
  flota: 'Flota (camiones)',
  urg: 'Urgencias',
  bim: 'Edificios BIM (CDE)',
  v16: 'Balizas V16 (real)',
  metro: 'Metro 3D',
  aire: 'Calidad del aire (real)',
  sol: 'Sol y sombra',
  c15: 'Ciudad de 15 minutos',
  trees: 'Árboles',
  bici: 'Carril bici',
  labels: 'Etiquetas',
  traffic: 'Tráfico',
  accidents: 'Accidentes',
  alerts: 'Alertas',
  rain: 'Radar lluvia',
  port: 'Puerto',
}
const AGUA_PANELS = { lluvia: 'Lluvia', balance: 'Balance de caudales', causa: 'Causa → efecto', corte: 'Corte A–A' }
const TAB_NOM = { fuentes: 'Fuentes', alertas: 'Alertas', urg: 'Urgencias', res: 'Residuos', urb: 'Urbanismo', agua: 'Agua y lluvia', flota: 'Flota', bici: 'Bici', aire: 'Aire', sol: 'Sol', c15: '15 min', esc: 'Escenarios', ia: 'Pregunta', ruta: 'Ruta', historico: 'Histórico' }
const SCENE_CHIPS = ['labels', 'metro', 'port', 'rain', 'accidents', 'fiware']

export default function App() {
  const data = useTwinData()
  const [scenario, setScenario] = useState('normal')
  const { snap: liveRaw, mode, paused, resume, hist } = useLive(scenario)
  const fiware = useFiware()
  const rodalies = useRodalies()
  const reports = useReports()
  const [picking, setPicking] = useState(false) // eligiendo punto para un reporte
  const [exportar, setExportar] = useState(false) // panel de exportación del entorno 3D
  const [reportPoint, setReportPoint] = useState(null)
  const emergency = useEmergency(liveRaw?.zones)
  const residus = useResidus()
  const [resFraccio, setResFraccio] = useState('all')

  const [view, setView] = useState('map')
  const [tab, setTab] = useState('fuentes')
  const [hour, setHour] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [focus, setFocus] = useState(null)
  const [sheet, setSheet] = useState(false) // panel inferior en móvil
  const [sel, setSel] = useState({ from: 'aeroport', to: 'catalunya' })
  const [layers, setLayers] = useState({ bld3d: true, terrain: TIER.key !== 'low', sat: false, fiware: true, rodalies: true, reports: true, res: true, urg: true, v16: true, tiles3d: false, bim: true, metro: true, trees: true, labels: true, traffic: true, accidents: true, alerts: true, rain: true, port: true, urb: false, agua: false, flota: false, bici: false, aire: true, sol: false, c15: false })
  const urbanisme = useUrbanisme(layers.urb)
  const agua = useAgua(layers.agua, liveRaw?.weather?.rain ?? 0)
  const aire = useAire()
  const c15 = useC15(layers.c15 || tab === 'c15' || tab === 'esc' || tab === 'ia')
  const [esc, setEsc] = useState({ items: [], tool: null }) // escenario what-if
  const [sol, setSol] = useState(() => { const n = new Date(); return { dia: n.toLocaleDateString('sv-SE'), min: n.getHours() * 60 + n.getMinutes() } })
  const [solInfo, setSolInfo] = useState(null)
  const solT = useMemo(() => new Date(`${sol.dia}T00:00`).getTime() + sol.min * 60e3, [sol])
  const onSolInfo = useCallback((i) => setSolInfo((p) => ({ ...i, curva: i.curva ?? p?.curva })), [])
  const bici = useBici(layers.bici || tab === 'bici' || tab === 'ruta' || tab === 'esc' || tab === 'ia')
  const flota = useFlota(layers.flota || tab === 'flota', liveRaw?.zones, emergency.beacons)
  // la fuente FIWARE se añade al resto (aparece en el panel Fuentes aunque no esté configurada)
  const live = useMemo(() => (liveRaw ? { ...liveRaw, alerts: [...liveRaw.alerts, ...aire.avisos], sources: [...liveRaw.sources, rodalies.source, fiware.source, reports.source, ...emergency.sources, residus.source, flota.source, aire.source], fiware, rodalies, reports, aire } : null), [liveRaw, fiware, rodalies, reports, emergency.sources, residus.source, flota.source, aire])

  // ---- paneles flotantes y modos de pantalla (estilo centro de control)
  const [fp, setFp] = useState({}) // paneles abiertos: { lluvia: true, 'tab:res': true, ... }
  const [zs, setZs] = useState([]) // orden de apilado
  const [present, setPresent] = useState(false)
  const [side, setSide] = useState(true)
  const front = (k) => setZs((z) => [...z.filter((x) => x !== k), k])
  const openFp = (k) => { setFp((f) => ({ ...f, [k]: true })); front(k) }
  const closeFp = (k) => setFp((f) => ({ ...f, [k]: false }))
  const toggleFp = (k) => (fp[k] ? closeFp(k) : openFp(k))
  const zOf = (k) => zs.indexOf(k) + 1
  useEffect(() => {
    if (!layers.agua) return
    setFp((f) => (Object.keys(AGUA_PANELS).some((k) => f[k] !== undefined) ? f : { ...f, lluvia: true, causa: true, balance: true }))
  }, [layers.agua])
  const fullscreen = () => {
    const r = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()
    r?.catch?.(() => {})
  }
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') setPresent(false) }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [])

  const ok = Boolean(data && !data.error)
  const [clock, setClock] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setClock(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  const warn = live ? live.alerts.filter((a) => a.sev === 'warn').length : 0
  const info = live ? live.alerts.filter((a) => a.sev === 'info').length : 0

  // si se llega desde el CDE (?lon=…&lat=…&z=…), el mapa vuela a ese edificio cuando ya está cargado
  useEffect(() => {
    if (!ok) return
    const q = new URLSearchParams(location.search)
    const lon = Number(q.get('lon')), lat = Number(q.get('lat'))
    if (!q.has('lon') || !Number.isFinite(lon) || !Number.isFinite(lat)) return
    const id = setTimeout(() => setFocus({ lon, lat, zoom: Number(q.get('z')) || 17.5, pitch: 60, t: Date.now() }), 3000)
    return () => clearTimeout(id)
  }, [ok])

  // al cargar, la línea de tiempo empieza en el día más lluvioso de 2024 (si hay datos de lluvia)
  useEffect(() => {
    if (ok) setHour(data.startHour)
  }, [ok])

  // reproducir: 3 horas cada 250 ms (un día cada ~2 s)
  useEffect(() => {
    if (!playing || !ok) return
    const id = setInterval(() => setHour((h) => (h + 3) % data.times.length), 250)
    return () => clearInterval(id)
  }, [playing, ok])

  const route = useMemo(() => (live ? recommendRoutes(sel.from, sel.to, live, { grafo: bici.grafo }) : null), [live, sel, bici.grafo])
  // ---- escenario what-if: el «después» con los mismos modelos que el «antes»
  const rutaNom = `${PLACES.find((p) => p.id === sel.from)?.name} → ${PLACES.find((p) => p.id === sel.to)?.name}`
  const escRes = useMemo(() => {
    if (!c15.datos || !bici.cob || !bici.red) return null
    const servicios = esc.items.filter((x) => x.tipo === 'servicio')
    const carriles = esc.items.filter((x) => x.tipo === 'carril')
    const d15 = servicios.reduce((d, s) => conServicio(d, s), c15.datos)
    const r0 = resumen15(c15.datos), r1 = resumen15(d15)
    const cambios = r1.distritos.map((d, k) => ({ nombre: d.nombre, antes: r0.distritos[k].pct15, despues: d.pct15 })).filter((d) => Math.abs(d.despues - d.antes) >= 0.05).sort((a, b) => (b.despues - b.antes) - (a.despues - a.antes))
    const km2 = (n) => (n * bici.cob.celda * bici.cob.celda) / 1e6
    const lejos = carriles.reduce((l, c) => sinCeldasLejos(l, c.a, c.b, bici.cob.umbral), bici.cob.celdasLejos)
    let ruta = null
    const o = PLACES.find((p) => p.id === sel.from), dst = PLACES.find((p) => p.id === sel.to)
    if (o && dst && o.id !== dst.id && bici.grafo) {
      const g1 = carriles.length ? grafoCarriles([...bici.red.tramos, ...carriles.map((c) => ({ id: c.id, coords: [c.a, c.b] }))]) : bici.grafo
      const a = rutaBici(bici.grafo, [o.lon, o.lat], [dst.lon, dst.lat]), b = rutaBici(g1, [o.lon, o.lat], [dst.lon, dst.lat])
      if (a && b) ruta = { antes: a.minutos, despues: b.minutos }
    }
    return { c15: { antes: r0, despues: r1, cambios, ganadas: celdasGanadas(c15.datos, d15) }, bici: { antes: km2(bici.cob.celdasLejos.length), despues: km2(lejos.length) }, ruta }
  }, [c15.datos, bici.cob, bici.red, bici.grafo, esc.items, sel])
  const escPick = (p) => {
    const t = esc.tool
    if (!t) return
    const id = `${Date.now()}`
    if (t.tipo === 'servicio') setEsc((e) => ({ items: [...e.items, { id, tipo: 'servicio', cat: t.cat, lon: p.lon, lat: p.lat }], tool: null }))
    else if (!t.a) setEsc((e) => ({ ...e, tool: { tipo: 'carril', a: [p.lon, p.lat] } }))
    else setEsc((e) => ({ items: [...e.items, { id, tipo: 'carril', a: t.a, b: [p.lon, p.lat], m: Math.round(longitudM([t.a, [p.lon, p.lat]])) }], tool: null }))
  }
  const toggle = (k) => setLayers((l) => ({ ...l, [k]: !l[k] }))
  const showUrb = () => setLayers((l) => ({ ...l, urb: true }))
  const goTab = (t) => {
    setTab(t)
    if (t === 'urb') showUrb()
    if (t === 'agua') setLayers((l) => ({ ...l, agua: true }))
    if (t === 'flota') setLayers((l) => ({ ...l, flota: true }))
    if (t === 'bici') setLayers((l) => ({ ...l, bici: true }))
    if (t === 'aire') setLayers((l) => ({ ...l, aire: true }))
    if (t === 'sol') setLayers((l) => ({ ...l, sol: true }))
    if (t === 'c15') setLayers((l) => ({ ...l, c15: true }))
  }
  const renderTab = (t) => (
    t === 'fuentes' ? <SourcesPanel live={live} mode={mode} hist={hist} paused={paused} onResume={resume} />
    : t === 'alertas' ? <AlertsPanel live={live} onFocus={onFocus} />
    : t === 'urg' ? <EmergencyPanel em={emergency} onFocus={onFocus} />
    : t === 'res' ? <ResidusPanel res={residus} fraccio={resFraccio} setFraccio={setResFraccio} onFocus={onFocus} />
    : t === 'urb' ? <UrbanismePanel urb={urbanisme} enabled={layers.urb} onEnable={showUrb} onFocus={onFocus} />
    : t === 'agua' ? <AguaPanel agua={agua} open={fp} onOpen={toggleFp} enabled={layers.agua} onEnable={() => setLayers((l) => ({ ...l, agua: true }))} />
    : t === 'flota' ? <FlotaPanel fl={flota} onFocus={onFocus} enabled={layers.flota} onEnable={() => setLayers((l) => ({ ...l, flota: true }))} />
    : t === 'bici' ? <BiciPanel bici={bici} enabled={layers.bici} onEnable={() => setLayers((l) => ({ ...l, bici: true }))} />
    : t === 'aire' ? <AirePanel aire={aire} onFocus={onFocus} />
    : t === 'ia' ? <PreguntaPanel contexto={() => contextoGemelo(live, { c15: c15.datos, bici: bici.cob && { km: bici.red?.km, distritos: bici.cob.distritos }, sol: layers.sol ? solInfo : null })} />
    : t === 'esc' ? <EscenarioPanel esc={esc} setEsc={setEsc} res={escRes} cargando={!c15.datos || !bici.cob} rutaNom={rutaNom} />
    : t === 'c15' ? <C15Panel c15={c15} enabled={layers.c15} onEnable={() => setLayers((l) => ({ ...l, c15: true }))} />
    : t === 'sol' ? <SolPanel sol={sol} setSol={setSol} info={solInfo} enabled={layers.sol} onEnable={() => setLayers((l) => ({ ...l, sol: true }))} temp={liveRaw?.weather?.temp} />
    : t === 'ruta' ? <RoutePanel sel={sel} setSel={setSel} route={route} live={live} />
    : t === 'historico' ? <Panel data={data} hour={hour} onPick={setHour} />
    : null
  )
  const chips = view === 'map' ? Object.keys(CHIPS).filter((k) => k !== 'labels' && (k !== 'tiles3d' || HAS_TILES3D)) : SCENE_CHIPS
  const showTimeline = view === 'scene' || (view === 'map' && tab === 'historico')
  const crit = live ? live.alerts.filter((a) => a.sev === 'crit').length : 0

  const onFocus = (f) => {
    setView('map')
    setFocus(f)
    setSheet(false)
  }
  const goView = (v) => {
    setView(v)
    setSheet(false)
  }

  return (
    <div className={`app ${present ? 'present' : ''} ${side ? '' : 'noside'}`}>
      <header className="top">
        <div className="brand"><span className="logo" />Digital Twin<small>Barcelona</small></div>
        <nav className="nav">
          <button className={view === 'map' ? 'on' : ''} onClick={() => goView('map')}>Mapa 3D</button>
          <button className={view === 'scene' ? 'on' : ''} onClick={() => goView('scene')}>Escena 3D</button>
          <button className={view === 'dash' ? 'on' : ''} onClick={() => goView('dash')}>Dashboard</button>
          <a className="navlink" href={CDE_URL} title="Entorno común de datos (ISO 19650): modelos IFC, decisiones de obra, mantenimiento">CDE ↗</a>
          <a className="navlink" href={EDIFICIO_URL} title="Gemelo del edificio: plantas, mapa térmico por sala y puntos del BMS sobre el modelo IFC">Edificio ↗</a>
        </nav>
        <div className="top-r">
          <span className="pill">Datos reales + simulados</span>
          <label className="scn">
            Escenario
            <select value={scenario} onChange={(e) => setScenario(e.target.value)}>
              {Object.entries(SCENARIOS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
            </select>
          </label>
          <span className="clock">{clock.toLocaleTimeString('es-ES')}</span>
          <AuthButton />
        </div>
      </header>

      {view === 'dash' ? (
        ok ? <Dashboard data={data} live={live} mode={mode} scenarioLabel={SCENARIOS[scenario].label} /> : <div className="gate"><div className="card">Cargando datos…</div></div>
      ) : (<>
      <Kpis live={live} data={ok ? data : null} />

      <div className="main">
        <Rail live={live} onFocus={onFocus} />
        <div className="view">
          <div className="toolbar">
            {view === 'map' && <ReportButton picking={picking} onStart={() => setPicking(true)} onCancel={() => setPicking(false)} />}
            {view === 'map' && <button className="chip" onClick={() => setFocus({ port: true, t: Date.now() })}>Encuadrar puerto</button>}
            {view === 'map' && <button className={`chip ${exportar ? 'on' : ''}`} onClick={() => setExportar((x) => !x)} title="Descarga edificios, relieve, calles y árboles de una zona en DXF, OBJ o STL">Exportar entorno 3D</button>}
            {chips.map((k) => (
              <button key={k} className={`chip ${layers[k] ? 'on' : ''}`} onClick={() => toggle(k)}>{CHIPS[k]}</button>
            ))}
          </div>
          {!data ? (
            <div className="gate"><div className="card">Cargando accidentes y lluvia de 2024…</div></div>
          ) : data.error ? (
            <div className="gate"><div className="card"><p className="err">No se pudieron cargar los accidentes reales ({data.error}).</p><p className="muted">Comprueba que existe public/data/accidents-2024.json.</p></div></div>
          ) : (
            <Suspense fallback={<div className="gate"><div className="card">Cargando vista…</div></div>}>
              {view === 'map' ? (
                <MapTwin data={data} hour={hour} layers={layers} live={live} emergency={emergency} residus={layers.res ? residus : null} resFraccio={resFraccio} urbanisme={urbanisme} onUrbPick={(p) => { urbanisme.tria(p); setTab('urb') }} agua={layers.agua ? agua : null} onAguaPick={(c) => { agua.setSel(c); if (!layers.urb) setTab('agua') }} flota={layers.flota ? flota : null} onFlotaPick={(id) => { flota.setSelId(id); setTab('flota') }} focus={focus} route={tab === 'ruta' ? route : null} tilesUrl={TILES3D_URL} googleKey={GOOGLE_KEY} tier={TIER.key} exportar={exportar} onCerrarExportar={() => setExportar(false)} bici={bici} solT={solT} onSolInfo={onSolInfo} c15={c15} esc={tab === 'esc' ? { ...esc, ganadas: escRes?.c15.ganadas || [] } : null}
                  picking={picking || (tab === 'esc' && !!esc.tool)} onPick={(p) => { if (tab === 'esc' && esc.tool) return escPick(p); setPicking(false); setReportPoint(p) }} />
              ) : (
                <ThreeTwin data={data} hour={hour} layers={layers} live={live} />
              )}
            </Suspense>
          )}
          {view === 'map' && ok && (
            <>
              {layers.agua && agua.r && <AguaEscenaris agua={agua} />}
              <nav className="dock" aria-label="Paneles">
                <button className={Object.values(fp).some(Boolean) ? 'on' : ''} onClick={() => (Object.values(fp).some(Boolean) ? setFp({}) : layers.agua ? setFp({ lluvia: true, causa: true, balance: true }) : goTab('agua'))}>▤ Paneles</button>
                <button onClick={fullscreen}>⛶ Pantalla completa</button>
                <button className={present ? 'on' : ''} onClick={() => setPresent((v) => !v)}>▶ Presentación</button>
                <button className={side ? 'on' : ''} onClick={() => setSide((v) => !v)}>◧ Panel lateral</button>
                {layers.agua && Object.entries(AGUA_PANELS).map(([k, t]) => <button key={k} className={`sub ${fp[k] ? 'on' : ''}`} onClick={() => toggleFp(k)}>{t}</button>)}
                <button onClick={() => { setLayers((l) => ({ ...l, agua: true })); setFp({ lluvia: true, causa: true, balance: true, corte: true }) }}>✓ Mostrar todo</button>
                <button onClick={() => setFp({})}>✕ Ocultar todo</button>
              </nav>
              {layers.agua && agua.r && <>
                {fp.lluvia && <FloatPanel id="lluvia" title="Intensidad de la lluvia" sub={`${Math.round(agua.r.mmh)} mm/h`} def={{ x: 12, y: 96, w: 300, h: 300 }} z={zOf('lluvia')} onFocus={() => front('lluvia')} onClose={() => closeFp('lluvia')}><AguaLluvia agua={agua} /></FloatPanel>}
                {fp.balance && <FloatPanel id="balance" title="Balance de caudales" sub={`red ${Math.round(agua.r.total.us * 100)} %`} def={{ x: 324, y: 96, w: 360, h: 330 }} z={zOf('balance')} onFocus={() => front('balance')} onClose={() => closeFp('balance')}><AguaBalance agua={agua} /></FloatPanel>}
                {fp.causa && <FloatPanel id="causa" title="Causa → efecto · en vivo" def={{ x: 12, y: 408, w: 560, h: 290 }} z={zOf('causa')} onFocus={() => front('causa')} onClose={() => closeFp('causa')}><AguaCausa agua={agua} /></FloatPanel>}
                {fp.corte && <FloatPanel id="corte" title="Corte A–A · calle tipo" def={{ x: 696, y: 96, w: 440, h: 380 }} z={zOf('corte')} onFocus={() => front('corte')} onClose={() => closeFp('corte')}><AguaCorte agua={agua} /></FloatPanel>}
              </>}
              {Object.keys(TAB_NOM).filter((t) => fp['tab:' + t]).map((t, i) => (
                <FloatPanel key={t} id={'tab:' + t} title={TAB_NOM[t]} def={{ x: 60 + i * 30, y: 120 + i * 30, w: 360, h: 460 }} z={zOf('tab:' + t)} onFocus={() => front('tab:' + t)} onClose={() => closeFp('tab:' + t)}
                  actions={<button type="button" title="Volver al panel lateral" aria-label="Volver al panel lateral" onClick={() => { closeFp('tab:' + t); setSide(true); setTab(t) }}>⇥</button>}>
                  <div className="fp-tab">{renderTab(t)}</div>
                </FloatPanel>
              ))}
              {present && <button className="present-x" onClick={() => setPresent(false)}>Salir de la presentación (Esc)</button>}
            </>
          )}
        </div>

        <aside className={`panel ${sheet ? 'open' : ''}`}>
          <button className="sheet-x" onClick={() => setSheet(false)} aria-label="Cerrar panel">Cerrar ✕</button>
          <nav className="ptabs">
            <button className={tab === 'fuentes' ? 'on' : ''} onClick={() => setTab('fuentes')}>Fuentes</button>
            <button className={tab === 'alertas' ? 'on' : ''} onClick={() => setTab('alertas')}>
              Alertas{live && live.alerts.length > 0 && <span className={`badge2 ${crit ? 'crit' : ''}`}>{live.alerts.length}</span>}
            </button>
            <button className={tab === 'urg' ? 'on' : ''} onClick={() => setTab('urg')}>Urgencias</button>
            <button className={tab === 'res' ? 'on' : ''} onClick={() => setTab('res')}>Residuos</button>
            <button className={tab === 'urb' ? 'on' : ''} onClick={() => goTab('urb')}>Urbanismo</button>
            <button className={tab === 'agua' ? 'on' : ''} onClick={() => goTab('agua')}>Agua</button>
            <button className={tab === 'flota' ? 'on' : ''} onClick={() => goTab('flota')}>Flota</button>
            <button className={tab === 'bici' ? 'on' : ''} onClick={() => goTab('bici')}>Bici</button>
            <button className={tab === 'aire' ? 'on' : ''} onClick={() => goTab('aire')}>Aire</button>
            <button className={tab === 'sol' ? 'on' : ''} onClick={() => goTab('sol')}>Sol</button>
            <button className={tab === 'c15' ? 'on' : ''} onClick={() => goTab('c15')}>15 min</button>
            <button className={tab === 'esc' ? 'on' : ''} onClick={() => setTab('esc')}>Escenarios</button>
            <button className={tab === 'ia' ? 'on' : ''} onClick={() => setTab('ia')}>Pregunta</button>
            <button className={tab === 'ruta' ? 'on' : ''} onClick={() => setTab('ruta')}>Ruta</button>
            <button className={tab === 'historico' ? 'on' : ''} onClick={() => setTab('historico')}>Histórico</button>
          </nav>
          {view === 'map' && <button className="undock" onClick={() => { openFp('tab:' + tab); setSide(false) }} title="Abrir esta pestaña como panel flotante sobre el mapa">⧉ Sacar como panel flotante</button>}
          {fp['tab:' + tab] ? <div className="calm">Esta pestaña está abierta como panel flotante sobre el mapa.</div> : renderTab(tab)}
        </aside>
      </div>

      </>)}

      {showTimeline && (
        <footer className="bar">
          <button className="btn" onClick={() => setPlaying((p) => !p)} disabled={!ok}>{playing ? '⏸ Pausa' : '▶ Reproducir'}</button>
          <input type="range" min="0" max={ok ? data.times.length - 1 : 0} value={hour} onChange={(e) => setHour(Number(e.target.value))} disabled={!ok} />
          <span className="time">{ok ? data.times[hour].replace('T', ' ') : '—'}</span>
        </footer>
      )}

      {reportPoint && <ReportDialog point={reportPoint} onClose={() => setReportPoint(null)} onSent={() => setTimeout(reports.reload, 2500)} />}

      <footer className="status">
        <span className="sv"><i className="d bad" />{crit} críticas</span>
        <span className="sv"><i className="d warn" />{warn} altas</span>
        <span className="sv"><i className="d info" />{info} info</span>
        <span className="st-msg">{live && live.alerts[0] ? live.alerts[0].title : 'Sin alertas activas'}</span>
        <span className="st-r">{mode === 'backend' ? 'Backend Cloudflare' : 'Motor local'} · actualiza cada 5 s{paused ? ' (en pausa)' : ''}</span>
      </footer>

      <nav className="mnav">
        <button className={view === 'map' && !sheet ? 'on' : ''} onClick={() => goView('map')}><i>◎</i>Mapa</button>
        <button className={view === 'scene' ? 'on' : ''} onClick={() => goView('scene')}><i>▣</i>Escena 3D</button>
        <button className={view === 'dash' ? 'on' : ''} onClick={() => goView('dash')}><i>▤</i>Dashboard</button>
        <button className={sheet ? 'on' : ''} onClick={() => { if (view === 'dash') setView('map'); setSheet((v) => !v) }}>
          <i>☰</i>Panel{live && live.alerts.length > 0 && <span className={`badge2 ${crit ? 'crit' : ''}`}>{live.alerts.length}</span>}
        </button>
      </nav>
    </div>
  )
}
