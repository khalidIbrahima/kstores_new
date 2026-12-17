/* Carte d'aperçu du site (accueil et pages sans image propre). Dessin dans src/lib/og.tsx. */
import { siteCard, OG } from '@/lib/og'

export const runtime = 'nodejs'
export const alt = 'Kapital Stores — tech, électronique et gaming, livraison rapide à Dakar'
export const size = OG
export const contentType = 'image/png'

export default async function OGImage() {
  return siteCard()
}
