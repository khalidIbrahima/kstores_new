import { NextResponse } from 'next/server'
import { withAdmin, bad } from '@/lib/api/admin-route'

/**
 * Read-only access to private tables for the admin pages, which used to read them with the
 * public key. Admins only (withAdmin), a fixed list of tables, and only filters, sort and limit.
 */
const TABLES = new Set([
  'orders', 'order_items', 'newsletter_subscribers',
  'supplier_orders', 'supplier_order_items', 'supplier_product',
  'profiles', 'deliveries', 'shipping_agencies', 'payments',
])
const OPS = new Set(['eq', 'neq', 'in', 'gt', 'gte', 'lt', 'lte', 'ilike', 'is'])
const COLUMN = /^[A-Za-z_][A-Za-z0-9_]*(->>?[A-Za-z_][A-Za-z0-9_]*)?$/
const SELECT = /^[A-Za-z0-9_*,:() !-]{1,300}$/

type Filter = [string, string, unknown]

interface QueryBody {
  table?: unknown
  select?: unknown
  filters?: unknown
  order?: unknown
  limit?: unknown
  count?: unknown
  head?: unknown
  single?: unknown
}

export const POST = withAdmin(async (req, { supabase }) => {
  const b = (await req.json().catch(() => null)) as QueryBody | null
  if (!b) return bad('Invalid body')
  const table = b.table
  if (typeof table !== 'string' || !TABLES.has(table)) return bad('Table not allowed')
  const select = b.select === undefined ? '*' : b.select
  if (typeof select !== 'string' || !SELECT.test(select)) return bad('Invalid select')

  const head = b.head === true
  let q = supabase
    .from(table)
    .select(select, { count: b.count === 'exact' ? 'exact' : undefined, head })

  if (b.filters !== undefined) {
    if (!Array.isArray(b.filters) || b.filters.length > 10) return bad('Invalid filters')
    for (const f of b.filters as Filter[]) {
      if (!Array.isArray(f) || f.length !== 3) return bad('Invalid filter')
      const [col, op, val] = f
      if (typeof col !== 'string' || !COLUMN.test(col) || typeof op !== 'string' || !OPS.has(op)) return bad('Invalid filter')
      if (op === 'in') {
        if (!Array.isArray(val) || val.length > 500) return bad('Invalid filter')
        q = q.in(col, val)
      } else if (op === 'is') {
        if (val !== null && typeof val !== 'boolean') return bad('Invalid filter')
        q = q.is(col, val)
      } else {
        if (typeof val !== 'string' && typeof val !== 'number' && typeof val !== 'boolean') return bad('Invalid filter')
        q = q.filter(col, op, val)
      }
    }
  }

  if (b.order !== undefined) {
    const o = b.order as { column?: unknown; ascending?: unknown }
    if (typeof o?.column !== 'string' || !COLUMN.test(o.column)) return bad('Invalid order')
    q = q.order(o.column, { ascending: o.ascending === true })
  }
  if (b.limit !== undefined) {
    if (typeof b.limit !== 'number' || !Number.isInteger(b.limit) || b.limit < 1 || b.limit > 5000) return bad('Invalid limit')
    q = q.limit(b.limit)
  }

  const res = b.single === true ? await q.maybeSingle() : await q
  if (res.error) return NextResponse.json({ data: null, count: null, error: res.error.message }, { status: 500 })
  return NextResponse.json(
    { data: res.data ?? null, count: res.count ?? null, error: null },
    { headers: { 'Cache-Control': 'no-store' } }
  )
})
