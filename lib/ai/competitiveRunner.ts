import { NextResponse } from "next/server"
import { getGeminiApiKeys } from "@/lib/gemini"
import {
  CanonicalFormat,
  CanonicalQuestion,
  normalizeFormatInput,
  toExamQuestionPayload,
} from "@/lib/ai/canonicalSchema"
import { partitionDifficultyAcrossBatches } from "@/lib/ai/examBlueprint"
import { computeDifficultyCounts } from "@/lib/ai/promptBuilder"
import { generateQuestionBatch, GenerationQualityReport } from "@/lib/ai/orchestrator"
import { QuestionDeduplicator } from "@/lib/ai/deduplication"
import { CHAPTERS_DATABASE } from "@/lib/curriculumData"
import { normalizePyqYears } from "@/lib/pyqYears"

export interface BlueprintFormatInput {
  id: string
  label?: string
  count: number
  marks?: number
  negativeMark?: number
  checked?: boolean
}

export interface CompetitiveGenerationBody {
  exam?: string
  examTarget?: string
  grade?: string
  subject?: string
  chapters?: string[]
  focusSubtopics?: string[]
  batchIndex?: number
  topics?: string[] | string
  syllabusText?: string
  difficulty?: string
  difficultyRatio?: Record<string, number>
  difficultyCounts?: { easy?: number; medium?: number; hard?: number }
  questionCount?: number
  questionPattern?: string
  marksPerQuestion?: number
  negativeMarks?: number
  customInstructions?: string
  existingQuestions?: any[]
  blueprintFormats?: BlueprintFormatInput[]
  fibMode?: string
  focusPYQ?: boolean
  pyqYears?: string[]
  verifyAcademically?: boolean
  stream?: boolean
  isDeficitTopUp?: boolean
  fastPartialReturn?: boolean
}

function mergeQualityReports(
  requestedTotal: number,
  questions: CanonicalQuestion[],
  reports: GenerationQualityReport[]
) {
  const difficultyTarget = reports.reduce(
    (acc, r) => ({
      easy: acc.easy + r.difficultyTarget.easy,
      medium: acc.medium + r.difficultyTarget.medium,
      hard: acc.hard + r.difficultyTarget.hard,
    }),
    { easy: 0, medium: 0, hard: 0 }
  )

  const difficultyCounts = {
    easy: questions.filter((q) => q.difficulty === "easy").length,
    medium: questions.filter((q) => q.difficulty === "medium").length,
    hard: questions.filter((q) => q.difficulty === "hard").length,
  }

  const formatCounts: Record<string, number> = {}
  const classCounts: Record<string, number> = {}
  const gradeMarkCounts: Record<string, { questions: number; marks: number }> = {}

  for (const q of questions) {
    formatCounts[q.questionFormat] = (formatCounts[q.questionFormat] || 0) + 1
    const g = q.classLevel || "Unspecified"
    classCounts[g] = (classCounts[g] || 0) + 1
    const cur = gradeMarkCounts[g] || { questions: 0, marks: 0 }
    gradeMarkCounts[g] = { questions: cur.questions + 1, marks: cur.marks + (Number(q.marks) || 0) }
  }

  const rejectedCount = reports.reduce((s, r) => s + r.rejectedCount, 0)
  const duplicateCount = reports.reduce((s, r) => s + r.duplicateCount, 0)

  return {
    requestedCount: requestedTotal,
    acceptedCount: questions.length,
    rejectedCount,
    duplicateCount,
    verifierRejectedCount: reports.reduce((s, r) => s + r.verifierRejectedCount, 0),
    retriesExecuted: reports.reduce((s, r) => s + r.retriesExecuted, 0),
    modelsUsed: Array.from(new Set(reports.flatMap((r) => r.modelsUsed))),
    difficultyTarget,
    difficultyActual: difficultyCounts,
    difficultyCounts,
    formatCounts,
    classCounts,
    gradeMarkCounts,
    duplicateQuestionsRemoved: duplicateCount,
    structurallyInvalidQuestionsRejected: rejectedCount - duplicateCount,
    warnings: Array.from(new Set(reports.flatMap((r) => r.warnings))),
  }
}

