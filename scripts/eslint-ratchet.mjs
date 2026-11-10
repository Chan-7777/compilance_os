// ESLint ratchet for the release gates (Phase 2.2).
//
//   node scripts/eslint-ratchet.mjs <base-commit>
//
// For every src .ts/.tsx file that was added or modified in the working tree since <base-commit>,
// this counts the ESLint problems (errors plus warnings) in the file as it is now and as it was
// at <base-commit> (a file absent at the base counts 0). A file with more problems now than at
// the base is reported as ABOVE BASE.
//
//   exit 0  no changed file has more problems than at the base
//   exit 1  at least one changed file is ABOVE BASE
//   exit 2  no changed src .ts/.tsx file resolved (or the base is not a commit)
//
// It reads git history and the local ESLint config only, and writes nothing.

import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { ESLint } from 'eslint'

const EXIT_OK = 0
const EXIT_ABOVE_BASE = 1
const EXIT_NO_FILES = 2

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] })
}

/** Problems (errors plus warnings) over all results of one lint run. */
function problemCount(results) {
  return results.reduce((sum, r) => sum + r.errorCount + r.warningCount, 0)
}

async function main(argv) {
  const base = argv[0]
  if (!base || base.startsWith('-')) {
    console.error('usage: node scripts/eslint-ratchet.mjs <base-commit>')
    return EXIT_NO_FILES
  }

  const root = git(process.cwd(), ['rev-parse', '--show-toplevel']).trim()
  try {
    git(root, ['rev-parse', '--verify', '--quiet', `${base}^{commit}`])
  } catch {
    console.error(`base is not a commit in this repository: ${base}`)
    return EXIT_NO_FILES
  }

  // Working tree against the base, so it works before and after commits.
  const changed = git(root, ['diff', '--name-only', '-z', '--diff-filter=AM', base, '--', 'src'])
    .split('\0')
    .filter(f => /^src\/.+\.(ts|tsx)$/.test(f))
    .filter(f => existsSync(resolve(root, f)))
    .sort()

  if (changed.length === 0) {
    console.error(`no changed files: no src .ts/.tsx file differs from ${base}`)
    return EXIT_NO_FILES
  }

  const eslint = new ESLint({ cwd: root })
  const above = []

  for (const file of changed) {
    const abs = resolve(root, file)
    const current = problemCount(await eslint.lintFiles([abs]))

    let baseText = null
    try {
      baseText = git(root, ['show', `${base}:${file}`])
    } catch {
      baseText = null // absent at the base
    }
    const atBase = baseText === null ? 0 : problemCount(await eslint.lintText(baseText, { filePath: abs }))

    console.log(`${file} ${current} ${atBase}`)
    if (current > atBase) above.push({ file, current, atBase })
  }

  for (const { file, current, atBase } of above) {
    console.log(`ABOVE BASE ${file} ${current} > ${atBase}`)
  }
  return above.length > 0 ? EXIT_ABOVE_BASE : EXIT_OK
}

main(process.argv.slice(2)).then(
  code => process.exit(code),
  err => {
    console.error(err instanceof Error ? err.message : String(err))
    process.exit(EXIT_NO_FILES)
  },
)
