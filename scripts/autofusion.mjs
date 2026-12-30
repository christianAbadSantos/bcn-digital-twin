// Fusiona los PR de los agentes que pasan la CI, comprueba la web publicada y da marcha atrás si algo se rompe
// (spec: docs/specs/agente-vigilante.md). Solo en GitHub Actions, sobre una copia de main.
import { execFileSync } from 'node:child_process'
import { WEB, puedeFusionar } from '../shared/vigilancia.js'
import { REPO, avisar, gh } from './_github.mjs'
import { vigilar } from './vigilar.mjs'

const CI = ['Web (React + Vite)', 'API .NET (residuos)']
const ETIQUETA = 'revisar-a-mano'
const espera = (ms) => new Promise((r) => setTimeout(r, ms))
const git = (...a) => execFileSync('git', a, { stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim()

// 'bien' | 'mal' | 'pendiente': el resultado de las comprobaciones pedidas en un commit
async function estado(sha, nombres) {
  const { check_runs: runs } = await gh(`/commits/${sha}/check-runs?per_page=100`)
  const ultimas = nombres.map((n) => runs.filter((r) => r.name === n).sort((a, b) => b.id - a.id)[0])
  if (ultimas.some((r) => r?.status === 'completed' && r.conclusion !== 'success')) return 'mal'
  return ultimas.every((r) => r?.status === 'completed') ? 'bien' : 'pendiente'
}

async function esperarEstado(sha, nombres, minutos) {
  for (const fin = Date.now() + minutos * 60e3; Date.now() < fin; await espera(15_000)) {
    const e = await estado(sha, nombres).catch(() => 'pendiente') // un fallo suelto de la API no decide nada
    if (e !== 'pendiente') return e
  }
  return 'pendiente'
}

async function paraUnaPersona(pr, motivo) {
  console.log(`#${pr.number}: ${motivo}`)
  await gh(`/issues/${pr.number}/labels`, { method: 'POST', body: { labels: [ETIQUETA] } })
  await gh(`/issues/${pr.number}/comments`, { method: 'POST', body: { body: `@${pr.user.login}, este PR no se fusiona solo: ${motivo}.` } })
}

function revertir(sha) {
  git('fetch', '-q', 'origin', 'main')
  git('checkout', '-q', '-B', 'main', 'origin/main')
  try {
    git('revert', '--no-edit', sha)
    git('push', 'origin', 'main')
    return true
  } catch {
    return false
  }
}

// Devuelve false si algo se ha roto: entonces no se sigue con los demás.
async function fusionar(pr) {
  const antes = new Set((await vigilar({ propias: true })).filter((r) => !r.ok).map((r) => r.id))
  let sha
  try {
    sha = (await gh(`/pulls/${pr.number}/merge`, { method: 'PUT', body: { merge_method: 'squash', sha: pr.head.sha } })).sha
  } catch (e) {
    await paraUnaPersona(pr, /GitHub (405|409)/.test(e.message) ? 'tiene conflictos con main o ha cambiado mientras se revisaba' : 'GitHub no ha dejado fusionarlo')
    return true
  }
  console.log(`#${pr.number} fusionado en ${sha}`)
  // lo que se fusiona con el token de Actions no lanza la CI de main: se pide a mano
  await gh('/actions/workflows/ci.yml/dispatches', { method: 'POST', body: { ref: 'main' } })
  const e = await esperarEstado(sha, [...CI, 'Cloudflare Pages'], 20)
  const nuevos = e === 'bien' ? (await vigilar({ propias: true })).filter((r) => !r.ok && !antes.has(r.id)) : []
  if (e === 'bien' && !nuevos.length) {
    console.log(`#${pr.number}: publicado y comprobado`)
    return true
  }
  const aviso = { id: `fusion-${pr.number}`, nombre: `PR #${pr.number}`, ok: false, manual: true, url: `https://github.com/${REPO}/pull/${pr.number}` }
  if (e === 'pendiente') {
    await avisar([{ ...aviso, motivo: 'fusionado, pero no se ha podido confirmar el despliegue en 20 minutos' }])
    return false
  }
  const que = e === 'mal' ? 'fallan los tests o el despliegue de main' : `en ${WEB} falla ${nuevos.map((r) => `${r.nombre} (${r.motivo})`).join(', ')}`
  await avisar([{ ...aviso, motivo: revertir(sha) ? `revertido: ${que}` : `hay que revertirlo a mano: ${que}` }])
  return false
}

const prs = await gh('/pulls?state=open&base=main&sort=created&direction=asc&per_page=50')
for (const pr of prs) {
  if (pr.labels.some((l) => l.name === ETIQUETA)) continue
  const fs = await gh(`/pulls/${pr.number}/files?per_page=100`)
  const { ok, motivo, revisar } = puedeFusionar(pr, fs.flatMap((x) => [x.filename, x.previous_filename].filter(Boolean)), REPO)
  if (revisar) { await paraUnaPersona(pr, motivo); continue }
  if (!ok) { console.log(`#${pr.number}: ${motivo}`); continue }
  if (fs.length >= 100) { await paraUnaPersona(pr, 'cambia 100 ficheros o más'); continue }
  if ((await estado(pr.head.sha, CI)) !== 'bien') { console.log(`#${pr.number}: la CI no está en verde`); continue }
  if (!(await fusionar(pr))) break
}
