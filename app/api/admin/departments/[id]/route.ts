import { NextResponse } from "next/server"
import mongoose from "mongoose"
import { getSession } from "@/lib/auth"
import connectDB from "@/lib/mongodb"
import Department from "@/models/Department"
import User from "@/models/User"
import Exam from "@/models/Exam"
import Attempt from "@/models/Attempt"
import { isCollegeAdminSession, isSuperAdminSession } from "@/lib/tenantScope"

// GET /api/admin/departments/[id] - Inspect a department's exams, students & recent results
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession(req)
    if (!session || (!isCollegeAdminSession(session) && !isSuperAdminSession(session))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 })
    }

    const { id } = await params
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Department not found" }, { status: 404 })
    }

    await connectDB()
    const dept = (await Department.findById(id).lean()) as any
    if (!dept) {
      return NextResponse.json({ error: "Department not found" }, { status: 404 })
    }

    if (!isSuperAdminSession(session) && String(dept.instituteId) !== String(session.instituteId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const [exams, students] = await Promise.all([
      Exam.find(
        { instituteId: dept.instituteId, departmentId: dept._id },
        "title subject class duration totalMarks status createdAt sections.name examType"
      )
        .sort({ createdAt: -1 })
        .lean(),
      User.find(
        { role: "student", instituteId: dept.instituteId, departmentId: dept._id },
        "name email rollNumber phone batch status isActive createdAt"
      )
        .sort({ createdAt: -1 })
        .lean(),
    ])

    const examIds = exams.map((e: any) => e._id)
    const attempts =
      examIds.length > 0
        ? await Attempt.find({ examId: { $in: examIds }, status: { $ne: "in-progress" } })
            .select("examId studentName studentEmail rollNumber score totalMarks percentage status submittedAt")
            .sort({ submittedAt: -1 })
            .limit(50)
            .lean()
        : []

    const examMap = Object.fromEntries(exams.map((e: any) => [String(e._id), e]))
    const attemptCountMap = new Map<string, number>()
    for (const a of attempts as any[]) {
      const k = String(a.examId)
      attemptCountMap.set(k, (attemptCountMap.get(k) || 0) + 1)
    }

    return NextResponse.json({
      department: {
        ...dept,
        _id: String(dept._id),
        instituteId: String(dept.instituteId),
      },
      exams: exams.map((e: any) => ({
        ...e,
        _id: String(e._id),
        attemptCount: attemptCountMap.get(String(e._id)) || 0,
      })),
      students: students.map((s: any) => ({
        ...s,
        _id: String(s._id),
      })),
      results: attempts.map((a: any) => ({
        ...a,
        _id: String(a._id),
        examId: String(a.examId),
        examTitle: examMap[String(a.examId)]?.title || "Exam",
      })),
    })
  } catch (error: any) {
    console.error("Get department details error:", error)
    return NextResponse.json({ error: error?.message || "Failed to load department" }, { status: 500 })
  }
}

