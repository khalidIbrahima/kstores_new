'use client'

import { useState, useEffect, use, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { adminQuery } from '@/lib/admin-query'
import { adminFetch } from '@/lib/admin-fetch'
import { Product } from '@/lib/types'
import { formatPrice } from '@/lib/utils'
import {
  ArrowLeft, Loader2, ExternalLink, Copy, Check, Trash2,
  Eye, EyeOff, Tag, Package, BarChart3, Star, Calendar,
  ShoppingCart, Edit3, Instagram, Link2, Clapperboard
} from 'lucide-react'
import dynamic from 'next/dynamic'
import { basePrice, promoOf } from '@/lib/promo'
import ProductForm, { ProductFormData } from '@/components/admin/ProductForm'
import InstagramVisualModal from '@/components/admin/InstagramVisualModal'
import CampaignLinkBuilder from '@/components/admin/stats/CampaignLinkBuilder'
import type { VisualProduct } from '@/lib/instagram-visual'
import type { Variant } from '@/components/admin/ProductVariantsManager'

// Feuille « Vidéo » : chargée seulement à l'ouverture (le moteur vidéo est lui-même chargé à la demande)
const VideoSheet = dynamic(() => import('@/components/admin/VideoSheet'), { ssr: false })

type Tab = 'overview' | 'edit'

// Montant et devise séparés par une espace normale pour pouvoir passer à la ligne sur mobile.
function PriceText({ value }: { value: number }) {
  const s = formatPrice(value)
  const m = s.match(/^(.*?)\s*(F\s*CFA)$/)
  if (!m) return <>{s}</>
  return <>{m[1]} <span className="whitespace-nowrap">{m[2]}</span></>
}

interface ReviewStats {
  count: number
  avg: number
}

interface OrderCount {
  count: number
}

export default function EditProduct({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [product, setProduct] = useState<Product | null>(null)
  const [initialData, setInitialData] = useState<ProductFormData | null>(null)
  const [tab, setTab] = useState<Tab>('overview')
  const [cloning, setCloning] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [copied, setCopied] = useState(false)
  const [reviewStats, setReviewStats] = useState<ReviewStats>({ count: 0, avg: 0 })
  const [orderCount, setOrderCount] = useState(0)
  const [selectedImage, setSelectedImage] = useState(0)
  const [showVisual, setShowVisual] = useState(false)
  const [showLink, setShowLink] = useState(false)
  const [showVideo, setShowVideo] = useState(false)
  const visualProduct = useMemo<VisualProduct | null>(() => {
    if (!product) return null
    const promo = promoOf(product)
    return {
      name: product.name,
      price: promo.price,
      oldPrice: promo.was,
      promoPercentage: promo.state === 'live' ? promo.pct : null,
      imageUrl: product.image_url || null,
      categoryName: product.categories?.name ?? null,
    }
  }, [product])

  useEffect(() => {
    const fetchAll = async () => {
      const [prodRes, reviewRes, orderRes, variantsRes] = await Promise.all([
        supabase.from('products').select('*, categories(name, slug)').eq('id', id).single(),
        supabase.from('reviews').select('rate').eq('productId', id),
        adminQuery('order_items', { select: 'id', count: 'exact', head: true, filters: [['product_id', 'eq', id]] }),
        supabase.from('product_variants').select('*, product_variant_options(*)').eq('product_id', id).order('display_order'),
      ])

      if (prodRes.data) {
        const p = prodRes.data as Product
        setProduct(p)
        setInitialData({
          name: p.name,
          description: p.description || '',
          price: String(basePrice(p)), // prix normal (old_price pendant une promo)
          image_url: p.image_url,
          image_url1: p.image_url1 || '',
          image_url2: p.image_url2 || '',
          image_url3: p.image_url3 || '',
          image_url4: p.image_url4 || '',
          category_id: p.category_id || '',
          stock: String(p.stock ?? p.inventory ?? 0),
          isActive: p.isActive !== false,
          promotion_active: p.promotion_active === true,
          promotion_percentage: p.promotion_percentage ? String(p.promotion_percentage) : '',
          promotion_start_date: p.promotion_start_date ? p.promotion_start_date.slice(0, 16) : '',
          promotion_end_date: p.promotion_end_date ? p.promotion_end_date.slice(0, 16) : '',
          colors: Array.isArray(p.colors) ? (p.colors as string[]) : [],
          variants: (variantsRes.data || []).map((v: Record<string, unknown>) => ({
            id: v.id as string,
            name: v.name as string,
            display_order: (v.display_order as number) || 0,
            options: ((v.product_variant_options as Record<string, unknown>[]) || []).map((o: Record<string, unknown>) => ({
              id: o.id as string,
              name: o.name as string,
              image_url: (o.image_url as string) || '',
              display_order: (o.display_order as number) || 0,
              stock: o.stock != null ? Number(o.stock) : null,
            })),
          })) as Variant[],
        })
      }

      if (reviewRes.data && reviewRes.data.length > 0) {
        const rates = reviewRes.data.map(r => Number(r.rate) || 0)
        setReviewStats({ count: rates.length, avg: rates.reduce((a, b) => a + b, 0) / rates.length })
      }

      setOrderCount((orderRes as OrderCount).count || 0)
      setLoading(false)
    }
    fetchAll()
  }, [id])

  const generateSlug = (name: string) =>
    name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')

  const handleSubmit = async (form: ProductFormData) => {
    const res = await adminFetch(`/api/admin/products/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        name: form.name,
        description: form.description || null,
        price: Number(form.price),
        // Prix normal envoyé aussi dans old_price quand une promo est ou était active : la base en déduit le prix remisé,
        // ou le remet en prix de vente à la désactivation. Sans promo : old_price vidé.
        old_price: form.promotion_active || product?.promotion_active ? Number(form.price) : null,
        image_url: form.image_url,
        image_url1: form.image_url1 || null,
        image_url2: form.image_url2 || null,
        image_url3: form.image_url3 || null,
        image_url4: form.image_url4 || null,
        category_id: form.category_id || null,
        stock: Number(form.stock) || 0,
        inventory: Number(form.stock) || 0,
        isActive: form.isActive,
        promotion_active: form.promotion_active,
        promotion_percentage: form.promotion_active && form.promotion_percentage ? parseInt(String(form.promotion_percentage)) : null,
        promotion_start_date: form.promotion_active && form.promotion_start_date ? form.promotion_start_date : null,
        promotion_end_date: form.promotion_active && form.promotion_end_date ? form.promotion_end_date : null,
        colors: form.colors.length > 0 ? form.colors : null,
        slug: generateSlug(form.name),
      }),
    })
    if (!res.ok) {
      const err = await res.json().catch(() => ({})) as { error?: string }
      alert('Erreur: ' + (err.error || `${res.status}`))
      throw new Error(err.error || `${res.status}`)
    }

    await saveVariants(id, form.variants)

    router.refresh()
    router.push('/admin/products')
  }

  const saveVariants = async (productId: string, variants: Variant[]) => {
    // Read current state via supabase (read-only)
    const { data: existing } = await supabase.from('product_variants').select('id').eq('product_id', productId)
    const existingIds = new Set((existing || []).map(v => v.id))

    const keptVariantIds = new Set<string>()

    for (const variant of variants) {
      const isTemp = variant.id.startsWith('temp-')

      let variantId: string
      if (isTemp) {
        const res = await adminFetch('/api/admin/product-variants', {
          method: 'POST',
          body: JSON.stringify({ product_id: productId, name: variant.name, display_order: variant.display_order }),
        })
        const json = await res.json().catch(() => ({})) as { variant?: { id: string } }
        if (!res.ok || !json.variant) continue
        variantId = json.variant.id
      } else {
        await adminFetch(`/api/admin/product-variants/${variant.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ name: variant.name, display_order: variant.display_order }),
        })
        variantId = variant.id
      }
      keptVariantIds.add(variantId)

      const { data: existingOpts } = await supabase.from('product_variant_options').select('id').eq('variant_id', variantId)
      const keptOptionIds = new Set<string>()

      for (const option of variant.options) {
        const isOptTemp = option.id.startsWith('temp-')
        const stockVal = option.stock != null ? Math.max(0, Math.floor(Number(option.stock))) : null

        if (isOptTemp) {
          const res = await adminFetch('/api/admin/product-variant-options', {
            method: 'POST',
            body: JSON.stringify({
              option: {
                variant_id: variantId, name: option.name, image_url: option.image_url || null,
                display_order: option.display_order, stock: stockVal,
              },
            }),
          })
          const json = await res.json().catch(() => ({})) as { option?: { id: string } }
          if (res.ok && json.option) keptOptionIds.add(json.option.id)
        } else {
          await adminFetch(`/api/admin/product-variant-options/${option.id}`, {
            method: 'PATCH',
            body: JSON.stringify({
              name: option.name, image_url: option.image_url || null,
              display_order: option.display_order, stock: stockVal,
            }),
          })
          keptOptionIds.add(option.id)
        }
      }

      const removedOpts = (existingOpts || []).filter(o => !keptOptionIds.has(o.id)).map(o => o.id)
      if (removedOpts.length > 0) {
        await adminFetch('/api/admin/product-variant-options/bulk-delete', {
          method: 'POST',
          body: JSON.stringify({ ids: removedOpts }),
        })
      }
    }

    const removedVariants = [...existingIds].filter(vid => !keptVariantIds.has(vid))
    if (removedVariants.length > 0) {
      await adminFetch('/api/admin/product-variant-options/bulk-delete', {
        method: 'POST',
        body: JSON.stringify({ variant_ids: removedVariants }),
      })
      for (const vid of removedVariants) {
        await adminFetch(`/api/admin/product-variants/${vid}`, { method: 'DELETE' })
      }
    }
  }

  const handleClone = async () => {
    if (!initialData) return
    setCloning(true)
    const res = await adminFetch(`/api/admin/products/${id}/clone`, { method: 'POST' })
    const json = await res.json().catch(() => ({})) as { product?: Product; error?: string }
    setCloning(false)
    if (!res.ok || !json.product) {
      alert('Erreur: ' + (json.error || `${res.status}`))
      return
    }
    router.push(`/admin/products/${json.product.id}`)
  }

  const handleDelete = async () => {
    if (!confirm('Supprimer definitivement ce produit ?')) return
    setDeleting(true)
    const res = await adminFetch(`/api/admin/products/${id}`, { method: 'DELETE' })
    if (res.ok) {
      router.push('/admin/products')
    } else {
      const err = await res.json().catch(() => ({})) as { error?: string }
      alert('Erreur: ' + (err.error || `${res.status}`))
      setDeleting(false)
    }
  }

  const toggleActive = async () => {
    if (!product) return
    const newActive = !product.isActive
    await adminFetch(`/api/admin/products/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: newActive }),
    })
    setProduct(prev => prev ? { ...prev, isActive: newActive } : null)
    if (initialData) setInitialData({ ...initialData, isActive: newActive })
  }

  const copyId = () => {
    navigator.clipboard.writeText(id)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 text-green-400 animate-spin" />
      </div>
    )
  }

  if (!product || !initialData) {
    return (
      <div className="text-center py-20">
        <p className="text-gray-500">Produit introuvable</p>
        <Link href="/admin/products" className="text-green-400 hover:text-green-300 text-sm mt-2 inline-block">
          Retour aux produits
        </Link>
      </div>
    )
  }

  const images = [product.image_url, product.image_url1, product.image_url2, product.image_url3, product.image_url4].filter(Boolean) as string[]
  const stock = product.stock ?? product.inventory ?? 0
  const promo = promoOf(product)
  const hasPromo = promo.state === 'live'
  const promoLabel = promo.state === 'scheduled' ? 'Programmée' : promo.state === 'ended' ? 'Terminée' : null
  const slug = product.slug || product.id

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="space-y-3">
        {/* Top row: back + title */}
        <div className="flex items-start gap-3">
          <Link href="/admin/products" aria-label="Retour aux produits" className="text-gray-400 hover:text-white p-2 rounded-lg hover:bg-gray-800 shrink-0 mt-0.5">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="min-w-0 break-words text-lg leading-snug sm:text-2xl sm:leading-(--text-2xl--line-height) font-black text-white sm:truncate">{product.name}</h1>
              <button
                onClick={toggleActive}
                className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 pointer-coarse:px-2.5 pointer-coarse:py-1.5 rounded-full text-[11px] font-medium transition-colors ${
                  product.isActive !== false
                    ? 'bg-green-400/10 text-green-400 hover:bg-green-400/20'
                    : 'bg-gray-700 text-gray-400 hover:bg-gray-600'
                }`}
              >
                {product.isActive !== false ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                {product.isActive !== false ? 'Actif' : 'Masque'}
              </button>
            </div>
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              <button onClick={copyId} className="text-gray-600 hover:text-gray-400 text-xs flex items-center gap-1 font-mono pointer-coarse:py-1.5">
                {copied ? <Check className="w-3 h-3 text-green-400" /> : <Copy className="w-3 h-3" />}
                {id.slice(0, 8)}
              </button>
              {product.categories && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-blue-400/10 text-blue-400">{product.categories.name}</span>
              )}
              {promo.state !== 'none' && (
                <span className={`text-xs px-2 py-0.5 rounded-full flex items-center gap-1 ${hasPromo ? 'bg-orange-400/10 text-orange-400' : 'bg-gray-700/40 text-gray-400'}`}>
                  <Tag className="w-2.5 h-2.5" />-{promo.pct}%{promoLabel ? ` · ${promoLabel}` : ''}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Action buttons — wrap on mobile */}
        <div className="flex items-center gap-2 flex-wrap">
          <Link
            href={`/products/${slug}`}
            target="_blank"
            className="flex items-center gap-1.5 px-3 py-2.5 sm:py-2 text-xs sm:text-sm text-gray-400 hover:text-white border border-gray-700 hover:border-gray-500 rounded-lg transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" /> Boutique
          </Link>
          <button
            onClick={() => setShowVisual(true)}
            className="flex items-center gap-1.5 px-3 py-2.5 sm:py-2 text-xs sm:text-sm text-green-400 border border-green-500/30 hover:border-green-500/50 rounded-lg transition-colors"
          >
            <Instagram className="w-3.5 h-3.5" /> Visuel Instagram
          </button>
          <button
            onClick={() => setShowVideo(true)}
            className="flex items-center gap-1.5 px-3 py-2.5 sm:py-2 text-xs sm:text-sm text-green-400 border border-green-500/30 hover:border-green-500/50 rounded-lg transition-colors"
          >
            <Clapperboard className="w-3.5 h-3.5" /> Vidéo
          </button>
          <button
            onClick={() => setShowLink(true)}
            className="flex items-center gap-1.5 px-3 py-2.5 sm:py-2 text-xs sm:text-sm text-gray-300 hover:text-white border border-gray-700 hover:border-gray-500 rounded-lg transition-colors"
          >
            <Link2 className="w-3.5 h-3.5" /> Lien de campagne
          </button>
          <button
            onClick={handleClone}
            disabled={cloning}
            className="flex items-center gap-1.5 px-3 py-2.5 sm:py-2 text-xs sm:text-sm text-purple-400 border border-purple-500/30 hover:border-purple-500/50 rounded-lg transition-colors disabled:opacity-50"
          >
            <Copy className="w-3.5 h-3.5" /> {cloning ? '...' : 'Cloner'}
          </button>
          <button
            onClick={handleDelete}
            disabled={deleting}
            className="flex items-center gap-1.5 px-3 py-2.5 sm:py-2 text-xs sm:text-sm text-red-400 border border-red-500/30 hover:border-red-500/50 rounded-lg transition-colors disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" /> {deleting ? '...' : 'Supprimer'}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 bg-[#0d1117] border border-gray-800 rounded-lg p-1">
        {([
          { key: 'overview' as Tab, label: 'Apercu', icon: Package },
          { key: 'edit' as Tab, label: 'Modifier', icon: Edit3 },
        ]).map(t => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-colors ${
              tab === t.key ? 'bg-[#111827] text-green-400' : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            <t.icon className="w-4 h-4" /> {t.label}
          </button>
        ))}
      </div>

      {/* Overview Tab */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Left — Images */}
          <div className="min-w-0 lg:col-span-1">
            <div className="bg-[#111827] border border-gray-800 rounded-xl overflow-hidden">
              <div className="relative aspect-square bg-gray-900">
                <Image src={images[selectedImage] || product.image_url} alt="" fill className="object-cover" sizes="400px" />
                {hasPromo && (
                  <span className="absolute top-3 left-3 bg-red-500 text-white text-xs font-bold px-2.5 py-1 rounded-md">
                    -{promo.pct}%
                  </span>
                )}
              </div>
              {images.length > 1 && (
                <div className="flex gap-1 p-2 overflow-x-auto">
                  {images.map((img, i) => (
                    <button
                      key={i}
                      onClick={() => setSelectedImage(i)}
                      className={`relative w-14 h-14 rounded-lg overflow-hidden border-2 transition-all flex-shrink-0 ${
                        selectedImage === i ? 'border-green-500' : 'border-gray-700 hover:border-gray-500'
                      }`}
                    >
                      <Image src={img} alt="" fill className="object-cover" sizes="56px" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right — Info */}
          <div className="min-w-0 lg:col-span-2 space-y-4">
            {/* Price + Stock Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="min-w-0 bg-[#111827] border border-gray-800 rounded-xl p-3 sm:p-4">
                <p className="text-gray-500 text-xs mb-1">Prix</p>
                <p className="text-green-400 font-bold text-base sm:text-lg"><PriceText value={promo.price} /></p>
                {hasPromo && <p className="text-gray-600 text-xs line-through">{formatPrice(promo.was)}</p>}
              </div>
              <div className="min-w-0 bg-[#111827] border border-gray-800 rounded-xl p-3 sm:p-4">
                <p className="text-gray-500 text-xs mb-1">Stock</p>
                <p className={`font-bold text-lg ${stock > 10 ? 'text-green-400' : stock > 0 ? 'text-yellow-400' : 'text-red-400'}`}>
                  {stock}
                </p>
                <p className="text-gray-600 text-xs">{stock === 0 ? 'Rupture' : stock < 10 ? 'Faible' : 'En stock'}</p>
              </div>
              <div className="min-w-0 bg-[#111827] border border-gray-800 rounded-xl p-3 sm:p-4">
                <p className="text-gray-500 text-xs mb-1">Avis</p>
                <div className="flex items-center gap-1.5">
                  <Star className={`w-4 h-4 ${reviewStats.count > 0 ? 'text-yellow-400 fill-yellow-400' : 'text-gray-600'}`} />
                  <span className="text-white font-bold text-lg">{reviewStats.count > 0 ? reviewStats.avg.toFixed(1) : '—'}</span>
                </div>
                <p className="text-gray-600 text-xs">{reviewStats.count} avis</p>
              </div>
              <div className="min-w-0 bg-[#111827] border border-gray-800 rounded-xl p-3 sm:p-4">
                <p className="text-gray-500 text-xs mb-1">Ventes</p>
                <div className="flex items-center gap-1.5">
                  <ShoppingCart className="w-4 h-4 text-blue-400" />
                  <span className="text-white font-bold text-lg">{orderCount}</span>
                </div>
                <p className="text-gray-600 text-xs">commandes</p>
              </div>
            </div>

            {/* Description */}
            <div className="bg-[#111827] border border-gray-800 rounded-xl p-4 sm:p-5">
              <h3 className="text-white font-bold text-sm mb-2">Description</h3>
              <p className="text-gray-400 text-sm leading-relaxed whitespace-pre-line break-words line-clamp-6">
                {product.description || 'Aucune description'}
              </p>
            </div>

            {/* Details Grid */}
            <div className="bg-[#111827] border border-gray-800 rounded-xl p-4 sm:p-5">
              <h3 className="text-white font-bold text-sm mb-3">Details</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-3 gap-x-6 text-sm [&>div]:gap-3 [&>div>span:first-child]:shrink-0 [&>div>span:last-child]:min-w-0 [&>div>span:last-child]:text-right [&>div>span:last-child]:break-words">
                <div className="flex justify-between">
                  <span className="text-gray-500">Categorie</span>
                  <span className="text-white">{product.categories?.name || '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Slug</span>
                  <span className="text-gray-400 font-mono text-xs break-all">{slug}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Cree le</span>
                  <span className="text-gray-400">{new Date(product.created_at).toLocaleDateString('fr-FR')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Statut</span>
                  <span className={product.isActive !== false ? 'text-green-400' : 'text-gray-500'}>
                    {product.isActive !== false ? 'Actif' : 'Masque'}
                  </span>
                </div>
                {promo.state !== 'none' && (
                  <>
                    <div className="flex justify-between">
                      <span className="text-gray-500">Promo</span>
                      <span className={hasPromo ? 'text-orange-400' : 'text-gray-400'}>-{promo.pct}%{promoLabel ? ` · ${promoLabel}` : ' · En cours'}</span>
                    </div>
                    {promo.start && (
                      <div className="flex justify-between">
                        <span className="text-gray-500">Début promo</span>
                        <span className="text-gray-400 flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {promo.start.toLocaleDateString('fr-FR', { timeZone: 'UTC' })}
                        </span>
                      </div>
                    )}
                    {promo.end && (
                      <div className="flex justify-between">
                        <span className="text-gray-500">Fin promo</span>
                        <span className="text-gray-400 flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {promo.end.toLocaleDateString('fr-FR', { timeZone: 'UTC' })}
                        </span>
                      </div>
                    )}
                    {!hasPromo && <p className="text-xs text-gray-500">Hors de ses dates : prix normal affiché et facturé.</p>}
                  </>
                )}
              </div>

              {/* Colors */}
              {Array.isArray(product.colors) && product.colors.length > 0 && (
                <div className="mt-4 pt-3 border-t border-gray-800">
                  <p className="text-gray-500 text-xs mb-2">Couleurs</p>
                  <div className="flex flex-wrap gap-2">
                    {(product.colors as string[]).map((color, i) => (
                      <div key={i} className="w-7 h-7 rounded-full border-2 border-gray-600" style={{ backgroundColor: color }} title={color} />
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Quick Edit Button */}
            <button
              onClick={() => setTab('edit')}
              className="w-full bg-green-500 hover:bg-green-600 text-black font-bold py-3 rounded-lg flex items-center justify-center gap-2 transition-colors"
            >
              <Edit3 className="w-4 h-4" /> Modifier ce produit
            </button>
          </div>
        </div>
      )}

      {/* Edit Tab */}
      {tab === 'edit' && (
        <div>
          <ProductForm
            initialData={initialData}
            submitLabel="Enregistrer"
            onSubmit={handleSubmit}
            onCancel={() => setTab('overview')}
          />
        </div>
      )}

      {showVisual && visualProduct && (
        <InstagramVisualModal product={visualProduct} onClose={() => setShowVisual(false)} />
      )}
      {showVideo && product && <VideoSheet product={product} onClose={() => setShowVideo(false)} />}
      {showLink && product && (
        <CampaignLinkBuilder product={{ id: product.id, name: product.name, slug: product.slug }} onClose={() => setShowLink(false)} />
      )}
    </div>
  )
}
