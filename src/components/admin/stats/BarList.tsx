'use client'

import { useState, type ReactNode } from 'react'
import { Empty } from './Card'
import { nf, pct } from './labels'

export interface BarRow { key: string; label: ReactNode; n: number; hint?: string }

/** Liste en barres horizontales (une seule couleur : le vert de la marque), 5 lignes puis « Voir tout ». */
export default function BarList({ rows, total, unit, limit = 5, showPct = true }: {
  rows: BarRow[]; total: number; unit?: string; limit?: number; showPct?: boolean
}) {
  const [all, setAll] = useState(false)
  if (!rows.length) return <Empty />
  const max = Math.max(...rows.map(r => r.n), 1)
  const shown = all ? rows : rows.slice(0, limit)
  return (
    <div>
      <ul className="space-y-2.5">
        {shown.map(r => (
          <li key={r.key} title={r.hint}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate text-gray-200">{r.label}</span>
              <span className="shrink-0 tabular-nums text-gray-300">
                {nf(r.n)}{unit ? ` ${unit}` : ''}{showPct && total > 0 ? <span className="text-gray-500"> · {pct(r.n, total)} %</span> : null}
              </span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-gray-800 overflow-hidden" aria-hidden>
              <div className="h-full rounded-full bg-green-500" style={{ width: `${Math.max(2, (r.n / max) * 100)}%` }} />
            </div>
          </li>
        ))}
      </ul>
      {rows.length > limit && (
        <button type="button" onClick={() => setAll(a => !a)} className="mt-3 min-h-10 text-xs font-semibold text-green-400 hover:text-green-300">
          {all ? 'Voir moins' : `Voir tout (${rows.length})`}
        </button>
      )}
    </div>
  )
}
