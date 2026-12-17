/* Règle unique « promotion en cours », la même partout : boutique (cartes, liste, fiche, accueil, panier), admin, vidéo.
   La base applique la même règle pour facturer (public.effective_price, db/promotions.sql) : ce qui est affiché est payé.

   Modèle (déclencheur calculate_promotion_price) : quand la promo est activée, old_price = prix normal et
   price = round(old_price × (1 − %)). Les dates décident seulement si la remise s'applique maintenant :
     - en cours     : active, pourcentage 1–99, old_price > price, début passé (ou vide), fin à venir (ou vide) → price ;
     - programmée   : début à venir → prix normal (old_price) ;
     - terminée     : fin passée → prix normal (old_price) ;
     - aucune       : promo coupée → price. */

export type PromoFields = {
  price: number
  old_price?: number | null
  promotion_active?: boolean | null
  promotion_percentage?: number | null
  promotion_start_date?: string | null
  promotion_end_date?: string | null
}

export type PromoState = 'none' | 'live' | 'scheduled' | 'ended'

export type Promo = {
  state: PromoState
  /** Prix payé maintenant (F CFA). */
  price: number
  /** Prix barré, seulement quand la promo est en cours. */
  was: number | null
  pct: number | null
  start: Date | null
  end: Date | null
}

/** Date de la base (timestamptz, ou saisie « datetime-local » sans fuseau, comprise en UTC = heure de Dakar). */
export function promoDate(s: string | null | undefined): Date | null {
  if (!s) return null
  let iso = s.trim().replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')
  if (!/([zZ]|[+-]\d\d:?\d\d)$/.test(iso)) iso += 'Z'
  const d = new Date(iso)
  return isNaN(+d) ? null : d
}

export function promoOf(p: PromoFields, now: Date = new Date()): Promo {
  const price = Number(p.price) || 0
  const old = p.old_price == null ? null : Number(p.old_price)
  const pct = p.promotion_percentage == null ? null : Number(p.promotion_percentage)
  const start = promoDate(p.promotion_start_date), end = promoDate(p.promotion_end_date)
  const none: Promo = { state: 'none', price, was: null, pct: null, start: null, end: null }
  if (!p.promotion_active) return none
  // Promo activée : hors de ses dates, c'est le prix normal qui s'applique.
  const normal = old != null && old > 0 ? old : price
  if (!(pct != null && pct >= 1 && pct <= 99 && old != null && old > price)) return { ...none, price: normal }
  if (start && start > now) return { state: 'scheduled', price: normal, was: null, pct, start, end }
  if (end && end <= now) return { state: 'ended', price: normal, was: null, pct, start, end }
  return { state: 'live', price, was: old, pct, start, end }
}

/** Prix payé maintenant. */
export const shopPrice = (p: PromoFields, now?: Date) => promoOf(p, now).price

/** Prix normal (hors promo), celui que l'admin saisit. */
export const basePrice = (p: PromoFields) =>
  p.promotion_active && p.old_price != null && Number(p.old_price) > 0 ? Number(p.old_price) : Number(p.price) || 0

/** Prix remisé tel que la base le calcule (arrondi au franc). */
export const discounted = (base: number, pct: number) => Math.round(base * (1 - pct / 100))
