import { NextResponse } from "next/server"
import mongoose from "mongoose"
import { getSession } from "@/lib/auth"
import connectDB from "@/lib/mongodb"
import Exam from "@/models/Exam"
import Department from "@/models/Department"
import User from "@/models/User"
import { getExamStartDateTime, getExamEndDateTime } from "@/lib/examSchedule"
import { resolveExamMarksMetadata } from "@/lib/examEditHelper"
import { assertTeamCanAccessExamType, resolveTeamMemberActor } from "@/lib/teamAuth"
import { formatDateDDMMYYYY } from "@/lib/utils"
import {
  buildScopedExamQuery,
  canManageExamsSession,
  extractEntranceSubjectsFromExamPayload,
  isDepartmentSession,
  isOrganizationAdminSession,
  isTeamMemberSession,
  normalizeOrganizationType,
} from "@/lib/tenantScope"
import { checkOrganizationExamQuota } from "@/lib/examQuota"
import { invalidateAllExamCaches } from "@/lib/serverExamCache"

// GET /api/exams
export async function GET(req: Request) {
  try {
    await connectDB()
    const session = await getSession(req)
    if (isTeamMemberSession(session)) {
      const actor = await resolveTeamMemberActor(session)
      if (!actor.ok) {
        return NextResponse.json({ error: actor.error }, { status: actor.status })
      }
    }

    const { searchParams } = new URL(req.url)
    const status = searchParams.get("status")
    const departmentFilter = searchParams.get("departmentId")
    const creatorFilter = searchParams.get("createdBy")

    let query: any = status
      ? { status, isStudentPractice: { $ne: true } }
      : { isStudentPractice: { $ne: true } }
    if (session && (isOrganizationAdminSession(session) || session.role === "super_admin" || session.role === "admin")) {
      const scoped = buildScopedExamQuery(session, {
        filterDepartmentId: departmentFilter,
        filterCreatorId: creatorFilter,
      })
      query = Object.keys(scoped).length > 0 ? { ...query, ...scoped } : query
    }

    const exams = (await Exam.find(
      query,
      "title examType subject class duration totalMarks passMarks status createdAt createdBy createdByName createdByRole departmentId proctoring.enabled proctoring.maxWarnings settings.showResults settings.resultsPublished settings.startDate settings.startTime settings.endDate settings.endTime sections.name sections.title sections.questions._id sections.questions.title"
    )
      .sort({ createdAt: -1 })
      .lean()) as any[]

    const deptIds = Array.from(new Set(exams.map((e) => (e.departmentId ? String(e.departmentId) : "")).filter(Boolean)))
    const creatorIds = Array.from(
      new Set(
        exams
          .map((e) => (e.createdBy ? String(e.createdBy) : ""))
          .filter((id) => mongoose.Types.ObjectId.isValid(id))
      )
    )

    const [deptDocs, creatorDocs] = await Promise.all([
      deptIds.length > 0 ? Department.find({ _id: { $in: deptIds } }, "name code").lean() : Promise.resolve([]),
      creatorIds.length > 0 ? User.find({ _id: { $in: creatorIds } }, "name role designation").lean() : Promise.resolve([]),
    ])
    const deptMap = Object.fromEntries(deptDocs.map((d: any) => [String(d._id), d]))
    const creatorMap = Object.fromEntries(creatorDocs.map((u: any) => [String(u._id), u]))

    return NextResponse.json({
      exams: exams.map((e) => {
        const dId = e.departmentId ? String(e.departmentId) : ""
        const dept = dId ? deptMap[dId] : null
        const creator = e.createdBy ? creatorMap[String(e.createdBy)] : null
        return {
          ...e,
          createdByName: e.createdByName || creator?.name || undefined,
          createdByRole: e.createdByRole || creator?.role || undefined,
          departmentId: dId || undefined,
          departmentName: dept?.name || undefined,
          departmentCode: dept?.code || undefined,
        }
      }),
    })
  } catch (error) {
    console.error("Get exams error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

// POST /api/exams
export async function POST(req: Request) {
  const session = await getSession(req)
  if (!session || (!isTeamMemberSession(session) && !canManageExamsSession(session))) {
    return NextResponse.json(
      {
        error:
          session && normalizeOrganizationType(session.organizationType) === "college" && !isDepartmentSession(session)
            ? "Exams must be created inside a Department login."
            : "Unauthorized",
      },
      { status: session ? 403 : 401 }
    )
  }
  try {
    await connectDB()
    const body = await req.json()
    const teamAccess = await assertTeamCanAccessExamType(
      session,
      body?.examType,
      extractEntranceSubjectsFromExamPayload(body)
    )
    if (!teamAccess.ok) {
      return NextResponse.json({ error: teamAccess.error }, { status: teamAccess.status })
    }

    // Institute Limit Enforcement
    let targetInstituteId = session.instituteId
    if (!targetInstituteId && session.role === "institute") {
      const User = (await import("@/models/User")).default
      const u = await User.findById(session.id).select("instituteId").lean()
      if (u?.instituteId) targetInstituteId = String(u.instituteId)
    }

    if (targetInstituteId) {
      const Institute = (await import("@/models/Institute")).default
      const institute = await Institute.findById(targetInstituteId).lean()
      if (!institute) {
        return NextResponse.json(
          { error: "Institute access could not be verified. Please sign in again." },
          { status: 403 }
        )
      }
      const isExpired = Boolean(
        institute.validUntil && new Date(institute.validUntil).getTime() < Date.now()
      )
      if (institute.status === "suspended" || institute.status === "expired" || isExpired) {
        let errorMsg = `Your coaching institute account is ${institute.status === "suspended" ? "deactivated" : institute.status}. You cannot create new exams.`
        if (isExpired) {
          const expDate = formatDateDDMMYYYY(institute.validUntil)
          errorMsg = `Your organization subscription expired on ${expDate}. You cannot create new exams. Please contact administrator to renew.`
        }
        return NextResponse.json(
          { error: errorMsg },
          { status: 403 }
        )
      }
      const isCollegeOrg = normalizeOrganizationType((institute as any).organizationType) === "college"
      const examType = String(body.examType || "CUSTOM").trim().toUpperCase()
      const allowedExamTypes = Array.isArray(institute.limits?.examTypes)
        ? institute.limits.examTypes.map((type) => String(type).trim().toUpperCase())
        : ["NEET", "JEE_MAIN", "JEE_ADVANCED", "MHT_CET", "MHT_CET_PCB", "CBSE_BOARD", "CUSTOM", "EXAM", "COMPETITIVE", "OTHER", "OTHER_EXAMS"]

      const isCompetitive = ["NEET", "JEE_MAIN", "JEE_ADVANCED", "MHT_CET", "MHT_CET_PCB", "CBSE_BOARD", "COMPETITIVE"].includes(examType)
      const isStandardExam = ["CUSTOM", "EXAM", "DEPARTMENTAL"].includes(examType)
      const isOtherExam = ["OTHER", "OTHER_EXAMS"].includes(examType)

      const hasCompAccess =
        !isCollegeOrg &&
        allowedExamTypes.some((t) =>
          ["COMPETITIVE", "NEET", "JEE_MAIN", "JEE_ADVANCED", "MHT_CET", "MHT_CET_PCB", "CBSE_BOARD"].includes(t)
        ) &&
        institute.limits?.features?.neetJeeGenerator !== false
      const hasExamAccess = true
      const hasOtherAccess = !isCollegeOrg && allowedExamTypes.some((t) => ["OTHER", "OTHER_EXAMS"].includes(t))

      if (isCompetitive && !hasCompAccess) {
        return NextResponse.json(
          { error: "Your organization does not have permission to create Entrance/Competitive Tests." },
          { status: 403 }
        )
      }
      if (isStandardExam && !hasExamAccess) {
        return NextResponse.json(
          { error: "Your organization does not have permission to create standard Exams." },
          { status: 403 }
        )
      }
      if (isOtherExam && !hasOtherAccess) {
        return NextResponse.json(
          { error: "Your organization does not have permission to create Other Exams." },
          { status: 403 }
        )
      }
      body.examType = examType

      if (isDepartmentSession(session) && session.departmentId) {
        const deptDoc: any = await Department.findById(session.departmentId).select("status limits instituteId").lean()
        if (!deptDoc || String(deptDoc.instituteId) !== String(targetInstituteId)) {
          return NextResponse.json({ error: "Department account not found." }, { status: 403 })
        }
        if (deptDoc.status === "suspended") {
          return NextResponse.json({ error: "Your department is currently suspended." }, { status: 403 })
        }
      }

      const quotaCheck = await checkOrganizationExamQuota({
        instituteId: String(targetInstituteId),
        departmentId: isDepartmentSession(session) ? session.departmentId : undefined,
      })
      if (!quotaCheck.ok) {
        return NextResponse.json(
          { error: quotaCheck.error || "Exam quota limit reached." },
          { status: quotaCheck.status }
        )
      }
    }
    if (session.instituteId) {
      const Institute = (await import("@/models/Institute")).default
      const institute = await Institute.findById(session.instituteId).select("limits").lean()
      if (body.settings?.proctoring?.aiProctoring && !institute?.limits?.features?.aiProctoring) {
        return NextResponse.json(
          { error: "AI Proctoring is not enabled for this institute." },
          { status: 403 }
        )
      }
    }

    // Properly handle nested settings with Date conversion
    const examData = { ...body }
    if (examData.settings) {
      examData.settings = { ...examData.settings }
      if (examData.settings.startDate) {
        examData.settings.startDate = getExamStartDateTime(examData.settings) || new Date(examData.settings.startDate)
      }
      if (examData.settings.endDate) {
        examData.settings.endDate = getExamEndDateTime(examData.settings) || new Date(examData.settings.endDate)
      }
    }

    const resolvedMarks = resolveExamMarksMetadata({
      totalMarks: examData.totalMarks,
      passMarks: examData.passMarks,
      passingPercentage: examData.passingPercentage,
      sections: examData.sections,
    })
    examData.totalMarks = resolvedMarks.totalMarks
    examData.passMarks = resolvedMarks.passMarks

    if (!examData.instructions || !Array.isArray(examData.instructions) || examData.instructions.length === 0) {
      examData.instructions = [
        "Read all questions carefully before answering.",
        "Do not switch tabs or exit the exam screen during the test.",
        "Ensure you have completed all required questions before finishing the exam.",
      ]
    }

    // Normalize sections & questions canonically for storage while preserving all fields safely
    if (Array.isArray(examData.sections)) {
      const { normalizeStoredQuestion, toExamQuestionPayload } = await import("@/lib/ai/canonicalSchema")
      examData.sections = examData.sections.map((sec: any) => ({
        ...sec,
        questions: Array.isArray(sec.questions)
          ? sec.questions.map((q: any, qIdx: number) => ({
            ...q,
            ...toExamQuestionPayload(normalizeStoredQuestion(q, qIdx)),
          }))
          : [],
      }))
    }

    delete examData.departmentId
    delete examData.createdBy
    delete examData.createdByName
    delete examData.createdByRole
    delete examData.quotaConsumed
    delete examData.editCount
    delete examData.aiRegeneratedEditCount
    delete examData.isStudentPractice
    delete examData.studentOwnerId
    const exam = await Exam.create({
      ...examData,
      quotaConsumed: 1,
      editCount: 0,
      aiRegeneratedEditCount: 0,
      createdBy: session.id,
      createdByName: teamAccess.actorName || session.name,
      createdByRole: teamAccess.actorRole || session.role,
      instituteId: targetInstituteId || undefined,
      departmentId: isDepartmentSession(session) ? session.departmentId : undefined,
    })
    return NextResponse.json({ exam }, { status: 201 })
  } catch (error) {
    console.error("Create exam error detail:", error)
    if (error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

// DELETE /api/exams - bulk delete exams strictly within the caller's tenant scope
export async function DELETE(req: Request) {
  const session = await getSession(req)
  if (!session || (!isTeamMemberSession(session) && !canManageExamsSession(session))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    await connectDB()
    const body = await req.json().catch(() => ({}))
    if (body?.confirm !== "DELETE") {
      return NextResponse.json(
        { error: "Confirmation required. Send { confirm: \"DELETE\" } to delete all exams." },
        { status: 400 }
      )
    }

    if (isTeamMemberSession(session)) {
      const actor = await resolveTeamMemberActor(session)
      if (!actor.ok) {
        return NextResponse.json({ error: actor.error }, { status: actor.status })
      }
    }

    const query = buildScopedExamQuery(session)
    const result = await Exam.deleteMany(query)
    invalidateAllExamCaches()

    return NextResponse.json({
      deletedCount: result.deletedCount || 0,
      message: `Deleted ${result.deletedCount || 0} exam(s).`,
    })
  } catch (error) {
    console.error("Bulk delete exams error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
