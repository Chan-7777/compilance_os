// ============================================================================
// The euro price behind every CBAM levy figure the app prints (FIX-31).
//
// A levy estimate is embedded emissions x one price per tonne of CO2e. The price
// is the CBAM certificate price, which the European Commission calculates and
// publishes (Regulation (EU) 2023/956, Article 21). It changes every quarter in
// 2026 and every week from 2027, so this value is dated and cited: when the
// Commission publishes the next price, replace the values below from the source
// page and bump `retrieved`.
//
// Primary sources only (the Commission's own page and the Official Journal text).
// Never cite news, consultancy or blog summaries for this figure.
// ============================================================================

export interface CbamLevyBasis {
  /** 'official' = a price the Commission has published; 'indicative' = an assumed price. */
  kind: 'official' | 'indicative'
  /** Euro per tonne of CO2e. */
  eurPerTonne: number
  /** What the price is, with its limits; printed under a levy figure. */
  label: string
  /** One clause that completes "... CBAM levy <shortLabel>". */
  shortLabel: string
  /** The page the price was read from. */
  source: { title: string; url: string; retrieved: string; quote: string }
  /** The legal text that says how the price is set. */
  legalBasis: { title: string; url: string; quote: string }
  /** Quarter the price applies to, and the date the Commission published it. */
  quarter: string
  published: string
}

export const CBAM_LEVY_BASIS: CbamLevyBasis = {
  kind: 'official',
  eurPerTonne: 82.32,
  quarter: 'Q3 2026',
  published: '2026-10-05',
  shortLabel: "at €82.32/tCO₂e, the Commission's CBAM certificate price for Q3 2026",
  label:
    'Levy estimate = embedded emissions x €82.32 per tonne CO₂e, the CBAM certificate price the European '
    + 'Commission published on 5 October 2026 for goods imported in Q3 2026 (Regulation (EU) 2023/956, '
    + 'Article 21). The price that applies is the one for the quarter the goods are imported, so it can differ '
    + 'from this one. The estimate makes no deduction for free allocation or for a carbon price paid in India. '
    + 'It is not a bill.',
  source: {
    title: 'European Commission, DG Taxation and Customs Union: Price of CBAM certificates',
    url: 'https://taxation-customs.ec.europa.eu/carbon-border-adjustment-mechanism/price-cbam-certificates_en',
    retrieved: '2026-10-29',
    quote:
      'Each quarterly price in 2026 will apply to the sales of CBAM certificates corresponding to emissions in '
      + 'CBAM goods imported into the Union during that quarter. [Table row] Q3 2026 | 5 October 2026 | 82.32',
  },
  legalBasis: {
    title: 'Regulation (EU) 2023/956, Article 21(1a), inserted by Regulation (EU) 2025/2083',
    url: 'https://eur-lex.europa.eu/eli/reg/2025/2083/oj',
    quote:
      'the Commission shall calculate the price of CBAM certificates that corresponds to the embedded emissions '
      + 'declared in respect of the year 2026 [...] as the quarterly average of the closing prices of EU ETS '
      + 'allowances on the auction platform [...] of the quarter of importation of the goods in which those '
      + 'emissions are embedded.',
  },
}
