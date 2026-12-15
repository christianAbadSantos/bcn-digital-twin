// Escenarios what-if (spec: docs/specs/escenarios.md): el «después» se calcula con los mismos modelos que el «antes».
import { CATEGORIAS15, minutosAPie } from './ciudad15.js'
import { aXY } from './bici.js'

const MAX_M = 2500

// ---- tarea 2 · un servicio nuevo: datos15 = { categorias, celdas, dist, nombres } (como public/data/ciudad15.json)
export function conServicio(datos15, { cat, lon, lat }) {
  const j = (datos15.categorias || CATEGORIAS15).indexOf(cat)
  if (j < 0) return datos15
  const p = aXY([lon, lat])
  const celdas = datos15.celdas.map((c) => {
    const q = aXY([c[0], c[1]])
    const d = Math.hypot(q[0] - p[0], q[1] - p[1])
    if (d > MAX_M) return c
    const m = minutosAPie(d), antes = c[2 + j]
    if (antes !== null && antes <= m) return c
    const n = c.slice()
    n[2 + j] = m
    return n
  })
  return { ...datos15, celdas }
}

const cumple = (c) => c.slice(2).every((m) => m !== null && m <= 15)

export function resumen15(datos15) {
  const { celdas, dist, nombres } = datos15
  const n = nombres.map(() => 0), ok = nombres.map(() => 0)
  let tot = 0
  celdas.forEach((c, i) => {
    const k = dist[i]
    n[k]++
    if (cumple(c)) { ok[k]++; tot++ }
  })
  const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0)
  return { pct15: pct(tot, celdas.length), distritos: nombres.map((nombre, k) => ({ nombre, pct15: pct(ok[k], n[k]), celdas: n[k], ok: ok[k] })) }
}

// celdas que cumplen en `despues` y no en `antes` (mismo orden de celdas)
export const celdasGanadas = (antes, despues) => despues.celdas.filter((c, i) => cumple(c) && !cumple(antes.celdas[i]))

// ---- tarea 3 · un carril nuevo (tramo recto a–b): quita de la lista las celdas a menos de `umbral` metros del tramo
export function sinCeldasLejos(celdasLejos, a, b, umbral = 300) {
  const A = aXY(a), B = aXY(b)
  const dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy
  return celdasLejos.filter((c) => {
    const P = aXY(c)
    const t = L2 ? Math.max(0, Math.min(1, ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / L2)) : 0
    return Math.hypot(P[0] - A[0] - t * dx, P[1] - A[1] - t * dy) > umbral
  })
}
