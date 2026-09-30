// Seeds rodtep_rates from scripts/data/rodtep_rates_rows.json
// (scripts/extract_rodtep_amendments.py): the Appendix 4R rates as notified,
// NOT halved (extract_rodtep_4r.py), its NIL lines at 0, and the lines
// 39/2024-25, 10/2025-26 and 15/2026-27 add (valid_from) or omit
// (valid_until). The app dates a row by let-export date; see datedRodtepRate.
// Needs migration 20260930000001_rodtep_rates_validity.sql first.
//
// Dry run (reads only, prints what would change):
//   SUPABASE_SERVICE_ROLE_KEY=... node scripts/seed_rodtep.mjs
// Write (upsert on hs_code; never deletes, so the table is never empty):
//   SUPABASE_SERVICE_ROLE_KEY=... node scripts/seed_rodtep.mjs --apply
// This writes PRODUCTION. Ask the owner first.

import { readFileSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { createClient } from '@supabase/supabase-js'

const __dirname = dirname(fileURLToPath(import.meta.url))

const SUPABASE_URL = 'https://gakmevnkyjldhzmfyyzq.supabase.co'
const SERVICE_KEY  = process.env.SUPABASE_SERVICE_ROLE_KEY
const APPLY        = process.argv.includes('--apply')
const NOTIFIED_AT  = 'Notification No. 32 dated 30.09.2024 (Appendix 4R, wef 10.10.2024); as notified, not halved'
  + '; lines added/omitted by 39/2024-25, 10/2025-26, 15/2026-27 dated by valid_from/valid_until; NIL = 0'
const SAMPLE       = ['73043111', '21069020', '21069050', '21069051', '29333210', '71081310', '29061100', '23012011']

if (!SERVICE_KEY) {
  console.error('Set SUPABASE_SERVICE_ROLE_KEY. Add --apply to write.')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY)

async function snapshot() {
  const table = {}
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('rodtep_rates').select('hs_code, rate, valid_from, valid_until').order('hs_code').range(from, from + 999)
    if (error) throw new Error(error.message)
    for (const r of data) table[r.hs_code] = { rate: Number(r.rate), valid_from: r.valid_from, valid_until: r.valid_until }
    if (data.length < 1000) return table
  }
}

const show = (label, table) => {
  console.log(`${label}: ${Object.keys(table).length} rows`)
  for (const hs of SAMPLE) console.log(`  ${hs}  ${table[hs] ? JSON.stringify(table[hs]) : '(none)'}`)
}

const raw = JSON.parse(readFileSync(join(__dirname, './data/rodtep_rates_rows.json'), 'utf8'))
const rows = Object.entries(raw).map(([hs_code, r]) => ({ hs_code, ...r, notified_at: NOTIFIED_AT }))
const same = (t, r) => t && t.rate === r.rate && t.valid_from === r.valid_from && t.valid_until === r.valid_until

const before = await snapshot()
show('Before', before)
const added = rows.filter(r => !(r.hs_code in before))
const changed = rows.filter(r => r.hs_code in before && !same(before[r.hs_code], r))
const rateChanged = changed.filter(r => before[r.hs_code].rate !== r.rate).length
const notInFile = Object.keys(before).filter(hs => !(hs in raw)).length
console.log(`File: ${rows.length} rows. Would add ${added.length} (${added.filter(r => r.rate === 0).length} NIL, `
  + `${added.filter(r => r.valid_from).length} dated from), change ${changed.length} `
  + `(${rateChanged} rate, ${changed.filter(r => r.valid_until !== before[r.hs_code].valid_until).length} valid_until). `
  + `${notInFile} rows in the table but not the file are left as they are.`)

if (!APPLY) {
  console.log('Dry run: nothing written. Add --apply to write.')
  process.exit(0)
}

const BATCH = 500
for (let i = 0; i < rows.length; i += BATCH) {
  const { error } = await supabase.from('rodtep_rates').upsert(rows.slice(i, i + BATCH), { onConflict: 'hs_code' })
  if (error) {
    console.error(`Batch ${i} failed: ${error.message}. Stopping; rerun --apply after fixing (upsert is idempotent).`)
    process.exit(1)
  }
  process.stdout.write(`\r${Math.min(i + BATCH, rows.length)}/${rows.length}`)
}
console.log()

const after = await snapshot()
show('After', after)
const wrong = rows.filter(r => !same(after[r.hs_code], r)).length
console.log(wrong === 0 ? 'Verified: every row in the file matches the table.' : `MISMATCH: ${wrong} rows differ from the file.`)
