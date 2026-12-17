import { supabase } from '@/lib/supabase'
import { Product, Review } from '@/lib/types'
import ProductDetailClient from './ProductDetailClient'
import { notFound, permanentRedirect } from 'next/navigation'
import type { Metadata } from 'next'
import { SITE_URL } from '@/lib/site'
import { shareDescription, shareImageVersion, shareTitle } from '@/lib/share'
import { shopPrice } from '@/lib/promo'

export const revalidate = 60

async function getProduct(slug: string) {
  // Try by slug first, then by ID
  let { data } = await supabase
    .from('products')
    .select('*, categories(*)')
    .eq('slug', slug)
    .single()

  if (!data) {
    const res = await supabase
      .from('products')
      .select('*, categories(*)')
      .eq('id', slug)
      .single()
    data = res.data
  }

  return data as Product | null
}

async function getReviews(productId: string) {
  const { data } = await supabase
    .from('reviews')
    .select('*')
    .eq('productId', productId)
    .order('created_at', { ascending: false })
  return (data || []) as Review[]
}

async function getSimilarProducts(categoryId: string, excludeId: string) {
  const { data } = await supabase
    .from('products')
    .select('*, categories(*)')
    .eq('category_id', categoryId)
    .eq('isActive', true)
    .neq('id', excludeId)
    .limit(4)
  return (data || []) as Product[]
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const product = await getProduct(slug)
  if (!product) return { title: 'Produit introuvable' }

  const price = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XOF', maximumFractionDigits: 0 }).format(shopPrice(product))
  const title = `${product.name} - ${price} | Kapital Stores`
  // Aperçu des liens partagés : titre avec le prix payé maintenant, description avec la promo en cours,
  // image dessinée pour l'aperçu (photo, nom, prix, promo, marque), JPEG léger pour WhatsApp.
  const shareT = shareTitle(product)
  const shareD = shareDescription(product)
  const ogImage = {
    url: `${SITE_URL}/og/produit/${product.id}?v=${shareImageVersion(product)}`,
    width: 1200,
    height: 630,
    type: 'image/jpeg',
    alt: shareT,
  }
  const url = `${SITE_URL}/products/${product.slug || slug}`

  return {
    title,
    description: shareD,
    alternates: { canonical: url },
    openGraph: {
      title: shareT,
      description: shareD,
      type: 'website',
      siteName: 'Kapital Stores',
      locale: 'fr_FR',
      url,
      images: [ogImage],
    },
    twitter: {
      card: 'summary_large_image',
      title: shareT,
      description: shareD,
      images: [ogImage],
    },
  }
}

export default async function ProductDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { slug } = await params
  const product = await getProduct(slug)

  if (!product) {
    // Ancienne adresse (fiche renommée, ou adresse recalculée par l'admin avant le 17 déc. 2026) : redirection 308.
    if (/^[a-z0-9-]{1,120}$/.test(slug)) {
      const { data: current } = await supabase.rpc('product_redirect', { p_slug: slug })
      if (typeof current === 'string' && current && current !== slug) {
        // On garde les paramètres (utm_… des liens de campagne) pour que la visite reste attribuée.
        const q = new URLSearchParams()
        for (const [k, v] of Object.entries(await searchParams)) for (const x of [v].flat()) if (x != null) q.append(k, x)
        permanentRedirect(`/products/${current}${q.size ? `?${q}` : ''}`)
      }
    }
    notFound()
  }

  const [reviews, similar] = await Promise.all([
    getReviews(product.id),
    product.category_id ? getSimilarProducts(product.category_id, product.id) : Promise.resolve([]),
  ])

  return <ProductDetailClient product={product} reviews={reviews} similarProducts={similar} />
}