export async function runCompetitiveQuestionGeneration(body: CompetitiveGenerationBody): Promise<Response> {
  const {
    exam = "NEET",
    examTarget,
    grade = "12",
    subject = "Physics",
    chapters = [],
    focusSubtopics = [],
    batchIndex,
    topics = [],
    syllabusText = "",
    difficulty = "mixed",
    difficultyRatio,
    difficultyCounts: requestedDifficultyCounts,
    questionCount = 5,
    questionPattern = "mcq_single",
    marksPerQuestion = 4,
    negativeMarks = 0,
    customInstructions = "",
    existingQuestions = [],
    blueprintFormats = [],
    fibMode = "blanks",
    focusPYQ = true,
    pyqYears = [],
    verifyAcademically = false,
    stream = false,
    isDeficitTopUp = false,
    fastPartialReturn = false,
  } = body

  const chaptersArray: string[] = Array.isArray(chapters)
    ? chapters.map((c: any) => String(c).trim()).filter(Boolean)
    : []

  const topicsArray: string[] = Array.isArray(topics)
    ? topics.map((t: any) => String(t).trim()).filter(Boolean)
    : String(topics || "")
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)

  if (chaptersArray.length === 0 && topicsArray.length === 0 && !String(syllabusText || "").trim()) {
    return NextResponse.json(
      { error: "Please select at least one chapter, topic, or upload a syllabus PDF" },
      { status: 400 }
    )
  }

  if (getGeminiApiKeys().length === 0) {
    return NextResponse.json({ error: "No Gemini API keys configured in .env" }, { status: 500 })
  }

  const activeBlueprintFormats: BlueprintFormatInput[] = Array.isArray(blueprintFormats)
    ? blueprintFormats.filter((f: any) => f.checked && Number(f.count) > 0)
    : []

  const rawCount =
    activeBlueprintFormats.length > 0
      ? activeBlueprintFormats.reduce((s, f) => s + Number(f.count), 0)
      : Math.max(1, Math.min(60, Number(questionCount) || 5))

  const defaultMarks = Math.max(1, Number(marksPerQuestion) || 4)
  const defaultNeg = Math.max(0, Number(negativeMarks) || 0)

  type SubTask = {
    format: CanonicalFormat
    count: number
    marks: number
    negativeMark: number
  }
  const rawTasks: SubTask[] = []

  if (activeBlueprintFormats.length > 0) {
    for (const fmt of activeBlueprintFormats) {
      const canonicalFmt = normalizeFormatInput(fmt.id)
      const fmtMarks = Math.max(1, Number(fmt.marks) || defaultMarks)
      const fmtNeg =
        canonicalFmt === "descriptive" ? 0 : Math.max(0, Number(fmt.negativeMark ?? defaultNeg) || 0)
      let rem = Number(fmt.count)
      while (rem > 0) {
        const take = Math.min(14, rem)
        rawTasks.push({ format: canonicalFmt, count: take, marks: fmtMarks, negativeMark: fmtNeg })
        rem -= take
      }
    }
  } else if (String(questionPattern).toLowerCase() === "mixed") {
    const counts = {
      mcq: Math.max(1, Math.round(rawCount * 0.55)),
      assertion: Math.round(rawCount * 0.2),
      diagram: rawCount - Math.max(1, Math.round(rawCount * 0.55)) - Math.round(rawCount * 0.2),
    }
    for (const [k, cnt] of [
      ["mcq_single", counts.mcq],
      ["assertion", counts.assertion],
      ["diagram", counts.diagram],
    ] as Array<[CanonicalFormat, number]>) {
      let rem = cnt
      while (rem > 0) {
        const take = Math.min(14, rem)
        rawTasks.push({ format: k, count: take, marks: defaultMarks, negativeMark: defaultNeg })
        rem -= take
      }
    }
  } else {
    const canonicalFmt = normalizeFormatInput(String(questionPattern))
    let rem = rawCount
    while (rem > 0) {
      const take = Math.min(14, rem)
      rawTasks.push({
        format: canonicalFmt,
        count: take,
        marks: defaultMarks,
        negativeMark: canonicalFmt === "descriptive" ? 0 : defaultNeg,
      })
      rem -= take
    }
  }

  const globalDiffTarget =
    requestedDifficultyCounts &&
    Number(requestedDifficultyCounts.easy || 0) +
      Number(requestedDifficultyCounts.medium || 0) +
      Number(requestedDifficultyCounts.hard || 0) ===
      rawCount
      ? {
          easy: Number(requestedDifficultyCounts.easy || 0),
          medium: Number(requestedDifficultyCounts.medium || 0),
          hard: Number(requestedDifficultyCounts.hard || 0),
        }
      : computeDifficultyCounts(rawCount, String(difficulty), difficultyRatio)

  const taskDifficultySlices = partitionDifficultyAcrossBatches(
    globalDiffTarget,
    rawTasks.map((t) => t.count)
  )

  const seedExisting = Array.isArray(existingQuestions)
    ? existingQuestions
        .slice(-60)
        .map((q: any, i: number) => ({
          id: String(q?.id || `existing_${i}`),
          questionText: typeof q === "string" ? q : String(q?.questionText || ""),
          options: Array.isArray(q?.options) ? q.options : undefined,
          learningObjective: q?.learningObjective,
        }))
    : []

  const dedup = new QuestionDeduplicator(seedExisting)

  const BATCH_FOCUS_LENSES = [
    "Emphasize fundamental definitions, laws, and direct single-concept quantitative problems.",
    "Emphasize multi-step analytical numericals, equations, and formula relationships.",
    "Emphasize conceptual reasoning, comparative/exception cases, and edge conditions.",
    "Emphasize applied scenarios, graphs/unit ratios, and non-trivial problem solving.",
  ]

  const executeTask = async (task: SubTask, taskIdx: number) => {
    const assignedChapters =
      chaptersArray.length > 1
        ? chaptersArray.filter((_, idx) => idx % rawTasks.length === taskIdx)
        : chaptersArray
    const effectiveChapters = assignedChapters.length > 0 ? assignedChapters : chaptersArray
    const effectiveSet = new Set(effectiveChapters.map((c) => c.toLowerCase()))
    const allowedSubtopics = CHAPTERS_DATABASE.filter(
      (ch) =>
        String(ch.subject).toLowerCase() === String(subject).toLowerCase() &&
        effectiveSet.has(ch.name.toLowerCase())
    ).flatMap((ch) => ch.subtopics || [])

    const clientFocusSubtopics = Array.isArray(focusSubtopics)
      ? focusSubtopics.map((s: any) => String(s).trim()).filter(Boolean)
      : []
    const taskFocusSubtopics =
      clientFocusSubtopics.length > 0
        ? clientFocusSubtopics
        : rawTasks.length > 1 && allowedSubtopics.length > 0
          ? allowedSubtopics.filter((_, idx) => idx % rawTasks.length === taskIdx)
          : allowedSubtopics

    const lensCursor =
      typeof batchIndex === "number" && Number.isFinite(batchIndex)
        ? Math.abs(Math.round(batchIndex)) + taskIdx
        : taskIdx
    const batchFocusHint = BATCH_FOCUS_LENSES[lensCursor % BATCH_FOCUS_LENSES.length]

    const cleanPyqYears = focusPYQ === false ? [] : normalizePyqYears(pyqYears)
    const pyqDirective =
      focusPYQ === false
        ? "Focus cleanly on core concept clarity and textbook/syllabus practice problems."
        : cleanPyqYears.length > 0
          ? `TARGET PYQ WINDOW: Prioritize conceptual depth, question framing, numerical complexity, trap options, and topic weightage characteristic of ${exam} Previous Year Questions from year(s): ${cleanPyqYears.join(", ")}. Align problems directly with the exam trend of ${cleanPyqYears.join(", ")} without fabricating official verbatim claims.`
          : "Emphasize exam-authentic PYQ-style conceptual rigor without fabricating official exam years."
    const mergedCustomInstructions = [String(customInstructions || "").trim(), pyqDirective]
      .filter(Boolean)
      .join(" ")

    return generateQuestionBatch({
      examName: String(exam),
      examTarget: String(examTarget || exam),
      subject: String(subject),
      grade: grade === "both" ? undefined : String(grade),
      chapters: effectiveChapters,
      focusSubtopics: taskFocusSubtopics.length > 0 ? taskFocusSubtopics : allowedSubtopics,
      topics: topicsArray,
      syllabusSummary: String(syllabusText || "").trim() || undefined,
      batchFocusHint,
      format: task.format,
      fibMode: fibMode === "mcq" ? "mcq" : "blanks",
      count: task.count,
      difficulty: String(difficulty),
      difficultyCounts: taskDifficultySlices[taskIdx],
      marks: task.marks,
      negativeMark: task.negativeMark,
      pyqYears: cleanPyqYears,
      customInstructions: mergedCustomInstructions || undefined,
      existingQuestions: seedExisting,
      strictSyllabusCheck: chaptersArray.length > 0,
      allowedSubtopics,
      verifyAcademically: Boolean(verifyAcademically),
      maxRetriesForDeficit: isDeficitTopUp || fastPartialReturn ? 0 : 1,
      hedgeDelayMs: isDeficitTopUp || task.count <= 5 ? 3500 : undefined,
    })
  }

  if (stream) {
    const encoder = new TextEncoder()
    const readable = new ReadableStream({
      async start(controller) {
        const send = (payload: Record<string, unknown>) => {
          controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`))
        }
        try {
          send({ type: "ping" })
          const collected: CanonicalQuestion[] = []
          const reports: GenerationQualityReport[] = []

          for (let i = 0; i < rawTasks.length; i++) {
            const res = await executeTask(rawTasks[i], i)
            reports.push(res.qualityReport)

            const uniqueBatch: CanonicalQuestion[] = []
            for (const q of res.questions) {
              if (!dedup.check(q).isDuplicate) {
                dedup.add(q)
                uniqueBatch.push(q)
                collected.push(q)
              }
            }

            if (uniqueBatch.length > 0) {
              send({
                type: "batch",
                questions: uniqueBatch.map((q) => ({
                  ...toExamQuestionPayload(q),
                  grade: q.classLevel || String(grade),
                })),
              })
            }
          }

          if (collected.length === 0) {
            send({ type: "error", error: "Failed to generate valid questions matching strict quality checks." })
          } else {
            send({
              type: "done",
              count: collected.length,
              qualityReport: mergeQualityReports(rawCount, collected, reports),
            })
          }
        } catch (streamErr: any) {
          send({ type: "error", error: streamErr?.message || "Failed to generate questions." })
        } finally {
          controller.close()
        }
      },
    })

    return new Response(readable, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    })
  }

  const collected: CanonicalQuestion[] = []
  const reports: GenerationQualityReport[] = []

  const keyPoolSize = Math.max(1, getGeminiApiKeys().length)
  const CONCURRENCY = Math.min(Math.max(3, keyPoolSize), 6)
  for (let start = 0; start < rawTasks.length; start += CONCURRENCY) {
    const slice = rawTasks.slice(start, start + CONCURRENCY)
    const results = await Promise.all(slice.map((task, offset) => executeTask(task, start + offset)))

    for (const res of results) {
      reports.push(res.qualityReport)
      for (const q of res.questions) {
        if (!dedup.check(q).isDuplicate) {
          dedup.add(q)
          collected.push(q)
        }
      }
    }
  }

  const qualityReport = mergeQualityReports(rawCount, collected, reports)
  if (collected.length === 0) {
    return NextResponse.json(
      {
        error: "Generated questions failed structural/academic validation. Please retry.",
        qualityReport,
      },
      { status: 422 }
    )
  }

  const formattedQuestions = collected.map((q) => ({
    ...toExamQuestionPayload(q),
    grade: q.classLevel || String(grade),
  }))

  return NextResponse.json({
    success: true,
    questions: formattedQuestions,
    qualityReport,
  })
}

