export interface OtherExamTopicTarget {
  topic: string
  count: number
}

export interface DifficultyCounts {
  easy: number
  medium: number
  hard: number
}

/**
 * Scales Easy / Medium / Hard counts proportionally to sum strictly to `targetTotal`
 * using Hamilton largest-remainder rounding (falls back to 30/50/20 when all zero).
 */
export function scaleDifficultyCountsToTotal(
  counts: DifficultyCounts,
  targetTotal: number
): DifficultyCounts {
  const total = Math.max(0, Math.round(Number(targetTotal) || 0))
  if (total === 0) return { easy: 0, medium: 0, hard: 0 }

  const rawEasy = Math.max(0, Number(counts.easy) || 0)
  const rawMed = Math.max(0, Number(counts.medium) || 0)
  const rawHard = Math.max(0, Number(counts.hard) || 0)
  const sum = rawEasy + rawMed + rawHard

  const weights =
    sum > 0
      ? [
          { key: "easy" as const, w: rawEasy },
          { key: "medium" as const, w: rawMed },
          { key: "hard" as const, w: rawHard },
        ]
      : [
          { key: "easy" as const, w: 30 },
          { key: "medium" as const, w: 50 },
          { key: "hard" as const, w: 20 },
        ]
  const wSum = weights.reduce((acc, item) => acc + item.w, 0)

  const exact = weights.map((item) => ({
    key: item.key,
    base: Math.floor((total * item.w) / wSum),
    rem: (total * item.w) / wSum - Math.floor((total * item.w) / wSum),
  }))

  let left = total - exact.reduce((acc, item) => acc + item.base, 0)
  const byRem = [...exact].sort((a, b) => b.rem - a.rem)
  for (let i = 0; i < left; i++) {
    byRem[i % byRem.length].base += 1
  }

  return {
    easy: exact.find((item) => item.key === "easy")!.base,
    medium: exact.find((item) => item.key === "medium")!.base,
    hard: exact.find((item) => item.key === "hard")!.base,
  }
}

/**
 * Computes exact remaining Easy / Medium / Hard deficit against `target`
 * and allocates a slice summing strictly to `take` for deficit top-up batches.
 */
export function sliceDifficultyDeficit<T extends { difficulty?: string }>(
  target: DifficultyCounts,
  currentQuestions: T[],
  take: number
): DifficultyCounts {
  const safeTake = Math.max(0, Math.round(Number(take) || 0))
  if (safeTake === 0) return { easy: 0, medium: 0, hard: 0 }

  const have = {
    easy: currentQuestions.filter((q) => q.difficulty === "easy").length,
    medium: currentQuestions.filter((q) => q.difficulty === "medium").length,
    hard: currentQuestions.filter((q) => q.difficulty === "hard").length,
  }
  const deficit: DifficultyCounts = {
    easy: Math.max(0, Math.round(target.easy) - have.easy),
    medium: Math.max(0, Math.round(target.medium) - have.medium),
    hard: Math.max(0, Math.round(target.hard) - have.hard),
  }
  const deficitSum = deficit.easy + deficit.medium + deficit.hard
  if (deficitSum <= 0) {
    return scaleDifficultyCountsToTotal(target, safeTake)
  }

  const out: DifficultyCounts = { easy: 0, medium: 0, hard: 0 }
  const keys: Array<keyof DifficultyCounts> = ["easy", "medium", "hard"]

  if (deficitSum <= safeTake) {
    out.easy = deficit.easy
    out.medium = deficit.medium
    out.hard = deficit.hard
    let extra = safeTake - deficitSum
    const fallback = scaleDifficultyCountsToTotal(target, extra)
    out.easy += fallback.easy
    out.medium += fallback.medium
    out.hard += fallback.hard
    return out
  }

  // Proportional allocation strictly capped by each difficulty's remaining deficit
  const exact = keys.map((key) => {
    const raw = (safeTake * deficit[key]) / deficitSum
    return { key, base: Math.min(deficit[key], Math.floor(raw)), rem: raw - Math.floor(raw) }
  })
  let left = safeTake - exact.reduce((acc, item) => acc + item.base, 0)
  const byRem = [...exact].sort((a, b) => b.rem - a.rem)
  for (const item of byRem) {
    if (left <= 0) break
    const room = deficit[item.key] - item.base
    if (room > 0) {
      const add = Math.min(room, left)
      item.base += add
      left -= add
    }
  }
  for (const item of exact) {
    out[item.key] = item.base
  }
  return out
}

