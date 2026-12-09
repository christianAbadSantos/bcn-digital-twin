// Carriles bici: datos de la red, huecos por distrito y rutas por la red (spec: docs/specs/carril-bici.md)
import { describe, expect, it } from 'vitest'
import { cobertura, componentes, grafoCarriles, longitudM, rutaBici, tipoCarril } from '../shared/bici.js'

// metros (x hacia el este, y hacia el norte) desde un punto de Barcelona → [lon, lat]
const LON0 = 2.17, LAT0 = 41.39
const M_LAT = 111195
const M_LON = M_LAT * Math.cos((LAT0 * Math.PI) / 180)
const ll = (x, y) => [LON0 + x / M_LON, LAT0 + y / M_LAT]
const tramo = (id, ...pts) => ({ id, nombre: id, tipo: 'bidireccional', coords: pts.map(([x, y]) => ll(x, y)) })
const cuadrado = (lado) => ({ type: 'Polygon', coordinates: [[ll(0, 0), ll(lado, 0), ll(lado, lado), ll(0, lado), ll(0, 0)]] })

describe('tarea 1 · datos de la red', () => {
  it('tipoCarril reconoce el tipo sin importar mayúsculas', () => {
    expect(tipoCarril('Carril bici bidireccional Av. Meridiana')).toBe('bidireccional')
    expect(tipoCarril('CARRIL BICI UNIDIRECCIONAL Carrer de Sants')).toBe('unidireccional')
    expect(tipoCarril('Carril bici pg Taulat')).toBe('otro')
    expect(tipoCarril('')).toBe('otro')
    expect(tipoCarril(undefined)).toBe('otro')
  })
  it('longitudM de 0,01° de latitud da unos 1.112 m', () => {
    expect(longitudM([[2.17, 41.39], [2.17, 41.4]])).toBeGreaterThan(1110)
    expect(longitudM([[2.17, 41.39], [2.17, 41.4]])).toBeLessThan(1114)
  })
  it('longitudM suma los tramos y da 0 con menos de dos puntos', () => {
    expect(longitudM([ll(0, 0), ll(300, 0), ll(300, 400)])).toBeCloseTo(700, 0)
    expect(longitudM([ll(0, 0)])).toBe(0)
    expect(longitudM([])).toBe(0)
  })
})

describe('tarea 3 · huecos de la red', () => {
  const distrito = { nombre: 'Cuadrado', geometry: cuadrado(1000) }
  it('un carril que cruza por el centro: 1 km de red y el 40 % lejos', () => {
    const r = cobertura([tramo('c', [500, 0], [500, 1000])], [distrito], { celda: 100, umbral: 300 })
    expect(r.distritos[0].nombre).toBe('Cuadrado')
    expect(r.distritos[0].km).toBeCloseTo(1, 2)
    expect(r.distritos[0].pctLejos).toBeCloseTo(40, 0)
    expect(r.celdasLejos).toHaveLength(40)
  })
  it('sin carriles, todo queda lejos', () => {
    const r = cobertura([], [distrito], { celda: 100, umbral: 300 })
    expect(r.distritos[0].km).toBe(0)
    expect(r.distritos[0].pctLejos).toBe(100)
  })
  it('solo cuenta los km que caen dentro del distrito', () => {
    const r = cobertura([tramo('largo', [500, -1000], [500, 2000])], [distrito], { celda: 100, umbral: 300 })
    expect(r.distritos[0].km).toBeCloseTo(1, 1)
  })
})

