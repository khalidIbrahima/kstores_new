'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight, Loader2, Package } from 'lucide-react'
import { adminFetch } from '@/lib/admin-fetch'
import { formatPrice } from '@/lib/utils'
import PeriodBar, { periodOf, type Period } from '@/components/admin/stats/PeriodBar'
import { Card, Empty } from '@/components/admin/stats/Card'
import BarList from '@/components/admin/stats/BarList'
import { countryName, nf, sourceLabel } from '@/components/admin/stats/labels'
import type { CartStatus, CartsData } from '@/components/admin/stats/types'

const STATUS: Record<CartStatus, { label: string; cls: string }> = {
  commande: { label: 'Commandé', cls: 'text-green-400 bg-green-400/10' },
  en_cours: { label: 'En cours', cls: 'text-blue-300 bg-blue-400/10' },
  abandonne: { label: 'Abandonné', cls: 'text-yellow-300 bg-yellow-400/10' },
}
type Filter = 'tous' | CartStatus
const FILTERS: [Filter, string][] = [['tous', 'Tous'], ['abandonne', 'Abandonnés'], ['en_cours', 'En cours'], ['commande', 'Commandés']]
const PAGE = 20

export default function AdminCarts() {
  const [period, setPeriod] = useState<Period>(() => periodOf('7d'))
  const [data, setData] = useState<CartsData | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<Filter>('tous')
  const [page, setPage] = useState(0)

  const load = useCallback(async (p: Period) => {
    setLoading(true)
    setError('')
    try {
      const res = await adminFetch(`/api/admin/carts?from=${p.from}&to=${p.to}`, { cache: 'no-store' })
      const json = (await res.json().catch(() => ({}))) as { carts?: CartsData; error?: string }
      if (!res.ok || !json.carts) throw new Error(json.error || `Erreur ${res.status}`)
      setData(json.carts)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Chargement impossible.')
    }
    setLoading(false)
  }, [])

  useEffect(() => { load(period) }, [load, period])

  const list = useMemo(() => (data?.list || []).filter(c => filter === 'tous' || c.status === filter), [data, filter])
  const pages = Math.max(1, Math.ceil(list.length / PAGE))
  const current = Math.min(page, pages - 1)
  const shown = list.slice(current * PAGE, current * PAGE + PAGE)
  const t = data?.totals

  const choosePeriod = (p: Period) => { setPage(0); setPeriod(p) }
  const chooseFilter = (f: Filter) => { setPage(0); setFilter(f) }

  return (
    <div className="space-y-4 pb-16">
      <div>
        <h1 className="text-lg sm:text-2xl font-black text-white">Paniers</h1>
        <p className="text-gray-500 text-xs mt-0.5">Paniers anonymes : aucun nom ni numéro, seulement le contenu, le lieu estimé et la provenance</p>
      </div>

      <PeriodBar value={period} onChange={choosePeriod} onRefresh={() => load(period)} refreshing={loading}
        presets={['today', '7d', '30d', '90d']} allowCustom={false} />

      {error && <p role="alert" className="text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-3">{error}</p>}
      {!data && loading && <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 text-green-400 animate-spin" /></div>}

      {data && t && (
        <div className={`space-y-4 transition-opacity ${loading ? 'opacity-60' : ''}`}>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              { label: 'Paniers', value: nf(t.carts), note: t.open ? `dont ${nf(t.open)} en cours` : undefined },
              { label: 'Commandés', value: nf(t.ordered) },
              { label: 'Abandonnés', value: nf(t.abandoned), note: 'pas touchés depuis 24 h' },
              { label: "Taux d'abandon", value: t.abandon_rate === null ? '–' : `${Math.round(t.abandon_rate * 100)} %`, note: 'abandonnés / (abandonnés + commandés)' },
              { label: 'Montant abandonné', value: formatPrice(t.value_abandoned), wide: true },
            ].map(k => (
              <div key={k.label} className={`min-w-0 bg-[#111827] border border-gray-800 rounded-xl p-3 sm:p-4 ${k.wide ? 'col-span-2 lg:col-span-1' : ''}`}>
                <p className="text-gray-400 text-xs truncate">{k.label}</p>
                <p className="mt-1 text-xl sm:text-2xl font-black text-white tabular-nums whitespace-nowrap">{k.value}</p>
                {k.note && <p className="text-[11px] text-gray-500 mt-0.5">{k.note}</p>}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            <Card title="Par campagne">
              {!data.campaigns.length ? <Empty /> : (
                <div className="-mx-1 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-[11px] uppercase tracking-wide text-gray-500">
                        <th className="font-medium px-1 pb-2">Campagne</th>
                        <th className="font-medium px-1 pb-2 text-right">Paniers</th>
                        <th className="font-medium px-1 pb-2 text-right">Commandés</th>
                        <th className="font-medium px-1 pb-2 text-right">Abandonnés</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.campaigns.map(c => (
                        <tr key={`${c.campaign}|${c.source}`} className="border-t border-gray-800">
                          <td className="px-1 py-2">
                            <p className="font-semibold text-gray-100 [overflow-wrap:anywhere]">{c.campaign ?? <span className="whitespace-nowrap">Sans campagne</span>}</p>
                            <p className="text-xs text-gray-500">{sourceLabel(c.source)}</p>
                          </td>
                          <td className="px-1 py-2 text-right tabular-nums text-gray-200">{nf(c.carts)}</td>
                          <td className="px-1 py-2 text-right tabular-nums text-gray-200">{nf(c.ordered)}</td>
                          <td className="px-1 py-2 text-right tabular-nums text-gray-200">{nf(c.abandoned)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
            <Card title="Produits les plus abandonnés">
              <BarList total={0} showPct={false} unit="paniers" rows={data.products.map(p => ({
                key: p.id, n: p.carts, label: <span>{p.name} <span className="text-gray-500">· qté {nf(p.qty)}</span></span>,
              }))} />
            </Card>
          </div>

          <Card title="Liste des paniers" aside={<span className="text-xs text-gray-500 tabular-nums">{nf(list.length)}</span>}>
            <div className="flex gap-1 overflow-x-auto -mx-1 px-1 pb-3" role="group" aria-label="Filtrer par statut">
              {FILTERS.map(([k, l]) => (
                <button key={k} type="button" aria-pressed={filter === k} onClick={() => chooseFilter(k)}
                  className={`min-h-10 shrink-0 px-3 rounded-full text-xs font-semibold border transition-colors ${filter === k
                    ? 'border-green-500 bg-green-500/10 text-green-400' : 'border-gray-700 text-gray-400 hover:text-white'}`}>
                  {l}
                </button>
              ))}
            </div>
            {!shown.length ? <Empty>Aucun panier pour ce filtre.</Empty> : (
              <ul className="divide-y divide-gray-800">
                {shown.map(c => <CartRow key={c.id} cart={c} />)}
              </ul>
            )}
            <Pager page={current} pages={pages} onPage={setPage} />
          </Card>
        </div>
      )}
    </div>
  )
}

function CartRow({ cart }: { cart: CartsData['list'][number] }) {
  const first = cart.items[0]
  const qty = cart.items.reduce((s, i) => s + i.qty, 0)
  const st = STATUS[cart.status]
  const place = [cart.city, cart.region && cart.region !== cart.city ? cart.region : null].filter(Boolean).join(', ')
    || (cart.country ? countryName(cart.country) : 'Lieu inconnu')
  const when = new Date(cart.updated_at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  return (
    <li className="py-3 flex gap-3">
      <div className="w-14 h-14 shrink-0 rounded-lg bg-gray-900 border border-gray-800 overflow-hidden grid place-items-center">
        {first?.image_url
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={first.image_url} alt="" className="w-full h-full object-cover" loading="lazy" />
          : <Package className="w-6 h-6 text-gray-600" aria-hidden />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-semibold text-gray-100 line-clamp-2">
            {first?.name ?? 'Produit supprimé'}
            {cart.items.length > 1 && <span className="text-gray-500 font-normal"> + {cart.items.length - 1} autre{cart.items.length > 2 ? 's' : ''}</span>}
          </p>
          <span className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-semibold ${st.cls}`}>{st.label}</span>
        </div>
        <p className="mt-0.5 text-xs text-gray-400 tabular-nums">
          Qté {nf(qty)} · <span className="text-gray-200 font-semibold">{formatPrice(cart.value)}</span> · {when}
        </p>
        <p className="mt-0.5 text-xs text-gray-500 truncate">
          {place} · {sourceLabel(cart.source)}{cart.campaign ? ` · ${cart.campaign}` : ''}
          {cart.status === 'commande' && cart.order_id && (
            <> · <Link href={`/admin/orders/${cart.order_id}`} className="text-green-400 hover:text-green-300">#{cart.order_id.slice(0, 8).toUpperCase()}</Link></>
          )}
        </p>
      </div>
    </li>
  )
}

/** Pagination par 20 : précédent / suivant ; numéros de page sur ordinateur, « Page x sur n » sur téléphone. */
function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  if (pages <= 1) return null
  const keep = [...new Set([0, pages - 1, page - 1, page, page + 1].filter(i => i >= 0 && i < pages))].sort((a, b) => a - b)
  const nums: (number | null)[] = []
  keep.forEach((i, k) => { if (k && i - keep[k - 1] > 1) nums.push(null); nums.push(i) })
  const go = (p: number) => { onPage(p); requestAnimationFrame(() => document.getElementById('paniers-liste')?.scrollIntoView({ block: 'start' })) }
  const arrow = 'min-h-11 min-w-11 inline-flex items-center justify-center gap-1 px-3 rounded-lg border border-gray-700 text-gray-300 hover:text-white text-sm disabled:opacity-30'
  return (
    <nav id="paniers-liste" aria-label="Pages des paniers" className="mt-3 pt-3 border-t border-gray-800 flex items-center justify-between gap-2">
      <button type="button" className={arrow} disabled={page === 0} onClick={() => go(page - 1)} aria-label="Page précédente">
        <ChevronLeft className="w-4 h-4" /><span className="hidden sm:inline">Précédent</span>
      </button>
      <span className="sm:hidden text-xs text-gray-400">Page {page + 1} sur {pages}</span>
      <span className="hidden sm:flex items-center gap-1">
        {nums.map((n, k) => n === null
          ? <span key={`g${k}`} className="px-1 text-gray-600">…</span>
          : <button key={n} type="button" aria-current={n === page ? 'page' : undefined} onClick={() => go(n)}
              className={`min-h-10 min-w-10 rounded-lg text-sm tabular-nums ${n === page ? 'bg-green-500 text-black font-bold' : 'text-gray-300 hover:bg-gray-800'}`}>{n + 1}</button>)}
      </span>
      <button type="button" className={arrow} disabled={page >= pages - 1} onClick={() => go(page + 1)} aria-label="Page suivante">
        <span className="hidden sm:inline">Suivant</span><ChevronRight className="w-4 h-4" />
      </button>
    </nav>
  )
}
