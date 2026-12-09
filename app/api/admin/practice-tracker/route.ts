import { NextResponse } from "next/server"
import mongoose from "mongoose"
import { getSession } from "@/lib/auth"
import connectDB from "@/lib/mongodb"
import Institute from "@/models/Institute"
import User from "@/models/User"
import Exam from "@/models/Exam"
import Attempt from "@/models/Attempt"
import { getInstituteExamQuotaUsage } from "@/lib/examQuota"
import {
  isDepartmentSession,
  isTeamMemberSession,
  normalizeOrganizationType,
} from "@/lib/tenantScope"

async function resolveCoachingOrgAdmin(req: Request) {
  const session = await getSession(req)
  if (!session) {
    return { ok: false as const, status: 401, error: "Unauthorized" }
  }
  if (isDepartmentSession(session) || isTeamMemberSession(session)) {
    return {
      ok: false as const,
      status: 403,
      error: "Only Coaching Organization Administrators can view and manage Student Practice quotas.",
    }
  }

  await connectDB()

  let instituteId = session.instituteId
  if (!instituteId && ["super_admin", "admin"].includes(session.role)) {
    const url = new URL(req.url)
    const paramInst = url.searchParams.get("instituteId")
    if (paramInst) {
      instituteId = paramInst
    } else {
      const firstCoaching = (await Institute.findOne({ organizationType: { $ne: "college" } })
        .select("_id")
        .lean()) as any
      if (firstCoaching) instituteId = String(firstCoaching._id)
    }
  }

  if (!instituteId || !mongoose.Types.ObjectId.isValid(instituteId)) {
    return { ok: false as const, status: 403, error: "Coaching organization not found." }
  }

  const institute = (await Institute.findById(instituteId)
    .select("name code organizationType themeColor limits adminUserId status")
    .lean()) as any

  if (!institute) {
    return { ok: false as const, status: 404, error: "Organization not found." }
  }

  if (normalizeOrganizationType(institute.organizationType) === "college") {
    return {
      ok: false as const,
      status: 403,
      error: "Student Practice section is only available for Coaching Organizations, not Colleges.",
    }
  }

  return { ok: true as const, session, institute }
}

