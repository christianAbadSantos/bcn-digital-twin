// Ciudad de 15 minutos (spec: docs/specs/ciudad-15-minutos.md): minutos a pie desde cada celda de 100 m
// hasta el servicio más cercano de cada categoría (OpenStreetMap), y % de cada distrito que lo tiene todo a 15 min.
import { aLL, aXY, dentro, poligonosXY } from './bici.js'

export const CATEGORIAS15 = ['educacion', 'salud', 'compra', 'verde', 'cultura']
export const NOM15 = { educacion: 'Educación', salud: 'Salud', compra: 'Compra', verde: 'Verde', cultura: 'Cultura' }
const RODEO = 1.3, M_MIN = 80, MAX_M = 2500

// ---- tarea 1
export function categoria15(t = {}) {
  if (t.amenity === 'school' || t.amenity === 'kindergarten') return 'educacion'
  if (t.amenity === 'clinic' || t.amenity === 'doctors' || t.amenity === 'hospital') return 'salud'
  if (t.shop === 'supermarket' || t.shop === 'greengrocer' || t.amenity === 'marketplace') return 'compra'
  if (t.leisure === 'park' || t.leisure === 'playground') return 'verde'
  if (t.amenity === 'library') return 'cultura'
  return null
}
export const minutosAPie = (m) => Math.round((m * RODEO) / M_MIN)

// ---- tarea 2
// servicios: [{ cat, lon, lat }]; distritos: [{ nombre, geometry }]
export function accesibilidad(servicios, distritos, { celda = 100 } = {}) {
  // un índice de cubos de 500 m por categoría
  const B = 500
  const idx = Object.fromEntries(CATEGORIAS15.map((c) => [c, new Map()]))
  for (const s of servicios) {
    if (!idx[s.cat]) continue
    const p = aXY([s.lon, s.lat])
    const k = `${Math.floor(p[0] / B)},${Math.floor(p[1] / B)}`
    if (!idx[s.cat].has(k)) idx[s.cat].set(k, [])
    idx[s.cat].get(k).push(p)
  }
  const R = Math.ceil(MAX_M / B)
  const masCerca = (cat, p) => {
    const bx = Math.floor(p[0] / B), by = Math.floor(p[1] / B)
    let mejor = Infinity
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
      const l = idx[cat].get(`${bx + i},${by + j}`)
      if (l) for (const q of l) { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < mejor) mejor = d }
    }
    return mejor <= MAX_M ? minutosAPie(mejor) : null
  }

  const celdas = [], dist = [], res = []
  for (const [di, d] of distritos.entries()) {
    const pol = poligonosXY(d.geometry)
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (const p of pol) for (const r of p) for (const [x, y] of r) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
    let n = 0, ok = 0
    const okCat = Object.fromEntries(CATEGORIAS15.map((c) => [c, 0]))
    for (let x = Math.floor(x0 / celda) * celda + celda / 2; x < x1; x += celda) {
      for (let y = Math.floor(y0 / celda) * celda + celda / 2; y < y1; y += celda) {
        if (!dentro([x, y], pol)) continue
        const mins = CATEGORIAS15.map((c) => masCerca(c, [x, y]))
        const [lon, lat] = aLL([x, y])
        celdas.push([Math.round(lon * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5, ...mins])
        dist.push(di)
        n++
        if (mins.every((m) => m !== null && m <= 15)) ok++
        CATEGORIAS15.forEach((c, i) => { if (mins[i] !== null && mins[i] <= 15) okCat[c]++ })
      }
    }
    const pct = (v) => (n ? Math.round((v / n) * 1000) / 10 : 0)
    const falla = CATEGORIAS15.reduce((a, c) => (okCat[c] < okCat[a] ? c : a))
    res.push({ nombre: d.nombre, celdas: n, pct15: pct(ok), pctCat: Object.fromEntries(CATEGORIAS15.map((c) => [c, pct(okCat[c])])), falla })
  }
  // dist: índice (en `nombres`, el orden de entrada) del distrito de cada celda
  return { celdas, dist, nombres: distritos.map((d) => d.nombre), distritos: res.sort((a, b) => a.pct15 - b.pct15) }
}
