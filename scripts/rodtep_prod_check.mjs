// READ-ONLY production check (Run 6): rodtep_rates vs scripts/data/rodtep_rates_rows.json,
// and which visible shipments sit on a tariff item the seed adds or dates.
// Signs in with the owner's test login (read from its file, never printed) and only selects.
//   node scripts/rodtep_prod_check.mjs
import { readFileSync } from 'fs'
import { homedir } from 'os'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { createClient } from '@supabase/supabase-js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const kv = text => Object.fromEntries(text.split(/\r?\n/).filter(l => l.includes('='))
  .map(l => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]))
const env = kv(readFileSync(join(ROOT, '.env.local'), 'utf8'))
const login = kv(readFileSync(join(homedir(), '.complianceos_test_login'), 'utf8'))

const sb = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false } })
const { error: authErr } = await sb.auth.signInWithPassword({ email: login.email, password: login.password })
if (authErr) { console.log('sign-in failed:', authErr.message); process.exit(1) }

const probe = await sb.from('rodtep_rates').select('hs_code, valid_from, valid_until').limit(1)
const hasValidity = !probe.error
console.log('valid_from/valid_until columns present:', hasValidity)

const table = {}
for (let from = 0; ; from += 1000) {
  const cols = hasValidity ? 'hs_code, rate, valid_from, valid_until' : 'hs_code, rate'
  const { data, error } = await sb.from('rodtep_rates').select(cols).order('hs_code').range(from, from + 999)
  if (error) throw new Error(error.message)
  for (const r of data) table[r.hs_code] = { rate: Number(r.rate), valid_from: r.valid_from ?? null, valid_until: r.valid_until ?? null }
  if (data.length < 1000) break
}
const rows = JSON.parse(readFileSync(join(ROOT, 'scripts/data/rodtep_rates_rows.json'), 'utf8'))
const extracted = JSON.parse(readFileSync(join(ROOT, 'scripts/data/rodtep_rates_extracted.json'), 'utf8'))
const n = Object.keys(table).length
const equalsExtracted = n === Object.keys(extracted).length && Object.keys(extracted).every(hs => table[hs]?.rate === extracted[hs])
const add = Object.keys(rows).filter(hs => !(hs in table))
const rateDiff = Object.keys(rows).filter(hs => hs in table && table[hs].rate !== rows[hs].rate)
const untilDiff = Object.keys(rows).filter(hs => hs in table && table[hs].valid_until !== rows[hs].valid_until)
const fromDiff = Object.keys(rows).filter(hs => hs in table && table[hs].valid_from !== rows[hs].valid_from)
const notInFile = Object.keys(table).filter(hs => !(hs in rows))
console.log(`rodtep_rates: ${n} rows; equal to rodtep_rates_extracted.json: ${equalsExtracted}`)
console.log(`to match the file: add ${add.length} (NIL ${add.filter(h => rows[h].rate === 0).length}, valid_from ${add.filter(h => rows[h].valid_from).length}); `
  + `change rate ${rateDiff.length}, valid_until ${untilDiff.length}, valid_from ${fromDiff.length}; ${notInFile.length} rows not in the file`)

// Shipments visible to this login on a tariff item (or its sub-heading) the seed adds or dates.
const { data: ships, error: sErr } = await sb.from('shipments').select('hs_code, date, rodtep_rate, rodtep_match_type, company_id')
if (sErr) throw new Error(sErr.message)
const touched = new Set([...add, ...Object.keys(rows).filter(hs => rows[hs].valid_until)])
const digits = hs => (hs ?? '').replace(/\D/g, '')
const hit = ships.filter(s => s.hs_code && [...touched].some(t => t.startsWith(digits(s.hs_code).slice(0, 6))))
console.log(`shipments visible: ${ships.length} (${new Set(ships.map(s => s.company_id)).size} companies); on a touched sub-heading: ${hit.length}`)
for (const s of hit) console.log(`  ${s.hs_code}  ${s.date}  rate ${s.rodtep_rate}  ${s.rodtep_match_type}`)
await sb.auth.signOut()
