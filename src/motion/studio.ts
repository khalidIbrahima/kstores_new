/* Pont entre l'admin et le moteur vidéo. Chargé à la demande (import dynamique) : le moteur, les styles et mp4-muxer
   ne pèsent rien tant qu'on n'ouvre pas la feuille « Vidéo » d'un produit. */
import { canvasUrl, sourceOf, type ProductLike } from './from-product'
import { disposeKit, loadKit, makeFilm } from './load'
import type { Kit, Style, StyleId } from './piece'
import { T1 } from './protos/t1'
import { T2 } from './protos/t2'
import { T3 } from './protos/t3'
import { T4 } from './protos/t4'
import { T5 } from './protos/t5'
export { encodeFilm, canWebCodecs, canRecorder, type Result, type Progress } from './encode'
export { disposeKit, makeFilm, type Kit }

export const STYLES: Style[] = [T1, T2, T3, T4, T5]
/** Musique de chaque style (3 morceaux pour 5 styles : T4 reprend la grille du T2, T5 celle du T1). */
const MUSIC: Record<StyleId, string> = { T1: 'T1', T2: 'T2', T3: 'T3', T4: 'T2', T5: 'T1' }
export const musicUrl = (s: Style) => `/motion/music-${MUSIC[s.id]}.aac`
/** Instant de l'aperçu de chaque style (s) : une image qui montre le style avec le produit. */
const POSTER: Record<StyleId, number> = { T1: 8.9, T2: 10.4, T3: 9.4, T4: 8.0, T5: 10.4 }

const FONTS = [
  { family: 'Archivo', url: '/fonts/archivo-latin-500-normal.woff2', weight: '500' },
  { family: 'Archivo', url: '/fonts/archivo-latin-700-normal.woff2', weight: '700' },
  { family: 'Archivo', url: '/fonts/archivo-latin-900-italic.woff2', weight: '900', style: 'italic' },
]

/** Photos et polices du produit, chargées une fois à l'ouverture de la feuille. Le nom, les caractéristiques
    et le prix sont posés ensuite par `withOptions` (ils changent sans recharger les images). */
export async function loadProductKit(p: ProductLike, signal?: AbortSignal): Promise<Kit> {
  const src = sourceOf(p, { name: p.name, specs: [], withPrice: true })
  if (!src.photos.length) throw new Error('Ce produit n’a pas de photo.')
  return loadKit({ ...src, photos: src.photos.map(canvasUrl) }, { fonts: FONTS, signal })
}

export function withOptions(k: Kit, p: ProductLike, o: { name: string; specs: string[]; withPrice: boolean }): Kit {
  const s = sourceOf(p, o)
  return { ...k, p: { ...k.p, name: s.name, price: s.price, specs: s.specs } }
}

/** Image d'aperçu d'un style (rendue par le moteur, réduite) en JPEG. */
export function poster(style: Style, k: Kit, w = 216) {
  const film = makeFilm(style, k), c = document.createElement('canvas'); c.width = w; c.height = Math.round(w * 16 / 9)
  film.render(c.getContext('2d', { willReadFrequently: true })!, Math.min(film.frames - 1, Math.round(POSTER[style.id] * film.spec.fps)), w / film.spec.w)
  const u = c.toDataURL('image/jpeg', .82); c.width = c.height = 1; return u
}
