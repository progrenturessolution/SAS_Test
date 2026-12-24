import { partitionDifficultyAcrossBatches } from "./examBlueprint"
import { computeDifficultyCounts, type DifficultyMixCounts } from "./promptBuilder"
import { CHAPTERS_DATABASE, getChapters, type ExamTarget, type GradeLevel, type CompetitiveSubject } from "../curriculumData"

export interface SubjectConfig {
  questions: number
  marksPerQuestion: number
  marks: number
}

export interface SubjectTypeRow {
  rowId: string
  formatId: string
  count: number
  marks: number
}

export interface PlannedGenerationBatch {
  id: string
  subject: string
  grade: string
  chapters: string[]
  focusSubtopics?: string[]
  batchIndex?: number
  formatId: string
  formatLabel: string
  count: number
  marks: number
  negativeMark: number
  difficultyCounts: DifficultyMixCounts
}

const QUESTION_FORMAT_LABELS_MAP: Record<string, string> = {
  mcq: "MCQ – Single Correct",
  mcq_multi: "MCQ – Multiple Correct",
  assertion: "Assertion & Reason",
  true_false: "True / False",
  fib: "Fill in the Blanks",
  descriptive: "Descriptive / Long Answer",
  diagram: "Diagram / Visual",
}

/**
 * Computes an automatic, marks-consistent question type breakdown (MCQ + Diagram/Visual)
 * for a single subject while handling both divisible and non-divisible total marks cleanly.
 */
export function buildAutoSubjectTypes(
  sub: string,
  targetQ: number,
  targetM: number,
  defaultMpq: number
): SubjectTypeRow[] {
  const q = Math.max(0, Math.round(targetQ))
  if (q === 0) return []

  const safeTargetM = Math.max(0, Math.round(targetM))
  const mpq = q > 0 && safeTargetM > 0 ? Math.max(1, Math.round(safeTargetM / q)) : Math.max(1, Math.round(defaultMpq) || 1)

  if (safeTargetM > q && safeTargetM % q !== 0 && q >= 2) {
    const lowM = Math.max(1, Math.floor(safeTargetM / q))
    const highCount = safeTargetM - lowM * q
    const lowCount = q - highCount
    if (highCount > 0 && lowCount > 0) {
      return [
        { rowId: `${sub}_auto_mcq`, formatId: "mcq", count: lowCount, marks: lowM },
        { rowId: `${sub}_auto_diagram`, formatId: "diagram", count: highCount, marks: lowM + 1 },
      ]
    }
  }

  if ((q * mpq === safeTargetM || safeTargetM === 0) && q >= 5) {
    const diagramCount = Math.min(q - 1, Math.max(1, Math.round(q * 0.16)))
    const mcqCount = q - diagramCount
    return [
      { rowId: `${sub}_auto_mcq`, formatId: "mcq", count: mcqCount, marks: mpq },
      { rowId: `${sub}_auto_diagram`, formatId: "diagram", count: diagramCount, marks: mpq },
    ]
  }

  return [{ rowId: `${sub}_auto_mcq`, formatId: "mcq", count: q, marks: mpq }]
}

/**
 * Ensures every selected subject has chapters populated for Auto Generate Test mode,
 * preserving chapters already picked by the user and filling any unpicked subject from curriculumData.
 */
export function resolveAutoChaptersForSubjects(params: {
  exam: ExamTarget
  grade: GradeLevel | "both"
  subjects: CompetitiveSubject[]
  existingSelectedChapters?: string[]
}): {
  selectedChapters: string[]
  perSubjectChapters: Record<string, string[]>
} {
  const { exam, grade, subjects, existingSelectedChapters = [] } = params
  const existingSet = new Set(existingSelectedChapters)
  const perSubjectChapters: Record<string, string[]> = {}
  const mergedChapters: string[] = []
  const seen = new Set<string>()

  const pushUnique = (name: string) => {
    if (!seen.has(name)) {
      seen.add(name)
      mergedChapters.push(name)
    }
  }

  for (const sub of subjects) {
    const subChapters = getChapters(exam, grade, sub).map((c) => c.name)
    const userPicked = subChapters.filter((name) => existingSet.has(name))
    const resolved = userPicked.length > 0 ? userPicked : subChapters
    perSubjectChapters[sub] = resolved
    resolved.forEach(pushUnique)
  }

  // Keep custom user-entered chapters that belong to selected custom topics/PDF even if not in catalog
  for (const ch of existingSelectedChapters) {
    pushUnique(ch)
  }

  return {
    selectedChapters: mergedChapters,
    perSubjectChapters,
  }
}

