// Datos de la capa de carriles bici (spec: docs/specs/carril-bici.md), cargados bajo demanda:
// la red (public/data/carril-bici.json), los huecos por distrito (carril-bici-cobertura.json) y el grafo para las rutas.
// Se generan con scripts/build-carril-bici.mjs a partir de Open Data BCN.
import { useEffect, useMemo, useState } from 'react'
import { grafoCarriles } from '../shared/bici.js'

export const COLOR_TIPO = { bidireccional: '#0e9f6e', unidireccional: '#5fc28f', otro: '#8d97a8' }
export const NOM_TIPO = { bidireccional: 'Bidireccional', unidireccional: 'Unidireccional', otro: 'Otro' }

let cache = null
const cargar = () =>
  (cache ||= Promise.all(['/data/carril-bici.json', '/data/carril-bici-cobertura.json'].map((u) => fetch(u).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${u}: ${r.status}`)))))).catch((e) => {
    cache = null
    throw e
  }))

export function useBici(enabled) {
  const [d, setD] = useState(null)
  const [error, setError] = useState(null)
  const [lejos, setLejos] = useState(false) // pintar en el mapa las celdas a más de 300 m de un carril
  useEffect(() => {
    if (!enabled || d) return
    let vivo = true
    cargar().then(([red, cob]) => vivo && setD({ red, cob }), (e) => vivo && setError(String(e.message || e)))
    return () => { vivo = false }
  }, [enabled, d])
  const geo = useMemo(() => d && {
    type: 'FeatureCollection',
    features: d.red.tramos.map((t) => ({ type: 'Feature', properties: { nombre: t.nombre, tipo: t.tipo, m: t.m }, geometry: { type: 'LineString', coordinates: t.coords } })),
  }, [d])
  // celdas de 100 m lejos de la red, como cuadrados para el mapa
  const geoLejos = useMemo(() => {
    if (!d) return null
    const c = d.cob.celda / 2, dLat = c / 111195
    return {
      type: 'FeatureCollection',
      features: d.cob.celdasLejos.map(([lo, la]) => {
        const dLon = c / (111195 * Math.cos((la * Math.PI) / 180))
        return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[lo - dLon, la - dLat], [lo + dLon, la - dLat], [lo + dLon, la + dLat], [lo - dLon, la + dLat], [lo - dLon, la - dLat]]] } }
      }),
    }
  }, [d])
  const grafo = useMemo(() => (d ? grafoCarriles(d.red.tramos) : null), [d])
  return { red: d?.red || null, cob: d?.cob || null, geo, geoLejos, grafo, error, lejos, setLejos }
}