export interface OtherExamFormatAllocation {
  formatId: string
  formatLabel: string
  count: number
  marks: number
}

export interface PlannedTopicFormatBatch {
  id: string
  formatId: string
  formatLabel: string
  marks: number
  count: number
  targetTopic: string | null
  topicIndex: number
}

/**
 * Splits `total` evenly across `topics` (earlier topics receive +1 remainder).
 */
export function distributeTopicCountsEvenly(
  topics: string[],
  total: number
): Record<string, number> {
  const cleanTopics = topics.map((t) => t.trim()).filter(Boolean)
  const out: Record<string, number> = {}
  if (cleanTopics.length === 0) return out
  const safeTotal = Math.max(0, Math.round(Number(total) || 0))
  const base = Math.floor(safeTotal / cleanTopics.length)
  let rem = safeTotal - base * cleanTopics.length
  for (const topic of cleanTopics) {
    const add = rem > 0 ? 1 : 0
    if (rem > 0) rem -= 1
    out[topic] = base + add
  }
  return out
}

/**
 * Resolves effective per-topic counts preserving user entries, defaulting any
 * unconfigured topic to 0 when custom entries exist or splitting evenly if none do.
 */
export function resolveEffectiveTopicCounts(
  topics: string[],
  savedCounts: Record<string, number>,
  totalQuestions: number
): Record<string, number> {
  const cleanTopics = topics.map((t) => t.trim()).filter(Boolean)
  if (cleanTopics.length === 0) return {}
  const hasAnySaved = cleanTopics.some((t) => savedCounts[t] !== undefined)
  if (!hasAnySaved) {
    return distributeTopicCountsEvenly(cleanTopics, totalQuestions)
  }
  const out: Record<string, number> = {}
  for (const topic of cleanTopics) {
    const raw = savedCounts[topic]
    out[topic] =
      raw !== undefined && Number.isFinite(raw) && raw >= 0
        ? Math.round(raw)
        : 0
  }
  return out
}

export interface PlannedTopicFormatCell {
  topic: string
  topicIndex: number
  formatId: string
  formatLabel: string
  marks: number
  count: number
}

/**
 * Distributes every blueprint format proportionally across every topic using
 * controlled rounding (largest-remainder with exact row & column sum invariants).
 * Guarantees:
 * - sum over formats for each topic === topicTargets[i].count
 * - sum over topics for each format === activeFormats[j].count
 * - no format is clumped into a single topic when multiple topics exist.
 */
