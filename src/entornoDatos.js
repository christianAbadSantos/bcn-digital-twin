// Datos del entorno de una zona cuadrada para exportarla en 3D (spec: docs/specs/exportar-entorno.md):
// edificios y calles de OSM (teselas z14), relieve del ICGC y árboles del inventario municipal (trees.bin).
// Todo se proyecta a UTM 31N ETRS89; en «local» se resta la esquina suroeste.
import { BASE_Z, lon2x, lat2y, x2lon, y2lat } from './tileMath.js'
import { EXT, fetchDem, fetchVector, polygons } from './teselas.js'
import { extruir, mallaArboles, mallaTerreno, recortarLinea, recortarPoligono, utm31 } from '../shared/entorno.js'

export const ATRIBUCION = 'Edificios y calles: © colaboradores de OpenStreetMap (ODbL) vía OpenFreeMap · Relieve: ICGC 5 m (CC BY 4.0) · Árboles: arbolado de Barcelona, Open Data BCN (CC BY 4.0); altura ilustrativa'
export const LADO_MAX = 2000

// relación lineal UTM ↔ lon/lat en torno al centro (con la convergencia de meridianos): error de centímetros en 2 km
function afin(lon, lat) {
  const d = 0.01, c = utm31(lon, lat), ex = utm31(lon + d, lat), ny = utm31(lon, lat + d)
  const a = (ex[0] - c[0]) / d, b = (ny[0] - c[0]) / d, cc = (ex[1] - c[1]) / d, dd = (ny[1] - c[1]) / d
  const det = a * dd - b * cc
  return { c, aLonLat: (x, y) => [lon + (dd * (x - c[0]) - b * (y - c[1])) / det, lat + (-cc * (x - c[0]) + a * (y - c[1])) / det] }
}

let arbolesCache = null
async function arboles() {
  if (arbolesCache) return arbolesCache
  const meta = await (await fetch('/data/trees.json')).json()
  const buf = await (await fetch('/data/trees.bin')).arrayBuffer()
  const dv = new DataView(buf), n = meta.n
  const lon = new Float64Array(n), lat = new Float64Array(n), grupo = new Uint8Array(buf, n * 8, n)
  for (let i = 0; i < n; i++) { lon[i] = dv.getInt32(i * 8, true) / 1e6; lat[i] = dv.getInt32(i * 8 + 4, true) / 1e6 }
  arbolesCache = { n, lon, lat, grupo }
  return arbolesCache
}

