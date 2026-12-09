// Genera los datos de la capa de carriles bici (spec: docs/specs/carril-bici.md):
//   public/data/carril-bici.json            tramos de la red con nombre, tipo, longitud y coordenadas
//   public/data/carril-bici-cobertura.json  km de red y % de superficie a más de 300 m de un carril, por distrito
// Fuente: «Carril bici» de Open Data BCN (CC BY 4.0). El GeoJSON llega en Latin-1.
// Los límites de los distritos salen de public/data/drenaje.json (scripts/build-drenaje.mjs).
// Uso: node scripts/build-carril-bici.mjs
import fs from 'node:fs'
import path from 'node:path'
import { cobertura, longitudM, tipoCarril } from '../shared/bici.js'

const URL = 'https://opendata-ajuntament.barcelona.cat/data/dataset/e3497ea4-0bae-4093-94a7-119df50a8a74/resource/4608cf0c-2f11-4a25-891f-c5afc3af82c5/download'
const UA = 'bcn-digital-twin/0.5 (+https://bcn-digital-twin.pages.dev)'
const OUT = path.resolve('public/data')
const r5 = (v) => Math.round(v * 1e5) / 1e5

const res = await fetch(URL, { headers: { 'User-Agent': UA } })
if (!res.ok) throw new Error(`Open Data BCN respondió ${res.status}`)
const buf = Buffer.from(await res.arrayBuffer())
// el fichero viene en Latin-1; si algún día llega en UTF-8 válido, se respeta
const texto = (() => { const u = buf.toString('utf8'); return u.includes('�') ? buf.toString('latin1') : u })()
const gj = JSON.parse(texto)

const tramos = []
for (const f of gj.features) {
  const g = f.geometry
  const lineas = g?.type === 'LineString' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates : []
  lineas.forEach((c, k) => {
    if (c.length < 2) return
    const coords = c.map(([lo, la]) => [r5(lo), r5(la)])
    const nombre = String(f.properties.TOOLTIP || '').replace(/\s+/g, ' ').trim()
    tramos.push({ id: lineas.length > 1 ? `${f.properties.ID}-${k}` : f.properties.ID, nombre, tipo: tipoCarril(nombre), m: Math.round(longitudM(coords)), coords })
  })
}
const km = (t) => Math.round(tramos.filter((x) => !t || x.tipo === t).reduce((s, x) => s + x.m, 0) / 100) / 10
const fecha = new Date().toISOString().slice(0, 10)
const fuente = 'Carril bici, Open Data BCN (CC BY 4.0)'
fs.writeFileSync(path.join(OUT, 'carril-bici.json'), JSON.stringify({ fuente, fecha, km: { total: km(), bidireccional: km('bidireccional'), unidireccional: km('unidireccional') }, tramos }))

const drenaje = JSON.parse(fs.readFileSync(path.join(OUT, 'drenaje.json'), 'utf8'))
const distritos = drenaje.features.map((f) => ({ nombre: f.properties.nom, geometry: f.geometry }))
const cob = cobertura(tramos, distritos, { celda: 100, umbral: 300 })
fs.writeFileSync(path.join(OUT, 'carril-bici-cobertura.json'), JSON.stringify({ fuente: `${fuente}; distritos: Open Data BCN`, fecha, celda: 100, umbral: 300, ...cob }))

console.log(`${tramos.length} tramos · ${km()} km (bidireccional ${km('bidireccional')}, unidireccional ${km('unidireccional')}, otro ${km('otro')})`)
for (const d of cob.distritos) console.log(`  ${d.nombre.padEnd(22)} ${String(d.km).padStart(6)} km · ${String(d.pctLejos).padStart(5)} % lejos`)
console.log(`  celdas lejos: ${cob.celdasLejos.length}`)
