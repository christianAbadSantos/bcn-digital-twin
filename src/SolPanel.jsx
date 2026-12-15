// Pestaña «Sol» (spec: docs/specs/sol-sombra.md, tarea 5): día y hora, posición del sol, % de calle a la sombra
// en la zona que se ve y curva del día, con la temperatura real de ahora.
import React from 'react'
import { salidaPuesta } from '../shared/sol.js'

const LAT = 41.39, LON = 2.17
const hm = (d) => d ? d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : '–'
const RUMBO = ['norte', 'noreste', 'este', 'sureste', 'sur', 'suroeste', 'oeste', 'noroeste']
const rumbo = (az) => RUMBO[Math.round(az / 45) % 8]

function Curva({ curva, ahora }) {
  if (!curva?.length) return null
  const W = 320, H = 100, P = 6
  const t0 = curva[0].t, t1 = curva.at(-1).t
  const x = (t) => P + ((t - t0) / Math.max(1, t1 - t0)) * (W - 2 * P)
  const y = (v) => H - 16 - (v / 100) * (H - 26)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="sol-curva" role="img" aria-label="Porcentaje de calle a la sombra a lo largo del día">
      <line x1={P} x2={W - P} y1={y(50)} y2={y(50)} className="sol-g" />
      <polyline fill="none" stroke="currentColor" strokeWidth="2" points={curva.filter((c) => c.pct != null).map((c) => `${x(c.t)},${y(c.pct)}`).join(' ')} />
      {ahora >= t0 && ahora <= t1 && <line x1={x(ahora)} x2={x(ahora)} y1={6} y2={H - 16} stroke="#d97706" strokeWidth="1.5" />}
      <text x={P} y={10} className="sol-ax">100 %</text>
      <text x={P} y={H - 3} className="sol-ax">{hm(new Date(t0))}</text>
      <text x={W - P} y={H - 3} className="sol-ax" textAnchor="end">{hm(new Date(t1))}</text>
    </svg>
  )
}

export default function SolPanel({ sol, setSol, info, enabled, onEnable, temp }) {
  const dia = new Date(`${sol.dia}T12:00`)
  const { salida, puesta } = salidaPuesta(dia, LAT, LON)
  const t = new Date(`${sol.dia}T00:00`).getTime() + sol.min * 60e3
  const s = info?.sol
  const luz = salida && puesta ? (puesta - salida) / 3600e3 : 0
  const fija = (min) => setSol((x) => ({ ...x, min }))

  return (
    <div className="panel-body sol">
      <h2>Sol y sombra</h2>
      <p className="muted">Dónde da el sol a cada hora: la sombra de cada edificio sale de su altura (OpenStreetMap) y de la posición del sol, calculada en el navegador.</p>
      {!enabled && <button className="btn" onClick={onEnable}>Ver las sombras en el mapa</button>}

      <div className="sol-ctl">
        <label>Día <input type="date" value={sol.dia} onChange={(e) => e.target.value && setSol((x) => ({ ...x, dia: e.target.value }))} /></label>
        <span className="sol-rap">
          <button onClick={() => setSol((x) => ({ ...x, dia: `${new Date().getFullYear()}-06-21` }))}>21 jun</button>
          <button onClick={() => setSol((x) => ({ ...x, dia: `${new Date().getFullYear()}-12-21` }))}>21 dic</button>
          <button onClick={() => { const n = new Date(); setSol({ dia: n.toLocaleDateString('sv-SE'), min: n.getHours() * 60 + n.getMinutes() }) }}>Ahora</button>
        </span>
      </div>
      <label className="sol-hora">
        <b>{String(Math.floor(sol.min / 60)).padStart(2, '0')}:{String(sol.min % 60).padStart(2, '0')}</b>
        <input type="range" min={0} max={1439} step={10} value={sol.min} onChange={(e) => fija(Number(e.target.value))} aria-label="Hora del día" />
      </label>

      <div className="sol-tot">
        <div><b>{s ? (s.altura > 0 ? `${Math.round(s.altura)}°` : 'de noche') : '–'}</b><small>altura del sol</small></div>
        <div><b>{s && s.altura > 0 ? rumbo(s.acimut) : '–'}</b><small>{s && s.altura > 0 ? `viene del ${Math.round(s.acimut)}°` : 'dirección'}</small></div>
        <div><b>{hm(salida)} – {hm(puesta)}</b><small>{luz.toFixed(1).replace('.', ',')} h de luz</small></div>
      </div>

      {enabled && (
        info?.zoomOk === false ? <p className="muted">Acércate un poco más (zoom de barrio) para calcular las sombras.</p>
          : info?.pct != null ? <div className="sol-pct"><b>{String(info.pct).replace('.', ',')} %</b> de la calle que ves está a la sombra a esta hora <small>({info.edificios} edificios)</small></div>
          : s && s.altura <= 0 ? <p className="muted">El sol está bajo el horizonte.</p> : null
      )}

      {enabled && info?.curva?.length > 0 && (
        <>
          <h3>Calle a la sombra a lo largo del día</h3>
          <Curva curva={info.curva} ahora={t} />
        </>
      )}

      {temp != null && (
        <p className={temp >= 30 ? 'sol-calor' : 'muted'}>
          Ahora hace {temp} °C en Barcelona (Open-Meteo).{temp >= 30 && ' Calor: busca la acera a la sombra y evita las horas centrales.'}
        </p>
      )}
      <p className="note">Solo cuentan los edificios: los árboles y el relieve también dan sombra y aquí no salen. Las alturas son las de OpenStreetMap (si falta, 8 m). El % se mide en una rejilla sobre lo que se ve en el mapa, sin contar el interior de los edificios.</p>
    </div>
  )
}
