// Agente vigilante (spec: docs/specs/agente-vigilante.md)
import { describe, expect, it } from 'vitest'
import { COMPROBACIONES, decidirAvisos, marca, puedeFusionar, validarDatos } from '../shared/vigilancia.js'

const AHORA = Date.parse('2026-12-30T12:00:00Z')
const revisa = (id, dato, ahora = AHORA) => COMPROBACIONES.find((c) => c.id === id).valida(dato, ahora)

describe('comprobaciones', () => {
  it('los identificadores no se repiten', () => {
    expect(new Set(COMPROBACIONES.map((c) => c.id)).size).toBe(COMPROBACIONES.length)
  })
  it('una página ajena servida con 200 no cuela', () => {
    expect(revisa('cde', '<title>CDE · Entorno común de datos (ISO 19650)</title>')).toBeNull()
    expect(revisa('cde', '<title>Gemelo digital de Barcelona</title>')).toMatch(/título/)
  })
  it('el histórico avisa si D1 está apagada, vacía o parada', () => {
    const min = Math.floor(AHORA / 60000)
    expect(revisa('historico', { enabled: true, rows: [{ minute: min - 200 }, { minute: min - 1 }] })).toBeNull()
    expect(revisa('historico', { enabled: false, rows: [] })).toMatch(/D1/)
    expect(revisa('historico', { enabled: true, rows: [] })).toMatch(/vacía/)
    expect(revisa('historico', { enabled: true, rows: [{ minute: min - 180 }] })).toMatch(/3 h/)
  })
  it('sin trenes de madrugada es normal; a mediodía no', () => {
    const noche = Date.parse('2026-12-30T02:00:00Z')
    expect(revisa('rodalies', { ts: noche, trains: [] }, noche)).toBeNull()
    expect(revisa('rodalies', { ts: AHORA, trains: [] })).toMatch(/trenes/)
    expect(revisa('rodalies', { ts: AHORA - 3600e3 * 2, trains: [{}] })).toMatch(/parado/)
  })
  it('el aire admite su retraso normal y avisa pasados 4 días', () => {
    expect(revisa('aire', [{ max_data: '2026-12-28T00:00:00.000' }])).toBeNull()
    expect(revisa('aire', [{ max_data: '2026-12-20T00:00:00.000' }])).toMatch(/10 días/)
    expect(revisa('aire', [{}])).toMatch(/fecha/)
  })
  it('los ficheros de datos caducan a los 21 días', () => {
    expect(revisa('datos-ciudad15', { fecha: '2026-12-15', celdas: [1] })).toBeNull()
    expect(revisa('datos-ciudad15', { fecha: '2026-11-30', celdas: [1] })).toMatch(/30 días/)
    expect(revisa('datos-bici', { fecha: '2026-11-01', tramos: [1] })).toBeNull()
    expect(revisa('datos-bici', { fecha: '2026-09-01', tramos: [1] })).toMatch(/publicar-carril-bici/)
    expect(revisa('datos-residus', { generat: '2026-12-29T10:00:00Z', punts: [1] })).toBeNull()
  })
  it('una respuesta sin la forma esperada da un motivo, no una excepción', () => {
    for (const c of COMPROBACIONES) for (const malo of [null, {}, [], '']) expect(typeof c.valida(malo, AHORA)).toBe('string')
  })
})

