'use strict';

// Repo-wide token ratchet (UI-SPEC Release Mechanism 7, RESEARCH 6.3).
//
// Scans every .ts, .tsx and .css file under src and counts, per file, the
// offences in eight categories. Each count is compared with the committed
// baseline in scripts/check-tokens.baseline.json. A count may go down; it may
// never go up, and a file that is not in the baseline may not have any offence.
//
//   npm run check:tokens                          compare with the baseline
//   npm run check:tokens -- --update-baseline     write lower counts (never higher)
//
// The module also exports its pieces so src/check-tokens.test.ts can test them.

const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.join(__dirname, '..');
const DEFAULT_BASELINE = path.join(__dirname, 'check-tokens.baseline.json');

const CATEGORIES = ['hex', 'emoji', 'gradient', 'blur', 'shadow', 'radius', 'fontSize', 'fontWeight'];

// Not scanned: the six generated documents (D-22, they keep documentColors and
// their own CSS) and the token source itself (D-01, raw hex lives there).
const EXCLUDED = [
  'src/lib/cbam-report.ts',
  'src/lib/deal-pack.ts',
  'src/lib/eu-documents.ts',
  'src/lib/invoice-documents.ts',
  'src/lib/lc-template.ts',
  'src/lib/rodtep-report.ts',
  'src/theme/ds.ts',
];

// Allowed literal sizes in px: caption 12, body 14, heading 18, display 24.
const FONT_SIZES = new Set([12, 14, 18, 24]);
// Allowed literal weights: regular 400, strong 600.
const FONT_WEIGHTS = new Set([400, 600]);
// Radius above this many px is an offence (ds.radius.overlay is 6px).
const MAX_RADIUS = 6;

// A flag is two regional indicators and counts once.
const EMOJI = /[\u{1F1E6}-\u{1F1FF}]{2}|[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu;
const HEX = /(?<!&)#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g;
const GRADIENT = /(?:linear|radial|conic)-gradient/g;
const BLUR = /backdrop-filter|backdropFilter|blur\(/g;

// Declarations. The captured value runs to the next comma, brace or semicolon
// in TS/TSX and to the next semicolon or brace in CSS.
const SHADOW_TS = /(?<![\w.-])boxShadow\s*:\s*([^,};\n]+)/g;
const SHADOW_CSS = /(?<![\w.])box-shadow\s*:\s*([^;}\n]+)/g;
const RADIUS_TS = /(?<![\w.-])(?:borderRadius|border(?:Top|Bottom)(?:Left|Right)Radius)\s*:\s*([^,};\n]+)/g;
const RADIUS_CSS = /(?<![\w.])border(?:-(?:top|bottom)-(?:left|right))?-radius\s*:\s*([^;}\n]+)/g;
const SIZE_TS = /(?<![\w.-])fontSize\s*:\s*([^,};\n]+)/g;
const SIZE_CSS = /(?<![\w.-])font-size\s*:\s*([^;}\n]+)/g;
const WEIGHT_TS = /(?<![\w.-])fontWeight\s*:\s*([^,};\n]+)/g;
const WEIGHT_CSS = /(?<![\w.-])font-weight\s*:\s*([^;}\n]+)/g;

