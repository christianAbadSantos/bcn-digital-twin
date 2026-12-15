import React, { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { CENTER, PORT_BOUNDS, PORT_PINS, PORT_POLY, RAIL_LINES } from './geo.js'
import { PORT_BIM, PORT_BIM_CATALOG } from './portBim.js'
import ExportarEntorno from './ExportarEntorno.jsx'
import { EPIGRAFES, GUIA, TIPOLOGIAS } from '../shared/pde.js'
import { createMetroLayer } from './metroLayer.js'
import { createTreesLayer } from './treesLayer.js'
import { DEM_SOURCES, IMAGERY } from './tileMath.js'
import { REPORT_TYPES } from '../shared/reportsConfig.js'
import { GRUPS } from './urbanisme.js'
import { DEPOSITS, ESTAT_COLOR } from './agua.jsx'
import { GATEWAYS } from '../shared/lorawan.js'
import { hhmm as hhmmMin } from '../shared/flota.js'
import { localToLonLat } from './hospitalGeo.js'
import { COLOR_TIPO, NOM_TIPO } from './useBici.js'
import { BANDAS, CONTAMINANTES, NOM_CONT } from '../shared/aire.js'
import { NOM15 } from '../shared/ciudad15.js'
import { ESCALA15 } from './useC15.js'
import { curvaSombra, pctSombra, posicionSol, sombraEdificio } from '../shared/sol.js'

// edificios publicados en el entorno común de datos (otra aplicación): /cde/publicados.json
const CDE_URL = import.meta.env.VITE_CDE_URL || '/cde/'
const EDIFICIO_URL = import.meta.env.VITE_EDIFICIO_URL || '/edificio/'
// ficha de un modelo del Port según la Guía BIM de Puertos del Estado (set 01 y 05 de la tabla 26)
const fichaPde = (m) => {
  const f = m.pde || {}
  const fila = (k, v) => `<tr><td style="color:#667085;padding:1px 8px 1px 0">${esc(k)}</td><td><b>${esc(v)}</b></td></tr>`
  return `<b>${esc(m.name)}</b><br><small>Biblioteca IFC del Port de Barcelona · ${esc(m.f)}</small>`
    + `<div style="margin:6px 0 2px;font-weight:600;color:#0e7490">Ficha · ${esc(GUIA.titulo)}</div><table style="font-size:12px">`
    + fila('01_03 Estado', 'Existente') + fila('01_05 Tipología', TIPOLOGIAS[f.tipologia]?.nom || '—') + fila('01_06 Disciplina', f.disciplina || '—')
    + fila('05_03_01 Epígrafe contable', f.epigrafe ? `${f.epigrafe} · ${EPIGRAFES[f.epigrafe] || ''}` : '—') + fila('Modelos', Object.keys(m.size).join(' · '))
    + `</table><small style="color:#667085">Propuesta del gemelo: los IFC del catálogo no traen el set de propiedades PdE ni georreferencia.</small><br><a href="${esc(PORT_BIM_CATALOG)}" target="_blank" rel="noreferrer">Catálogo del Port ↗</a>`
}
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
function bimFeatures(pub) {
  const out = []
  for (const p of pub.proyectos || []) {
    const h = { lat: p.origen.lat, lon: p.origen.lon, trueNorth: [Math.cos((p.rumbo * Math.PI) / 180), Math.sin((p.rumbo * Math.PI) / 180)] }
    const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([a, b]) => localToLonLat(h, (a * p.planta.ancho) / 2, (b * p.planta.fondo) / 2))
    const info = `<b>${esc(p.codigo)} · ${esc(p.nombre)}</b><br>${esc(p.tipo)} · ${esc(p.fase)}<br>${p.publicados.map((m) => `${esc(m.titulo)}: <b>${esc(m.revision)}</b> (${esc(m.idoneidad)})`).join('<br>')}<br><a href="${esc(new URL(EDIFICIO_URL, location.href).href)}">Gemelo del edificio (BMS) →</a><br><a href="${esc(new URL(p.enlace || CDE_URL, location.href).href)}">Abrir en el CDE →</a>`
    p.plantas.forEach((pl, i) => out.push({ type: 'Feature', properties: { base: pl.base, top: pl.top, color: i === p.plantas.length - 1 ? '#5b6270' : i % 2 ? '#f6c35a' : '#f0a92e', info, nom: i === 0 ? `${p.codigo} · BIM` : '' }, geometry: { type: 'Polygon', coordinates: [ring] } }))
  }
  return out
}

// Mapa libre: teselas vectoriales de OpenStreetMap servidas por OpenFreeMap (sin clave).
const STYLE = 'https://tiles.openfreemap.org/styles/liberty'

const EMPTY = { type: 'FeatureCollection', features: [] }
const pt = (lon, lat, props = {}) => ({ type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: [lon, lat] } })
const SEV_COLOR = ['match', ['get', 'sev'], 'crit', '#d03b3b', 'warn', '#fab219', '#2a78d6']

// qué capas del mapa controla cada interruptor
const GROUPS = {
  bld3d: ['bld3d'],
  metro: ['metro-line', 'metro-stations', 'metro3d'],
  terrain: ['hillshade'],
  sat: ['sat'],
  fiware: ['fiware-halo', 'fiware-dot'],
  rodalies: ['rodalies-dot', 'rodalies-label'],
  reports: ['reports-halo', 'reports-dot'],
  v16: ['v16-halo', 'v16-dot', 'v16-label'],
  res: ['pcritic', 'res-route', 'res-dot', 'res-stop', 'pverd', 'pverd-label', 'res-base', 'res-base-label'],
  urg: ['amb-route', 'apron-fill', 'bays-fill', 'bays-line', 'bays-label', 'hosp-dot', 'hosp-label', 'amb-dot', 'amb-label'],
  trees: ['trees3d'],
  traffic: ['zones-circle'],
  accidents: ['acc-heat', 'acc-now-dot', 'inc-halo', 'inc-dot'],
  alerts: ['alerts-ring'],
  rain: ['radar'],
  port: ['port-fill', 'port-line', 'portbim-dot', 'portbim-lbl'],
  urb: ['urb-fill', 'urb-line', 'urb-sel', 'cat-parcel', 'bld-sel'],
  agua: ['agua-fill', 'agua-line', 'agua-sel', 'agua-dep-halo', 'agua-dep', 'agua-dep-lbl'],
  bim: ['bim-ext', 'bim-lbl'],
  bici: ['bici-carril'],
  aire: ['aire-halo', 'aire-dot', 'aire-lbl'],
  sol: ['sol-sombra'],
  c15: ['c15-celda'],
  flota: ['fl-route', 'fl-link', 'fl-gw', 'fl-gw-lbl', 'fl-inc-halo', 'fl-inc', 'fl-stop', 'fl-stop-lbl', 'fl-depot', 'fl-depot-lbl', 'fl-truck', 'fl-truck-lbl'],
}


// Estilo base (OpenFreeMap "liberty") pasado a una gama clara y sobria, a juego con la interfaz:
// grises muy claros, agua azul pálido, verde apagado y calles blancas. Así destacan los datos encima.
// Se decide por el nombre de cada capa; si alguna propiedad no existe se ignora.
function styleBase(map) {
  const set = (id, prop, val) => { try { map.setPaintProperty(id, prop, val) } catch { /* sin esa propiedad */ } }
  for (const l of map.getStyle().layers) {
    const id = l.id
    if (l.type === 'background') set(id, 'background-color', '#f2f3f5')
    else if (l.type === 'fill') {
      const c = /water|ocean|sea|lake|river/i.test(id) ? '#d3e3f1'
        : /park|wood|forest|grass|green|landcover|garden|pitch|golf|cemetery|scrub/i.test(id) ? '#e1ebdc'
        : /building/i.test(id) ? '#e4e6ea'
        : /aeroway|runway|taxiway/i.test(id) ? '#e6e8ec'
        : '#eef0f2'
      set(id, 'fill-color', c)
      set(id, 'fill-outline-color', c)
    } else if (l.type === 'line') {
      const c = /water|river|stream|canal/i.test(id) ? '#bcd3e8'
        : /casing/i.test(id) ? '#dde0e5'
        : /motorway|trunk|primary/i.test(id) ? '#ffffff'
        : /secondary|tertiary/i.test(id) ? '#ffffff'
        : /rail|transit|subway/i.test(id) ? '#c7cbd2'
        : /boundary|admin/i.test(id) ? '#c3c7cf'
        : /road|street|path|bridge|tunnel|service|minor|link|pedestrian|track/i.test(id) ? '#ffffff'
        : null
      if (c) set(id, 'line-color', c)
    } else if (l.type === 'symbol') {
      set(id, 'text-color', '#5b6372')
      set(id, 'text-halo-color', '#ffffff')
      set(id, 'icon-opacity', 0.55)
    }
  }
}

// primera capa de líneas o símbolos del estilo base (para insertar debajo los rásteres)
function firstLineOrSymbol(map) {
  return map.getStyle().layers.find((l) => l.type === 'line' || l.type === 'symbol')?.id
}

function accidentsGeo(accidents, from, to) {
  return { type: 'FeatureCollection', features: accidents.filter((a) => a.hourIdx >= from && a.hourIdx <= to).map((a) => pt(a.lon, a.lat, { sev: a.sev })) }
}

const BAY_COLOR = ['match', ['get', 'state'], 'ocupada', '#d03b3b', 'reservada', '#fab219', '#0ca30c']
const hhmm = (ms) => (ms ? new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : '—')

// urbanismo: color de cada grupo de calificación y límites de parcela del Catastro (WMS, permite CORS)
const URB_COLOR = ['match', ['get', 'g'], ...GRUPS.flatMap((g) => [g.k, g.color]), '#c3c9d3']
const CATASTRO_WMS = 'https://ovc.catastro.meh.es/Cartografia/WMS/ServidorWMS.aspx?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=Catastro&STYLES=&FORMAT=image/png&TRANSPARENT=true&SRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256'
// capas con su propio clic: si el clic cae en una de ellas no se abre la ficha de urbanismo
// las teselas de OpenFreeMap agrupan muchos edificios en un MultiPolygon: nos quedamos con el que contiene el clic
function inRing(pt, ring) {
  let ok = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j]
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) ok = !ok
  }
  return ok
}
function polyAt(g, pt) {
  if (!g || g.type !== 'MultiPolygon') return g
  const c = g.coordinates.find((p) => inRing(pt, p[0]))
  return c ? { type: 'Polygon', coordinates: c } : null
}
const CLICKABLE = ['fiware-dot', 'rodalies-dot', 'reports-dot', 'res-dot', 'pcritic', 'pverd', 'res-base', 'hosp-dot', 'amb-dot', 'v16-dot', 'bays-fill', 'zones-circle', 'fl-truck', 'fl-stop', 'fl-gw', 'fl-depot']
const FL_STOP_COLOR = ['match', ['get', 'st'], 'entregado', '#0ca30c', 'tarde', '#d03b3b', '#ffffff']