// PUT /api/admin/departments/[id] - Update department details, status, limits, or coordinator credentials
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession(req)
    if (!session || (!isCollegeAdminSession(session) && !isSuperAdminSession(session))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 })
    }

    const { id } = await params
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Department not found" }, { status: 404 })
    }

    await connectDB()
    const dept = await Department.findById(id)
    if (!dept) {
      return NextResponse.json({ error: "Department not found" }, { status: 404 })
    }

    if (!isSuperAdminSession(session) && String(dept.instituteId) !== String(session.instituteId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const body = await req.json()
    if (body.name !== undefined && String(body.name).trim()) {
      dept.name = String(body.name).trim()
    }

    if (body.code !== undefined && String(body.code).trim()) {
      const cleanCode = String(body.code).trim().toUpperCase()
      if (cleanCode !== dept.code) {
        const dup = await Department.findOne({
          instituteId: dept.instituteId,
          code: cleanCode,
          _id: { $ne: dept._id },
        }).lean()
        if (dup) {
          return NextResponse.json(
            { error: `Department code "${cleanCode}" already exists in this college.` },
            { status: 409 }
          )
        }
        dept.code = cleanCode
      }
    }

    if (body.description !== undefined) dept.description = String(body.description || "").trim()
    if (body.hodName !== undefined && String(body.hodName).trim()) {
      dept.hodName = String(body.hodName).trim()
    }
    if (body.status === "active" || body.status === "suspended") {
      dept.status = body.status
    }

    if (body.limits) {
      dept.limits = {
        maxStudents:
          body.limits.maxStudents !== undefined && body.limits.maxStudents !== "" && Number(body.limits.maxStudents) > 0
            ? Number(body.limits.maxStudents)
            : undefined,
        maxExams:
          body.limits.maxExams !== undefined && body.limits.maxExams !== "" && Number(body.limits.maxExams) > 0
            ? Number(body.limits.maxExams)
            : undefined,
      }
    }

    const coordUser = await User.findOne({
      $or: [
        ...(dept.adminUserId ? [{ _id: dept.adminUserId }] : []),
        { departmentId: dept._id, role: "department" },
      ],
    })

    if (body.email !== undefined && String(body.email).trim()) {
      const cleanEmail = String(body.email).trim().toLowerCase()
      if (cleanEmail !== dept.hodEmail) {
        const emailOwner = await User.findOne({
          email: cleanEmail,
          ...(coordUser ? { _id: { $ne: coordUser._id } } : {}),
        }).lean()
        if (emailOwner) {
          return NextResponse.json(
            { error: `Email "${cleanEmail}" is already registered to another user.` },
            { status: 409 }
          )
        }
        dept.hodEmail = cleanEmail
        if (coordUser) coordUser.email = cleanEmail
      }
    }

    if (body.password && typeof body.password === "string" && body.password.trim().length >= 6) {
      const nextPass = body.password.trim()
      dept.hodPassword = nextPass
      if (coordUser) coordUser.password = nextPass
    }

    if (coordUser) {
      if (dept.hodName) coordUser.name = dept.hodName
      await coordUser.save()
    }

    await dept.save()

    return NextResponse.json({
      ok: true,
      message: "Department updated successfully.",
      department: {
        ...dept.toObject(),
        _id: String(dept._id),
        instituteId: String(dept.instituteId),
      },
    })
  } catch (error: any) {
    console.error("Update department error:", error)
    return NextResponse.json({ error: error?.message || "Failed to update department" }, { status: 500 })
  }
}

// DELETE /api/admin/departments/[id] - Delete department and its scoped records
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession(req)
    if (!session || (!isCollegeAdminSession(session) && !isSuperAdminSession(session))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 })
    }

    const { id } = await params
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Department not found" }, { status: 404 })
    }

    await connectDB()
    const dept = await Department.findById(id)
    if (!dept) {
      return NextResponse.json({ error: "Department not found" }, { status: 404 })
    }

    if (!isSuperAdminSession(session) && String(dept.instituteId) !== String(session.instituteId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const deptExams = await Exam.find({ instituteId: dept.instituteId, departmentId: dept._id }, "_id").lean()
    const examIds = deptExams.map((e: any) => e._id)

    if (examIds.length > 0) {
      await Attempt.deleteMany({ examId: { $in: examIds } })
      await Exam.deleteMany({ _id: { $in: examIds } })
    }

    await User.deleteMany({
      $or: [
        { departmentId: dept._id },
        ...(dept.adminUserId ? [{ _id: dept.adminUserId }] : []),
      ],
    })

    await Department.findByIdAndDelete(id)

    return NextResponse.json({
      ok: true,
      message: "Department and all associated exams, attempts, and users deleted successfully.",
    })
  } catch (error: any) {
    console.error("Delete department error:", error)
    return NextResponse.json({ error: error?.message || "Failed to delete department" }, { status: 500 })
  }
}

