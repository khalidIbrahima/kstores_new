// Pure rules shared by the order routes (no imports, so the unit tests run with plain Node).

export const MAX_LINES = 30
export const MAX_QTY = 50

export interface CheckoutInput {
  name: string
  phone: string
  email: string | null
  address: string
  geo: { latitude: number; longitude: number } | null
  items: { product_id: string; quantity: number }[]
  turnstileToken: string | null
  /** Statistiques (facultatifs, nettoyés ; la base les revalide). */
  source: string | null
  campaign: string | null
  cart: string | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function isUuid(v: unknown): v is string {
  return typeof v === 'string' && UUID.test(v)
}

function text(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null
  const t = v.trim().replace(/\s+/g, ' ')
  return t.length > 0 && t.length <= max ? t : null
}

/** Validates the checkout form. Prices are not read: the database sets them. */
export function parseCheckout(body: unknown): { ok: true; value: CheckoutInput } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Requête invalide.' }
  const b = body as Record<string, unknown>

  const name = text(b.name, 120)
  if (!name) return { ok: false, error: 'Indiquez votre nom.' }
  const phone = text(b.phone, 30)
  if (!phone || phoneDigits(phone).length < 7) return { ok: false, error: 'Indiquez un numéro de téléphone valide.' }
  const address = text(b.address, 300)
  if (!address) return { ok: false, error: 'Indiquez votre adresse de livraison.' }

  let email: string | null = null
  if (typeof b.email === 'string' && b.email.trim()) {
    email = b.email.trim().toLowerCase()
    if (email.length > 200 || !EMAIL.test(email)) return { ok: false, error: "L'adresse e-mail n'est pas valide." }
  }

  let geo: CheckoutInput['geo'] = null
  if (b.geo && typeof b.geo === 'object') {
    const g = b.geo as Record<string, unknown>
    const lat = Number(g.latitude)
    const lng = Number(g.longitude)
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      geo = { latitude: lat, longitude: lng }
    }
  }

  if (!Array.isArray(b.items) || b.items.length === 0) return { ok: false, error: 'Votre panier est vide.' }
  if (b.items.length > MAX_LINES) return { ok: false, error: `Pas plus de ${MAX_LINES} articles différents par commande.` }
  const merged = new Map<string, number>()
  for (const raw of b.items) {
    const line = raw as Record<string, unknown> | null
    const id = line?.product_id
    const qty = line?.quantity
    if (!isUuid(id)) return { ok: false, error: 'Un article du panier est invalide.' }
    if (typeof qty !== 'number' || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) {
      return { ok: false, error: `Quantité invalide (de 1 à ${MAX_QTY} par article).` }
    }
    merged.set(id.toLowerCase(), (merged.get(id.toLowerCase()) || 0) + qty)
  }
  for (const qty of merged.values()) {
    if (qty > MAX_QTY) return { ok: false, error: `Quantité invalide (de 1 à ${MAX_QTY} par article).` }
  }

  return {
    ok: true,
    value: {
      name, phone, email, address, geo,
      items: [...merged].map(([product_id, quantity]) => ({ product_id, quantity })),
      turnstileToken: typeof b.turnstileToken === 'string' && b.turnstileToken ? b.turnstileToken : null,
      source: typeof b.source === 'string' ? (b.source.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 30) || null) : null,
      campaign: typeof b.campaign === 'string' && /^[a-z0-9_-]{1,40}$/.test(b.campaign) ? b.campaign : null,
      cart: isUuid(b.cart) ? b.cart.toLowerCase() : null,
    },
  }
}

export function phoneDigits(s: string): string {
  return s.replace(/\D/g, '')
}

/**
 * Same phone? Compares the last 9 digits (a Senegalese number without +221 or 00221),
 * so "+221 77 123 45 67", "00221771234567" and "771234567" all match.
 */
export function samePhone(a: unknown, b: unknown): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  const da = phoneDigits(a)
  const db = phoneDigits(b)
  if (da.length < 7 || db.length < 7) return false
  return da.slice(-9) === db.slice(-9)
}

