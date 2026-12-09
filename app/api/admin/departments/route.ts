import { NextResponse } from "next/server"
import mongoose from "mongoose"
import { getSession } from "@/lib/auth"
import connectDB from "@/lib/mongodb"
import Institute from "@/models/Institute"
import Department from "@/models/Department"
import User from "@/models/User"
import Exam from "@/models/Exam"
import Attempt from "@/models/Attempt"
import { isCollegeAdminSession, isSuperAdminSession } from "@/lib/tenantScope"
import { getInstituteExamQuotaUsage } from "@/lib/examQuota"

// GET /api/admin/departments - List all departments for the College
export async function GET(req: Request) {
  try {
    const session = await getSession(req)
    if (!session || (!isCollegeAdminSession(session) && !isSuperAdminSession(session))) {
      return NextResponse.json(
        { error: "Unauthorized. Only College Administrators can manage departments." },
        { status: 403 }
      )
    }

    await connectDB()

    const { searchParams } = new URL(req.url)
    const targetInstituteId = isSuperAdminSession(session)
      ? searchParams.get("instituteId") || session.instituteId
      : session.instituteId

    if (!targetInstituteId || !mongoose.Types.ObjectId.isValid(targetInstituteId)) {
      return NextResponse.json({ error: "College organization ID is required." }, { status: 400 })
    }

    const institute = (await Institute.findById(targetInstituteId)
      .select("name code organizationType limits status validUntil")
      .lean()) as any
    if (!institute) {
      return NextResponse.json({ error: "College organization not found." }, { status: 404 })
    }

    const instObjId = new mongoose.Types.ObjectId(targetInstituteId)

    const [departments, examDocs, studentCounts] = await Promise.all([
      Department.find({ instituteId: instObjId }).sort({ createdAt: -1 }).lean(),
      Exam.find({ instituteId: instObjId, departmentId: { $ne: null } }, "_id departmentId status").lean(),
      User.aggregate<{ _id: unknown; count: number }>([
        { $match: { role: "student", instituteId: instObjId, departmentId: { $ne: null } } },
        { $group: { _id: "$departmentId", count: { $sum: 1 } } },
      ]),
    ])

    const allDeptExamIds = examDocs.map((e: any) => e._id)
    const attemptCounts =
      allDeptExamIds.length > 0
        ? await Attempt.aggregate<{ _id: unknown; count: number }>([
            { $match: { examId: { $in: allDeptExamIds } } },
            { $group: { _id: "$examId", count: { $sum: 1 } } },
          ])
        : []

    const attemptsByExamId = new Map<string, number>()
    for (const row of attemptCounts) {
      if (row._id) attemptsByExamId.set(String(row._id), row.count)
    }

    const studentCountByDept = new Map<string, number>()
    for (const row of studentCounts) {
      if (row._id) studentCountByDept.set(String(row._id), row.count)
    }

    const examStatsByDept = new Map<string, { total: number; active: number; attempts: number }>()
    for (const ex of examDocs as any[]) {
      const deptKey = ex.departmentId ? String(ex.departmentId) : ""
      if (!deptKey) continue
      const current = examStatsByDept.get(deptKey) || { total: 0, active: 0, attempts: 0 }
      current.total += 1
      if (ex.status === "active") current.active += 1
      current.attempts += attemptsByExamId.get(String(ex._id)) || 0
      examStatsByDept.set(deptKey, current)
    }

    const [totalCollegeStudents, quotaUsage] = await Promise.all([
      User.countDocuments({ role: "student", instituteId: instObjId }),
      getInstituteExamQuotaUsage(String(instObjId)),
    ])
    const totalCollegeExams = quotaUsage.totalQuotaUsed

    return NextResponse.json({
      college: {
        id: String(institute._id),
        name: institute.name,
        code: institute.code,
        maxDepartments: Number(institute.limits?.maxDepartments ?? 10),
        maxStudents: Number(institute.limits?.maxStudents ?? 100),
        maxExams: Number(institute.limits?.maxExams ?? 20),
        totalStudents: totalCollegeStudents,
        totalExams: totalCollegeExams,
      },
      departments: departments.map((dept: any) => {
        const key = String(dept._id)
        const exStat = examStatsByDept.get(key) || { total: 0, active: 0, attempts: 0 }
        return {
          ...dept,
          _id: key,
          instituteId: String(dept.instituteId),
          adminUserId: dept.adminUserId ? String(dept.adminUserId) : undefined,
          usage: {
            studentsEnrolled: studentCountByDept.get(key) || 0,
            examsCreated: exStat.total,
            activeExams: exStat.active,
            totalAttempts: exStat.attempts,
          },
        }
      }),
    })
  } catch (error: any) {
    console.error("Fetch departments error:", error)
    return NextResponse.json({ error: error?.message || "Failed to fetch departments" }, { status: 500 })
  }
}

