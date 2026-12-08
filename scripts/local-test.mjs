// Runs a command against the LOCAL Supabase stack, with its URL and keys taken
// from `supabase status` so that no port or key is written into a verify command.
//
//   node scripts/local-test.mjs [--functions] -- COMMAND
//
// COMMAND gets LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY and
// LOCAL_SUPABASE_SERVICE_ROLE_KEY. --functions also serves the edge functions
// with fixed test-only secrets for the length of the command. Keys are never
// printed. Refuses any URL that is not on this machine.

import { execSync, spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const args = process.argv.slice(2)
const split = args.indexOf('--')
const command = split === -1 ? '' : args.slice(split + 1).join(' ')
const withFunctions = args.slice(0, split).includes('--functions')

if (!command) {
  console.error('Usage: node scripts/local-test.mjs [--functions] -- COMMAND')
  process.exit(2)
}

const raw = execSync('npx supabase status -o json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
const status = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1))
const url = status.API_URL ?? ''
const anon = status.ANON_KEY ?? status.PUBLISHABLE_KEY ?? ''
const service = status.SERVICE_ROLE_KEY ?? status.SECRET_KEY ?? ''

if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/.test(url) || !anon || !service) {
  console.error('No local Supabase stack found (is `npx supabase start` running?). Local stack only.')
  process.exit(1)
}

const env = {
  ...process.env,
  LOCAL_SUPABASE_URL: url,
  LOCAL_SUPABASE_ANON_KEY: anon,
  LOCAL_SUPABASE_SERVICE_ROLE_KEY: service,
}

let server
let dir

function stopServer() {
  if (server?.pid) {
    // npx starts children; kill the whole tree.
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' })
    else try { process.kill(-server.pid) } catch { /* already gone */ }
  }
  if (dir) rmSync(dir, { recursive: true, force: true })
}

async function startFunctions() {
  dir = mkdtempSync(join(tmpdir(), 'cos-fn-'))
  const envFile = join(dir, 'functions.env')
  writeFileSync(envFile, [
    'ANTHROPIC_API_KEY=invalid-for-tests',
    'OPENAI_API_KEY=invalid-for-tests',
    'RAZORPAY_WEBHOOK_SECRET=test-webhook-secret',
    '',
  ].join('\n'))
  server = spawn(`npx supabase functions serve --env-file "${envFile}"`, {
    shell: true, stdio: 'ignore', detached: process.platform !== 'win32',
  })
  const deadline = Date.now() + 90_000
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${url.replace(/\/$/, '')}/functions/v1/hs-lookup`, { method: 'OPTIONS' })
      if (res.status < 500) return
    } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 1000))
  }
  throw new Error('Edge functions did not answer within 90 seconds')
}

let code = 1
try {
  if (withFunctions) {
    await startFunctions()
    env.LOCAL_FUNCTIONS = '1'
  }
  code = await new Promise(resolve => {
    spawn(command, { shell: true, stdio: 'inherit', env }).on('exit', c => resolve(c ?? 1))
  })
} catch (e) {
  console.error(e.message)
} finally {
  stopServer()
}
process.exit(code)
