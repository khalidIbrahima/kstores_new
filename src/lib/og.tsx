/* Images d'aperçu des liens (1200 × 630) : fiche produit et carte du site. Serveur seulement (Node : polices lues
   sur disque, photo normalisée et image finale en JPEG par sharp — WhatsApp n'affiche pas les images trop lourdes). */
import 'server-only'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ImageResponse } from 'next/og'
import sharp from 'sharp'
import { promoOf, type PromoFields } from './promo'
import { clip } from './share'

export const OG = { width: 1200, height: 630 }
const C = { night: '#0a0f1a', panel: '#111827', green: '#22c55e', white: '#ffffff', gray: '#9ca3af', dim: '#6b7280', orange: '#fb923c', ink: '#0b1220' }

let fonts: Promise<{ name: string; data: Buffer; weight: 500 | 700 | 900; style: 'normal' | 'italic' }[]> | null = null
function loadFonts() {
  const f = (file: string) => readFile(join(process.cwd(), 'assets/og', file))
  fonts ??= Promise.all([f('archivo-latin-500-normal.woff'), f('archivo-latin-700-normal.woff'), f('archivo-latin-900-italic.woff')])
    .then(([a, b, c]) => [
      { name: 'Archivo', data: a, weight: 500, style: 'normal' },
      { name: 'Archivo', data: b, weight: 700, style: 'normal' },
      { name: 'Archivo', data: c, weight: 900, style: 'italic' },
    ])
  return fonts
}

/** Logo (même dessin que public/logo.svg) en image SVG. */
const LOGO = 'data:image/svg+xml;base64,' + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112.64" fill="#22c55e"/><g transform="translate(256.0 256.0) scale(1.0779) translate(-279 -256)"><g fill="#0b1220"><path d="M124 104h92v304h-92z"/><path d="M208 232 320 104h104L208 352z"/><path d="M230 313 294 241 428 408H322z"/></g><path fill="#ffffff" stroke="#22c55e" stroke-width="16" stroke-linejoin="round" paint-order="stroke" d="M412 168 338 272h42l-30 86 84-11"/></g></svg>`).toString('base64')

const fcfa = (n: number) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(n).replace(/\u202f|\u00a0/g, ' ')

function Brand({ size = 34 }: { size?: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: size * 0.4 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={LOGO} width={size * 1.5} height={size * 1.5} alt="" />
      <div style={{ display: 'flex', fontFamily: 'Archivo', fontWeight: 900, fontStyle: 'italic', fontSize: size, letterSpacing: -0.5 }}>
        <span style={{ color: C.white }}>KAPITAL</span>
        <span style={{ color: C.green }}>STORES</span>
      </div>
    </div>
  )
}

/** Photo du produit, mise à plat sur fond blanc (les photos fournisseurs sont presque toujours sur blanc), en data URL. */
export async function productPhoto(url: string | null | undefined, size = 520): Promise<string | null> {
  if (!url || !/^https:\/\//.test(url)) return null
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) })
    if (!res.ok) return null
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length > 15e6) return null
    const out = await sharp(buf).rotate().resize(size, size, { fit: 'contain', background: '#ffffff' })
      .flatten({ background: '#ffffff' }).jpeg({ quality: 88 }).toBuffer()
    return `data:image/jpeg;base64,${out.toString('base64')}`
  } catch {
    return null
  }
}

export type OgProduct = PromoFields & { name: string; image_url?: string | null; categories?: { name?: string | null } | null }

