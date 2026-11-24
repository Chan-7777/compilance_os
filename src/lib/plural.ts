/**
 * A count followed by a noun: the singular at exactly one, the plural otherwise
 * (zero, two and more, negative and fractional counts included).
 *
 * `plural(1, 'bill')` is `1 bill`, `plural(2, 'bill')` is `2 bills`. An irregular
 * plural is named by the third argument: `plural(2, 'entry', 'entries')`.
 *
 * Used by the IGST stat sub-lines and the RoDTEP rate cell. There is no
 * optional-plural form ("bill(s)"), and a fraction such as "3/5 items" is not a
 * count and does not go through this helper.
 */
export function plural(n: number, one: string, many: string = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`
}
