// Panel «Exportar entorno 3D» del mapa: elige una zona cuadrada (centrada en el mapa), capas, formato y origen
// de coordenadas, y descarga edificios, relieve, calles y árboles en DXF, OBJ o STL. Alternativa a Cadmapper.
import React, { useEffect, useState } from 'react'
import { aDXF, aOBJ, aSTL } from '../shared/entorno.js'
import { ATRIBUCION, LADO_MAX, datosEntorno } from './entornoDatos.js'

const LADOS = [250, 500, 1000, 1500, 2000]
const FORMATOS = { dxf: 'DXF · AutoCAD, Rhino', obj: 'OBJ · Blender, Rhino, SketchUp', stl: 'STL · impresión 3D' }
const SRC = 'exportar-zona'

// cuadrado de lado (m) alrededor de un lon/lat, como GeoJSON para dibujarlo en el mapa
const cuadrado = (lon, lat, lado) => {
  const dLat = lado / 2 / 111320, dLon = lado / 2 / (111320 * Math.cos((lat * Math.PI) / 180))
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[lon - dLon, lat - dLat], [lon + dLon, lat - dLat], [lon + dLon, lat + dLat], [lon - dLon, lat + dLat], [lon - dLon, lat - dLat]]] } }
}

export default function ExportarEntorno({ map, onClose }) {
  const [lado, setLado] = useState(1000)
  const [capas, setCapas] = useState({ edificios: true, terreno: true, calles: true, arboles: true })
  const [formato, setFormato] = useState('dxf')
  const [origen, setOrigen] = useState('local')
  const [centro, setCentro] = useState(() => { const c = map.getCenter(); return [c.lng, c.lat] })
  const [estado, setEstado] = useState(null)
  const [hecho, setHecho] = useState(null)
  const ocupado = estado && !estado.startsWith('Error')

  // rectángulo de la zona: sigue al centro del mapa
  useEffect(() => {
    const dibujar = () => {
      const c = map.getCenter()
      setCentro([c.lng, c.lat])
      const g = cuadrado(c.lng, c.lat, lado)
      if (map.getSource(SRC)) map.getSource(SRC).setData(g)
      else {
        map.addSource(SRC, { type: 'geojson', data: g })
        map.addLayer({ id: SRC + '-fill', type: 'fill', source: SRC, paint: { 'fill-color': '#184f95', 'fill-opacity': 0.08 } })
        map.addLayer({ id: SRC + '-line', type: 'line', source: SRC, paint: { 'line-color': '#184f95', 'line-width': 2.5, 'line-dasharray': [2, 1.5] } })
      }
    }
    dibujar()
    map.on('move', dibujar)
    return () => { map.off('move', dibujar) }
  }, [map, lado])
  // al cerrar, quitar el rectángulo (si el mapa ya se ha destruido al cambiar de vista, no hay nada que quitar)
  useEffect(() => () => {
    if (!map.style) return
    for (const id of [SRC + '-line', SRC + '-fill']) if (map.getLayer(id)) map.removeLayer(id)
    if (map.getSource(SRC)) map.removeSource(SRC)
  }, [map])
  // encuadrar la zona al cambiar el tamaño
  useEffect(() => {
    const g = cuadrado(...centro, lado).geometry.coordinates[0]
    map.fitBounds([g[0], g[2]], { padding: 80, duration: 600, maxZoom: 17.5 })
  }, [lado]) // eslint-disable-line react-hooks/exhaustive-deps

  const descargar = async () => {
    setHecho(null)
    try {
      const d = await datosEntorno({ lon: centro[0], lat: centro[1], lado }, capas, origen, setEstado)
      setEstado('Generando el fichero')
      const nota = `${ATRIBUCION} · Coordenadas: ${origen === 'utm' ? 'UTM 31N ETRS89 (EPSG:25831)' : `locales, origen en la esquina SO = UTM 31N ${d.esquina.map((v) => v.toFixed(1)).join(', ')}`}`
      const mallas = d.mallas
      const datos = formato === 'dxf' ? aDXF(mallas, d.lineas, { atribucion: nota }) : formato === 'obj' ? aOBJ(mallas, d.lineas, { atribucion: nota }) : aSTL(mallas, { cabecera: 'Entorno 3D BCN - OSM ODbL, ICGC CC BY 4.0' })
      const blob = new Blob([datos], { type: formato === 'stl' ? 'model/stl' : 'text/plain' })
      const nombre = `entorno-bcn-${centro[1].toFixed(4)}N-${centro[0].toFixed(4)}E-${lado}m.${formato}`
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = nombre
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
      setHecho({ ...d.stats, nombre, mb: blob.size / 1e6 })
      setEstado(null)
    } catch (e) {
      setEstado(`Error: ${e?.message || e}`)
    }
  }

  return (
    <div className="exp-panel">
      <div className="exp-head"><b>Exportar entorno 3D</b><button className="exp-x" onClick={onClose} aria-label="Cerrar">×</button></div>
      <p className="exp-mut">Mueve el mapa para centrar la zona. Edificios con su altura de OpenStreetMap sobre el relieve del ICGC, calles y árboles del inventario municipal.</p>
      <label className="exp-f">Tamaño de la zona
        <select value={lado} onChange={(e) => setLado(Number(e.target.value))}>{LADOS.map((l) => <option key={l} value={l}>{l >= 1000 ? `${l / 1000} km` : `${l} m`} × {l >= 1000 ? `${l / 1000} km` : `${l} m`}{l === LADO_MAX ? ' (4 km²)' : ''}</option>)}</select>
      </label>
      <fieldset className="exp-capas">
        {[['edificios', 'Edificios'], ['terreno', 'Relieve'], ['calles', 'Calles'], ['arboles', 'Árboles']].map(([k, n]) => (
          <label key={k}><input type="checkbox" checked={capas[k]} disabled={formato === 'stl' && k === 'calles'} onChange={() => setCapas((c) => ({ ...c, [k]: !c[k] }))} />{n}</label>
        ))}
      </fieldset>
      <label className="exp-f">Formato<select value={formato} onChange={(e) => setFormato(e.target.value)}>{Object.entries(FORMATOS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
      <label className="exp-f">Coordenadas<select value={origen} onChange={(e) => setOrigen(e.target.value)}><option value="local">Locales (m, esquina SO = 0,0)</option><option value="utm">UTM 31N ETRS89 (EPSG:25831)</option></select></label>
      {formato === 'stl' && <p className="exp-mut">El STL solo lleva mallas: las calles, que son líneas, no se incluyen.</p>}
      <button className="exp-go" disabled={ocupado || !Object.values(capas).some(Boolean)} onClick={descargar}>{ocupado ? estado : `Descargar ${formato.toUpperCase()}`}</button>
      {estado?.startsWith('Error') && <p className="exp-err">{estado}</p>}
      {hecho && <p className="exp-ok">✓ {hecho.nombre} · {hecho.mb.toFixed(1).replace('.', ',')} MB · {hecho.edificios.toLocaleString('es')} edificios, {hecho.calles.toLocaleString('es')} tramos de calle, {hecho.arboles.toLocaleString('es')} árboles, {hecho.triangulos.toLocaleString('es')} triángulos</p>}
      <p className="exp-mut">Centro {centro[1].toFixed(5)}, {centro[0].toFixed(5)} · © OpenStreetMap (ODbL), ICGC (CC BY 4.0), Open Data BCN. La altura de los árboles es ilustrativa.</p>
    </div>
  )
}
