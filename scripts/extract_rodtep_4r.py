"""Regenerate scripts/data/rodtep_rates_extracted.json from DGFT Appendix 4R.

Source: docs/Appendix+4R+wef+10th+October+2024.pdf (Notification 32/2024-25),
byte-identical to content.dgft.gov.in/Website/Appendix+4R+wef+10th+October+2024.pdf
as downloaded on 29 Sept 2026. Output is {tariff item: rate % of FOB}, the
shape scripts/seed_rodtep.mjs loads into rodtep_rates. Rates are copied as
printed; nothing is halved. Notification 60/2025-26's 50% cut applied only to
Ch 25+ exports with a let-export date 23 Feb - 22 Mar 2026 and is applied by
date in src/lib/rodtep.ts (applicableRodtepRate).

Checked on 29 Sept 2026: Notifications 39/2024-25, 10/2025-26 and 15/2026-27
add and omit tariff lines but change the rate of no line in this PDF. Their
new lines are NOT in this output: scripts/extract_rodtep_amendments.py reads
them and builds rodtep_rates_rows.json (this output + NIL + amendments),
which is what seed_rodtep.mjs loads. Value caps (column 6) are not taken either:
rodtep_rates has no column for them. Lines printed with rate NIL, or with a
specific rate in rupees per unit, are left out and listed in
rodtep_rates_source.json.

    pip install pymupdf
    python scripts/extract_rodtep_4r.py
"""
import hashlib
import json
import re
from pathlib import Path

import fitz  # PyMuPDF

ROOT = Path(__file__).resolve().parent.parent
PDF = ROOT / 'docs' / 'Appendix+4R+wef+10th+October+2024.pdf'
OUT = ROOT / 'scripts' / 'data' / 'rodtep_rates_extracted.json'
SOURCE = ROOT / 'scripts' / 'data' / 'rodtep_rates_source.json'

TARIFF = re.compile(r'\d{8}')
ENTRY = re.compile(r'\d{1,5}')
RATE = re.compile(r'(\d+(?:\.\d+)?)\s*%')


def lines(doc):
    for page in doc:
        for text in page.get_text().split('\n'):
            if text.strip():
                yield text.strip()


def main():
    tokens = list(lines(fitz.open(PDF)))

    # A row starts with its entry number (column 1) followed by the tariff
    # item (column 2). Entry numbers run 1..N with no gaps: that is the check
    # that no row was missed or split.
    starts = [i for i in range(1, len(tokens))
              if TARIFF.fullmatch(tokens[i]) and ENTRY.fullmatch(tokens[i - 1])]
    entries = [int(tokens[i - 1]) for i in starts]
    if entries != list(range(1, len(entries) + 1)):
        gaps = [(a, b) for a, b in zip(entries, entries[1:]) if b != a + 1]
        raise SystemExit(f'entry numbers are not 1..N; first breaks: {gaps[:5]}')

    rates, nil, specific = {}, [], {}
    for n, i in enumerate(starts):
        end = starts[n + 1] - 1 if n + 1 < len(starts) else len(tokens)
        # The description can itself contain a percentage ("exceeding 6%"),
        # so the rate is the LAST whole-token percentage in the row.
        row = tokens[i + 1:end]
        found = [m for m in (RATE.fullmatch(t) for t in row) if m]
        hs = tokens[i]
        if not found:
            # Some lines carry no % rate: "NIL" (listed, not eligible) or a
            # specific rate in rupees per unit ("Rs. 400"), which a % column
            # cannot hold. Both are left out, as the 18 Mar table did.
            specific_rate = next((t for t in row if t.startswith('Rs')), None)
            if specific_rate:
                specific[hs] = specific_rate
            elif 'NIL' in (t.upper() for t in row):
                nil.append(hs)
            else:
                raise SystemExit(f'no rate for entry {entries[n]} ({hs})')
            continue
        if hs in rates:
            raise SystemExit(f'tariff item {hs} appears twice')
        rates[hs] = float(found[-1].group(1))

    OUT.write_text(json.dumps(rates, separators=(',', ':')), encoding='utf-8')
    SOURCE.write_text(json.dumps({
        'file': PDF.relative_to(ROOT).as_posix(),
        'sha256': hashlib.sha256(PDF.read_bytes()).hexdigest(),
        'url': 'https://content.dgft.gov.in/Website/Appendix+4R+wef+10th+October+2024.pdf',
        'notification': 'Appendix 4R w.e.f. 10.10.2024, Notification 32/2024-25 dated 30.09.2024',
        'entries': len(entries),
        'rows': len(rates),
        'nil': nil,
        'specificRate': specific,
        'read': '2026-09-29',
    }, indent=2) + '\n', encoding='utf-8')
    print(f'{len(entries)} entries: {len(rates)} rows -> {OUT.relative_to(ROOT)}, {len(nil)} NIL and {len(specific)} specific-rate lines left out')


if __name__ == '__main__':
    main()
