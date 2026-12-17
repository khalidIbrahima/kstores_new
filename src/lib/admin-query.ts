import { adminFetch } from '@/lib/admin-fetch'

type Op = 'eq' | 'neq' | 'in' | 'gt' | 'gte' | 'lt' | 'lte' | 'ilike' | 'is'

export interface AdminQuery {
  select?: string
  filters?: [string, Op, unknown][]
  order?: { column: string; ascending?: boolean }
  limit?: number
  count?: 'exact'
  head?: boolean
  single?: boolean
}

export interface AdminQueryResult<T> {
  data: T | null
  count: number | null
  error: string | null
}

/**
 * Reads a private table from an admin page through /api/admin/query (server, service key,
 * admin session checked). Same result shape as supabase-js: { data, count, error }.
 */
// Untyped by default, like the supabase-js calls it replaces; pass a type where the page has one.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function adminQuery<T = any>(table: string, query: AdminQuery = {}): Promise<AdminQueryResult<T>> {
  try {
    const res = await adminFetch('/api/admin/query', { method: 'POST', body: JSON.stringify({ table, ...query }) })
    const json = (await res.json().catch(() => null)) as AdminQueryResult<T> | null
    if (!res.ok || !json) return { data: null, count: null, error: json?.error || `HTTP ${res.status}` }
    return json
  } catch (e) {
    return { data: null, count: null, error: e instanceof Error ? e.message : 'Network error' }
  }
}
