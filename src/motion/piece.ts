/* Données d'un produit pour la vidéo : nom, prix (avec promotion), caractéristiques courtes, photos et coloris.
   Indépendant du site : l'admin (intégration) et la page de rendu des prototypes (scripts/motion) remplissent `Source`. */
import type { FilmSpec } from './film'

export type Img = CanvasImageSource & { width: number; height: number }
/** Prix affiché : `now` payé, `was` ancien prix (promotion en cours seulement), `pct` réduction, `until` fin (AAAA-MM-JJ). */
export type VideoPrice = { now: number; was?: number | null; pct?: number | null; until?: string | null }
export type Source = {
  name: string
  price: VideoPrice | null
  /** 3 ou 4 caractéristiques courtes (« 4K à 60 Hz », « Plug & Play »…). */
  specs: string[]
  /** URL des photos, dans l'ordre de la fiche. */
  photos: string[]
  colors?: { name: string; hex: string }[]
}
export type Box = { x: number; y: number; w: number; h: number }
export type Photo = {
  key: string
  /** Fond uni (bords réguliers) : le produit peut être posé sur la page ; sinon photo en carte encadrée. */
  plain: boolean
  bg: string
  /** Produit dans la photo (fractions) si le fond est uni. */
  box: Box | null
  /** Masque grossier du produit (mw × mh, 1 = pixel du produit) si le fond est uni : sert à poser les cotes sur le produit. */
  mask?: { w: number; h: number; on: Uint8Array }
}
export type Product = { name: string; price: VideoPrice | null; specs: string[]; photos: Photo[]; colors: { name: string; hex: string }[] }
export type Kit = { p: Product; img: Record<string, Img> }

export type StyleId = 'T1' | 'T2' | 'T3' | 'T4' | 'T5'
export type Style = { id: StyleId; title: string; blurb: string; dur: number; build(k: Kit): FilmSpec }

const NB = '\u202f' // espace fine insécable, comme le site (Intl fr-FR)
export const priceText = (n: number) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Math.round(n)).replace(/\s/g, NB) + `${NB}F${NB}CFA`
/** Textes du prix : actuel, ancien (promotion), badge « −10 % », fin de promotion. Jamais de faux prix barré. */
export function priceParts(v: VideoPrice | null) {
  if (!v) return null
  const promo = v.was != null && v.was > v.now
  const pct = promo ? (v.pct && v.pct >= 1 ? v.pct : Math.round((1 - v.now / v.was!) * 100)) : 0
  const until = promo && v.until ? new Date(v.until + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' }) : ''
  return { now: priceText(v.now), was: promo ? priceText(v.was!) : '', pct: promo && pct >= 1 ? `−${pct}${NB}%` : '', until: until ? `Jusqu’au ${until}` : '' }
}

const hex2 = (n: number) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0')
export const luma = (hex: string) => { const n = parseInt(hex.slice(1), 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255 }

/** Analyse une photo réduite : fond uni (bords réguliers), couleur du fond, boîte du produit (pixels ≠ fond). */
export function analyse(im: Img): { plain: boolean; bg: string; box: Box | null; mask?: Photo['mask'] } {
  const w = 80, h = Math.max(20, Math.round(80 * im.height / im.width)), c = document.createElement('canvas'); c.width = w; c.height = h
  const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(im, 0, 0, w, h)
  const d = x.getImageData(0, 0, w, h).data, px = (i: number, j: number) => (j * w + i) * 4
  const edge: number[] = []
  for (let i = 0; i < w; i++) edge.push(px(i, 0), px(i, 1), px(i, h - 1), px(i, h - 2))
  for (let j = 2; j < h - 2; j++) edge.push(px(0, j), px(1, j), px(w - 1, j), px(w - 2, j))
  // Fond clair et uni : au moins 75 % des pixels du bord sont presque blancs (le produit peut toucher le bord par endroits,
  // un bras de micro par exemple). La couleur du fond est la moyenne de ces pixels-là.
  const light = edge.filter(o => d[o] > 222 && d[o + 1] > 222 && d[o + 2] > 222)
  const ref = light.length ? light : edge
  const mean = [0, 1, 2].map(k => ref.reduce((s, o) => s + d[o + k], 0) / ref.length)
  const bg = '#' + mean.map(hex2).join(''), plain = light.length / edge.length >= .75
  if (!plain) return { plain, bg, box: null }
  let x0 = w, y0 = h, x1 = -1, y1 = -1
  const on = new Uint8Array(w * h)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const o = px(i, j); if (Math.abs(d[o] - mean[0]) + Math.abs(d[o + 1] - mean[1]) + Math.abs(d[o + 2] - mean[2]) > 36) { on[j * w + i] = 1; x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, j); y1 = Math.max(y1, j) }
  }
  return { plain, bg, box: x1 < 0 ? null : { x: x0 / w, y: y0 / h, w: (x1 - x0 + 1) / w, h: (y1 - y0 + 1) / h }, mask: { w, h, on } }
}

/** Photo « héros » : la première à fond uni (le produit seul), sinon la première. */
export const hero = (p: Product) => p.photos.find(f => f.plain && f.box) ?? p.photos[0]
/** Photos de mise en scène (fond non uni), pour les cartes ; à défaut toutes les photos. */
export const scenes = (p: Product) => { const s = p.photos.filter(f => f !== hero(p)); return s.length ? s : p.photos }

/** Point du produit le plus proche de (fx, fy) (fractions de la photo), à au moins 2 pixels du bord du produit. */
export function onProduct(ph: Photo, fx: number, fy: number): [number, number] {
  const m = ph.mask; if (!m) return [fx, fy]
  const solid = (i: number, j: number) => {
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const x = i + di, y = j + dj
      if (x < 0 || y < 0 || x >= m.w || y >= m.h || !m.on[y * m.w + x]) return false
    }
    return true
  }
  let best: [number, number] = [fx, fy], bd = Infinity
  for (let j = 0; j < m.h; j++) for (let i = 0; i < m.w; i++) {
    if (!solid(i, j)) continue
    const x = (i + .5) / m.w, y = (j + .5) / m.h, d = (x - fx) ** 2 + (y - fy) ** 2
    if (d < bd) { bd = d; best = [x, y] }
  }
  return best
}
