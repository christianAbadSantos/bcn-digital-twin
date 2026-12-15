// Carriles bici (spec: docs/specs/carril-bici.md): tipo y longitud de cada tramo, huecos de la red por distrito
// y rutas en bici que van por la red. Funciones puras: las usan el script de datos, el mapa y el planificador.

const R = 6371008.8
const K = (Math.PI / 180) * R // metros por grado de latitud
const LON0 = 2.17, LAT0 = 41.39 // centro de Barcelona: proyección plana local, error < 0,1 % en la ciudad
const CX = Math.cos((LAT0 * Math.PI) / 180)
export const aXY = ([lon, lat]) => [(lon - LON0) * K * CX, (lat - LAT0) * K]
export const aLL = ([x, y]) => [LON0 + x / (K * CX), LAT0 + y / K]
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])

// ---- tarea 1 · datos de la red

// tipo de carril a partir del texto del dataset («Carril bici unidireccional Carrer de Sants…»)
export function tipoCarril(tooltip) {
  const s = String(tooltip || '').toLowerCase()
  if (s.includes('bidireccional')) return 'bidireccional'
  if (s.includes('unidireccional')) return 'unidireccional'
  return 'otro'
}

// metros de una polilínea [[lon, lat], …]
export function longitudM(coords) {
  let m = 0
  for (let i = 1; i < (coords?.length || 0); i++) {
    const [lo1, la1] = coords[i - 1], [lo2, la2] = coords[i]
    const c = Math.cos((((la1 + la2) / 2) * Math.PI) / 180)
    m += Math.hypot((lo2 - lo1) * K * c, (la2 - la1) * K)
  }
  return m
}

// trozos de como mucho `paso` metros de una polilínea en XY
function trocear(xy, paso) {
  const out = [xy[0]]
  for (let i = 1; i < xy.length; i++) {
    const a = xy[i - 1], b = xy[i], n = Math.max(1, Math.ceil(dist(a, b) / paso))
    for (let j = 1; j <= n; j++) out.push([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n])
  }
  return out
}

// ---- tarea 3 · huecos de la red

// punto dentro de un Polygon o MultiPolygon de GeoJSON ya pasado a XY (regla par-impar, respeta los agujeros)
export function dentro(p, poligonos) {
  for (const anillos of poligonos) {
    let c = false
    for (const r of anillos) {
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [xi, yi] = r[i], [xj, yj] = r[j]
        if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c
      }
    }
    if (c) return true
  }
  return false
}
export const poligonosXY = (g) => (g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates]).map((pol) => pol.map((r) => r.map(aXY)))

function distSeg(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
}

