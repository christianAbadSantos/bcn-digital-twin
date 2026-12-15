// Datos de la capa «Ciudad de 15 minutos» (spec: docs/specs/ciudad-15-minutos.md), cargados bajo demanda.
// public/data/ciudad15.json se genera con scripts/build-ciudad15.mjs a partir de OpenStreetMap.
import { useEffect, useMemo, useState } from 'react'

// minutos → color (null = más de 30 min o sin servicio cerca)
export const ESCALA15 = [[5, '#1a9850'], [10, '#66bd63'], [15, '#d9ef8b'], [20, '#fdae61'], [30, '#f46d43'], [Infinity, '#a50026']]
export const color15 = (m) => (m == null ? '#a50026' : ESCALA15.find(([t]) => m <= t)[1])

let cache = null
const cargar = () => (cache ||= fetch('/data/ciudad15.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error(`ciudad15.json: ${r.status}`)))).catch((e) => { cache = null; throw e }))

export function useC15(enabled) {
  const [d, setD] = useState(null)
  const [error, setError] = useState(null)
  const [cat, setCat] = useState('peor') // categoría con la que se colorea el mapa, o la peor de todas
  useEffect(() => {
    if (!enabled || d) return
    let vivo = true
    cargar().then((x) => vivo && setD(x), (e) => vivo && setError(String(e.message || e)))
    return () => { vivo = false }
  }, [enabled, d])
  // celdas como cuadrados de 100 m, con los minutos de cada categoría (99 = más de 30) y la peor
  const geo = useMemo(() => {
    if (!d) return null
    const c = d.celda / 2, dLat = c / 111195
    return {
      type: 'FeatureCollection',
      features: d.celdas.map(([lo, la, ...ms]) => {
        const dLon = c / (111195 * Math.cos((la * Math.PI) / 180))
        const props = Object.fromEntries(d.categorias.map((k, i) => [k, ms[i] ?? 99]))
        props.peor = Math.max(...Object.values(props))
        return { type: 'Feature', properties: props, geometry: { type: 'Polygon', coordinates: [[[lo - dLon, la - dLat], [lo + dLon, la - dLat], [lo + dLon, la + dLat], [lo - dLon, la + dLat], [lo - dLon, la - dLat]]] } }
      }),
    }
  }, [d])
  return { datos: d, geo, error, cat, setCat }
}
