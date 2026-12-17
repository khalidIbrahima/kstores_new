'use client'

import { useEffect, useRef, useState } from 'react'
import { nf } from './labels'

export interface Point { label: string; long: string; visitors: number; views: number }

/** Visiteurs par jour (ou par heure pour un seul jour) : barres fines d'une seule couleur, grille discrète,
    infobulle au survol ou au toucher (visiteurs et pages vues). Une série : pas de légende. */
export default function VisitsChart({ points }: { points: Point[] }) {
  const [hover, setHover] = useState<number | null>(null)
  // Dessin à la taille réelle du bloc : textes et barres gardent la même taille sur téléphone et sur grand écran.
  const box = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(640)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const H = W < 500 ? 160 : 200, L = 30, B = 22, T = 8
  const max = Math.max(1, ...points.map(p => p.visitors))
  const nice = max <= 4 ? 4 : Math.ceil(max / 4) * 4
  const n = Math.max(points.length, 1)
  const slot = (W - L) / n
  const bw = Math.max(2, Math.min(24, slot * 0.6))
  const y = (v: number) => T + (H - T - B) * (1 - v / nice)
  const every = Math.ceil(n / Math.max(3, Math.floor((W - L) / 64)))
  const h = hover !== null ? points[hover] : null

  return (
    <div className="relative" ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block w-full h-auto" role="img"
        aria-label={`Visiteurs : ${points.map(p => `${p.long} ${p.visitors}`).join(', ')}`}
        onMouseLeave={() => setHover(null)}>
        {[0, nice / 2, nice].map(v => (
          <g key={v}>
            <line x1={L} x2={W} y1={y(v)} y2={y(v)} stroke="#1f2937" strokeWidth={1} />
            <text x={L - 6} y={y(v) + 3} textAnchor="end" fontSize={11} fill="#6b7280">{nf(v)}</text>
          </g>
        ))}
        {points.map((p, i) => {
          const x = L + i * slot + (slot - bw) / 2
          const top = y(p.visitors)
          const hgt = H - B - top
          return (
            <g key={i}>
              {p.visitors > 0 && (
                <path
                  d={`M${x},${H - B} V${top + Math.min(4, hgt)} q0,-${Math.min(4, hgt)} ${Math.min(4, bw / 2)},-${Math.min(4, hgt)} H${x + bw - Math.min(4, bw / 2)} q${Math.min(4, bw / 2)},0 ${Math.min(4, bw / 2)},${Math.min(4, hgt)} V${H - B} Z`}
                  fill={hover === i ? '#4ade80' : '#22c55e'} />
              )}
              {/* Zone de survol plus large que la barre */}
              <rect x={L + i * slot} y={T} width={slot} height={H - T - B} fill="transparent"
                onMouseEnter={() => setHover(i)} onClick={() => setHover(hover === i ? null : i)} />
              {i % every === 0 && (
                <text x={L + i * slot + slot / 2} y={H - 6} textAnchor="middle" fontSize={11} fill="#6b7280">{p.label}</text>
              )}
            </g>
          )
        })}
      </svg>
      {h && hover !== null && (
        <div role="status"
          className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-lg border border-gray-700 bg-[#0d1117] px-3 py-2 text-xs shadow-xl whitespace-nowrap"
          style={{ left: `${Math.min(85, Math.max(15, ((L + hover * slot + slot / 2) / W) * 100))}%` }}>
          <p className="text-gray-400">{h.long}</p>
          <p className="text-white font-semibold tabular-nums">{nf(h.visitors)} visiteur{h.visitors > 1 ? 's' : ''}</p>
          <p className="text-gray-400 tabular-nums">{nf(h.views)} page{h.views > 1 ? 's' : ''} vue{h.views > 1 ? 's' : ''}</p>
        </div>
      )}
    </div>
  )
}