export function computeTopicFormatMatrix(
  activeFormats: OtherExamFormatAllocation[],
  topicTargets: OtherExamTopicTarget[]
): PlannedTopicFormatCell[] {
  const validFormats = activeFormats
    .map((f) => ({ ...f, count: Math.max(0, Math.round(Number(f.count) || 0)) }))
    .filter((f) => f.count > 0)
  const validTopics = topicTargets
    .map((t, idx) => ({ topic: t.topic.trim(), count: Math.max(0, Math.round(Number(t.count) || 0)), idx }))
    .filter((t) => t.topic && t.count > 0)

  if (validFormats.length === 0 || validTopics.length === 0) return []

  const totalFormats = validFormats.reduce((sum, f) => sum + f.count, 0)
  const totalTopics = validTopics.reduce((sum, t) => sum + t.count, 0)
  if (totalFormats <= 0 || totalTopics <= 0) return []

  const denom = Math.max(totalFormats, totalTopics)
  const R = validTopics.length
  const C = validFormats.length

  const matrix: number[][] = Array.from({ length: R }, () => Array(C).fill(0))
  const rems: number[][] = Array.from({ length: R }, () => Array(C).fill(0))

  const rowSums = Array(R).fill(0)
  const colSums = Array(C).fill(0)

  for (let i = 0; i < R; i++) {
    for (let j = 0; j < C; j++) {
      const exact = (validTopics[i].count * validFormats[j].count) / denom
      const base = Math.floor(exact)
      matrix[i][j] = base
      rems[i][j] = exact - base
      rowSums[i] += base
      colSums[j] += base
    }
  }

  const rowDeficit = validTopics.map((t, i) => Math.max(0, t.count - rowSums[i]))
  const colDeficit = validFormats.map((f, j) => Math.max(0, f.count - colSums[j]))

  while (true) {
    let bestI = -1
    let bestJ = -1
    let bestRem = -Infinity
    let bestVal = Infinity

    for (let i = 0; i < R; i++) {
      if (rowDeficit[i] <= 0) continue
      for (let j = 0; j < C; j++) {
        if (colDeficit[j] <= 0) continue
        const r = rems[i][j]
        const v = matrix[i][j]
        if (
          r > bestRem + 1e-9 ||
          (Math.abs(r - bestRem) <= 1e-9 && v < bestVal)
        ) {
          bestI = i
          bestJ = j
          bestRem = r
          bestVal = v
        }
      }
    }

    if (bestI === -1 || bestJ === -1) break
    matrix[bestI][bestJ] += 1
    rowDeficit[bestI] -= 1
    colDeficit[bestJ] -= 1
    // Discourage assigning two extra units to the same cell before other eligible cells
    rems[bestI][bestJ] = -1
  }

  const cells: PlannedTopicFormatCell[] = []
  for (let i = 0; i < R; i++) {
    for (let j = 0; j < C; j++) {
      if (matrix[i][j] > 0) {
        cells.push({
          topic: validTopics[i].topic,
          topicIndex: validTopics[i].idx,
          formatId: validFormats[j].formatId,
          formatLabel: validFormats[j].formatLabel,
          marks: validFormats[j].marks,
          count: matrix[i][j],
        })
      }
    }
  }
  return cells
}

/**
 * Picks the exact (topic, format) cell with the largest remaining deficit so
 * top-up / "Generate Remaining" retries restore balanced format-per-topic counts.
 */
export function pickNextDeficitTopicFormat(
  plannedCells: PlannedTopicFormatCell[],
  activeFormats: OtherExamFormatAllocation[],
  topicTargets: OtherExamTopicTarget[],
  currentCountsByTopicFormat: Map<string, number>,
  currentCountsByFormat: Map<string, number>,
  currentCountsByTopic: Map<string, number>,
  remainingTotal: number
): {
  formatId: string
  formatLabel: string
  marks: number
  targetTopic: string | null
  topicIndex: number
  needed: number
} {
  let bestCell: PlannedTopicFormatCell | null = null
  let bestDeficit = 0

  for (const cell of plannedCells) {
    const key = `${cell.topic}::${cell.formatId}`
    const have = currentCountsByTopicFormat.get(key) || 0
    const deficit = cell.count - have
    if (deficit > bestDeficit) {
      bestDeficit = deficit
      bestCell = cell
    }
  }

  if (bestCell && bestDeficit > 0) {
    return {
      formatId: bestCell.formatId,
      formatLabel: bestCell.formatLabel,
      marks: bestCell.marks,
      targetTopic: bestCell.topic,
      topicIndex: bestCell.topicIndex,
      needed: bestDeficit,
    }
  }

  const validFormats = activeFormats.filter((f) => f.count > 0)
  const fallbackFmt =
    validFormats.find((f) => (currentCountsByFormat.get(f.formatId) || 0) < f.count) ||
    validFormats[0]
  const validTopics = topicTargets.filter((t) => t.topic.trim() && t.count > 0)
  const fallbackTopicIdx = validTopics.findIndex(
    (t) => (currentCountsByTopic.get(t.topic.trim()) || 0) < t.count
  )
  const fallbackTopic =
    fallbackTopicIdx >= 0 ? validTopics[fallbackTopicIdx].topic.trim() : validTopics[0]?.topic.trim() || null

  return {
    formatId: fallbackFmt?.formatId || "mcq_single",
    formatLabel: fallbackFmt?.formatLabel || "MCQ",
    marks: fallbackFmt?.marks || 4,
    targetTopic: fallbackTopic,
    topicIndex: fallbackTopicIdx >= 0 ? fallbackTopicIdx : 0,
    needed: Math.max(
      1,
      fallbackFmt
        ? Math.max(1, fallbackFmt.count - (currentCountsByFormat.get(fallbackFmt.formatId) || 0))
        : remainingTotal
    ),
  }
}

