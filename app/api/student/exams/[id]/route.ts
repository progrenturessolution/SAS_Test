import { NextResponse } from "next/server"
import mongoose from "mongoose"
import { resolveVerifiedCoachingStudent } from "@/lib/studentAuth"
import Exam from "@/models/Exam"
import User from "@/models/User"
import { resolveExamMarksMetadata } from "@/lib/examEditHelper"
import { checkOrganizationExamQuota, getStudentPracticeQuotaTotals } from "@/lib/examQuota"
import { invalidateExamCache } from "@/lib/serverExamCache"

const isValidObjectId = (id: string) => mongoose.isValidObjectId(id) && /^[0-9a-fA-F]{24}$/.test(id)

// GET /api/student/exams/[id] - Load student's own practice exam into Entrance Studio for editing
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await resolveVerifiedCoachingStudent(req)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const { id } = await params
    if (!isValidObjectId(id)) {
      return NextResponse.json({ error: "Exam not found" }, { status: 404 })
    }

    const exam = (await Exam.findById(id).lean()) as any
    if (!exam || !exam.isStudentPractice || String(exam.studentOwnerId || "") !== auth.student._id) {
      return NextResponse.json({ error: "Practice exam not found in your account." }, { status: 404 })
    }

    return NextResponse.json({ exam })
  } catch (error) {
    console.error("[StudentExam GET by id] Error:", error)
    return NextResponse.json({ error: "Failed to load practice exam." }, { status: 500 })
  }
}

