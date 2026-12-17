'use client'

import { useEffect, useState } from 'react'
import { Copy, Link2, X } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { slugCampaign } from '@/lib/source'

type Net = 'instagram' | 'facebook' | 'tiktok' | 'whatsapp' | 'google' | 'autre'
const NETS: [Net, string][] = [
  ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['tiktok', 'TikTok'],
  ['whatsapp', 'WhatsApp'], ['google', 'Google'], ['autre', 'Autre'],
]
const SHOP = 'https://kapitalstores.com'

interface Item { id: string; name: string; slug: string | null }

/** Générateur de liens de campagne (repris de Kodda « Lien de campagne ») : réseau, nom de campagne, page → lien copié ;
    pour une pub Meta, les « Paramètres d'URL » à coller (Meta remplit lui-même le réseau : fb, ig, msg, an). */
export default function CampaignLinkBuilder({ product, onClose }: { product?: Item; onClose: () => void }) {
  const [net, setNet] = useState<Net>('instagram')
  const [other, setOther] = useState('')
  const [name, setName] = useState('')
  const [products, setProducts] = useState<Item[]>(product ? [product] : [])
  const [page, setPage] = useState(product?.id ?? '')
  const [copied, setCopied] = useState('')

  useEffect(() => {
    if (product) return
    supabase.from('products').select('id, name, slug').eq('isActive', true).order('name')
      .then(({ data }) => setProducts(((data || []) as Item[]).filter(p => p.slug)))
  }, [product])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [onClose])

  const slug = slugCampaign(name)
  const src = net === 'autre' ? (slugCampaign(other)?.replace(/-/g, '_').slice(0, 30) || 'autre') : net
  const p = products.find(x => x.id === page)
  const target = SHOP + (p?.slug ? `/products/${p.slug}` : '/')
  const link = slug ? `${target}?utm_source=${src}&utm_campaign=${slug}` : ''
  const meta = slug ? `utm_source={{site_source_name}}&utm_medium=paid&utm_campaign=${slug}` : ''

  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(what) } catch { setCopied('erreur') }
    setTimeout(() => setCopied(''), 2500)
  }

  const field = 'w-full min-h-11 bg-gray-800 border border-gray-700 rounded-lg px-3 text-base sm:text-sm text-white outline-none focus:border-green-500'

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="clb-title" onClick={e => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto bg-[#111827] border border-gray-700 rounded-t-2xl sm:rounded-2xl shadow-2xl pb-[env(safe-area-inset-bottom)]">
        <div className="sticky top-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-gray-800 bg-[#111827]">
          <h2 id="clb-title" className="text-white font-bold text-lg flex items-center gap-2"><Link2 className="w-5 h-5 text-green-400" />Lien de campagne</h2>
          <button type="button" onClick={onClose} aria-label="Fermer" className="w-10 h-10 -mr-2 grid place-items-center rounded-lg text-gray-400 hover:text-white hover:bg-gray-800">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 space-y-5">
          <fieldset>
            <legend className="text-xs text-gray-400 mb-2">Réseau</legend>
            <div className="grid grid-cols-3 gap-2">
              {NETS.map(([k, l]) => (
                <button key={k} type="button" aria-pressed={net === k} onClick={() => setNet(k)}
                  className={`min-h-11 rounded-lg border text-sm font-semibold transition-colors ${net === k
                    ? 'border-green-500 bg-green-500/10 text-green-400' : 'border-gray-700 text-gray-300 hover:border-gray-500'}`}>
                  {l}
                </button>
              ))}
            </div>
            {net === 'autre' && (
              <label className="block mt-3 text-xs text-gray-400">Nom du site
                <input value={other} maxLength={30} placeholder="ex. snapchat" onChange={e => setOther(e.target.value)} className={`${field} mt-1`} />
              </label>
            )}
          </fieldset>

          <label className="block text-xs text-gray-400">Nom de la campagne
            <input value={name} maxLength={60} placeholder="ex. Noël 2026" autoComplete="off" onChange={e => setName(e.target.value)} className={`${field} mt-1`} />
            <span className="block mt-1.5 text-gray-500">
              {slug ? <>Dans les statistiques : <b className="font-mono text-green-400">{slug}</b></> : 'Un nom court par pub ou publication.'}
            </span>
          </label>

          {!product && (
            <label className="block text-xs text-gray-400">Page
              <select value={page} onChange={e => setPage(e.target.value)} className={`${field} mt-1`}>
                <option value="">Accueil de la boutique</option>
                {products.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
          )}
          {product && <p className="text-xs text-gray-400">Page : <span className="text-gray-200">{product.name}</span></p>}

          <div className="rounded-xl border border-gray-800 bg-[#0d1117] p-4 space-y-3" aria-live="polite">
            <p className="text-xs font-semibold text-gray-300">Lien à partager</p>
            {link
              ? <code className="block break-all text-xs text-green-300">{link}</code>
              : <p className="text-xs text-gray-500">Donnez un nom à la campagne pour obtenir le lien.</p>}
            <button type="button" disabled={!link} onClick={() => copy(link, 'lien')}
              className="w-full min-h-11 inline-flex items-center justify-center gap-2 rounded-lg bg-green-500 hover:bg-green-400 text-black font-bold text-sm disabled:opacity-40">
              <Copy className="w-4 h-4" />{copied === 'lien' ? 'Lien copié' : 'Copier le lien'}
            </button>
          </div>

          {(net === 'instagram' || net === 'facebook') && (
            <div className="rounded-xl border border-gray-800 p-4 space-y-3">
              <p className="text-xs font-semibold text-gray-300">Paramètres pour Meta Ads</p>
              <p className="text-xs text-gray-500 leading-relaxed">
                Pour une pub Facebook ou Instagram : mettez <b className="text-gray-300">{target.replace(/^https?:\/\//, '')}</b> comme
                lien de la pub, puis collez ceci dans le champ « Paramètres d’URL ». Meta indique seul où la pub a été vue.
              </p>
              {meta ? <code className="block break-all text-xs text-green-300">{meta}</code>
                : <p className="text-xs text-gray-500">Donnez d’abord un nom à la campagne.</p>}
              <button type="button" disabled={!meta} onClick={() => copy(meta, 'meta')}
                className="w-full min-h-11 inline-flex items-center justify-center gap-2 rounded-lg border border-gray-700 text-gray-200 hover:border-gray-500 text-sm font-semibold disabled:opacity-40">
                <Copy className="w-4 h-4" />{copied === 'meta' ? 'Paramètres copiés' : 'Copier les paramètres'}
              </button>
            </div>
          )}
          {copied === 'erreur' && <p role="alert" className="text-xs text-red-400">Copie impossible : sélectionnez le texte à la main.</p>}
        </div>
      </div>
    </div>
  )
}