/**
 * Plans generation batches so every format is spread proportionally across all
 * topics while honoring both exact per-topic and exact per-format totals.
 * Falls back to format-only batches when no topics with count > 0 exist.
 */
export function planTopicFormatBatches(
  activeFormats: OtherExamFormatAllocation[],
  topicTargets: OtherExamTopicTarget[]
): PlannedTopicFormatBatch[] {
  const batches: PlannedTopicFormatBatch[] = []
  const validFormats = activeFormats
    .map((f) => ({ ...f, count: Math.max(0, Math.round(Number(f.count) || 0)) }))
    .filter((f) => f.count > 0)
  const validTopics = topicTargets
    .map((t, idx) => ({ topic: t.topic.trim(), count: Math.max(0, Math.round(Number(t.count) || 0)), idx }))
    .filter((t) => t.topic && t.count > 0)

  if (validFormats.length === 0) return batches

  const chunkPushTo = (
    targetList: PlannedTopicFormatBatch[],
    fmt: Pick<OtherExamFormatAllocation, "formatId" | "formatLabel" | "marks">,
    count: number,
    targetTopic: string | null,
    topicIndex: number,
    seqOffset: number
  ) => {
    const chunkSize = fmt.formatId === "diagram" ? 2 : 5
    let rem = count
    while (rem > 0) {
      const take = Math.min(rem, chunkSize)
      targetList.push({
        id: `${fmt.formatId}_${topicIndex}_${seqOffset + targetList.length}`,
        formatId: fmt.formatId,
        formatLabel: fmt.formatLabel,
        marks: fmt.marks,
        count: take,
        targetTopic,
        topicIndex,
      })
      rem -= take
    }
  }

  if (validTopics.length === 0) {
    for (const fmt of validFormats) {
      chunkPushTo(batches, fmt, fmt.count, null, 0, 0)
    }
    return batches
  }

  const cells = computeTopicFormatMatrix(validFormats, validTopics)

  // Track exact format counts scheduled in the matrix to handle any partial-topic fallback cleanly
  const scheduledByFormat = new Map<string, number>()
  const topicQueues: PlannedTopicFormatBatch[][] = validTopics.map(() => [])

  for (const cell of cells) {
    const localIdx = validTopics.findIndex((t) => t.idx === cell.topicIndex && t.topic === cell.topic)
    const bucket = localIdx >= 0 ? topicQueues[localIdx] : batches
    chunkPushTo(
      bucket,
      { formatId: cell.formatId, formatLabel: cell.formatLabel, marks: cell.marks },
      cell.count,
      cell.topic,
      cell.topicIndex,
      cell.topicIndex * 100
    )
    scheduledByFormat.set(cell.formatId, (scheduledByFormat.get(cell.formatId) || 0) + cell.count)
  }

  // Round-robin interleave across topics so concurrent batches diversify both topics and formats
  let added = true
  let round = 0
  while (added) {
    added = false
    for (let i = 0; i < topicQueues.length; i++) {
      const nextBatch = topicQueues[i].shift()
      if (nextBatch) {
        batches.push({ ...nextBatch, id: `${nextBatch.formatId}_${nextBatch.topicIndex}_${round}_${batches.length}` })
        added = true
      }
    }
    round += 1
  }

  // If format total exceeded topic total (partial allocation fallback), append unassigned format remainders
  for (const fmt of validFormats) {
    const rem = fmt.count - (scheduledByFormat.get(fmt.formatId) || 0)
    if (rem > 0) {
      chunkPushTo(batches, fmt, rem, null, validTopics.length, batches.length)
    }
  }

  return batches
}

/**
 * Matches a question to its canonical topic label from `orderedTopics`
 * (case-insensitive exact match, then substring match, else question chapter/fallback).
 */
