// Ciudad de 15 minutos (spec: docs/specs/ciudad-15-minutos.md)
import { describe, expect, it } from 'vitest'
import { CATEGORIAS15, accesibilidad, categoria15, minutosAPie } from '../shared/ciudad15.js'

const R = 6371008.8, LAT = 41.39, LON = 2.17
const ll = (x, y) => [LON + (x / (R * Math.cos((LAT * Math.PI) / 180))) * (180 / Math.PI), LAT + (y / R) * (180 / Math.PI)]
const cuadrado = (lado) => ({ nombre: 'Prueba', geometry: { type: 'Polygon', coordinates: [[ll(0, 0), ll(lado, 0), ll(lado, lado), ll(0, lado), ll(0, 0)]] } })
const serv = (cat, x, y) => ({ cat, lon: ll(x, y)[0], lat: ll(x, y)[1] })
const todos = (x, y, sin = null) => CATEGORIAS15.filter((c) => c !== sin).map((c) => serv(c, x, y))

describe('tarea 1 · categorías y minutos', () => {
  it('clasifica las etiquetas de OpenStreetMap', () => {
    expect(categoria15({ amenity: 'school' })).toBe('educacion')
    expect(categoria15({ amenity: 'kindergarten' })).toBe('educacion')
    expect(categoria15({ amenity: 'clinic' })).toBe('salud')
    expect(categoria15({ amenity: 'pharmacy' })).toBeNull()
    expect(categoria15({ leisure: 'park' })).toBe('verde')
    expect(categoria15({ shop: 'supermarket' })).toBe('compra')
    expect(categoria15({ amenity: 'marketplace' })).toBe('compra')
    expect(categoria15({ amenity: 'library' })).toBe('cultura')
    expect(categoria15({ amenity: 'parking_entrance' })).toBeNull()
  })
  it('800 m en línea recta son 13 min a pie (×1,3 a 80 m/min)', () => {
    expect(minutosAPie(800)).toBe(13)
    expect(minutosAPie(0)).toBe(0)
  })
})

describe('tarea 2 · accesibilidad', () => {
  it('todo en el centro de un km²: el centro a 0–1 min, la celda de la esquina (centro a 636 m) a 10–11, todo a 15 min', () => {
    const r = accesibilidad(todos(500, 500), [cuadrado(1000)], { celda: 100 })
    expect(r.celdas).toHaveLength(100)
    const centro = r.celdas.reduce((a, c) => (Math.max(...c.slice(2)) < Math.max(...a.slice(2)) ? c : a))
    expect(Math.max(...centro.slice(2))).toBeLessThanOrEqual(1)
    const peor = Math.max(...r.celdas.map((c) => Math.max(...c.slice(2))))
    expect(peor).toBeGreaterThanOrEqual(10)
    expect(peor).toBeLessThanOrEqual(11)
    expect(r.distritos[0]).toMatchObject({ nombre: 'Prueba', pct15: 100 })
  })
  it('sin salud el distrito queda al 0 % y la que falla es salud', () => {
    const r = accesibilidad(todos(500, 500, 'salud'), [cuadrado(1000)], { celda: 100 })
    expect(r.distritos[0].pct15).toBe(0)
    expect(r.distritos[0].falla).toBe('salud')
    expect(r.celdas[0][2 + CATEGORIAS15.indexOf('salud')]).toBeNull()
  })
  it('un servicio a más de 2,5 km no cuenta', () => {
    const r = accesibilidad([...todos(500, 500, 'cultura'), serv('cultura', 4000, 500)], [cuadrado(1000)], { celda: 100 })
    expect(r.celdas.every((c) => c[2 + CATEGORIAS15.indexOf('cultura')] === null)).toBe(true)
  })
  it('a medio camino: la mitad lejana del distrito no llega', () => {
    // todo en el borde oeste de un rectángulo de 2 km de largo: al este de ~920 m (15 min) ya no cumple
    const rect = { nombre: 'Largo', geometry: { type: 'Polygon', coordinates: [[ll(0, 0), ll(2000, 0), ll(2000, 200), ll(0, 200), ll(0, 0)]] } }
    const r = accesibilidad(todos(0, 100), [rect], { celda: 100 })
    expect(r.distritos[0].pct15).toBeGreaterThan(40)
    expect(r.distritos[0].pct15).toBeLessThanOrEqual(55)
  })
})
