// Pregunta al gemelo (spec: docs/specs/pregunta-ia.md): el navegador resume el estado del gemelo en un JSON
// compacto y lo manda con la pregunta a /api/pregunta, que se lo da al modelo (Workers AI). Nada de series ni textos largos.
import { BANDAS } from './aire.js'

const corta = (s, n) => String(s ?? '').slice(0, n)
const hora = (ts) => (ts ? new Date(ts).toISOString().slice(0, 16) + 'Z' : null)

export function contextoGemelo(live = {}, { c15 = null, bici = null, sol = null } = {}) {
  const aire = live.aire
  return {
    ahora: hora(live.ts),
    tiempo: live.weather ? { temp_c: live.weather.temp, lluvia_mm_h: live.weather.rain, viento_kmh: live.weather.wind, real: live.weather.real !== false } : null,
    alertas: (live.alerts || []).slice(0, 15).map((a) => ({ gravedad: a.sev, titulo: corta(a.title, 120), detalle: corta(a.detail, 200) })),
    trafico_simulado: (live.zones || []).slice(0, 12).map((z) => ({ zona: z.name, kmh: Math.round(z.speed), habitual_kmh: z.normal })),
    aire: aire?.estaciones?.length ? {
      fuente: 'XVPCA (Generalitat), índice europeo EAQI',
      dato_de: aire.t, horas_de_retraso: aire.horasRetraso,
      estaciones: aire.estaciones.map((e) => ({
        estacion: e.estacion, tipo: e.tipo, banda: BANDAS[e.banda]?.nom, manda: e.manda,
        ...Object.fromEntries(Object.entries(e.valores).map(([k, v]) => [k, v.valor])),
      })),
    } : null,
    ciudad15: c15 ? {
      fuente: 'OpenStreetMap; minutos a pie a colegio, salud, compra, verde y biblioteca',
      pct_ciudad_todo_a_15_min: c15.pct15,
      distritos: c15.distritos.map((d) => ({ distrito: d.nombre, pct15: d.pct15, lo_que_mas_falla: d.falla, pct_esa_categoria: d.pctCat?.[d.falla] })),
    } : null,
    bici: bici ? {
      fuente: 'Carril bici, Open Data BCN',
      km_red: bici.km?.total,
      distritos: (bici.distritos || []).map((d) => ({ distrito: d.nombre, km: d.km, pct_lejos_300m: d.pctLejos })),
    } : null,
    sol: sol?.sol ? { altura_grados: Math.round(sol.sol.altura), acimut_grados: Math.round(sol.sol.acimut), pct_calle_sombra_en_pantalla: sol.pct } : null,
  }
}

export const MAX_PREGUNTA = 500, MAX_CONTEXTO = 30000

export function validarPregunta(p, contexto = '') {
  const pregunta = String(p ?? '').trim()
  if (!pregunta) return { ok: false, error: 'Escribe una pregunta.' }
  if (pregunta.length > MAX_PREGUNTA) return { ok: false, error: `La pregunta es demasiado larga (máximo ${MAX_PREGUNTA} caracteres).` }
  if (String(contexto).length > MAX_CONTEXTO) return { ok: false, error: 'El contexto del gemelo es demasiado grande.' }
  return { ok: true, pregunta }
}
