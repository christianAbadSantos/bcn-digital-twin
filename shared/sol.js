// Sol, sombra y calor (spec: docs/specs/sol-sombra.md): posición del sol (fórmulas astronómicas de baja precisión,
// error < 0,5°), sombras de los edificios por extrusión y % de calle a la sombra.

const RAD = Math.PI / 180
const DIA = 86400000, J1970 = 2440588, J2000 = 2451545
const OBL = RAD * 23.4397 // oblicuidad de la eclíptica

const aDias = (fecha) => fecha.valueOf() / DIA - 0.5 + J1970 - J2000
const anomalia = (d) => RAD * (357.5291 + 0.98560028 * d)
function longEcliptica(M) {
  const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M))
  return M + C + RAD * 102.9372 + Math.PI
}
const declinacion = (L) => Math.asin(Math.sin(OBL) * Math.sin(L))
const ascRecta = (L) => Math.atan2(Math.sin(L) * Math.cos(OBL), Math.cos(L))

// ---- tarea 1
export function posicionSol(fecha, lat, lon) {
  const d = aDias(fecha)
  const L = longEcliptica(anomalia(d))
  const dec = declinacion(L), ra = ascRecta(L)
  const H = RAD * (280.16 + 360.9856235 * d) + lon * RAD - ra // ángulo horario
  const phi = lat * RAD
  const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H))
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) // desde el sur, hacia el oeste
  return { altura: alt / RAD, acimut: ((az / RAD + 180) % 360 + 360) % 360 }
}

// salida y puesta (borde superior del disco con refracción: -0,833°) del día civil UTC de la fecha
export function salidaPuesta(fecha, lat, lon) {
  const lw = -lon * RAD, phi = lat * RAD
  const d = aDias(fecha)
  const n = Math.round(d - 0.0009 - lw / (2 * Math.PI))
  const ds = 0.0009 + lw / (2 * Math.PI) + n
  const M = anomalia(ds), L = longEcliptica(M), dec = declinacion(L)
  const Jnoon = J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L)
  const cosw = (Math.sin(-0.833 * RAD) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec))
  const aFecha = (j) => new Date((j + 0.5 - J1970) * DIA)
  if (cosw < -1 || cosw > 1) return { salida: null, puesta: null, mediodia: aFecha(Jnoon) }
  const w = Math.acos(cosw)
  const Jset = J2000 + 0.0009 + (w + lw) / (2 * Math.PI) + n + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L)
  return { salida: aFecha(Jnoon - (Jset - Jnoon)), puesta: aFecha(Jset), mediodia: aFecha(Jnoon) }
}

// ---- tarea 2 · sombra de un edificio: el anillo, el anillo desplazado y un cuadrilátero por arista
const MLAT = 111320 // metros por grado de latitud
export function sombraEdificio(anillo, altura, sol) {
  if (!sol || sol.altura <= 0.5 || !(altura > 0) || !anillo?.length) return []
  const L = Math.min(altura / Math.tan(sol.altura * RAD), 600) // tope para el sol rasante
  const lat0 = anillo[0][1]
  const dx = (-L * Math.sin(sol.acimut * RAD)) / (MLAT * Math.cos(lat0 * RAD))
  const dy = (-L * Math.cos(sol.acimut * RAD)) / MLAT
  const mov = anillo.map(([x, y]) => [x + dx, y + dy])
  const out = [anillo, mov]
  for (let i = 0; i < anillo.length - 1; i++) out.push([anillo[i], anillo[i + 1], mov[i + 1], mov[i], anillo[i]])
  return out
}

function dentro([x, y], anillo) {
  let c = false
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i], [xj, yj] = anillo[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}
const caja = (a) => a.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity])
const enCaja = ([x, y], b) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]

export function enSombra(punto, sombras) {
  return sombras.some((p) => dentro(punto, p))
}

// ---- tarea 3 · % de calle a la sombra en una caja [lon0, lat0, lon1, lat1], con una rejilla de `paso` metros.
// Los edificios y sus sombras se reparten en celdas para no comparar cada punto con todos.
export function pctSombra(edificios, bbox, sol, paso = 8) {
  if (!sol || sol.altura <= 0.5) return null
  const [x0, y0, x1, y1] = bbox
  const lat0 = (y0 + y1) / 2
  const sx = paso / (MLAT * Math.cos(lat0 * RAD)), sy = paso / MLAT
  const cx = sx * 6, cy = sy * 6
  const celdas = new Map()
  const meter = (pol, tipo) => {
    const b = caja(pol)
    if (b[2] < x0 || b[0] > x1 || b[3] < y0 || b[1] > y1) return
    const o = { pol, b, tipo }
    for (let i = Math.floor((Math.max(b[0], x0) - x0) / cx); i <= Math.floor((Math.min(b[2], x1) - x0) / cx); i++)
      for (let j = Math.floor((Math.max(b[1], y0) - y0) / cy); j <= Math.floor((Math.min(b[3], y1) - y0) / cy); j++) {
        const k = i * 100003 + j
        if (!celdas.has(k)) celdas.set(k, [])
        celdas.get(k).push(o)
      }
  }
  for (const e of edificios) {
    meter(e.anillo, 'e')
    for (const p of sombraEdificio(e.anillo, e.h, sol)) meter(p, 's')
  }
  let calle = 0, sombra = 0
  for (let y = y0 + sy / 2; y < y1; y += sy) {
    for (let x = x0 + sx / 2; x < x1; x += sx) {
      const pt = [x, y]
      const c = celdas.get(Math.floor((x - x0) / cx) * 100003 + Math.floor((y - y0) / cy)) || []
      if (c.some((o) => o.tipo === 'e' && enCaja(pt, o.b) && dentro(pt, o.pol))) continue
      calle++
      if (c.some((o) => o.tipo === 's' && enCaja(pt, o.b) && dentro(pt, o.pol))) sombra++
    }
  }
  return calle ? Math.round((sombra / calle) * 1000) / 10 : null
}

// curva del día: % de sombra cada hora entre la salida y la puesta del sol
export function curvaSombra(edificios, bbox, dia, lat, lon, paso = 10) {
  const { salida, puesta } = salidaPuesta(dia, lat, lon)
  if (!salida) return []
  const out = []
  for (let t = Math.ceil(salida / 3600e3) * 3600e3; t < puesta; t += 3600e3) {
    const sol = posicionSol(new Date(t), lat, lon)
    if (sol.altura > 2) out.push({ t, altura: sol.altura, pct: pctSombra(edificios, bbox, sol, paso) })
  }
  return out
}
