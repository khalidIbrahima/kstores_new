/* Outils de dessin 2D du moteur motion (repris de maison-kodda src/motion/draw.ts, couleurs et polices de KapitalStores) :
   photos cadrées, textes (interlettrage manuel, portable), logo, prix, grain et vignette. Aucun état global. */
import { clamp, ease, hash, prog } from './ease'

type Img = CanvasImageSource & { width: number; height: number }
export const FONT = 'Archivo'
/** Couleurs de la marque : le vert du logo est le seul accent. */
export const BRAND = {
  green: '#22c55e', greenDeep: '#16a34a', ink: '#0b1220', night: '#070b14', panel: '#111827', line: '#1f2937',
  mute: '#9ca3af', soft: '#64748b', paper: '#eef1f4', white: '#ffffff',
}

export function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.max(0, Math.min(r, w / 2, h / 2)); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath()
}

/** Placement d'une photo qui couvre (x, y, w, h) : le point focal reste au même endroit relatif. */
export function coverRect(im: Img, x: number, y: number, w: number, h: number, { zoom = 1, fx = .5, fy = .5 } = {}) {
  const s = Math.max(w / im.width, h / im.height) * zoom, iw = im.width * s, ih = im.height * s
  return { dx: clamp(x + w * fx - iw * fx, x + w - iw, x), dy: clamp(y + h * fy - ih * fy, y + h - ih, y), iw, ih }
}
export function cover(g: CanvasRenderingContext2D, im: Img, x: number, y: number, w: number, h: number, o: { zoom?: number; fx?: number; fy?: number; alpha?: number; radius?: number } = {}) {
  const { alpha = 1, radius = 0 } = o
  if (alpha <= 0) return
  const { dx, dy, iw, ih } = coverRect(im, x, y, w, h, o)
  g.save(); g.globalAlpha *= alpha
  if (radius) rr(g, x, y, w, h, radius); else { g.beginPath(); g.rect(x, y, w, h) }
  g.clip(); g.drawImage(im, dx, dy, iw, ih); g.restore()
}
/** Partie (sx, sy, sw, sh en fractions) d'une image, contenue dans le rectangle, centrée. Renvoie le rectangle dessiné. */
export function containPart(g: CanvasRenderingContext2D, im: Img, part: { x: number; y: number; w: number; h: number }, x: number, y: number, w: number, h: number, alpha = 1) {
  const sw = part.w * im.width, sh = part.h * im.height, s = Math.min(w / sw, h / sh), dw = sw * s, dh = sh * s
  const dx = x + (w - dw) / 2, dy = y + (h - dh) / 2
  if (alpha > 0) { g.save(); g.globalAlpha *= alpha; g.drawImage(im, part.x * im.width, part.y * im.height, sw, sh, dx, dy, dw, dh); g.restore() }
  return { x: dx, y: dy, w: dw, h: dh }
}

