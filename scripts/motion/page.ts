/* Page de rendu des prototypes vidéo (hors admin) : expose window.motion pour Playwright (render.mjs).
   ?p=T1|T2|T3|T4|T5 ; ?prod=dock|mic ; ?price=none (sans prix) ; ?promo=0 (prix sans promotion) ; ?until=2027-01-15 ;
   ?name=… (nom forcé : noms longs) ; ?specs=a|b|c ; ?f=<image> affiche une image fixe. */
import { loadKit, makeFilm } from '../../src/motion/load'
import { T1 } from '../../src/motion/protos/t1'
import { T2 } from '../../src/motion/protos/t2'
import { T3 } from '../../src/motion/protos/t3'
import { T4 } from '../../src/motion/protos/t4'
import { T5 } from '../../src/motion/protos/t5'
import type { Source } from '../../src/motion/piece'
import { PROTOS } from './products'

const q = new URLSearchParams(location.search)
const style = ({ T1, T2, T3, T4, T5 } as const)[(q.get('p') ?? 'T1') as 'T1'] ?? T1
const base = PROTOS[(q.get('prod') ?? 'dock') as keyof typeof PROTOS] ?? PROTOS.dock
const price = q.get('price') === 'none' ? null
  : q.get('promo') === '0' ? { now: base.price!.now }
  : { ...base.price!, until: q.get('until') ?? base.price!.until ?? null }
const src: Source = {
  ...base, price,
  name: q.get('name') ?? base.name,
  specs: q.get('specs')?.split('|') ?? base.specs,
}
const cv = document.getElementById('c') as HTMLCanvasElement, g = cv.getContext('2d', { willReadFrequently: true })!
const ready = loadKit(src, { fonts: [
  { family: 'Archivo', url: '/public/fonts/archivo-latin-500-normal.woff2', weight: '500' },
  { family: 'Archivo', url: '/public/fonts/archivo-latin-700-normal.woff2', weight: '700' },
  { family: 'Archivo', url: '/public/fonts/archivo-latin-900-italic.woff2', weight: '900', style: 'italic' },
] }).then(kit => { const film = makeFilm(style, kit); cv.width = film.spec.w; cv.height = film.spec.h; return film })

declare global { interface Window { motion: unknown } }
window.motion = {
  ready: ready.then(f => ({ frames: f.frames, fps: f.spec.fps, w: f.spec.w, h: f.spec.h, title: style.title })),
  frame: async (n: number, quality = .92) => { const f = await ready; f.render(g, n); return cv.toDataURL('image/jpeg', quality) },
}
const f0 = q.get('f'); if (f0 !== null) ready.then(f => f.render(g, +f0))
