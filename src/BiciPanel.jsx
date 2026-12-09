// Panel «Bici»: red de carriles bici por tipo y huecos de la red por distrito (spec: docs/specs/carril-bici.md, tareas 2 y 4)
import React from 'react'
import { COLOR_TIPO, NOM_TIPO } from './useBici.js'

const n = (x, d = 1) => Number(x || 0).toLocaleString('es-ES', { maximumFractionDigits: d })

export default function BiciPanel({ bici, enabled, onEnable }) {
  const { red, cob, error, lejos, setLejos } = bici
  const filas = cob ? [...cob.distritos].sort((a, b) => b.pctLejos - a.pctLejos) : []
  const kmDistritos = filas.reduce((s, d) => s + d.km, 0)

  return (
    <div className="panel-body bici">
      <h2>Carriles bici</h2>
      <p className="muted">La red real de carriles bici de Barcelona y qué zonas quedan a más de {cob?.umbral ?? 300} m de un carril. Haz clic en un tramo del mapa para ver su nombre y su longitud.</p>

      {!enabled && <div className="res-mode">La capa de carriles bici está apagada. <button className="btn primary" onClick={onEnable}>Mostrar en el mapa</button></div>}
      {error && <p className="err">No se han podido cargar los datos ({error}). Genéralos con scripts/build-carril-bici.mjs.</p>}
      {!red && !error && <div className="calm">Cargando la red…</div>}

      {red && (
        <>
          <div className="bici-tot">
            <div><b>{n(red.km.total)} km</b><small>de red · {red.tramos.length} tramos</small></div>
            {['bidireccional', 'unidireccional'].map((t) => (
              <div key={t}><i className="bici-sw" style={{ background: COLOR_TIPO[t] }} /><b>{n(red.km[t])} km</b><small>{NOM_TIPO[t].toLowerCase()}</small></div>
            ))}
          </div>

          <h3>Huecos de la red por distrito</h3>
          <p className="muted">Superficie de cada distrito a más de {cob.umbral} m de un carril, en celdas de {cob.celda} m. De peor a mejor.</p>
          <table className="bici-tab">
            <thead><tr><th>Distrito</th><th>km</th><th>Lejos de un carril</th></tr></thead>
            <tbody>
              {filas.map((d) => (
                <tr key={d.nombre}>
                  <td>{d.nombre}</td>
                  <td className="num">{n(d.km)}</td>
                  <td><div className="bici-bar"><span style={{ width: `${d.pctLejos}%` }} /></div><span className="num">{n(d.pctLejos)} %</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">En los distritos hay {n(kmDistritos)} km; el resto de la red ({n(red.km.total - kmDistritos)} km) queda fuera de sus límites, en la playa o en municipios vecinos.</p>
          <button className={`btn ${lejos ? '' : 'primary'}`} disabled={!enabled} onClick={() => setLejos(!lejos)}>
            {lejos ? 'Ocultar las zonas lejos de un carril' : `Pintar en el mapa las zonas a más de ${cob.umbral} m`}
          </button>
          <p className="note">Fuente: {red.fuente}, descargado el {red.fecha}. No incluye calles 30 ni zonas de prioridad invertida. En Montjuïc, Collserola y la Zona Franca buena parte de lo «lejos» es parque, montaña o suelo industrial.</p>
        </>
      )}
    </div>
  )
}