describe('tarea 5 · grafo y ruta', () => {
  it('une los extremos a menos de 15 m y no los que están a 40 m', () => {
    expect(componentes(grafoCarriles([tramo('a', [0, 0], [500, 0]), tramo('b', [510, 0], [1000, 0])], { unir: 15 }))).toBe(1)
    expect(componentes(grafoCarriles([tramo('a', [0, 0], [500, 0]), tramo('b', [540, 0], [1000, 0])], { unir: 15 }))).toBe(2)
  })
  it('dos carriles en L unidos en la esquina se recorren seguidos', () => {
    const g = grafoCarriles([tramo('a', [0, 0], [1000, 0]), tramo('b', [1000, 0], [1000, 1000])])
    const r = rutaBici(g, ll(0, 0), ll(1000, 1000))
    expect(r.mCarril).toBeCloseTo(2000, -1)
    expect(r.mFuera).toBeLessThan(1)
    expect(r.minutos).toBeCloseTo(7.5, 1) // 2 km a 16 km/h
    expect(r.coords.length).toBeGreaterThan(2)
  })
  it('un origen a 200 m de la red entra en ella en diagonal: entre 260 y 330 m fuera de carril', () => {
    const g = grafoCarriles([tramo('a', [0, 0], [1000, 0]), tramo('b', [1000, 0], [1000, 1000])])
    const r = rutaBici(g, ll(0, -200), ll(1000, 1000))
    expect(r.mFuera).toBeGreaterThanOrEqual(259)
    expect(r.mFuera).toBeLessThan(330)
    expect(r.mCarril).toBeGreaterThan(1800)
    expect(r.mCarril).toBeLessThanOrEqual(2001)
    expect(r.minutos).toBeLessThan((1.3 * Math.hypot(1000, 1200)) / 200) // más rápido que ir directo a 12 km/h
  })
  it('se puede entrar a la red a mitad de un tramo', () => {
    const g = grafoCarriles([tramo('a', [0, 0], [2000, 0])])
    const r = rutaBici(g, ll(1000, -100), ll(2000, 0))
    expect(r.mFuera).toBeLessThan(170)
    expect(r.mCarril).toBeLessThan(1000)
  })
  it('si ir directo es más rápido, va directo', () => {
    const g = grafoCarriles([tramo('lejos', [5000, 5000], [6000, 5000])])
    const r = rutaBici(g, ll(0, 0), ll(300, 0))
    expect(r.mCarril).toBe(0)
    expect(r.mFuera).toBeCloseTo(390, -1)
  })
  it('sin red devuelve null', () => {
    expect(rutaBici(grafoCarriles([]), ll(0, 0), ll(100, 0))).toBeNull()
  })
})

describe('tarea 6 · planificador', async () => {
  const { buildSnapshot, recommendRoutes } = await import('../shared/engine.js')
  const snap = buildSnapshot(Date.UTC(2026, 5, 10, 10), { rain: 0, wind: 5, temp: 22 }, { db: false })
  const bici = (r) => r.live.find((o) => o.mode === 'bici')
  // carril recto entre Plaça Catalunya y la Sagrada Família
  const g = grafoCarriles([{ id: 'x', coords: [[2.17, 41.387], [2.1744, 41.4036]] }])

  it('sin tramos, el modo bici es el de antes', () => {
    const a = bici(recommendRoutes('catalunya', 'sagrada', snap))
    const b = bici(recommendRoutes('catalunya', 'sagrada', snap, { grafo: null }))
    expect(b.minutes).toBe(a.minutes)
    expect(a.geom).toBeUndefined()
  })
  it('si casi todo es carril, tarda menos que la cuenta fija y lo explica', () => {
    const sin = bici(recommendRoutes('catalunya', 'sagrada', snap))
    const con = bici(recommendRoutes('catalunya', 'sagrada', snap, { grafo: g }))
    expect(con.minutes).toBeLessThan(sin.minutes)
    expect(con.reasons.join(' ')).toMatch(/km por carril bici \(\d+ %\)/)
    expect(con.reasons.join(' ')).toMatch(/unidireccionales/)
    expect(con.geom.length).toBeGreaterThan(2)
  })
  it('la lluvia sigue penalizando la bici', () => {
    const mojado = buildSnapshot(Date.UTC(2026, 5, 10, 10), { rain: 5, wind: 5, temp: 22 }, { db: false })
    const seco = bici(recommendRoutes('catalunya', 'sagrada', snap, { grafo: g }))
    const lluvia = bici(recommendRoutes('catalunya', 'sagrada', mojado, { grafo: g }))
    expect(lluvia.minutes).toBeGreaterThan(seco.minutes)
  })
})
