// A weight in kilograms, Indian digit grouping. Kg is not money, and no
// options are passed, so a fractional weight prints exactly as the screens
// print it today (12,345.679).
export function formatKg(value: number): string {
  return value.toLocaleString('en-IN')
}
