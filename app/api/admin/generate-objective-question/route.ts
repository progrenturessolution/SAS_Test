import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { assertTeamFeaturePermission } from "@/lib/teamAuth"
import { assertEditRegenerationAllowed, recordEditRegenerationCharge } from "@/lib/examQuota"
import connectDB from "@/lib/mongodb"
import { getGeminiApiKeys } from "@/lib/gemini"
import {
  CanonicalQuestion,
  normalizeFormatInput,
  toExamQuestionPayload,
} from "@/lib/ai/canonicalSchema"
import { generateQuestionBatch } from "@/lib/ai/orchestrator"
import { QuestionDeduplicator } from "@/lib/ai/deduplication"
import { getCodingOutputLanguageLabel, normalizeCodingOutputLanguage } from "@/lib/codingProblem"

/**
 * Formats a verified CanonicalQuestion cleanly for ExamWizard modals
 * (which use option letter "A"-"D" inside single-choice MCQ & Assertion UI state).
 */
function formatForObjectiveModal(q: CanonicalQuestion, requestedCodeLang?: string) {
  const base = toExamQuestionPayload(q)
  if (q.questionFormat === "coding_mcq") {
    const resolvedLang = q.codeLanguage || requestedCodeLang
    if (resolvedLang) {
      base.codeLanguage = normalizeCodingOutputLanguage(resolvedLang)
    }
  }

  if (
    (q.questionFormat === "mcq_single" ||
      q.questionFormat === "coding_mcq" ||
      q.questionFormat === "assertion" ||
      q.questionFormat === "diagram") &&
    Array.isArray(q.options)
  ) {
    const idx = q.options.findIndex((o) => o.trim() === String(q.correctAnswer).trim())
    const letter = idx !== -1 ? String.fromCharCode(65 + idx) : String(q.correctAnswer)
    return {
      ...base,
      correctAnswer: letter,
      correctOptionText: String(q.correctAnswer),
    }
  }

  if (q.questionFormat === "descriptive") {
    return {
      ...base,
      wordLimit: String(q.wordLimit || 150),
    }
  }

  return base
}

