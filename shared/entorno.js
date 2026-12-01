// Exportar el entorno en 3D (spec: docs/specs/exportar-entorno.md): geometría pura y exportadores a OBJ, STL y DXF.
// Coordenadas en metros, x = este, y = norte, z = cota. Sin DOM ni three: se prueba con Vitest.
import earcut from 'earcut'

const area2 = (r) => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] - r[i][0]) * (r[i][1] + r[j][1]); return -s / 2 }
const limpio = (r) => (r.length > 1 && r[0][0] === r.at(-1)[0] && r[0][1] === r.at(-1)[1] ? r.slice(0, -1) : r)

// edificios: [{ anillos: [exterior, ...patios] en [x, y], base: cota del suelo, alto }] → malla cerrada
export function extruir(edificios) {
  const pos = [], tris = []
  for (const b of edificios) {
    const anillos = b.anillos.map(limpio).filter((r) => r.length >= 3 && area2(r) !== 0)
      .map((r, i) => ((i === 0) === area2(r) > 0 ? r : [...r].reverse())) // exterior antihorario, patios horarios
    if (!anillos.length) continue
    const z0 = b.base, z1 = b.base + b.alto
    const bajo = [], alto = []
    const plano = [], huecos = []
    for (const r of anillos) {
      if (plano.length) huecos.push(plano.length / 2)
      for (const [x, y] of r) {
        plano.push(x, y)
        bajo.push(pos.push([x, y, z0]) - 1)
        alto.push(pos.push([x, y, z1]) - 1)
      }
    }
    const t = earcut(plano, huecos, 2)
    for (let i = 0; i < t.length; i += 3) {
      let [a, b2, c] = [t[i], t[i + 1], t[i + 2]]
      const ccw = (plano[b2 * 2] - plano[a * 2]) * (plano[c * 2 + 1] - plano[a * 2 + 1]) - (plano[c * 2] - plano[a * 2]) * (plano[b2 * 2 + 1] - plano[a * 2 + 1]) > 0
      if (!ccw) [b2, c] = [c, b2]
      tris.push([alto[a], alto[b2], alto[c]]) // tapa, normal hacia arriba
      tris.push([bajo[a], bajo[c], bajo[b2]]) // suelo, normal hacia abajo
    }
    // paredes: normal hacia fuera (a la derecha del sentido de recorrido)
    let k = 0
    for (const r of anillos) {
      for (let i = 0; i < r.length; i++) {
        const a = k + i, c = k + ((i + 1) % r.length)
        tris.push([bajo[a], bajo[c], alto[c]], [bajo[a], alto[c], alto[a]])
      }
      k += r.length
    }
  }
  return { pos, tris }
}

// relieve: rejilla regular nx × ny desde (x0, y0) con paso en metros y z(x, y)
export function mallaTerreno({ x0, y0, paso, nx, ny, z }) {
  const pos = [], tris = []
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = x0 + i * paso, y = y0 + j * paso; pos.push([x, y, z(x, y)]) }
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1
    tris.push([a, b, d], [a, d, c])
  }
  return { pos, tris }
}

const hash = (n) => { let x = (n + 1) * 2654435761; x ^= x >>> 15; x = Math.imul(x, 2246822519); x ^= x >>> 13; return ((x >>> 0) % 1000) / 1000 }
// árboles de baja resolución (tronco de 3 caras y copa): grupo 0 frondosa, 1 palmera, 2 conífera.
// La posición es real (inventario municipal); la altura no viene en los datos y es ilustrativa.
export function mallaArboles(arboles) {
  const pos = [], tris = []
  const add = (x, y, z) => pos.push([x, y, z]) - 1
  for (const t of arboles) {
    const h = t.grupo === 1 ? 12 + 5 * hash(t.i) : t.grupo === 2 ? 8 + 6 * hash(t.i) : 5 + 5 * hash(t.i)
    const rc = t.grupo === 1 ? 1.6 : t.grupo === 2 ? 1.8 : 2 + 1.5 * hash(t.i * 3)
    const tronco = t.grupo === 1 ? h * 0.85 : h * 0.35, rt = 0.18
    // tronco: prisma triangular
    const b = [0, 1, 2].map((k) => add(t.x + rt * Math.cos((k * 2 * Math.PI) / 3), t.y + rt * Math.sin((k * 2 * Math.PI) / 3), t.z))
    const s = [0, 1, 2].map((k) => add(t.x + rt * Math.cos((k * 2 * Math.PI) / 3), t.y + rt * Math.sin((k * 2 * Math.PI) / 3), t.z + tronco))
    for (let k = 0; k < 3; k++) { const n = (k + 1) % 3; tris.push([b[k], b[n], s[n]], [b[k], s[n], s[k]]) }
    // copa: octaedro (frondosa y palmera) o pirámide (conífera)
    const zc = t.grupo === 2 ? t.z + tronco : t.z + tronco + (h - tronco) / 2
    const anillo = [0, 1, 2, 3].map((k) => add(t.x + rc * Math.cos((k * Math.PI) / 2), t.y + rc * Math.sin((k * Math.PI) / 2), zc))
    const cima = add(t.x, t.y, t.z + h)
    for (let k = 0; k < 4; k++) tris.push([anillo[k], anillo[(k + 1) % 4], cima])
    if (t.grupo === 2) tris.push([anillo[0], anillo[2], anillo[1]], [anillo[0], anillo[3], anillo[2]])
    else { const fondo = add(t.x, t.y, t.z + tronco); for (let k = 0; k < 4; k++) tris.push([anillo[(k + 1) % 4], anillo[k], fondo]) }
  }
  return { pos, tris }
}

