import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import connectDB from "@/lib/mongodb"
import Attempt from "@/models/Attempt"
import Exam from "@/models/Exam"
import Department from "@/models/Department"
import User from "@/models/User"
import { assertTeamFeaturePermission } from "@/lib/teamAuth"
import { buildScopedExamQuery, isSuperAdminSession } from "@/lib/tenantScope"
import { resolveResultsPagination } from "@/lib/resultExportHelpers"

const ATTEMPT_LIST_PROJECTION =
  "_id examId studentName studentEmail studentPhone rollNumber candidateType score maxScore percentage passed status startedAt submittedAt timeSpent proctoring.warnings proctoring.autoSubmitted isGraded"

// GET /api/admin/results
export async function GET(req: Request) {
  const session = await getSession(req)
  const canViewResults =
    session &&
    (["super_admin", "admin", "institute", "coaching_institute", "department", "team_member"].includes(session.role) ||
      Boolean(session.instituteId))
  if (!canViewResults) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  const teamCheck = await assertTeamFeaturePermission(session, "results")
  if (!teamCheck.ok) {
    return NextResponse.json({ error: teamCheck.error }, { status: teamCheck.status })
  }
  try {
    await connectDB()
    const { searchParams } = new URL(req.url)
    const examId = searchParams.get("examId")
    const departmentId = searchParams.get("departmentId")
    const candidateType = searchParams.get("candidateType")
    const { fetchAll, page, limit, skip } = resolveResultsPagination(searchParams)

    let query: any = { status: { $ne: "in-progress" } }
    if (candidateType === "public") {
      query.candidateType = "public"
    } else if (candidateType === "institute") {
      query.$or = [
        { candidateType: "institute" },
        { candidateType: { $exists: false } },
        { candidateType: null },
      ]
    }

    if (!isSuperAdminSession(session)) {
      const scopedExamQuery = buildScopedExamQuery(session, { filterDepartmentId: departmentId })
      if (examId) {
        const scopedExam = await Exam.findOne({ _id: examId, ...scopedExamQuery }, "_id").lean()
        if (!scopedExam) {
          return NextResponse.json(
            { error: "Exam does not belong to your authorized organization or department." },
            { status: 403 }
          )
        }
        query.examId = scopedExam._id
      } else {
        const scopedExams = await Exam.find(scopedExamQuery, "_id").lean()
        query.examId = { $in: scopedExams.map((e) => e._id) }
      }
    } else if (examId) {
      query.examId = examId
    } else if (departmentId) {
      const deptExams = await Exam.find({ departmentId }, "_id").lean()
      query.examId = { $in: deptExams.map((e) => e._id) }
    }

    const attemptCursor = Attempt.find(query)
      .select(ATTEMPT_LIST_PROJECTION)
      .sort({ submittedAt: -1, createdAt: -1 })
    if (!fetchAll) {
      attemptCursor.skip(skip).limit(limit)
    }

    const [attempts, total] = await Promise.all([
      attemptCursor.lean(),
      Attempt.countDocuments(query),
    ])

    const examIds = [...new Set(attempts.map((a) => a.examId?.toString()).filter(Boolean))]
    const studentEmails = [
      ...new Set(attempts.map((a) => String(a.studentEmail || "").trim().toLowerCase()).filter(Boolean)),
    ]
    const [exams, users] = await Promise.all([
      Exam.find({ _id: { $in: examIds } }, "title subject departmentId").lean(),
      studentEmails.length > 0
        ? User.find({ email: { $in: studentEmails } }, "email phone departmentId").lean()
        : Promise.resolve([]),
    ])

    const deptIds = [
      ...new Set(
        (exams as any[]).map((e) => (e.departmentId ? String(e.departmentId) : "")).filter(Boolean)
      ),
    ]
    const depts = deptIds.length > 0 ? await Department.find({ _id: { $in: deptIds } }, "name code").lean() : []
    const deptMap = Object.fromEntries(depts.map((d: any) => [String(d._id), d]))
    const examMap = Object.fromEntries(exams.map((e: any) => [e._id.toString(), e]))
    const phoneMap = Object.fromEntries(
      (users as any[]).map((u) => [String(u.email || "").toLowerCase(), u.phone || ""])
    )

    const enriched = attempts.map((a: any) => {
      const ex = examMap[a.examId?.toString()]
      const dId = ex?.departmentId ? String(ex.departmentId) : ""
      const dept = dId ? deptMap[dId] : null
      return {
        ...a,
        examId: a.examId.toString(),
        examTitle: ex?.title || "Unknown",
        examSubject: ex?.subject || "",
        departmentId: dId || undefined,
        departmentName: dept?.name || undefined,
        departmentCode: dept?.code || undefined,
        studentPhone: a.studentPhone || phoneMap[String(a.studentEmail || "").toLowerCase()] || "",
        isGraded: !!a.isGraded,
        candidateType: a.candidateType || "institute",
      }
    })

    return NextResponse.json({
      results: enriched,
      pagination: {
        page: fetchAll ? 1 : page,
        limit: fetchAll ? enriched.length : limit,
        total,
        pages: fetchAll ? 1 : Math.ceil(total / limit),
      },
    })
  } catch (error) {
    console.error("Results error:", error)
    return NextResponse.json({ error: "Failed to fetch results" }, { status: 500 })
  }
}
