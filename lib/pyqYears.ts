export const PYQ_YEAR_OPTIONS = Array.from({ length: 2026 - 1999 + 1 }, (_, idx) =>
  String(2026 - idx)
)

export function normalizePyqYears(input: unknown): string[] {
  if (!Array.isArray(input)) return []
  const allowed = new Set<string>(PYQ_YEAR_OPTIONS)
  const seen = new Set<string>()
  const cleaned: string[] = []
  for (const item of input) {
    const yr = String(item ?? "").trim()
    if (!/^\d{4}$/.test(yr)) continue
    if (allowed.size > 0 && !allowed.has(yr)) continue
    if (!seen.has(yr)) {
      seen.add(yr)
      cleaned.push(yr)
    }
  }
  return cleaned.sort((a, b) => Number(b) - Number(a))
}