const FILL_COLOR = ['step', ['get', 'n'], '#0ca30c', 50, '#fab219', 80, '#ec835a', 100, '#d03b3b']
const FRACCIO_ES = { Rebuig: 'Resto', Envasos: 'Envases', Paper: 'Papel y cartón', Vidre: 'Vidrio', Organica: 'Orgánica' }
const FRACCIO_TINT = { Rebuig: '#6b7280', Envasos: '#e2b100', Paper: '#2a78d6', Vidre: '#0ca30c', Organica: '#8a5a2b' }

export default function MapTwin({ data, hour, layers, live, emergency, residus, resFraccio = 'all', urbanisme, onUrbPick, agua, onAguaPick, flota, onFlotaPick, focus, solT = null, onSolInfo, c15, esc = null, route, tilesUrl, googleKey, tier = 'mid', picking = false, onPick, exportar = false, onCerrarExportar, bici }) {
  const box = useRef(null)
  const mapRef = useRef(null)
  const liveRef = useRef(live)
  const dataRef = useRef(data)
  liveRef.current = live
  dataRef.current = data
  const [ready, setReady] = useState(false)
  const [msg, setMsg] = useState('')
  const [trees, setTrees] = useState(null)
  const [credits, setCredits] = useState('')
  const portPins = useRef([])
  const labelsBox = useRef(null)
  const metroRef = useRef(null)
  const pickRef = useRef(null)
  pickRef.current = picking ? onPick : null
  const urbPickRef = useRef(null)
  urbPickRef.current = onUrbPick
  const aguaPickRef = useRef(null)
  aguaPickRef.current = onAguaPick
  const flPickRef = useRef(null)
  flPickRef.current = onFlotaPick

  // ---- crear el mapa una vez
  useEffect(() => {
    const map = new maplibregl.Map({
      container: box.current,
      style: STYLE,
      center: [CENTER.lon, CENTER.lat],
      zoom: 12.6,
      pitch: 60,
      bearing: -20,
      maxPitch: 80,
      attributionControl: { compact: true },
    })
    mapRef.current = map
    if (import.meta.env.DEV) window.__map = map // para depurar desde la consola en local
    map.addControl(new maplibregl.NavigationControl(), 'top-left')
    map.on('error', (e) => {
      const m = e?.error?.message || ''
      if (/style|openfreemap|Failed to fetch/i.test(m)) setMsg('No se pudo cargar el mapa base (OpenFreeMap). Revisa la conexión.')
    })

    map.on('load', () => {
      const style = map.getStyle()
      try { styleBase(map) } catch { /* si falla, queda el estilo original */ }
      // el estilo trae sus propios edificios 3D: los ocultamos y dibujamos los nuestros (con interruptor)
      style.layers.filter((l) => l.type === 'fill-extrusion').forEach((l) => map.setLayoutProperty(l.id, 'visibility', 'none'))
      const vec = Object.keys(style.sources).find((k) => style.sources[k].type === 'vector')
      if (vec) {
        map.addLayer({
          id: 'bld3d',
          type: 'fill-extrusion',
          source: vec,
          'source-layer': 'building',
          minzoom: 13,
          paint: {
            'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 8], 0, '#f4f5f7', 60, '#d5dbe4', 150, '#b9c3d1'],
            'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 8],
            'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
            'fill-extrusion-opacity': 0.95,
          },
        })
      }

      // ---- urbanismo: calificación del suelo (debajo de los edificios), parcelas del Catastro y edificio elegido
      const below = map.getLayer('bld3d') ? 'bld3d' : undefined
      map.addSource('urb', { type: 'geojson', data: EMPTY, generateId: true, attribution: 'Calificación: Mapa Urbanístic de Catalunya (Generalitat)' })
      map.addLayer({ id: 'urb-fill', type: 'fill', source: 'urb', layout: { visibility: 'none' }, paint: { 'fill-color': URB_COLOR, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 11, 0.6, 16, 0.5] } }, below)
      map.addLayer({ id: 'urb-line', type: 'line', source: 'urb', minzoom: 14, layout: { visibility: 'none' }, paint: { 'line-color': '#ffffff', 'line-width': 0.8, 'line-opacity': 0.8 } }, below)
      map.addSource('cat-parcel', { type: 'raster', tiles: [CATASTRO_WMS], tileSize: 256, minzoom: 16, attribution: 'Parcelas: Dirección General del Catastro' })
      map.addLayer({ id: 'cat-parcel', type: 'raster', source: 'cat-parcel', minzoom: 16, layout: { visibility: 'none' }, paint: { 'raster-opacity': 0.55 } }, below)
      map.addSource('urb-sel', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'urb-sel', type: 'line', source: 'urb-sel', layout: { visibility: 'none', 'line-join': 'round' }, paint: { 'line-color': '#101828', 'line-width': 2.5, 'line-dasharray': [2, 1] } }, below)
      map.addSource('bld-sel', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'bld-sel', type: 'fill-extrusion', source: 'bld-sel', layout: { visibility: 'none' }, paint: { 'fill-extrusion-color': '#6250d6', 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': ['get', 'b'], 'fill-extrusion-opacity': 0.9 } })
      map.on('click', (e) => {
        if (pickRef.current || !layersRef.current.urb || !urbPickRef.current) return
        const p = e.point
        if (map.queryRenderedFeatures(p, { layers: CLICKABLE.filter((id) => map.getLayer(id)) }).length) return
        const z = map.queryRenderedFeatures(p, { layers: ['urb-fill'] })[0]
        // edificio cuya huella contiene el punto del suelo bajo el clic (en 3D, el primero que toca el
        // rayo puede ser la fachada de otro edificio); si el clic cae en un patio o en la calle, ninguno
        const ll = [e.lngLat.lng, e.lngLat.lat]
        let bld = null
        if (map.getLayer('bld3d') && layersRef.current.bld3d) {
          for (const f of map.queryRenderedFeatures([[p.x - 60, p.y - 60], [p.x + 60, p.y + 60]], { layers: ['bld3d'] })) {
            const g = f.geometry.type === 'Polygon' ? (inRing(ll, f.geometry.coordinates[0]) ? f.geometry : null) : polyAt(f.geometry, ll)
            if (g) { bld = { geometry: g, h: f.properties.render_height ?? 8, b: f.properties.render_min_height ?? 0 }; break }
          }
        }
        urbPickRef.current({ lon: ll[0], lat: ll[1], idx: z ? z.id : null, bld })
      })

      // ---- agua y lluvia: distritos coloreados por el uso de la red y depósitos anti-inundación
      map.addSource('agua', { type: 'geojson', data: EMPTY, attribution: 'Distritos: Open Data BCN' })
      map.addLayer({ id: 'agua-fill', type: 'fill', source: 'agua', layout: { visibility: 'none' }, paint: { 'fill-color': ['interpolate', ['linear'], ['get', 'us'], 0, '#7cc58a', 0.8, ESTAT_COLOR.alt, 1, ESTAT_COLOR.ple, 1.6, ESTAT_COLOR.inunda, 2.4, '#7a1515'], 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 11, 0.42, 15, 0.22] } }, below)
      map.addLayer({ id: 'agua-line', type: 'line', source: 'agua', layout: { visibility: 'none' }, paint: { 'line-color': '#ffffff', 'line-width': 1.5, 'line-opacity': 0.9 } }, below)
      map.addLayer({ id: 'agua-sel', type: 'line', source: 'agua', filter: ['==', ['get', 'codi'], ''], layout: { visibility: 'none', 'line-join': 'round' }, paint: { 'line-color': '#101828', 'line-width': 3, 'line-dasharray': [2, 1] } })
      map.addSource('agua-dep', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'agua-dep-halo', type: 'circle', source: 'agua-dep', layout: { visibility: 'none' }, paint: { 'circle-radius': ['+', ['get', 'r'], 10], 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': ['case', ['>=', ['get', 'fill'], 1], '#d03b3b', '#2a78d6'], 'circle-stroke-width': ['case', ['>=', ['get', 'fill'], 1], 4, 0], 'circle-stroke-opacity': 0.85 } })
      map.addLayer({ id: 'agua-dep', type: 'circle', source: 'agua-dep', layout: { visibility: 'none' }, paint: { 'circle-radius': ['get', 'r'], 'circle-color': ['interpolate', ['linear'], ['get', 'fill'], 0, '#bfe0f7', 0.7, '#4fa3e0', 1, '#d03b3b'], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 } })
      map.addLayer({ id: 'agua-dep-lbl', type: 'symbol', source: 'agua-dep', layout: { visibility: 'none', 'text-field': ['get', 'label'], 'text-size': 11, 'text-offset': [0, 1.6], 'text-anchor': 'top', 'text-font': ['Noto Sans Bold'], 'text-max-width': 14 }, paint: { 'text-color': '#184f95', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 } })
      map.on('click', 'agua-fill', (e) => { if (!pickRef.current && e.features[0]) aguaPickRef.current?.(e.features[0].properties.codi) })

      // metro: líneas + estaciones
      map.addSource('metro', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: RAIL_LINES.map((l) => ({ type: 'Feature', properties: { color: l.color }, geometry: { type: 'LineString', coordinates: l.coords } })) },
      })
      map.addLayer({ id: 'metro-line', type: 'line', source: 'metro', paint: { 'line-color': ['get', 'color'], 'line-width': 3.5, 'line-opacity': 0.9 } })
      map.addSource('stations', { type: 'geojson', data: { type: 'FeatureCollection', features: RAIL_LINES.flatMap((l) => l.coords.map((c) => pt(c[0], c[1], { color: l.color }))) } })
      map.addLayer({ id: 'metro-stations', type: 'circle', source: 'stations', minzoom: 12, paint: { 'circle-radius': 3.5, 'circle-color': '#fff', 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 2 } })

      // puerto
      map.addSource('port', { type: 'geojson', data: { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...PORT_POLY, PORT_POLY[0]]] } } })
      map.addLayer({ id: 'port-fill', type: 'fill', source: 'port', paint: { 'fill-color': '#2a78d6', 'fill-opacity': 0.07 } })
      map.addLayer({ id: 'port-line', type: 'line', source: 'port', paint: { 'line-color': '#184f95', 'line-width': 1.5, 'line-dasharray': [3, 2], 'line-opacity': 0.7 } })
      // modelos IFC del Port de Barcelona con su ficha según la Guía BIM de Puertos del Estado
      map.addSource('portbim', { type: 'geojson', data: { type: 'FeatureCollection', features: PORT_BIM.map((m) => pt(m.lon, m.lat, { nom: m.name, info: fichaPde(m) })) } })
      map.addLayer({ id: 'portbim-dot', type: 'circle', source: 'portbim', minzoom: 12, paint: { 'circle-radius': 6, 'circle-color': '#0e7490', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } })
      map.addLayer({ id: 'portbim-lbl', type: 'symbol', source: 'portbim', minzoom: 14.5, layout: { 'text-field': ['get', 'nom'], 'text-size': 11, 'text-font': ['Noto Sans Bold'], 'text-offset': [0, 1.2], 'text-anchor': 'top' }, paint: { 'text-color': '#0e7490', 'text-halo-color': '#fff', 'text-halo-width': 1.6 } })
      map.on('click', 'portbim-dot', (e) => new maplibregl.Popup({ closeButton: true, maxWidth: '340px' }).setLngLat(e.lngLat).setHTML(e.features[0].properties.info).addTo(map))
      map.on('mouseenter', 'portbim-dot', () => (map.getCanvas().style.cursor = 'pointer'))
      map.on('mouseleave', 'portbim-dot', () => (map.getCanvas().style.cursor = pickRef.current ? 'crosshair' : ''))

      // accidentes históricos simulados (mapa de calor de la semana + ventana de 6 h)
      map.addSource('acc-all', { type: 'geojson', data: accidentsGeo(dataRef.current.accidents, 0, 1e9) })
      map.addLayer({ id: 'acc-heat', type: 'heatmap', source: 'acc-all', paint: { 'heatmap-radius': 26, 'heatmap-opacity': 0.38, 'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(0,0,0,0)', 0.2, 'rgba(250,178,25,0)', 0.4, '#fab219', 0.6, '#ec835a', 1, '#d03b3b'] } })
      map.addSource('acc-now', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'acc-now-dot', type: 'circle', source: 'acc-now', paint: { 'circle-radius': 6, 'circle-color': ['match', ['get', 'sev'], 'grave', '#d03b3b', 'moderado', '#ec835a', '#fab219'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.2 } })

      // tráfico por zona (sensores MQTT) + incidentes (Kafka) + anillos de alerta
      map.addSource('zones', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'zones-circle', type: 'circle', source: 'zones', paint: { 'circle-radius': 15, 'circle-opacity': 0.8, 'circle-color': ['step', ['get', 'ratio'], '#d03b3b', 0.6, '#fab219', 0.85, '#0ca30c'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } })
      map.addSource('incidents', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'inc-halo', type: 'circle', source: 'incidents', paint: { 'circle-radius': 30, 'circle-color': '#d03b3b', 'circle-opacity': 0.18 } })
      map.addLayer({ id: 'inc-dot', type: 'circle', source: 'incidents', paint: { 'circle-radius': 8, 'circle-color': '#d03b3b', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } })
      map.addSource('alerts', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'alerts-ring', type: 'circle', source: 'alerts', paint: { 'circle-radius': 26, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': SEV_COLOR, 'circle-stroke-width': 3 } })

      // entidades FIWARE (Smart Data Models) del Context Broker
      map.addSource('fiware', { type: 'geojson', data: EMPTY })
      const LVL = ['match', ['get', 'level'], 'bad', '#d03b3b', 'warn', '#fab219', '#0ca30c']
      map.addLayer({ id: 'fiware-halo', type: 'circle', source: 'fiware', paint: { 'circle-radius': 13, 'circle-color': LVL, 'circle-opacity': 0.18 } })
      map.addLayer({ id: 'fiware-dot', type: 'circle', source: 'fiware', paint: { 'circle-radius': 6, 'circle-color': '#ffffff', 'circle-stroke-color': LVL, 'circle-stroke-width': 3 } })
      map.on('click', 'fiware-dot', (e) => {
        const p = e.features[0].properties
        new maplibregl.Popup({ closeButton: false }).setLngLat(e.lngLat).setText(`FIWARE · ${p.type}: ${p.title} — ${p.value ?? '—'} ${p.unit}${p.extra ? ' · ' + p.extra : ''}`).addTo(map)
      })
      map.on('mouseenter', 'fiware-dot', () => (map.getCanvas().style.cursor = 'pointer'))
      map.on('mouseleave', 'fiware-dot', () => (map.getCanvas().style.cursor = ''))

      // trenes REALES de Rodalies (Renfe GTFS-RT): punto con el color de la línea y etiqueta línea · retraso
      map.addSource('rodalies', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'rodalies-dot', type: 'circle', source: 'rodalies', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 4, 14, 8], 'circle-color': ['get', 'color'], 'circle-stroke-color': ['case', ['>=', ['get', 'delay'], 5], '#d03b3b', '#ffffff'], 'circle-stroke-width': 2.5 } })
      map.addLayer({ id: 'rodalies-label', type: 'symbol', source: 'rodalies', minzoom: 11, layout: { 'text-field': ['get', 'text'], 'text-size': 11, 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-font': ['Noto Sans Regular'], 'text-allow-overlap': false }, paint: { 'text-color': '#101828', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 } })
      map.on('click', 'rodalies-dot', (e) => {
        const p = e.features[0].properties
        new maplibregl.Popup({ closeButton: false }).setLngLat(e.lngLat).setText(`Rodalies ${p.line} · tren ${p.id} · ${p.delayTxt} · dato real de Renfe (GTFS-RT)`).addTo(map)
      })
      map.on('mouseenter', 'rodalies-dot', () => (map.getCanvas().style.cursor = 'pointer'))
      map.on('mouseleave', 'rodalies-dot', () => (map.getCanvas().style.cursor = ''))

      // reportes ciudadanos (foto + ubicación, enviados con sesión iniciada)
      map.addSource('reports', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'reports-halo', type: 'circle', source: 'reports', paint: { 'circle-radius': 14, 'circle-color': '#6250d6', 'circle-opacity': 0.15 } })
      map.addLayer({ id: 'reports-dot', type: 'circle', source: 'reports', paint: { 'circle-radius': 7, 'circle-color': '#6250d6', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 } })
      map.on('click', 'reports-dot', (e) => {
        const p = e.features[0].properties
        // contenido de usuarios: se construye con textContent, nunca con HTML
        const box = document.createElement('div')
        box.className = 'rep-pop'
        if (String(p.foto).startsWith('https://res.cloudinary.com/')) {
          const img = document.createElement('img')
          img.src = p.foto
          img.alt = p.tipoTxt
          box.appendChild(img)
        }
        const b = document.createElement('b')
        b.textContent = p.tipoTxt
        const t = document.createElement('span')
        t.textContent = [p.texto, p.autor + ' · ' + p.fecha].filter(Boolean).join(' — ')
        box.append(b, t)
        const popup = new maplibregl.Popup({ closeButton: true, maxWidth: '260px' }).setLngLat(e.lngLat).setDOMContent(box).addTo(map)
        // al cargar la foto, recolocar el popup (elige otra vez arriba/abajo según el espacio)
        box.querySelector('img')?.addEventListener('load', () => popup.isOpen() && popup.setLngLat(e.lngLat))
      })
      map.on('mouseenter', 'reports-dot', () => (map.getCanvas().style.cursor = 'pointer'))
      map.on('mouseleave', 'reports-dot', () => (map.getCanvas().style.cursor = pickRef.current ? 'crosshair' : ''))
      // modo "elegir punto" para un reporte nuevo
      map.on('click', (e) => pickRef.current?.({ lon: e.lngLat.lng, lat: e.lngLat.lat }))

      // ---- edificios BIM publicados en el CDE (modelo IFC georreferenciado)
      map.addSource('bim', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'bim-ext', type: 'fill-extrusion', source: 'bim', paint: { 'fill-extrusion-color': ['get', 'color'], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'top'], 'fill-extrusion-opacity': 0.95 } })
      map.addLayer({ id: 'bim-lbl', type: 'symbol', source: 'bim', minzoom: 14, filter: ['!=', ['get', 'nom'], ''], layout: { 'text-field': ['get', 'nom'], 'text-size': 11, 'text-font': ['Noto Sans Bold'], 'text-offset': [0, -1.6] }, paint: { 'text-color': '#b45309', 'text-halo-color': '#ffffff', 'text-halo-width': 1.8 } })
      map.on('click', 'bim-ext', (e) => new maplibregl.Popup({ closeButton: true, maxWidth: '320px' }).setLngLat(e.lngLat).setHTML(e.features[0].properties.info).addTo(map))
      map.on('mouseenter', 'bim-ext', () => (map.getCanvas().style.cursor = 'pointer'))
      map.on('mouseleave', 'bim-ext', () => (map.getCanvas().style.cursor = pickRef.current ? 'crosshair' : ''))

      // ---- residuos: puntos críticos de limpieza, contenedores con sensor, ruta de recogida, puntos verdes
      map.addSource('pcritic', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'pcritic', type: 'circle', source: 'pcritic', minzoom: 11, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 4, 16, 9], 'circle-color': '#8a5a2b', 'circle-opacity': ['interpolate', ['linear'], ['get', 'estat'], 0, 0.15, 40, 0.55], 'circle-stroke-color': '#8a5a2b', 'circle-stroke-width': 1 } })
      map.addSource('res-route', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'res-route', type: 'line', source: 'res-route', layout: { 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 3, 'line-dasharray': [2, 1.2], 'line-opacity': 0.85 } })
      map.addSource('res', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'res-dot', type: 'circle', source: 'res', minzoom: 12, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 2.2, 15, 4.5, 17, 7], 'circle-color': FILL_COLOR, 'circle-stroke-color': ['get', 'tint'], 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 12, 0.5, 16, 2] } })
      map.addSource('res-stop', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'res-stop', type: 'symbol', source: 'res-stop', minzoom: 13, layout: { 'text-field': ['get', 'n'], 'text-size': 10.5, 'text-font': ['Noto Sans Bold'], 'text-offset': [0, -1.1], 'text-allow-overlap': false }, paint: { 'text-color': '#101828', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 } })
      map.addSource('pverd', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'pverd', type: 'circle', source: 'pverd', paint: { 'circle-radius': 7, 'circle-color': '#0ca30c', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 } })
      map.addLayer({ id: 'pverd-label', type: 'symbol', source: 'pverd', minzoom: 13, layout: { 'text-field': ['get', 'nom'], 'text-size': 10.5, 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-font': ['Noto Sans Regular'], 'text-max-width': 12 }, paint: { 'text-color': '#067a06', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 } })
      map.addSource('res-base', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'res-base', type: 'circle', source: 'res-base', paint: { 'circle-radius': 10, 'circle-color': '#184f95', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 } })
      map.addLayer({ id: 'res-base-label', type: 'symbol', source: 'res-base', layout: { 'text-field': ['get', 'nom'], 'text-size': 11, 'text-offset': [0, 1.4], 'text-anchor': 'top', 'text-font': ['Noto Sans Bold'] }, paint: { 'text-color': '#184f95', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 } })
      const popR = (id, fn) => {
        map.on('click', id, (e) => new maplibregl.Popup({ closeButton: false, maxWidth: '300px' }).setLngLat(e.lngLat).setText(fn(e.features[0].properties)).addTo(map))
        map.on('mouseenter', id, () => (map.getCanvas().style.cursor = 'pointer'))
        map.on('mouseleave', id, () => (map.getCanvas().style.cursor = pickRef.current ? 'crosshair' : ''))
      }
      popR('res-dot', (p) => `${FRACCIO_ES[p.f] || p.f} · ${p.n} %${p.s ? ' · soterrado' : ''} · contenedor ${p.id} · posición real (OpenStreetMap), llenado simulado`)
      popR('pverd', (p) => `${p.nom} · ${p.tipus === 'zona' ? 'punto verde de zona' : 'punto verde de barrio'} · Open Data BCN`)
      popR('pcritic', (p) => `Punto crítico de limpieza · ${p.carrer} (${p.barri}) · ${p.motiu} · índice de suciedad ${p.estat} en la última visita (Open Data BCN, 2018)`)

      // ---- urgencias: hospital (IFC), bahías, ambulancias y balizas V16
      map.addSource('amb-route', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'amb-route', type: 'line', source: 'amb-route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['case', ['get', 'v16'], '#d03b3b', '#184f95'], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.5, 15, 4], 'line-opacity': 0.55 } })
      map.addSource('apron', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'apron-fill', type: 'fill', source: 'apron', minzoom: 15, paint: { 'fill-color': '#184f95', 'fill-opacity': 0.08, 'fill-outline-color': '#184f95' } })
      map.addSource('bays', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'bays-fill', type: 'fill-extrusion', source: 'bays', minzoom: 15, paint: { 'fill-extrusion-color': BAY_COLOR, 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-opacity': 0.8 } })
      map.addLayer({ id: 'bays-line', type: 'line', source: 'bays', minzoom: 15, paint: { 'line-color': '#ffffff', 'line-width': 1.5 } })
      map.addSource('bays-pt', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'bays-label', type: 'symbol', source: 'bays-pt', minzoom: 17.9, layout: { 'text-field': ['get', 'label'], 'text-size': 12, 'text-offset': [0, -1.6], 'text-font': ['Noto Sans Bold'], 'text-allow-overlap': true }, paint: { 'text-color': '#101828', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 } })
      map.addSource('hosp', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'hosp-dot', type: 'circle', source: 'hosp', paint: { 'circle-radius': 10, 'circle-color': '#d03b3b', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 } })
      map.addLayer({ id: 'hosp-label', type: 'symbol', source: 'hosp', layout: { 'text-field': 'H', 'text-size': 13, 'text-font': ['Noto Sans Bold'], 'text-allow-overlap': true }, paint: { 'text-color': '#ffffff' } })
      map.addSource('amb', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'amb-dot', type: 'circle', source: 'amb', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 5, 15, 8], 'circle-color': '#ffffff', 'circle-stroke-color': ['case', ['get', 'v16'], '#d03b3b', ['==', ['get', 'tipo'], 'SVA'], '#c21f1f', '#e8833a'], 'circle-stroke-width': 3.5 } })
      map.addLayer({ id: 'amb-label', type: 'symbol', source: 'amb', minzoom: 11, layout: { 'text-field': ['get', 'label'], 'text-size': 11, 'text-offset': [0, 1.3], 'text-anchor': 'top', 'text-font': ['Noto Sans Regular'] }, paint: { 'text-color': '#101828', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 } })
      map.addSource('v16', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'v16-halo', type: 'circle', source: 'v16', paint: { 'circle-radius': 16, 'circle-color': '#f59e0b', 'circle-opacity': 0.22 } })
      map.addLayer({ id: 'v16-dot', type: 'circle', source: 'v16', paint: { 'circle-radius': 6.5, 'circle-color': '#f59e0b', 'circle-stroke-color': ['case', ['get', 'sim'], '#6250d6', '#ffffff'], 'circle-stroke-width': 2.5 } })
      map.addLayer({ id: 'v16-label', type: 'symbol', source: 'v16', minzoom: 9, layout: { 'text-field': ['get', 'label'], 'text-size': 10.5, 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-font': ['Noto Sans Regular'] }, paint: { 'text-color': '#8a5a00', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 } })
      const pop = (id, fn) => {
        map.on('click', id, (e) => new maplibregl.Popup({ closeButton: false, maxWidth: '300px' }).setLngLat(e.lngLat).setText(fn(e.features[0].properties)).addTo(map))
        map.on('mouseenter', id, () => (map.getCanvas().style.cursor = 'pointer'))
        map.on('mouseleave', id, () => (map.getCanvas().style.cursor = pickRef.current ? 'crosshair' : ''))
      }
      pop('v16-dot', (p) => (p.sim ? 'Baliza V16 SIMULADA (para ver su efecto en la ETA)' : `Baliza V16 encendida · ${p.road}${p.km ? ' km ' + p.km : ''} · ${p.muni} · desde las ${p.since} · dato real DGT 3.0`))
      pop('amb-dot', (p) => p.info)
      pop('bays-fill', (p) => p.info)
      pop('hosp-dot', () => 'Hospital Clínic · Urgencias. Bahías leídas del IFC del muelle de ambulancias (modelo de ejemplo).')

      // ---- flota de camiones: rutas pendientes, paradas, base, pasarelas LoRaWAN y camiones
      map.addSource('fl-route', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'fl-route', type: 'line', source: 'fl-route', layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, ['case', ['get', 'sel'], 3.5, 2], 15, ['case', ['get', 'sel'], 7, 4.5]], 'line-opacity': ['case', ['get', 'sel'], 0.95, 0.6] } })
      map.addSource('fl-link', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'fl-link', type: 'line', source: 'fl-link', layout: { visibility: 'none' }, paint: { 'line-color': '#6250d6', 'line-width': 1.2, 'line-dasharray': [2, 2], 'line-opacity': 0.7 } })
      map.addSource('fl-gw', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'fl-gw', type: 'circle', source: 'fl-gw', layout: { visibility: 'none' }, paint: { 'circle-radius': ['case', ['get', 'on'], 6, 4], 'circle-color': ['case', ['get', 'on'], '#6250d6', '#ffffff'], 'circle-stroke-color': '#6250d6', 'circle-stroke-width': 2 } })
      map.addLayer({ id: 'fl-gw-lbl', type: 'symbol', source: 'fl-gw', minzoom: 12.5, layout: { visibility: 'none', 'text-field': ['get', 'id'], 'text-size': 10, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-font': ['Noto Sans Regular'] }, paint: { 'text-color': '#4b3fb0', 'text-halo-color': '#ffffff', 'text-halo-width': 1.4 } })
      map.addSource('fl-inc', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'fl-inc-halo', type: 'circle', source: 'fl-inc', layout: { visibility: 'none' }, paint: { 'circle-radius': 18, 'circle-color': '#d03b3b', 'circle-opacity': 0.18 } })
      map.addLayer({ id: 'fl-inc', type: 'circle', source: 'fl-inc', layout: { visibility: 'none' }, paint: { 'circle-radius': 6, 'circle-color': '#d03b3b', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } })
      map.addSource('fl-stop', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'fl-stop', type: 'circle', source: 'fl-stop', layout: { visibility: 'none' }, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 4, 15, 8], 'circle-color': FL_STOP_COLOR, 'circle-stroke-color': ['case', ['get', 'risk'], '#d03b3b', ['get', 'color']], 'circle-stroke-width': ['case', ['get', 'risk'], 3.5, 2.5] } })
      map.addLayer({ id: 'fl-stop-lbl', type: 'symbol', source: 'fl-stop', minzoom: 12, layout: { visibility: 'none', 'text-field': ['get', 'label'], 'text-size': 10.5, 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-font': ['Noto Sans Regular'], 'text-max-width': 14 }, paint: { 'text-color': '#101828', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 } })
      map.addSource('fl-depot', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'fl-depot', type: 'circle', source: 'fl-depot', layout: { visibility: 'none' }, paint: { 'circle-radius': 11, 'circle-color': '#101828', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 3 } })
      map.addLayer({ id: 'fl-depot-lbl', type: 'symbol', source: 'fl-depot', layout: { visibility: 'none', 'text-field': ['get', 'nom'], 'text-size': 11, 'text-offset': [0, 1.5], 'text-anchor': 'top', 'text-font': ['Noto Sans Bold'] }, paint: { 'text-color': '#101828', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 } })
      map.addSource('fl-truck', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'fl-truck', type: 'circle', source: 'fl-truck', layout: { visibility: 'none' }, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, ['case', ['get', 'sel'], 8, 6], 15, ['case', ['get', 'sel'], 12, 9]], 'circle-color': ['get', 'color'], 'circle-stroke-color': ['case', ['get', 'late'], '#d03b3b', '#ffffff'], 'circle-stroke-width': 3 } })
      map.addLayer({ id: 'fl-truck-lbl', type: 'symbol', source: 'fl-truck', layout: { visibility: 'none', 'text-field': ['get', 'label'], 'text-size': 11, 'text-offset': [0, 1.4], 'text-anchor': 'top', 'text-font': ['Noto Sans Bold'], 'text-allow-overlap': false }, paint: { 'text-color': ['get', 'color'], 'text-halo-color': '#ffffff', 'text-halo-width': 1.8 } })
      pop('fl-truck', (p) => p.info)
      pop('fl-stop', (p) => p.info)
      pop('fl-gw', (p) => `Pasarela LoRaWAN ${p.id} (simulada)${p.on ? ' · recibiendo camiones ahora' : ''}`)
      pop('fl-depot', (p) => `${p.nom} · base de la flota (empresa simulada)`)
      map.on('click', 'fl-truck', (e) => flPickRef.current?.(e.features[0].properties.id))

      // ---- sol y sombra: sombras de los edificios (debajo de ellos) a la hora elegida
      map.addSource('sol-sombra', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'sol-sombra', type: 'fill', source: 'sol-sombra', layout: { visibility: 'none' }, paint: { 'fill-color': '#1b2540', 'fill-opacity': 0.42, 'fill-antialias': false } }, map.getLayer('bld3d') ? 'bld3d' : undefined)

      // ---- ciudad de 15 minutos: celdas de 100 m coloreadas por minutos a pie (debajo de calles y edificios)
      map.addSource('c15', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'c15-celda', type: 'fill', source: 'c15', layout: { visibility: 'none' }, paint: { 'fill-color': '#ccc', 'fill-opacity': 0.5, 'fill-antialias': false } }, map.getLayer('sol-sombra') ? 'sol-sombra' : undefined)
      map.on('click', 'c15-celda', (e) => {
        if (pickRef.current) return
        const p = e.features[0].properties
        const filas = Object.keys(NOM15).map((k) => `<tr><td>${NOM15[k]}</td><td style="text-align:right;padding-left:10px"><b style="color:${p[k] > 15 ? '#b91c1c' : 'inherit'}">${p[k] >= 99 ? '> 30' : p[k]} min</b></td></tr>`).join('')
        new maplibregl.Popup({ maxWidth: '260px' }).setLngLat(e.lngLat).setHTML(`<b>${p.peor <= 15 ? 'Ciudad de 15 minutos ✓' : 'No llega a 15 minutos'}</b><table style="font-size:12px;margin-top:4px">${filas}</table><small>A pie, en línea recta × 1,3 · OpenStreetMap</small>`).addTo(map)
      })

      // ---- escenario what-if: celdas que pasan a cumplir los 15 min, carriles y servicios nuevos
      map.addSource('esc', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'esc-gana', type: 'fill', source: 'esc', filter: ['==', ['get', 'k'], 'gana'], paint: { 'fill-color': '#7c3aed', 'fill-opacity': 0.45 } })
      map.addLayer({ id: 'esc-carril', type: 'line', source: 'esc', filter: ['==', ['get', 'k'], 'carril'], layout: { 'line-cap': 'round' }, paint: { 'line-color': '#7c3aed', 'line-width': 5, 'line-dasharray': [2, 1] } })
      map.addLayer({ id: 'esc-punto', type: 'circle', source: 'esc', filter: ['in', ['get', 'k'], ['literal', ['servicio', 'inicio']]], paint: { 'circle-radius': 9, 'circle-color': '#7c3aed', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } })
      map.addLayer({ id: 'esc-lbl', type: 'symbol', source: 'esc', filter: ['==', ['get', 'k'], 'servicio'], layout: { 'text-field': ['get', 'nom'], 'text-size': 11.5, 'text-font': ['Noto Sans Bold'], 'text-offset': [0, 1.5], 'text-anchor': 'top' }, paint: { 'text-color': '#4c1d95', 'text-halo-color': '#fff', 'text-halo-width': 1.8 } })

      // ---- carriles bici (Open Data BCN): red por tipo y, a petición, las zonas a más de 300 m de un carril
      map.addSource('bici-lejos', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'bici-lejos', type: 'fill', source: 'bici-lejos', layout: { visibility: 'none' }, paint: { 'fill-color': '#d97706', 'fill-opacity': 0.28 } })
      map.addSource('bici-carril', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'bici-carril', type: 'line', source: 'bici-carril', layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['match', ['get', 'tipo'], 'bidireccional', COLOR_TIPO.bidireccional, 'unidireccional', COLOR_TIPO.unidireccional, COLOR_TIPO.otro], 'line-width': ['interpolate', ['linear'], ['zoom'], 11, ['match', ['get', 'tipo'], 'bidireccional', 2.2, 1.4], 16, ['match', ['get', 'tipo'], 'bidireccional', 6, 4]] } })
      map.on('click', 'bici-carril', (e) => {
        const p = e.features[0].properties
        new maplibregl.Popup({ closeButton: false, maxWidth: '300px' }).setLngLat(e.lngLat).setText(`${p.nombre || 'Carril bici'} · ${NOM_TIPO[p.tipo] || p.tipo} · ${Number(p.m).toLocaleString('es')} m · Open Data BCN (CC BY 4.0)`).addTo(map)
      })
      map.on('mouseenter', 'bici-carril', () => (map.getCanvas().style.cursor = 'pointer'))
      map.on('mouseleave', 'bici-carril', () => (map.getCanvas().style.cursor = pickRef.current ? 'crosshair' : ''))

      // ---- calidad del aire (XVPCA, real): estaciones coloreadas por el índice europeo
      map.addSource('aire', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'aire-halo', type: 'circle', source: 'aire', filter: ['>=', ['get', 'banda'], 3], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 14, 15, 26], 'circle-color': ['get', 'color'], 'circle-opacity': 0.25 } })
      map.addLayer({ id: 'aire-dot', type: 'circle', source: 'aire', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 6, 15, 11], 'circle-color': ['get', 'color'], 'circle-stroke-color': '#1f2937', 'circle-stroke-width': 1.5 } })
      map.addLayer({ id: 'aire-lbl', type: 'symbol', source: 'aire', minzoom: 12.5, layout: { 'text-field': ['concat', ['get', 'estacion'], ' · ', ['get', 'nomBanda']], 'text-size': 10.5, 'text-font': ['Noto Sans Bold'], 'text-offset': [0, 1.4], 'text-anchor': 'top' }, paint: { 'text-color': '#1f2937', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 } })
      map.on('click', 'aire-dot', (e) => new maplibregl.Popup({ closeButton: true, maxWidth: '300px' }).setLngLat(e.lngLat).setHTML(e.features[0].properties.info).addTo(map))
      map.on('mouseenter', 'aire-dot', () => (map.getCanvas().style.cursor = 'pointer'))
      map.on('mouseleave', 'aire-dot', () => (map.getCanvas().style.cursor = pickRef.current ? 'crosshair' : ''))

      // ruta recomendada
      map.addSource('route', { type: 'geojson', data: EMPTY })
      map.addLayer({ id: 'route-line', type: 'line', source: 'route', filter: ['==', '$type', 'LineString'], paint: { 'line-color': '#6250d6', 'line-width': ['case', ['==', ['get', 'bici'], true], 6, 5], 'line-dasharray': [1.5, 1.2] } })
      map.addLayer({ id: 'route-pts', type: 'circle', source: 'route', filter: ['==', '$type', 'Point'], paint: { 'circle-radius': 9, 'circle-color': '#6250d6', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } })

      // metro 3D en movimiento (Three.js dentro del mapa) + etiqueta encima de cada tren
      metroRef.current = createMetroLayer(() => liveRef.current?.metro, labelsBox.current)
      map.addLayer(metroRef.current)

      // árboles reales en 3D (datos generados con scripts/build-trees.mjs)
      map.addLayer(createTreesLayer((st) => setTrees(st)))

      // relieve real: modelo de 5 m del ICGC (terrain-RGB). Sombreado siempre disponible; 3D con el interruptor "Relieve"
      map.addSource('dem', { type: 'raster-dem', tiles: [DEM_SOURCES.icgc.url], tileSize: 256, maxzoom: DEM_SOURCES.icgc.maxZ, encoding: 'mapbox', attribution: 'Relieve: ICGC (CC BY 4.0)' })
      map.addSource('dem-hs', { type: 'raster-dem', tiles: [DEM_SOURCES.icgc.url], tileSize: 256, maxzoom: DEM_SOURCES.icgc.maxZ, encoding: 'mapbox' })
      map.addLayer({ id: 'hillshade', type: 'hillshade', source: 'dem-hs', paint: { 'hillshade-exaggeration': 0.3, 'hillshade-shadow-color': '#7d8696', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#9aa3b1' } }, firstLineOrSymbol(map))

      // ortofoto / satélite debajo de calles y edificios
      map.addSource('sat', { type: 'raster', tiles: [IMAGERY.icgc.url], tileSize: 256, maxzoom: 19, attribution: IMAGERY.icgc.attr })
      map.addLayer({ id: 'sat', type: 'raster', source: 'sat', layout: { visibility: 'none' }, paint: { 'raster-opacity': 0.92, 'raster-saturation': -0.15 } }, firstLineOrSymbol(map))

      // radar de lluvia real (RainViewer)
      fetch('https://api.rainviewer.com/public/weather-maps.json')
        .then((r) => r.json())
        .then((j) => {
          const f = j?.radar?.past?.[j.radar.past.length - 1]
          if (!f) return
          map.addSource('radar', { type: 'raster', tiles: [`${j.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`], tileSize: 256, maxzoom: 7 })
          map.addLayer({ id: 'radar', type: 'raster', source: 'radar', paint: { 'raster-opacity': 0.5 } }, 'metro-line')
          map.setLayoutProperty('radar', 'visibility', layersRef.current.rain ? 'visible' : 'none')
        })
        .catch(() => {})

      // etiquetas del puerto (posiciones aproximadas)
      PORT_PINS.forEach((p) => {
        const el = document.createElement('div')
        el.className = 'map-pin'
        el.innerHTML = `<i></i><span>${p.name}</span>`
        portPins.current.push(el)
        new maplibregl.Marker({ element: el, anchor: 'left' }).setLngLat([p.lon, p.lat]).addTo(map)
      })

      map.on('click', 'zones-circle', (e) => {
        const p = e.features[0].properties
        new maplibregl.Popup({ closeButton: false }).setLngLat(e.lngLat).setText(`${p.name}: ${p.speed} km/h (habitual ${p.baseline}) · ${p.acc2024} accidentes reales en 2024 a menos de 300 m`).addTo(map)
      })
      map.on('mouseenter', 'zones-circle', () => (map.getCanvas().style.cursor = 'pointer'))
      map.on('mouseleave', 'zones-circle', () => (map.getCanvas().style.cursor = ''))

      setReady(true)
    })

    return () => {
      map.remove()
      mapRef.current = null
      setReady(false)
    }
  }, [])

  const layersRef = useRef(layers)
  layersRef.current = layers

  // ---- visibilidad de capas
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    Object.entries(GROUPS).forEach(([key, ids]) =>
      ids.forEach((id) => map.getLayer(id) && map.setLayoutProperty(id, 'visibility', layers[key] ? 'visible' : 'none')),
    )
  }, [ready, layers])

  useEffect(() => {
    portPins.current.forEach((el) => (el.style.display = layers.port ? '' : 'none'))
  }, [ready, layers.port])

  // relieve 3D (terreno) y etiquetas de trenes
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const apply = () => {
      try {
        map.setTerrain(layers.terrain ? { source: 'dem', exaggeration: 1 } : null)
      } catch {
        map.once('idle', apply) // el estilo aún está cargando: reintentar cuando termine
      }
    }
    apply()
  }, [ready, layers.terrain])
  useEffect(() => {
    metroRef.current?.setLabelsVisible(layers.metro)
    if (!layers.metro) metroRef.current?.stopFollow()
  }, [ready, layers.metro])

  // ---- datos en vivo (zonas, incidentes, alertas)
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !live) return
    map.getSource('zones')?.setData({ type: 'FeatureCollection', features: live.zones.map((z) => pt(z.lon, z.lat, { name: z.name, speed: z.speed, baseline: z.baseline, ratio: z.ratio, acc2024: z.acc2024 })) })
    map.getSource('incidents')?.setData({ type: 'FeatureCollection', features: live.incidents.map((i) => pt(i.lon, i.lat, { sev: i.severity })) })
    map.getSource('alerts')?.setData({ type: 'FeatureCollection', features: live.alerts.map((a) => pt(a.lon, a.lat, { sev: a.sev })) })
  }, [ready, live])

  // ---- reportes ciudadanos
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const rs = live?.reports?.reports || []
    map.getSource('reports')?.setData({ type: 'FeatureCollection', features: rs.map((r) => pt(r.lon, r.lat, { foto: r.foto, tipoTxt: REPORT_TYPES[r.tipo] || 'Incidencia', texto: r.texto, autor: r.autor, fecha: new Date(r.creado).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) })) })
  }, [ready, live?.reports])
  useEffect(() => {
    const map = mapRef.current
    if (map) map.getCanvas().style.cursor = picking ? 'crosshair' : ''
  }, [picking])

  // ---- Rodalies (trenes reales)
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const ts = live?.rodalies?.trains || []
    const txt = (t) => (t.delayMin == null ? 'sin dato de retraso' : t.delayMin <= 0 ? 'en hora' : `+${t.delayMin} min`)
    map.getSource('rodalies')?.setData({ type: 'FeatureCollection', features: ts.map((t) => pt(t.lon, t.lat, { id: t.id, line: t.line, color: t.color, delay: t.delayMin ?? 0, delayTxt: txt(t), text: t.delayMin > 0 ? `${t.line} +${t.delayMin}'` : t.line })) })
  }, [ready, live?.rodalies])

  // ---- residuos
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !residus?.dades) return
    const d = residus.dades
    map.getSource('pverd')?.setData({ type: 'FeatureCollection', features: d.puntsVerds.map((p) => pt(p.lon, p.lat, { nom: p.nom.replace(/^Punt Verd (de )?/, 'Punt verd '), tipus: p.tipus })) })
    map.getSource('pcritic')?.setData({ type: 'FeatureCollection', features: d.puntsCritics.map((p) => pt(p.lon, p.lat, { carrer: p.carrer, barri: p.barri, motiu: p.motiu, estat: p.estat ?? 0 })) })
    map.getSource('res-base')?.setData({ type: 'FeatureCollection', features: [pt(2.136, 41.344, { nom: 'Base Zona Franca' })] })
  }, [ready, residus?.dades])
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !residus) return
    const cs = resFraccio === 'all' ? residus.cs : residus.cs.filter((c) => c.fraccio === resFraccio)
    map.getSource('res')?.setData({ type: 'FeatureCollection', features: cs.map((c) => pt(c.lon, c.lat, { id: c.id, f: c.fraccio, n: c.nivellPct, s: c.soterrat ? 1 : 0, tint: FRACCIO_TINT[c.fraccio] })) })
  }, [ready, residus?.cs, resFraccio])
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !residus) return
    const r = residus.ruta
    if (!r || !r.viatges?.length) {
      map.getSource('res-route')?.setData(EMPTY)
      map.getSource('res-stop')?.setData(EMPTY)
      return
    }
    const base = [r.baseLon, r.baseLat]
    const colors = ['#184f95', '#6250d6', '#c2410c', '#0f766e', '#a21caf']
    let k = 0
    map.getSource('res-route')?.setData({ type: 'FeatureCollection', features: r.viatges.map((v, i) => ({ type: 'Feature', properties: { color: colors[i % colors.length] }, geometry: { type: 'LineString', coordinates: [base, ...v.parades.map((p) => [p.lon, p.lat]), base] } })) })
    map.getSource('res-stop')?.setData({ type: 'FeatureCollection', features: r.viatges.flatMap((v) => v.parades.map((p) => pt(p.lon, p.lat, { n: String(++k) }))) })
  }, [ready, residus?.ruta])

  // ---- urgencias: balizas V16
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !emergency) return
    map.getSource('v16')?.setData({ type: 'FeatureCollection', features: emergency.beacons.map((b) => pt(b.lon, b.lat, { sim: Boolean(b.sim), road: b.road, km: b.km ?? '', muni: b.municipality, since: hhmm(b.since), label: b.sim ? 'V16 (simulada)' : `V16 · ${b.road}` })) })
  }, [ready, emergency?.beacons])

  // ---- urgencias: hospital, bahías y ambulancias (cada segundo)
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !emergency?.hospital) return
    const h = emergency.hospital
    map.getSource('hosp')?.setData({ type: 'FeatureCollection', features: [pt(h.entrance[0], h.entrance[1])] })
    map.getSource('apron')?.setData(h.apron ? { type: 'Feature', properties: {}, geometry: h.apron } : EMPTY)
  }, [ready, emergency?.hospital])
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !emergency) return
    const bays = emergency.bays
    const bayInfo = (b) => `${b.name} · ${b.w} × ${b.l} m${b.box ? ' · acceso directo al box de críticos' : ''} · ${b.state === 'ocupada' ? `ocupada por ${b.occ.id} hasta las ${hhmm(b.occ.until)}` : b.next ? `próxima: ${b.next.id} a las ${hhmm(b.next.etaMs)}` : 'libre'} · (del IFC)`
    map.getSource('bays')?.setData({ type: 'FeatureCollection', features: bays.map((b) => ({ type: 'Feature', properties: { state: b.state, info: bayInfo(b), h: b.h || 3 }, geometry: b.polygon })) })
    map.getSource('bays-pt')?.setData({ type: 'FeatureCollection', features: bays.map((b) => pt(b.center[0], b.center[1], { label: b.code })) })
    const vis = emergency.amb.filter((a) => a.phase !== 'base' && a.pos)
    const label = (a) => (a.phase === 'bahia' ? `${a.id} en ${a.bay}` : a.phase === 'espera' ? `${a.id} esperando ${a.bay || 'bahía'}` : `${a.id} · ${a.etaMin}′ → ${a.bay || '?'}`)
    const info = (a) => `${a.id} (${a.tipo}) desde ${a.origen} · ${a.phase === 'bahia' ? `en la bahía ${a.bay} hasta las ${hhmm(a.until)}` : a.phase === 'espera' ? `esperando bahía ${a.bay || ''}` : `llega a las ${hhmm(a.etaMs)} (${a.etaMin} min) · bahía ${a.bay || 'por asignar'}${a.waitMin ? ` (espera ${a.waitMin} min)` : ''}${a.v16.length ? ` · ${a.v16.length} baliza(s) V16 en la ruta` : ''} · ${Math.round(a.speedKmh)} km/h`} · GPS por LoRaWAN (simulado)`
    map.getSource('amb')?.setData({ type: 'FeatureCollection', features: vis.map((a) => pt(a.pos[0], a.pos[1], { tipo: a.tipo, v16: a.v16.length > 0, label: label(a), info: info(a) })) })
    map.getSource('amb-route')?.setData({ type: 'FeatureCollection', features: vis.filter((a) => a.path?.length > 1).map((a) => ({ type: 'Feature', properties: { v16: a.v16.length > 0 }, geometry: { type: 'LineString', coordinates: a.path } })) })
  }, [ready, emergency?.amb, emergency?.bays])

  // ---- flota de camiones (cada segundo)
  useEffect(() => {
    const map = mapRef.current
    const v = flota?.view
    if (!ready || !map || !v) return
    const selId = flota.selId
    const FASE = { base: 'en la base', ruta: 'en ruta', descarga: 'descargando', espera: 'esperando a que abra el cliente', vuelta: 'volviendo a la base', fin: 'en la base (terminado)' }
    const trucks = v.trucks.filter((t) => t.phase !== 'fin' && t.phase !== 'base')
    map.getSource('fl-route')?.setData({ type: 'FeatureCollection', features: v.trucks.filter((t) => t.path.length > 1).map((t) => ({ type: 'Feature', properties: { color: t.color, sel: t.id === selId }, geometry: { type: 'LineString', coordinates: t.path } })) })
    map.getSource('fl-stop')?.setData({ type: 'FeatureCollection', features: v.trucks.flatMap((t) => t.stops.map((o, i) => pt(o.lon, o.lat, {
      color: t.color, st: o.status, risk: o.status === 'pendiente' && o.lateEta > 0.5,
      label: selId && selId !== t.id ? '' : `${o.id}${o.status === 'pendiente' && o.eta ? ' · ' + hhmmMin(o.eta) : ''}`,
      info: `${o.id} · ${o.nom} (${o.kind === 'recogida' ? 'recogida urgente' : o.tipo}) · ${o.kg} kg · ventana ${hhmmMin(o.win[0])}–${hhmmMin(o.win[1])} · ${t.id}, parada ${i + 1} · ${o.status === 'pendiente' ? `llegada prevista ${o.eta ? hhmmMin(o.eta) : '—'}${o.lateEta > 0.5 ? ` (${Math.round(o.lateEta)} min tarde)` : ''}` : o.status === 'tarde' ? `entregada con ${o.late} min de retraso` : 'entregada a tiempo'}`,
    }))) })
    map.getSource('fl-depot')?.setData({ type: 'FeatureCollection', features: [pt(v.depot.lon, v.depot.lat, { nom: 'Base ZAL' })] })
    map.getSource('fl-truck')?.setData({ type: 'FeatureCollection', features: trucks.map((t) => pt(t.pos[0], t.pos[1], {
      id: t.id, color: t.color, sel: t.id === selId, late: t.lateNext.length > 0,
      label: `${t.id}${t.speedKmh > 1 ? ` · ${Math.round(t.speedKmh)} km/h` : t.phase === 'descarga' ? ' · descargando' : ''}`,
      info: `${t.id} · ${FASE[t.phase]} · ${t.load} kg (${t.loadPct} %) · ${t.done}/${t.stops.length} paradas${t.next ? ` · próxima ${t.next.id} (${t.next.nom}) a las ${hhmmMin(t.next.eta)}` : ''}${t.slow > 1.15 ? ' · tráfico denso' : ''}${t.gw ? ` · último GPS por LoRaWAN vía ${t.gw.id} (RSSI ${t.gw.rssi} dBm, SF${t.gw.sf})` : ''} · simulado`,
    })) })
    const gwOn = new Set(trucks.map((t) => t.gw?.id).filter(Boolean))
    map.getSource('fl-gw')?.setData({ type: 'FeatureCollection', features: GATEWAYS.map((g) => pt(g.lon, g.lat, { id: g.id, on: gwOn.has(g.id) })) })
    map.getSource('fl-link')?.setData({ type: 'FeatureCollection', features: trucks.filter((t) => t.gw && (!selId || t.id === selId)).map((t) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [t.pos, [t.gw.lon, t.gw.lat]] } })) })
    map.getSource('fl-inc')?.setData({ type: 'FeatureCollection', features: flota.incidents.map((b) => pt(b.lon, b.lat, {})) })
  }, [ready, flota?.view, flota?.selId, flota?.incidents])

  // ---- FIWARE
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const ents = live?.fiware?.entities || []
    map.getSource('fiware')?.setData({ type: 'FeatureCollection', features: ents.map((e) => pt(e.lon, e.lat, { type: e.type, title: e.title, value: e.value, unit: e.unit, level: e.level, extra: e.extra || '' })) })
  }, [ready, live?.fiware])

  // ---- accidentes históricos (ventana de 6 h hasta la hora elegida)
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    map.getSource('acc-now')?.setData(accidentsGeo(data.accidents, hour - 23, hour))
  }, [ready, hour, data])

  // ---- carriles bici: datos de la red y celdas lejos (estas solo con la capa encendida y el botón del panel)
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !bici?.geo) return
    map.getSource('bici-carril')?.setData(bici.geo)
    map.getSource('bici-lejos')?.setData(bici.geoLejos)
  }, [ready, bici?.geo, bici?.geoLejos])
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map?.getLayer('bici-lejos')) return
    map.setLayoutProperty('bici-lejos', 'visibility', layers.bici && bici?.lejos ? 'visible' : 'none')
  }, [ready, layers.bici, bici?.lejos])

  // ---- sol y sombra: edificios de las teselas a la vista → sombras, luz 3D desde el sol, % de calle a la sombra
  const solInfoRef = useRef(onSolInfo)
  solInfoRef.current = onSolInfo
  const curvaKey = useRef('')
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const LUZ_NORMAL = { anchor: 'viewport', position: [1.15, 210, 30], intensity: 0.5, color: '#ffffff' }
    if (!layers.sol || !solT) {
      map.getSource('sol-sombra')?.setData(EMPTY)
      map.setLight(LUZ_NORMAL)
      return
    }
    const vec = map.getLayer('bld3d')?.source
    const calcular = () => {
      const c = map.getCenter()
      const sol = posicionSol(new Date(solT), c.lat, c.lng)
      map.setLight(sol.altura > 0
        ? { anchor: 'map', position: [1.5, sol.acimut, Math.max(0, 90 - sol.altura)], intensity: 0.55, color: sol.altura < 12 ? '#ffd7a8' : '#ffffff' }
        : { anchor: 'map', position: [1.15, 0, 80], intensity: 0.15, color: '#9fb3d9' })
      const zoomOk = map.getZoom() >= 14.5
      // zona de cálculo: lo que se ve, como mucho 600 m alrededor del centro (con el mapa inclinado se ve muy lejos)
      const b = map.getBounds()
      const rLon = 600 / (111320 * Math.cos((c.lat * Math.PI) / 180)), rLat = 600 / 111320
      const bbox = [Math.max(b.getWest(), c.lng - rLon), Math.max(b.getSouth(), c.lat - rLat), Math.min(b.getEast(), c.lng + rLon), Math.min(b.getNorth(), c.lat + rLat)]
      const mLon = 250 / (111320 * Math.cos((c.lat * Math.PI) / 180)), mLat = 250 / 111320 // margen: sombras que entran desde fuera
      const eds = []
      if (zoomOk && vec) {
        const vistos = new Set()
        for (const f of map.querySourceFeatures(vec, { sourceLayer: 'building' })) {
          const h = Number(f.properties.render_height ?? 8)
          const g = f.geometry
          const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []
          for (const pol of polys) {
            const r = pol[0]
            if (!(r?.length > 3)) continue
            let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
            for (const [x, y] of r) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
            if (x1 < bbox[0] - mLon || x0 > bbox[2] + mLon || y1 < bbox[1] - mLat || y0 > bbox[3] + mLat) continue
            const k = `${h}|${x0.toFixed(6)}|${y0.toFixed(6)}|${x1.toFixed(6)}|${y1.toFixed(6)}` // el mismo edificio en dos teselas
            if (vistos.has(k)) continue
            vistos.add(k)
            eds.push({ anillo: r, h })
          }
        }
      }
      const feats = []
      for (const e of eds) for (const p of sombraEdificio(e.anillo, e.h, sol)) feats.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [p] } })
      map.getSource('sol-sombra')?.setData({ type: 'FeatureCollection', features: feats })
      // rejilla de unos 60 × 40 puntos en pantalla
      const ancho = (bbox[2] - bbox[0]) * 111320 * Math.cos((c.lat * Math.PI) / 180)
      const paso = Math.max(4, ancho / 60)
      const pct = zoomOk && eds.length ? pctSombra(eds, bbox, sol, paso) : null
      const dia = new Date(solT); dia.setHours(12, 0, 0, 0)
      const key = `${dia.toDateString()}|${bbox.map((x) => x.toFixed(4)).join(',')}|${eds.length}`
      let curva = null
      if (zoomOk && eds.length && key !== curvaKey.current) { curvaKey.current = key; curva = curvaSombra(eds, bbox, dia, c.lat, c.lng, paso * 1.5) }
      solInfoRef.current?.({ sol, pct, zoomOk, edificios: eds.length, ...(curva ? { curva } : {}) })
    }
    // se recalcula al moverse y otra vez cuando acaban de llegar las teselas de edificios
    const tras = () => { calcular(); map.once('idle', calcular) }
    tras()
    map.on('moveend', tras)
    return () => { map.off('moveend', tras); map.off('idle', calcular) }
  }, [ready, layers.sol, solT])

  // ---- ciudad de 15 minutos: datos y color según la categoría elegida
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !c15?.geo) return
    map.getSource('c15')?.setData(c15.geo)
  }, [ready, c15?.geo])
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map?.getLayer('c15-celda') || !c15) return
    const pasos = ESCALA15.slice(0, -1).flatMap(([t, col], i) => [t + 0.5, ESCALA15[i + 1][1]])
    map.setPaintProperty('c15-celda', 'fill-color', ['step', ['get', c15.cat], ESCALA15[0][1], ...pasos])
  }, [ready, c15?.cat])

  // ---- escenario what-if
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map?.getSource('esc')) return
    if (!esc) { map.getSource('esc').setData(EMPTY); return }
    const c = 50, dLat = c / 111195
    const f = esc.ganadas.map(([lo, la]) => {
      const dLon = c / (111195 * Math.cos((la * Math.PI) / 180))
      return { type: 'Feature', properties: { k: 'gana' }, geometry: { type: 'Polygon', coordinates: [[[lo - dLon, la - dLat], [lo + dLon, la - dLat], [lo + dLon, la + dLat], [lo - dLon, la + dLat], [lo - dLon, la - dLat]]] } }
    })
    for (const x of esc.items) {
      if (x.tipo === 'carril') f.push({ type: 'Feature', properties: { k: 'carril' }, geometry: { type: 'LineString', coordinates: [x.a, x.b] } })
      else f.push(pt(x.lon, x.lat, { k: 'servicio', nom: `Nuevo: ${NOM15[x.cat]}` }))
    }
    if (esc.tool?.a) f.push(pt(esc.tool.a[0], esc.tool.a[1], { k: 'inicio' }))
    map.getSource('esc').setData({ type: 'FeatureCollection', features: f })
  }, [ready, esc])

  // ---- calidad del aire: estaciones con su ficha
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const es = live?.aire?.estaciones || []
    const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
    map.getSource('aire')?.setData({ type: 'FeatureCollection', features: es.map((e) => {
      const filas = CONTAMINANTES.filter((c) => e.valores[c]).map((c) => { const v = e.valores[c]; return `<tr><td>${NOM_CONT[c]}</td><td style="text-align:right">${v.valor} µg/m³${v.media ? ' <small>(24 h)</small>' : ''}</td><td><i style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${BANDAS[v.banda].color};margin-right:4px"></i>${BANDAS[v.banda].nom}</td></tr>` }).join('')
      const info = `<b>${esc(e.estacion)}</b> <small>· estación de ${esc(e.tipo)}</small><br><b style="color:${e.banda >= 3 ? '#b91c1c' : 'inherit'}">${BANDAS[e.banda].nom}</b> <small>(índice europeo; manda el ${NOM_CONT[e.manda]})</small><table style="font-size:12px;margin:6px 0;border-collapse:collapse">${filas}</table><small>Dato de las ${e.t.slice(11)} del ${e.t.slice(8, 10)}/${e.t.slice(5, 7)} · XVPCA, Generalitat de Catalunya</small>`
      return pt(e.lon, e.lat, { estacion: e.estacion, banda: e.banda, color: BANDAS[e.banda].color, nomBanda: BANDAS[e.banda].nom, info })
    }) })
  }, [ready, live?.aire])

  // ---- ruta recomendada
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    if (!route) return void map.getSource('route')?.setData(EMPTY)
    const a = [route.from.lon, route.from.lat]
    const b = [route.to.lon, route.to.lat]
    // la bici, si va por la red de carriles, se dibuja con su recorrido; el resto, en línea recta
    const bk = route.live.find((o) => o.mode === 'bici' && o.geom)
    const lineas = bk ? [{ type: 'Feature', properties: { bici: true }, geometry: { type: 'LineString', coordinates: bk.geom } }] : []
    if (route.best.mode !== 'bici' || !bk) lineas.push({ type: 'Feature', properties: { bici: false }, geometry: { type: 'LineString', coordinates: [a, b] } })
    map.getSource('route')?.setData({ type: 'FeatureCollection', features: [...lineas, pt(a[0], a[1]), pt(b[0], b[1])] })
  }, [ready, route])

  // ---- urbanismo: datos, filtro por grupos y selección
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !urbanisme?.geo) return
    map.getSource('urb')?.setData(urbanisme.geo)
  }, [ready, urbanisme?.geo])
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !urbanisme) return
    const ks = GRUPS.filter((g) => urbanisme.on[g.k]).map((g) => g.k)
    for (const id of ['urb-fill', 'urb-line']) map.getLayer(id) && map.setFilter(id, ['in', ['get', 'g'], ['literal', ks]])
  }, [ready, urbanisme?.on])
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const s = urbanisme?.sel
    map.getSource('urb-sel')?.setData(s?.zona?.geometry ? { type: 'Feature', properties: {}, geometry: s.zona.geometry } : EMPTY)
    map.getSource('bld-sel')?.setData(s?.bld ? { type: 'Feature', properties: { h: s.bld.h, b: s.bld.b }, geometry: s.bld.geometry } : EMPTY)
  }, [ready, urbanisme?.sel])
  // con urbanismo encendido los edificios se vuelven translúcidos para ver el color del suelo
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !map.getLayer('bld3d')) return
    map.setPaintProperty('bld3d', 'fill-extrusion-opacity', layers.urb ? 0.45 : 0.95)
  }, [ready, layers.urb])

  // ---- agua y lluvia
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !agua?.geo || !agua.r) return
    const by = Object.fromEntries(agua.r.districtes.map((d) => [d.codi, d]))
    map.getSource('agua')?.setData({ type: 'FeatureCollection', features: agua.geo.features.map((f) => ({ ...f, properties: { ...f.properties, estat: by[f.properties.codi]?.estat || 'ok', us: by[f.properties.codi]?.us || 0 } })) })
    const fill = agua.r.total.ompliment
    const pct = Math.round(fill * 100)
    map.getSource('agua-dep')?.setData({ type: 'FeatureCollection', features: DEPOSITS.map((d) => pt(d.lon, d.lat, { r: 6 + Math.sqrt(d.m3 / 1000) * 1.2, fill, label: `Depósito ${d.nom} · ${(d.m3 / 1000).toLocaleString('es-ES')} mil m³${fill >= 1 ? ' · DESBORDANDO' : ` · ${pct} %`}` })) })
  }, [ready, agua?.geo, agua?.r])
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !map.getLayer('agua-sel')) return
    map.setFilter('agua-sel', ['==', ['get', 'codi'], agua?.sel || ''])
  }, [ready, agua?.sel])

  // ---- edificios BIM: lo que el CDE tiene publicado
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !layers.bim) return
    let cancel = false
    fetch(new URL('publicados.json', new URL(CDE_URL, location.href)).href).then((r) => (r.ok ? r.json() : null)).then((pub) => {
      if (!cancel && pub) map.getSource('bim')?.setData({ type: 'FeatureCollection', features: bimFeatures(pub) })
    }).catch(() => {})
    return () => { cancel = true }
  }, [ready, layers.bim])

  // ---- volar a una alerta
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !focus) return
    if (focus.port) {
      map.fitBounds(PORT_BOUNDS, { padding: 50, pitch: 45, bearing: -35, duration: 1600, maxZoom: 14 })
      return
    }
    if (focus.bounds) {
      map.fitBounds(focus.bounds, { padding: 60, pitch: 30, bearing: 0, duration: 1600, maxZoom: 15.5 })
      return
    }
    map.flyTo({ center: [focus.lon, focus.lat], zoom: focus.zoom ?? 14.3, pitch: focus.pitch ?? 65, bearing: focus.bearing ?? map.getBearing(), duration: 1400 })
    // vista de planta (p. ej. el muelle de urgencias, en la planta -1): los edificios se aplanan a su
    // huella para ver lo que hay dentro; al alejarse (zoom < 17) vuelven a su altura
    if (focus.plan && map.getLayer('bld3d')) {
      const H = ['coalesce', ['get', 'render_height'], 8]
      map.setPaintProperty('bld3d', 'fill-extrusion-height', ['interpolate', ['linear'], ['zoom'], 17, H, 17.8, 0.2])
      map.setPaintProperty('bld3d', 'fill-extrusion-base', 0)
      const restore = () => {
        if (map.getZoom() >= 17) return
        map.setPaintProperty('bld3d', 'fill-extrusion-height', H)
        map.setPaintProperty('bld3d', 'fill-extrusion-base', ['coalesce', ['get', 'render_min_height'], 0])
        map.off('zoomend', restore)
      }
      map.on('zoomend', restore)
    }
  }, [ready, focus])

  // ---- teselas 3D opcionales
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !layers.tiles3d || !(tilesUrl || googleKey)) return
    let off = null
    let cancelled = false
    import('./tiles3d.js')
      .then((m) => m.enableTiles3D(map, { url: tilesUrl, googleKey, tier, onCredits: setCredits }))
      .then((dispose) => (cancelled ? dispose() : (off = dispose)))
      .catch(() => setMsg('No se pudo cargar la capa de teselas 3D. Revisa VITE_TILES3D_URL o VITE_GOOGLE_MAPS_KEY.'))
    return () => {
      cancelled = true
      off?.()
    }
  }, [ready, layers.tiles3d, tilesUrl, googleKey, tier])

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <div ref={box} style={{ position: 'absolute', inset: 0 }} />
      <div ref={labelsBox} className="train-pins" />
      {exportar && ready && mapRef.current && <ExportarEntorno map={mapRef.current} onClose={onCerrarExportar} />}
      {layers.agua && agua?.r && agua.r.mmh > 0 && <div className="rain-fx" style={{ '--rain': Math.min(1, 0.25 + agua.r.mmh / 120) }} aria-hidden="true" />}
      <div className="badge">
        Mapa: OpenStreetMap vía OpenFreeMap · Relieve: ICGC 5 m{layers.sat ? ' · Ortofoto: ICGC' : ''} · Radar: RainViewer · Accidentes: reales 2024 (Guàrdia Urbana) · Tráfico, metro y puerto: simulados
        {layers.tiles3d && credits && <div className="muted">Teselas 3D: {credits}</div>}
        {layers.trees && trees?.state === 'missing' && <div className="err">Árboles: faltan public/data/trees.bin y trees.json. Genéralos con scripts/build-trees.mjs (ver README).</div>}
        {layers.trees && trees?.state === 'far' && <div className="muted">Árboles: acerca el mapa (zoom ≥ 14,2) para verlos.</div>}
        {layers.trees && trees?.state === 'ok' && trees.shown != null && (
          <div className="muted">Árboles: {trees.shown.toLocaleString('es')} dibujados de {trees.n.toLocaleString('es')}{trees.capped ? ' (límite de dibujo)' : ''} · posición y especie reales (Open Data BCN, CC BY 4.0); altura y copa ilustrativas</div>
        )}
        {layers.aire && live?.aire?.t && <div className="muted">Calidad del aire: {live.aire.estaciones.length} estaciones reales de la XVPCA (Generalitat), dato de las {live.aire.t.slice(11)} del {live.aire.t.slice(8, 10)}/{live.aire.t.slice(5, 7)}{live.aire.horasRetraso > 3 ? ` (hace ${live.aire.horasRetraso} h: la red publica con retraso)` : ''} · índice europeo EAQI</div>}
        {layers.bici && bici?.red && <div className="muted">Carril bici: {bici.red.tramos.length} tramos, {bici.red.km.total.toLocaleString('es')} km ({bici.red.km.bidireccional.toLocaleString('es')} bidireccionales) · Open Data BCN (CC BY 4.0), {bici.red.fecha}</div>}
        {layers.bici && bici?.error && <div className="err">Carril bici: no se han podido cargar los datos ({bici.error}). Genéralos con scripts/build-carril-bici.mjs.</div>}
        {layers.rodalies && live?.rodalies && (
          <div className="muted">Rodalies: {live.rodalies.status === 'ok' ? `${live.rodalies.trains.length} trenes en tiempo real (Renfe, datos abiertos)` : 'sin datos de Renfe ahora mismo'}</div>
        )}
        {layers.res && residus && (
          <div className="muted">Residuos: {residus.cs.length.toLocaleString('es')} contenedores reales (OpenStreetMap) · llenado simulado {residus.mode === 'api' ? 'por la API .NET' : 'en el navegador'} · puntos verdes y puntos críticos de limpieza: Open Data BCN</div>
        )}
        {layers.v16 && emergency && (
          <div className="muted">Balizas V16: {emergency.v16.status === 'ok' ? `${emergency.v16.beacons.length} encendidas ahora en Cataluña (DGT 3.0, datos abiertos)` : emergency.v16.status === 'down' ? 'sin datos de la DGT ahora mismo' : 'cargando…'}</div>
        )}
        {layers.urg && emergency && (
          <div className="muted">Urgencias: ambulancias simuladas (GPS LoRaWAN) en rutas reales · bahías del IFC de ejemplo del Clínic{emergency.err ? ` · ${emergency.err}` : ''}</div>
        )}
        {layers.fiware && live?.fiware && (
          <div className={live.fiware.status === 'ok' ? 'muted' : 'muted'}>
            FIWARE: {live.fiware.status === 'ok' ? `${live.fiware.n} entidades${live.fiware.demo ? ' (MUESTRA, valores inventados)' : ' en tiempo real'}` : 'sin broker configurado (ver README o ?fiware=demo)'}
          </div>
        )}
        {layers.flota && <div className="muted">Flota: camiones, pedidos y mensajes LoRaWAN simulados · distancias, tiempos y trazado reales por carretera (OSRM / OpenStreetMap)</div>}
        {layers.agua && <div className="muted">Agua y lluvia: distritos y suelo reales · uso de la red y depósitos según un modelo didáctico (método racional){agua?.err ? ` · ${agua.err}` : ''}</div>}
        {layers.urb && <div className="muted">Urbanismo: calificación real del suelo (Mapa Urbanístic de Catalunya, Generalitat) · fichas de parcela del Catastro en directo{urbanisme?.err ? ` · ${urbanisme.err}` : ''}</div>}
        {msg && <div className="err">{msg}</div>}
      </div>
    </div>
  )
}
