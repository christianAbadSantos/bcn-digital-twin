// Pregunta al gemelo (spec: docs/specs/pregunta-ia.md)
import { describe, expect, it } from 'vitest'
import { contextoGemelo, validarPregunta } from '../shared/pregunta.js'

const live = {
  ts: Date.UTC(2026, 11, 15, 15, 0),
  weather: { temp: 14, rain: 0, wind: 6, real: true },
  alerts: [{ sev: 'warn', title: 'Retención en Glòries', detail: 'x'.repeat(500) }],
  zones: [{ name: 'Diagonal / Sarrià', speed: 30, normal: 35 }],
  aire: { t: '2026-12-14T04:00', horasRetraso: 35, estaciones: [{ estacion: 'Eixample', tipo: 'tráfico', banda: 1, manda: 'PM2.5', valores: { NO2: { valor: 14 }, 'PM2.5': { valor: 13.4, media: true } }, serie: { NO2: Array(48).fill(['t', 1]) } }] },
}
const extras = {
  c15: { pct15: 68.2, distritos: [{ nombre: 'Sants-Montjuïc', pct15: 29.3, falla: 'cultura', pctCat: { cultura: 32.5 } }] },
  bici: { km: { total: 238.8 }, distritos: [{ nombre: 'Gràcia', km: 7.3, pctLejos: 37.1 }] },
}

describe('contexto del gemelo', () => {
  const c = contextoGemelo(live, extras)
  it('lleva el tiempo, las alertas, el aire, la bici y los 15 minutos', () => {
    expect(c.tiempo).toMatchObject({ temp_c: 14, lluvia_mm_h: 0 })
    expect(c.alertas[0].titulo).toBe('Retención en Glòries')
    expect(c.aire.estaciones[0]).toMatchObject({ estacion: 'Eixample', banda: 'Razonablemente buena', NO2: 14 })
    expect(c.ciudad15.distritos[0]).toMatchObject({ distrito: 'Sants-Montjuïc', pct15: 29.3 })
    expect(c.bici.distritos[0]).toMatchObject({ distrito: 'Gràcia', pct_lejos_300m: 37.1 })
  })
  it('es compacto: sin series ni textos largos', () => {
    expect(JSON.stringify(c)).not.toContain('serie')
    expect(c.alertas[0].detalle.length).toBeLessThanOrEqual(200)
    expect(JSON.stringify(c).length).toBeLessThan(4000)
  })
  it('sin datos opcionales no falla', () => {
    expect(() => contextoGemelo({ ts: 0, alerts: [], zones: [] }, {})).not.toThrow()
  })
})

describe('validar la pregunta', () => {
  it('acepta una pregunta normal y la recorta', () => {
    expect(validarPregunta('  ¿Cómo está el aire en Gràcia?  ')).toEqual({ ok: true, pregunta: '¿Cómo está el aire en Gràcia?' })
  })
  it('rechaza vacías, demasiado largas o con un contexto enorme', () => {
    expect(validarPregunta('').ok).toBe(false)
    expect(validarPregunta('a'.repeat(501)).ok).toBe(false)
    expect(validarPregunta('hola', 'x'.repeat(30001)).ok).toBe(false)
  })
})

import { textoDe } from '../functions/api/pregunta.js'
describe('textoDe (respuesta de Workers AI)', () => {
  it('lee { response }, el formato de OpenAI y textos sueltos', () => {
    expect(textoDe({ response: ' Hola ' })).toBe('Hola')
    expect(textoDe({ choices: [{ message: { content: 'Adiós' } }] })).toBe('Adiós')
    expect(textoDe('x')).toBe('x')
    expect(textoDe(null)).toBe('')
  })
})
