// RED stub: replaced by the cited levy basis in the GREEN commit.
export interface CbamLevyBasis {
  kind: 'official' | 'indicative'
  eurPerTonne: number
  label: string
  shortLabel: string
  source: { title: string; url: string; retrieved: string; quote: string }
}

export const CBAM_LEVY_BASIS: CbamLevyBasis = {
  kind: 'indicative',
  eurPerTonne: 65,
  label: 'STUB',
  shortLabel: 'STUB',
  source: { title: '', url: '', retrieved: '', quote: '' },
}
