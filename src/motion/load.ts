/* Assemble le kit d'un produit (images décodées et analysées, polices), puis le film d'un style. */
import { loadFonts, loadImages } from './assets'
import { Film } from './film'
import { analyse, type Kit, type Source, type Style } from './piece'

export type FontSrc = { family: string; url: string; weight?: string; style?: string }

export async function loadKit(src: Source, o: { fonts: FontSrc[]; signal?: AbortSignal }): Promise<Kit> {
  const urls: Record<string, string> = {}
  src.photos.slice(0, 5).forEach((u, i) => { urls[`p${i}`] = u })
  const [img] = await Promise.all([loadImages(urls, o.signal), loadFonts(o.fonts)])
  if (o.signal?.aborted) { Object.values(img).forEach(b => b.close?.()); throw new DOMException('Annulé', 'AbortError') }
  const photos = Object.keys(urls).map(key => ({ key, ...analyse(img[key]) }))
  return {
    p: { name: src.name.trim() || 'Sans nom', price: src.price, specs: src.specs.map(s => s.trim()).filter(Boolean).slice(0, 4), photos, colors: src.colors ?? [] },
    img,
  }
}
export const makeFilm = (style: Style, kit: Kit) => new Film(style.build(kit))
export function disposeKit(k: Kit) { for (const b of Object.values(k.img)) (b as ImageBitmap).close?.() }
