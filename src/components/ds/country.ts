// Country handling for CountryChip (DS-04, D-12): a 2-letter code as text,
// never a flag. The app stores a mix of codes and names (EU, US, UK, UAE,
// Japan, Australia, IN), so everything is normalised to an ISO-style code.

const ALIASES: Record<string, string> = {
  UK: 'GB',
  UAE: 'AE',
  JAPAN: 'JP',
  AUSTRALIA: 'AU',
  INDIA: 'IN',
  USA: 'US',
}

const NAMES: Record<string, string> = {
  EU: 'European Union',
  US: 'United States',
  GB: 'United Kingdom',
  AE: 'United Arab Emirates',
  JP: 'Japan',
  AU: 'Australia',
  IN: 'India',
  DE: 'Germany',
  NL: 'Netherlands',
}

/** Normalises a stored country value to a code. Null for missing or blank; an unknown longer value is returned trimmed and unchanged. */
export function toCountryCode(input: string | null | undefined): string | null {
  if (input == null) return null
  const trimmed = input.trim()
  if (!trimmed) return null
  const upper = trimmed.toUpperCase()
  if (Object.hasOwn(ALIASES, upper)) return ALIASES[upper]
  if (/^[A-Za-z]{2}$/.test(trimmed)) return upper
  return trimmed
}

/** The country's full name for a title or aria-label, or null when not known. */
export function countryName(code: string | null | undefined): string | null {
  if (!code) return null
  const key = code.toUpperCase()
  return Object.hasOwn(NAMES, key) ? NAMES[key] : null
}
