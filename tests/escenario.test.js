// Escenarios what-if (spec: docs/specs/escenarios.md)
import { describe, expect, it } from 'vitest'
import { CATEGORIAS15, accesibilidad } from '../shared/ciudad15.js'
import { conServicio, resumen15, sinCeldasLejos } from '../shared/escenario.js'
import { grafoCarriles, rutaBici } from '../shared/bici.js'

const R = 6371008.8, LAT = 41.39, LON = 2.17
const ll = (x, y) => [LON + (x / (R * Math.cos((LAT * Math.PI) / 180))) * (180 / Math.PI), LAT + (y / R) * (180 / Math.PI)]
const caja = (nombre, x0, y0, x1, y1) => ({ nombre, geometry: { type: 'Polygon', coordinates: [[ll(x0, y0), ll(x1, y0), ll(x1, y1), ll(x0, y1), ll(x0, y0)]] } })
const serv = (cat, x, y) => ({ cat, lon: ll(x, y)[0], lat: ll(x, y)[1] })
const datos = (servicios, distritos) => ({ categorias: CATEGORIAS15, ...accesibilidad(servicios, distritos, { celda: 100 }) })

describe('tarea 1 · distrito de cada celda', () => {
  it('las celdas del segundo distrito llevan el índice 1', () => {
    const r = accesibilidad([], [caja('A', 0, 0, 300, 300), caja('B', 1000, 0, 1300, 300)], { celda: 100 })
    expect(r.dist).toHaveLength(r.celdas.length)
    expect(r.dist.filter((i) => i === 1)).toHaveLength(9)
    expect(r.celdas[r.dist.indexOf(1)][0]).toBeGreaterThan(ll(1000, 0)[0])
  })
})

describe('tarea 2 · servicio nuevo', () => {
  const sinSalud = CATEGORIAS15.filter((c) => c !== 'salud').map((c) => serv(c, 500, 500))
  const d = datos(sinSalud, [caja('Centro', 0, 0, 1000, 1000), caja('Lejos', 4000, 0, 4300, 300)])
  it('una salud nueva en el centro: del 0 % al 100 %', () => {
    expect(resumen15(d).distritos.find((x) => x.nombre === 'Centro').pct15).toBe(0)
    const d2 = conServicio(d, serv('salud', 500, 500))
    expect(resumen15(d2).distritos.find((x) => x.nombre === 'Centro').pct15).toBe(100)
    expect(resumen15(d2).pct15).toBeGreaterThan(resumen15(d).pct15)
  })
  it('las celdas a más de 2,5 km no cambian y no se toca el original', () => {
    const d2 = conServicio(d, serv('salud', 500, 500))
    d.dist.forEach((k, i) => { if (k === 1) expect(d2.celdas[i]).toEqual(d.celdas[i]) })
    expect(d.celdas[0][2 + CATEGORIAS15.indexOf('salud')]).toBeNull()
  })
  it('un servicio nunca empeora una celda', () => {
    const d1 = conServicio(d, serv('salud', 500, 500))
    const d2 = conServicio(d1, serv('salud', 900, 900))
    d2.celdas.forEach((c, i) => c.slice(2).forEach((m, j) => {
      const antes = d1.celdas[i][2 + j]
      if (antes !== null) expect(m).toBeLessThanOrEqual(antes)
    }))
  })
})

describe('tarea 3 · carril nuevo', () => {
  const a = ll(0, 0), b = ll(1000, 0)
  it('quita las celdas a menos de 300 m del tramo y deja las demás', () => {
    const celdas = [ll(500, 200), ll(500, 400), ll(1200, 0), ll(-150, 100)]
    const quedan = sinCeldasLejos(celdas, a, b, 300)
    expect(quedan).toEqual([ll(500, 400)]) // 200 m al lado, 200 m pasado el final y 180 m del inicio: ya cerca
  })
  it('la prolongación del tramo no cuenta: a 400 m del final sigue lejos', () => {
    expect(sinCeldasLejos([ll(1400, 0)], a, b, 300)).toHaveLength(1)
  })
})

describe('tarea 4 · ruta en bici con el carril nuevo', () => {
  it('un carril a lo largo de un trayecto sin red baja el tiempo', () => {
    const lejos = [{ id: 'x', coords: [ll(0, 5000), ll(500, 5000)] }] // una red que no sirve para este trayecto
    const o = ll(0, 0), dst = ll(3000, 0)
    const antes = rutaBici(grafoCarriles(lejos), o, dst)
    const despues = rutaBici(grafoCarriles([...lejos, { id: 'nuevo', coords: [ll(0, 0), ll(3000, 0)] }]), o, dst)
    expect(despues.minutos).toBeLessThan(antes.minutos)
    expect(despues.mCarril).toBeGreaterThan(2900)
  })
})