// PUT /api/student/exams/[id] - Update student's own practice exam; charges +1 student & +1 org quota only when AI questions were regenerated
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  let reservedStudentSlot = false
  let studentIdForRollback = ""
  try {
    const auth = await resolveVerifiedCoachingStudent(req)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const { student, institute } = auth
    studentIdForRollback = student._id

    const { id } = await params
    if (!isValidObjectId(id)) {
      return NextResponse.json({ error: "Exam not found" }, { status: 404 })
    }

    const existingExam = (await Exam.findById(id).lean()) as any
    if (!existingExam || !existingExam.isStudentPractice || String(existingExam.studentOwnerId || "") !== student._id) {
      return NextResponse.json({ error: "Practice exam not found in your account." }, { status: 404 })
    }

    const body = await req.json()
    const regeneratedQuestions = Boolean(body?.regeneratedQuestions)
    const editRegenBatchId = typeof body?.editRegenBatchId === "string" ? body.editRegenBatchId.trim() : ""
    const alreadyChargedThisBatch = Boolean(
      editRegenBatchId &&
        existingExam.lastChargedEditBatchId &&
        String(existingExam.lastChargedEditBatchId) === editRegenBatchId
    )
    const needsFallbackQuotaCharge = regeneratedQuestions && !alreadyChargedThisBatch

    let updatedUserDoc: any = null
    if (needsFallbackQuotaCharge) {
      if (institute.limits?.features?.neetJeeGenerator === false) {
        return NextResponse.json(
          { error: "Entrance Exam generator is disabled for your coaching organization." },
          { status: 403 }
        )
      }

      if (student.remainingPracticeExams <= 0) {
        return NextResponse.json(
          {
            error: `Practice Entrance Exam quota reached (${student.practiceExamsUsed}/${student.maxPracticeExams} used). You can still save manual/settings changes without regenerating questions.`,
            quotaReached: true,
          },
          { status: 403 }
        )
      }

      const orgQuotaCheck = await checkOrganizationExamQuota({ instituteId: institute._id })
      if (!orgQuotaCheck.ok) {
        return NextResponse.json(
          {
            error:
              orgQuotaCheck.error ||
              "Your coaching organization's exam quota limit has been reached.",
            quotaReached: true,
          },
          { status: 403 }
        )
      }

      updatedUserDoc = await User.findOneAndUpdate(
        {
          _id: student._id,
          role: "student",
          $expr: {
            $lt: [
              { $ifNull: ["$practiceExamsUsed", 0] },
              { $ifNull: ["$maxPracticeExams", 5] },
            ],
          },
        },
        { $inc: { practiceExamsUsed: 1 } },
        { new: true }
      ).lean()

      if (!updatedUserDoc) {
        return NextResponse.json(
          {
            error: `Practice Entrance Exam quota reached (${student.practiceExamsUsed}/${student.maxPracticeExams} used).`,
            quotaReached: true,
          },
          { status: 403 }
        )
      }
      reservedStudentSlot = true
    }

    const examType = String(body.examType || existingExam.examType || "NEET").trim().toUpperCase()
    const allowedEntranceTypes = ["NEET", "JEE_MAIN", "JEE_ADVANCED", "MHT_CET", "MHT_CET_PCB", "CBSE_BOARD", "CUSTOM"]
    const normalizedExamType = allowedEntranceTypes.includes(examType) ? examType : "CUSTOM"

    let normalizedSections = existingExam.sections
    if (Array.isArray(body.sections)) {
      const { normalizeStoredQuestion, toExamQuestionPayload } = await import("@/lib/ai/canonicalSchema")
      normalizedSections = body.sections.map((sec: any) => ({
        ...sec,
        questions: Array.isArray(sec.questions)
          ? sec.questions.map((q: any, qIdx: number) => ({
              ...q,
              ...toExamQuestionPayload(normalizeStoredQuestion(q, qIdx)),
            }))
          : [],
      }))
    }

    const totalQuestionCount = Array.isArray(normalizedSections)
      ? normalizedSections.reduce(
          (sum: number, sec: any) => sum + (Array.isArray(sec.questions) ? sec.questions.length : 0),
          0
        )
      : 0
    if (totalQuestionCount === 0) {
      if (reservedStudentSlot) {
        await User.updateOne({ _id: student._id }, { $inc: { practiceExamsUsed: -1 } }).catch(() => {})
      }
      return NextResponse.json({ error: "Exam must contain at least one question." }, { status: 400 })
    }

    const resolvedMarks = resolveExamMarksMetadata({
      totalMarks: body.totalMarks ?? existingExam.totalMarks,
      passMarks: body.passMarks ?? existingExam.passMarks,
      passingPercentage: body.passingPercentage,
      sections: normalizedSections,
    })

    const mergedSettings = {
      ...(existingExam.settings || {}),
      ...(body.settings || {}),
      showResults: true,
      allowReview: true,
      startDate: undefined,
      startTime: undefined,
      endDate: undefined,
      endTime: undefined,
      proctoring: {
        faceDetection: Boolean(body.settings?.proctoring?.faceDetection ?? false),
        tabSwitch: Boolean(body.settings?.proctoring?.tabSwitch ?? false),
        fullscreen: Boolean(body.settings?.proctoring?.fullscreen ?? false),
        aiProctoring: false,
      },
    }

    const instructions =
      Array.isArray(body.instructions) && body.instructions.length > 0
        ? body.instructions
        : existingExam.instructions

    const currentQuota = Math.max(1, Number(existingExam.quotaConsumed) || 1)
    const currentEdits = Math.max(0, Number(existingExam.editCount) || 0)
    const currentAiRegens = Math.max(0, Number(existingExam.aiRegeneratedEditCount) || 0)

    const updateSet: Record<string, unknown> = {
      title: String(body.title || existingExam.title).trim(),
      examType: normalizedExamType,
      subject: String(body.subject || existingExam.subject || "General"),
      class: body.class ? String(body.class) : existingExam.class || "12th",
      description: body.description !== undefined ? String(body.description || "") : existingExam.description || "",
      instructions,
      duration: Math.max(5, Number(body.duration) || existingExam.duration || 60),
      totalMarks: resolvedMarks.totalMarks,
      passMarks: resolvedMarks.passMarks,
      questionsPerMin: body.questionsPerMin ? Number(body.questionsPerMin) : existingExam.questionsPerMin,
      sections: normalizedSections,
      proctoring: {
        enabled: Boolean(body.proctoring?.enabled ?? false),
        faceDetection: Boolean(body.proctoring?.faceDetection ?? false),
        tabSwitch: Boolean(body.proctoring?.tabSwitch ?? false),
        fullscreenExit: Boolean(body.proctoring?.fullscreenExit ?? false),
        maxWarnings: 5,
      },
      settings: mergedSettings,
      status: "active" as const,
      editCount: currentEdits + 1,
      quotaConsumed: needsFallbackQuotaCharge ? currentQuota + 1 : currentQuota,
      aiRegeneratedEditCount: needsFallbackQuotaCharge ? currentAiRegens + 1 : currentAiRegens,
      ...(needsFallbackQuotaCharge && editRegenBatchId ? { lastChargedEditBatchId: editRegenBatchId } : {}),
    }

    const updatedExam = (await Exam.findByIdAndUpdate(
      id,
      { $set: updateSet },
      { returnDocument: "after", runValidators: true }
    ).lean()) as any

    invalidateExamCache(id)
    reservedStudentSlot = false

    const syncedQuota = await getStudentPracticeQuotaTotals(student._id)
    if (syncedQuota.practiceExamsUsed !== (Number(updatedUserDoc?.practiceExamsUsed ?? student.practiceExamsUsed) || 0)) {
      await User.updateOne(
        { _id: student._id },
        { $set: { practiceExamsUsed: syncedQuota.practiceExamsUsed } }
      ).catch(() => {})
    }

    const newUsed = syncedQuota.practiceExamsUsed
    const maxAllowed = syncedQuota.maxPracticeExams

    return NextResponse.json({
      exam: {
        _id: String(updatedExam._id),
        title: updatedExam.title,
        examType: updatedExam.examType,
        subject: updatedExam.subject,
        duration: updatedExam.duration,
        totalMarks: updatedExam.totalMarks,
        passMarks: updatedExam.passMarks,
        editCount: updatedExam.editCount || 0,
        aiRegeneratedEditCount: updatedExam.aiRegeneratedEditCount || 0,
        quotaConsumed: updatedExam.quotaConsumed || 1,
      },
      quota: {
        maxPracticeExams: maxAllowed,
        practiceExamsUsed: newUsed,
        remainingPracticeExams: Math.max(0, maxAllowed - newUsed),
      },
    })
  } catch (error: any) {
    if (reservedStudentSlot && studentIdForRollback) {
      await User.updateOne({ _id: studentIdForRollback }, { $inc: { practiceExamsUsed: -1 } }).catch(() => {})
    }
    console.error("[StudentExam PUT] Error:", error)
    return NextResponse.json(
      { error: error?.message || "Failed to update practice exam." },
      { status: 500 }
    )
  }
}