export async function POST(req: Request) {
  try {
    const session = await getSession(req)
    const canGenerate =
      session &&
      (["admin", "institute", "super_admin", "coaching_institute", "department", "team_member"].includes(session.role) ||
        Boolean(session.instituteId))
    if (!canGenerate) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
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
      prompt,
      topics,
      type = "mcq",
      marks = 1,
      negativeMark = 0,
      difficulty = "medium",
      subject = "General",
      grade,
      codeLanguage,
      existingQuestions = [],
    } = body

    const canonicalFormat = normalizeFormatInput(String(type))
    const normalizedCodeLang =
      canonicalFormat === "coding_mcq" && typeof codeLanguage === "string" && codeLanguage.trim()
        ? normalizeCodingOutputLanguage(codeLanguage)
        : undefined
    const langInstruction =
      canonicalFormat === "coding_mcq" && normalizedCodeLang
        ? `STRICT LANGUAGE REQUIREMENT: Write every codeSnippet strictly in ${getCodingOutputLanguageLabel(normalizedCodeLang)} ("codeLanguage": "${normalizedCodeLang}") for the specified topic(s).`
        : undefined
    const requestedTopics: Array<{ topic: string; count: number }> = Array.isArray(topics)
      ? topics
          .filter((item: any) => typeof item?.topic === "string" && item.topic.trim() && Number(item?.count) > 0)
          .slice(0, 10)
          .map((item: any) => ({
            topic: item.topic.trim(),
            count: Math.min(30, Math.max(1, Math.floor(Number(item.count) || 1))),
          }))
      : []

    const isBulk = requestedTopics.length > 0

    if (!isBulk && (typeof prompt !== "string" || !prompt.trim())) {
      return NextResponse.json({ error: "Topic or question prompt is required" }, { status: 400 })
    }

    if (getGeminiApiKeys().length === 0) {
      return NextResponse.json({ error: "GEMINI_API_KEY is not configured" }, { status: 500 })
    }

    const qMarks = Math.max(1, Number(marks) || 1)
    const qNeg = canonicalFormat === "descriptive" ? 0 : Math.max(0, Number(negativeMark) || 0)

    const seedExisting = Array.isArray(existingQuestions)
      ? existingQuestions.map((q: any, i: number) => ({
          id: String(q?.id || `ex_${i}`),
          questionText: typeof q === "string" ? q : String(q?.questionText || ""),
          codeSnippet: typeof q?.codeSnippet === "string" ? q.codeSnippet : undefined,
          options: Array.isArray(q?.options) ? q.options : undefined,
        }))
      : []

    if (!isBulk) {
      const batchRes = await generateQuestionBatch({
        examName: "Standard Assessment",
        subject: canonicalFormat === "coding_mcq" && subject === "General" ? "Computer Science" : String(subject),
        grade: grade ? String(grade) : undefined,
        chapters: [String(prompt).trim()],
        topics: [String(prompt).trim()],
        format: canonicalFormat,
        fibMode: "blanks",
        codeLanguage: normalizedCodeLang,
        count: 1,
        difficulty: String(difficulty),
        marks: qMarks,
        negativeMark: qNeg,
        customInstructions: langInstruction,
        existingQuestions: seedExisting,
        strictSyllabusCheck: false,
        maxRetriesForDeficit: 2,
      })

      if (batchRes.questions.length === 0) {
        return NextResponse.json(
          {
            error: "AI failed to produce a valid question matching strict quality rules. Please refine your prompt and retry.",
            qualityReport: batchRes.qualityReport,
          },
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
        data: formatForObjectiveModal(batchRes.questions[0], normalizedCodeLang),
        qualityReport: batchRes.qualityReport,
      })
    }

    // Bulk topic generation executed via small chunked tasks with bounded concurrency
    const dedup = new QuestionDeduplicator(seedExisting)
    const allAccepted: CanonicalQuestion[] = []
    let totalRejected = 0
    const chunkSize = canonicalFormat === "diagram" || canonicalFormat === "descriptive" ? 2 : 5
    const topicChunks: Array<{ topic: string; count: number }> = []
    for (const row of requestedTopics) {
      let rem = row.count
      while (rem > 0) {
        const c = Math.min(chunkSize, rem)
        topicChunks.push({ topic: row.topic, count: c })
        rem -= c
      }
    }

    const queue = [...topicChunks]
    const workers = Array.from({ length: Math.min(3, Math.max(1, queue.length)) }, async () => {
      while (queue.length > 0) {
        const chunk = queue.shift()
        if (!chunk) break
        try {
          const batchRes = await generateQuestionBatch({
            examName: "Standard Assessment",
            subject: canonicalFormat === "coding_mcq" && subject === "General" ? "Computer Science" : String(subject),
            grade: grade ? String(grade) : undefined,
            chapters: [chunk.topic],
            topics: [chunk.topic],
            format: canonicalFormat,
            fibMode: "blanks",
            codeLanguage: normalizedCodeLang,
            count: chunk.count,
            difficulty: String(difficulty),
            marks: qMarks,
            negativeMark: qNeg,
            customInstructions: langInstruction,
            existingQuestions: seedExisting,
            strictSyllabusCheck: false,
            maxRetriesForDeficit: 1,
          })

          totalRejected += batchRes.qualityReport.rejectedCount
          for (const q of batchRes.questions) {
            if (!dedup.check(q).isDuplicate) {
              dedup.add(q)
              allAccepted.push(q)
            }
          }
        } catch (err) {
          console.warn("[GenerateObjectiveQuestion] Chunk warning:", err instanceof Error ? err.message : err)
        }
      }
    })

    await Promise.all(workers)

    if (allAccepted.length === 0) {
      return NextResponse.json(
        { error: "No valid questions could be generated across the specified topics." },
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
      data: allAccepted.map((q) => formatForObjectiveModal(q, normalizedCodeLang)),
      qualityReport: {
        requestedCount: requestedTopics.reduce((s, r) => s + r.count, 0),
        acceptedCount: allAccepted.length,
        rejectedCount: totalRejected,
      },
    })
  } catch (error) {
    console.error("[GenerateObjectiveQuestion] Error:", error instanceof Error ? error.message : error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to generate question" },
      { status: 500 }
    )
  }
}
