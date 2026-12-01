// Descarga y decodificación de teselas z14: OSM vectorial (OpenFreeMap) y relieve (ICGC 5 m, con AWS Terrarium
// de respaldo). Sin DOM: lo usan el worker de la escena 3D y la exportación del entorno en el hilo principal.
import { VectorTile } from '@mapbox/vector-tile'
import Pbf from 'pbf'
import { fill, OSM_TILEJSON, DEM_SOURCES } from './tileMath.js'

export const EXT = 4096
let tilesTpl = null
const vecCache = new Map() // clave -> capas parseadas (LRU sencillo)

async function osmTemplate() {
  if (tilesTpl) return tilesTpl
  const j = await (await fetch(OSM_TILEJSON)).json()
  tilesTpl = j.tiles[0]
  return tilesTpl
}

export async function fetchVector(z, x, y) {
  const key = `${z}/${x}/${y}`
  if (vecCache.has(key)) return vecCache.get(key)
  const r = await fetch(fill(await osmTemplate(), z, x, y))
  if (!r.ok) throw new Error(`OSM ${r.status}`)
  const vt = new VectorTile(new Pbf(await r.arrayBuffer()))
  const out = {}
  for (const name of ['building', 'transportation', 'water', 'park', 'landcover', 'landuse']) {
    const l = vt.layers[name]
    if (!l) continue
    const feats = []
    for (let i = 0; i < l.length; i++) {
      const f = l.feature(i)
      feats.push({ type: f.type, props: f.properties, geom: f.loadGeometry() })
    }
    out[name] = feats
  }
  vecCache.set(key, out)
  if (vecCache.size > 80) vecCache.delete(vecCache.keys().next().value)
  return out
}

async function decodePng(url) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${r.status}`)
  const bmp = await createImageBitmap(await r.blob())
  const c = new OffscreenCanvas(bmp.width, bmp.height)
  const ctx = c.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(bmp, 0, 0)
  bmp.close()
  return ctx.getImageData(0, 0, c.width, c.height)
}

// Devuelve rejilla de alturas (m) 257×257 de la tesela, o null
export async function fetchDem(z, x, y) {
  for (const src of [DEM_SOURCES.icgc, DEM_SOURCES.terrarium]) {
    try {
      const img = await decodePng(fill(src.url, z, x, y))
      const W = img.width
      const H = img.height
      const h = new Float32Array(W * H)
      const d = img.data
      for (let i = 0; i < W * H; i++) {
        const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2]
        h[i] = src.enc === 'mapbox' ? -10000 + (R * 65536 + G * 256 + B) * 0.1 : R * 256 + G + B / 256 - 32768
        if (!(h[i] > -50 && h[i] < 3000)) h[i] = 0 // sin dato (mar) o valores raros
        if (h[i] < 0) h[i] = 0 // el mar queda a cota 0
      }
      return { h, W, H, src: src.label }
    } catch {
      /* probar la siguiente fuente */
    }
  }
  return null
}


const signedArea = (r) => {
  let s = 0
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j].x - r[i].x) * (r[i].y + r[j].y)
  return s
}

// anillos MVT -> polígonos [exterior, ...huecos]
export function polygons(geom) {
  const polys = []
  let cur = null
  for (const ring of geom) {
    const r = ring.slice(0, ring.length - 1 > 2 && ring[0].x === ring[ring.length - 1].x && ring[0].y === ring[ring.length - 1].y ? -1 : undefined)
    const a = signedArea(r)
    if (a === 0) continue
    if (a > 0 || !cur) {
      cur = [r]
      polys.push(cur)
    } else cur.push(r)
  }
  return polys
}

