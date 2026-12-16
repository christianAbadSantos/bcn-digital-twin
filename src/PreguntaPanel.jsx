// Pestaña «Pregunta» (spec: docs/specs/pregunta-ia.md): preguntas en lenguaje natural sobre el estado del gemelo.
// El navegador resume lo que el gemelo sabe ahora (shared/pregunta.js) y /api/pregunta se lo pasa a un modelo abierto en Workers AI.
import React, { useEffect, useState } from 'react'
import { Show, SignInButton, useAuth } from '@clerk/react'

const EJEMPLOS = ['¿Cómo está el aire ahora y en qué estación es peor?', '¿Qué distrito está peor en la ciudad de 15 minutos y por qué?', '¿Dónde faltan más carriles bici?', '¿Hay alguna alerta que deba preocuparme?']

export default function PreguntaPanel({ contexto }) {
  const { getToken } = useAuth()
  const [enabled, setEnabled] = useState(null)
  const [q, setQ] = useState('')
  const [hilo, setHilo] = useState([]) // [{ q, a, error }]
  const [cargando, setCargando] = useState(false)

  useEffect(() => {
    fetch('/api/pregunta').then((r) => ((r.headers.get('content-type') || '').includes('json') ? r.json() : { enabled: false })).then((d) => setEnabled(Boolean(d.enabled)), () => setEnabled(false))
  }, [])

  const preguntar = async (texto) => {
    const pregunta = (texto ?? q).trim()
    if (!pregunta || cargando) return
    setCargando(true)
    setQ('')
    try {
      const token = await getToken()
      const r = await fetch('/api/pregunta', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ pregunta, contexto: contexto() }) })
      const d = await r.json().catch(() => ({ error: `Error ${r.status}` }))
      setHilo((h) => [...h, { q: pregunta, a: d.respuesta, error: d.error }])
    } catch (e) {
      setHilo((h) => [...h, { q: pregunta, error: String(e.message || e) }])
    } finally {
      setCargando(false)
    }
  }

  return (
    <div className="panel-body preg">
      <h2>Pregunta al gemelo</h2>
      <p className="muted">Pregunta en tu idioma. Un modelo de IA abierto contesta con los datos que el gemelo tiene ahora mismo: aire, alertas, bici, 15 minutos, sol y tiempo. Si un dato no está, te lo dice.</p>

      {enabled === false && <p className="err">El asistente no está activo en este despliegue (falta conectar Workers AI en Cloudflare).</p>}

      <Show when="signed-out">
        <p className="muted">Para no gastar la cuota desde fuera, hace falta iniciar sesión.</p>
        <SignInButton mode="modal"><button className="btn">Iniciar sesión</button></SignInButton>
      </Show>

      <Show when="signed-in">
        <div className="preg-hilo" aria-live="polite">
          {hilo.map((x, i) => (
            <div key={i}>
              <div className="preg-q">{x.q}</div>
              <div className={x.error ? 'preg-a err' : 'preg-a'}>{x.error || x.a}</div>
            </div>
          ))}
          {cargando && <div className="preg-a muted">Pensando…</div>}
        </div>
        {hilo.length === 0 && (
          <div className="preg-ej">
            {EJEMPLOS.map((e) => <button key={e} onClick={() => preguntar(e)} disabled={!enabled || cargando}>{e}</button>)}
          </div>
        )}
        <form className="preg-form" onSubmit={(e) => { e.preventDefault(); preguntar() }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={500} placeholder="¿Cómo está el aire en Gràcia?" disabled={!enabled} aria-label="Tu pregunta" />
          <button className="btn" disabled={!enabled || cargando || !q.trim()}>Preguntar</button>
        </form>
      </Show>
      <p className="note">Cada pregunta manda al servidor un resumen de los datos del gemelo (no datos personales) y lo contesta Llama 3.3 70B, un modelo abierto que corre en Cloudflare Workers AI, en la misma infraestructura que el gemelo. Las respuestas pueden equivocarse: comprueba en el mapa lo importante.</p>
    </div>
  )
}
