// Calidad del aire (spec: docs/specs/calidad-aire.md): medidas horarias de la red de vigilancia de la Generalitat
// (XVPCA, datos abiertos de Catalunya, dataset tasf-thgu), índice europeo de calidad del aire (EAQI) y avisos.

export const BANDAS = [
  { nom: 'Buena', color: '#50f0e6' },
  { nom: 'Razonablemente buena', color: '#50ccaa' },
  { nom: 'Regular', color: '#f0e641' },
  { nom: 'Desfavorable', color: '#ff5050' },
  { nom: 'Muy desfavorable', color: '#960032' },
  { nom: 'Extremadamente desfavorable', color: '#7d2181' },
]
// límites superiores de cada banda en µg/m³ (EAQI de la Agencia Europea de Medio Ambiente)
const LIMITES = {
  NO2: [40, 90, 120, 230, 340],
  O3: [50, 100, 130, 240, 380],
  SO2: [100, 200, 350, 500, 750],
  PM10: [20, 40, 50, 100, 150],
  'PM2.5': [10, 20, 25, 50, 75],
}
export const CONTAMINANTES = ['NO2', 'O3', 'PM10', 'PM2.5', 'SO2']
export const NOM_CONT = { NO2: 'NO₂', O3: 'O₃', PM10: 'PM10', 'PM2.5': 'PM2.5', SO2: 'SO₂' }
const MEDIA_24H = new Set(['PM10', 'PM2.5'])
const TIPO = { traffic: 'tráfico', background: 'fondo', industrial: 'industrial' }

const ms = (t) => Date.parse(`${t}:00Z`) // horas locales sin zona: se comparan entre sí
const aT = (x) => new Date(x).toISOString().slice(0, 16)

// ---- tarea 1 · filas de la API (una por estación, contaminante y día, con h01…h24) → medidas horarias
export function aMedidas(filas) {
  const out = []
  for (const f of filas || []) {
    const dia = Date.parse(`${String(f.data).slice(0, 10)}T00:00:00Z`)
    if (!Number.isFinite(dia)) continue
    const estacion = String(f.nom_estacio || '').replace(/^Barcelona \((.*)\)$/, '$1')
    for (let h = 1; h <= 24; h++) {
      const v = f[`h${String(h).padStart(2, '0')}`]
      if (v === undefined || v === null || v === '') continue
      const valor = Number(v)
      if (!Number.isFinite(valor)) continue
      out.push({ estacion, lat: Number(f.latitud), lon: Number(f.longitud), tipo: TIPO[f.tipus_estacio] || f.tipus_estacio || '', contaminante: f.contaminant, t: aT(dia + h * 3600e3), valor })
    }
  }
  return out
}

// ---- tarea 2 · índice
export function bandaEAQI(contaminante, valor) {
  const l = LIMITES[contaminante]
  if (!l || !Number.isFinite(valor)) return null
  const i = l.findIndex((x) => valor <= x)
  return i === -1 ? 5 : i
}

// por estación: última hora con datos, valor y banda de cada contaminante (partículas en media de 24 h),
// banda de la estación (la peor) y contaminante que manda. Ordenadas de peor a mejor.
export function estadoEstaciones(medidas) {
  const por = new Map()
  for (const m of medidas || []) {
    if (!por.has(m.estacion)) por.set(m.estacion, { estacion: m.estacion, lat: m.lat, lon: m.lon, tipo: m.tipo, serieTodo: {} })
    const e = por.get(m.estacion)
    ;(e.serieTodo[m.contaminante] ||= []).push([m.t, m.valor])
  }
  const res = []
  for (const e of por.values()) {
    const ts = Object.entries(e.serieTodo).filter(([c]) => LIMITES[c]).flatMap(([, s]) => s.map(([t]) => t))
    if (!ts.length) continue
    const t = ts.reduce((a, b) => (a > b ? a : b))
    const tMs = ms(t)
    const valores = {}, serie = {}
    for (const [c, s] of Object.entries(e.serieTodo)) {
      s.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
      serie[c] = s.filter(([x]) => ms(x) > tMs - 48 * 3600e3 && ms(x) <= tMs)
      if (!LIMITES[c]) continue
      if (MEDIA_24H.has(c)) {
        const v = s.filter(([x]) => ms(x) > tMs - 24 * 3600e3 && ms(x) <= tMs).map(([, y]) => y)
        if (v.length < 6) continue
        const media = v.reduce((a, b) => a + b, 0) / v.length
        valores[c] = { valor: Math.round(media * 10) / 10, banda: bandaEAQI(c, media), media: true, horas: v.length }
      } else {
        const ult = s.filter(([x]) => ms(x) <= tMs && ms(x) > tMs - 3 * 3600e3).at(-1)
        if (ult) valores[c] = { valor: ult[1], banda: bandaEAQI(c, ult[1]), media: false, t: ult[0] }
      }
    }
    const conBanda = Object.entries(valores)
    if (!conBanda.length) continue
    const [manda, peor] = conBanda.reduce((a, b) => (b[1].banda > a[1].banda ? b : a))
    res.push({ estacion: e.estacion, lat: e.lat, lon: e.lon, tipo: e.tipo, t, banda: peor.banda, manda, valores, serie })
  }
  return res.sort((a, b) => b.banda - a.banda || a.estacion.localeCompare(b.estacion))
}

// avisos con el formato de las alertas del gemelo
export function avisosAire(estaciones) {
  const out = []
  for (const e of estaciones || []) {
    const base = { rule: 'AIRE', lon: e.lon, lat: e.lat, sources: ['xvpca'] }
    const no2 = e.valores.NO2?.valor, o3 = e.valores.O3?.valor
    if (no2 > 200) out.push({ ...base, id: `AIRE:${e.estacion}:NO2`, sev: 'crit', title: `NO₂ por encima del valor límite horario en ${e.estacion}`, detail: `${no2} µg/m³ a las ${e.t.slice(11)} del ${e.t.slice(0, 10)} (límite: 200 µg/m³ en una hora).` })
    if (o3 > 180) out.push({ ...base, id: `AIRE:${e.estacion}:O3`, sev: o3 > 240 ? 'crit' : 'warn', title: `O₃ por encima del umbral de información en ${e.estacion}`, detail: `${o3} µg/m³ a las ${e.t.slice(11)} del ${e.t.slice(0, 10)} (umbral de información: 180 µg/m³; de alerta: 240).` })
    if (e.banda >= 3) out.push({ ...base, id: `AIRE:${e.estacion}:EAQI`, sev: e.banda >= 4 ? 'crit' : 'warn', title: `Calidad del aire ${BANDAS[e.banda].nom.toLowerCase()} en ${e.estacion}`, detail: `Manda el ${NOM_CONT[e.manda]}: ${e.valores[e.manda].valor} µg/m³${e.valores[e.manda].media ? ' de media en 24 h' : ''}. Índice europeo (EAQI), dato de las ${e.t.slice(11)} del ${e.t.slice(0, 10)}.` })
  }
  return out
}
