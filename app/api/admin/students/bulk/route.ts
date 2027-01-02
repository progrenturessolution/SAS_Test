import { NextResponse } from "next/server"
import bcrypt from "bcryptjs"
import { getSession } from "@/lib/auth"
import connectDB from "@/lib/mongodb"
import Institute from "@/models/Institute"
import Department from "@/models/Department"
import User from "@/models/User"
import { assertTeamFeaturePermission } from "@/lib/teamAuth"
import { isDepartmentSession, normalizeOrganizationType } from "@/lib/tenantScope"

interface RawBulkStudentRow {
  rowNumber?: number
  name?: unknown
  email?: unknown
  rollNumber?: unknown
  password?: unknown
  phone?: unknown
  parentPhone?: unknown
  batch?: unknown
  totalFees?: unknown
  completedFees?: unknown
  maxPracticeExams?: unknown
}

interface ValidatedBulkStudent {
  rowNumber: number
  name: string
  email: string
  rollNumber: string
  password: string
  phone: string
  parentPhone: string
  batch: string
  totalFees: number
  completedFees: number
  pendingFees: number
  maxPracticeExams: number
}

interface SkippedBulkRow {
  rowNumber: number
  name: string
  email: string
  rollNumber: string
  reason: string
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// POST /api/admin/students/bulk - Bulk register aspirants from Excel/CSV rows
export async function POST(req: Request) {
  const session = await getSession(req)
  const canManage =
    session &&
    (["super_admin", "admin", "institute", "coaching_institute", "department", "team_member"].includes(session.role) ||
      Boolean(session.instituteId))
  if (!canManage) {
    return NextResponse.json({ error: "Only an organization or department coordinator can add students." }, { status: 403 })
  }
  const teamCheck = await assertTeamFeaturePermission(session, "aspirants")
  if (!teamCheck.ok) {
    return NextResponse.json({ error: teamCheck.error }, { status: teamCheck.status })
  }

  try {
    const body = await req.json()
    const rawRows: RawBulkStudentRow[] = Array.isArray(body?.students) ? body.students : []

    if (rawRows.length === 0) {
      return NextResponse.json({ error: "No aspirant rows found in the uploaded sheet." }, { status: 400 })
    }

    if (rawRows.length > 500) {
      return NextResponse.json(
        { error: "Maximum 500 aspirants can be uploaded at a time. Please split larger sheets." },
        { status: 400 }
      )
    }

    await connectDB()

    let instituteId = session.instituteId
    if (!instituteId) {
      const activeInst = await Institute.findOne({ status: "active" }).select("_id").lean()
      if (activeInst) instituteId = activeInst._id.toString()
    }

    const isDeptUser = isDepartmentSession(session)
    const requestedDeptId = typeof body?.departmentId === "string" ? body.departmentId.trim() : ""
    const targetDepartmentId = isDeptUser ? session.departmentId || "" : requestedDeptId

    if (session.role === "department" && !targetDepartmentId) {
      return NextResponse.json({ error: "No department is linked to this login." }, { status: 403 })
    }

    let maxStudentsLimit = 100
    let deptMaxStudents: number | null = null
    let isCollegeInstitute = false

    if (instituteId) {
      const institute = await Institute.findById(instituteId).select("limits status organizationType").lean()
      if (institute && institute.status !== "active") {
        return NextResponse.json({ error: "Your institute account is not active." }, { status: 403 })
      }
      if (institute) {
        isCollegeInstitute = normalizeOrganizationType((institute as any).organizationType) === "college"
        if (
          (session.role === "institute" || session.role === "department") &&
          institute.limits?.features?.aspirantsManagement === false
        ) {
          return NextResponse.json(
            { error: "Access Restricted: Student management module is disabled for your organization." },
            { status: 403 }
          )
        }
        maxStudentsLimit =
          typeof institute.limits?.maxStudents === "number" ? institute.limits.maxStudents : 100
      }
    }

    if (targetDepartmentId) {
      const dept = (await Department.findById(targetDepartmentId)
        .select("instituteId status limits name")
        .lean()) as any
      if (!dept || (instituteId && dept.instituteId?.toString?.() !== instituteId)) {
        return NextResponse.json({ error: "Selected department does not belong to this college." }, { status: 403 })
      }
      if (dept.status !== "active") {
        return NextResponse.json(
          { error: `Department "${dept.name}" is currently suspended and cannot enroll students.` },
          { status: 403 }
        )
      }
      deptMaxStudents =
        typeof dept.limits?.maxStudents === "number" ? dept.limits.maxStudents : null
    }

    const skippedRows: SkippedBulkRow[] = []
    const candidateRows: ValidatedBulkStudent[] = []
    const seenEmails = new Set<string>()
    const seenRolls = new Set<string>()

    rawRows.forEach((raw, idx) => {
      const rowNumber = Number(raw.rowNumber) || idx + 2
      const name = String(raw.name ?? "").trim()
      const email = String(raw.email ?? "").trim().toLowerCase()
      const rollNumber = String(raw.rollNumber ?? "").trim()
      const password = String(raw.password ?? "").trim()
      const phone = String(raw.phone ?? "").trim()
      const parentPhone = String(raw.parentPhone ?? "").trim()
      const batch = String(raw.batch ?? "").trim()
      const totalFees = Math.max(0, Number(raw.totalFees) || 0)
      const completedFees = Math.max(0, Number(raw.completedFees) || 0)
      const pendingFees = Math.max(0, totalFees - completedFees)
      const maxPracticeExams =
        isCollegeInstitute || Boolean(targetDepartmentId)
          ? 0
          : raw.maxPracticeExams !== undefined && raw.maxPracticeExams !== null && raw.maxPracticeExams !== ""
          ? Math.max(0, Math.floor(Number(raw.maxPracticeExams) || 0))
          : 5

      if (!name || !email || !rollNumber || !password) {
        skippedRows.push({
          rowNumber,
          name,
          email,
          rollNumber,
          reason: "Missing required fields (Name, Email, Roll Number, or Password).",
        })
        return
      }

      if (!EMAIL_REGEX.test(email)) {
        skippedRows.push({
          rowNumber,
          name,
          email,
          rollNumber,
          reason: "Invalid email format.",
        })
        return
      }

      if (password.length < 6) {
        skippedRows.push({
          rowNumber,
          name,
          email,
          rollNumber,
          reason: "Password must be at least 6 characters.",
        })
        return
      }

      if (seenEmails.has(email)) {
        skippedRows.push({
          rowNumber,
          name,
          email,
          rollNumber,
          reason: "Duplicate email within uploaded sheet.",
        })
        return
      }

      const rollKey = rollNumber.toLowerCase()
      if (seenRolls.has(rollKey)) {
        skippedRows.push({
          rowNumber,
          name,
          email,
          rollNumber,
          reason: "Duplicate roll number within uploaded sheet.",
        })
        return
      }

      seenEmails.add(email)
      seenRolls.add(rollKey)
      candidateRows.push({
        rowNumber,
        name,
        email,
        rollNumber,
        password,
        phone,
        parentPhone,
        batch,
        totalFees,
        completedFees,
        pendingFees,
        maxPracticeExams,
      })
    })

    if (candidateRows.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: "All rows failed validation. Please fix the sheet and try again.",
          createdCount: 0,
          skippedCount: skippedRows.length,
          skippedRows,
        },
        { status: 400 }
      )
    }

