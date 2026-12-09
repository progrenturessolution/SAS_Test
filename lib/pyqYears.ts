export const PYQ_YEAR_OPTIONS = [
  "2025",
  "2024",
  "2023",
  "2022",
  "2021",
  "2020",
  "2019",
  "2018",
  "2017",
  "2016",
] as const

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

