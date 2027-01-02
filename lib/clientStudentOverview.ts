const OVERVIEW_CACHE_TTL_MS = 4000

let cachedOverview: { data: any; expiresAt: number } | null = null
let inFlightOverview: Promise<{ status: number; data: any | null }> | null = null
let inFlightSeq = 0

/**
 * Shared singleflight fetcher for `/api/student/overview` so StudentSidebar and
 * StudentDashboardPage reuse one network request when mounting together on `/student`.
 */
export async function fetchStudentOverviewShared(options?: {
  force?: boolean
}): Promise<{ status: number; data: any | null }> {
  const force = Boolean(options?.force)
  const now = Date.now()

  if (!force && cachedOverview && now < cachedOverview.expiresAt) {
    return { status: 200, data: cachedOverview.data }
  }

  if (!force && inFlightOverview) {
    return inFlightOverview
  }

  const seq = ++inFlightSeq
  const promise = (async () => {
    try {
      const res = await fetch("/api/student/overview", { credentials: "include" })
      if (!res.ok) {
        return { status: res.status, data: null }
      }
      const data = await res.json().catch(() => null)
      if (data && !data.error && inFlightSeq === seq) {
        cachedOverview = { data, expiresAt: Date.now() + OVERVIEW_CACHE_TTL_MS }
      }
      return { status: res.status, data }
    } finally {
      if (inFlightSeq === seq) {
        inFlightOverview = null
      }
    }
  })()

  inFlightOverview = promise
  return promise
}

export function clearStudentOverviewCache(): void {
  inFlightSeq += 1
  cachedOverview = null
  inFlightOverview = null
}
