'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import { track } from '@/lib/track'

/** Une page vue par changement de chemin. Les fiches produit (/products/<slug>) envoient la leur, avec l'id du produit
    (ProductDetailClient). Rien sur l'admin ni depuis un appareil de l'équipe (src/lib/track.ts). */
export default function AnalyticsTracker() {
  const pathname = usePathname()
  const lastPath = useRef('')

  useEffect(() => {
    if (pathname === lastPath.current) return
    lastPath.current = pathname
    if (/^\/products\/[^/]+$/.test(pathname)) return
    track('view')
  }, [pathname])

  return null
}