    // Check existing collisions in DB in a single query
    const emails = candidateRows.map((r) => r.email)
    const rolls = candidateRows.map((r) => r.rollNumber)
    const collisionConditions: any[] = [{ email: { $in: emails } }]
    if (instituteId) {
      collisionConditions.push({ instituteId, rollNumber: { $in: rolls } })
    } else {
      collisionConditions.push({ rollNumber: { $in: rolls } })
    }

    const existingUsers = await User.find({ $or: collisionConditions })
      .select("email rollNumber instituteId")
      .lean()

    const existingEmailSet = new Set(existingUsers.map((u: any) => String(u.email || "").toLowerCase()))
    const existingRollSet = new Set(existingUsers.map((u: any) => String(u.rollNumber || "").trim().toLowerCase()))

    const readyToInsert: ValidatedBulkStudent[] = []
    for (const row of candidateRows) {
      if (existingEmailSet.has(row.email)) {
        skippedRows.push({
          rowNumber: row.rowNumber,
          name: row.name,
          email: row.email,
          rollNumber: row.rollNumber,
          reason: "Email is already registered.",
        })
        continue
      }
      if (existingRollSet.has(row.rollNumber.toLowerCase())) {
        skippedRows.push({
          rowNumber: row.rowNumber,
          name: row.name,
          email: row.email,
          rollNumber: row.rollNumber,
          reason: "Roll number is already in use at this organization.",
        })
        continue
      }
      readyToInsert.push(row)
    }

