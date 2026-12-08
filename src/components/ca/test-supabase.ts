// Test double for the client-view tests: records every table call, filter, write and rpc.
export const h = {
  rows: {} as Record<string, unknown[]>,
  links: [] as unknown[],
  context: [] as unknown[],
  filters: [] as { table: string; col: string; val: unknown }[],
  writes: [] as string[],
  rpcs: [] as string[],
  tables: [] as string[],
}

export function reset() {
  h.rows = {}; h.links = []; h.context = []
  h.filters.length = 0; h.writes.length = 0; h.rpcs.length = 0; h.tables.length = 0
}

function builder(table: string): unknown {
  let single = false
  const b: unknown = new Proxy({}, {
    get(_t, prop: string) {
      if (prop === 'then') {
        const rows = h.rows[table] ?? []
        return (ok: (v: unknown) => unknown, fail?: (e: unknown) => unknown) =>
          Promise.resolve({ data: single ? rows[0] ?? null : rows, error: null, count: rows.length }).then(ok, fail)
      }
      return (...args: unknown[]) => {
        if (['insert', 'update', 'upsert', 'delete'].includes(prop)) h.writes.push(`${prop} ${table}`)
        if (prop === 'single' || prop === 'maybeSingle') single = true
        if (prop === 'eq') h.filters.push({ table, col: String(args[0]), val: args[1] })
        return b
      }
    },
  })
  return b
}

export const supabase = {
  from: (table: string) => { h.tables.push(table); return builder(table) },
  rpc: (name: string) => {
    h.rpcs.push(name)
    return Promise.resolve({ data: name === 'list_ca_links' ? h.links : name === 'ca_client_context' ? h.context : [], error: null })
  },
  functions: { invoke: async () => ({ data: null, error: new Error('offline') }) },
  auth: {
    getSession: async () => ({ data: { session: null }, error: null }),
    getUser: async () => ({ data: { user: null }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  },
}

export const CLIENT = 'client-co'
export const link = (over: Record<string, unknown> = {}) => ({
  id: 'l1', client_label: 'Acme Exports', status: 'accepted', client_company_id: CLIENT,
  scope_version: 2, can_write: false, ...over,
})
export const shipmentRow = {
  id: '11111111-1111-1111-1111-111111111111', company_id: CLIENT, name: 'Steel coils', product: 'steel',
  country: 'EU', date: '2026-09-01', status: 'pending', hs_code: '72081000', shipment_value: '1000000',
  value_currency: 'INR', shipping_bill_no: 'SB-1', gate_status: 'pending', rodtep_rate: null,
  rodtep_claim_status: 'unclaimed', rodtep_claimed: false,
}
export function seed(scope = 2) {
  h.links = [link({ scope_version: scope })]
  h.context = scope >= 2 ? [{ selected_product: 'steel', selected_countries: ['EU'] }] : []
  h.rows.shipments = [shipmentRow]
  h.rows.companies = [{ id: CLIENT, name: 'Acme Exports Pvt Ltd', size: 'small' }]
}