// recorte de un anillo [x, y] al rectángulo { x0, y0, x1, y1 } (Sutherland–Hodgman)
export function recortarPoligono(ring, R) {
  const lados = [
    [(p) => p[0] >= R.x0, (a, b) => [R.x0, a[1] + ((b[1] - a[1]) * (R.x0 - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= R.x1, (a, b) => [R.x1, a[1] + ((b[1] - a[1]) * (R.x1 - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= R.y0, (a, b) => [a[0] + ((b[0] - a[0]) * (R.y0 - a[1])) / (b[1] - a[1]), R.y0]],
    [(p) => p[1] <= R.y1, (a, b) => [a[0] + ((b[0] - a[0]) * (R.y1 - a[1])) / (b[1] - a[1]), R.y1]],
  ]
  let pts = limpio(ring)
  for (const [dentro, corte] of lados) {
    if (!pts.length) break
    const out = []
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], ia = dentro(a), ib = dentro(b)
      if (ia) out.push(a)
      if (ia !== ib) out.push(corte(a, b))
    }
    pts = out
  }
  return pts.length >= 3 ? pts : []
}

// recorte de una polilínea al rectángulo (Liang–Barsky por tramo); devuelve los trozos que quedan dentro
export function recortarLinea(linea, R) {
  const trozos = []
  let cur = null
  for (let i = 0; i < linea.length - 1; i++) {
    const [ax, ay] = linea[i], [bx, by] = linea[i + 1], dx = bx - ax, dy = by - ay
    let t0 = 0, t1 = 1, fuera = false
    for (const [p, q] of [[-dx, ax - R.x0], [dx, R.x1 - ax], [-dy, ay - R.y0], [dy, R.y1 - ay]]) {
      if (p === 0) { if (q < 0) { fuera = true; break } continue }
      const r = q / p
      if (p < 0) { if (r > t1) { fuera = true; break } if (r > t0) t0 = r } else { if (r < t0) { fuera = true; break } if (r < t1) t1 = r }
    }
    if (fuera) { cur = null; continue }
    const A = [ax + t0 * dx, ay + t0 * dy], B = [ax + t1 * dx, ay + t1 * dy]
    if (cur && cur.at(-1)[0] === A[0] && cur.at(-1)[1] === A[1]) cur.push(B)
    else { cur = [A, B]; trozos.push(cur) }
    if (t1 < 1) cur = null
  }
  return trozos
}

// UTM huso 31 norte sobre GRS80 (ETRS89, EPSG:25831)
export function utm31(lon, lat) {
  const a = 6378137, f = 1 / 298.257222101, k0 = 0.9996, e2 = f * (2 - f), ep2 = e2 / (1 - e2)
  const φ = (lat * Math.PI) / 180, λ = ((lon - 3) * Math.PI) / 180
  const N = a / Math.sqrt(1 - e2 * Math.sin(φ) ** 2), T = Math.tan(φ) ** 2, C = ep2 * Math.cos(φ) ** 2, A = Math.cos(φ) * λ
  const M = a * ((1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256) * φ - ((3 * e2) / 8 + (3 * e2 ** 2) / 32 + (45 * e2 ** 3) / 1024) * Math.sin(2 * φ) + ((15 * e2 ** 2) / 256 + (45 * e2 ** 3) / 1024) * Math.sin(4 * φ) - ((35 * e2 ** 3) / 3072) * Math.sin(6 * φ))
  const E = 500000 + k0 * N * (A + ((1 - T + C) * A ** 3) / 6 + ((5 - 18 * T + T ** 2 + 72 * C - 58 * ep2) * A ** 5) / 120)
  const Nn = k0 * (M + N * Math.tan(φ) * (A ** 2 / 2 + ((5 - T + 9 * C + 4 * C ** 2) * A ** 4) / 24 + ((61 - 58 * T + T ** 2 + 600 * C - 330 * ep2) * A ** 6) / 720))
  return [E, Nn]
}

const n3 = (v) => (Math.round(v * 1000) / 1000).toString()

// ---- OBJ (texto): un objeto por capa; las calles como líneas (l). Z arriba, metros.
export function aOBJ(capas, lineas = [], { atribucion = '' } = {}) {
  const out = ['# Entorno 3D exportado desde el gemelo digital de Barcelona', `# ${atribucion}`, '# Unidades: metros · Z arriba']
  let base = 1
  for (const c of capas) {
    if (!c.tris.length) continue
    out.push(`o ${c.nombre}`)
    for (const p of c.pos) out.push(`v ${n3(p[0])} ${n3(p[1])} ${n3(p[2])}`)
    for (const t of c.tris) out.push(`f ${t[0] + base} ${t[1] + base} ${t[2] + base}`)
    base += c.pos.length
  }
  for (const l of lineas) {
    if (!l.lineas.length) continue
    out.push(`o ${l.nombre}`)
    for (const pl of l.lineas) {
      for (const p of pl) out.push(`v ${n3(p[0])} ${n3(p[1])} ${n3(p[2] ?? 0)}`)
      out.push(`l ${pl.map((_, i) => base + i).join(' ')}`)
      base += pl.length
    }
  }
  return out.join('\n') + '\n'
}

// ---- STL binario (solo mallas)
export function aSTL(capas, { cabecera = 'Entorno 3D · gemelo digital de Barcelona' } = {}) {
  const n = capas.reduce((s, c) => s + c.tris.length, 0)
  const buf = new ArrayBuffer(84 + 50 * n), dv = new DataView(buf)
  const h = new TextEncoder().encode(cabecera.slice(0, 80))
  new Uint8Array(buf, 0, 80).set(h.slice(0, 80))
  dv.setUint32(80, n, true)
  let o = 84
  for (const c of capas) for (const [i, j, k] of c.tris) {
    const a = c.pos[i], b = c.pos[j], d = c.pos[k]
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const L = Math.hypot(nx, ny, nz) || 1
    nx /= L; ny /= L; nz /= L
    for (const v of [nx, ny, nz, ...a, ...b, ...d]) { dv.setFloat32(o, v, true); o += 4 }
    dv.setUint16(o, 0, true); o += 2
  }
  return buf
}

// ---- DXF R12 (AC1009): capas, 3DFACE para las mallas y POLYLINE para las calles. Lo abre cualquier CAD.
const COLOR = { EDIFICIOS: 8, TERRENO: 3, ARBOLES: 94, CALLES: 1 }
export function aDXF(capas, lineas = [], { atribucion = '' } = {}) {
  const o = []
  const g = (c, v) => o.push(String(c), String(v))
  g(999, 'Entorno 3D exportado desde el gemelo digital de Barcelona · metros')
  if (atribucion) g(999, atribucion)
  g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, 'AC1009'); g(9, '$INSBASE'); g(10, 0); g(20, 0); g(30, 0); g(0, 'ENDSEC')
  const nombres = [...capas.map((c) => c.nombre), ...lineas.map((l) => l.nombre)]
  g(0, 'SECTION'); g(2, 'TABLES'); g(0, 'TABLE'); g(2, 'LAYER'); g(70, nombres.length)
  for (const n of nombres) { g(0, 'LAYER'); g(2, n); g(70, 0); g(62, COLOR[n] || 7); g(6, 'CONTINUOUS') }
  g(0, 'ENDTAB'); g(0, 'ENDSEC')
  g(0, 'SECTION'); g(2, 'ENTITIES')
  for (const c of capas) for (const [i, j, k] of c.tris) {
    const a = c.pos[i], b = c.pos[j], d = c.pos[k]
    g(0, '3DFACE'); g(8, c.nombre)
    g(10, n3(a[0])); g(20, n3(a[1])); g(30, n3(a[2]))
    g(11, n3(b[0])); g(21, n3(b[1])); g(31, n3(b[2]))
    g(12, n3(d[0])); g(22, n3(d[1])); g(32, n3(d[2]))
    g(13, n3(d[0])); g(23, n3(d[1])); g(33, n3(d[2]))
  }
  for (const l of lineas) for (const pl of l.lineas) {
    g(0, 'POLYLINE'); g(8, l.nombre); g(66, 1); g(10, 0); g(20, 0); g(30, 0); g(70, 8)
    for (const p of pl) { g(0, 'VERTEX'); g(8, l.nombre); g(10, n3(p[0])); g(20, n3(p[1])); g(30, n3(p[2] ?? 0)); g(70, 32) }
    g(0, 'SEQEND'); g(8, l.nombre)
  }
  g(0, 'ENDSEC'); g(0, 'EOF')
  return o.join('\n') + '\n'
}
