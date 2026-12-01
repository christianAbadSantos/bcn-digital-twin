import { describe, expect, it } from 'vitest'
import { aDXF, aOBJ, aSTL, extruir, mallaArboles, mallaTerreno, recortarLinea, recortarPoligono, utm31 } from '../shared/entorno.js'

const cuadrado = [[0, 0], [10, 0], [10, 10], [0, 10]]

describe('geometría del entorno', () => {
  it('extruye un edificio cerrado: tapa, suelo y cuatro paredes', () => {
    const m = extruir([{ anillos: [cuadrado], base: 5, alto: 20 }])
    expect(m.tris.length).toBe(12)
    const zs = m.pos.map((p) => p[2])
    expect(Math.min(...zs)).toBe(5)
    expect(Math.max(...zs)).toBe(25)
    // malla cerrada: cada arista la comparten exactamente dos triángulos
    const aristas = new Map()
    for (const [a, b, c] of m.tris) for (const [u, v] of [[a, b], [b, c], [c, a]]) { const k = u < v ? `${u}-${v}` : `${v}-${u}`; aristas.set(k, (aristas.get(k) || 0) + 1) }
    expect([...aristas.values()].every((n) => n === 2)).toBe(true)
  })
  it('respeta los patios (huecos) del edificio', () => {
    const patio = [[3, 3], [3, 7], [7, 7], [7, 3]]
    const m = extruir([{ anillos: [cuadrado, patio], base: 0, alto: 10 }])
    expect(m.tris.length).toBe(8 * 2 + 8 * 2) // tapa y suelo con hueco (8+8) y 8 paredes
  })
  it('malla de terreno de nx × ny puntos', () => {
    const m = mallaTerreno({ x0: 0, y0: 0, paso: 5, nx: 3, ny: 4, z: (x, y) => x + y })
    expect(m.pos.length).toBe(12)
    expect(m.tris.length).toBe(2 * 2 * 3)
    expect(m.pos[11]).toEqual([10, 15, 25])
  })
  it('árboles de baja resolución, más altos las palmeras', () => {
    const m = mallaArboles([{ x: 0, y: 0, z: 10, grupo: 0, i: 1 }, { x: 20, y: 0, z: 10, grupo: 1, i: 2 }])
    expect(m.tris.length).toBeGreaterThan(10)
    expect(Math.max(...m.pos.filter((p) => p[0] > 10).map((p) => p[2]))).toBeGreaterThan(Math.max(...m.pos.filter((p) => p[0] < 10).map((p) => p[2])))
  })
  it('recorta polígonos y líneas al rectángulo', () => {
    const r = recortarPoligono([[-5, -5], [5, -5], [5, 5], [-5, 5]], { x0: 0, y0: 0, x1: 100, y1: 100 })
    expect(r.map((p) => p.map((v) => Math.round(v)))).toEqual(expect.arrayContaining([[0, 0], [5, 0], [5, 5], [0, 5]]))
    expect(recortarPoligono([[200, 200], [210, 200], [210, 210]], { x0: 0, y0: 0, x1: 100, y1: 100 })).toEqual([])
    const l = recortarLinea([[-10, 50], [50, 50], [150, 50]], { x0: 0, y0: 0, x1: 100, y1: 100 })
    expect(l).toEqual([[[0, 50], [50, 50], [100, 50]]])
  })
  it('UTM 31N (ETRS89)', () => {
    const [e, n] = utm31(3, 0)
    expect(e).toBeCloseTo(500000, 3)
    expect(n).toBeCloseTo(0, 3)
    const [eb, nb] = utm31(2.1734, 41.3851) // plaça de Catalunya
    expect(eb).toBeGreaterThan(430000); expect(eb).toBeLessThan(432500)
    expect(nb).toBeGreaterThan(4580500); expect(nb).toBeLessThan(4583000)
  })
})

describe('exportadores', () => {
  const capas = [{ nombre: 'EDIFICIOS', ...extruir([{ anillos: [cuadrado], base: 0, alto: 3 }]) }, { nombre: 'TERRENO', ...mallaTerreno({ x0: 0, y0: 0, paso: 10, nx: 2, ny: 2, z: () => 0 }) }]
  const lineas = [{ nombre: 'CALLES', lineas: [[[0, 0], [10, 0], [10, 10]]] }]
  it('OBJ: un objeto por capa e índices desde 1', () => {
    const t = aOBJ(capas, lineas, { atribucion: 'OSM' })
    expect(t).toMatch(/^# .*OSM/m)
    expect(t.match(/^o /gm).length).toBe(3)
    expect(t).toMatch(/^f 1 /m)
    expect(t).toMatch(/^l \d+ \d+ \d+$/m)
    const v = t.match(/^v /gm).length
    const maxIdx = Math.max(...t.match(/^f .*$/gm).flatMap((f) => f.slice(2).split(' ').map(Number)))
    expect(maxIdx).toBeLessThanOrEqual(v)
  })
  it('STL binario: 84 + 50 bytes por triángulo', () => {
    const b = aSTL(capas)
    const n = capas.reduce((s, c) => s + c.tris.length, 0)
    expect(b.byteLength).toBe(84 + 50 * n)
    expect(new DataView(b).getUint32(80, true)).toBe(n)
  })
  it('DXF con capas, 3DFACE y polilíneas', () => {
    const t = aDXF(capas, lineas, { atribucion: 'OSM' })
    for (const s of ['HEADER', 'TABLES', 'ENTITIES', 'EOF', '3DFACE', 'POLYLINE', 'VERTEX', 'SEQEND', 'AC1009', 'EDIFICIOS', 'TERRENO', 'CALLES']) expect(t).toContain(s)
    expect(t.trim().endsWith('EOF')).toBe(true)
  })
})
