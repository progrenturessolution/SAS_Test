import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { assertTeamFeaturePermission } from "@/lib/teamAuth"
import { assertEditRegenerationAllowed, recordEditRegenerationCharge } from "@/lib/examQuota"
import connectDB from "@/lib/mongodb"
import { getGeminiApiKeys } from "@/lib/gemini"
import {
  CanonicalFormat,
  CanonicalQuestion,
  normalizeFormatInput,
  toExamQuestionPayload,
} from "@/lib/ai/canonicalSchema"
import { generateQuestionBatch } from "@/lib/ai/orchestrator"
import { QuestionDeduplicator } from "@/lib/ai/deduplication"
import { getCodingOutputLanguageLabel, normalizeCodingOutputLanguage } from "@/lib/codingProblem"

interface QuestionBlueprint {
  mcq?: number
  mcq_multi?: number
  coding_mcq?: number
  assertion?: number
  truefalse?: number
  descriptive?: number
  fillblanks?: number
  diagram?: number
}

interface BlueprintTask {
  chapters: string[]
  format: CanonicalFormat
  count: number
  marks: number
  negativeMark: number
  codeLanguage?: string
}

function splitIntoFastTasks(params: {
  chapters: string[]
  format: CanonicalFormat
  count: number
  marks: number
  negativeMark: number
  codeLanguage?: string
}): BlueprintTask[] {
  const chunkSize =
    params.format === "diagram" || params.format === "descriptive"
      ? 3
      : params.format === "coding_mcq"
        ? 6
        : 10
  const tasks: BlueprintTask[] = []
  let remaining = params.count
  while (remaining > 0) {
    const batch = Math.min(chunkSize, remaining)
    tasks.push({
      chapters: params.chapters,
      format: params.format,
      count: batch,
      marks: params.marks,
      negativeMark: params.negativeMark,
      ...(params.codeLanguage ? { codeLanguage: params.codeLanguage } : {}),
    })
    remaining -= batch
  }
  return tasks
}

async function runBoundedTasks(params: {
  tasks: BlueprintTask[]
  subject: string
  grade: string
  difficulty: string
  syllabusSummary?: string
  customInstructions?: string
  seedExisting: Array<{ id: string; questionText: string; codeSnippet?: string; options?: string[] }>
}) {
  const dedup = new QuestionDeduplicator(params.seedExisting)
  const collected: CanonicalQuestion[] = []
  const queue = [...params.tasks]
  const keyPoolSize = Math.max(1, getGeminiApiKeys().length)
  const concurrency = Math.min(Math.max(3, keyPoolSize), 6, Math.max(1, queue.length))

  const workers = Array.from({ length: concurrency }, async () => {
    while (queue.length > 0) {
      const task = queue.shift()
      if (!task) break

      try {
        const res = await generateQuestionBatch({
          examName: `${params.subject} Exam`,
          subject: params.subject,
          grade: params.grade,
          chapters: task.chapters,
          topics: task.chapters,
          syllabusSummary: params.syllabusSummary,
          customInstructions: params.customInstructions,
          format: task.format,
          fibMode: "blanks",
          codeLanguage: task.codeLanguage,
          count: task.count,
          difficulty: params.difficulty,
          marks: task.marks,
          negativeMark: task.negativeMark,
          existingQuestions: params.seedExisting,
          strictSyllabusCheck: false,
          maxRetriesForDeficit: 1,
        })

        for (const q of res.questions) {
          if (!dedup.check(q).isDuplicate) {
            dedup.add(q)
            collected.push(q)
          }
        }
      } catch (err) {
        console.warn("[GenerateExamQuestions] Sub-batch warning:", err instanceof Error ? err.message : err)
      }
    }
  })

  await Promise.all(workers)
  return collected
}

