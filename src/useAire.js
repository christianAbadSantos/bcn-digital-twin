// Calidad del aire en vivo (spec: docs/specs/calidad-aire.md, tarea 3): medidas horarias de las estaciones de
// Barcelona de la red de vigilancia de la Generalitat (XVPCA), por la API abierta de datos de Catalunya (CORS abierto).
// Los datos llegan con uno o dos días de retraso: siempre se enseña la hora del último dato.
import { useEffect, useMemo, useState } from 'react'
import { aMedidas, avisosAire, estadoEstaciones } from '../shared/aire.js'

const API = 'https://analisi.transparenciacatalunya.cat/resource/tasf-thgu.json'
const CADA_MS = 30 * 60 * 1000

export function useAire(enabled = true) {
  const [st, setSt] = useState({ status: 'idle', filas: [], ts: 0, latency: 0, error: null })
  useEffect(() => {
    if (!enabled) return
    let vivo = true
    const cargar = async () => {
      const desde = new Date(Date.now() - 4 * 86400e3).toISOString().slice(0, 10)
      const q = new URLSearchParams({ municipi: 'Barcelona', $where: `data >= '${desde}'`, $limit: '5000' })
      const t0 = performance.now()
      try {
        const r = await fetch(`${API}?${q}`)
        if (!r.ok) throw new Error(`la API respondió ${r.status}`)
        const filas = await r.json()
        if (vivo) setSt({ status: 'ok', filas, ts: Date.now(), latency: Math.round(performance.now() - t0), error: null })
      } catch (e) {
        if (vivo) setSt((s) => ({ ...s, status: s.filas.length ? 'degraded' : 'down', error: String(e.message || e) }))
      }
    }
    cargar()
    const id = setInterval(cargar, CADA_MS)
    return () => { vivo = false; clearInterval(id) }
  }, [enabled])

  return useMemo(() => {
    const estaciones = estadoEstaciones(aMedidas(st.filas))
    const t = estaciones.reduce((a, e) => (e.t > a ? e.t : a), '')
    // antigüedad del dato en horas (las horas de la API son locales: se comparan con la hora local de ahora)
    const ahora = new Date(), local = Date.UTC(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), ahora.getHours(), ahora.getMinutes())
    const horasRetraso = t ? Math.max(0, Math.round((local - Date.parse(`${t}:00Z`)) / 3600e3)) : null
    const peor = estaciones[0] || null
    return {
      ...st,
      estaciones,
      t,
      horasRetraso,
      peor,
      avisos: avisosAire(estaciones),
      source: {
        id: 'xvpca',
        protocol: 'REST · Socrata',
        label: `Calidad del aire (real): ${estaciones.length} estaciones de la XVPCA en Barcelona`,
        endpoint: 'analisi.transparenciacatalunya.cat · dataset tasf-thgu (Generalitat de Catalunya)',
        simulated: false,
        status: st.status === 'ok' ? (horasRetraso > 72 ? 'degraded' : 'ok') : st.status,
        msgPerMin: 0,
        latencyMs: st.latency,
        lastTs: st.ts || Date.now(),
        sample: peor ? { estacion: peor.estacion, hora: peor.t, [peor.manda]: peor.valores[peor.manda].valor, unidad: 'µg/m³' } : { info: st.error || 'esperando datos' },
      },
    }
  }, [st])
}