export function resolveQuestionTopicLabel<T extends { chapter?: string; subject?: string }>(
  q: T,
  orderedTopics: string[],
  fallbackLabel = "General"
): string {
  const cleanTopics = orderedTopics.map((t) => t.trim()).filter(Boolean)
  const lowerTopics = cleanTopics.map((t) => t.toLowerCase())
  const ch = String(q.chapter || "").trim().toLowerCase()
  const sub = String(q.subject || "").trim().toLowerCase()

  if (ch) {
    const exactIdx = lowerTopics.indexOf(ch)
    if (exactIdx !== -1) return cleanTopics[exactIdx]
  }
  if (sub) {
    const exactSubIdx = lowerTopics.indexOf(sub)
    if (exactSubIdx !== -1) return cleanTopics[exactSubIdx]
  }
  for (let i = 0; i < lowerTopics.length; i++) {
    const t = lowerTopics[i]
    if (t && ((ch && (ch.includes(t) || t.includes(ch))) || (sub && (sub.includes(t) || t.includes(sub))))) {
      return cleanTopics[i]
    }
  }
  return String(q.chapter || "").trim() || fallbackLabel
}

export type PaperLayoutMode = "by_format" | "by_topic" | "by_custom_section"

export type CustomSectionFormatOption =
  | "mcq_single"
  | "mcq_multi"
  | "assertion"
  | "diagram"
  | "numerical"
  | "numerical_fib"
  | "true_false"
  | "fib"
  | "descriptive"

export const CUSTOM_SECTION_FORMAT_OPTIONS: Array<{
  value: CustomSectionFormatOption
  label: string
  canonicalFormat: string
  shortLabel: string
  numericalHint?: string
}> = [
  { value: "mcq_single", label: "MCQ – Single Correct", canonicalFormat: "mcq_single", shortLabel: "MCQ" },
  { value: "mcq_multi", label: "MCQ – Multiple Correct", canonicalFormat: "mcq_multi", shortLabel: "Multi MCQ" },
  { value: "assertion", label: "Assertion & Reason", canonicalFormat: "assertion", shortLabel: "Assertion & Reason" },
  { value: "diagram", label: "Diagram / Visual", canonicalFormat: "diagram", shortLabel: "Diagram" },
  {
    value: "numerical",
    label: "Numerical (MCQ)",
    canonicalFormat: "mcq_single",
    shortLabel: "Numerical",
    numericalHint:
      "NUMERICAL FOCUS (CRITICAL): Every question in this batch MUST be a quantitative numerical calculation problem with given numeric data, formulas, units, and solved numerical options (do NOT generate pure theory or definition questions).",
  },
  {
    value: "numerical_fib",
    label: "Numerical (Blank Entry)",
    canonicalFormat: "fib",
    shortLabel: "Numerical (Blank)",
    numericalHint:
      "NUMERICAL BLANK FOCUS (CRITICAL): Every question in this batch MUST be a quantitative calculation problem whose ___ blank expects a single exact numeric answer (specify required units clearly in the question stem).",
  },
  { value: "true_false", label: "True / False", canonicalFormat: "true_false", shortLabel: "True / False" },
  { value: "fib", label: "Fill in the Blanks", canonicalFormat: "fib", shortLabel: "Fill in the Blanks" },
  { value: "descriptive", label: "Long Answer / Descriptive", canonicalFormat: "descriptive", shortLabel: "Descriptive" },
]

export interface CustomSectionRuleRow {
  id: string
  topic: string
  formatOption: CustomSectionFormatOption
  count: number
  marks: number
}

export interface CustomSectionPlan {
  id: string
  name: string
  rows: CustomSectionRuleRow[]
}

export interface PlannedCustomSectionBatch {
  id: string
  sectionId: string
  sectionName: string
  sectionIndex: number
  targetTopic: string
  topicIndex: number
  formatOption: CustomSectionFormatOption
  formatId: string
  formatLabel: string
  count: number
  marks: number
  customInstructions?: string
}

