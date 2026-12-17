'use client'

/* Feuille « Vidéo » d'un produit : choix du style (5 aperçus rendus par le moteur), nom, caractéristiques et prix,
   puis fabrication du MP4 dans le navigateur, aperçu, téléchargement et partage. Le moteur est chargé à l'ouverture
   seulement ; tout est libéré à la fermeture (URL de blob, images décodées). Rien n'est envoyé au serveur. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { X, Download, Share2, Loader2, Clapperboard, RotateCcw, Tag, AlertTriangle } from 'lucide-react'
import type { Product } from '@/lib/types'
import { fileName, videoPrice } from '@/motion/from-product'
import { specsFrom, SPEC_MAX } from '@/motion/specs'

type Motion = typeof import('@/motion/studio')
type MKit = import('@/motion/studio').Kit
type StyleId = 'T1' | 'T2' | 'T3' | 'T4' | 'T5'
type St =
  | { k: 'setup' }
  | { k: 'render'; done: number; total: number; eta: number | null; note?: string }
  | { k: 'done'; url: string; file: File; w: number; h: number; ms: number; notes: string[] }
  | { k: 'error'; msg: string }

const STYLE_LIST: { id: StyleId; title: string; blurb: string }[] = [
  { id: 'T1', title: 'Fiche technique', blurb: 'Calme et précis, des cotes montrent les caractéristiques.' },
  { id: 'T2', title: 'Drop rythmé', blurb: 'Coupes sur le temps, gros plans, prix en tampon.' },
  { id: 'T3', title: 'Dans le téléphone', blurb: 'La fiche du site défile, puis « Commander ».' },
  { id: 'T4', title: 'Mosaïque', blurb: 'Les cases se retournent sur les photos.' },
  { id: 'T5', title: 'Ticket', blurb: 'Un ticket s’imprime ligne par ligne.' },
]
const NAME_MAX = 60
const mmss = (ms: number) => { const s = Math.max(1, Math.round(ms / 1000)); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}` }
const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })

export default function VideoSheet({ product, onClose }: { product: Product; onClose: () => void }) {
  const M = useRef<Motion | null>(null), kit = useRef<MKit | null>(null), ctl = useRef<AbortController | null>(null)
  const live = useRef<HTMLCanvasElement>(null), url = useRef('')
  const [ready, setReady] = useState(false), [loadErr, setLoadErr] = useState('')
  const [style, setStyle] = useState<StyleId>('T1')
  const [name, setName] = useState(product.name.slice(0, NAME_MAX))
  const [specs, setSpecs] = useState<string[]>(() => { const s = specsFrom(product.description, product.properties); return [0, 1, 2, 3].map(i => s[i] ?? '') })
  const prefilled = useMemo(() => specsFrom(product.description, product.properties).length, [product])
  const [withPrice, setWithPrice] = useState(true)
  const [thumbs, setThumbs] = useState<Partial<Record<StyleId, string>>>({})
  const [st, setSt] = useState<St>({ k: 'setup' })
  const price = useMemo(() => videoPrice(product), [product])

  // moteur, photos et polices : une seule fois
  useEffect(() => {
    const ac = new AbortController()
    import('@/motion/studio').then(async m => {
      M.current = m
      const k = await m.loadProductKit(product, ac.signal)
      if (ac.signal.aborted) { m.disposeKit(k); return }
      kit.current = k; setReady(true)
    }).catch(e => {
      if ((e as Error).name === 'AbortError') return
      console.error(e)
      setLoadErr((e as Error).message === 'Ce produit n’a pas de photo.' ? (e as Error).message : 'Les photos du produit n’ont pas pu être chargées. Vérifiez la connexion, puis rouvrez.')
    })
    return () => {
      ac.abort(); ctl.current?.abort()
      if (url.current) URL.revokeObjectURL(url.current)
      if (kit.current) M.current?.disposeKit(kit.current)
      kit.current = null
    }
  }, [product])

  const opts = { name, specs, withPrice }
  const chosen = () => M.current!.withOptions(kit.current!, product, opts)
  // aperçus des 5 styles avec les options choisies (après une courte pause de saisie)
  const key = JSON.stringify(opts)
  useEffect(() => {
    if (!ready) return
    const id = setTimeout(() => {
      const m = M.current!, k = chosen()
      setThumbs(Object.fromEntries(m.STYLES.map(s => [s.id, m.poster(s, k)])))
    }, 250)
    return () => clearTimeout(id)
  }, [ready, key]) // eslint-disable-line react-hooks/exhaustive-deps

  // Échap ferme (et annule une fabrication en cours)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { ctl.current?.abort(); onClose() } }
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const S = STYLE_LIST.find(s => s.id === style)!
  const dur = M.current?.STYLES.find(s => s.id === style)?.dur

  async function make() {
    const m = M.current!, s = m.STYLES.find(x => x.id === style)!, ac = new AbortController(); ctl.current = ac
    setSt({ k: 'render', done: 0, total: Math.round(s.dur * 30), eta: null })
    await new Promise(r => requestAnimationFrame(() => r(null))) // le canevas d'aperçu est monté
    let lock: { release(): Promise<void> } | undefined
    try { lock = await (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen') } catch { /* facultatif */ }
    try {
      const film = m.makeFilm(s, chosen())
      const r = await m.encodeFilm(film, {
        music: m.musicUrl(s), signal: ac.signal, canvas: live.current ?? undefined,
        force720: !!(window as Window & { __ks720?: boolean }).__ks720,
        onProgress: x => setSt({ k: 'render', ...x }),
      })
      if (url.current) URL.revokeObjectURL(url.current)
      const file = new File([r.blob], fileName(product.slug || product.name, style, r.ext), { type: r.blob.type })
      url.current = URL.createObjectURL(file)
      setSt({ k: 'done', url: url.current, file, w: r.width, h: r.height, ms: r.ms, notes: r.notes })
    } catch (e) {
      if ((e as Error).name === 'AbortError') setSt({ k: 'setup' })
      else { console.error(e); setSt({ k: 'error', msg: (e as Error).message || 'La vidéo n’a pas pu être fabriquée.' }) }
    } finally {
      void lock?.release().catch(() => {})
      if (live.current) { live.current.width = live.current.height = 1 }
    }
  }
  function again() { if (url.current) URL.revokeObjectURL(url.current); url.current = ''; setSt({ k: 'setup' }) }
  const save = (f: File) => { const a = document.createElement('a'); a.href = url.current; a.download = f.name; document.body.append(a); a.click(); a.remove() }
  const canShare = (f: File) => typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [f] })
  async function share(f: File) { try { await navigator.share({ files: [f], title: product.name }) } catch { /* annulé */ } }
  const close = () => { ctl.current?.abort(); onClose() }

  const filled = specs.filter(x => x.trim()).length
  const busy = st.k === 'render', pct = st.k === 'render' ? Math.floor(st.done / st.total * 100) : 0
  const field = 'w-full min-h-11 bg-[#0d1117] border border-gray-700 focus:border-green-500 rounded-lg px-3 text-sm text-white placeholder:text-gray-600 outline-none'

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-4" onClick={busy ? undefined : close}>
      <div role="dialog" aria-modal="true" aria-labelledby="ks-vid-title" onClick={e => e.stopPropagation()}
        className="w-full sm:max-w-5xl max-h-[94dvh] overflow-y-auto bg-[#111827] border border-gray-800 rounded-t-2xl sm:rounded-2xl p-4 sm:p-6 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 id="ks-vid-title" className="text-white font-bold text-lg">{st.k === 'done' ? 'Vidéo prête' : 'Créer une vidéo'}</h2>
          <button onClick={close} aria-label="Fermer" className="w-11 h-11 -mr-2 flex items-center justify-center text-gray-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {(st.k === 'setup' || st.k === 'error') && <>
          {loadErr && <p role="alert" className="mb-4 text-sm text-red-400">{loadErr}</p>}
          <fieldset>
            <legend className="text-gray-400 text-xs font-medium mb-2">Style</legend>
            <div className="flex sm:grid sm:grid-cols-5 gap-3 overflow-x-auto snap-x scroll-px-4 sm:scroll-px-0 -mx-4 px-4 sm:mx-0 sm:px-0 pb-1">
              {STYLE_LIST.map(s => (
                <label key={s.id} className="snap-start shrink-0 w-[38%] sm:w-auto cursor-pointer group">
                  <input type="radio" name="ks-vid-style" className="sr-only peer" checked={style === s.id} onChange={() => setStyle(s.id)} />
                  <span className="block aspect-[9/16] rounded-lg overflow-hidden bg-[#0d1117] border-2 border-gray-800 peer-checked:border-green-500 peer-focus-visible:ring-2 peer-focus-visible:ring-green-400 group-hover:border-gray-600">
                    {thumbs[s.id]
                      // eslint-disable-next-line @next/next/no-img-element -- aperçu local (data URL)
                      ? <img src={thumbs[s.id]} alt="" className="w-full h-full object-cover" />
                      : <span className="flex w-full h-full items-center justify-center"><Loader2 className="w-5 h-5 text-gray-600 animate-spin" /></span>}
                  </span>
                  <span className="block mt-1.5 text-sm font-bold text-white peer-checked:text-green-400">{s.title}</span>
                  <span className="block text-[11px] leading-snug text-gray-500">{s.blurb}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <div className="space-y-4 min-w-0">
              <label className="block">
                <span className="flex justify-between text-gray-400 text-xs font-medium mb-1.5">Nom affiché <span className="text-gray-600">{name.length} / {NAME_MAX}</span></span>
                <input value={name} maxLength={NAME_MAX} onChange={e => setName(e.target.value)} className={field} />
                {product.name.length > NAME_MAX && <span className="block mt-1 text-[11px] text-gray-500">Le nom du produit est long : raccourcissez-le pour la vidéo.</span>}
              </label>
              <div>
                <span className="block text-gray-400 text-xs font-medium mb-1.5">Prix</span>
                <div role="group" aria-label="Prix" className="inline-flex rounded-lg border border-gray-700 p-0.5">
                  {[[true, price ? `${nf.format(price.now)} F CFA` : 'Prix'], [false, 'Sans prix']].map(([v, l]) => (
                    <button key={String(v)} type="button" aria-pressed={withPrice === v} onClick={() => setWithPrice(v as boolean)}
                      className={`min-h-10 px-3 rounded-md text-sm ${withPrice === v ? 'bg-green-500 text-black font-bold' : 'text-gray-300 hover:text-white'}`}>{l as string}</button>
                  ))}
                </div>
                {withPrice && price?.pct ? <p className="mt-1.5 flex items-center gap-1.5 text-xs text-orange-400"><Tag className="w-3.5 h-3.5" />Promo de la fiche : {nf.format(price.was!)} → {nf.format(price.now)} F CFA (−{price.pct} %){price.until ? `, jusqu’au ${new Date(price.until + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' })}` : ''}</p> : null}
              </div>
            </div>
            <fieldset className="min-w-0">
              <legend className="text-gray-400 text-xs font-medium mb-1.5">Caractéristiques <span className="text-gray-600">(3 ou 4 conseillées)</span></legend>
              <p className="text-[11px] text-gray-500 mb-2">{prefilled ? 'Proposées à partir de la description : relisez-les.' : 'La description ne les donne pas clairement : écrivez-les (ex. « Autonomie 20 h »).'}</p>
              <div className="space-y-2">
                {specs.map((v, i) => (
                  <input key={i} value={v} maxLength={SPEC_MAX + 6} aria-label={`Caractéristique ${i + 1}`} placeholder={`Caractéristique ${i + 1}`}
                    onChange={e => setSpecs(s => s.map((x, j) => j === i ? e.target.value : x))} className={field} />
                ))}
              </div>
            </fieldset>
          </div>

          <div className="mt-5 flex flex-col sm:flex-row sm:items-center gap-3">
            <button type="button" disabled={!ready || !!loadErr || filled < 2} onClick={make}
              className="inline-flex items-center justify-center gap-2 min-h-12 px-6 rounded-xl bg-green-500 hover:bg-green-600 disabled:opacity-50 text-black font-bold">
              {ready ? <Clapperboard className="w-5 h-5" /> : <Loader2 className="w-5 h-5 animate-spin" />}{ready ? `Créer la vidéo « ${S.title} »` : 'Préparation…'}
            </button>
            <p className="text-xs text-gray-500">{filled < 2 && <span className="block text-orange-400 mb-0.5">Écrivez au moins 2 caractéristiques.</span>}Format 9:16 (Reels, TikTok, statuts), {dur ? Math.round(dur) : 14} s, musique originale. Fabriquée sur cet appareil : rien n’est envoyé.</p>
          </div>
          {st.k === 'error' && <p role="alert" className="mt-3 text-sm text-red-400">{st.msg}</p>}
        </>}

        {busy && (
          <div className="flex flex-col sm:flex-row items-center gap-5" role="status" aria-live="polite">
            <canvas ref={live} aria-hidden="true" className="w-40 sm:w-52 aspect-[9/16] rounded-lg bg-black border border-gray-800" />
            <div className="w-full sm:flex-1 space-y-3">
              <div role="progressbar" aria-label="Fabrication de la vidéo" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-2 rounded-full bg-gray-800 overflow-hidden">
                <div className="h-full bg-green-500 transition-[width]" style={{ width: pct + '%' }} />
              </div>
              <p className="text-sm text-white"><b>{pct} %</b><span className="text-gray-400">{st.eta != null ? ` · encore ~${mmss(st.eta)}` : ' · estimation…'}</span></p>
              {st.note && <p className="text-xs text-gray-500">{st.note}</p>}
              <p className="text-xs text-gray-500">Gardez cette page ouverte pendant la fabrication.</p>
              <button type="button" onClick={() => ctl.current?.abort()} className="min-h-11 px-4 rounded-lg border border-gray-700 text-gray-200 hover:border-gray-500 text-sm">Annuler</button>
            </div>
          </div>
        )}

        {st.k === 'done' && (
          <div className="flex flex-col sm:flex-row gap-5">
            <video src={st.url} controls playsInline className="w-full max-w-72 mx-auto sm:mx-0 aspect-[9/16] rounded-lg bg-black" />
            <div className="sm:flex-1 space-y-3">
              <p className="text-xs text-gray-400 break-all">{st.file.name} · {(st.file.size / 1e6).toFixed(1).replace('.', ',')} Mo · {st.w} × {st.h} · fabriquée en {mmss(st.ms)}</p>
              {st.notes.map(n => <p key={n} className="flex gap-2 text-xs text-orange-400"><AlertTriangle className="w-4 h-4 shrink-0" />{n}</p>)}
              <div className="flex flex-col gap-2 sm:max-w-sm">
                {canShare(st.file) && <button type="button" onClick={() => share(st.file)} className="inline-flex items-center justify-center gap-2 min-h-12 rounded-xl bg-green-500 hover:bg-green-600 text-black font-bold"><Share2 className="w-5 h-5" />Partager (Instagram, WhatsApp…)</button>}
                <button type="button" onClick={() => save(st.file)} className={`inline-flex items-center justify-center gap-2 min-h-12 rounded-xl font-bold ${canShare(st.file) ? 'border border-gray-700 text-gray-200 hover:border-gray-500' : 'bg-green-500 hover:bg-green-600 text-black'}`}><Download className="w-5 h-5" />Télécharger</button>
                <button type="button" onClick={again} className="inline-flex items-center justify-center gap-2 min-h-11 rounded-xl text-gray-300 hover:text-white text-sm"><RotateCcw className="w-4 h-4" />Changer le style ou les options</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