// zona: { lon, lat, lado (m) } · capas: { edificios, terreno, calles, arboles } · origen: 'local' | 'utm'
export async function datosEntorno({ lon, lat, lado }, capas, origen = 'local', progreso = () => {}) {
  lado = Math.min(LADO_MAX, Math.max(100, lado))
  const T = afin(lon, lat), h = lado / 2
  const R = { x0: T.c[0] - h, y0: T.c[1] - h, x1: T.c[0] + h, y1: T.c[1] + h }
  const sw = T.aLonLat(R.x0, R.y0), ne = T.aLonLat(R.x1, R.y1), nw = T.aLonLat(R.x0, R.y1), se = T.aLonLat(R.x1, R.y0)
  const w = Math.min(sw[0], nw[0]), e = Math.max(ne[0], se[0]), s = Math.min(sw[1], se[1]), n = Math.max(ne[1], nw[1])
  const tx0 = Math.floor(lon2x(w, BASE_Z)), tx1 = Math.floor(lon2x(e, BASE_Z)), ty0 = Math.floor(lat2y(n, BASE_Z)), ty1 = Math.floor(lat2y(s, BASE_Z))
  const teselas = []
  for (let x = tx0; x <= tx1; x++) for (let y = ty0; y <= ty1; y++) teselas.push([x, y])

  // descarga de teselas (OSM y relieve) de cuatro en cuatro
  const datos = new Map()
  let hechas = 0
  for (let i = 0; i < teselas.length; i += 4) {
    await Promise.all(teselas.slice(i, i + 4).map(async ([x, y]) => {
      const [vec, dem] = await Promise.all([capas.edificios || capas.calles ? fetchVector(BASE_Z, x, y).catch(() => null) : null, fetchDem(BASE_Z, x, y)])
      datos.set(`${x}/${y}`, { vec, dem })
      progreso(`Descargando teselas ${++hechas}/${teselas.length}`)
    }))
  }
  // cota del terreno (m) en un lon/lat
  const cota = (lo, la) => {
    const fx = lon2x(lo, BASE_Z), fy = lat2y(la, BASE_Z), d = datos.get(`${Math.floor(fx)}/${Math.floor(fy)}`)?.dem
    if (!d) return 0
    const u = (fx - Math.floor(fx)) * (d.W - 1), v = (fy - Math.floor(fy)) * (d.H - 1)
    const i = Math.min(d.W - 2, Math.floor(u)), j = Math.min(d.H - 2, Math.floor(v)), a = u - i, b = v - j, H = d.h
    return (H[j * d.W + i] * (1 - a) + H[j * d.W + i + 1] * a) * (1 - b) + (H[(j + 1) * d.W + i] * (1 - a) + H[(j + 1) * d.W + i + 1] * a) * b
  }
  const aUTM = (x, y, p) => { const lo = x2lon(x + p.x / EXT, BASE_Z), la = y2lat(y + p.y / EXT, BASE_Z); return [...utm31(lo, la), lo, la] }
  const TESELA = { x0: 0, y0: 0, x1: EXT, y1: EXT }
  const mallas = [], lineas = []
  const stats = { edificios: 0, calles: 0, arboles: 0, triangulos: 0 }

  if (capas.edificios) {
    progreso('Extruyendo edificios')
    const lista = []
    for (const [k, { vec }] of datos) {
      const [x, y] = k.split('/').map(Number)
      for (const f of vec?.building || []) {
        if (f.type !== 3 || f.props.hide_3d) continue
        const alto = Number(f.props.render_height) || 8, minH = Number(f.props.render_min_height) || 0
        if (alto <= minH) continue
        for (const poly of polygons(f.geom)) {
          const anillos = []
          let suelo = Infinity
          for (const ring of poly) {
            const r = recortarPoligono(ring.map((p) => [p.x, p.y]), TESELA) // sin duplicar lo que comparten teselas vecinas
            if (!r.length) continue
            const u = r.map(([px, py]) => aUTM(x, y, { x: px, y: py }))
            const dentro = recortarPoligono(u.map((p) => [p[0], p[1]]), R)
            if (!dentro.length) continue
            if (!anillos.length) for (const p of u) suelo = Math.min(suelo, cota(p[2], p[3]))
            anillos.push(dentro)
          }
          if (anillos.length) { lista.push({ anillos, base: (Number.isFinite(suelo) ? suelo : 0) + minH, alto: alto - minH }); stats.edificios++ }
        }
      }
    }
    mallas.push({ nombre: 'EDIFICIOS', ...extruir(lista) })
  }
  if (capas.calles) {
    progreso('Recortando calles')
    const ls = []
    for (const [k, { vec }] of datos) {
      const [x, y] = k.split('/').map(Number)
      for (const f of vec?.transportation || []) {
        if (f.type !== 2 || f.props.brunnel === 'tunnel') continue
        for (const line of f.geom) for (const tramo of recortarLinea(line.map((p) => [p.x, p.y]), TESELA)) {
          const u = tramo.map(([px, py]) => aUTM(x, y, { x: px, y: py }))
          for (const t of recortarLinea(u.map((p) => [p[0], p[1]]), R)) {
            ls.push(t.map(([ux, uy]) => { const [lo, la] = T.aLonLat(ux, uy); return [ux, uy, cota(lo, la)] }))
            stats.calles++
          }
        }
      }
    }
    lineas.push({ nombre: 'CALLES', lineas: ls })
  }
  if (capas.terreno) {
    progreso('Malla del relieve')
    const paso = Math.max(5, Math.ceil(lado / 200))
    const nx = Math.floor(lado / paso) + 1
    mallas.push({ nombre: 'TERRENO', ...mallaTerreno({ x0: R.x0, y0: R.y0, paso, nx, ny: nx, z: (ux, uy) => { const [lo, la] = T.aLonLat(ux, uy); return cota(lo, la) } }) })
  }
  if (capas.arboles) {
    progreso('Colocando árboles')
    const A = await arboles().catch(() => null)
    const lista = []
    if (A) for (let i = 0; i < A.n; i++) {
      if (A.lon[i] < w || A.lon[i] > e || A.lat[i] < s || A.lat[i] > n) continue
      const [ux, uy] = utm31(A.lon[i], A.lat[i])
      if (ux < R.x0 || ux > R.x1 || uy < R.y0 || uy > R.y1) continue
      lista.push({ x: ux, y: uy, z: cota(A.lon[i], A.lat[i]), grupo: A.grupo[i], i })
    }
    stats.arboles = lista.length
    mallas.push({ nombre: 'ARBOLES', ...mallaArboles(lista) })
  }

  // origen de coordenadas: UTM tal cual o local (esquina suroeste a 0,0 y cota 0 = nivel del mar)
  if (origen === 'local') {
    for (const m of mallas) for (const p of m.pos) { p[0] -= R.x0; p[1] -= R.y0 }
    for (const l of lineas) for (const pl of l.lineas) for (const p of pl) { p[0] -= R.x0; p[1] -= R.y0 }
  }
  stats.triangulos = mallas.reduce((t, m) => t + m.tris.length, 0)
  return { mallas, lineas, stats, esquina: [R.x0, R.y0], lado, teselas: teselas.length }
}
