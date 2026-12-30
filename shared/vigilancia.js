// Reglas del agente que cuida el gemelo (spec: docs/specs/agente-vigilante.md). Solo lógica, sin red:
// qué se comprueba, cuándo se avisa, qué datos se aceptan y qué PR se pueden fusionar solos.
export const WEB = 'https://bcn-digital-twin.pages.dev'
export const DUENO = 'christianAbadSantos'
export const BOT = 'github-actions[bot]'
const DIA = 86400e3
const MAX_DIAS_DATOS = 21 // se regeneran cada semana: tres fallos seguidos
const MAX_DIAS_BICI = 90 // cambia poco y solo se puede bajar desde un ordenador normal

const lista = (x) => Array.isArray(x) && x.length > 0
const titulo = (t) => (html) => (String(html ?? '').includes(`<title>${t}`) ? null : `la página no tiene el título «${t}»`)
const contiene = (t) => (txt) => (String(txt ?? '').includes(t) ? null : `el fichero no contiene «${t}»`)
const horaBcn = (ms) => Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Madrid' }).format(ms))
const alDia = (campo, contenido, max = MAX_DIAS_DATOS, que = 'se renuevan cada semana') => (d, ahora) => {
  if (!lista(d?.[contenido])) return `el fichero no trae «${contenido}»`
  const t = Date.parse(d[campo])
  if (!Number.isFinite(t)) return 'el fichero no dice de qué fecha es'
  const dias = Math.floor((ahora - t) / DIA)
  return dias > max ? `los datos tienen ${dias} días: ${que}` : null
}

// valida(dato, ahora) → null si está bien o el motivo del fallo.
// propia: servicio nuestro (si falla tras publicar, se da marcha atrás). txt: la respuesta no es JSON.
export const COMPROBACIONES = [
  { id: 'web', nombre: 'Gemelo', url: `${WEB}/`, propia: true, txt: true, valida: titulo('Gemelo digital de Barcelona') },
  { id: 'cde', nombre: 'Entorno común de datos', url: `${WEB}/cde/`, propia: true, txt: true, valida: titulo('CDE · Entorno común de datos') },
  { id: 'edificio', nombre: 'Gemelo del edificio', url: `${WEB}/edificio/`, propia: true, txt: true, valida: titulo('Gemelo del edificio') },
  { id: 'ifc', nombre: 'Modelo IFC del CDE', url: `${WEB}/data/cde/BCN01-CAB-ZZ-XX-M3-A-0001.ifc`, propia: true, txt: true, valida: contiene('ISO-10303-21') },
  { id: 'publicados', nombre: 'Contenedores publicados del CDE', url: `${WEB}/cde/publicados.json`, propia: true, valida: (d) => (d?.proyectos?.[0]?.codigo === 'BCN01' ? null : 'no aparece el proyecto BCN01') },
  { id: 'estado', nombre: 'Estado del gemelo (/api/state)', url: `${WEB}/api/state`, propia: true, valida: (d) => (lista(d?.zones) ? null : 'no devuelve zonas de tráfico') },
  { id: 'pregunta', nombre: 'Asistente (/api/pregunta)', url: `${WEB}/api/pregunta`, propia: true, valida: (d) => (d?.enabled === true ? null : 'el asistente está apagado: falta el binding AI en Cloudflare') },
  { id: 'reportes', nombre: 'Reportes ciudadanos (Cloudinary)', url: `${WEB}/api/reports`, valida: (d) => (d?.enabled === true && Array.isArray(d.reports) && !d.error ? null : 'no se pueden leer los reportes') },
  { id: 'tiempo', nombre: 'Tiempo real (Open-Meteo)', url: `${WEB}/api/state`, valida: (d) => (d?.weather?.real === true ? null : 'el gemelo no recibe el tiempo real de Open-Meteo') },
  {
    id: 'rodalies', nombre: 'Rodalies (Renfe)', url: `${WEB}/api/rodalies`,
    valida: (d, ahora) => {
      if (!Array.isArray(d?.trains) || !d.ts) return 'Renfe no devuelve datos'
      if (ahora - d.ts > 30 * 60e3) return `el feed de Renfe está parado desde hace ${Math.round((ahora - d.ts) / 60e3)} min`
      const h = horaBcn(ahora)
      return d.trains.length === 0 && h >= 7 && h < 23 ? 'no llegan trenes en horario de servicio' : null
    },
  },
  { id: 'v16', nombre: 'Balizas V16 (DGT)', url: `${WEB}/api/v16`, valida: (d) => (Array.isArray(d?.beacons) && Number.isFinite(d.totalSpain) ? null : 'la DGT no devuelve balizas') },
  {
    id: 'aire', nombre: 'Calidad del aire (Generalitat)', url: 'https://analisi.transparenciacatalunya.cat/resource/tasf-thgu.json?municipi=Barcelona&$select=max(data)',
    valida: (d, ahora) => {
      const t = Date.parse(`${d?.[0]?.max_data ?? ''}Z`)
      if (!Number.isFinite(t)) return 'la API no dice la fecha del último dato'
      const dias = Math.floor((ahora - t) / DIA)
      return dias > 4 ? `el último dato es de hace ${dias} días` : null // lo normal son uno o dos
    },
  },
  { id: 'mapa', nombre: 'Mapa base (OpenFreeMap)', url: 'https://tiles.openfreemap.org/planet', valida: (d) => (lista(d?.tiles) ? null : 'no devuelve las teselas') },
  { id: 'residus', nombre: 'API de residuos y su SQL Server', url: 'https://residus-bcn.runasp.net/api/kpis', valida: (d) => (d?.contenidors > 0 ? null : 'la API no devuelve contenedores') },
  { id: 'datos-ciudad15', nombre: 'Datos de la ciudad de 15 minutos', url: `${WEB}/data/ciudad15.json`, valida: alDia('fecha', 'celdas') },
  { id: 'datos-bici', nombre: 'Datos del carril bici', url: `${WEB}/data/carril-bici.json`, valida: alDia('fecha', 'tramos', MAX_DIAS_BICI, 'falla la tarea mensual del ordenador, scripts/publicar-carril-bici.mjs') },
  { id: 'datos-residus', nombre: 'Datos de contenedores', url: `${WEB}/data/residus.json`, valida: alDia('generat', 'punts') },
  {
    // va la última: la visita a /api/state de arriba escribe la fila de este minuto
    id: 'historico', nombre: 'Base de datos del histórico (D1)', url: `${WEB}/api/history`,
    valida: (d, ahora) => {
      if (d?.enabled !== true) return `D1 no está activada${d?.error ? ` (${String(d.error).slice(0, 80)})` : ''}`
      if (!lista(d.rows)) return 'la tabla está vacía'
      const min = Math.floor(ahora / 60e3) - Math.max(...d.rows.map((r) => r.minute))
      return min > 90 ? `no guarda nada desde hace ${Math.round(min / 60)} h` : null
    },
  },
]

