// Regenera los datos abiertos del gemelo y se queda solo con los que pasan los controles
// (spec: docs/specs/agente-vigilante.md). Si algo falla, deja el fichero que había.
//   node scripts/actualizar-datos.mjs [bici ciudad15 residus] [--avisar]     (sin nombres, los tres)
// El carril bici solo se puede bajar desde un ordenador normal: Open Data BCN rechaza los servidores de GitHub.
import fs from 'node:fs'
import { spawn } from 'node:child_process'
import { validarDatos } from '../shared/vigilancia.js'
import { avisar } from './_github.mjs'

const f = (n) => `public/data/${n}.json`
const TAREAS = {
  bici: { nombre: 'Actualizar el carril bici', script: 'build-carril-bici', ficheros: ['carril-bici', 'carril-bici-cobertura'] },
  ciudad15: { nombre: 'Actualizar la ciudad de 15 minutos', script: 'build-ciudad15', ficheros: ['ciudad15'] },
  residus: { nombre: 'Actualizar los contenedores', script: 'build-residus-data', ficheros: ['residus'] },
}

const ejecutar = (script) => new Promise((res) => {
  const p = spawn(process.execPath, [`scripts/${script}.mjs`], { stdio: ['ignore', 'inherit', 'pipe'], timeout: 10 * 60e3 })
  let err = ''
  p.stderr.on('data', (d) => { err += d; process.stderr.write(d) })
  p.on('error', (e) => res(e.message))
  p.on('close', (code) => res(code === 0 ? null : (err.match(/Error: (.*)/)?.[1] || `terminó con código ${code}`).slice(0, 200)))
})

async function actualizar(id) {
  const { nombre, script, ficheros } = TAREAS[id]
  const antes = Object.fromEntries(ficheros.map((n) => [n, fs.readFileSync(f(n))]))
  const fallos = []
  const error = await ejecutar(script)
  if (error) fallos.push(error)
  else for (const n of ficheros) {
    try { fallos.push(...validarDatos(n, JSON.parse(antes[n]), JSON.parse(fs.readFileSync(f(n))))) } catch (e) { fallos.push(`${n}: ${e.message}`) }
  }
  if (fallos.length) for (const n of ficheros) fs.writeFileSync(f(n), antes[n])
  const motivo = fallos.length ? `no se han publicado los datos nuevos (${fallos.join('; ')})` : null
  console.log(`${motivo ? '❌' : '✅'} ${nombre}${motivo ? `: ${motivo}` : ''}`)
  return { id: `actualizar-${id}`, nombre, ok: !motivo, motivo }
}

// bici sale de otro servidor; las dos de Overpass van una detrás de otra para no saturarlo
const pedidas = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const toca = (id) => !pedidas.length || pedidas.includes(id)
const enOrden = async (ids) => { const r = []; for (const id of ids.filter(toca)) r.push(await actualizar(id)); return r }
const res = (await Promise.all([enOrden(['bici']), enOrden(['ciudad15', 'residus'])])).flat()
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, res.map((r) => `- ${r.ok ? '✅' : '❌'} ${r.nombre}${r.ok ? '' : `: ${r.motivo}`}\n`).join(''))
if (process.argv.includes('--avisar')) await avisar(res)
else if (res.some((r) => !r.ok)) process.exitCode = 1 // sin avisos, que lo note quien lo ha lanzado
