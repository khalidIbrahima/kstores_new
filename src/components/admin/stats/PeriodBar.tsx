'use client'

import { useState } from 'react'
import { Calendar, RefreshCw } from 'lucide-react'
import { HISTORY_START, isoDay, preset, type PresetKey } from '@/lib/stats-range'

export type Period = { key: PresetKey | 'custom'; from: string; to: string }

export const periodOf = (key: PresetKey): Period => ({ key, ...preset(key) })

const LABELS: Partial<Record<PresetKey, string>> = { today: 'Auj.', yesterday: 'Hier', '7d': '7 j', '30d': '30 j', '90d': '90 j' }

/** Choix de la période (une ligne au-dessus des blocs) + « Actualiser ». « Période » ouvre deux dates (92 jours au plus). */
export default function PeriodBar({
  value, onChange, onRefresh, refreshing, presets, allowCustom = true,
}: {
  value: Period
  onChange: (p: Period) => void
  onRefresh: () => void
  refreshing: boolean
  presets: PresetKey[]
  allowCustom?: boolean
}) {
  const [open, setOpen] = useState(value.key === 'custom')
  const [from, setFrom] = useState(value.from)
  const [to, setTo] = useState(value.to)
  const today = isoDay(new Date())
  const span = from && to ? (Date.parse(to) - Date.parse(from)) / 86400000 : 0
  const valid = !!from && !!to && from <= to && to <= today && from >= HISTORY_START && span <= 91

  const chip = (active: boolean) =>
    `min-h-10 flex-1 sm:flex-none px-3 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
      active ? 'bg-[#111827] text-green-400' : 'text-gray-400 hover:text-white'}`

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <div className="flex flex-1 sm:flex-none items-center gap-1 bg-[#0d1117] border border-gray-800 rounded-lg p-1 overflow-x-auto">
          <Calendar className="hidden sm:block w-3.5 h-3.5 shrink-0 text-gray-500 ml-2 mr-1" aria-hidden />
          {presets.map(k => (
            <button key={k} type="button" aria-pressed={value.key === k}
              onClick={() => { setOpen(false); onChange(periodOf(k)) }} className={chip(value.key === k)}>
              {LABELS[k]}
            </button>
          ))}
          {allowCustom && (
            <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)} className={chip(value.key === 'custom' || open)}>
              Période
            </button>
          )}
        </div>
        <button type="button" onClick={onRefresh} disabled={refreshing} aria-label="Actualiser"
          className="min-h-10 shrink-0 inline-flex items-center gap-2 px-3 rounded-lg border border-gray-800 bg-[#0d1117] text-gray-300 hover:text-white text-xs font-semibold disabled:opacity-60">
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden />
          <span className="hidden sm:inline">Actualiser</span>
        </button>
      </div>
      {open && allowCustom && (
        <form
          onSubmit={e => { e.preventDefault(); if (valid) onChange({ key: 'custom', from, to }) }}
          className="flex flex-wrap items-end gap-2 bg-[#0d1117] border border-gray-800 rounded-lg p-3"
        >
          <label className="flex flex-col gap-1 text-xs text-gray-400">
            Du
            <input type="date" value={from} min={HISTORY_START} max={to || today} onChange={e => setFrom(e.target.value)}
              className="min-h-10 bg-gray-800 border border-gray-700 rounded-md px-2 text-sm text-white [color-scheme:dark]" />
          </label>
          <label className="flex flex-col gap-1 text-xs text-gray-400">
            Au
            <input type="date" value={to} min={from || HISTORY_START} max={today} onChange={e => setTo(e.target.value)}
              className="min-h-10 bg-gray-800 border border-gray-700 rounded-md px-2 text-sm text-white [color-scheme:dark]" />
          </label>
          <button type="submit" disabled={!valid}
            className="min-h-10 px-4 rounded-md bg-green-500 hover:bg-green-400 text-black text-sm font-bold disabled:opacity-40">
            Appliquer
          </button>
          {!valid && from && to && (
            <p className="basis-full text-xs text-yellow-400">92 jours au plus, pas dans le futur, pas avant juillet 2025.</p>
          )}
        </form>
      )}
    </div>
  )
}
