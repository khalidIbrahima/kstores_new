'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ChevronDown, Link2, Loader2, ShoppingBag } from 'lucide-react'
import { adminFetch } from '@/lib/admin-fetch'
import { countsMe, setCountMe } from '@/lib/equipe'
import PeriodBar, { periodOf, type Period } from '@/components/admin/stats/PeriodBar'
import { Card, Empty } from '@/components/admin/stats/Card'
import BarList from '@/components/admin/stats/BarList'
import VisitsChart from '@/components/admin/stats/VisitsChart'
import CampaignLinkBuilder from '@/components/admin/stats/CampaignLinkBuilder'
import { countryName, deviceLabel, flag, nf, pct, sourceLabel } from '@/components/admin/stats/labels'
import type { Stats } from '@/components/admin/stats/types'

const fmtDay = (d: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { timeZone: 'UTC', ...opts })

export default function AdminAnalytics() {
  const [period, setPeriod] = useState<Period>(() => periodOf('7d'))
  const [stats, setStats] = useState<Stats | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [maker, setMaker] = useState(false)

  const load = useCallback(async (p: Period) => {
    setLoading(true)
    setError('')
    try {
      const res = await adminFetch(`/api/admin/stats?from=${p.from}&to=${p.to}`, { cache: 'no-store' })
      const json = (await res.json().catch(() => ({}))) as { stats?: Stats; error?: string }
      if (!res.ok || !json.stats) throw new Error(json.error || `Erreur ${res.status}`)
      setStats(json.stats)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Chargement impossible.')
    }
    setLoading(false)
  }, [])

  useEffect(() => { load(period) }, [load, period])

  const points = useMemo(() => (stats?.series || []).map(s => stats?.hourly
    ? { label: `${s.hour}h`, long: `${s.hour} h – ${(s.hour ?? 0) + 1} h`, visitors: s.visitors, views: s.views }
    : { label: fmtDay(s.day!, { day: 'numeric', month: 'short' }), long: fmtDay(s.day!, { weekday: 'long', day: 'numeric', month: 'long' }), visitors: s.visitors, views: s.views }),
  [stats])

  const t = stats?.totals
  const multiDay = !!stats && stats.from !== stats.to

  return (
    <div className="space-y-4 pb-16">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-2xl font-black text-white">Statistiques</h1>
          <p className="text-gray-500 text-xs mt-0.5">Visites, provenance, campagnes et lieux</p>
        </div>
        <div className="flex gap-2">
          <Link href="/admin/paniers" className="min-h-10 inline-flex items-center gap-2 px-3 rounded-lg border border-gray-800 text-gray-300 hover:text-white text-xs font-semibold">
            <ShoppingBag className="w-4 h-4" />Paniers
          </Link>
          <button type="button" onClick={() => setMaker(true)} className="min-h-10 inline-flex items-center gap-2 px-3 rounded-lg bg-green-500 hover:bg-green-400 text-black text-xs font-bold">
            <Link2 className="w-4 h-4" />Lien de campagne
          </button>
        </div>
      </div>

      <PeriodBar value={period} onChange={setPeriod} onRefresh={() => load(period)} refreshing={loading}
        presets={['today', 'yesterday', '7d', '30d']} />

      {error && <p role="alert" className="text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-3">{error}</p>}

      {!stats && loading && <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 text-green-400 animate-spin" /></div>}

      {stats && t && (
        <div className={`space-y-4 transition-opacity ${loading ? 'opacity-60' : ''}`}>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              { label: 'Visiteurs', value: nf(t.visitors), note: multiDay ? 'cumul jour par jour' : 'uniques' },
              { label: 'Pages vues', value: nf(t.views) },
              { label: 'Ajouts au panier', value: nf(t.carts) },
              { label: 'Commandes', value: nf(t.orders), note: 'non annulées' },
              { label: 'Conversion', value: `${(t.conversion * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`, note: 'commandes / visiteurs' },
            ].map((k, i) => (
              <div key={k.label} className={`min-w-0 bg-[#111827] border border-gray-800 rounded-xl p-3 sm:p-4 ${i === 4 ? 'col-span-2 lg:col-span-1' : ''}`}>
                <p className="text-gray-400 text-xs truncate">{k.label}</p>
                <p className="mt-1 text-xl sm:text-2xl font-black text-white tabular-nums">{k.value}</p>
                {k.note && <p className="text-[11px] text-gray-500 mt-0.5">{k.note}</p>}
              </div>
            ))}
          </div>

          <Card title={stats.hourly ? 'Visiteurs par heure' : 'Visiteurs par jour'}>
            {t.visitors === 0 ? <Empty>Aucune visite sur cette période.</Empty> : <VisitsChart points={points} />}
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            <div className="space-y-4 min-w-0">
              <Card title="Provenance">
                <BarList total={t.visitors} rows={stats.sources.map(s => ({ key: s.source, label: sourceLabel(s.source), n: s.visitors }))} />
              </Card>
              <Campaigns stats={stats} onCreate={() => setMaker(true)} />
              <Card title="Appareils">
                <BarList total={t.visitors} rows={stats.devices.map(d => ({ key: d.device, label: deviceLabel(d.device), n: d.visitors }))} />
              </Card>
              <Card title="Produits les plus vus">
                <BarList total={0} showPct={false} unit="vues" rows={stats.products.map(p => ({
                  key: p.id, n: p.views,
                  label: p.slug ? <Link href={`/products/${p.slug}`} target="_blank" className="hover:text-green-400">{p.name}</Link> : p.name,
                }))} />
              </Card>
            </div>
            <div className="space-y-4 min-w-0">
              <Card title="Pays">
                <BarList total={t.visitors} rows={stats.countries.map(c => ({
                  key: c.code ?? '?', n: c.n, label: <span>{flag(c.code)} {countryName(c.code)}</span>,
                }))} />
              </Card>
              <Regions stats={stats} />
              <Card title="Pages">
                <BarList total={0} showPct={false} unit="vues" rows={stats.pages.map(p => ({
                  key: p.path, n: p.views, label: <span className="font-mono text-xs">{p.path}</span>,
                }))} />
              </Card>
            </div>
          </div>

          <div className="space-y-3 text-xs text-gray-500">
            {stats.datacenters > 0 && (
              <p>Centres de données (robots probables) : <b className="text-gray-300">{nf(stats.datacenters)}</b> · non comptés ci-dessus</p>
            )}
            <p>Lieu estimé d’après la connexion internet : la région est fiable, la ville peut correspondre à celle de l’opérateur.</p>
            <CountMe />
          </div>
        </div>
      )}

      {maker && <CampaignLinkBuilder onClose={() => setMaker(false)} />}
    </div>
  )
}

