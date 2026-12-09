// Pestaña «Aire» (spec: docs/specs/calidad-aire.md, tarea 5): índice de la ciudad, estaciones de peor a mejor
// y evolución de las últimas 48 h del contaminante que manda.
import React, { useState } from 'react'
import { BANDAS, NOM_CONT } from '../shared/aire.js'

const COLS = ['NO2', 'O3', 'PM10', 'PM2.5']
const fecha = (t) => `${t.slice(11)} del ${t.slice(8, 10)}/${t.slice(5, 7)}`

function Serie({ serie, cont }) {
  if (!serie?.length) return null
  const W = 320, H = 90, P = 4
  const vs = serie.map(([, v]) => v), max = Math.max(...vs, 1)
  const x = (i) => P + (i / Math.max(1, serie.length - 1)) * (W - 2 * P)
  const y = (v) => H - P - (v / max) * (H - 2 * P)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="aire-serie" role="img" aria-label={`Evolución de ${NOM_CONT[cont]} en 48 h`}>
      <polyline fill="none" stroke="currentColor" strokeWidth="2" points={serie.map(([, v], i) => `${x(i)},${y(v)}`).join(' ')} />
      <text x={P} y={12} className="aire-ax">{Math.round(max)} µg/m³</text>
      <text x={P} y={H - 6} className="aire-ax">{fecha(serie[0][0])}</text>
      <text x={W - P} y={H - 6} className="aire-ax" textAnchor="end">{fecha(serie.at(-1)[0])}</text>
    </svg>
  )
}

export default function AirePanel({ aire, onFocus }) {
  const [sel, setSel] = useState(null)
  const { estaciones, peor, t, horasRetraso, status, error } = aire
  const e = estaciones.find((x) => x.estacion === sel) || peor

  return (
    <div className="panel-body aire">
      <h2>Calidad del aire</h2>
      <p className="muted">Medidas reales de las estaciones de la red de vigilancia de la Generalitat (XVPCA) en Barcelona, con el índice europeo de calidad del aire (EAQI). Las partículas, en media de 24 h.</p>

      {status === 'idle' || (!estaciones.length && !error) ? <div className="calm">Cargando las estaciones…</div> : null}
      {error && !estaciones.length && <p className="err">No se han podido leer los datos de la Generalitat ({error}).</p>}

      {peor && (
        <>
          <div className="aire-ciudad" style={{ borderColor: BANDAS[peor.banda].color }}>
            <i style={{ background: BANDAS[peor.banda].color }} />
            <div>
              <b>{BANDAS[peor.banda].nom}</b>
              <small>Peor estación: {peor.estacion} · manda el {NOM_CONT[peor.manda]}</small>
            </div>
          </div>
          <p className={horasRetraso > 3 ? 'aire-retraso' : 'muted'}>
            Dato de las {fecha(t)}.{horasRetraso > 3 && ` Tiene ${horasRetraso} h: la Generalitat publica las medidas con uno o dos días de retraso.`}
          </p>

          <table className="aire-tab">
            <thead><tr><th>Estación</th>{COLS.map((c) => <th key={c}>{NOM_CONT[c]}</th>)}</tr></thead>
            <tbody>
              {estaciones.map((x) => (
                <tr key={x.estacion} className={x === e ? 'sel' : ''} onClick={() => { setSel(x.estacion); onFocus?.({ lon: x.lon, lat: x.lat, zoom: 14.5, t: Date.now() }) }}>
                  <td><i className="aire-dot" style={{ background: BANDAS[x.banda].color }} />{x.estacion}<small> · {x.tipo}</small></td>
                  {COLS.map((c) => {
                    const v = x.valores[c]
                    return <td key={c} className="num" style={v ? { background: `${BANDAS[v.banda].color}55` } : undefined} title={v ? BANDAS[v.banda].nom : 'esta estación no lo mide'}>{v ? Math.round(v.valor) : '–'}</td>
                  })}
                </tr>
              ))}
            </tbody>
          </table>

          {e && (
            <>
              <h3>{e.estacion}: {NOM_CONT[e.manda]} en las últimas 48 h</h3>
              <Serie serie={e.serie[e.manda]} cont={e.manda} />
            </>
          )}

          <div className="aire-ley">{BANDAS.map((b) => <span key={b.nom}><i style={{ background: b.color }} />{b.nom}</span>)}</div>
          <p className="note">µg/m³. Fuente: XVPCA, Generalitat de Catalunya (datos abiertos, dataset tasf-thgu). Índice europeo de calidad del aire de la Agencia Europea de Medio Ambiente. Avisos: estación en «Desfavorable» o peor, NO₂ por encima de 200 µg/m³ en una hora (valor límite) y O₃ por encima de 180 µg/m³ (umbral de información).</p>
        </>
      )}
    </div>
  )
}