// Cada issue lleva una marca oculta: así se sabe a qué problema corresponde aunque se le cambie el título.
export const marca = (id) => `<!-- vigilancia:${id} -->`

// El carril bici se actualiza fuera de GitHub: su aviso se cierra cuando los datos publicados están al día.
const CIERRA_TAMBIEN = { 'datos-bici': ['actualizar-bici'] }

export function decidirAvisos(resultados, issues) {
  const mias = issues.filter((i) => i.user?.login === BOT)
  const de = (id) => mias.filter((i) => (i.body || '').includes(marca(id)))
  return {
    abrir: resultados.filter((r) => !r.ok && !de(r.id).length),
    cerrar: resultados.filter((r) => r.ok).flatMap((r) => [r.id, ...(CIERRA_TAMBIEN[r.id] || [])].flatMap(de)),
  }
}

const cuenta = (x) => (Array.isArray(x) ? x.length : undefined)
const MEDIDAS = {
  ciudad15: (d) => ({ ...Object.fromEntries(['educacion', 'salud', 'compra', 'verde', 'cultura'].map((c) => [c, d?.servicios?.[c]])), celdas: cuenta(d?.celdas), distritos: cuenta(d?.distritos) }),
  'carril-bici': (d) => ({ tramos: cuenta(d?.tramos), km: d?.km?.total }),
  'carril-bici-cobertura': (d) => ({ distritos: cuenta(d?.distritos), celdasLejos: cuenta(d?.celdasLejos) }),
  residus: (d) => ({ punts: cuenta(d?.punts), puntsVerds: cuenta(d?.puntsVerds), puntsCritics: cuenta(d?.puntsCritics) }),
}

// Compara el fichero nuevo con el publicado. Overpass puede responder a medias con un 200:
// una caída de más del 10 % o una subida de más del 50 % se trata como una descarga mala.
export function validarDatos(nombre, antes, despues) {
  const a = MEDIDAS[nombre](antes), b = MEDIDAS[nombre](despues)
  return Object.keys(b).flatMap((k) => {
    if (!Number.isFinite(b[k])) return [`${k}: falta en los datos nuevos`]
    if (!Number.isFinite(a[k])) return []
    if (k === 'distritos') return a[k] === b[k] ? [] : [`distritos: había ${a[k]} y ahora ${b[k]}`]
    const dif = b[k] - a[k]
    return (dif < -3 && dif < -0.1 * a[k]) || (dif > 10 && dif > 0.5 * a[k]) ? [`${k}: había ${a[k]} y ahora ${b[k]}`] : []
  })
}

// Los frenos del sistema y las dependencias no los cambia un agente sin que lo vea una persona.
const PROTEGIDOS = /^(\.|package(-lock)?\.json$|shared\/vigilancia\.js$|tests\/vigilancia\.test\.js$|scripts\/(vigilar|autofusion|actualizar-datos|publicar-carril-bici|_github)\.mjs$)|(^|\/)\.env|\.csproj$/

export function puedeFusionar(pr, ficheros, repo) {
  const no = (motivo, revisar = false) => ({ ok: false, motivo, revisar })
  if (pr.head?.repo?.full_name !== repo) return no('viene de otro repositorio')
  if (pr.user?.login !== DUENO) return no('no es del dueño del repositorio')
  if (!pr.head.ref.startsWith('claude/')) return no('no es la rama de un agente')
  if (pr.base?.ref !== 'main') return no('no va contra main')
  if (pr.draft) return no('es un borrador')
  if (!ficheros.length) return no('no cambia ningún fichero')
  const tocados = ficheros.filter((f) => PROTEGIDOS.test(f))
  return tocados.length ? no(`toca ficheros protegidos: ${tocados.join(', ')}`, true) : { ok: true }
}