export async function POST(req: Request) {
  try {
    const session = await getSession(req)
    if (
      !session ||
      (!["admin", "institute", "coaching_institute", "department", "team_member", "super_admin"].includes(session.role) &&
        !session.instituteId)
    ) {
      return NextResponse.json({ error: "Unauthorized access" }, { status: 401 })
    }
    const teamCheck = await assertTeamFeaturePermission(session, "any_exam")
    if (!teamCheck.ok) {
      return NextResponse.json({ error: teamCheck.error }, { status: teamCheck.status })
    }

    const body = await req.json()
    if ((body?.isEditSession || body?.editExamId) && session.instituteId) {
      await connectDB()
      const quotaCheck = await assertEditRegenerationAllowed({
        editExamId: body?.editExamId ? String(body.editExamId) : undefined,
        editRegenBatchId: body?.editRegenBatchId ? String(body.editRegenBatchId) : undefined,
        instituteId: String(session.instituteId),
        departmentId: session.departmentId,
      })
      if (!quotaCheck.ok) {
        return NextResponse.json(
          { error: quotaCheck.error || "Exam quota limit reached for regenerating questions." },
          { status: quotaCheck.status }
        )
      }
    }
    const {
      topic,
      topics,
      questionType,
      codeLanguage,
      subject = "General",
      grade = "Standard",
      difficulty = "medium",
      marks,
      negativeMark,
      blueprint,
      defaultMarks,
      syllabusSummary,
      customInstructions,
      existingQuestions = [],
    } = body

    if (getGeminiApiKeys().length === 0) {
      return NextResponse.json({ error: "No Gemini API keys configured in .env" }, { status: 500 })
    }

    const seedExisting = Array.isArray(existingQuestions)
      ? existingQuestions.map((q: any, i: number) => ({
          id: String(q?.id || `ex_${i}`),
          questionText: typeof q === "string" ? q : String(q?.questionText || ""),
          codeSnippet: typeof q?.codeSnippet === "string" ? q.codeSnippet : undefined,
          options: Array.isArray(q?.options) ? q.options : undefined,
        }))
      : []

    const requestedCodeLang =
      typeof codeLanguage === "string" && codeLanguage.trim()
        ? normalizeCodingOutputLanguage(codeLanguage)
        : undefined

    // Mode A: Single Question Type (supports topics list, topic string, or syllabus summary fallback)
    if (questionType) {
      const syllabusText = typeof syllabusSummary === "string" ? syllabusSummary.trim() || undefined : undefined
      const instructionsText = typeof customInstructions === "string" ? customInstructions.trim() || undefined : undefined
      const fallbackTopic = syllabusText ? String(subject || "Syllabus Assessment").trim() : ""

      const requestedTopics: Array<{ topic: string; count: number }> =
        Array.isArray(topics) && topics.length > 0
          ? topics
              .filter((t: any) => typeof t?.topic === "string" && t.topic.trim() && Number(t.count) > 0)
              .map((t: any) => ({ topic: t.topic.trim(), count: Math.min(40, Math.round(Number(t.count))) }))
          : typeof topic === "string" && topic.trim()
            ? [{ topic: topic.trim(), count: Math.min(40, Math.max(1, Math.round(Number(body.count) || 5))) }]
            : fallbackTopic
              ? [{ topic: fallbackTopic, count: Math.min(40, Math.max(1, Math.round(Number(body.count) || 5))) }]
              : []

      if (requestedTopics.length === 0) {
        return NextResponse.json({ error: "At least one topic is required" }, { status: 400 })
      }

      const totalCount = requestedTopics.reduce((s, t) => s + t.count, 0)
      if (totalCount > 40) {
        return NextResponse.json({ error: "Maximum 40 questions can be generated at once" }, { status: 400 })
      }

      const format = normalizeFormatInput(String(questionType))
      const qMarks =
        Number(marks) ||
        (format === "mcq_single" || format === "mcq_multi" || format === "assertion" || format === "diagram" || format === "coding_mcq"
          ? 4
          : format === "descriptive"
            ? 5
            : 2)
      const qNeg =
        format === "descriptive"
          ? 0
          : typeof negativeMark === "number"
            ? Math.max(0, negativeMark)
            : 0

      const modeALang = format === "coding_mcq" ? (requestedCodeLang || "python") : undefined
      const modeAInstructions =
        modeALang
          ? [
              instructionsText,
              `STRICT LANGUAGE REQUIREMENT: Write every Coding Output MCQ codeSnippet strictly in ${getCodingOutputLanguageLabel(modeALang)} ("codeLanguage": "${modeALang}") focused on the selected topic(s).`,
            ]
              .filter(Boolean)
              .join("\n")
          : instructionsText

      const tasks = requestedTopics.flatMap((row) =>
        splitIntoFastTasks({
          chapters: [row.topic],
          format,
          count: row.count,
          marks: qMarks,
          negativeMark: qNeg,
          codeLanguage: modeALang,
        })
      )

      const collected = await runBoundedTasks({
        tasks,
        subject: format === "coding_mcq" && String(subject).trim() === "General" ? "Computer Science" : String(subject),
        grade: String(grade),
        difficulty: String(difficulty),
        syllabusSummary: syllabusText,
        customInstructions: modeAInstructions,
        seedExisting,
      })

      if (collected.length === 0) {
        return NextResponse.json(
          { error: "AI could not generate valid verified questions for this topic. Please retry." },
          { status: 422 }
        )
      }

      if (body?.editExamId && body?.editRegenBatchId) {
        await connectDB()
        await recordEditRegenerationCharge({
          editExamId: String(body.editExamId),
          editRegenBatchId: String(body.editRegenBatchId),
        })
      }

      return NextResponse.json({
        success: true,
        count: Math.min(totalCount, collected.length),
        questions: collected.slice(0, totalCount).map(toExamQuestionPayload),
      })
    }

    // Mode B: Multi-Format Blueprint Mode
    const syllabusText = typeof syllabusSummary === "string" ? syllabusSummary.trim() || undefined : undefined
    const instructionsText = typeof customInstructions === "string" ? customInstructions.trim() || undefined : undefined
    const effectiveTopic =
      typeof topic === "string" && topic.trim()
        ? topic.trim()
        : syllabusText
          ? String(subject || "Syllabus Assessment").trim()
          : ""

    if (!effectiveTopic) {
      return NextResponse.json({ error: "Topic or syllabus is required for question generation" }, { status: 400 })
    }

    const parsedTopics = effectiveTopic
      .split(/[,;\n]+/)
      .map((t) => t.trim())
      .filter(Boolean)
    const activeChapters = parsedTopics.length > 0 ? parsedTopics.slice(0, 8) : [effectiveTopic]

    const bp: QuestionBlueprint = blueprint || { mcq: 5, assertion: 0, truefalse: 3, descriptive: 2, fillblanks: 3 }
    const dm = defaultMarks || { mcq: 4, mcq_multi: 4, coding_mcq: 4, assertion: 4, truefalse: 2, descriptive: 5, fillblanks: 2, diagram: 4 }

    const formatEntries: Array<{ key: keyof QuestionBlueprint; format: CanonicalFormat; count: number; marks: number; codeLanguage?: string }> = (
      [
        { key: "mcq" as const, format: "mcq_single" as CanonicalFormat, count: Math.max(0, Number(bp.mcq) || 0), marks: Number(dm.mcq) || 4 },
        { key: "mcq_multi" as const, format: "mcq_multi" as CanonicalFormat, count: Math.max(0, Number(bp.mcq_multi) || 0), marks: Number(dm.mcq_multi) || 4 },
        { key: "coding_mcq" as const, format: "coding_mcq" as CanonicalFormat, count: Math.max(0, Number(bp.coding_mcq) || 0), marks: Number(dm.coding_mcq) || 4, codeLanguage: requestedCodeLang || "python" },
        { key: "assertion" as const, format: "assertion" as CanonicalFormat, count: Math.max(0, Number(bp.assertion) || 0), marks: Number(dm.assertion) || 4 },
        { key: "truefalse" as const, format: "true_false" as CanonicalFormat, count: Math.max(0, Number(bp.truefalse) || 0), marks: Number(dm.truefalse) || 2 },
        { key: "fillblanks" as const, format: "fib" as CanonicalFormat, count: Math.max(0, Number(bp.fillblanks) || 0), marks: Number(dm.fillblanks) || 2 },
        { key: "descriptive" as const, format: "descriptive" as CanonicalFormat, count: Math.max(0, Number(bp.descriptive) || 0), marks: Number(dm.descriptive) || 5 },
        { key: "diagram" as const, format: "diagram" as CanonicalFormat, count: Math.max(0, Number(bp.diagram) || 0), marks: Number(dm.diagram) || 4 },
      ]
    ).filter((e) => e.count > 0)

    const totalCount = formatEntries.reduce((s, e) => s + e.count, 0)
    if (totalCount === 0) {
      return NextResponse.json({ error: "Please select at least 1 question to generate" }, { status: 400 })
    }
    if (totalCount > 40) {
      return NextResponse.json({ error: "Maximum 40 questions can be generated per batch" }, { status: 400 })
    }

    const blueprintTasks = formatEntries.flatMap((entry) =>
      splitIntoFastTasks({
        chapters: activeChapters,
        format: entry.format,
        count: entry.count,
        marks: entry.marks,
        negativeMark: 0,
        codeLanguage: entry.codeLanguage,
      })
    )

    const collected = await runBoundedTasks({
      tasks: blueprintTasks,
      subject: String(subject),
      grade: String(grade),
      difficulty: String(difficulty),
      syllabusSummary: syllabusText,
      customInstructions: instructionsText,
      seedExisting,
    })

    if (collected.length === 0) {
      return NextResponse.json(
        { error: "AI could not parse or validate the requested questions. Please retry with a clearer topic." },
        { status: 422 }
      )
    }

    if (body?.editExamId && body?.editRegenBatchId) {
      await connectDB()
      await recordEditRegenerationCharge({
        editExamId: String(body.editExamId),
        editRegenBatchId: String(body.editRegenBatchId),
      })
    }

    return NextResponse.json({
      success: true,
      topic: effectiveTopic,
      count: Math.min(totalCount, collected.length),
      questions: collected.slice(0, totalCount).map(toExamQuestionPayload),
    })
  } catch (error) {
    console.error("Exam question generation error:", error instanceof Error ? error.message : error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to generate questions with AI" },
      { status: 500 }
    )
  }
}