export function resolveCustomFormatOption(opt: CustomSectionFormatOption) {
  return (
    CUSTOM_SECTION_FORMAT_OPTIONS.find((item) => item.value === opt) ||
    CUSTOM_SECTION_FORMAT_OPTIONS[0]
  )
}

export function planCustomSectionBatches(
  sections: CustomSectionPlan[]
): {
  batches: PlannedCustomSectionBatch[]
  cells: PlannedCustomSectionBatch[]
  totalQuestions: number
  totalMarks: number
} {
  const batches: PlannedCustomSectionBatch[] = []
  const cells: PlannedCustomSectionBatch[] = []
  let totalQuestions = 0
  let totalMarks = 0

  sections.forEach((sec, secIdx) => {
    const secName = sec.name.trim() || `Section ${String.fromCharCode(65 + (secIdx % 26))}`
    sec.rows.forEach((row, rowIdx) => {
      const topic = row.topic.trim()
      const count = Math.max(0, Math.round(Number(row.count) || 0))
      const marks = Math.max(1, Number(row.marks) || 4)
      if (!topic || count <= 0) return

      const meta = resolveCustomFormatOption(row.formatOption)
      totalQuestions += count
      totalMarks += count * marks

      cells.push({
        id: `cell_${sec.id}_${row.id}`,
        sectionId: sec.id,
        sectionName: secName,
        sectionIndex: secIdx,
        targetTopic: topic,
        topicIndex: rowIdx,
        formatOption: row.formatOption,
        formatId: meta.canonicalFormat,
        formatLabel: meta.label,
        count,
        marks,
        customInstructions: meta.numericalHint,
      })

      const chunkSize = meta.canonicalFormat === "diagram" ? 2 : 5
      let rem = count
      let part = 0
      while (rem > 0) {
        const take = Math.min(rem, chunkSize)
        batches.push({
          id: `csec_${secIdx}_${rowIdx}_${part}`,
          sectionId: sec.id,
          sectionName: secName,
          sectionIndex: secIdx,
          targetTopic: topic,
          topicIndex: rowIdx,
          formatOption: row.formatOption,
          formatId: meta.canonicalFormat,
          formatLabel: meta.label,
          count: take,
          marks,
          customInstructions: meta.numericalHint,
        })
        rem -= take
        part += 1
      }
    })
  })

  return { batches, cells, totalQuestions, totalMarks }
}

export function pickNextDeficitCustomSectionCell<
  T extends { sectionId?: string; chapter?: string; customFormatKey?: string; questionFormat?: string; type?: string }
>(
  plannedCells: PlannedCustomSectionBatch[],
  currentQuestions: T[]
): (PlannedCustomSectionBatch & { needed: number }) | null {
  if (plannedCells.length === 0) return null
  const haveCounts = new Map<string, number>()
  for (const q of currentQuestions) {
    const fmt = String(q.customFormatKey || q.questionFormat || q.type || "mcq_single")
      .trim()
      .toLowerCase()
      .replace(/^mcq$/, "mcq_single")
      .replace(/^truefalse$/, "true_false")
      .replace(/^fillblanks$/, "fib")
    const key = `${q.sectionId || ""}::${String(q.chapter || "").trim().toLowerCase()}::${fmt}`
    haveCounts.set(key, (haveCounts.get(key) || 0) + 1)
  }

  let best: PlannedCustomSectionBatch | null = null
  let bestDeficit = 0
  for (const cell of plannedCells) {
    const key = `${cell.sectionId}::${cell.targetTopic.trim().toLowerCase()}::${cell.formatOption}`
    const have = haveCounts.get(key) || 0
    const deficit = cell.count - have
    if (deficit > bestDeficit) {
      bestDeficit = deficit
      best = cell
    }
  }
  if (best && bestDeficit > 0) {
    return { ...best, needed: bestDeficit }
  }
  return null
}

export const FORMAT_SECTION_TITLES: Record<string, string> = {
  mcq_single: "MCQ Section",
  mcq: "MCQ Section",
  mcq_multi: "Multiple-Correct MCQ Section",
  diagram: "Diagram-Based Section",
  assertion: "Assertion & Reason Section",
  true_false: "True / False Section",
  truefalse: "True / False Section",
  fib: "Fill in the Blanks Section",
  fillblanks: "Fill in the Blanks Section",
  descriptive: "Descriptive Section",
  coding_mcq: "Coding Output MCQ Section",
  coding: "Coding Challenge Section",
}

