/** Règles du relais /api/track (sans dépendance, testées par src/lib/track-relay.test.ts). */

export const MAX_BODY = 4096
const KINDS = new Set(['view', 'cart', 'checkout', 'panier'])

/** Pages autorisées : la boutique, ses prévisualisations Vercel, le poste local. */
export function allowedOrigin(h: Headers): boolean {
  let host = ''
  try { host = new URL(h.get('origin') || h.get('referer') || '').hostname.toLowerCase() } catch { return false }
  return host === 'kapitalstores.com' || host === 'www.kapitalstores.com' || host === 'localhost' || host === '127.0.0.1'
    || /^kstores-new(-[a-z0-9-]+)?\.vercel\.app$/.test(host)
}

/** IP vue par Vercel : x-real-ip, sinon la 1re adresse de x-vercel-forwarded-for / x-forwarded-for
    (Vercel remplace ces en-têtes : une valeur envoyée par le client n'arrive pas jusqu'ici). */
export function clientIp(h: Headers): string {
  const first = (v: string | null) => (v || '').split(',')[0].trim()
  return (h.get('x-real-ip') || '').trim() || first(h.get('x-vercel-forwarded-for')) || first(h.get('x-forwarded-for'))
}

/** Appareil de l'équipe (cookie ks_equipe=1 posé par l'admin) : visite non comptée. */
export const isTeam = (h: Headers) => /(?:^|;\s*)ks_equipe=1(?:;|$)/.test(h.get('cookie') || '')

const dec = (v: string | null) => { if (!v) return ''; try { return decodeURIComponent(v) } catch { return v } }
const str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : undefined)

/** Numéro et lignes du panier (aucun prix : le montant est calculé par la base). */
function cartOf(b: Record<string, unknown>) {
  const items = Array.isArray(b.items)
    ? b.items.slice(0, 30).filter(i => i && typeof i === 'object').map(i => {
      const x = i as Record<string, unknown>
      return { product_id: str(x.product_id, 40) ?? '', qty: typeof x.qty === 'number' ? x.qty : 0 }
    })
    : []
  return { cart: str(b.cart, 40) ?? '', items }
}

/** Corps reçu du navigateur + en-têtes Vercel → paramètre p de la fonction SQL track(), ou null s'il n'y a rien à envoyer. */
export function buildTrackPayload(raw: string, h: Headers): Record<string, unknown> | null {
  if (raw.length > MAX_BODY) return null
  let b: unknown
  try { b = JSON.parse(raw) } catch { return null }
  if (!b || typeof b !== 'object' || Array.isArray(b)) return null
  const o = b as Record<string, unknown>
  if (!KINDS.has(o.kind as string)) return null
  return {
    kind: o.kind,
    path: str(o.path, 200) ?? '/',
    product_id: str(o.product_id, 40) ?? null,
    source: str(o.source, 40) ?? 'direct',
    campaign: str(o.campaign, 40) ?? null,
    device: o.device === 'desktop' ? 'desktop' : 'mobile',
    ...(o.kind === 'panier' ? cartOf(o) : {}),
    ip: clientIp(h).slice(0, 64),
    country: (h.get('x-vercel-ip-country') || '').slice(0, 2),
    city: dec(h.get('x-vercel-ip-city')).slice(0, 80),
    region: (h.get('x-vercel-ip-country-region') || '').slice(0, 3),
    ua: (h.get('user-agent') || '').slice(0, 400),
  }
}
