import { allocateByWeights } from "./ai/examBlueprint"

export type DepartmentalQuestionFormat =
  | "mcq_single"
  | "mcq_multi"
  | "coding_mcq"
  | "true_false"
  | "fib"
  | "descriptive"
  | "diagram"

export interface DepartmentalTopicRowInput {
  topic: string
  count: number
}

export interface DepartmentalFormatRowInput {
  format: DepartmentalQuestionFormat
  checked: boolean
  count: number
  marks: number
  codeLanguage?: string
}

export interface DepartmentalGenerationTask {
  topic: string
  questionType: DepartmentalQuestionFormat
  count: number
  marks: number
  negativeMark: number
  codeLanguage?: string
}

export function takeUniqueDepartmentalQuestions<T>(
  incoming: readonly T[],
  limit: number,
  seenKeys: Set<string>,
  getKey: (question: T) => string
): T[] {
  const maxCount = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 0
  const accepted: T[] = []

  for (const question of incoming) {
    if (accepted.length >= maxCount) break
    const key = getKey(question)
    if (!key || seenKeys.has(key)) continue
    seenKeys.add(key)
    accepted.push(question)
  }

  return accepted
}

/**
 * Reconciles active format counts so their total equals `targetTotal` cleanly
 * via largest-remainder rounding when topic totals change or formats mismatch.
 */
export function syncFormatCountsToTotal(
  formats: DepartmentalFormatRowInput[],
  targetTotal: number
): DepartmentalFormatRowInput[] {
  const cleanTarget = Math.max(0, Math.round(targetTotal))
  const enabledIndices: number[] = []
  const weights: number[] = []

  formats.forEach((f, idx) => {
    if (f.checked) {
      enabledIndices.push(idx)
      weights.push(Math.max(1, Number(f.count) || 0))
    }
  })

  if (enabledIndices.length === 0) {
    return formats.map((f, idx) =>
      idx === 0 ? { ...f, checked: true, count: cleanTarget } : { ...f, count: 0 }
    )
  }

  const allocated = allocateByWeights(cleanTarget, weights)
  const allocMap = new Map<number, number>()
  enabledIndices.forEach((origIdx, i) => {
    allocMap.set(origIdx, allocated[i] ?? 0)
  })

  return formats.map((f, idx) => ({
    ...f,
    count: f.checked ? (allocMap.get(idx) ?? 0) : 0,
  }))
}

/**
 * Builds fast, chunked generation tasks across multiple topics (respecting
 * each topic's exact requested question count) and enabled question formats.
 */
export function buildDepartmentalTopicTasks(params: {
  topics: DepartmentalTopicRowInput[]
  formats: DepartmentalFormatRowInput[]
  negativeMarkingEnabled?: boolean
  negativeMarkPenalty?: number
}): DepartmentalGenerationTask[] {
  const cleanTopics = params.topics
    .map((t) => ({
      topic: t.topic.trim(),
      count: Math.max(0, Math.round(Number(t.count) || 0)),
    }))
    .filter((t) => t.topic.length > 0 && t.count > 0)

  if (cleanTopics.length === 0) return []

  const totalTopicQuestions = cleanTopics.reduce((sum, t) => sum + t.count, 0)
  const activeFormats = params.formats.filter((f) => f.checked)
  const safeFormats: DepartmentalFormatRowInput[] =
    activeFormats.length > 0
      ? activeFormats
      : [{ format: "mcq_single", checked: true, count: totalTopicQuestions, marks: 2 }]

  const currentFormatSum = safeFormats.reduce(
    (sum, f) => sum + Math.max(0, Math.round(Number(f.count) || 0)),
    0
  )

  const formatQuotas =
    currentFormatSum === totalTopicQuestions
      ? safeFormats.map((f) => Math.max(0, Math.round(Number(f.count) || 0)))
      : allocateByWeights(
          totalTopicQuestions,
          safeFormats.map((f) => Math.max(1, Number(f.count) || 1))
        )

  const remaining = safeFormats.map((f, idx) => ({
    format: f.format,
    marks: Math.max(1, Number(f.marks) || 1),
    left: formatQuotas[idx] ?? 0,
    codeLanguage: f.format === "coding_mcq" ? (f.codeLanguage || "python") : undefined,
  }))

  const penalty =
    params.negativeMarkingEnabled && Number(params.negativeMarkPenalty) > 0
      ? Number(params.negativeMarkPenalty)
      : 0

  const tasks: DepartmentalGenerationTask[] = []

  for (const row of cleanTopics) {
    const sliceCounts = allocateByWeights(
      row.count,
      remaining.map((r) => r.left)
    )

    sliceCounts.forEach((sliceCount, idx) => {
      if (sliceCount <= 0) return
      const bucket = remaining[idx]
      bucket.left = Math.max(0, bucket.left - sliceCount)

      const chunkSize =
        bucket.format === "diagram" || bucket.format === "descriptive"
          ? 2
          : bucket.format === "mcq_multi" || bucket.format === "coding_mcq"
            ? 4
            : 5

      let leftInSlice = sliceCount
      while (leftInSlice > 0) {
        const batch = Math.min(chunkSize, leftInSlice)
        tasks.push({
          topic: row.topic,
          questionType: bucket.format,
          count: batch,
          marks: bucket.marks,
          negativeMark: bucket.format === "descriptive" ? 0 : penalty,
          ...(bucket.codeLanguage ? { codeLanguage: bucket.codeLanguage } : {}),
        })
        leftInSlice -= batch
      }
    })
  }

  return tasks
}

