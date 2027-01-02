import { NextResponse } from "next/server"
import mongoose from "mongoose"
import { resolveVerifiedCoachingStudent } from "@/lib/studentAuth"
import Exam from "@/models/Exam"
import Attempt from "@/models/Attempt"
import User from "@/models/User"
import { resolveExamMarksMetadata } from "@/lib/examEditHelper"
import { checkOrganizationExamQuota } from "@/lib/examQuota"
import { getExamStartDateTime, getExamEndDateTime } from "@/lib/examSchedule"

// GET /api/student/exams - List student's own created practice Entrance Exams + quota
export async function GET(req: Request) {
  try {
    const auth = await resolveVerifiedCoachingStudent(req)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const { student, institute } = auth
    const studentObjId = mongoose.Types.ObjectId.isValid(student._id)
      ? new mongoose.Types.ObjectId(student._id)
      : null
    const ownerMatch: unknown[] = studentObjId ? [studentObjId, student._id] : [student._id]

    const practiceExams = await Exam.aggregate([
      {
        $match: {
          isStudentPractice: true,
          studentOwnerId: { $in: ownerMatch },
        },
      },
      {
        $project: {
          title: 1,
          examType: 1,
          subject: 1,
          class: 1,
          duration: 1,
          totalMarks: 1,
          passMarks: 1,
          status: 1,
          editCount: 1,
          aiRegeneratedEditCount: 1,
          quotaConsumed: 1,
          createdAt: 1,
          questionCount: {
            $sum: {
              $map: {
                input: { $ifNull: ["$sections", []] },
                as: "sec",
                in: { $size: { $ifNull: ["$$sec.questions", []] } },
              },
            },
          },
        },
      },
      { $sort: { createdAt: -1 } },
    ])

    const examIds = (practiceExams as any[]).map((e) => e._id)
    const [attempts, orgQuota] = await Promise.all([
      examIds.length > 0
        ? Attempt.find({
            examId: { $in: examIds },
            studentEmail: student.email,
          })
            .select("examId status score totalMarks percentage passed submittedAt")
            .sort({ startedAt: -1 })
            .lean()
        : Promise.resolve([]),
      checkOrganizationExamQuota({ instituteId: institute._id }),
    ])

    const attemptMap = new Map<string, any>()
    for (const a of attempts as any[]) {
      const id = String(a.examId || "")
      if (id && !attemptMap.has(id)) {
        attemptMap.set(id, a)
      }
    }

    return NextResponse.json({
      exams: (practiceExams as any[]).map((ex) => {
        const att = attemptMap.get(String(ex._id))
        return {
          _id: String(ex._id),
          title: ex.title,
          examType: ex.examType,
          subject: ex.subject,
          class: ex.class,
          duration: ex.duration,
          totalMarks: ex.totalMarks,
          passMarks: ex.passMarks,
          questionCount: ex.questionCount || 0,
          editCount: Number(ex.editCount) || 0,
          aiRegeneratedEditCount: Number(ex.aiRegeneratedEditCount) || 0,
          quotaConsumed: Math.max(1, Number(ex.quotaConsumed) || 1),
          createdAt: ex.createdAt,
          attemptId: att ? String(att._id) : null,
          attemptStatus: att?.status || null,
          attemptScore: att?.score ?? null,
          attemptPercentage: att ? Math.round(Number(att.percentage) || 0) : null,
          attemptPassed: att?.passed ?? null,
        }
      }),
      quota: {
        maxPracticeExams: student.maxPracticeExams,
        practiceExamsUsed: student.practiceExamsUsed,
        remainingPracticeExams: student.remainingPracticeExams,
        orgQuotaReached: !orgQuota.ok,
        orgUsed: orgQuota.used,
        orgMaxExams: orgQuota.maxExams,
      },
      canUseEntranceGenerator: institute.limits?.features?.neetJeeGenerator !== false,
    })
  } catch (error) {
    console.error("[StudentExams GET] Error:", error)
    return NextResponse.json({ error: "Failed to load practice exams." }, { status: 500 })
  }
}

