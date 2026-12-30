// Actualiza el carril bici y lo sube a main. Se lanza cada mes desde un ordenador normal, porque Open Data BCN
// rechaza los servidores de GitHub. Trabaja en una copia aparte: no toca la carpeta del proyecto.
//   node scripts/publicar-carril-bici.mjs [--ensayo]     (--ensayo: todo menos subirlo)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execSync } from 'node:child_process'

const proyecto = path.resolve(import.meta.dirname, '..')
const leer = (c) => execSync(c, { cwd: proyecto }).toString().trim()
const copia = fs.mkdtempSync(path.join(os.tmpdir(), 'bcn-bici-'))
const correr = (c) => execSync(c, { cwd: copia, stdio: 'inherit', timeout: 10 * 60e3 })

function publicar() {
  correr('npm ci --no-audit --no-fund')
  correr('npm test')
  correr('git add public/data')
  correr('git commit -q -m "Datos: carril bici al día"')
  if (process.argv.includes('--ensayo')) console.log('Ensayo: no se sube nada')
  else {
    correr('git pull -q --rebase origin main')
    correr('git push -q origin HEAD:main')
    console.log('Carril bici publicado')
  }
}

try {
  correr(`git clone -q --depth 1 --branch main ${leer('git remote get-url origin')} .`)
  for (const k of ['user.name', 'user.email']) correr(`git config ${k} "${leer(`git config ${k}`)}"`)
  correr('node scripts/actualizar-datos.mjs bici')
  if (!execSync('git status --porcelain public/data', { cwd: copia }).toString().trim()) console.log('Ya estaba al día')
  else publicar()
} catch (e) {
  console.error(`No se ha publicado: ${e.message}`)
  process.exitCode = 1
} finally {
  fs.rmSync(copia, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
}
