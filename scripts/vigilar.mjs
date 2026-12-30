// Comprueba el gemelo publicado, sus fuentes y sus datos (spec: docs/specs/agente-vigilante.md).
//   node scripts/vigilar.mjs            solo mira y lo cuenta
//   node scripts/vigilar.mjs --avisar   además abre y cierra issues (GitHub Actions)
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
import { COMPROBACIONES } from '../shared/vigilancia.js'
import { avisar } from './_github.mjs'

const UA = 'bcn-digital-twin/0.5 (+https://bcn-digital-twin.pages.dev)'
const INTENTOS = 3, PAUSA = 10_000
const espera = (ms) => new Promise((r) => setTimeout(r, ms))

async function mirar(c) {
  try {
    const r = await fetch(c.url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(30_000) })
    if (!r.ok) return `responde ${r.status}`
    const cuerpo = await r.text()
    let dato = cuerpo
    if (!c.txt) try { dato = JSON.parse(cuerpo) } catch { return 'no devuelve JSON' }
    return c.valida(dato, Date.now())
  } catch (e) {
    return e.name === 'TimeoutError' ? 'no responde en 30 s' : 'no se puede conectar'
  }
}

async function comprobar(c) {
  let motivo
  for (let i = 1; i <= INTENTOS; i++) {
    motivo = await mirar(c)
    if (!motivo) break
    if (i < INTENTOS) await espera(PAUSA)
  }
  return { id: c.id, nombre: c.nombre, url: c.url, propia: Boolean(c.propia), ok: !motivo, motivo }
}

export async function vigilar({ propias = false } = {}) {
  const cs = COMPROBACIONES.filter((c) => !propias || c.propia)
  const res = await Promise.all(cs.filter((c) => c.id !== 'historico').map(comprobar))
  const h = cs.find((c) => c.id === 'historico') // después de /api/state, que escribe la fila
  return h ? [...res, await comprobar(h)] : res
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const res = await vigilar()
  const lineas = res.map((r) => `${r.ok ? '✅' : '❌'} ${r.nombre}${r.ok ? '' : `: ${r.motivo}`}`)
  console.log(lineas.join('\n'))
  console.log(`\n${res.filter((r) => r.ok).length} de ${res.length} bien`)
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lineas.map((l) => `- ${l}`).join('\n')}\n`)
  if (process.argv.includes('--avisar')) await avisar(res)
}