// POST /api/student/exams - Publish student's own self-practice Entrance Exam within admin-set limit
export async function POST(req: Request) {
  let reservedStudentId: string | null = null
  try {
    const auth = await resolveVerifiedCoachingStudent(req)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const { student, institute } = auth

    if (institute.limits?.features?.neetJeeGenerator === false) {
      return NextResponse.json(
        { error: "Entrance Exam generator is disabled for your coaching organization." },
        { status: 403 }
      )
    }

    if (student.remainingPracticeExams <= 0) {
      return NextResponse.json(
        {
          error: `Practice Entrance Exam limit reached (${student.practiceExamsUsed}/${student.maxPracticeExams} used). Ask your coaching administrator to increase your limit.`,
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
            "Your coaching organization's exam quota limit has been reached. Please contact your coaching administrator.",
          quotaReached: true,
        },
        { status: 403 }
      )
    }

    const body = await req.json()
    const examType = String(body.examType || "NEET").trim().toUpperCase()
    const allowedEntranceTypes = ["NEET", "JEE_MAIN", "JEE_ADVANCED", "MHT_CET", "MHT_CET_PCB", "CBSE_BOARD", "CUSTOM"]
    const normalizedExamType = allowedEntranceTypes.includes(examType) ? examType : "CUSTOM"

    // Atomically claim one self-practice exam slot so concurrent submits cannot bypass admin quota
    const updatedUser = await User.findOneAndUpdate(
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

    if (!updatedUser) {
      return NextResponse.json(
        {
          error: `Practice Entrance Exam limit reached (${student.practiceExamsUsed}/${student.maxPracticeExams} used).`,
          quotaReached: true,
        },
        { status: 403 }
      )
    }
    reservedStudentId = student._id

    const examData = { ...body }
    if (examData.settings) {
      examData.settings = { ...examData.settings }
      if (examData.settings.startDate) {
        examData.settings.startDate =
          getExamStartDateTime(examData.settings) || new Date(examData.settings.startDate)
      }
      if (examData.settings.endDate) {
        examData.settings.endDate =
          getExamEndDateTime(examData.settings) || new Date(examData.settings.endDate)
      }
    }

    const resolvedMarks = resolveExamMarksMetadata({
      totalMarks: examData.totalMarks,
      passMarks: examData.passMarks,
      passingPercentage: examData.passingPercentage,
      sections: examData.sections,
    })

    if (!Array.isArray(examData.sections) || examData.sections.length === 0) {
      await User.updateOne({ _id: student._id }, { $inc: { practiceExamsUsed: -1 } })
      reservedStudentId = null
      return NextResponse.json({ error: "Exam must contain at least one question section." }, { status: 400 })
    }

    const { normalizeStoredQuestion, toExamQuestionPayload } = await import("@/lib/ai/canonicalSchema")
    const normalizedSections = examData.sections.map((sec: any) => ({
      ...sec,
      questions: Array.isArray(sec.questions)
        ? sec.questions.map((q: any, qIdx: number) => ({
            ...q,
            ...toExamQuestionPayload(normalizeStoredQuestion(q, qIdx)),
          }))
        : [],
    }))

    const totalQuestionCount = normalizedSections.reduce(
      (sum: number, sec: any) => sum + (Array.isArray(sec.questions) ? sec.questions.length : 0),
      0
    )
    if (totalQuestionCount === 0) {
      await User.updateOne({ _id: student._id }, { $inc: { practiceExamsUsed: -1 } })
      reservedStudentId = null
      return NextResponse.json({ error: "Cannot create an empty exam without questions." }, { status: 400 })
    }

    const instructions =
      Array.isArray(examData.instructions) && examData.instructions.length > 0
        ? examData.instructions
        : [
            "Read each question carefully before selecting your answer.",
            "Track your speed and accuracy across sections.",
            "Submit once completed to review detailed solutions & analytics.",
          ]

    const exam = await Exam.create({
      title: String(examData.title || `${normalizedExamType} Self-Practice Test`).trim(),
      examType: normalizedExamType,
      subject: String(examData.subject || "General"),
      class: examData.class ? String(examData.class) : "12th",
      description: String(examData.description || ""),
      instructions,
      duration: Math.max(5, Number(examData.duration) || 60),
      totalMarks: resolvedMarks.totalMarks,
      passMarks: resolvedMarks.passMarks,
      questionsPerMin: examData.questionsPerMin ? Number(examData.questionsPerMin) : undefined,
      sections: normalizedSections,
      proctoring: {
        enabled: Boolean(examData.proctoring?.enabled ?? false),
        faceDetection: Boolean(examData.proctoring?.faceDetection ?? false),
        tabSwitch: Boolean(examData.proctoring?.tabSwitch ?? false),
        fullscreenExit: Boolean(examData.proctoring?.fullscreenExit ?? false),
        maxWarnings: 5,
      },
      settings: {
        ...(examData.settings || {}),
        showResults: true,
        allowReview: true,
        startDate: undefined,
        startTime: undefined,
        endDate: undefined,
        endTime: undefined,
        proctoring: {
          faceDetection: Boolean(examData.settings?.proctoring?.faceDetection ?? false),
          tabSwitch: Boolean(examData.settings?.proctoring?.tabSwitch ?? false),
          fullscreen: Boolean(examData.settings?.proctoring?.fullscreen ?? false),
          aiProctoring: false,
        },
      },
      status: "active",
      isStudentPractice: true,
      studentOwnerId: new mongoose.Types.ObjectId(student._id),
      quotaConsumed: 1,
      editCount: 0,
      aiRegeneratedEditCount: 0,
      createdBy: student._id,
      createdByName: student.name,
      createdByRole: "student",
      instituteId: new mongoose.Types.ObjectId(institute._id),
    })

    reservedStudentId = null
    const newUsed = Number((updatedUser as any).practiceExamsUsed ?? student.practiceExamsUsed + 1)
    const maxAllowed =
      typeof (updatedUser as any).maxPracticeExams === "number"
        ? Math.max(0, (updatedUser as any).maxPracticeExams)
        : student.maxPracticeExams

    return NextResponse.json(
      {
        exam: {
          _id: String(exam._id),
          title: exam.title,
          examType: exam.examType,
          subject: exam.subject,
          duration: exam.duration,
          totalMarks: exam.totalMarks,
          passMarks: exam.passMarks,
        },
        quota: {
          maxPracticeExams: maxAllowed,
          practiceExamsUsed: newUsed,
          remainingPracticeExams: Math.max(0, maxAllowed - newUsed),
        },
      },
      { status: 201 }
    )
  } catch (error: any) {
    if (reservedStudentId) {
      await User.updateOne({ _id: reservedStudentId }, { $inc: { practiceExamsUsed: -1 } }).catch(() => {})
    }
    console.error("[StudentExams POST] Error:", error)
    return NextResponse.json(
      { error: error?.message || "Failed to create practice exam." },
      { status: 500 }
    )
  }
}