/**
 * Rotates through a subject's chapters across batches so large papers cover the full syllabus
 * instead of clustering repeatedly on the top 1-2 chapters.
 */
export function sliceChaptersForBatch(
  chapters: string[],
  batchIndex: number,
  maxSliceSize = 4
): string[] {
  if (chapters.length <= maxSliceSize) return chapters
  const step = Math.max(1, Math.min(maxSliceSize, Math.ceil(chapters.length / 4)))
  const start = (batchIndex * step) % chapters.length
  const slice: string[] = []
  for (let i = 0; i < maxSliceSize; i++) {
    slice.push(chapters[(start + i) % chapters.length])
  }
  return Array.from(new Set(slice))
}

/**
 * Interleaves subject batches round-robin so multi-subject exams generate questions
 * across all selected subjects simultaneously from the very first batches.
 */
export function interleaveSubjectBatches<T extends { subject: string }>(batches: T[]): T[] {
  if (batches.length <= 1) return batches
  const bySubject = new Map<string, T[]>()
  const subjectOrder: string[] = []

  for (const batch of batches) {
    if (!bySubject.has(batch.subject)) {
      bySubject.set(batch.subject, [])
      subjectOrder.push(batch.subject)
    }
    bySubject.get(batch.subject)!.push(batch)
  }

  const interleaved: T[] = []
  let round = 0
  let added = true
  while (added) {
    added = false
    for (const sub of subjectOrder) {
      const list = bySubject.get(sub)!
      if (round < list.length) {
        interleaved.push(list[round])
        added = true
      }
    }
    round++
  }

  return interleaved
}

/**
 * Plans balanced, interleaved generation batches across all selected subjects, grades,
 * question formats, chapters, and difficulty ratios.
 */
