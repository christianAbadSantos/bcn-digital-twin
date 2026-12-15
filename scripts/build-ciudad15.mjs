// Genera public/data/ciudad15.json (spec: docs/specs/ciudad-15-minutos.md): servicios de OpenStreetMap en
// Barcelona (API Overpass, con espejo de reserva) y minutos a pie desde cada celda de 100 m a cada categoría.
// Los límites de los distritos salen de public/data/drenaje.json.
// Uso: node scripts/build-ciudad15.mjs
import fs from 'node:fs'
import path from 'node:path'
import { CATEGORIAS15, accesibilidad, categoria15 } from '../shared/ciudad15.js'

const SERVIDORES = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.private.coffee/api/interpreter']
const UA = 'bcn-digital-twin/0.5 (+https://bcn-digital-twin.pages.dev)'
const OUT = path.resolve('public/data')
const Q = `[out:json][timeout:120];area["name"="Barcelona"]["admin_level"="8"]->.a;(
nwr["amenity"~"^(school|kindergarten|clinic|doctors|hospital|marketplace|library)$"](area.a);
nwr["shop"~"^(supermarket|greengrocer)$"](area.a);
nwr["leisure"~"^(park|playground)$"](area.a););out center tags;`

let datos = null
for (const url of SERVIDORES) {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ data: Q }) })
    if (!r.ok) throw new Error(`respondió ${r.status}`)
    datos = await r.json()
    console.log(`Overpass: ${url}`)
    break
  } catch (e) {
    console.warn(`${url}: ${e.message}`)
  }
}
if (!datos) throw new Error('Ningún servidor de Overpass ha respondido')

const servicios = []
for (const e of datos.elements) {
  const cat = categoria15(e.tags)
  const lon = e.lon ?? e.center?.lon, lat = e.lat ?? e.center?.lat
  if (cat && Number.isFinite(lon) && Number.isFinite(lat)) servicios.push({ cat, lon, lat, nombre: e.tags.name || '' })
}

const drenaje = JSON.parse(fs.readFileSync(path.join(OUT, 'drenaje.json'), 'utf8'))
const distritos = drenaje.features.map((f) => ({ nombre: f.properties.nom, geometry: f.geometry }))
const { celdas, dist, nombres, distritos: res } = accesibilidad(servicios, distritos, { celda: 100 })

const n = Object.fromEntries(CATEGORIAS15.map((c) => [c, servicios.filter((s) => s.cat === c).length]))
const total = celdas.length
const ok = celdas.filter((c) => c.slice(2).every((m) => m !== null && m <= 15)).length
fs.writeFileSync(path.join(OUT, 'ciudad15.json'), JSON.stringify({
  fuente: 'OpenStreetMap (ODbL), vía Overpass', fecha: new Date().toISOString().slice(0, 10), celda: 100, categorias: CATEGORIAS15, servicios: n,
  pct15: Math.round((ok / total) * 1000) / 10, distritos: res, nombres, dist, celdas,
}))
console.log(`${servicios.length} servicios`, n)
console.log(`${total} celdas · ${Math.round((ok / total) * 1000) / 10} % con todo a 15 min`)
for (const d of res) console.log(`${d.nombre.padEnd(22)} ${String(d.pct15).padStart(5)} %  falla: ${d.falla}`)
