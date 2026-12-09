"use client"

const ACCESS_CACHE_TTL_MS = 30_000

let cachedAccessData: Record<string, any> | null = null
let cachedAccessAt = 0
let inFlightAccessPromise: Promise<Record<string, any> | null> | null = null
let listenerAttached = false

export function invalidateInstituteAccessCache() {
  cachedAccessData = null
  cachedAccessAt = 0
}

function ensureInvalidationListeners() {
  if (listenerAttached || typeof window === "undefined") return
  listenerAttached = true
  window.addEventListener("institute-settings-updated", invalidateInstituteAccessCache)
  window.addEventListener("exam-quota-updated", invalidateInstituteAccessCache)
}

export async function getInstituteAccessCached(options?: {
  force?: boolean
}): Promise<Record<string, any> | null> {
  ensureInvalidationListeners()
  const now = Date.now()

  if (!options?.force && cachedAccessData && now - cachedAccessAt < ACCESS_CACHE_TTL_MS) {
    return cachedAccessData
  }

  if (!options?.force && inFlightAccessPromise) {
    return inFlightAccessPromise
  }

  inFlightAccessPromise = fetch("/api/admin/institute-access", {
    credentials: "include",
  })
    .then(async (res) => {
      if (!res.ok) return null
      const data = await res.json().catch(() => null)
      if (data) {
        cachedAccessData = data
        cachedAccessAt = Date.now()
      }
      return data
    })
    .catch(() => null)
    .finally(() => {
      inFlightAccessPromise = null
    })

  return inFlightAccessPromise
}