export function getFormatSectionTitle(formatKey: string): string {
  const norm = String(formatKey || "mcq_single").trim().toLowerCase()
  return FORMAT_SECTION_TITLES[norm] || `${norm.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())} Section`
}

export interface PaperSubsection<T> {
  key: string
  title: string
  count: number
  questions: T[]
}

export interface PaperSectionGroup<T> {
  key: string
  title: string
  count: number
  marks: number
  subsections: PaperSubsection<T>[]
}

/**
 * Groups questions hierarchically for Step 4 review, Printable PDF, and Published Exam sections:
 * - "by_format": Top-level sections ordered by `formatOrder` (e.g. MCQ → Diagram → True/False → FIB),
 *   each containing topic subsections ordered by `topicOrder` (e.g. Physics → Chemistry → Math → Bio).
 * - "by_topic": Top-level sections ordered by `topicOrder`,
 *   each containing format subsections ordered by `formatOrder`.
 */
export function groupQuestionsForPaper<
  T extends {
    chapter?: string
    subject?: string
    marks?: number
    questionFormat?: string
    type?: string
    sectionName?: string
    customFormatLabel?: string
  }
>(
  questions: T[],
  opts: {
    layoutMode: PaperLayoutMode
    formatOrder?: string[]
    topicOrder?: string[]
    customSectionOrder?: string[]
    customRowOrder?: string[]
    normalizeFormat?: (q: T) => string
    fallbackTopic?: string
  }
): PaperSectionGroup<T>[] {
  if (questions.length === 0) return []
  const cleanTopics = (opts.topicOrder || []).map((t) => t.trim()).filter(Boolean)
  const cleanFormats = Array.from(
    new Set((opts.formatOrder || []).map((f) => String(f || "").trim().toLowerCase()).filter(Boolean))
  )
  const cleanCustomSections = Array.from(
    new Set((opts.customSectionOrder || []).map((s) => s.trim()).filter(Boolean))
  )
  const cleanCustomRows = (opts.customRowOrder || []).map((r) => r.trim()).filter(Boolean)
  const fallbackTopic = opts.fallbackTopic || "General"
  const normFmt = (q: T) =>
    String(
      opts.normalizeFormat
        ? opts.normalizeFormat(q)
        : q.questionFormat || q.type || "mcq_single"
    )
      .trim()
      .toLowerCase()
      .replace(/^mcq$/, "mcq_single")
      .replace(/^truefalse$/, "true_false")
      .replace(/^fillblanks$/, "fib")

  const orderByList = (keys: string[], preferred: string[]) => {
    const rank = new Map(preferred.map((k, i) => [k.toLowerCase(), i]))
    return [...keys].sort((a, b) => {
      const ra = rank.has(a.toLowerCase()) ? (rank.get(a.toLowerCase()) as number) : Number.MAX_SAFE_INTEGER
      const rb = rank.has(b.toLowerCase()) ? (rank.get(b.toLowerCase()) as number) : Number.MAX_SAFE_INTEGER
      return ra !== rb ? ra - rb : 0
    })
  }

  if (opts.layoutMode === "by_custom_section") {
    const secBuckets = new Map<string, T[]>()
    for (const q of questions) {
      const secKey = String(q.sectionName || "").trim() || fallbackTopic
      const list = secBuckets.get(secKey) || []
      list.push(q)
      secBuckets.set(secKey, list)
    }
    const orderedSecs = orderByList(Array.from(secBuckets.keys()), cleanCustomSections)
    return orderedSecs.map((secKey) => {
      const secQs = secBuckets.get(secKey) || []
      const subBuckets = new Map<string, T[]>()
      for (const q of secQs) {
        const tLabel = resolveQuestionTopicLabel(q, cleanTopics, fallbackTopic)
        const fLabel =
          q.customFormatLabel ||
          getFormatSectionTitle(normFmt(q)).replace(/\s+Section$/i, "")
        const subKey = `${tLabel} — ${fLabel}`
        const list = subBuckets.get(subKey) || []
        list.push(q)
        subBuckets.set(subKey, list)
      }
      const preferredSubKeys = cleanCustomRows
        .filter((entry) => entry.toLowerCase().startsWith(`${secKey.toLowerCase()}::`))
        .map((entry) => entry.slice(secKey.length + 2))
      const orderedSubKeys = orderByList(Array.from(subBuckets.keys()), preferredSubKeys)
      const subsections: PaperSubsection<T>[] = orderedSubKeys.map((subKey) => {
        const qs = subBuckets.get(subKey) || []
        return {
          key: subKey,
          title: subKey,
          count: qs.length,
          questions: qs,
        }
      })
      return {
        key: secKey,
        title: secKey,
        count: secQs.length,
        marks: secQs.reduce((sum, q) => sum + (Number(q.marks) || 4), 0),
        subsections,
      }
    })
  }

  const topBuckets = new Map<string, T[]>()
  for (const q of questions) {
    const topKey =
      opts.layoutMode === "by_format"
        ? normFmt(q)
        : resolveQuestionTopicLabel(q, cleanTopics, fallbackTopic)
    const list = topBuckets.get(topKey) || []
    list.push(q)
    topBuckets.set(topKey, list)
  }

  const orderedTopKeys = orderByList(
    Array.from(topBuckets.keys()),
    opts.layoutMode === "by_format" ? cleanFormats : cleanTopics
  )

  return orderedTopKeys.map((topKey) => {
    const topQs = topBuckets.get(topKey) || []
    const subBuckets = new Map<string, T[]>()
    for (const q of topQs) {
      const subKey =
        opts.layoutMode === "by_format"
          ? resolveQuestionTopicLabel(q, cleanTopics, fallbackTopic)
          : normFmt(q)
      const list = subBuckets.get(subKey) || []
      list.push(q)
      subBuckets.set(subKey, list)
    }
    const orderedSubKeys = orderByList(
      Array.from(subBuckets.keys()),
      opts.layoutMode === "by_format" ? cleanTopics : cleanFormats
    )
    const subsections: PaperSubsection<T>[] = orderedSubKeys.map((subKey) => {
      const qs = subBuckets.get(subKey) || []
      return {
        key: subKey,
        title: opts.layoutMode === "by_format" ? subKey : getFormatSectionTitle(subKey),
        count: qs.length,
        questions: qs,
      }
    })
    return {
      key: topKey,
      title: opts.layoutMode === "by_format" ? getFormatSectionTitle(topKey) : topKey,
      count: topQs.length,
      marks: topQs.reduce((sum, q) => sum + (Number(q.marks) || 4), 0),
      subsections,
    }
  })
}

