import { NextResponse } from "next/server"
import connectDB from "@/lib/mongodb"
import Attempt from "@/models/Attempt"
import { getSession } from "@/lib/auth"
import Exam from "@/models/Exam"
import User from "@/models/User"

import { assertTeamFeaturePermission } from "@/lib/teamAuth"
import { buildScopedExamQuery, isSuperAdminSession } from "@/lib/tenantScope"

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession(req)
    const canViewResult = session && (
      ["super_admin", "admin", "institute", "coaching_institute", "department", "team_member"].includes(session.role) ||
      Boolean(session.instituteId)
    )
    if (!canViewResult) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
    const teamCheck = await assertTeamFeaturePermission(session, "results")
    if (!teamCheck.ok) {
      return NextResponse.json({ error: teamCheck.error }, { status: teamCheck.status })
    }
    await connectDB()
    const { id } = await params
    const attempt = await Attempt.findById(id).lean()
    if (!attempt) return NextResponse.json({ error: "Not found" }, { status: 404 })
    if (!isSuperAdminSession(session)) {
      const exam = await Exam.findOne({
        _id: attempt.examId,
        ...buildScopedExamQuery(session),
      }).select("_id").lean()
      if (!exam) return NextResponse.json({ error: "Result does not belong to this organization or department." }, { status: 403 })
    }
    let studentPhone = (attempt as any).studentPhone || ""
    if (!studentPhone && attempt.studentEmail) {
      const studentDoc = (await User.findOne(
        { email: String(attempt.studentEmail).trim().toLowerCase() },
        "phone"
      ).lean()) as { phone?: string } | null
      studentPhone = studentDoc?.phone || ""
    }
    return NextResponse.json({ attempt: { ...attempt, studentPhone } })
  } catch (error) {
    console.error("[v0] Get attempt detail error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
