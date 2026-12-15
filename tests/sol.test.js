// Sol, sombra y calor (spec: docs/specs/sol-sombra.md)
import { describe, expect, it } from 'vitest'
import { enSombra, pctSombra, posicionSol, salidaPuesta, sombraEdificio } from '../shared/sol.js'

const LAT = 41.39, LON = 2.17
// metros alrededor de un punto de Barcelona → lon/lat
const R = 6371008.8
const ll = (x, y) => [LON + (x / (R * Math.cos((LAT * Math.PI) / 180))) * (180 / Math.PI), LAT + (y / R) * (180 / Math.PI)]
const rect = (x0, y0, x1, y1) => [ll(x0, y0), ll(x1, y0), ll(x1, y1), ll(x0, y1), ll(x0, y0)]

describe('tarea 1 · posición del sol', () => {
  it('21 de junio a mediodía solar: unos 72° de altura, hacia el sur', () => {
    const s = posicionSol(new Date(Date.UTC(2026, 5, 21, 11, 53)), LAT, LON)
    expect(s.altura).toBeGreaterThan(71.5)
    expect(s.altura).toBeLessThan(72.6)
    expect(Math.abs(s.acimut - 180)).toBeLessThan(2)
  })
  it('equinoccio de marzo a mediodía: unos 48,6°', () => {
    const s = posicionSol(new Date(Date.UTC(2026, 2, 20, 12, 0)), LAT, LON)
    expect(Math.abs(s.altura - 48.6)).toBeLessThan(1)
  })
  it('por la tarde el sol está al oeste; a medianoche, bajo el horizonte', () => {
    expect(posicionSol(new Date(Date.UTC(2026, 5, 21, 16, 0)), LAT, LON).acimut).toBeGreaterThan(240)
    expect(posicionSol(new Date(Date.UTC(2026, 5, 21, 23, 0)), LAT, LON).altura).toBeLessThan(0)
  })
  it('21 de junio: sale hacia las 4:18 UTC y se pone hacia las 19:29 UTC', () => {
    const { salida, puesta } = salidaPuesta(new Date(Date.UTC(2026, 5, 21, 12)), LAT, LON)
    expect(Math.abs(salida.getTime() - Date.UTC(2026, 5, 21, 4, 18))).toBeLessThan(3 * 60e3)
    expect(Math.abs(puesta.getTime() - Date.UTC(2026, 5, 21, 19, 29))).toBeLessThan(3 * 60e3)
  })
})

describe('tarea 2 · sombra de un edificio', () => {
  const sur45 = { altura: 45, acimut: 180 }
  const s = sombraEdificio(rect(0, 0, 10, 10), 10, sur45)
  it('con el sol al sur, la sombra va 10 m hacia el norte', () => {
    expect(enSombra(ll(5, 15), s)).toBe(true)
    expect(enSombra(ll(5, -5), s)).toBe(false)
    expect(enSombra(ll(5, 25), s)).toBe(false)
  })
  it('con el sol al oeste, la sombra va al este', () => {
    const o = sombraEdificio(rect(0, 0, 10, 10), 10, { altura: 45, acimut: 270 })
    expect(enSombra(ll(15, 5), o)).toBe(true)
    expect(enSombra(ll(-5, 5), o)).toBe(false)
  })
  it('de noche no se calcula sombra', () => {
    expect(sombraEdificio(rect(0, 0, 10, 10), 10, { altura: -5, acimut: 180 })).toEqual([])
  })
})

describe('tarea 3 · % de calle a la sombra', () => {
  // dos bloques de 20 m de alto con una calle de 10 m en medio (de este a oeste)
  const eds = [{ anillo: rect(-50, -40, 50, 0), h: 20 }, { anillo: rect(-50, 10, 50, 50), h: 20 }]
  const caja = [ll(-30, 0), ll(30, 10)].flat() // [lon0, lat0, lon1, lat1]: solo la calle
  it('sol bajo al sur: la calle entera a la sombra', () => {
    expect(pctSombra(eds, caja, { altura: 30, acimut: 180 }, 2)).toBeGreaterThan(95)
  })
  it('sol casi en vertical: casi toda al sol', () => {
    expect(pctSombra(eds, caja, { altura: 80, acimut: 180 }, 2)).toBeLessThan(45)
  })
  it('de noche no hay % (null)', () => {
    expect(pctSombra(eds, caja, { altura: -3, acimut: 0 }, 2)).toBeNull()
  })
})
