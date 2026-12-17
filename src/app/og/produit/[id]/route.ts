/* Image d'aperçu d'une fiche produit (1200 × 630, JPEG), utilisée par les métadonnées de /products/[slug].
   L'adresse porte ?v=<version> (src/lib/share.ts) : quand le prix, la promo ou la photo changent, l'adresse change
   et les réseaux, qui gardent les images en cache, reprennent la nouvelle. */
import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { asJpeg, productCard, productPhoto, type OgProduct } from '@/lib/og'

export const runtime = 'nodejs'

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.redirect(new URL('/opengraph-image', req.url))
  const { data } = await supabase.from('products').select('*, categories(name)').eq('id', id).maybeSingle()
  const p = data as (OgProduct & { isActive?: boolean | null }) | null
  if (!p || p.isActive === false) return NextResponse.redirect(new URL('/opengraph-image', req.url))
  const jpeg = await asJpeg(await productCard(p, await productPhoto(p.image_url)))
  return new Response(new Uint8Array(jpeg), {
    headers: {
      'Content-Type': 'image/jpeg',
      // Mis en cache par Vercel ; l'adresse change avec le contenu (?v=…).
      'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
    },
  })
}
