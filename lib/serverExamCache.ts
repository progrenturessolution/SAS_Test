import { sanitizeExamForTake } from "@/lib/examLaunchCache"

interface CacheEntry<T> {
  value: T
  expiresAt: number
}

interface ServerExamCacheStore {
  takeExams: Map<string, CacheEntry<any>>
  takeExamInFlight: Map<string, Promise<any | null>>
  summaryExams: Map<string, CacheEntry<any>>
  summaryExamInFlight: Map<string, Promise<any | null>>
}

const TAKE_EXAM_TTL_MS = 30_000
const SUMMARY_EXAM_TTL_MS = 15_000
const MAX_CACHE_ENTRIES = 50

const globalForExamCache = globalThis as typeof globalThis & {
  __sasServerExamCache?: ServerExamCacheStore
}

function getStore(): ServerExamCacheStore {
  if (!globalForExamCache.__sasServerExamCache) {
    globalForExamCache.__sasServerExamCache = {
      takeExams: new Map(),
      takeExamInFlight: new Map(),
      summaryExams: new Map(),
      summaryExamInFlight: new Map(),
    }
  }
  return globalForExamCache.__sasServerExamCache
}

function setBounded<T>(map: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number) {
  if (map.size >= MAX_CACHE_ENTRIES && !map.has(key)) {
    const oldestKey = map.keys().next().value
    if (oldestKey !== undefined) {
      map.delete(oldestKey)
    }
  }
  map.set(key, { value, expiresAt: Date.now() + ttlMs })
}

/**
 * Singleflight + short TTL cache for sanitized take-mode exam payloads.
 * Collapses 250+ simultaneous "Start Exam" clicks into 1 MongoDB read while
 * returning a fresh top-level copy so callers can attach institute branding safely.
 */
export async function getOrLoadTakeExam(
  examId: string,
  loader: () => Promise<any | null>
): Promise<any | null> {
  const key = String(examId || "").trim()
  if (!key) return null

  const store = getStore()
  const now = Date.now()
  const cached = store.takeExams.get(key)
  if (cached && now < cached.expiresAt) {
    return { ...cached.value }
  }
  if (cached) store.takeExams.delete(key)

  const pending = store.takeExamInFlight.get(key)
  if (pending) {
    const res = await pending
    return res ? { ...res } : null
  }

  const promise = (async () => {
    try {
      const raw = await loader()
      if (!raw) return null
      const sanitized = sanitizeExamForTake(raw)
      setBounded(store.takeExams, key, sanitized, TAKE_EXAM_TTL_MS)
      return sanitized
    } finally {
      store.takeExamInFlight.delete(key)
    }
  })()

  store.takeExamInFlight.set(key, promise)
  const loaded = await promise
  return loaded ? { ...loaded } : null
}

/**
 * Singleflight + short TTL cache for lightweight exam summary payloads
 * used on exam login / thank-you pages during peak traffic bursts.
 */
export async function getOrLoadSummaryExam(
  examId: string,
  loader: () => Promise<any | null>
): Promise<any | null> {
  const key = String(examId || "").trim()
  if (!key) return null

  const store = getStore()
  const now = Date.now()
  const cached = store.summaryExams.get(key)
  if (cached && now < cached.expiresAt) {
    return { ...cached.value }
  }
  if (cached) store.summaryExams.delete(key)

  const pending = store.summaryExamInFlight.get(key)
  if (pending) {
    const res = await pending
    return res ? { ...res } : null
  }

  const promise = (async () => {
    try {
      const raw = await loader()
      if (!raw) return null
      setBounded(store.summaryExams, key, raw, SUMMARY_EXAM_TTL_MS)
      return raw
    } finally {
      store.summaryExamInFlight.delete(key)
    }
  })()

  store.summaryExamInFlight.set(key, promise)
  const loaded = await promise
  return loaded ? { ...loaded } : null
}

export function invalidateExamCache(examId: string): void {
  const key = String(examId || "").trim()
  if (!key) return
  const store = getStore()
  store.takeExams.delete(key)
  store.summaryExams.delete(key)
}

export function invalidateAllExamCaches(): void {
  const store = getStore()
  store.takeExams.clear()
  store.summaryExams.clear()
}

