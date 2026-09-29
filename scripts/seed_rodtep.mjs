// Seeds rodtep_rates table from the extracted Appendix 4R JSON
// (scripts/extract_rodtep_4r.py: rates as notified, NOT halved. The app applies
// Notification 60/2025-26 by let-export date; see applicableRodtepRate.)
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
const SAMPLE       = ['73043111', '73051919', '73142090', '74071090', '74151000', '03011100', '84818090', '23012011']

if (!SERVICE_KEY) {
  console.error('Set SUPABASE_SERVICE_ROLE_KEY. Add --apply to write.')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY)

async function snapshot() {
  const table = {}
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('rodtep_rates').select('hs_code, rate').order('hs_code').range(from, from + 999)
    if (error) throw new Error(error.message)
    for (const r of data) table[r.hs_code] = Number(r.rate)
    if (data.length < 1000) return table
  }
}

const show = (label, table) => {
  console.log(`${label}: ${Object.keys(table).length} rows`)
  for (const hs of SAMPLE) console.log(`  ${hs}  ${table[hs] ?? '(none)'}`)
}

const raw = JSON.parse(readFileSync(join(__dirname, './data/rodtep_rates_extracted.json'), 'utf8'))
const rows = Object.entries(raw).map(([hs_code, rate]) => ({ hs_code, rate, notified_at: NOTIFIED_AT }))

const before = await snapshot()
show('Before', before)
const changed = rows.filter(r => r.hs_code in before && before[r.hs_code] !== r.rate).length
const added = rows.filter(r => !(r.hs_code in before)).length
const notInFile = Object.keys(before).filter(hs => !(hs in raw)).length
console.log(`File: ${rows.length} rows. Would change ${changed}, add ${added}. ${notInFile} rows in the table but not the file are left as they are.`)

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
const wrong = rows.filter(r => after[r.hs_code] !== r.rate).length
console.log(wrong === 0 ? 'Verified: every row in the file matches the table.' : `MISMATCH: ${wrong} rows differ from the file.`)
