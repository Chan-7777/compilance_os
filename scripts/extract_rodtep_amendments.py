"""Extract the Appendix 4R tariff-line additions and omissions made after the
10.10.2024 appendix, from the DGFT annexures saved in docs/.

Sibling of extract_rodtep_4r.py. Writes scripts/data/rodtep_amendments.json:
per notification, the 4R lines added ({tariff item: rate % of FOB}, "NIL"
for a NIL line) and the lines omitted, with the date they take effect.

Then writes scripts/data/rodtep_rates_rows.json, the rows seed_rodtep.mjs
upserts, {tariff item: {rate, valid_from, valid_until}}:
  - every rate in rodtep_rates_extracted.json (the 10.10.2024 appendix),
    open-ended;
  - its NIL lines (rodtep_rates_source.json) at rate 0, so a NIL line resolves
    to NIL instead of a sibling's rate by 6-digit prefix;
  - each added line, valid_from the day its notification takes effect;
  - each omitted line, valid_until the day before.
The rupees-per-unit lines stay out, as before.

    39/2024-25 (28.10.2024)  Annexure A, 4R, w.e.f. 10.10.2024
    10/2025-26 (26.05.2025)  Annexure A, 4R (DTA), w.e.f. 01.05.2025
    15/2026-27 (30.04.2026)  Annexure A (4R additions) and C (4R and 4RE
                             omissions), w.e.f. 01.05.2026

Not taken: 4RE annexures (Appendix 4RE is not in rodtep_rates), 39's
Annexures C/D (1-9 Oct 2024 only, before the 10.10.2024 appendix), the
description-only changes (15's D/E), and value caps (rodtep_rates has no
column for them). Rows are checked against the counts each notification
states (10/2025-26 states none: pinned); the script fails if they differ.

    pip install pymupdf
    python scripts/extract_rodtep_amendments.py
"""
import hashlib
import json
import re
from datetime import date, timedelta
from pathlib import Path

import fitz  # PyMuPDF

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'scripts' / 'data' / 'rodtep_amendments.json'
RATES = ROOT / 'scripts' / 'data' / 'rodtep_rates_extracted.json'
SOURCE = ROOT / 'scripts' / 'data' / 'rodtep_rates_source.json'
ROWS = ROOT / 'scripts' / 'data' / 'rodtep_rates_rows.json'

SOURCES = [
    {
        'notification': '39/2024-25',
        'dated': '2024-10-28',
        'effective': '2024-10-10',
        'file': 'docs/Annexure to Notification No. 39.pdf',
        'url': 'https://content.dgft.gov.in/Website/Annexure%20to%20Notification%20No.%2039.pdf',
        'notice': 'docs/DGFT_Notification_39_2024-25.pdf',
        'sections': {'A': ('4R', 'both')},
        # Notice: 39 lines added, 13 deleted, 2 descriptions changed. The 2
        # changed lines are listed in Annexure A with their (unchanged) rate.
        'expect': (41, 13),
    },
    {
        'notification': '10/2025-26',
        'dated': '2025-05-26',
        'effective': '2025-05-01',
        'file': 'docs/DGFT_Annexure_10_2025-26.pdf',
        'url': 'https://content.dgft.gov.in/Website/dgftprod/a56241f4-bcf6-4bc4-99c1-70051f7c19eb/Changes%20in%20Tariff%20Items%20under%20RoDTEP%20Schedule%204R%20and%204RE%20consequent%20to%20the%20amendment%20of%20the%20First%20Schedule%20to%20the%20Customs%20Tariff%20Act.pdf',
        'notice': 'docs/DGFT_Notification_10_2025-26.pdf',
        'sections': {'A': ('4R', 'both')},
        # The notice states no counts; pinned to what was read on 30.09.2026.
        'expect': (189, 62),
    },
    {
        'notification': '15/2026-27',
        'dated': '2026-04-30',
        'effective': '2026-05-01',
        'file': 'docs/DGFT_Annexure_15_2026-27.pdf',
        'url': 'https://content.dgft.gov.in/Changes+to+be+made+in+Appendix+4R+and+Appendix+4RE.pdf',
        'notice': 'docs/DGFT_Notification_15_2026-27.pdf',
        'sections': {'A': ('4R', 'added'), 'C': ('4R+4RE', 'omitted')},
        # Notice: 142 lines added, 50 deleted.
        'expect': (142, 50),
    },
]

TARIFF = re.compile(r'(\d{8})(?:\s+(.*))?')
ANNEX = re.compile(r'Annexure-\s*([A-Z])\b')
RATE = re.compile(r'(\d+(?:\.\d+)?)\s*%')


def tokens(pdf):
    for page in fitz.open(pdf):
        # Text comes in stream order, which follows the tables top to bottom,
        # but an "Annexure-X" label can be out of place: 10/2025-26 page 8
        # streams its bottom-of-page "Annexure-B" before the 4R rows above it.
        # Each label is emitted just before the first block at or below it.
        blocks = [b for b in page.get_text('blocks') if b[4].strip()]
        labels = sorted((b for b in blocks if ANNEX.match(b[4].strip())), key=lambda b: b[1])
        for b in blocks:
            if ANNEX.match(b[4].strip()):
                continue
            while labels and labels[0][1] <= b[1]:
                yield from label_lines(labels.pop(0))
            for text in b[4].split('\n'):
                if text.strip():
                    yield text.strip()
        for b in labels:
            yield from label_lines(b)


