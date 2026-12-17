/* Textes des aperçus de liens (WhatsApp, Facebook, Instagram, X…) d'une fiche produit. Fonctions pures (testées).
   Le titre porte le prix payé maintenant ; la description commence par la promo en cours, puis une phrase utile
   de la description (sans le texte de fournisseur collé depuis Alibaba ni les émojis). */
import { promoOf, type PromoFields } from './promo.ts'

const fcfa = (n: number) => `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(n).replace(/\u202f|\u00a0/g, ' ')} F CFA`
const dayMonth = (d: Date) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' })

export type ShareProduct = PromoFields & { name: string; description?: string | null }

/** « FuryCube G11 - Tri mode · 22 000 F CFA » */
export function shareTitle(p: ShareProduct, now?: Date) {
  const promo = promoOf(p, now)
  return `${p.name.trim()} · ${fcfa(promo.price)}`
}

/** Description nettoyée : texte de fournisseur retiré, émojis retirés, espaces réduits. */
export function cleanDescription(text: string | null | undefined) {
  return (text ?? '')
    .replace(/,?\s*Find Complete Details about[\s\S]*$/i, '')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Coupe au dernier mot entier avant max caractères (avec « … »). */
export function clip(text: string, max: number) {
  if (text.length <= max) return text
  const cut = text.slice(0, max - 1)
  const at = cut.lastIndexOf(' ')
  return (at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[\s,;:–—-]+$/, '') + '…'
}

/** « −12 % jusqu'au 3 janvier (au lieu de 25 000 F CFA). Livraison rapide à Dakar. G11 Souris Gaming… » (160 car. au plus) */
export function shareDescription(p: ShareProduct, now?: Date) {
  const promo = promoOf(p, now)
  const head = promo.state === 'live'
    ? `−${promo.pct} %${promo.end ? ` jusqu’au ${dayMonth(promo.end)}` : ''} (au lieu de ${fcfa(promo.was!)}). `
    : ''
  const body = cleanDescription(p.description)
  return clip(`${head}Livraison rapide à Dakar.${body ? ' ' + body : ''}`, 160)
}

/** Version de l'image d'aperçu : change quand ce qu'elle montre change (nom, prix, promo, photo), pour que les
    réseaux, qui gardent les images en cache, reprennent la nouvelle. */
export function shareImageVersion(p: ShareProduct & { image_url?: string | null }, now?: Date) {
  const promo = promoOf(p, now)
  const s = [p.name, promo.price, promo.was, promo.pct, promo.end?.toISOString().slice(0, 10), p.image_url].join('|')
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0
  return h.toString(36)
}
