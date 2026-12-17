/* D'une fiche produit du site vers les données de la vidéo (fonctions pures, testées). */
import type { Source, VideoPrice } from './piece'
import { promoOf } from '../lib/promo.ts' // extension : lu aussi par node --test

/** Champs de la fiche utilisés par la vidéo (sous-ensemble de Product, src/lib/types.ts). */
export type ProductLike = {
  name: string
  price: number
  old_price?: number | null
  promotion_active?: boolean | null
  promotion_percentage?: number | null
  promotion_start_date?: string | null
  promotion_end_date?: string | null
  image_url?: string | null
  image_url1?: string | null
  image_url2?: string | null
  image_url3?: string | null
  image_url4?: string | null
}

/** Prix de la vidéo : la règle de la boutique (src/lib/promo.ts). Prix barré seulement si la promo est en cours
    (dates comprises) ; « Jusqu'au … » si elle a une date de fin. Jamais de faux prix barré. */
export function videoPrice(p: ProductLike, now = new Date()): VideoPrice | null {
  const promo = promoOf(p, now)
  if (!(promo.price > 0)) return null
  if (promo.state !== 'live') return { now: promo.price }
  const until = promo.end ? promo.end.toISOString().slice(0, 10) : null
  return { now: promo.price, was: promo.was!, pct: promo.pct!, until }
}

/** Photos de la fiche, dans l'ordre, sans doublon ni vide (5 au plus). */
export const photosOf = (p: ProductLike) =>
  [...new Set([p.image_url, p.image_url1, p.image_url2, p.image_url3, p.image_url4].map(u => (u ?? '').trim()).filter(Boolean))].slice(0, 5)

/** Adresse d'une photo lue par le canevas : passe par l'optimiseur d'images du site (même origine, donc lisible
    quel que soit l'hébergeur de la photo ; 1080 px de large suffisent pour un plein cadre). Les chemins locaux restent tels quels. */
export const canvasUrl = (u: string) => /^https?:\/\//.test(u) ? `/_next/image?url=${encodeURIComponent(u)}&w=1080&q=90` : u

export function sourceOf(p: ProductLike, o: { name: string; specs: string[]; withPrice: boolean }): Source {
  return {
    name: o.name.trim() || p.name,
    price: o.withPrice ? videoPrice(p) : null,
    specs: o.specs.map(s => s.trim()).filter(Boolean).slice(0, 4),
    photos: photosOf(p),
  }
}

/** Nom du fichier : kapitalstores-<slug>-<style>.mp4 (slug court, sans accents). */
export function fileName(slug: string, style: string, ext = 'mp4') {
  const s = slug.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50).replace(/-$/, '') || 'produit'
  return `kapitalstores-${s}-${style}.${ext}`
}
