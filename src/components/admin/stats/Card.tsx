import type { ReactNode } from 'react'

/** Bloc des statistiques : fond de l'admin, bordure neutre, pas d'accent coloré sur le côté. */
export function Card({ title, aside, children, className = '' }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 bg-[#111827] border border-gray-800 rounded-xl p-4 ${className}`}>
      <div className="flex items-center justify-between gap-3 mb-3">
        <h2 className="text-white font-bold text-sm">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

export function Empty({ children = 'Rien sur cette période.' }: { children?: ReactNode }) {
  return <p className="text-gray-500 text-sm py-2">{children}</p>
}