export type TextOpt = { size: number; weight?: 500 | 700 | 900; italic?: boolean; color?: string; align?: 'left' | 'center' | 'right'; track?: number; alpha?: number; upper?: boolean }
const fontOf = (o: TextOpt) => `${o.italic ? 'italic ' : ''}${o.weight ?? 500} ${o.size}px ${FONT}, system-ui, sans-serif`
export function measure(g: CanvasRenderingContext2D, s: string, o: TextOpt) {
  g.font = fontOf(o); const str = o.upper ? s.toUpperCase() : s, tr = (o.track ?? 0) * o.size
  return g.measureText(str).width + (tr ? tr * (Array.from(str).length - 1) : 0)
}
export function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, o: TextOpt) {
  if ((o.alpha ?? 1) <= 0) return 0
  const str = o.upper ? s.toUpperCase() : s, w = measure(g, s, o), tr = (o.track ?? 0) * o.size
  const x0 = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x
  g.save(); g.globalAlpha *= o.alpha ?? 1; g.font = fontOf(o); g.fillStyle = o.color ?? BRAND.white; g.textAlign = 'left'; g.textBaseline = 'alphabetic'
  if (!tr) g.fillText(str, x0, y)
  else { let cx = x0; for (const ch of Array.from(str)) { g.fillText(ch, cx, y); cx += g.measureText(ch).width + tr } }
  g.restore(); return w
}
/** Texte qui apparaît mot à mot (montée + fondu derrière une fente), décalage `stagger` s entre les mots. */
export function rise(g: CanvasRenderingContext2D, s: string, x: number, y: number, o: TextOpt, t: number, { stagger = .06, dur = .55, dy = .35, out = Infinity, outDur = .35 } = {}) {
  const words = s.split(' '), sp = measure(g, ' ', o), ws = words.map(w => measure(g, w, o)), total = ws.reduce((a, b) => a + b, 0) + sp * (words.length - 1)
  let cx = o.align === 'center' ? x - total / 2 : o.align === 'right' ? x - total : x
  words.forEach((w, i) => {
    const k = ease.outQuart(prog(t, i * stagger, i * stagger + dur)), ko = isFinite(out) ? 1 - ease.inOutSine(prog(t, out, out + outDur)) : 1
    const a = k * ko
    if (a > 0) {
      g.save(); g.beginPath(); g.rect(cx - o.size, y - o.size * 1.25, ws[i] + o.size * 2, o.size * 1.6); g.clip()
      text(g, w, cx, y + (1 - k) * o.size * dy * 2.4, { ...o, align: 'left', alpha: (o.alpha ?? 1) * a }); g.restore()
    }
    cx += ws[i] + sp
  })
  return total
}
/** Texte tapé lettre à lettre (k = 0..1), avec un curseur vert tant qu'il n'est pas fini. */
export function typed(g: CanvasRenderingContext2D, s: string, x: number, y: number, o: TextOpt, k: number, cursor = true) {
  const chars = Array.from(s), n = Math.round(clamp(k) * chars.length), part = chars.slice(0, n).join('')
  const w = text(g, part, x, y, o)
  if (cursor && k > 0 && k < 1) { g.save(); g.fillStyle = BRAND.green; g.globalAlpha *= o.alpha ?? 1; g.fillRect(x + w + o.size * .08, y - o.size * .78, o.size * .09, o.size * .9); g.restore() }
  return w
}

/** Logo KapitalStores (badge vert, K sombre, éclair blanc) : chemins de public/logo.svg, taille s, centre (cx, cy). */
const LOGO = {
  k: ['M124 104h92v304h-92z', 'M208 232 320 104h104L208 352z', 'M230 313 294 241 428 408H322z'],
  bolt: 'M412 168 338 272h42l-30 86 84-116h-44l32-74z',
}
let logoPaths: { k: Path2D[]; bolt: Path2D } | null = null
export function logo(g: CanvasRenderingContext2D, cx: number, cy: number, s: number, { alpha = 1, bolt = 1 } = {}) {
  if (alpha <= 0) return
  logoPaths ??= { k: LOGO.k.map(d => new Path2D(d)), bolt: new Path2D(LOGO.bolt) }
  g.save(); g.globalAlpha *= alpha; g.translate(cx - s / 2, cy - s / 2); g.scale(s / 512, s / 512)
  rr(g, 0, 0, 512, 512, 112.64); g.fillStyle = BRAND.green; g.fill()
  g.translate(256, 256); g.scale(1.0779, 1.0779); g.translate(-279, -256)
  g.fillStyle = BRAND.ink; for (const p of logoPaths.k) g.fill(p)
  if (bolt > 0) {
    g.save(); g.globalAlpha *= clamp(bolt); g.lineJoin = 'round'; g.lineWidth = 16; g.strokeStyle = BRAND.green; g.stroke(logoPaths.bolt)
    g.fillStyle = BRAND.white; g.fill(logoPaths.bolt); g.restore()
  }
  g.restore()
}
/** Mot-symbole « KAPITALSTORES » (Archivo 900 italique, STORES en vert), centré en cx sur la ligne de base y. */
export function wordmark(g: CanvasRenderingContext2D, cx: number, y: number, size: number, alpha = 1, light = true) {
  const o: TextOpt = { size, weight: 900, italic: true, alpha }, a = measure(g, 'KAPITAL', o), b = measure(g, 'STORES', o), x = cx - (a + b) / 2
  text(g, 'KAPITAL', x, y, { ...o, color: light ? BRAND.white : BRAND.ink }); text(g, 'STORES', x + a, y, { ...o, color: BRAND.green })
}

