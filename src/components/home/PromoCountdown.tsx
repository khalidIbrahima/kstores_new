'use client'

import { useState, useEffect } from 'react'
import { Product } from '@/lib/types'
import ProductCard from '@/components/ProductCard'
import { promoOf } from '@/lib/promo'

/* Compte à rebours jusqu'à la vraie fin des promos montrées (la plus proche). Aucune date de fin : pas de compte à rebours.
   Plus de fin de mois inventée : ce serait une fausse urgence. */
function timeLeft(end: number) {
  const diff = Math.max(0, end - Date.now())
  return {
    days: Math.floor(diff / (1000 * 60 * 60 * 24)),
    hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
    minutes: Math.floor((diff / (1000 * 60)) % 60),
    seconds: Math.floor((diff / 1000) % 60),
  }
}

export default function PromoCountdown({ products }: { products: Product[] }) {
  const ends = products.map(p => promoOf(p).end?.getTime()).filter((t): t is number => t != null)
  const end = ends.length ? Math.min(...ends) : null
  const [time, setTime] = useState({ days: 0, hours: 0, minutes: 0, seconds: 0 })
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    if (end == null) return
    const tick = () => { setTime(timeLeft(end)); setMounted(true) }
    const first = setTimeout(tick, 0)
    const timer = setInterval(tick, 1000)
    return () => { clearTimeout(first); clearInterval(timer) }
  }, [end])

  return (
    <section className="py-16 sm:py-20 bg-gradient-to-b from-[#060a13] via-blue-950/10 to-[#060a13]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-10">
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black italic text-white">
            Promotions <span className="text-green-400">{end != null ? 'Flash' : 'du moment'}</span>
          </h2>
          <p className="text-gray-500 mt-2">{end != null ? 'Offres limitées - Ne manquez pas ces réductions' : 'Nos meilleures réductions en ce moment'}</p>

          {/* Compte à rebours : seulement s'il y a une vraie date de fin */}
          {end != null && <>
          <p className="text-gray-500 text-xs mt-4">{ends.length > 1 ? 'Première offre à se terminer dans' : 'Se termine dans'}</p>
          <div className="flex justify-center gap-4 mt-2">
            {[
              { val: time.days, label: 'Jours' },
              { val: time.hours, label: 'Heures' },
              { val: time.minutes, label: 'Minutes' },
              { val: time.seconds, label: 'Secondes' },
            ].map(item => (
              <div key={item.label} className="text-center">
                <div className="text-2xl sm:text-3xl lg:text-4xl font-black text-green-400 tabular-nums">
                  {mounted ? String(item.val).padStart(2, '0') : '--'}
                </div>
                <div className="text-gray-500 text-xs mt-1">{item.label}</div>
              </div>
            ))}
          </div>
          </>}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
          {products.map(product => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </div>
    </section>
  )
}