// GET /api/admin/practice-tracker - Student practice exams, edits, scores & quota overview
export async function GET(req: Request) {
  try {
    const auth = await resolveCoachingOrgAdmin(req)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const { institute } = auth
    const instObjId = new mongoose.Types.ObjectId(String(institute._id))
    const instMatches: unknown[] = [instObjId, String(institute._id)]

    const [orgQuota, students, practiceExams] = await Promise.all([
      getInstituteExamQuotaUsage(String(institute._id), institute.adminUserId),
      User.find({
        role: "student",
        instituteId: instObjId,
        $or: [{ departmentId: null }, { departmentId: { $exists: false } }],
      })
        .select("name email rollNumber phone batch status isActive maxPracticeExams practiceExamsUsed createdAt")
        .sort({ createdAt: -1 })
        .lean(),
      Exam.aggregate([
        {
          $match: {
            instituteId: { $in: instMatches },
            isStudentPractice: true,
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
            studentOwnerId: 1,
            editCount: 1,
            aiRegeneratedEditCount: 1,
            quotaConsumed: 1,
            createdAt: 1,
            updatedAt: 1,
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
        { $sort: { updatedAt: -1, createdAt: -1 } },
      ]),
    ])

    const practiceExamIds = (practiceExams as any[]).map((e) => e._id)
    const practiceExamIdStrings = practiceExamIds.map((id) => String(id))
    const attempts =
      practiceExamIds.length > 0
        ? await Attempt.find({
            examId: { $in: [...practiceExamIds, ...practiceExamIdStrings] },
          })
            .select(
              "examId studentEmail status score totalMarks percentage passed startedAt submittedAt"
            )
            .sort({ submittedAt: -1, startedAt: -1 })
            .lean()
        : []

    const attemptByExamAndEmail = new Map<string, any>()
    for (const a of attempts as any[]) {
      const key = `${String(a.examId || "")}::${String(a.studentEmail || "").toLowerCase().trim()}`
      if (!attemptByExamAndEmail.has(key)) {
        attemptByExamAndEmail.set(key, a)
      }
    }

    const examsByStudentId = new Map<string, any[]>()
    for (const ex of practiceExams as any[]) {
      const ownerId = ex.studentOwnerId ? String(ex.studentOwnerId) : ""
      if (!ownerId) continue
      const list = examsByStudentId.get(ownerId) || []
      list.push(ex)
      examsByStudentId.set(ownerId, list)
    }

    let totalPracticeExamsCreated = 0
    let totalPracticeEdits = 0
    let totalAiRegenEdits = 0
    let totalQuotaConsumedByStudents = 0
    let allCompletedPercentages: number[] = []
    let activeCreators = 0

    const studentRows = (students as any[]).map((s) => {
      const sId = String(s._id)
      const sEmail = String(s.email || "").toLowerCase().trim()
      const ownExams = examsByStudentId.get(sId) || []

      let editedExamsCount = 0
      let totalEditsCount = 0
      let aiRegeneratedEditsCount = 0
      let quotaConsumedFromExams = 0
      let attemptedCount = 0
      let passedCount = 0
      const studentPercentages: number[] = []

      const formattedExams = ownExams.map((ex) => {
        const edits = Math.max(0, Number(ex.editCount) || 0)
        const aiRegens = Math.max(0, Number(ex.aiRegeneratedEditCount) || 0)
        const consumed = Math.max(1, Number(ex.quotaConsumed) || 1)
        if (edits > 0) editedExamsCount += 1
        totalEditsCount += edits
        aiRegeneratedEditsCount += aiRegens
        quotaConsumedFromExams += consumed

        const att = attemptByExamAndEmail.get(`${String(ex._id)}::${sEmail}`)
        let attemptSummary: {
          _id: string
          status: string
          score: number
          totalMarks: number
          percentage: number
          passed: boolean
          submittedAt?: string
        } | null = null

        if (att) {
          const pct = Math.round(Number(att.percentage) || 0)
          if (att.status !== "in-progress") {
            attemptedCount += 1
            if (att.passed) passedCount += 1
            studentPercentages.push(pct)
            allCompletedPercentages.push(pct)
          }
          attemptSummary = {
            _id: String(att._id),
            status: att.status,
            score: Number(att.score ?? 0),
            totalMarks: Number(att.totalMarks ?? ex.totalMarks ?? 0),
            percentage: pct,
            passed: Boolean(att.passed),
            submittedAt: att.submittedAt ? new Date(att.submittedAt).toISOString() : undefined,
          }
        }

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
          editCount: edits,
          aiRegeneratedEditCount: aiRegens,
          quotaConsumed: consumed,
          createdAt: ex.createdAt,
          updatedAt: ex.updatedAt,
          attempt: attemptSummary,
        }
      })

      const storedUsed = Math.max(0, Number(s.practiceExamsUsed) || 0)
      const practiceExamsUsed = Math.max(storedUsed, quotaConsumedFromExams)
      const maxPracticeExams =
        typeof s.maxPracticeExams === "number" ? Math.max(0, s.maxPracticeExams) : 5
      const remainingPracticeExams = Math.max(0, maxPracticeExams - practiceExamsUsed)

      if (ownExams.length > 0) activeCreators += 1
      totalPracticeExamsCreated += ownExams.length
      totalPracticeEdits += totalEditsCount
      totalAiRegenEdits += aiRegeneratedEditsCount
      totalQuotaConsumedByStudents += practiceExamsUsed

      const avgPercentage =
        studentPercentages.length > 0
          ? Math.round(
              studentPercentages.reduce((sum, p) => sum + p, 0) / studentPercentages.length
            )
          : null
      const bestPercentage =
        studentPercentages.length > 0 ? Math.max(...studentPercentages) : null

      return {
        studentId: sId,
        name: String(s.name || ""),
        email: sEmail,
        rollNumber: String(s.rollNumber || ""),
        batch: String(s.batch || ""),
        status: s.status === "deactivated" || s.isActive === false ? "deactivated" : "active",
        maxPracticeExams,
        practiceExamsUsed,
        remainingPracticeExams,
        createdCount: ownExams.length,
        editedExamsCount,
        totalEditsCount,
        aiRegeneratedEditsCount,
        quotaConsumed: practiceExamsUsed,
        attemptedCount,
        passedCount,
        avgPercentage,
        bestPercentage,
        exams: formattedExams,
      }
    })

    const orgMaxExams = typeof institute.limits?.maxExams === "number" ? institute.limits.maxExams : 20
    const overallAvgScore =
      allCompletedPercentages.length > 0
        ? Math.round(
            allCompletedPercentages.reduce((sum, p) => sum + p, 0) /
              allCompletedPercentages.length
          )
        : null

    return NextResponse.json({
      institute: {
        name: institute.name,
        code: institute.code,
        themeColor: institute.themeColor || "#324158",
        orgMaxExams,
        orgTotalQuotaUsed: orgQuota.totalQuotaUsed,
        orgExamsQuotaUsed: orgQuota.orgQuotaUsed,
        studentPracticeQuotaUsed: orgQuota.studentPracticeQuotaUsed,
        orgRemainingQuota: Math.max(0, orgMaxExams - orgQuota.totalQuotaUsed),
      },
      summary: {
        totalStudents: studentRows.length,
        activeCreators,
        totalPracticeExamsCreated,
        totalPracticeEdits,
        totalAiRegenEdits,
        totalQuotaConsumedByStudents,
        overallAvgScore,
      },
      students: studentRows,
    })
  } catch (error) {
    console.error("[PracticeTracker GET] Error:", error)
    return NextResponse.json({ error: "Failed to load student practice analytics." }, { status: 500 })
  }
}

// PATCH /api/admin/practice-tracker - Adjust (increase/decrease) a student's practice exam quota
export async function PATCH(req: Request) {
  try {
    const auth = await resolveCoachingOrgAdmin(req)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const { institute } = auth
    const body = await req.json()
    const studentId = String(body?.studentId || "").trim()

    if (!studentId || !mongoose.Types.ObjectId.isValid(studentId)) {
      return NextResponse.json({ error: "Valid student ID is required." }, { status: 400 })
    }

    const parsedMax = Math.max(0, Math.min(1000, Math.floor(Number(body?.maxPracticeExams))))
    if (Number.isNaN(parsedMax)) {
      return NextResponse.json({ error: "Valid quota number is required." }, { status: 400 })
    }

    const updated = (await User.findOneAndUpdate(
      {
        _id: new mongoose.Types.ObjectId(studentId),
        instituteId: institute._id,
        role: "student",
      },
      { $set: { maxPracticeExams: parsedMax } },
      { new: true }
    )
      .select("maxPracticeExams practiceExamsUsed")
      .lean()) as any

    if (!updated) {
      return NextResponse.json({ error: "Student not found in your organization." }, { status: 404 })
    }

    const used = Math.max(0, Number(updated.practiceExamsUsed) || 0)
    const maxAllowed = Math.max(0, Number(updated.maxPracticeExams) ?? parsedMax)

    return NextResponse.json({
      ok: true,
      studentId,
      maxPracticeExams: maxAllowed,
      practiceExamsUsed: used,
      remainingPracticeExams: Math.max(0, maxAllowed - used),
    })
  } catch (error) {
    console.error("[PracticeTracker PATCH] Error:", error)
    return NextResponse.json({ error: "Failed to update student quota." }, { status: 500 })
  }
}