describe('decidirAvisos', () => {
  const issue = (number, id, autor = 'github-actions[bot]') => ({ number, body: `x\n${marca(id)}`, user: { login: autor } })
  it('abre lo nuevo, no repite lo abierto y cierra lo arreglado', () => {
    const r = decidirAvisos([{ id: 'web', ok: false }, { id: 'aire', ok: false }, { id: 'v16', ok: true }], [issue(1, 'aire'), issue(2, 'v16')])
    expect(r.abrir.map((x) => x.id)).toEqual(['web'])
    expect(r.cerrar.map((x) => x.number)).toEqual([2])
  })
  it('si los datos del carril bici están al día, cierra también el aviso de su actualización', () => {
    expect(decidirAvisos([{ id: 'datos-bici', ok: true }], [issue(1, 'actualizar-bici'), issue(3, 'actualizar-residus')]).cerrar.map((x) => x.number)).toEqual([1])
    expect(decidirAvisos([{ id: 'datos-bici', ok: false }], [issue(1, 'actualizar-bici')]).cerrar).toEqual([])
  })
  it('no cierra issues de otras personas ni de cosas que no se han mirado', () => {
    const r = decidirAvisos([{ id: 'v16', ok: true }], [issue(3, 'v16', 'otra'), issue(4, 'fusion-9'), { number: 5, body: null, user: null }])
    expect(r).toEqual({ abrir: [], cerrar: [] })
  })
})

describe('validarDatos', () => {
  const c15 = (n, celdas = 100) => ({ servicios: { educacion: n, salud: 50, compra: 50, verde: 50, cultura: 90 }, celdas: Array(celdas).fill([2, 41]), distritos: Array(10).fill({ pct15: 50 }), pct15: 60 })
  it('acepta cambios normales', () => expect(validarDatos('ciudad15', c15(100), c15(104))).toEqual([]))
  it('rechaza una respuesta a medias', () => expect(validarDatos('ciudad15', c15(100), c15(40)).join()).toMatch(/educacion.*100.*40/))
  it('rechaza subidas bruscas y distritos que faltan', () => {
    expect(validarDatos('ciudad15', c15(100), c15(200))).toHaveLength(1)
    expect(validarDatos('ciudad15', c15(100), { ...c15(100), distritos: [] }).join()).toMatch(/distritos/)
  })
  it('una pérdida pequeña en una lista corta no la bloquea', () => {
    const r = (v) => ({ punts: Array(100), puntsVerds: Array(v), puntsCritics: Array(255) })
    expect(validarDatos('residus', r(8), r(7))).toEqual([])
    expect(validarDatos('residus', r(34), r(0))).toHaveLength(1)
  })
  it('rechaza ficheros sin la forma esperada', () => expect(validarDatos('carril-bici', { tramos: Array(448), km: { total: 250 } }, {}).length).toBeGreaterThan(0))
})

describe('puedeFusionar', () => {
  const REPO = 'christianAbadSantos/bcn-digital-twin'
  const pr = (x = {}) => ({ draft: false, user: { login: 'christianAbadSantos' }, base: { ref: 'main' }, head: { ref: 'claude/issue-3', repo: { full_name: REPO } }, labels: [], ...x })
  const ok = (p, f = ['src/App.jsx']) => puedeFusionar(p, f, REPO)
  it('acepta un PR de un agente', () => expect(ok(pr()).ok).toBe(true))
  it('rechaza forks, otros autores, otras ramas, borradores y PR sin ficheros', () => {
    expect(ok(pr({ head: { ref: 'claude/x', repo: { full_name: 'otro/bcn-digital-twin' } } })).ok).toBe(false)
    expect(ok(pr({ head: { ref: 'claude/x', repo: null } })).ok).toBe(false)
    expect(ok(pr({ user: { login: 'otro' } })).ok).toBe(false)
    expect(ok(pr({ head: { ref: 'mi-rama', repo: { full_name: REPO } } })).ok).toBe(false)
    expect(ok(pr({ draft: true })).ok).toBe(false)
    expect(ok(pr(), []).ok).toBe(false)
  })
  it('deja para una persona lo que toca los frenos o las dependencias', () => {
    for (const f of ['.github/workflows/ci.yml', '.claude/skills/x.md', 'package.json', 'package-lock.json', 'shared/vigilancia.js', 'scripts/autofusion.mjs', 'tests/vigilancia.test.js', '.env', '.npmrc', 'fcc-residus-api/src/A/A.csproj']) {
      const r = ok(pr(), ['src/App.jsx', f])
      expect(r, f).toMatchObject({ ok: false, revisar: true })
    }
  })
})
