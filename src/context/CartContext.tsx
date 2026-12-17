'use client'

import { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react'
import { Product, CartItem } from '@/lib/types'
import { track, trackCart } from '@/lib/track'
import { shopPrice } from '@/lib/promo'
import { supabase } from '@/lib/supabase'

interface CartContextType {
  items: CartItem[]
  addToCart: (product: Product, quantity?: number) => void
  removeFromCart: (productId: string) => void
  updateQuantity: (productId: string, quantity: number) => void
  clearCart: () => void
  totalItems: number
  subtotal: number
}

const CartContext = createContext<CartContextType | undefined>(undefined)

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([])

  useEffect(() => {
    const saved = localStorage.getItem('technova-cart')
    if (!saved) return
    let stored: CartItem[] = []
    try { stored = JSON.parse(saved) } catch { return }
    setItems(stored)
    // Les fiches gardées dans le navigateur peuvent dater (prix, promo) : on les remplace par celles du moment.
    const ids = stored.map(i => i.product?.id).filter(Boolean)
    if (!ids.length) return
    supabase.from('products').select('*').in('id', ids).then(({ data }) => {
      if (!data?.length) return
      const fresh = new Map((data as Product[]).map(p => [p.id, p]))
      setItems(prev => prev.map(i => fresh.has(i.product.id) ? { ...i, product: { ...i.product, ...fresh.get(i.product.id)! } } : i))
    })
  }, [])

  // Suivi anonyme du panier : seulement après un geste du client (pas au chargement depuis le stockage).
  const changedByUser = useRef(false)
  useEffect(() => {
    localStorage.setItem('technova-cart', JSON.stringify(items))
    if (changedByUser.current) {
      changedByUser.current = false
      trackCart(items.map(i => ({ product_id: i.product.id, qty: i.quantity })))
    }
  }, [items])

  const addToCart = (product: Product, quantity = 1) => {
    changedByUser.current = true
    track('cart', product.id)
    setItems(prev => {
      const existing = prev.find(i => i.product.id === product.id)
      if (existing) {
        return prev.map(i =>
          i.product.id === product.id
            ? { ...i, quantity: i.quantity + quantity }
            : i
        )
      }
      return [...prev, { product, quantity }]
    })
  }

  const removeFromCart = (productId: string) => {
    changedByUser.current = true
    setItems(prev => prev.filter(i => i.product.id !== productId))
  }

  const updateQuantity = (productId: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(productId)
      return
    }
    changedByUser.current = true
    setItems(prev =>
      prev.map(i =>
        i.product.id === productId ? { ...i, quantity } : i
      )
    )
  }

  const clearCart = () => { changedByUser.current = true; setItems([]) }

  const totalItems = items.reduce((acc, i) => acc + i.quantity, 0)

  // Prix payé maintenant (promo comprise si elle est dans ses dates), comme le calcule la commande.
  const subtotal = items.reduce((acc, i) => acc + shopPrice(i.product) * i.quantity, 0)

  return (
    <CartContext.Provider value={{ items, addToCart, removeFromCart, updateQuantity, clearCart, totalItems, subtotal }}>
      {children}
    </CartContext.Provider>
  )
}

export function useCart() {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('useCart must be used within CartProvider')
  return ctx
}
