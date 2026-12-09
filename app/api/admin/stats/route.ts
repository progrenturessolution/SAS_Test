import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import connectDB from "@/lib/mongodb"
import Exam from "@/models/Exam"
import Attempt from "@/models/Attempt"
import Institute from "@/models/Institute"
import Department from "@/models/Department"
import User from "@/models/User"
import { resolveTeamMemberActor } from "@/lib/teamAuth"
import {
  buildScopedExamQuery,
  buildScopedStudentQuery,
  isDepartmentSession,
  isSuperAdminSession,
  isTeamMemberSession,
  normalizeOrganizationType,
} from "@/lib/tenantScope"
import { getDepartmentExamQuotaUsage, getInstituteExamQuotaUsage } from "@/lib/examQuota"

// GET /api/admin/stats
export async function GET(req: Request) {
  const session = await getSession(req)
  const canViewStats =
    session &&
    (["super_admin", "admin", "institute", "coaching_institute", "department", "team_member"].includes(session.role) ||
      Boolean(session.instituteId))
  if (!canViewStats) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  try {
    await connectDB()
    let teamCanReadAspirants = true
    if (isTeamMemberSession(session)) {
      const actor = await resolveTeamMemberActor(session)
      if (!actor.ok) {
        return NextResponse.json({ error: actor.error }, { status: actor.status })
      }
      teamCanReadAspirants = Boolean(actor.teamPermissions?.aspirantsAccess)
    }

    const thisMonth = new Date()
    thisMonth.setDate(1)
    thisMonth.setHours(0, 0, 0, 0)

    // Case 1: Super Admin (Platform Admin)
    if (isSuperAdminSession(session)) {
      const [
        totalInstitutes,
        activeInstitutes,
        totalExams,
        activeExams,
        totalAttempts,
        distinctEmails,
        examsThisMonth,
      ] = await Promise.all([
        Institute.countDocuments(),
        Institute.countDocuments({ status: "active" }),
        Exam.countDocuments({ isStudentPractice: { $ne: true } }),
        Exam.countDocuments({ status: "active", isStudentPractice: { $ne: true } }),
        Attempt.countDocuments(),
        Attempt.distinct("studentEmail"),
        Exam.countDocuments({ createdAt: { $gte: thisMonth }, isStudentPractice: { $ne: true } }),
      ])

      return NextResponse.json({
        isSuperAdmin: true,
        totalInstitutes,
        activeInstitutes,
        totalExams,
        activeExams,
        totalAttempts,
        studentsEnrolled: distinctEmails.length,
        examsThisMonth,
      })
    }

    // Case 2: Coaching Institute / Organization Team Member / College Admin / Department Coordinator
    const isDept = isDepartmentSession(session)
    const isTeamMember = isTeamMemberSession(session)
    const examScopeQuery = buildScopedExamQuery(session)
    const studentScopeQuery = buildScopedStudentQuery(session)

    const [instituteDoc, accessibleExams, enrolledUsersCount, departmentDoc, orgQuotaUsage, deptQuotaUsed] = await Promise.all([
      session.instituteId
        ? Institute.findById(session.instituteId)
            .select("name code status validUntil limits organizationType adminUserId")
            .lean()
        : Promise.resolve(null),
      Exam.aggregate([
        { $match: examScopeQuery },
        {
          $project: {
            status: 1,
            createdAt: 1,
            departmentId: 1,
            qCount: {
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
      ]),
      teamCanReadAspirants ? User.countDocuments(studentScopeQuery) : Promise.resolve(0),
      isDept && session.departmentId
        ? Department.findById(session.departmentId).select("name code status limits").lean()
        : Promise.resolve(null),
      session.instituteId
        ? getInstituteExamQuotaUsage(String(session.instituteId))
        : Promise.resolve(null),
      isDept && session.instituteId && session.departmentId
        ? getDepartmentExamQuotaUsage(String(session.instituteId), String(session.departmentId))
        : Promise.resolve(null),
    ])

    const institute: any = instituteDoc
    const organizationType = normalizeOrganizationType(institute?.organizationType || session.organizationType)
    const isCollegeAdmin = organizationType === "college" && !isDept

    const examIds = accessibleExams.map((ex: any) => ex._id)
    const totalExams = accessibleExams.length
    const activeExams = accessibleExams.filter((e: any) => e.status === "active").length

    const totalQuestions = accessibleExams.reduce(
      (sum: number, exam: any) => sum + (Number(exam.qCount) || 0),
      0
    )

    const examsThisMonth = accessibleExams.filter(
      (e: any) => e.createdAt && new Date(e.createdAt) >= thisMonth
    ).length

    let distinctStudents = 0
    let attemptsCount = 0
    let studentsThisMonth = 0

    if (examIds.length > 0) {
      const [emails, count, monthEmails] = await Promise.all([
        Attempt.distinct("studentEmail", { examId: { $in: examIds } }),
        Attempt.countDocuments({ examId: { $in: examIds } }),
        Attempt.distinct("studentEmail", { examId: { $in: examIds }, startedAt: { $gte: thisMonth } }),
      ])
      distinctStudents = emails.length
      attemptsCount = count
      studentsThisMonth = monthEmails.length
    }

    let totalDepartments = 0
    let activeDepartments = 0
    if (isCollegeAdmin && session.instituteId) {
      const [dTotal, dActive] = await Promise.all([
        Department.countDocuments({ instituteId: session.instituteId }),
        Department.countDocuments({ instituteId: session.instituteId, status: "active" }),
      ])
      totalDepartments = dTotal
      activeDepartments = dActive
    }

    return NextResponse.json({
      isSuperAdmin: false,
      organizationType,
      isCollegeAdmin,
      isDepartment: isDept,
      isTeamMember,
      department: departmentDoc
        ? {
            id: String((departmentDoc as any)._id),
            name: (departmentDoc as any).name,
            code: (departmentDoc as any).code,
            status: (departmentDoc as any).status,
          }
        : isDept && session.departmentId
        ? {
            id: session.departmentId,
            name: session.departmentName,
            code: session.departmentCode,
          }
        : null,
      institute: institute
        ? {
            id: institute._id,
            name: institute.name,
            code: institute.code,
            organizationType,
            status: institute.status,
            validUntil: institute.validUntil ? new Date(institute.validUntil).toISOString() : null,
            maxStudents: institute.limits?.maxStudents ?? 100,
            maxExams: institute.limits?.maxExams ?? 20,
            maxDepartments: institute.limits?.maxDepartments ?? 10,
            features: institute.limits?.features,
          }
        : null,
      totalDepartments,
      activeDepartments,
      totalExams,
      activeExams,
      examQuotaUsed: isDept && deptQuotaUsed !== null ? deptQuotaUsed : (orgQuotaUsage?.totalQuotaUsed ?? totalExams),
      studentPracticeQuotaUsed: orgQuotaUsage?.studentPracticeQuotaUsed ?? 0,
      totalQuestions,
      studentsEnrolled: enrolledUsersCount,
      distinctExamParticipants: distinctStudents,
      registeredStudentsCount: enrolledUsersCount,
      totalAttempts: attemptsCount,
      examsThisMonth,
      studentsThisMonth,
    })
  } catch (error) {
    console.error("Stats error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