def label_lines(block):
    for text in block[4].split('\n'):
        if text.strip():
            yield text.strip()


def rows(pdf):
    """Yield (annexure, tariff item, row tokens) in reading order."""
    annex, hs, row = None, None, []
    for t in tokens(pdf):
        m = ANNEX.match(t)
        if m:
            if hs:
                yield annex, hs, row
            annex, hs, row = m.group(1), None, []
            continue
        m = TARIFF.fullmatch(t)
        if m:
            if hs:
                yield annex, hs, row
            hs, row = m.group(1), ([m.group(2)] if m.group(2) else [])
            continue
        if hs:
            row.append(t)
    if hs:
        yield annex, hs, row


def parse(source):
    added, omitted = {}, []
    for annex, hs, row in rows(ROOT / source['file']):
        if annex not in source['sections']:
            continue
        _, kind = source['sections'][annex]
        if any(t.lower().startswith('omitted') for t in row):
            if kind == 'added':
                raise SystemExit(f"{source['notification']}: {hs} omitted in additions annexure {annex}")
            omitted.append(hs)
            continue
        if kind == 'omitted':
            raise SystemExit(f"{source['notification']}: {hs} not marked Omitted in annexure {annex}")
        # The rate is the last percentage; a description can hold one too.
        at = [(i, m) for i, t in enumerate(row) for m in RATE.finditer(t)]
        if not at:
            if any(t.upper() == 'NIL' for t in row):
                added[hs] = 'NIL'
                continue
            raise SystemExit(f"{source['notification']}: no rate for {hs}: {row}")
        if hs in added:
            raise SystemExit(f"{source['notification']}: {hs} added twice")
        added[hs] = float(at[-1][1].group(1))
    return added, omitted


def main():
    out = []
    for s in SOURCES:
        added, omitted = parse(s)
        if (len(added), len(omitted)) != s['expect']:
            raise SystemExit(f"{s['notification']}: {len(added)} added, {len(omitted)} omitted; expected {s['expect']}")
        pdf = ROOT / s['file']
        out.append({
            'notification': s['notification'],
            'dated': s['dated'],
            'effective': s['effective'],
            'file': s['file'],
            'sha256': hashlib.sha256(pdf.read_bytes()).hexdigest(),
            'url': s['url'],
            'notice': s['notice'],
            'noticeSha256': hashlib.sha256((ROOT / s['notice']).read_bytes()).hexdigest(),
            'added': added,
            'omitted': sorted(omitted),
        })
        nil = sum(1 for v in added.values() if v == 'NIL')
        print(f"{s['notification']} w.e.f. {s['effective']}: {len(added)} added ({nil} NIL), {len(omitted)} omitted")
    OUT.write_text(json.dumps({'read': '2026-09-30', 'notifications': out}, indent=1) + '\n', encoding='utf-8')
    print(f'-> {OUT.relative_to(ROOT)}')

    rows = build_rows(out)
    ROWS.write_text(json.dumps(rows, separators=(',', ':'), sort_keys=True), encoding='utf-8')
    print(f"{len(rows)} rows ({sum(1 for r in rows.values() if r['valid_until'])} with valid_until, "
          f"{sum(1 for r in rows.values() if r['valid_from'])} with valid_from, "
          f"{sum(1 for r in rows.values() if r['rate'] == 0)} NIL) -> {ROWS.relative_to(ROOT)}")


def build_rows(notifications):
    rows = {hs: {'rate': rate, 'valid_from': None, 'valid_until': None}
            for hs, rate in json.loads(RATES.read_text(encoding='utf-8')).items()}
    for hs in json.loads(SOURCE.read_text(encoding='utf-8'))['nil']:
        rows[hs] = {'rate': 0, 'valid_from': None, 'valid_until': None}
    for n in sorted(notifications, key=lambda n: n['effective']):
        eff = date.fromisoformat(n['effective'])
        for hs, rate in n['added'].items():
            rate = 0 if rate == 'NIL' else rate
            if hs in rows:
                # Re-listed with its description changed: must be current and
                # at the same rate, or the notification did something this
                # model does not handle.
                if rows[hs]['valid_until'] or rows[hs]['rate'] != rate:
                    raise SystemExit(f"{n['notification']}: {hs} re-added as {rate}, table has {rows[hs]}")
                continue
            rows[hs] = {'rate': rate, 'valid_from': eff.isoformat(), 'valid_until': None}
        for hs in n['omitted']:
            if hs not in rows or rows[hs]['valid_until']:
                raise SystemExit(f"{n['notification']}: omits {hs}, which is not a current line")
            rows[hs]['valid_until'] = (eff - timedelta(days=1)).isoformat()
    return rows


if __name__ == '__main__':
    main()
