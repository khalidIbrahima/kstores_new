/* Éléments communs aux 3 directions « tech » : zones sûres des Reels, fond, carte de fin. */
import { clamp, ease, prog, spring, SPRING } from '../ease'
import { BRAND, logo, pill, text, wordmark } from '../draw'

export const W = 1080, H = 1920, FPS = 30
/** Zones sûres des Reels : rien d'important dans les 250 px du haut ni dans les 400 px du bas. */
export const SAFE = { top: 250, bottom: H - 400 }

/** Fond nuit de la marque, avec un halo vert très léger (k = intensité). */
export function nightBg(g: CanvasRenderingContext2D, k = .5, cy = H * .45) {
  g.fillStyle = BRAND.night; g.fillRect(0, 0, W, H)
  const r = g.createRadialGradient(W / 2, cy, 0, W / 2, cy, H * .7)
  r.addColorStop(0, `rgba(34,197,94,${.16 * k})`); r.addColorStop(.5, `rgba(34,197,94,${.04 * k})`); r.addColorStop(1, 'rgba(34,197,94,0)')
  g.fillStyle = r; g.fillRect(0, 0, W, H)
}

/** Carte de fin : badge (éclair qui s'allume au temps `boltAt`), mot-symbole, « Commander sur kapitalstores.com ». t = temps local. */
export function endCard(g: CanvasRenderingContext2D, t: number, { boltAt = .45, cy = 860 } = {}) {
  const s = spring(t, SPRING.snappy)
  logo(g, W / 2, cy, 300 * (.6 + .4 * s), { alpha: clamp(t / .2), bolt: ease.outCubic(prog(t, boltAt, boltAt + .18)) })
  // éclair : courte lueur verte au moment où il s'allume
  const flash = Math.max(0, 1 - Math.abs(t - boltAt - .1) / .25)
  if (flash > 0) {
    const r = g.createRadialGradient(W / 2, cy, 0, W / 2, cy, 520)
    r.addColorStop(0, `rgba(34,197,94,${.35 * flash})`); r.addColorStop(1, 'rgba(34,197,94,0)')
    g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = r; g.fillRect(0, cy - 520, W, 1040); g.restore()
  }
  const k = ease.outQuart(prog(t, .25, .75))
  g.save(); g.translate(0, (1 - k) * 30); wordmark(g, W / 2, cy + 270, 86, k); g.restore()
  const k2 = ease.outQuart(prog(t, .55, 1.05))
  g.save(); g.translate(0, (1 - k2) * 30)
  text(g, 'Commander sur', W / 2, cy + 400, { size: 44, weight: 500, color: BRAND.mute, align: 'center', alpha: k2 })
  pill(g, 'kapitalstores.com', W / 2, cy + 480, { size: 50, weight: 700, color: BRAND.ink, bg: BRAND.green, alpha: k2, h: 104, padX: 46 })
  g.restore()
}