export function buildEntranceGenerationBatches(params: {
  exam: ExamTarget
  grade: GradeLevel | "both"
  subjects: CompetitiveSubject[]
  subjectDist: Record<string, SubjectConfig>
  subjectTypeDist: Record<string, SubjectTypeRow[]>
  generationMode: "manual" | "auto"
  selectedChapters: string[]
  hasTopicsOrPdf: boolean
  class11Weightage: number
  negativeMarkingEnabled: boolean
  negativeMarkPenalty: number
  difficulty: string
  defaultMarksPerQuestion: number
  resolveClassDistributionFn: (args: {
    totalQuestions: number
    hasClass11Chapters: boolean
    hasClass12Chapters: boolean
    gradeFilter?: string
    class11WeightPercent?: number
  }) => { class11Count: number; class12Count: number }
}): PlannedGenerationBatch[] {
  const {
    exam,
    grade,
    subjects,
    subjectDist,
    subjectTypeDist,
    generationMode,
    selectedChapters,
    hasTopicsOrPdf,
    class11Weightage,
    negativeMarkingEnabled,
    negativeMarkPenalty,
    difficulty,
    defaultMarksPerQuestion,
    resolveClassDistributionFn,
  } = params

  const rawBatches: Array<Omit<PlannedGenerationBatch, "difficultyCounts">> = []

  for (const sub of subjects) {
    const subCfg = subjectDist[sub] || { questions: 0, marksPerQuestion: defaultMarksPerQuestion, marks: 0 }
    if (subCfg.questions <= 0) continue

    const typeRows = (
      generationMode === "auto"
        ? buildAutoSubjectTypes(sub, subCfg.questions, subCfg.marks, subCfg.marksPerQuestion || defaultMarksPerQuestion)
        : subjectTypeDist[sub] || [
            {
              rowId: `${sub}_mcq`,
              formatId: "mcq",
              count: subCfg.questions,
              marks: Math.max(1, subCfg.marksPerQuestion || defaultMarksPerQuestion),
            },
          ]
    ).filter((r) => r.count > 0)

    const allSubChapters = getChapters(exam, grade, sub)
    const subSelected = selectedChapters.filter((name) => allSubChapters.some((c) => c.name === name))
    const usableChapters =
      subSelected.length > 0
        ? subSelected
        : hasTopicsOrPdf
        ? []
        : allSubChapters.map((c) => c.name)

    const all11Chapters = getChapters(exam, "11", sub).map((c) => c.name)
    const all12Chapters = getChapters(exam, "12", sub).map((c) => c.name)
    const ch11 = usableChapters.filter((name) => all11Chapters.includes(name))
    const ch12 = usableChapters.filter((name) => all12Chapters.includes(name))

    const formatPriority = (formatId: string) => {
      if (formatId === "diagram") return 0
      if (formatId === "descriptive") return 1
      if (formatId === "assertion" || formatId === "mcq_multi") return 2
      return 3
    }
    const orderedTypeRows = [...typeRows].sort(
      (a, b) => formatPriority(a.formatId) - formatPriority(b.formatId)
    )

    let subBatchCursor = 0

    for (const row of orderedTypeRows) {
      const classDist = resolveClassDistributionFn({
        totalQuestions: row.count,
        hasClass11Chapters: ch11.length > 0,
        hasClass12Chapters: ch12.length > 0,
        gradeFilter: grade,
        class11WeightPercent: class11Weightage,
      })

      const pushGradeBatches = (gradeLabel: string, count: number, targetChapters: string[]) => {
        let rem = count
        const chunkSize = row.formatId === "diagram" ? 3 : 12
        const pool = targetChapters.length > 0 ? targetChapters : usableChapters
        const plannedChunks: number[] = []
        while (rem > 0) {
          let take = Math.min(rem, chunkSize)
          if (row.formatId === "diagram") {
            if (rem === 4) take = 2
          } else if (rem > chunkSize && rem <= chunkSize + 2) {
            // Absorb tiny 1-2 question tails directly into the chunk to prevent orphan tail calls
            take = rem
          }
          plannedChunks.push(take)
          rem -= take
        }

        const totalSubChunks = plannedChunks.length
        plannedChunks.forEach((take, chunkIdx) => {
          const cursor = subBatchCursor++
          const batchChapters = sliceChaptersForBatch(pool, cursor)
          const resolvedChapters = batchChapters.length > 0 ? batchChapters : pool
          const resolvedSet = new Set(resolvedChapters.map((c) => c.toLowerCase()))
          const subtopicPool = Array.from(
            new Set(
              CHAPTERS_DATABASE.filter(
                (c) =>
                  c.subject === sub &&
                  resolvedSet.has(c.name.toLowerCase())
              ).flatMap((c) => c.subtopics || [])
            )
          )
          const focusSubtopics =
            totalSubChunks > 1 && subtopicPool.length > 0
              ? subtopicPool.filter((_, idx) => idx % totalSubChunks === chunkIdx)
              : subtopicPool

          rawBatches.push({
            id: `${sub}_${gradeLabel}_${row.formatId}_${rawBatches.length}_${Math.random().toString(36).slice(2, 6)}`,
            subject: sub,
            grade: gradeLabel,
            chapters: resolvedChapters,
            ...(focusSubtopics.length > 0 ? { focusSubtopics } : {}),
            batchIndex: cursor,
            formatId: row.formatId,
            formatLabel: QUESTION_FORMAT_LABELS_MAP[row.formatId] || row.formatId,
            count: take,
            marks: row.marks,
            negativeMark: row.formatId === "descriptive" ? 0 : negativeMarkingEnabled ? negativeMarkPenalty : 0,
          })
        })
      }

      if (classDist.class11Count > 0 || classDist.class12Count > 0) {
        if (classDist.class11Count > 0) pushGradeBatches("11", classDist.class11Count, ch11)
        if (classDist.class12Count > 0) pushGradeBatches("12", classDist.class12Count, ch12)
      } else {
        pushGradeBatches(grade === "both" ? "12" : grade, row.count, usableChapters)
      }
    }
  }

  const interleaved = interleaveSubjectBatches(rawBatches)
  const totalQuestions = interleaved.reduce((sum, b) => sum + b.count, 0)
  const batchDiffTargets = partitionDifficultyAcrossBatches(
    computeDifficultyCounts(totalQuestions, difficulty),
    interleaved.map((b) => b.count)
  )

  return interleaved.map((b, idx) => ({
    ...b,
    difficultyCounts: batchDiffTargets[idx] || { easy: 0, medium: b.count, hard: 0 },
  }))
}
