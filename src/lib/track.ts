/** Statistiques de visites (repris de maison-kodda src/track.ts) : un petit POST vers /api/track (même origine), sans
    supabase-js ni clé. La route ajoute l'IP et le lieu posés par Vercel, puis appelle la base avec la clé serveur.
    Envoi après le premier affichage (requestIdleCallback), fetch keepalive, jamais bloquant, erreurs ignorées.
    Rien sur l'admin ni depuis un appareil de l'équipe (src/lib/equipe.ts). Voir docs/plans/visites-utm-paniers-video.md. */
import { hasTeam } from './equipe'
import { campaignOf, sourceOf } from './source'

export type Kind = 'view' | 'cart' | 'checkout'
const off = () => typeof window === 'undefined' || location.pathname.startsWith('/admin') || hasTeam(document.cookie)

let src = ''
let cmp: string | null | undefined
// Adresse et référent d'arrivée, lus au chargement du module (avant toute navigation interne qui ferait perdre utm_source).
const first = typeof location === 'undefined' ? { search: '', ref: '' } : { search: location.search, ref: document.referrer }
const source = () => {
  if (src) return src
  try { src = sessionStorage.getItem('ks-src') || '' } catch { /* stockage indisponible */ }
  if (!src) {
    src = sourceOf(first.search, first.ref, location.hostname)
    try { sessionStorage.setItem('ks-src', src) } catch { /* idem */ }
  }
  return src
}
/** Campagne (utm_campaign nettoyé) lue à l'arrivée et gardée pour la session ; null sans campagne. */
const campaign = () => {
  if (cmp !== undefined) return cmp
  let v: string | null = null
  try { v = sessionStorage.getItem('ks-cmp') } catch { /* stockage indisponible */ }
  if (v === null) { v = campaignOf(first.search) ?? ''; try { sessionStorage.setItem('ks-cmp', v) } catch { /* idem */ } }
  return (cmp = v || null)
}
const device = () =>
  /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || matchMedia('(pointer:coarse) and (max-width:1024px)').matches
    ? 'mobile' : 'desktop'

function send(body: string) {
  try {
    fetch('/api/track', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body }).catch(() => {})
  } catch { /* jamais d'erreur visible */ }
}
// Pages vues en attente du repos du navigateur ; envoyées tout de suite si la page est quittée avant (pagehide).
const queue: string[] = []
const flush = () => { while (queue.length) send(queue.shift()!) }
let hooked = false
const idle = (body: string) => {
  queue.push(body)
  if (!hooked) { hooked = true; addEventListener('pagehide', flush) }
  const w = window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }
  if (w.requestIdleCallback) w.requestIdleCallback(flush, { timeout: 4000 }); else setTimeout(flush, 300)
}

/** Page vue : envoyée au repos du navigateur. Actions (panier, commande) : envoi immédiat. */
export function track(kind: Kind, product_id?: string | null) {
  if (off()) return
  const path = location.pathname.slice(0, 200)
  const body = JSON.stringify({ kind, path, product_id: product_id ?? null, source: source(), campaign: campaign(), device: device() })
  if (kind === 'view') idle(body); else send(body)
}

/* ───────── Suivi des paniers ─────────
   Numéro anonyme du panier (uuid aléatoire) dans localStorage « ks-panier » : créé au premier ajout, effacé après la commande
   ou quand le panier est vidé. Aucun nom, téléphone ni IP. Rien depuis l'admin ni un appareil de l'équipe.
   À chaque changement, l'état complet part vers /api/track (type « panier », qui ne compte pas comme un ajout) ; envois
   regroupés sur 0,8 s, et envoyés tout de suite si la page est quittée. Aucun prix : la base calcule le montant. */
export type CartLine = { product_id: string; qty: number }
const CID = 'ks-panier'
const getId = () => { try { return localStorage.getItem(CID) } catch { return null } }
const setId = (v: string | null) => {
  try { if (v) localStorage.setItem(CID, v); else localStorage.removeItem(CID) } catch { /* stockage indisponible */ }
}
const newId = () => crypto.randomUUID?.()
  ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c =>
    (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16))
/** Numéro du panier en cours, envoyé avec la commande (null si aucun suivi). */
export const cartId = () => (off() ? null : getId())
let pending: string | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let cartHooked = false
const cartFlush = () => { clearTimeout(timer); if (pending) { send(pending); pending = null } }
export function trackCart(lines: CartLine[]) {
  if (off()) return
  let id = getId()
  if (!lines.length) { if (!id) return; setId(null) } // panier vidé : la base le supprime, numéro oublié
  else if (!id || !/^[0-9a-f-]{36}$/i.test(id)) { id = newId(); setId(id) }
  const items = lines.slice(0, 30).map(l => ({ product_id: l.product_id, qty: l.qty }))
  pending = JSON.stringify({ kind: 'panier', path: '/panier', cart: id, items, source: source(), campaign: campaign(), device: device() })
  if (!cartHooked) { cartHooked = true; addEventListener('pagehide', cartFlush) }
  clearTimeout(timer); timer = setTimeout(cartFlush, 800)
}
/** Après la commande : la base a passé le panier à « commandé » ; le numéro est oublié, rien d'autre ne part. */
export function cartDone() { clearTimeout(timer); pending = null; setId(null) }
/** Provenance et campagne de la session, envoyées avec la commande. */
export const visit = () => (off() ? { source: null, campaign: null } : { source: source(), campaign: campaign() })
