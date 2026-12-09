// Calidad del aire: lectura de la XVPCA, índice europeo (EAQI) y avisos (spec: docs/specs/calidad-aire.md)
import { describe, expect, it } from 'vitest'
import { aMedidas, avisosAire, bandaEAQI, estadoEstaciones } from '../shared/aire.js'

const fila = (contaminante, data, horas, estacio = 'Barcelona (Eixample)', tipus = 'traffic') => ({
  nom_estacio: estacio, contaminant: contaminante, data: `${data}T00:00:00.000`, tipus_estacio: tipus, latitud: '41.385315', longitud: '2.1537998',
  ...Object.fromEntries(Object.entries(horas).map(([h, v]) => [`h${String(h).padStart(2, '0')}`, String(v)])),
})
// 24 h seguidas de un valor, opcionalmente con un pico en una hora
const dia = (contaminante, valor, pico = null, estacio) => fila(contaminante, '2026-12-06', Object.fromEntries(Array.from({ length: 24 }, (_, i) => [i + 1, pico && i + 1 === pico[0] ? pico[1] : valor])), estacio)

describe('tarea 1 · lectura de los datos', () => {
  it('cada hNN es una medida a la hora en que acaba', () => {
    const m = aMedidas([fila('NO2', '2026-12-07', { 1: 30, 2: 35 })])
    expect(m).toHaveLength(2)
    expect(m.map((x) => x.t)).toEqual(['2026-12-07T01:00', '2026-12-07T02:00'])
    expect(m[1]).toMatchObject({ estacion: 'Eixample', contaminante: 'NO2', valor: 35, tipo: 'tráfico' })
    expect(m[0].lat).toBeCloseTo(41.385315, 6)
  })
  it('h24 es la medianoche del día siguiente', () => {
    expect(aMedidas([fila('O3', '2026-12-31', { 24: 50 })])[0].t).toBe('2027-01-01T00:00')
  })
  it('una fila sin horas no da nada y las horas vacías se descartan', () => {
    expect(aMedidas([fila('NO2', '2026-12-07', {})])).toHaveLength(0)
    expect(aMedidas([{ ...fila('NO2', '2026-12-07', { 1: 30 }), h02: '' }])).toHaveLength(1)
  })
})

describe('tarea 2 · índice europeo', () => {
  it('bandas de NO2 en los límites', () => {
    expect(bandaEAQI('NO2', 40)).toBe(0)
    expect(bandaEAQI('NO2', 41)).toBe(1)
    expect(bandaEAQI('NO2', 230)).toBe(3)
    expect(bandaEAQI('NO2', 400)).toBe(5)
  })
  it('CO y NOx no cuentan para el índice', () => {
    expect(bandaEAQI('CO', 1000)).toBeNull()
    expect(bandaEAQI('NOX', 500)).toBeNull()
  })
  it('las partículas van en media de 24 h: un pico de una hora no salta de banda', () => {
    const [e] = estadoEstaciones(aMedidas([dia('PM10', 18, [12, 120]), dia('NO2', 20)]))
    expect(Math.abs(e.valores.PM10.valor - (18 * 23 + 120) / 24)).toBeLessThan(0.06) // redondeado a una décima; 22,3: razonablemente buena (la hora de 120 sola sería muy desfavorable)
    expect(e.valores.PM10.banda).toBe(1)
    expect(e.valores.PM10.media).toBe(true)
  })
  it('la estación toma la peor banda y dice qué contaminante manda', () => {
    const [e] = estadoEstaciones(aMedidas([dia('NO2', 100), dia('O3', 30), dia('PM2.5', 8)]))
    expect(e.banda).toBe(2)
    expect(e.manda).toBe('NO2')
    expect(e.t).toBe('2026-12-07T00:00')
    expect(e.serie.NO2).toHaveLength(24)
  })
  it('una estación por nombre, ordenadas de peor a mejor', () => {
    const es = estadoEstaciones(aMedidas([dia('NO2', 20, null, 'Barcelona (Ciutadella)'), dia('NO2', 150, null, 'Barcelona (Navas)')]))
    expect(es.map((e) => e.estacion)).toEqual(['Navas', 'Ciutadella'])
  })
  it('sin datos, ninguna estación', () => {
    expect(estadoEstaciones([])).toEqual([])
  })
})

describe('tarea 2 · avisos', () => {
  it('NO2 por encima de 200 da aviso de valor límite horario', () => {
    const a = avisosAire(estadoEstaciones(aMedidas([fila('NO2', '2026-12-07', { 1: 210 })])))
    expect(a.some((x) => x.sev === 'crit' && /valor límite/.test(x.title))).toBe(true)
  })
  it('O3 por encima de 180 da aviso del umbral de información', () => {
    const a = avisosAire(estadoEstaciones(aMedidas([fila('O3', '2026-12-07', { 1: 190 })])))
    expect(a.some((x) => /umbral de información/.test(x.title))).toBe(true)
  })
  it('una estación en Desfavorable da aviso; en Regular, no', () => {
    expect(avisosAire(estadoEstaciones(aMedidas([fila('NO2', '2026-12-07', { 1: 150 })])))).toHaveLength(1)
    expect(avisosAire(estadoEstaciones(aMedidas([fila('NO2', '2026-12-07', { 1: 100 })])))).toHaveLength(0)
  })
})
