/* Mise en page adaptative du moteur : textes qui passent à la ligne et rétrécissent, rangées de pastilles, grilles.
   Tout est mesuré dans le canevas (mêmes polices que le rendu) : rien ne sort du cadre ni des zones sûres. */
import { measure, rise, text, type TextOpt } from './draw'

export type Fit = { lines: string[]; size: number; lead: number }
const splits = (words: string[], n: number): string[][] => {
  if (n === 1) return [[words.join(' ')]]
  const out: string[][] = []
  for (let i = 1; i <= words.length - n + 1; i++) for (const rest of splits(words.slice(i), n - 1)) out.push([words.slice(0, i).join(' '), ...rest])
  return out
}
/** Texte dans maxW : d'abord une ligne (jusqu'à 70 % de la taille), puis 2, puis 3 lignes équilibrées, jusqu'à minSize. */
export function fit(g: CanvasRenderingContext2D, s: string, o: TextOpt, maxW: number, { min = o.size * .45, lines = 2, lead = 1.08 } = {}): Fit {
  const words = s.trim().split(/\s+/).filter(Boolean)
  for (let n = 1; n <= Math.min(lines, words.length); n++) {
    const floor = n < Math.min(lines, words.length) ? Math.max(min, o.size * .7) : min
    const cands = splits(words, n)
    for (let size = o.size; size >= floor - .01; size *= .96) {
      let best: string[] | null = null, bw = Infinity
      for (const c of cands) { const w = Math.max(...c.map(l => measure(g, l, { ...o, size }))); if (w <= maxW && w < bw) { bw = w; best = c } }
      if (best) return { lines: best, size, lead: size * lead }
    }
  }
  // dernier recours : taille minimale, le dernier mot trop long est coupé avec une ellipse
  const n = Math.min(lines, words.length), c = splits(words, n)[0].map(l => { let t = l; while (t.length > 1 && measure(g, t, { ...o, size: min }) > maxW) t = t.slice(0, -2) + '…'; return t })
  return { lines: c, size: min, lead: min * lead }
}
/** Hauteur totale d'un bloc ajusté (de la 1re ligne de base à la dernière). */
export const span = (f: Fit) => (f.lines.length - 1) * f.lead
/** Bloc de lignes ; y = ligne de base de la 1re ligne. */
export function lines(g: CanvasRenderingContext2D, f: Fit, x: number, y: number, o: TextOpt) { f.lines.forEach((l, i) => text(g, l, x, y + i * f.lead, { ...o, size: f.size })) }
/** Bloc de lignes qui montent mot à mot, ligne après ligne. */
export function riseLines(g: CanvasRenderingContext2D, f: Fit, x: number, y: number, o: TextOpt, t: number, r: Parameters<typeof rise>[6] = {}) {
  let d = 0
  f.lines.forEach((l, i) => { rise(g, l, x, y + i * f.lead, { ...o, size: f.size }, t - d, r); d += (r.stagger ?? .08) * l.split(' ').length })
}
/** Rangée de n pastilles centrée en cx, dans maxW : rayon et pas réduits si besoin. */
export function row(n: number, cx: number, maxW: number, r: number, pitch: number) {
  const p = Math.min(pitch, n > 1 ? (maxW - 2 * r) / (n - 1) : pitch), k = Math.min(1, p / pitch), rr = r * Math.max(.6, k)
  return { r: rr, x: (i: number) => cx + (i - (n - 1) / 2) * p }
}
/** Grille de n tuiles au format ar (largeur / hauteur) dans le rectangle donné, la plus grande possible. */
export function grid(n: number, x: number, y: number, w: number, h: number, ar: number, gap: number) {
  let best = { cols: 1, rows: n, tw: 0, th: 0 }
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols), tw = Math.min((w - gap * (cols - 1)) / cols, ((h - gap * (rows - 1)) / rows) * ar)
    if (tw > best.tw) best = { cols, rows, tw, th: tw / ar }
  }
  const { cols, rows, tw, th } = best, gh = rows * th + (rows - 1) * gap, y0 = y + (h - gh) / 2
  return Array.from({ length: n }, (_, i) => {
    const r = Math.floor(i / cols), inRow = r === rows - 1 ? n - r * cols : cols, rw = inRow * tw + (inRow - 1) * gap
    return { x: x + (w - rw) / 2 + (i - r * cols) * (tw + gap), y: y0 + r * (th + gap), w: tw, h: th }
  })
}
