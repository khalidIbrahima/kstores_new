'use client'

import { useState } from 'react'
import Link from 'next/link'
import { formatPrice } from '@/lib/utils'
import {
  Search, Package, Clock, CheckCircle2, Truck, XCircle, Loader2, Phone, Hash, ChevronRight,
} from 'lucide-react'

interface Order {
  id: string
  created_at: string
  status: string
  total: number
  shipping_address: {
    name?: string
    firstName?: string
    lastName?: string
    email?: string
    phone?: string
    address?: string
    city?: string
  }
}

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: React.ElementType }> = {
  pending: { label: 'En attente', color: 'text-yellow-400 bg-yellow-400/10', icon: Clock },
  processing: { label: 'Confirmee', color: 'text-blue-400 bg-blue-400/10', icon: CheckCircle2 },
  shipped: { label: 'Expediee', color: 'text-purple-400 bg-purple-400/10', icon: Truck },
  delivered: { label: 'Livree', color: 'text-green-400 bg-green-400/10', icon: CheckCircle2 },
  cancelled: { label: 'Annulee', color: 'text-red-400 bg-red-400/10', icon: XCircle },
}

export default function TrackOrderPage() {
  const [ref, setRef] = useState('')
  const [contact, setContact] = useState('')
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(false)
  const [searched, setSearched] = useState(false)
  const [error, setError] = useState('')

  // Both are needed: the order number and the phone or e-mail given when ordering.
  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!ref.trim() || !contact.trim()) return
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/orders/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: ref.trim(), contact: contact.trim() }),
      })
      const data = (await res.json().catch(() => ({}))) as { orders?: Order[]; error?: string }
      if (!res.ok) {
        setError(data.error || 'Recherche impossible pour le moment.')
        setOrders([])
      } else {
        setOrders(data.orders || [])
        setSearched(true)
      }
    } catch {
      setError('Connexion impossible. Vérifiez votre réseau puis réessayez.')
    }
    setLoading(false)
  }

  const inputClass = 'w-full bg-gray-800 border border-gray-700 rounded-lg pl-10 pr-4 py-3 text-white outline-none focus:border-green-500 text-base sm:text-sm'

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="text-center mb-8">
        <div className="w-16 h-16 bg-green-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
          <Package className="w-8 h-8 text-green-400" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-black italic text-white">
          Suivre <span className="text-green-400">ma commande</span>
        </h1>
        <p className="text-gray-500 mt-2 text-sm">
          Entrez votre numéro de commande et le téléphone ou l’e-mail utilisé pour commander
        </p>
      </div>

      {/* Search */}
      <form onSubmit={handleSearch} className="bg-[#111827] border border-gray-800 rounded-xl p-4 sm:p-6 mb-6 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="track-ref" className="block text-xs text-gray-400 mb-1">N° de commande</label>
            <div className="relative">
              <Hash className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-600" />
              <input
                id="track-ref"
                type="text"
                value={ref}
                onChange={e => { setRef(e.target.value); setSearched(false) }}
                placeholder="Ex : 72E417E2"
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                required
                className={`${inputClass} font-mono uppercase placeholder:normal-case placeholder:font-sans`}
              />
            </div>
          </div>
          <div>
            <label htmlFor="track-contact" className="block text-xs text-gray-400 mb-1">Téléphone ou e-mail</label>
            <div className="relative">
              <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-600" />
              <input
                id="track-contact"
                type="text"
                value={contact}
                onChange={e => { setContact(e.target.value); setSearched(false) }}
                placeholder="+221 XX XXX XX XX"
                autoComplete="tel"
                required
                className={inputClass}
              />
            </div>
          </div>
        </div>
        <button
          type="submit"
          disabled={loading || !ref.trim() || !contact.trim()}
          className="w-full bg-green-500 hover:bg-green-600 text-black font-bold px-6 py-3 rounded-lg flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
          Rechercher
        </button>
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      </form>

      {/* Results */}
      {searched && !loading && (
        <>
          {orders.length === 0 ? (
            <div className="bg-[#111827] border border-gray-800 rounded-xl p-8 text-center">
              <Package className="w-12 h-12 text-gray-600 mx-auto mb-3" />
              <p className="text-white font-bold mb-1">Aucune commande trouvee</p>
              <p className="text-gray-500 text-sm">Vérifiez le numéro de commande et le téléphone ou l’e-mail utilisé pour commander.</p>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-gray-400 text-sm">{orders.length} commande{orders.length > 1 ? 's' : ''} trouvee{orders.length > 1 ? 's' : ''}</p>
              {orders.map(order => {
                const config = STATUS_CONFIG[order.status] || STATUS_CONFIG.pending
                const StatusIcon = config.icon
                const customerName = order.shipping_address?.name
                  || [order.shipping_address?.firstName, order.shipping_address?.lastName].filter(Boolean).join(' ')
                  || ''
                return (
                  <Link
                    key={order.id}
                    href={`/orders/track/${order.id}`}
                    className="block bg-[#111827] border border-gray-800 rounded-xl p-4 sm:p-5 hover:border-green-500/30 transition-all group"
                  >
                    <div className="flex items-center justify-between mb-3">
                      <div>
                        <p className="text-white font-bold text-sm flex items-center gap-2">
                          <span className="text-green-400 font-mono">#{order.id.slice(0, 8).toUpperCase()}</span>
                        </p>
                        <p className="text-gray-500 text-xs mt-0.5">
                          {new Date(order.created_at).toLocaleDateString('fr-FR', {
                            day: 'numeric', month: 'long', year: 'numeric',
                          })}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium ${config.color}`}>
                          <StatusIcon className="w-3 h-3" />
                          {config.label}
                        </span>
                        <ChevronRight className="w-4 h-4 text-gray-600 group-hover:text-green-400 transition-colors" />
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-3 border-t border-gray-800">
                      <span className="text-gray-400 text-sm">{customerName}</span>
                      <span className="text-green-400 font-bold">{formatPrice(order.total)}</span>
                    </div>
                  </Link>
                )
              })}
            </div>
          )}
        </>
      )}

      {/* Links */}
      <div className="mt-8 text-center space-y-2">
        <Link href="/login" className="text-green-400 hover:text-green-300 text-sm">
          Se connecter pour un suivi complet
        </Link>
        <p className="text-gray-600 text-xs">ou</p>
        <Link href="/products" className="text-gray-400 hover:text-white text-sm">
          Continuer les achats
        </Link>
      </div>
    </div>
  )
}
