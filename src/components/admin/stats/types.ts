export interface Stats {
  from: string
  to: string
  hourly: boolean
  totals: { visitors: number; views: number; carts: number; checkouts: number; orders: number; conversion: number }
  datacenters: number
  series: { day?: string; hour?: number; visitors: number; views: number }[]
  sources: { source: string; visitors: number }[]
  devices: { device: string; visitors: number }[]
  countries: { code: string | null; n: number }[]
  regions: { country: string | null; region: string | null; name: string | null; n: number; cities: { city: string | null; n: number }[] }[]
  products: { id: string; name: string; slug: string | null; image_url: string | null; views: number }[]
  pages: { path: string; views: number }[]
  campaigns: { campaign: string; source: string; visitors: number; carts: number; checkouts: number; orders: number }[]
  order_sources: { source: string | null; orders: number }[]
}

export type CartStatus = 'commande' | 'en_cours' | 'abandonne'
export interface CartsData {
  from: string
  to: string
  totals: { carts: number; ordered: number; abandoned: number; open: number; abandon_rate: number | null; value_abandoned: number; value_ordered: number }
  campaigns: { campaign: string | null; source: string; carts: number; ordered: number; abandoned: number; value_abandoned: number }[]
  products: { id: string; name: string; slug: string | null; image_url: string | null; carts: number; qty: number }[]
  list: {
    id: string; created_at: string; updated_at: string; status: CartStatus; order_id: string | null; value: number
    source: string | null; campaign: string | null; device: string | null; country: string | null; city: string | null; region: string | null
    items: { product_id: string; qty: number; name: string | null; slug: string | null; image_url: string | null }[]
  }[]
}
