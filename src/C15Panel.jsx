// Pestaña «15 min» (spec: docs/specs/ciudad-15-minutos.md, tarea 5): % de cada distrito con lo básico a 15 min
// a pie y selector de la categoría con la que se colorea el mapa.
import React from 'react'
import { CATEGORIAS15, NOM15 } from '../shared/ciudad15.js'
import { ESCALA15 } from './useC15.js'

const fmt = (v) => String(v).replace('.', ',')

export default function C15Panel({ c15, enabled, onEnable }) {
  const d = c15.datos
  return (
    <div className="panel-body c15">
      <h2>Ciudad de 15 minutos</h2>
      <p className="muted">¿Tienes a 15 minutos a pie un colegio, un centro de salud, dónde comprar, un parque y una biblioteca? Calculado para cada celda de 100 m de la ciudad con los servicios de OpenStreetMap.</p>
      {!enabled && <button className="btn" onClick={onEnable}>Ver en el mapa</button>}
      {c15.error && <p className="err">No se han podido cargar los datos ({c15.error}).</p>}
      {!d && !c15.error && <div className="calm">Cargando…</div>}
      {d && (
        <>
          <div className="c15-tot">
            <div><b>{fmt(d.pct15)} %</b><small>de la ciudad lo tiene todo a 15 min</small></div>
            <div><b>{Object.values(d.servicios).reduce((a, b) => a + b, 0).toLocaleString('es-ES')}</b><small>servicios de OpenStreetMap</small></div>
          </div>

          <div className="c15-cats" role="radiogroup" aria-label="Categoría del mapa">
            {['peor', ...CATEGORIAS15].map((k) => (
              <button key={k} className={c15.cat === k ? 'on' : ''} onClick={() => { c15.setCat(k); if (!enabled) onEnable() }} role="radio" aria-checked={c15.cat === k}>
                {k === 'peor' ? 'Todo (la peor)' : NOM15[k]}{k !== 'peor' && <small> {d.servicios[k]}</small>}
              </button>
            ))}
          </div>
          <div className="c15-ley">{ESCALA15.map(([t, c], i) => <span key={t}><i style={{ background: c }} />{t === Infinity ? '> 30' : `${i ? ESCALA15[i - 1][0] + 1 : 0}–${t}`}</span>)}<span>min</span></div>

          <h3>Por distrito</h3>
          <table className="c15-tab">
            <thead><tr><th>Distrito</th><th>Todo a 15 min</th><th>Lo que más falla</th></tr></thead>
            <tbody>
              {d.distritos.map((x) => (
                <tr key={x.nombre}>
                  <td>{x.nombre}</td>
                  <td><span className="c15-bar"><i style={{ width: `${x.pct15}%` }} /></span>{fmt(x.pct15)} %</td>
                  <td>{x.pct15 < 100 ? `${NOM15[x.falla]} (${fmt(x.pctCat[x.falla])} %)` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="note">Minutos a pie en línea recta × 1,3 de rodeo, a 4,8 km/h. El % es de superficie, no de vecinos: Montjuïc, Collserola y la Zona Franca bajan mucho la nota de sus distritos. Las farmacias no cuentan como salud. Fuente: OpenStreetMap (ODbL), datos del {d.fecha.split('-').reverse().join('/')}.</p>
        </>
      )}
    </div>
  )
}
