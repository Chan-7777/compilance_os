// The exporter's declaration to the bank for shipping bills up to Rs 10 lakh
// (Phase 9, D-10). Printing it writes nothing and closes nothing.
// Wording comes from 09-SOURCES only: "in full or otherwise", no deadline.

import { documentColors as colors } from '@theme/index'
import { formatDate, localToday } from '@/lib/date'
import { formatMoney } from '@/lib/money'
import type { CompanyProfile } from '@/types'

export interface DeclarationBill {
  number: string
  /** Only a date that came from the shipping bill. */
  sbDate?: string
  valueInr: number
}

// The page is opened from the app's origin, so every user value is escaped.
const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

export function declarationHtml(bills: DeclarationBill[], company: CompanyProfile, options: { quarter?: string } = {}): string {
  const address = [company.address, company.city, company.state, company.pin].filter(Boolean).join(', ')
  const rows = bills.map((b, i) => `
      <tr><td>${i + 1}</td><td>${esc(b.number)}</td><td>${b.sbDate ? formatDate(b.sbDate) : ''}</td><td class="num">${formatMoney(b.valueInr, 'INR')}</td></tr>`).join('')
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Declaration for closure of EDPMS entries</title>
<style>
  body { font-family: sans-serif; color: ${colors.text}; max-width: 720px; margin: 32px auto; padding: 0 24px; line-height: 1.5; }
  table { width: 100%; border-collapse: collapse; margin: 16px 0; }
  th, td { border: 1px solid ${colors.border}; padding: 6px 8px; text-align: left; }
  .num { text-align: right; }
  .sig { margin-top: 64px; }
</style></head><body>
  <p><strong>${esc(company.name || '')}</strong><br>${company.iec ? `IEC: ${esc(company.iec)}<br>` : ''}${esc(address)}</p>
  <p>Date: ${formatDate(localToday())}</p>
  <p>To: The Manager, Authorised Dealer bank<br>Bank: ______________________________</p>
  <p><strong>Subject: Declaration for closure of EDPMS entries, shipping bills up to Rs 10 lakh</strong></p>
  <p>We declare that payment against each shipping bill listed below has been realised, in full or otherwise. We request you to close these entries in EDPMS under the proviso to Regulation 4(2) of the Foreign Exchange Management (Export and Import of Goods and Services) Regulations, 2026 (FEMA 23(R)/2026-RB).</p>
  ${options.quarter ? `<p>Quarter (by shipping bill date): ${esc(options.quarter)}</p>` : ''}
  <table>
    <thead><tr><th>No.</th><th>Shipping bill number</th><th>SB date</th><th class="num">Value on the shipping bill (Rs)</th></tr></thead>
    <tbody>${rows}
    </tbody>
  </table>
  <div class="sig"><p>Authorised signatory<br>Name: ______________________________<br>Designation: ${company.designation ? esc(company.designation) : '______________________________'}</p></div>
</body></html>`
}

export function openDeclaration(bills: DeclarationBill[], company: CompanyProfile, options: { quarter?: string } = {}): void {
  const win = window.open('', '_blank')
  if (win) { win.document.write(declarationHtml(bills, company, options)); win.document.close() }
}
