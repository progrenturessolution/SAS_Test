export const TAKE_EXAM_SELECT_EXCLUSION =
  "-sections.questions.explanation -sections.questions.modelAnswer -sections.questions.rubric -sections.questions.correctAnswer -settings.competitiveGenerator"

const LAUNCH_TTL_MS = 3 * 60 * 1000
const INSTITUTE_TTL_MS = 15 * 60 * 1000

export interface ExamLaunchPayload {
  exam: any
  attempt: any
  showResults?: boolean
  storedAt: number
}

interface StoredInstituteEntry {
  institute: any
  storedAt: number
}

const memoryLaunchCache = new Map<string, ExamLaunchPayload>()
const memoryInstituteCache = new Map<string, StoredInstituteEntry>()

/**
 * Strips answer keys, model answers, rubrics, explanations, and private generator config
 * so client-side take payloads never expose grading secrets.
 */
export function sanitizeExamForTake<T extends Record<string, any>>(exam: T): T {
  if (!exam || typeof exam !== "object") return exam

  const clonedSettings = exam.settings ? { ...exam.settings } : undefined
  if (clonedSettings && "competitiveGenerator" in clonedSettings) {
    delete clonedSettings.competitiveGenerator
  }

  const sanitizedSections = Array.isArray(exam.sections)
    ? exam.sections.map((section: any) => ({
        ...section,
        questions: Array.isArray(section?.questions)
          ? section.questions.map((question: any) => {
              if (!question || typeof question !== "object") return question
              const rest = { ...question }
              delete rest.explanation
              delete rest.modelAnswer
              delete rest.rubric
              delete rest.correctAnswer
              if (rest.type === "coding" && Array.isArray(rest.testCases)) {
                rest.testCases = rest.testCases.filter(
                  (testCase: any) => !testCase?.hidden
                )
              }
              return rest
            })
          : section?.questions,
      }))
    : exam.sections

  return {
    ...exam,
    ...(clonedSettings !== undefined ? { settings: clonedSettings } : {}),
    ...(sanitizedSections !== undefined ? { sections: sanitizedSections } : {}),
  }
}

/**
 * Merges cached institute branding (name, code, themeColor, logo) into a take-mode exam payload
 * so skipped-logo fast launches preserve complete branding without re-transferring base64 logos.
 */
export function mergeExamInstituteFallback<T extends Record<string, any>>(
  examData: T,
  cachedInstitute: any
): T {
  if (!examData || !cachedInstitute) return examData
  const currentInst = examData.institute
  return {
    ...examData,
    institute: {
      ...cachedInstitute,
      ...(currentInst || {}),
      logo: currentInst?.logo ?? cachedInstitute.logo ?? null,
      themeColor: currentInst?.themeColor || cachedInstitute.themeColor,
      name: currentInst?.name || cachedInstitute.name,
    },
  }
}

function getSessionStorageSafe(): Storage | null {
  if (typeof window === "undefined") return null
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

function launchStorageKey(examId: string, attemptId: string): string {
  return `sas-exam-launch:${examId}:${attemptId}`
}

function instituteStorageKey(examId: string): string {
  return `sas-exam-institute:${examId}`
}

/**
 * Caches institute branding locally (including base64 logo) so `/take` refreshes can request `?skipLogo=1`.
 */
export function saveCachedExamInstitute(examId: string, institute: any): void {
  if (!examId || !institute) return
  const entry: StoredInstituteEntry = { institute, storedAt: Date.now() }
  memoryInstituteCache.set(examId, entry)
  const storage = getSessionStorageSafe()
  if (storage) {
    try {
      storage.setItem(instituteStorageKey(examId), JSON.stringify(entry))
    } catch {
      // Ignore quota errors cleanly; memory cache remains intact for SPA navigation
    }
  }
}

export function getCachedExamInstitute(examId: string): any | null {
  if (!examId) return null
  const now = Date.now()
  const mem = memoryInstituteCache.get(examId)
  if (mem && now - mem.storedAt <= INSTITUTE_TTL_MS) {
    return mem.institute
  }
  const storage = getSessionStorageSafe()
  if (!storage) return null
  try {
    const raw = storage.getItem(instituteStorageKey(examId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredInstituteEntry
    if (parsed?.institute && now - (parsed.storedAt || 0) <= INSTITUTE_TTL_MS) {
      memoryInstituteCache.set(examId, parsed)
      return parsed.institute
    }
    storage.removeItem(instituteStorageKey(examId))
  } catch {
    // Ignore corrupt cache entries
  }
  return null
}

/**
 * Stores pre-loaded take-mode exam + attempt data across the `/exam/[id]` -> `/exam/[id]/take` transition
 * so `/take` opens immediately without waiting on redundant secondary API requests.
 */
export function saveExamLaunchPayload(
  examId: string,
  attemptId: string,
  payload: { exam: any; attempt: any; showResults?: boolean }
): void {
  if (!examId || !attemptId || !payload?.exam || !payload?.attempt) return
  const key = launchStorageKey(examId, attemptId)
  const record: ExamLaunchPayload = {
    exam: payload.exam,
    attempt: payload.attempt,
    showResults: payload.showResults,
    storedAt: Date.now(),
  }
  memoryLaunchCache.set(key, record)
  if (payload.exam.institute) {
    saveCachedExamInstitute(examId, payload.exam.institute)
  }

  const storage = getSessionStorageSafe()
  if (storage) {
    try {
      // Omit duplicate heavy base64 logo inside launch storage when institute cache already stores it
      const storageExam = payload.exam.institute?.logo
        ? {
            ...payload.exam,
            institute: { ...payload.exam.institute, logo: undefined },
          }
        : payload.exam
      storage.setItem(
        key,
        JSON.stringify({
          ...record,
          exam: storageExam,
        })
      )
    } catch {
      // Safe fallback: SPA memory cache still delivers instant handoff even on 5MB+ SVG exams
    }
  }
}

/**
 * Reads a non-expired launch handoff payload without deleting immediately (React StrictMode safe).
 */
export function readExamLaunchPayload(examId: string, attemptId: string): ExamLaunchPayload | null {
  if (!examId || !attemptId) return null
  const key = launchStorageKey(examId, attemptId)
  const now = Date.now()
  const cachedInstitute = getCachedExamInstitute(examId)

  const mem = memoryLaunchCache.get(key)
  if (mem && now - mem.storedAt <= LAUNCH_TTL_MS) {
    return {
      ...mem,
      exam: mergeExamInstituteFallback(mem.exam, cachedInstitute),
    }
  }
  memoryLaunchCache.delete(key)

  const storage = getSessionStorageSafe()
  if (!storage) return null
  try {
    const raw = storage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as ExamLaunchPayload
    if (!parsed?.exam || !parsed?.attempt || now - (parsed.storedAt || 0) > LAUNCH_TTL_MS) {
      storage.removeItem(key)
      return null
    }
    const hydrated: ExamLaunchPayload = {
      ...parsed,
      exam: mergeExamInstituteFallback(parsed.exam, cachedInstitute),
    }
    memoryLaunchCache.set(key, hydrated)
    return hydrated
  } catch {
    return null
  }
}