// tramos: [{ coords }] · distritos: [{ nombre, geometry }] → km de red y % de celdas a más de `umbral` m de un carril
export function cobertura(tramos, distritos, { celda = 100, umbral = 300 } = {}) {
  // segmentos en XY, en una rejilla de cubos de `umbral` m para buscar rápido
  const segs = []
  for (const t of tramos) {
    const xy = (t.coords || []).map(aXY)
    for (let i = 1; i < xy.length; i++) segs.push([xy[i - 1], xy[i]])
  }
  const cubos = new Map()
  const clave = (i, j) => i * 100003 + j
  segs.forEach(([a, b], s) => {
    for (let i = Math.floor(Math.min(a[0], b[0]) / umbral); i <= Math.floor(Math.max(a[0], b[0]) / umbral); i++)
      for (let j = Math.floor(Math.min(a[1], b[1]) / umbral); j <= Math.floor(Math.max(a[1], b[1]) / umbral); j++) {
        const k = clave(i, j)
        if (!cubos.has(k)) cubos.set(k, [])
        cubos.get(k).push(s)
      }
  })
  const cerca = (p) => {
    const ci = Math.floor(p[0] / umbral), cj = Math.floor(p[1] / umbral)
    for (let i = ci - 1; i <= ci + 1; i++)
      for (let j = cj - 1; j <= cj + 1; j++)
        for (const s of cubos.get(clave(i, j)) || []) if (distSeg(p, segs[s][0], segs[s][1]) <= umbral) return true
    return false
  }
  // trozos cortos de red para repartir los km entre distritos por su punto medio
  const trozos = []
  for (const t of tramos) {
    const xy = trocear((t.coords || []).map(aXY), 10)
    for (let i = 1; i < xy.length; i++) trozos.push({ m: dist(xy[i - 1], xy[i]), p: [(xy[i - 1][0] + xy[i][0]) / 2, (xy[i - 1][1] + xy[i][1]) / 2] })
  }

  const celdasLejos = []
  const res = distritos.map((d) => {
    const pols = poligonosXY(d.geometry)
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (const pol of pols) for (const [x, y] of pol[0]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
    let total = 0, lejos = 0
    const nx = Math.ceil((x1 - x0) / celda - 1e-6), ny = Math.ceil((y1 - y0) / celda - 1e-6)
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++) {
        const p = [x0 + (i + 0.5) * celda, y0 + (j + 0.5) * celda]
        if (!dentro(p, pols)) continue
        total++
        if (!cerca(p)) { lejos++; celdasLejos.push(aLL(p).map((v) => Math.round(v * 1e5) / 1e5)) }
      }
    let m = 0
    for (const t of trozos) if (t.p[0] >= x0 && t.p[0] <= x1 && t.p[1] >= y0 && t.p[1] <= y1 && dentro(t.p, pols)) m += t.m
    return { nombre: d.nombre, km: Math.round(m) / 1000, pctLejos: total ? Math.round((lejos / total) * 1000) / 10 : 0, celdas: total }
  })
  return { distritos: res, celdasLejos }
}

// ---- tarea 5 · grafo y ruta

// grafo de la red: cada tramo en trozos de ≤ `paso` m (para poder entrar a mitad de un tramo) y puntos a menos de
// `unir` m fundidos en un solo nodo. Los unidireccionales se recorren en los dos sentidos (casi siempre van por pares).
export function grafoCarriles(tramos, { unir = 15, paso = 50 } = {}) {
  const pts = [], aristas = []
  for (const t of tramos) {
    const xy = trocear((t.coords || []).map(aXY), paso)
    if (xy.length < 2) continue
    const base = pts.length
    pts.push(...xy)
    for (let i = 1; i < xy.length; i++) aristas.push([base + i - 1, base + i, dist(xy[i - 1], xy[i])])
  }
  // unión de puntos cercanos con una rejilla de cubos de `unir` m
  const padre = pts.map((_, i) => i)
  const raiz = (i) => { while (padre[i] !== i) i = padre[i] = padre[padre[i]]; return i }
  const cubos = new Map()
  pts.forEach((p, i) => {
    const ci = Math.floor(p[0] / unir), cj = Math.floor(p[1] / unir)
    for (let a = ci - 1; a <= ci + 1; a++)
      for (let b = cj - 1; b <= cj + 1; b++)
        for (const j of cubos.get(`${a},${b}`) || []) if (dist(p, pts[j]) <= unir) padre[raiz(i)] = raiz(j)
    const k = `${ci},${cj}`
    if (!cubos.has(k)) cubos.set(k, [])
    cubos.get(k).push(i)
  })
  const idx = new Map(), nodos = []
  pts.forEach((p, i) => { const r = raiz(i); if (!idx.has(r)) { idx.set(r, nodos.length); nodos.push(pts[r]) } })
  const adj = nodos.map(() => [])
  for (const [a, b, m] of aristas) {
    const u = idx.get(raiz(a)), v = idx.get(raiz(b))
    if (u !== v) { adj[u].push([v, m]); adj[v].push([u, m]) }
  }
  // índice de nodos en cubos de 250 m para buscar las entradas a la red
  const indice = new Map()
  nodos.forEach((p, i) => { const k = `${Math.floor(p[0] / 250)},${Math.floor(p[1] / 250)}`; if (!indice.has(k)) indice.set(k, []); indice.get(k).push(i) })
  return { nodos, adj, indice }
}

