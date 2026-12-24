import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import connectDB from "@/lib/mongodb"
import QuestionBankItem from "@/models/QuestionBankItem"
import { CHAPTERS_DATABASE, EXAM_TARGETS } from "@/lib/curriculumData"
import { generateQuestionBatch } from "@/lib/ai/orchestrator"
import { normalizeFormatInput } from "@/lib/ai/canonicalSchema"
import {
  normalizeBankSubject,
  normalizeExamTargetsList,
  normalizeImportedBankItem,
} from "@/lib/questionBank"
import { insertNormalizedBankItems } from "@/lib/questionBankService"

export async function POST(req: Request) {
  try {
    const session = await getSession(req)
    const isSuperAdmin = Boolean(session && !session.instituteId && (session.role === "super_admin" || session.role === "admin"))
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
    if (!isSuperAdmin) {
      return NextResponse.json({ error: "Only Super Admin can generate Question Bank sets." }, { status: 403 })
    }

    const body = await req.json()
    const mode = body?.mode === "full_paper" ? "full_paper" : "chapter_wise"
    const examTargets = normalizeExamTargetsList(body?.examTargets || ["JEE_MAIN"])
    const primaryExam = examTargets[0] || "JEE_MAIN"
    const examMeta = EXAM_TARGETS.find((e) => e.id === primaryExam)
    const subject = normalizeBankSubject(String(body?.subject || examMeta?.subjects[0] || "Physics"))
    const count = Math.max(1, Math.min(25, Math.round(Number(body?.count) || 10)))
    const difficulty = String(body?.difficulty || "balanced")
    const format = normalizeFormatInput(String(body?.questionFormat || "mcq_single"))
    const rawYear = Number(body?.pyqYear || 0)
    const pyqYear = rawYear >= 1999 && rawYear <= 2026 ? Math.round(rawYear) : null
    const isPYQ = body?.isPYQ !== undefined ? Boolean(body.isPYQ) : mode === "full_paper" || pyqYear !== null

    const requestedChapters: string[] = Array.isArray(body?.chapters)
      ? body.chapters.map((c: unknown) => String(c || "").trim()).filter(Boolean)
      : body?.chapter
        ? [String(body.chapter).trim()]
        : []

    const matchingDbChapters = CHAPTERS_DATABASE.filter(
      (c) =>
        c.subject === subject &&
        (requestedChapters.length === 0 || requestedChapters.includes(c.name)) &&
        (!body?.grade || body.grade === "both" || c.grade === String(body.grade))
    )

    const resolvedChapters =
      requestedChapters.length > 0
        ? requestedChapters
        : matchingDbChapters.map((c) => c.name).slice(0, 8)

    const allowedSubtopics = matchingDbChapters.flatMap((c) => c.subtopics || [])
    const gradeStr =
      body?.grade === "11" || body?.grade === "12"
        ? String(body.grade)
        : matchingDbChapters.length === 1
          ? matchingDbChapters[0].grade
          : "both"

    await connectDB()
    const existingDocs = await QuestionBankItem.find({
      isActive: true,
      subject,
      ...(resolvedChapters.length > 0 ? { chapter: { $in: resolvedChapters } } : {}),
    })
      .select("_id questionText options")
      .limit(80)
      .lean()

    const batchRes = await generateQuestionBatch({
      examName: examMeta?.title || primaryExam,
      examTarget: primaryExam,
      subject,
      grade: gradeStr === "both" ? undefined : gradeStr,
      chapters: resolvedChapters,
      allowedSubtopics: allowedSubtopics.length > 0 ? allowedSubtopics : undefined,
      format,
      count,
      difficulty,
      marks: examMeta?.defaultMarksPerQuestion || 4,
      negativeMark: examMeta?.defaultNegativeMarks ?? 1,
      pyqYears: pyqYear ? [String(pyqYear)] : undefined,
      strictSyllabusCheck: true,
      verifyAcademically: true,
      requireExplanation: true,
      existingQuestions: existingDocs.map((d) => ({
        id: String(d._id),
        questionText: String(d.questionText || ""),
        options: Array.isArray(d.options) ? d.options : [],
      })),
    })

    const sourceTag = mode === "full_paper" ? "ai_paper_builder" : "ai_chapter_builder"
    const normalizedItems = batchRes.questions
      .map((q) =>
        normalizeImportedBankItem(
          {
            examTargets,
            subject,
            classLevel: q.classLevel || (gradeStr === "11" || gradeStr === "12" ? gradeStr : undefined),
            chapter: q.chapter || resolvedChapters[0],
            topic: q.topic,
            isPYQ,
            pyqYear,
            pyqReference:
              pyqYear
                ? `${examMeta?.title || primaryExam} ${pyqYear} Set`
                : q.pyqReference || `${examMeta?.title || primaryExam} Chapter Set`,
            questionFormat: q.questionFormat,
            difficulty: q.difficulty,
            questionText: q.questionText,
            questionImage: q.questionImage,
            options: q.options || [],
            correctAnswer: q.correctAnswer,
            explanation: q.explanation,
            marks: q.marks,
            negativeMark: q.negativeMark,
            sourceFile: sourceTag,
          },
          {
            examTargets,
            subject,
            chapter: resolvedChapters[0],
            isPYQ,
            pyqYear,
            difficulty: q.difficulty,
            sourceFile: sourceTag,
          }
        )
      )
      .filter((x): x is NonNullable<typeof x> => x !== null)

    const saveRes = await insertNormalizedBankItems({
      items: normalizedItems,
      uploadedBy: String(session.id || session.email || "super_admin"),
    })

    return NextResponse.json({
      success: true,
      generatedCount: normalizedItems.length,
      insertedCount: saveRes.insertedCount,
      skippedDuplicates: saveRes.skippedDuplicates,
      subject,
      chapter: resolvedChapters.length === 1 ? resolvedChapters[0] : `${resolvedChapters.length} chapters`,
      questions: normalizedItems.slice(0, 5),
    })
  } catch (err: any) {
    console.error("[QuestionBank][Generate] Error:", err)
    return NextResponse.json(
      { error: err?.message || "Failed to generate Question Bank set" },
      { status: 500 }
    )
  }
}