export function sameEmail(a: unknown, b: unknown): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  const x = a.trim().toLowerCase()
  return x.length > 0 && x === b.trim().toLowerCase()
}

/** "#72E417E2", "72e417e2" or a full uuid → the lowercase prefix to look for, or null. */
export function orderRef(q: unknown): string | null {
  if (typeof q !== 'string') return null
  const t = q.trim().replace(/^#/, '').toLowerCase()
  if (UUID.test(t)) return t
  return /^[0-9a-f]{8}$/.test(t) ? t : null
}

const ADDRESS_FIELDS = ['name', 'firstName', 'lastName', 'email', 'phone', 'address', 'city', 'country'] as const
const META_FIELDS = ['shipping_fee', 'admin_discount_amount', 'paid_at', 'payment_link', 'payment_link_expires_at'] as const

export interface PublicOrderItem {
  id: string
  product_id: string | null
  quantity: number
  price: number
  products: { name: string | null; image_url: string | null } | null
}

/** What a customer may see of an order: no internal fields, only what the tracking page and invoice use. */
export function publicOrder(order: Record<string, unknown>, items: Record<string, unknown>[] = []) {
  const addr = (order.shipping_address && typeof order.shipping_address === 'object'
    ? order.shipping_address : {}) as Record<string, unknown>
  const meta = (addr._meta && typeof addr._meta === 'object' ? addr._meta : {}) as Record<string, unknown>
  const shipping_address: Record<string, unknown> = {}
  for (const k of ADDRESS_FIELDS) if (addr[k] != null) shipping_address[k] = addr[k]
  const _meta: Record<string, unknown> = {}
  for (const k of META_FIELDS) if (meta[k] != null) _meta[k] = meta[k]
  if (Object.keys(_meta).length) shipping_address._meta = _meta

  return {
    id: order.id as string,
    created_at: order.created_at as string,
    status: order.status as string,
    total: Number(order.total) || 0,
    payment_status: (order.payment_status as string | null) ?? null,
    payment_method: (order.payment_method as string | null) ?? null,
    shipping_address,
    items: items.map((i): PublicOrderItem => {
      const p = (i.products && typeof i.products === 'object' ? i.products : null) as Record<string, unknown> | null
      return {
        id: i.id as string,
        product_id: (i.product_id as string | null) ?? null,
        quantity: Number(i.quantity) || 0,
        price: Number(i.price) || 0,
        products: p ? { name: (p.name as string | null) ?? null, image_url: (p.image_url as string | null) ?? null } : null,
      }
    }),
  }
}

/** Short summary for a list of search results. */
export function orderSummary(order: Record<string, unknown>) {
  const addr = (order.shipping_address && typeof order.shipping_address === 'object'
    ? order.shipping_address : {}) as Record<string, unknown>
  const name = typeof addr.name === 'string' && addr.name
    ? addr.name
    : [addr.firstName, addr.lastName].filter(v => typeof v === 'string' && v).join(' ')
  return {
    id: order.id as string,
    created_at: order.created_at as string,
    status: order.status as string,
    total: Number(order.total) || 0,
    shipping_address: { name },
  }
}

/** Maps a create_order database error to a message for the customer. */
export function createOrderError(err: { message?: string; details?: string | null } | null): { status: number; error: string; unavailable?: string[] } {
  const msg = err?.message || ''
  if (msg.includes('PRODUCT_UNAVAILABLE')) {
    return {
      status: 409,
      error: "Un article de votre panier n'est plus disponible. Retirez-le puis réessayez.",
      unavailable: (err?.details || '').split(',').filter(Boolean),
    }
  }
  if (msg.includes('INVALID_QUANTITY')) return { status: 400, error: `Quantité invalide (de 1 à ${MAX_QTY} par article).` }
  if (msg.includes('INVALID_ITEMS')) return { status: 400, error: 'Votre panier est vide ou trop grand.' }
  if (msg.includes('INVALID_CUSTOMER')) return { status: 400, error: 'Vérifiez votre nom, votre téléphone et votre adresse.' }
  return { status: 500, error: "La commande n'a pas pu être enregistrée. Réessayez dans un instant." }
}
