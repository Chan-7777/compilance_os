// One-command frontend release (replaces the hand-run steps of Releases B-3.1 to B-3.1.2).
//
//   node scripts/release.mjs prepare [base-commit]   gates on HEAD + clean export + reference build
//   node scripts/release.mjs deploy                  vercel --prod from the prepared export, then verify
//   node scripts/release.mjs verify                  byte-compare live vs reference, headers, live-state
//   node scripts/release.mjs rollback <deployment-url>
//
// prepare never touches production. deploy is the only step that changes what users see, so run it
// only after the owner's go. Frontend only: no edge function, migration, secret or env var, no push.
//
// prepare:
//   1. refuses if tracked src/, public/, index.html, package files or vercel.json have uncommitted edits
//   2. npx tsc -b, npx vitest run --maxWorkers=4, npm run check:tokens, eslint ratchet vs base (if given)
//   3. reference build in the repo (npm run build, uses .env.local) -> %TEMP%/cos-release-<sha>-ref
//   4. git archive HEAD -> %TEMP%/cos-release-<sha>, .vercel copied in, no .env.local, npm ci, build
//   5. writes .git/cos-release.json so deploy/verify know the paths
// verify prints a short block to paste into HANDOFF.md.

import { execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const STATE = join(ROOT, '.git', 'cos-release.json')
const HOSTS = ['www.complianceos.co.in', 'complianceos.co.in']
const RELEASE_PATHS = ['src', 'public', 'index.html', 'package.json', 'package-lock.json', 'vercel.json', 'scripts']

const run = (cmd, opts = {}) => {
  console.log(`\n$ ${cmd}`)
  return execSync(cmd, { cwd: ROOT, stdio: 'inherit', ...opts })
}
const out = (cmd, cwd = ROOT) => execSync(cmd, { cwd, encoding: 'utf8' }).trim()
const sha16 = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 16)
const fail = (msg) => { console.error(`\nRELEASE STOPPED: ${msg}`); process.exit(1) }
const loadState = () => existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : fail('run "prepare" first')

function prepare(base) {
  const dirty = out(`git status --porcelain -- ${RELEASE_PATHS.join(' ')}`)
    .split('\n').filter((l) => l && !l.startsWith('??'))
  if (dirty.length) fail(`uncommitted edits in release paths:\n${dirty.join('\n')}`)

  const sha = out('git rev-parse --short HEAD')
  run('npx tsc -b')
  run('npx vitest run --maxWorkers=4')
  run('npm run check:tokens')
  if (base) run(`node scripts/eslint-ratchet.mjs ${base}`)

  run('npm run build')
  const ref = join(tmpdir(), `cos-release-${sha}-ref`)
  rmSync(ref, { recursive: true, force: true })
  cpSync(join(ROOT, 'dist', 'assets'), ref, { recursive: true })

  const exp = join(tmpdir(), `cos-release-${sha}`)
  rmSync(exp, { recursive: true, force: true })
  mkdirSync(exp, { recursive: true })
  run(`git archive HEAD | tar -x -C "${exp.replace(/\\/g, '/')}"`, { shell: 'bash' })
  if (!existsSync(join(ROOT, '.vercel'))) fail('.vercel is missing in the repo (run vercel link once)')
  cpSync(join(ROOT, '.vercel'), join(exp, '.vercel'), { recursive: true })
  if (existsSync(join(exp, '.env.local'))) fail('.env.local found in the export')
  run('npm ci', { cwd: exp })
  run('npm run build', { cwd: exp, env: { ...process.env, VITE_ALLOW_NO_SUPABASE: 'true' } })

  const main = readdirSync(ref).filter((f) => /^index-.*\.(js|css)$/.test(f))
  writeFileSync(STATE, JSON.stringify({ sha, exp, ref, main, preparedAt: new Date().toISOString() }, null, 2))
  console.log(`\nPREPARED ${sha}\n  export:    ${exp}\n  reference: ${ref}\n  main:      ${main.join(', ')}`)
  console.log('\nProduction untouched. Ask the owner for "go", then: node scripts/release.mjs deploy')
}

async function verify() {
  const { sha, ref, main } = loadState()
  const lines = []
  let bad = 0
  for (const host of HOSTS) {
    const html = await (await fetch(`https://${host}/`)).text()
    const served = [...new Set(html.match(/index-[A-Za-z0-9_-]+\.(js|css)/g) ?? [])].sort()
    const okMain = JSON.stringify(served) === JSON.stringify([...main].sort())
    if (!okMain) bad++
    lines.push(`${host}: serves ${served.join(', ')} ${okMain ? '(matches)' : '(EXPECTED ' + main.join(', ') + ')'}`)
    for (const f of readdirSync(ref)) {
      const res = await fetch(`https://${host}/assets/${f}`)
      const live = sha16(Buffer.from(await res.arrayBuffer()))
      const want = sha16(readFileSync(join(ref, f)))
      const same = res.status === 200 && live === want
      if (!same) { bad++; lines.push(`  DIFF ${res.status} ${f} live ${live} ref ${want}`) }
    }
  }
  const n = readdirSync(ref).length * HOSTS.length
  lines.push(`byte compare: ${n - lines.filter((l) => l.includes('DIFF')).length} of ${n} identical`)

  const head = async (p) => (await fetch(`https://${HOSTS[0]}${p}`, { method: 'GET' }))
  for (const [p, wantNoindex] of [['/?demo', true], ['/?demo=brc', true], ['/', false]]) {
    const r = await head(p)
    const tag = r.headers.get('x-robots-tag')
    const ok = r.status === 200 && (wantNoindex ? /noindex/.test(tag ?? '') : !tag)
    if (!ok) bad++
    lines.push(`${p}: ${r.status} X-Robots-Tag ${tag ?? 'none'} ${ok ? 'ok' : 'WRONG'}`)
  }
  const cbam = (await head('/cbam-check')).status
  if (cbam !== 200) bad++
  lines.push(`/cbam-check: ${cbam}`)
  const deep = await head('/shipments')
  const deepType = deep.headers.get('content-type') ?? ''
  const deepOk = deep.status === 200 && deepType.includes('text/html')
  if (!deepOk) bad++
  lines.push(`deep link /shipments: ${deep.status} ${deepType || 'no content-type'} ${deepOk ? 'ok' : 'WRONG'}`)

  run('node scripts/live-state.mjs')
  console.log(`\n--- paste into HANDOFF.md (LIVE, ${new Date().toISOString().slice(0, 10)}, HEAD ${sha}) ---`)
  console.log(lines.map((l) => '  ' + l).join('\n'))
  if (bad) fail(`${bad} live check(s) failed - consider: node scripts/release.mjs rollback <previous deployment url>`)
  console.log('\nLIVE CHECKS PASSED. Ask the owner to look and reply "ok" or "roll back".')
}

async function deploy() {
  const { exp } = loadState()
  run('vercel whoami', { cwd: exp })
  run('vercel --prod --yes', { cwd: exp })
  await verify()
}

function rollback(url) {
  if (!url) fail('usage: node scripts/release.mjs rollback <deployment-url>')
  run(`vercel promote ${url} --yes`)
}

const [cmd, arg] = process.argv.slice(2)
if (cmd === 'prepare') prepare(arg)
else if (cmd === 'deploy') await deploy()
else if (cmd === 'verify') await verify()
else if (cmd === 'rollback') rollback(arg)
else { console.log('usage: node scripts/release.mjs prepare [base] | deploy | verify | rollback <url>'); process.exit(2) }