// POST /api/admin/departments - Create a new department + Department login credentials
export async function POST(req: Request) {
  try {
    const session = await getSession(req)
    if (!session || (!isCollegeAdminSession(session) && !isSuperAdminSession(session))) {
      return NextResponse.json(
        { error: "Unauthorized. Only College Administrators can create departments." },
        { status: 403 }
      )
    }

    const body = await req.json()
    const {
      name,
      code,
      description = "",
      hodName = "",
      email,
      password,
      maxStudents,
      maxExams,
      instituteId: bodyInstituteId,
    } = body || {}

    const targetInstituteId = isSuperAdminSession(session)
      ? bodyInstituteId || session.instituteId
      : session.instituteId

    if (!targetInstituteId || !mongoose.Types.ObjectId.isValid(targetInstituteId)) {
      return NextResponse.json({ error: "College ID is required." }, { status: 400 })
    }

    const cleanName = String(name || "").trim()
    const cleanCode = String(code || "").trim().toUpperCase()
    const cleanEmail = String(email || "").trim().toLowerCase()
    const cleanPassword = String(password || "").trim()
    const cleanHodName = String(hodName || `${cleanName} Coordinator`).trim()

    if (!cleanName || !cleanCode || !cleanEmail || !cleanPassword) {
      return NextResponse.json(
        { error: "Department name, code, coordinator email, and password are required." },
        { status: 400 }
      )
    }

    if (cleanPassword.length < 6) {
      return NextResponse.json(
        { error: "Department password must be at least 6 characters long." },
        { status: 400 }
      )
    }

    await connectDB()

    const institute = (await Institute.findById(targetInstituteId)
      .select("name organizationType limits status validUntil")
      .lean()) as any
    if (!institute) {
      return NextResponse.json({ error: "College not found." }, { status: 404 })
    }

    if (institute.status !== "active") {
      return NextResponse.json({ error: "College account is not active." }, { status: 403 })
    }

    if (institute.organizationType !== "college") {
      return NextResponse.json(
        { error: "Departments can only be created under a College organization." },
        { status: 400 }
      )
    }

    const maxDepartments = Number(institute.limits?.maxDepartments ?? 10)
    const existingDeptCount = await Department.countDocuments({ instituteId: targetInstituteId })
    if (existingDeptCount >= maxDepartments) {
      return NextResponse.json(
        {
          error: `Department limit reached (${existingDeptCount}/${maxDepartments}). Contact platform admin to increase your limit.`,
        },
        { status: 403 }
      )
    }

    const dupCode = await Department.findOne({ instituteId: targetInstituteId, code: cleanCode }).lean()
    if (dupCode) {
      return NextResponse.json(
        { error: `Department code "${cleanCode}" already exists in this college.` },
        { status: 409 }
      )
    }

    const existingUser = await User.findOne({ email: cleanEmail }).lean()
    if (existingUser) {
      return NextResponse.json(
        { error: `Email "${cleanEmail}" is already registered to another account.` },
        { status: 409 }
      )
    }

    const parsedMaxStudents =
      maxStudents !== undefined && maxStudents !== "" && Number(maxStudents) > 0
        ? Number(maxStudents)
        : undefined
    const parsedMaxExams =
      maxExams !== undefined && maxExams !== "" && Number(maxExams) > 0
        ? Number(maxExams)
        : undefined

    const dept = await Department.create({
      name: cleanName,
      code: cleanCode,
      description: String(description || "").trim(),
      instituteId: targetInstituteId,
      hodName: cleanHodName,
      hodEmail: cleanEmail,
      hodPassword: cleanPassword,
      status: "active",
      limits: {
        ...(parsedMaxStudents ? { maxStudents: parsedMaxStudents } : {}),
        ...(parsedMaxExams ? { maxExams: parsedMaxExams } : {}),
      },
    })

    const deptAdminUser = await User.create({
      name: cleanHodName,
      email: cleanEmail,
      password: cleanPassword,
      role: "department",
      instituteId: targetInstituteId,
      departmentId: dept._id,
    })

    dept.adminUserId = deptAdminUser._id
    await dept.save()

    return NextResponse.json(
      {
        ok: true,
        message: "Department created successfully with dedicated login credentials!",
        department: {
          ...dept.toObject(),
          _id: String(dept._id),
          instituteId: String(dept.instituteId),
          adminUserId: String(deptAdminUser._id),
          usage: {
            studentsEnrolled: 0,
            examsCreated: 0,
            activeExams: 0,
            totalAttempts: 0,
          },
        },
      },
      { status: 201 }
    )
  } catch (error: any) {
    console.error("Create department error:", error)
    return NextResponse.json({ error: error?.message || "Failed to create department" }, { status: 500 })
  }
}

