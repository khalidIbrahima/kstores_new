'use client'

import { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react'
import { Product, CartItem } from '@/lib/types'
import { track, trackCart } from '@/lib/track'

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
    if (saved) {
      try { setItems(JSON.parse(saved)) } catch {}
    }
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

  const subtotal = items.reduce((acc, i) => acc + i.product.price * i.quantity, 0)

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