// nº de trozos de red sin conexión entre sí
export function componentes(g) {
  const visto = new Uint8Array(g.nodos.length)
  let n = 0
  for (let s = 0; s < g.nodos.length; s++) {
    if (visto[s]) continue
    n++
    const pila = [s]
    visto[s] = 1
    while (pila.length) for (const [v] of g.adj[pila.pop()]) if (!visto[v]) { visto[v] = 1; pila.push(v) }
  }
  return n
}

function cercanos(g, p, radio, max) {
  const out = [], r = Math.ceil(radio / 250), ci = Math.floor(p[0] / 250), cj = Math.floor(p[1] / 250)
  for (let a = ci - r; a <= ci + r; a++)
    for (let b = cj - r; b <= cj + r; b++)
      for (const i of g.indice.get(`${a},${b}`) || []) { const d = dist(p, g.nodos[i]); if (d <= radio) out.push([i, d]) }
  return out.sort((x, y) => x[1] - y[1]).slice(0, max)
}

// cola de prioridad mínima (montículo binario)
function monticulo() {
  const h = []
  return {
    get size() { return h.length },
    push(k, v) {
      h.push([k, v])
      let i = h.length - 1
      while (i) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p }
    },
    pop() {
      const top = h[0], last = h.pop()
      if (h.length) {
        h[0] = last
        let i = 0
        for (;;) {
          const l = 2 * i + 1, r = l + 1
          let m = i
          if (l < h.length && h[l][0] < h[m][0]) m = l
          if (r < h.length && h[r][0] < h[m][0]) m = r
          if (m === i) break
          ;[h[m], h[i]] = [h[i], h[m]]
          i = m
        }
      }
      return top
    },
  }
}

// ruta en bici de origen a destino ([lon, lat]): entra y sale de la red en línea recta (× rodeo, a vFuera) y va por
// la red a vCarril. Si ir directo es más rápido, va directo. → { coords, mCarril, mFuera, minutos } o null sin red.
export function rutaBici(g, origen, destino, { vCarril = 16, vFuera = 12, rodeo = 1.3, radio = 1000, max = 80 } = {}) {
  if (!g?.nodos?.length) return null
  const o = aXY(origen), d = aXY(destino)
  const mpmC = (vCarril * 1000) / 60, mpmF = (vFuera * 1000) / 60
  const directo = { coords: [origen, destino], mCarril: 0, mFuera: rodeo * dist(o, d), minutos: (rodeo * dist(o, d)) / mpmF }

  const entradas = cercanos(g, o, radio, max), salidas = cercanos(g, d, radio, max)
  if (!entradas.length || !salidas.length) return directo
  const n = g.nodos.length
  const t = new Float64Array(n).fill(Infinity), mRed = new Float64Array(n), mIn = new Float64Array(n), prev = new Int32Array(n).fill(-1)
  const q = monticulo()
  for (const [i, dd] of entradas) { const c = (rodeo * dd) / mpmF; if (c < t[i]) { t[i] = c; mIn[i] = rodeo * dd; q.push(c, i) } }
  while (q.size) {
    const [c, u] = q.pop()
    if (c > t[u]) continue
    for (const [v, m] of g.adj[u]) {
      const cv = c + m / mpmC
      if (cv < t[v]) { t[v] = cv; mRed[v] = mRed[u] + m; mIn[v] = mIn[u]; prev[v] = u; q.push(cv, v) }
    }
  }
  let mejor = null
  for (const [i, dd] of salidas) {
    if (t[i] === Infinity) continue
    const total = t[i] + (rodeo * dd) / mpmF
    if (!mejor || total < mejor.total) mejor = { total, i, out: rodeo * dd }
  }
  if (!mejor || mejor.total >= directo.minutos) return directo
  const camino = []
  for (let i = mejor.i; i !== -1; i = prev[i]) camino.push(aLL(g.nodos[i]))
  camino.reverse()
  return { coords: [origen, ...camino, destino], mCarril: mRed[mejor.i], mFuera: mIn[mejor.i] + mejor.out, minutos: mejor.total }
}