/** Montant barré : trait au milieu de la hauteur d'x. */
export function strike(g: CanvasRenderingContext2D, x0: number, x1: number, y: number, color: string, width: number, k = 1) {
  if (k <= 0) return
  g.save(); g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + (x1 - x0) * Math.min(1, k), y); g.stroke(); g.restore()
}
/** Pastille arrondie (badge « −10 % », « Commander ») : fond, texte centré. */
export function pill(g: CanvasRenderingContext2D, s: string, cx: number, cy: number, o: TextOpt & { bg: string; padX?: number; h?: number }) {
  const w = measure(g, s, o) + 2 * (o.padX ?? o.size * .7), h = o.h ?? o.size * 1.9
  g.save(); g.globalAlpha *= o.alpha ?? 1; rr(g, cx - w / 2, cy - h / 2, w, h, h / 2); g.fillStyle = o.bg; g.fill(); g.restore()
  text(g, s, cx, cy + o.size * .36, { ...o, align: 'center' })
  return { w, h }
}

export function grainTile(seed = 1, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size
  const x = c.getContext('2d')!, im = x.createImageData(size, size)
  for (let i = 0; i < size * size; i++) { const v = 128 + (hash(seed * 7919 + i) - .5) * 90; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255 }
  x.putImageData(im, 0, 0); return c
}
export function grain(g: CanvasRenderingContext2D, tile: HTMLCanvasElement, W: number, H: number, amount = .05) {
  g.save(); g.globalAlpha = amount; g.globalCompositeOperation = 'overlay'; g.fillStyle = g.createPattern(tile, 'repeat')!; g.fillRect(0, 0, W, H); g.restore()
}
export function vignette(g: CanvasRenderingContext2D, W: number, H: number, k = .35, color = '0,0,0') {
  const v = g.createRadialGradient(W / 2, H * .48, Math.min(W, H) * .35, W / 2, H * .48, Math.hypot(W, H) * .62)
  v.addColorStop(0, `rgba(${color},0)`); v.addColorStop(1, `rgba(${color},${k})`)
  g.save(); g.fillStyle = v; g.fillRect(0, 0, W, H); g.restore()
}
/** Ombre de contact douce (ellipse floue). */
export function floorShadow(g: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, a = .25) {
  const r = g.createRadialGradient(0, 0, 0, 0, 0, 1); r.addColorStop(0, `rgba(0,0,0,${a})`); r.addColorStop(.6, `rgba(0,0,0,${a * .35})`); r.addColorStop(1, 'rgba(0,0,0,0)')
  g.save(); g.translate(cx, cy); g.scale(rx, ry); g.fillStyle = r; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore()
}
/** Carte encadrée (photo à fond non uni) : ombre douce, bord fin, photo qui couvre la carte. */
export function card(g: CanvasRenderingContext2D, im: Img, x: number, y: number, w: number, h: number, o: { zoom?: number; fx?: number; fy?: number; alpha?: number; radius?: number; border?: string; shadow?: number } = {}) {
  const { alpha = 1, radius = 28, border = 'rgba(255,255,255,.14)', shadow = .45 } = o
  if (alpha <= 0) return
  g.save(); g.globalAlpha *= alpha
  g.shadowColor = `rgba(0,0,0,${shadow})`; g.shadowBlur = 60; g.shadowOffsetY = 24
  rr(g, x, y, w, h, radius); g.fillStyle = BRAND.panel; g.fill(); g.restore()
  cover(g, im, x, y, w, h, { ...o, radius })
  g.save(); g.globalAlpha *= alpha; rr(g, x + 1, y + 1, w - 2, h - 2, radius); g.lineWidth = 2; g.strokeStyle = border; g.stroke(); g.restore()
}

/** Détourage simple d'une photo à fond clair uni : les pixels proches du fond deviennent transparents (bord adouci).
    Renvoie un canevas de la partie `part` (fractions) de l'image. */
export function cutout(im: Img, bg: string, part = { x: 0, y: 0, w: 1, h: 1 }, maxSide = 1200) {
  const sw = part.w * im.width, sh = part.h * im.height, k = Math.min(1, maxSide / Math.max(sw, sh))
  const c = document.createElement('canvas'); c.width = Math.round(sw * k); c.height = Math.round(sh * k)
  const x = c.getContext('2d', { willReadFrequently: true })!
  x.drawImage(im, part.x * im.width, part.y * im.height, sw, sh, 0, 0, c.width, c.height)
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data
  const n = parseInt(bg.slice(1), 16), br = n >> 16, bgc = (n >> 8) & 255, bb = n & 255
  for (let i = 0; i < p.length; i += 4) {
    const dist = Math.abs(p[i] - br) + Math.abs(p[i + 1] - bgc) + Math.abs(p[i + 2] - bb)
    p[i + 3] = Math.round(255 * clamp((dist - 14) / 40))
  }
  x.putImageData(d, 0, 0)
  return c
}