    if (readyToInsert.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: "All valid rows already exist or failed checks.",
          createdCount: 0,
          skippedCount: skippedRows.length,
          skippedRows,
        },
        { status: 409 }
      )
    }

    if (instituteId) {
      const currentCount = await User.countDocuments({ instituteId, role: "student" })
      const remainingSlots = Math.max(0, maxStudentsLimit - currentCount)
      if (readyToInsert.length > remainingSlots) {
        return NextResponse.json(
          {
            error: `Student seat limit exceeded. You have ${remainingSlots} remaining seat${
              remainingSlots === 1 ? "" : "s"
            } (limit: ${maxStudentsLimit}), but ${readyToInsert.length} new students are ready to import.`,
          },
          { status: 403 }
        )
      }
    }

    if (targetDepartmentId && deptMaxStudents !== null) {
      const deptCurrentCount = await User.countDocuments({
        ...(instituteId ? { instituteId } : {}),
        departmentId: targetDepartmentId,
        role: "student",
      })
      const deptRemainingSlots = Math.max(0, deptMaxStudents - deptCurrentCount)
      if (readyToInsert.length > deptRemainingSlots) {
        return NextResponse.json(
          {
            error: `Department seat limit exceeded. Remaining seats in department: ${deptRemainingSlots} (limit: ${deptMaxStudents}), ready to import: ${readyToInsert.length}.`,
          },
          { status: 403 }
        )
      }
    }

    const docsToInsert = await Promise.all(
      readyToInsert.map(async (row) => {
        const hashedPassword = await bcrypt.hash(row.password, 8)
        return {
          name: row.name,
          email: row.email,
          password: hashedPassword,
          role: "student" as const,
          rollNumber: row.rollNumber,
          instituteId: instituteId || undefined,
          departmentId: targetDepartmentId || undefined,
          phone: row.phone,
          parentPhone: row.parentPhone,
          batch: row.batch,
          totalFees: row.totalFees,
          completedFees: row.completedFees,
          pendingFees: row.pendingFees,
          status: "active" as const,
          isActive: true,
          deactivationReason: "",
          examPassword: row.password,
          maxPracticeExams: row.maxPracticeExams,
          practiceExamsUsed: 0,
        }
      })
    )

    const inserted = await User.insertMany(docsToInsert, { ordered: false })

    return NextResponse.json(
      {
        ok: true,
        createdCount: inserted.length,
        skippedCount: skippedRows.length,
        skippedRows: skippedRows.sort((a, b) => a.rowNumber - b.rowNumber),
      },
      { status: 201 }
    )
  } catch (error: any) {
    console.error("Bulk upload students error:", error)
    return NextResponse.json(
      { error: error?.message || "Failed to import aspirants from Excel sheet." },
      { status: 500 }
    )
  }
}