// A number with an optional unit, not part of an identifier ("2xl", "sm2").
const LENGTH = /(?<![\w.#$-])(\d+(?:\.\d+)?)(px|rem|em|pt|%)?(?![\w.])/g;
const WEIGHT_NUMBER = /(?<![\w.#$-])(\d{3})(?![\w.])/g;
const WEIGHT_WORD = /(?<![\w.$-])(bold|bolder|lighter)(?![\w$])/g;

function stripVars(value) {
  return value.replace(/var\([^)]*\)/g, '');
}

function declarationValues(line, ...patterns) {
  const out = [];
  for (const re of patterns) {
    for (const m of line.matchAll(re)) out.push(m[1].trim());
  }
  return out;
}

function lengths(value) {
  const out = [];
  for (const m of stripVars(value).matchAll(LENGTH)) out.push({ n: Number(m[1]), unit: m[2] || '' });
  return out;
}

// A shadow value is fine when it is none, a CSS variable, or a reference to a
// token (an identifier path such as ds.shadow.overlay or shadow.sm).
function shadowOk(value) {
  const v = value.replace(/\s+as\s+const\s*$/, '').trim();
  if (/^(['"`])none\1$/.test(v) || v === 'none') return true;
  if (/^var\(--[\w-]+\)$/.test(v)) return true;
  return /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*|\[[^\]]+\])*$/.test(v);
}

function radiusOffends(value) {
  return lengths(value).some(({ n, unit }) => {
    if (unit === '%') return false;
    if (unit === 'rem' || unit === 'em') return n * 16 > MAX_RADIUS;
    return n > MAX_RADIUS;
  });
}

function fontSizeOffends(value) {
  return lengths(value).some(({ n, unit }) => !((unit === '' || unit === 'px') && FONT_SIZES.has(n)));
}

function fontWeightOffends(value) {
  const v = stripVars(value);
  for (const m of v.matchAll(WEIGHT_NUMBER)) if (!FONT_WEIGHTS.has(Number(m[1]))) return true;
  return (v.match(WEIGHT_WORD) || []).length > 0;
}

function emptyCounts() {
  const counts = {};
  for (const c of CATEGORIES) counts[c] = 0;
  return counts;
}

/**
 * Counts the offences in one file's text.
 * Returns { counts, offences } where counts has every category and offences is
 * a list of { line (1-based), category, text } in line order.
 */
function scanText(relPath, text) {
  const counts = emptyCounts();
  const offences = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, idx) => {
    const add = (category, n) => {
      if (n <= 0) return;
      counts[category] += n;
      offences.push({ line: idx + 1, category, text: line.trim() });
    };
    add('hex', (line.match(HEX) || []).length);
    add('emoji', (line.match(EMOJI) || []).length);
    add('gradient', (line.match(GRADIENT) || []).length);
    add('blur', (line.match(BLUR) || []).length);
    add('shadow', declarationValues(line, SHADOW_TS, SHADOW_CSS).filter(v => !shadowOk(v)).length);
    add('radius', declarationValues(line, RADIUS_TS, RADIUS_CSS).filter(radiusOffends).length);
    add('fontSize', declarationValues(line, SIZE_TS, SIZE_CSS).filter(fontSizeOffends).length);
    add('fontWeight', declarationValues(line, WEIGHT_TS, WEIGHT_CSS).filter(fontWeightOffends).length);
  });
  return { counts, offences };
}

/** True when a path relative to the repo root (POSIX separators) is scanned. */
function isScanned(relPath) {
  if (!/\.(ts|tsx|css)$/.test(relPath)) return false;
  if (/\.d\.ts$/.test(relPath)) return false;
  if (/\.(test|spec)\.(ts|tsx)$/.test(relPath)) return false;
  if (/(^|\/)__snapshots__\//.test(relPath)) return false;
  if (relPath.startsWith('src/test/')) return false;
  return !EXCLUDED.includes(relPath);
}

function walk(dir, out) {
  for (const name of fs.readdirSync(dir)) {
    if (name === 'node_modules' || name === '__snapshots__') continue;
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

/**
 * Scans every file under <root>/src.
 * Returns { counts, offences }: counts maps a relative POSIX path to its
 * non-zero category counts (files with no offence are left out); offences maps
 * the same paths to their offence lists.
 */
function scanTree(root) {
  const srcDir = path.join(root, 'src');
  const counts = {};
  const offences = {};
  if (!fs.existsSync(srcDir)) return { counts, offences };
  const files = walk(srcDir, []).map(f => path.relative(root, f).split(path.sep).join('/')).sort();
  for (const rel of files) {
    if (!isScanned(rel)) continue;
    const result = scanText(rel, fs.readFileSync(path.join(root, rel), 'utf8'));
    const nonZero = {};
    for (const c of CATEGORIES) if (result.counts[c] > 0) nonZero[c] = result.counts[c];
    if (Object.keys(nonZero).length === 0) continue;
    counts[rel] = nonZero;
    offences[rel] = result.offences;
  }
  return { counts, offences };
}

/**
 * Compares two per-file count maps (baseline.files and the current scan).
 * raised: any file/category above its baseline, including a file that is not in
 * the baseline. lowered: any file/category that went down, including a file
 * that no longer has an offence or no longer exists.
 */
function compare(baseline, current) {
  const raised = [];
  const lowered = [];
  const files = new Set([...Object.keys(baseline), ...Object.keys(current)]);
  for (const file of [...files].sort()) {
    const before = baseline[file] || {};
    const now = current[file] || {};
    for (const category of CATEGORIES) {
      const b = before[category] || 0;
      const c = now[category] || 0;
      if (c > b) raised.push({ file, category, baseline: b, current: c });
      else if (c < b) lowered.push({ file, category, baseline: b, current: c });
    }
  }
  return { raised, lowered };
}

function readBaseline(baselinePath) {
  if (!fs.existsSync(baselinePath)) return null;
  const parsed = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  return parsed.files || {};
}

function writeBaseline(baselinePath, counts) {
  const files = {};
  for (const file of Object.keys(counts).sort()) {
    files[file] = {};
    for (const c of CATEGORIES) if (counts[file][c] > 0) files[file][c] = counts[file][c];
  }
  const body = {
    note: 'Token ratchet baseline. Counts may only go down. Written by: npm run check:tokens -- --update-baseline',
    categories: CATEGORIES,
    files,
  };
  fs.mkdirSync(path.dirname(baselinePath), { recursive: true });
  fs.writeFileSync(baselinePath, JSON.stringify(body, null, 2) + '\n');
}

function totals(counts) {
  const t = emptyCounts();
  for (const file of Object.keys(counts)) for (const c of CATEGORIES) t[c] += counts[file][c] || 0;
  return t;
}

function describeTotals(counts) {
  const t = totals(counts);
  return CATEGORIES.map(c => `${c} ${t[c]}`).join(', ');
}

function printRaised(raised, offences, log) {
  for (const r of raised) {
    log(`RAISED ${r.file} ${r.category}: ${r.baseline} -> ${r.current}`);
    for (const o of (offences[r.file] || []).filter(x => x.category === r.category)) {
      log(`  ${r.file}:${o.line} [${r.category}] ${o.text.slice(0, 140)}`);
    }
  }
}

/**
 * The command line. Returns the exit code instead of exiting, so a test can
 * call it with a temporary tree.
 */
function main(argv, opts) {
  const root = (opts && opts.root) || REPO_ROOT;
  const baselinePath = (opts && opts.baselinePath) || DEFAULT_BASELINE;
  const log = (opts && opts.log) || (line => console.log(line));
  const update = argv.includes('--update-baseline');

  const { counts, offences } = scanTree(root);
  const baseline = readBaseline(baselinePath);

  if (baseline === null) {
    if (update) {
      writeBaseline(baselinePath, counts);
      log(`Seeded ${path.relative(root, baselinePath).split(path.sep).join('/')} (${describeTotals(counts)}).`);
      return 0;
    }
    log(`No baseline file at ${path.relative(root, baselinePath).split(path.sep).join('/')}. Run: npm run check:tokens -- --update-baseline`);
    return 1;
  }

  const { raised, lowered } = compare(baseline, counts);

  if (raised.length > 0) {
    printRaised(raised, offences, log);
    if (update) {
      log('\n--update-baseline refuses to write a higher count. Baseline not changed.');
    } else {
      log(`\nToken check failed: ${raised.length} count(s) above the baseline. Fix the offences above; the baseline only goes down.`);
    }
    return 1;
  }

  if (update) {
    writeBaseline(baselinePath, counts);
    log(`Baseline updated (${describeTotals(counts)}). ${lowered.length} count(s) lowered.`);
    return 0;
  }

  if (lowered.length > 0) {
    log(`${lowered.length} count(s) are below the baseline:`);
    for (const l of lowered) log(`  ${l.file} ${l.category}: ${l.baseline} -> ${l.current}`);
    log('Run: npm run check:tokens -- --update-baseline');
  }
  log(`Token check passed (${describeTotals(counts)}).`);
  return 0;
}

module.exports = { scanText, scanTree, compare, isScanned, main, CATEGORIES, EXCLUDED };

if (require.main === module) {
  process.exit(main(process.argv.slice(2)));
}