export function orderQuestionsForPaper<
  T extends {
    chapter?: string
    subject?: string
    marks?: number
    questionFormat?: string
    type?: string
    sectionName?: string
    customFormatLabel?: string
  }
>(
  questions: T[],
  opts: Parameters<typeof groupQuestionsForPaper<T>>[1]
): T[] {
  return groupQuestionsForPaper(questions, opts).flatMap((sec) =>
    sec.subsections.flatMap((sub) => sub.questions)
  )
}

/**
 * Sorts generated questions strictly by the user's ordered topic list.
 * Matches exact case-insensitive topic name first, then substring match against
 * question chapter/subject; unmatched questions remain at the end in original order.
 */
export function sortQuestionsByTopics<T extends { chapter?: string; subject?: string }>(
  questions: T[],
  orderedTopics: string[]
): T[] {
  const cleanTopics = orderedTopics.map((t) => t.trim()).filter(Boolean)
  if (cleanTopics.length === 0 || questions.length <= 1) return questions

  const orderMap = new Map(cleanTopics.map((t, i) => [t, i]))

  return questions
    .map((q, origIdx) => {
      const label = resolveQuestionTopicLabel(q, cleanTopics, "")
      const rank = orderMap.has(label) ? (orderMap.get(label) as number) : cleanTopics.length
      return { q, rank, origIdx }
    })
    .sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.origIdx - b.origIdx))
    .map((entry) => entry.q)
}