export async function productCard(p: OgProduct, photo: string | null) {
  const promo = promoOf(p)
  const live = promo.state === 'live'
  // Espaces spéciaux (insécables, fines, sans chasse) remplacés : sinon glyphe manquant et pas de retour à la ligne.
  const tidy = (t: string) => t.replace(/[\u00a0\u2000-\u200d\u202f\u205f\u2060\ufeff]/g, ' ').replace(/\s+/g, ' ').trim()
  const name = clip(tidy(p.name), 60)
  const category = p.categories?.name ? tidy(p.categories.name) : null
  const nameSize = name.length <= 26 ? 52 : name.length <= 44 ? 44 : 38
  const end = live && promo.end ? promo.end.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' }) : null
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: C.night, padding: 40, gap: 44, position: 'relative', fontFamily: 'Archivo' }}>
        <div style={{ position: 'absolute', left: 560, top: -220, width: 900, height: 900, borderRadius: 450, background: 'radial-gradient(circle, rgba(34,197,94,0.16) 0%, rgba(34,197,94,0) 65%)', display: 'flex' }} />
        <div style={{ width: 520, height: 550, borderRadius: 32, background: C.white, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'hidden', flexShrink: 0 }}>
          {photo
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={photo} width={490} height={490} alt="" style={{ objectFit: 'contain' }} />
            // eslint-disable-next-line @next/next/no-img-element
            : <img src={LOGO} width={220} height={220} alt="" />}
          {live && (
            <div style={{ position: 'absolute', top: 22, left: 22, display: 'flex', background: C.green, color: C.ink, borderRadius: 16, padding: '6px 18px', fontSize: 44, fontWeight: 900, fontStyle: 'italic' }}>
              −{promo.pct} %
            </div>
          )}
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '8px 0', minWidth: 0 }}>
          <Brand size={30} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {category && <div style={{ display: 'flex', color: C.dim, fontSize: 22, fontWeight: 700, letterSpacing: 3, textTransform: 'uppercase' }}>{category}</div>}
            <div style={{ display: 'flex', flexWrap: 'wrap', wordBreak: 'break-word', color: C.white, fontSize: nameSize, fontWeight: 900, fontStyle: 'italic', lineHeight: 1.06, letterSpacing: -0.5 }}>{name}</div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}>
              <span style={{ color: C.green, fontSize: 72, fontWeight: 900, fontStyle: 'italic', letterSpacing: -1 }}>{fcfa(promo.price)}</span>
              <span style={{ color: C.green, fontSize: 30, fontWeight: 900, fontStyle: 'italic' }}>F CFA</span>
            </div>
            {live && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
                <span style={{ color: C.dim, fontSize: 28, fontWeight: 700, textDecoration: 'line-through' }}>{fcfa(promo.was!)} F CFA</span>
                {end && <span style={{ color: C.orange, fontSize: 26, fontWeight: 700 }}>jusqu’au {end}</span>}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{ display: 'flex', flexShrink: 0, background: C.green, color: C.ink, borderRadius: 999, padding: '10px 24px', fontSize: 26, fontWeight: 700 }}>kapitalstores.com</div>
            <div style={{ display: 'flex', color: C.gray, fontSize: 21, fontWeight: 500, lineHeight: 1.2 }}>Livraison rapide à Dakar</div>
          </div>
        </div>
      </div>
    ),
    { ...OG, fonts: await loadFonts() },
  )
}

export async function siteCard() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: C.night, position: 'relative', fontFamily: 'Archivo' }}>
        <div style={{ position: 'absolute', left: 150, top: -135, width: 900, height: 900, borderRadius: 450, background: 'radial-gradient(circle, rgba(34,197,94,0.18) 0%, rgba(34,197,94,0) 62%)', display: 'flex' }} />
        <Brand size={64} />
        <div style={{ display: 'flex', marginTop: 34, color: C.white, fontSize: 44, fontWeight: 900, fontStyle: 'italic', letterSpacing: -0.5 }}>Tech, électronique et gaming</div>
        <div style={{ display: 'flex', marginTop: 12, color: C.gray, fontSize: 28, fontWeight: 500 }}>Livraison rapide à Dakar et partout au Sénégal · Paiement Wave</div>
        <div style={{ display: 'flex', marginTop: 40, background: C.green, color: C.ink, borderRadius: 999, padding: '14px 34px', fontSize: 30, fontWeight: 700 }}>kapitalstores.com</div>
      </div>
    ),
    { ...OG, fonts: await loadFonts() },
  )
}

/** Image finale en JPEG (≈ 60 à 150 Ko au lieu de plusieurs centaines en PNG avec photo). */
export async function asJpeg(img: ImageResponse, quality = 86) {
  const png = Buffer.from(await img.arrayBuffer())
  return sharp(png).jpeg({ quality, mozjpeg: true }).toBuffer()
}