function Campaigns({ stats, onCreate }: { stats: Stats; onCreate: () => void }) {
  const rows = stats.campaigns
  return (
    <Card title="Campagnes" aside={
      <button type="button" onClick={onCreate} className="min-h-10 text-xs font-semibold text-green-400 hover:text-green-300">Créer un lien</button>
    }>
      {!rows.length ? (
        <Empty>Aucune campagne sur cette période. Créez un lien de campagne pour chaque pub ou publication : ses visites, paniers et commandes s’afficheront ici.</Empty>
      ) : (
        <div className="-mx-1 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-gray-500">
                <th className="font-medium px-1 pb-2">Campagne</th>
                <th className="font-medium px-1 pb-2 text-right">Visiteurs</th>
                <th className="font-medium px-1 pb-2 text-right">Paniers</th>
                <th className="font-medium px-1 pb-2 text-right">Commandes</th>
                <th className="font-medium px-1 pb-2 text-right hidden sm:table-cell">Conv.</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.campaign + '|' + r.source} className="border-t border-gray-800">
                  <td className="px-1 py-2 min-w-0">
                    <p className="font-semibold text-gray-100 [overflow-wrap:anywhere]">{r.campaign}</p>
                    <p className="text-xs text-gray-500">{sourceLabel(r.source)}</p>
                  </td>
                  <td className="px-1 py-2 text-right tabular-nums text-gray-200">{nf(r.visitors)}</td>
                  <td className="px-1 py-2 text-right tabular-nums text-gray-200">{nf(r.carts)}</td>
                  <td className="px-1 py-2 text-right tabular-nums text-gray-200">{nf(r.orders)}</td>
                  <td className="px-1 py-2 text-right tabular-nums text-gray-400 hidden sm:table-cell">{r.visitors ? `${pct(r.orders, r.visitors)} %` : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {stats.order_sources.length > 0 && (
        <p className="mt-3 pt-3 border-t border-gray-800 text-xs text-gray-400 flex flex-wrap gap-x-3 gap-y-1">
          <b className="text-gray-300">Commandes par provenance</b>
          {stats.order_sources.map(o => (
            <span key={o.source ?? '?'}>{o.source ? sourceLabel(o.source) : 'Avant le suivi'} <b className="text-gray-200">{nf(o.orders)}</b></span>
          ))}
        </p>
      )}
    </Card>
  )
}

function Regions({ stats }: { stats: Stats }) {
  const [open, setOpen] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const rows = stats.regions
  const total = stats.totals.visitors
  const max = Math.max(1, ...rows.map(r => r.n))
  const shown = all ? rows : rows.slice(0, 5)
  return (
    <Card title="Régions">
      {!rows.length ? <Empty /> : (
        <ul className="space-y-1">
          {shown.map(r => {
            const key = `${r.country}|${r.region}`
            const label = r.name ? `${r.name} · ${countryName(r.country)}` : countryName(r.country)
            const isOpen = open === key
            return (
              <li key={key}>
                <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)}
                  className="w-full min-h-11 text-left py-1.5 group">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate text-gray-200 group-hover:text-white">
                      {flag(r.country)} {label}
                      <ChevronDown className={`inline w-3.5 h-3.5 ml-1 text-gray-500 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden />
                    </span>
                    <span className="shrink-0 tabular-nums text-gray-300">{nf(r.n)}<span className="text-gray-500"> · {pct(r.n, total)} %</span></span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-gray-800 overflow-hidden" aria-hidden>
                    <div className="h-full rounded-full bg-green-500" style={{ width: `${Math.max(2, (r.n / max) * 100)}%` }} />
                  </div>
                </button>
                {isOpen && (
                  <ul className="mb-2 ml-3 pl-3 border-l border-gray-800 space-y-1 text-xs">
                    {r.cities.map(c => (
                      <li key={c.city ?? '?'} className="flex justify-between gap-3 text-gray-400">
                        <span className="truncate">{c.city ?? 'Ville inconnue'}</span>
                        <span className="tabular-nums">{nf(c.n)} visiteur{c.n > 1 ? 's' : ''}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {rows.length > 5 && (
        <button type="button" onClick={() => setAll(a => !a)} className="mt-2 min-h-10 text-xs font-semibold text-green-400 hover:text-green-300">
          {all ? 'Voir moins' : `Voir tout (${rows.length})`}
        </button>
      )}
    </Card>
  )
}

/** « Compter mes visites de la boutique » : retire (ou remet) le cookie de l'appareil de l'équipe. */
function CountMe() {
  // Rendu seulement côté navigateur (dans le bloc chargé après les statistiques) : document est disponible.
  const [on, setOn] = useState(() => countsMe())
  return (
    <label className="inline-flex items-center gap-3 min-h-11 cursor-pointer text-gray-300">
      <input type="checkbox" checked={on} onChange={e => { setCountMe(e.target.checked); setOn(e.target.checked) }}
        className="w-5 h-5 accent-green-500" />
      Compter mes visites de la boutique sur cet appareil
    </label>
  )
}
