// Pestaña «Escenarios» (spec: docs/specs/escenarios.md): intervenciones en el mapa y su efecto, antes y después,
// con los mismos modelos del gemelo (ciudad de 15 minutos, huecos de la red ciclista y ruta en bici).
import React from 'react'
import { NOM15 } from '../shared/ciudad15.js'

const fmt = (v, d = 1) => (v == null ? '–' : (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('es-ES'))
const signo = (v, d = 1) => (v > 0 ? `+${fmt(v, d)}` : fmt(v, d))

function Tarjeta({ titulo, antes, despues, unidad, mejor = 'sube', d = 1 }) {
  const delta = antes == null || despues == null ? null : despues - antes
  const bien = delta == null || Math.abs(delta) < 1e-9 ? '' : (delta > 0) === (mejor === 'sube') ? 'bien' : 'mal'
  return (
    <div className="esc-card">
      <small>{titulo}</small>
      <div className="esc-ad"><span>{fmt(antes, d)}{unidad}</span><i>→</i><b>{fmt(despues, d)}{unidad}</b></div>
      {delta != null && <span className={`esc-delta ${bien}`}>{Math.abs(delta) < 1e-9 ? 'sin cambio' : `${signo(delta, d)}${unidad}`}</span>}
    </div>
  )
}

export default function EscenarioPanel({ esc, setEsc, res, cargando, rutaNom }) {
  const herr = esc.tool
  const usar = (tool) => setEsc((e) => ({ ...e, tool: e.tool && JSON.stringify(e.tool) === JSON.stringify(tool) ? null : tool }))
  const quitar = (id) => setEsc((e) => ({ ...e, items: e.items.filter((x) => x.id !== id) }))

  return (
    <div className="panel-body esc">
      <h2>Escenarios: ¿y si…?</h2>
      <p className="muted">Pon un servicio o un carril bici nuevos en el mapa y mira qué cambia. El «después» se calcula con los mismos modelos que el «antes».</p>

      <h3>Añadir</h3>
      <div className="esc-tools">
        {Object.entries(NOM15).map(([k, n]) => (
          <button key={k} className={herr?.tipo === 'servicio' && herr.cat === k ? 'on' : ''} onClick={() => usar({ tipo: 'servicio', cat: k })}>
            + {k === 'salud' ? 'CAP' : k === 'educacion' ? 'Escuela' : k === 'compra' ? 'Mercado' : k === 'verde' ? 'Parque' : 'Biblioteca'}
          </button>
        ))}
        <button className={herr?.tipo === 'carril' ? 'on' : ''} onClick={() => usar({ tipo: 'carril' })}>+ Carril bici</button>
      </div>
      {herr && (
        <p className="esc-hint">
          {herr.tipo === 'carril' ? (herr.a ? 'Ahora pincha donde acaba el carril.' : 'Pincha en el mapa donde empieza el carril.') : `Pincha en el mapa donde quieres el nuevo servicio (${NOM15[herr.cat].toLowerCase()}).`}
          {' '}<button className="linkbtn" onClick={() => setEsc((e) => ({ ...e, tool: null }))}>Cancelar</button>
        </p>
      )}

      {esc.items.length > 0 && (
        <ul className="esc-list">
          {esc.items.map((x, i) => (
            <li key={x.id}>
              <span>{i + 1}. {x.tipo === 'carril' ? `Carril bici de ${fmt(x.m / 1000, 2)} km` : `Nuevo servicio: ${NOM15[x.cat].toLowerCase()}`}</span>
              <button className="linkbtn" onClick={() => quitar(x.id)} aria-label="Quitar">Quitar</button>
            </li>
          ))}
          <li><button className="linkbtn" onClick={() => setEsc({ items: [], tool: null })}>Borrar el escenario</button></li>
        </ul>
      )}

      {cargando && <div className="calm">Cargando los modelos…</div>}
      {!cargando && res && esc.items.length === 0 && <div className="calm">Aún no hay intervenciones. Elige una arriba.</div>}

      {!cargando && res && esc.items.length > 0 && (
        <>
          <h3>Antes y después</h3>
          <div className="esc-grid">
            <Tarjeta titulo="Ciudad con todo a 15 min" antes={res.c15.antes.pct15} despues={res.c15.despues.pct15} unidad=" %" />
            <Tarjeta titulo="Celdas que pasan a cumplir" antes={0} despues={res.c15.ganadas.length} unidad="" d={0} />
            <Tarjeta titulo="Superficie a > 300 m de un carril bici" antes={res.bici.antes} despues={res.bici.despues} unidad=" km²" mejor="baja" d={2} />
            {res.ruta && <Tarjeta titulo={`Bici ${rutaNom}`} antes={res.ruta.antes} despues={res.ruta.despues} unidad=" min" mejor="baja" />}
          </div>
          {res.c15.cambios.length > 0 && (
            <>
              <h3>Distritos que cambian (todo a 15 min)</h3>
              <table className="esc-tab">
                <tbody>
                  {res.c15.cambios.map((d) => (
                    <tr key={d.nombre}><td>{d.nombre}</td><td>{fmt(d.antes)} %</td><td>→</td><td><b>{fmt(d.despues)} %</b></td><td className="esc-delta bien">{signo(d.despues - d.antes)}</td></tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          <p className="note">15 minutos: a pie en línea recta × 1,3, servicios de OpenStreetMap. Carril bici: celdas de 100 m a más de 300 m de la red de Open Data BCN; un carril nuevo es un tramo recto. {res.ruta ? 'La ruta es la elegida en la pestaña Ruta.' : 'Elige una ruta A→B en la pestaña Ruta para ver también el tiempo en bici.'}</p>
        </>
      )}
    </div>
  )
}
