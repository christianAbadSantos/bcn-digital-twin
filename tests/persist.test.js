// Histórico en D1: la tabla se crea sola y se borran las lecturas viejas (spec: docs/specs/agente-vigilante.md)
import { expect, it } from 'vitest'
import { persist } from '../functions/_lib/persist.js'

const snap = { ts: 60000 * 30_000_001, zones: [{ speed: 20 }, { speed: 31 }], weather: { rain: 0, wind: 5 }, alerts: [], incidents: [], scenario: 'normal' }
function base({ tabla, error = 'D1_ERROR: no such table: readings' }) {
  const hecho = []
  const prepare = (sql) => ({ sql, args: [], bind(...a) { this.args = a; return this }, run: async () => { hecho.push(sql); tabla = true } })
  return { hecho, prepare, batch: async (ss) => { if (!tabla) throw new Error(error); hecho.push(...ss) } }
}

it('guarda la lectura y borra lo de hace más de 7 días en cualquier minuto', async () => {
  const db = base({ tabla: true })
  await persist(db, snap)
  expect(db.hecho[0].args.slice(0, 6)).toEqual([30_000_001, 0, 5, 0, 0, 25.5])
  expect(db.hecho[1].args).toEqual([30_000_001 - 7 * 1440])
})
it('si la tabla no existe, la crea y guarda', async () => {
  const db = base({ tabla: false })
  await persist(db, snap)
  expect(db.hecho[0]).toMatch(/CREATE TABLE/)
  expect(db.hecho).toHaveLength(3)
})
it('otros errores no se tapan', async () => {
  await expect(persist(base({ tabla: false, error: 'cuota agotada' }), snap)).rejects.toThrow('cuota')
})
