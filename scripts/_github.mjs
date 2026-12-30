// API de GitHub y avisos (issues) para los scripts del agente. Necesita GITHUB_TOKEN y GITHUB_REPOSITORY.
import { DUENO, decidirAvisos, marca } from '../shared/vigilancia.js'

export const REPO = process.env.GITHUB_REPOSITORY || ''

export async function gh(ruta, { method = 'GET', body } = {}) {
  const r = await fetch(`https://api.github.com/repos/${REPO}${ruta}`, {
    method,
    headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'bcn-digital-twin' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  })
  if (!r.ok) throw new Error(`GitHub ${r.status} en ${method} ${ruta}: ${(await r.text()).slice(0, 200)}`)
  return r.status === 204 ? null : r.json()
}

// resultados: [{ id, nombre, ok, motivo, url }]. Asignar la issue al dueño es lo que le manda el email.
export async function avisar(resultados) {
  const abiertas = await gh('/issues?state=open&labels=vigilancia&per_page=100')
  const { abrir, cerrar } = decidirAvisos(resultados, abiertas)
  const run = `https://github.com/${REPO}/actions/runs/${process.env.GITHUB_RUN_ID}`
  for (const r of abrir) {
    const i = await gh('/issues', { method: 'POST', body: {
      title: `[aviso] ${r.nombre}: ${r.motivo}`.slice(0, 200), labels: ['vigilancia'], assignees: [DUENO],
      body: `**${r.nombre}**\n\n${r.motivo}\n\n${r.url ? `Dónde: ${r.url}\n` : ''}Ejecución: ${run}\n\n${r.manual ? 'Ciérrala tú cuando esté visto.' : 'Se cierra sola cuando se arregle.'}\n\n${marca(r.id)}`,
    } })
    console.log(`Aviso abierto: ${i.html_url}`)
  }
  for (const i of cerrar) {
    await gh(`/issues/${i.number}/comments`, { method: 'POST', body: { body: `Ya funciona. ${run}` } })
    await gh(`/issues/${i.number}`, { method: 'PATCH', body: { state: 'closed' } })
    console.log(`Aviso cerrado: #${i.number}`)
  }
}
