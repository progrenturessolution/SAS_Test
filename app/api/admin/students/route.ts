import { NextResponse } from "next/server"
import bcrypt from "bcryptjs"
import mongoose from "mongoose"
import { getSession } from "@/lib/auth"
import connectDB from "@/lib/mongodb"
import Attempt from "@/models/Attempt"
import Exam from "@/models/Exam"
import Institute from "@/models/Institute"
import Department from "@/models/Department"
import User from "@/models/User"
import { assertTeamFeaturePermission } from "@/lib/teamAuth"
import {
  buildScopedStudentQuery,
  isDepartmentSession,
  normalizeOrganizationType,
} from "@/lib/tenantScope"

// POST /api/admin/students - Add a student to the signed-in institute or department
export async function POST(req: Request) {
  const session = await getSession(req)
  const canManage =
    session &&
    (["super_admin", "admin", "institute", "coaching_institute", "department", "team_member"].includes(session.role) ||
      Boolean(session.instituteId))
  if (!canManage) {
    return NextResponse.json({ error: "Only an authorized administrator can add students." }, { status: 403 })
  }
  const teamCheck = await assertTeamFeaturePermission(session, "aspirants")
  if (!teamCheck.ok) {
    return NextResponse.json({ error: teamCheck.error }, { status: teamCheck.status })
  }

  try {
    const body = await req.json()
    const {
      name,
      email,
      rollNumber,
      password,
      phone,
      parentPhone,
      batch,
      departmentId: bodyDepartmentId,
      totalFees,
      completedFees,
      maxPracticeExams,
    } = body
    const cleanName = String(name || "").trim()
    const cleanEmail = String(email || "").trim().toLowerCase()
    const cleanRollNumber = String(rollNumber || "").trim()
    const cleanPhone = String(phone || "").trim()
    const cleanParentPhone = String(parentPhone || "").trim()
    const cleanBatch = String(batch || "").trim()

    const parsedTotalFees = Math.max(0, Number(totalFees) || 0)
    const parsedCompletedFees = Math.max(0, Number(completedFees) || 0)
    const calculatedPendingFees = Math.max(0, parsedTotalFees - parsedCompletedFees)
    const parsedMaxPracticeExams =
      maxPracticeExams !== undefined && maxPracticeExams !== null && maxPracticeExams !== ""
        ? Math.max(0, Math.floor(Number(maxPracticeExams) || 0))
        : 5

    if (!cleanName || !cleanEmail || !cleanRollNumber || !password) {
      return NextResponse.json({ error: "Name, email, roll number, and password are required." }, { status: 400 })
    }

    if (String(password).length < 6) {
      return NextResponse.json({ error: "Password must be at least 6 characters." }, { status: 400 })
    }

    await connectDB()

    let instituteId = session.instituteId
    if (!instituteId) {
      const activeInst = await Institute.findOne({ status: "active" }).select("_id").lean()
      if (activeInst) instituteId = activeInst._id.toString()
    }

    let resolvedDepartmentId: string | undefined = isDepartmentSession(session)
      ? session.departmentId
      : bodyDepartmentId && mongoose.Types.ObjectId.isValid(String(bodyDepartmentId))
      ? String(bodyDepartmentId)
      : undefined

    let isCollegeInstitute = false
    let deptDoc: any = null
    if (instituteId) {
      const institute = (await Institute.findById(instituteId)
        .select("limits status organizationType")
        .lean()) as any
      if (institute && institute.status !== "active") {
        return NextResponse.json({ error: "Your organization account is not active." }, { status: 403 })
      }
      if (institute) {
        isCollegeInstitute = normalizeOrganizationType(institute.organizationType) === "college"
        if (
          (session.role === "institute" || session.role === "department") &&
          institute.limits?.features?.aspirantsManagement === false
        ) {
          return NextResponse.json(
            { error: "Access Restricted: Students module is disabled for your organization." },
            { status: 403 }
          )
        }
        const studentCount = await User.countDocuments({ instituteId, role: "student" })
        const orgStudentCap =
          typeof institute.limits?.maxStudents === "number" ? institute.limits.maxStudents : 100
        if (studentCount >= orgStudentCap) {
          return NextResponse.json(
            {
              error: `Student limit reached (${studentCount}/${orgStudentCap}). Please contact platform admin.`,
            },
            { status: 403 }
          )
        }
        if (
          normalizeOrganizationType(institute.organizationType) === "college" &&
          isDepartmentSession(session) &&
          !resolvedDepartmentId
        ) {
          return NextResponse.json({ error: "Department ID is missing from your session." }, { status: 403 })
        }
      }
    }

    if (resolvedDepartmentId) {
      deptDoc = await Department.findById(resolvedDepartmentId).select("name code status instituteId limits").lean()
      if (!deptDoc || (instituteId && String(deptDoc.instituteId) !== String(instituteId))) {
        return NextResponse.json({ error: "Selected department does not belong to this college." }, { status: 400 })
      }
      if (deptDoc.status === "suspended") {
        return NextResponse.json({ error: "This department is currently suspended." }, { status: 403 })
      }
      const deptMaxStudents = Number(deptDoc.limits?.maxStudents || 0)
      if (deptMaxStudents > 0) {
        const deptStudentCount = await User.countDocuments({
          instituteId,
          departmentId: resolvedDepartmentId,
          role: "student",
        })
        if (deptStudentCount >= deptMaxStudents) {
          return NextResponse.json(
            { error: `Department student limit reached (${deptStudentCount}/${deptMaxStudents}).` },
            { status: 403 }
          )
        }
      }
    }

    const collisionQuery: any = { $or: [{ email: cleanEmail }] }
    if (instituteId) {
      collisionQuery.$or.push({ instituteId, rollNumber: cleanRollNumber })
    } else {
      collisionQuery.$or.push({ rollNumber: cleanRollNumber })
    }

    const existing = await User.findOne(collisionQuery)
    if (existing) {
      if (existing.email === cleanEmail) {
        return NextResponse.json({ error: "A student with this email is already registered." }, { status: 409 })
      }
      return NextResponse.json({ error: "Roll number is already in use at this organization." }, { status: 409 })
    }

    const effectiveMaxPracticeExams = isCollegeInstitute || Boolean(resolvedDepartmentId) ? 0 : parsedMaxPracticeExams

    const student = await User.create({
      name: cleanName,
      email: cleanEmail,
      password,
      role: "student",
      rollNumber: cleanRollNumber,
      instituteId: instituteId || undefined,
      departmentId: resolvedDepartmentId || undefined,
      phone: cleanPhone,
      parentPhone: cleanParentPhone,
      batch: cleanBatch,
      totalFees: parsedTotalFees,
      completedFees: parsedCompletedFees,
      pendingFees: calculatedPendingFees,
      status: "active",
      isActive: true,
      deactivationReason: "",
      examPassword: String(password).trim(),
      maxPracticeExams: effectiveMaxPracticeExams,
      practiceExamsUsed: 0,
    })

    await User.updateOne(
      { _id: student._id },
      {
        $set: {
          departmentId: resolvedDepartmentId || undefined,
          phone: cleanPhone,
          batch: cleanBatch,
          totalFees: parsedTotalFees,
          completedFees: parsedCompletedFees,
          pendingFees: calculatedPendingFees,
          status: "active",
          isActive: true,
          deactivationReason: "",
          examPassword: String(password).trim(),
          maxPracticeExams: effectiveMaxPracticeExams,
          practiceExamsUsed: 0,
        },
      }
    )

    return NextResponse.json(
      {
        ok: true,
        student: {
          _id: student._id.toString(),
          studentName: cleanName,
          email: cleanEmail,
          rollNumber: cleanRollNumber,
          phone: cleanPhone,
          batch: cleanBatch,
          departmentId: resolvedDepartmentId || undefined,
          departmentName: deptDoc?.name || undefined,
          departmentCode: deptDoc?.code || undefined,
          totalFees: parsedTotalFees,
          completedFees: parsedCompletedFees,
          pendingFees: calculatedPendingFees,
          status: "active",
          isActive: true,
          deactivationReason: "",
          examPassword: String(password).trim(),
          maxPracticeExams: effectiveMaxPracticeExams,
          practiceExamsUsed: 0,
        },
      },
      { status: 201 }
    )
  } catch (error) {
    console.error("Add student error:", error)
    return NextResponse.json({ error: "Failed to add student." }, { status: 500 })
  }
}

// GET /api/admin/students
export async function GET(req: Request) {
  const session = await getSession(req)
  const canViewStudents =
    session &&
    (["super_admin", "admin", "institute", "coaching_institute", "department", "team_member"].includes(session.role) ||
      Boolean(session.instituteId))
  if (!canViewStudents) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  const teamCheck = await assertTeamFeaturePermission(session, "aspirants")
  if (!teamCheck.ok) {
    return NextResponse.json({ error: teamCheck.error, students: [] }, { status: teamCheck.status })
  }
  try {
    await connectDB()
    const { searchParams } = new URL(req.url)
    const departmentFilter = searchParams.get("departmentId")

    if (session.instituteId && session.role !== "super_admin") {
      const institute = await Institute.findById(session.instituteId).select("limits status").lean()
      if (institute && institute.limits?.features?.aspirantsManagement === false) {
        return NextResponse.json(
          { error: "Access Restricted: Students module is disabled for your organization.", students: [] },
          { status: 403 }
        )
      }
    }

    const filter = buildScopedStudentQuery(session, { filterDepartmentId: departmentFilter })
    const students = await User.find(filter).sort({ createdAt: -1 }).lean()

    const deptIds = [
      ...new Set(
        students.map((s: any) => (s.departmentId ? String(s.departmentId) : "")).filter(Boolean)
      ),
    ]
    const depts =
      deptIds.length > 0 ? await Department.find({ _id: { $in: deptIds } }, "name code").lean() : []
    const deptMap = Object.fromEntries(depts.map((d: any) => [String(d._id), d]))

    const studentEmails = students.map((s) => s.email).filter(Boolean)
    const studentObjIds = students.map((s) => s._id)
    const [attempts, practiceExamsByStudent] = await Promise.all([
      studentEmails.length > 0
        ? Attempt.aggregate([
            { $match: { studentEmail: { $in: studentEmails } } },
            {
              $group: {
                _id: "$studentEmail",
                totalAttempts: { $sum: 1 },
                lastAttempt: { $max: "$startedAt" },
                avgPercentage: { $avg: "$percentage" },
              },
            },
          ])
        : Promise.resolve([]),
      studentObjIds.length > 0
        ? Exam.aggregate<{ _id: unknown; count: number }>([
            { $match: { isStudentPractice: true, studentOwnerId: { $in: studentObjIds } } },
            {
              $group: {
                _id: "$studentOwnerId",
                count: {
                  $sum: {
                    $cond: [
                      { $gt: [{ $ifNull: ["$quotaConsumed", 1] }, 1] },
                      { $ifNull: ["$quotaConsumed", 1] },
                      1,
                    ],
                  },
                },
              },
            },
          ])
        : Promise.resolve([]),
    ])
    const attemptMap = new Map(attempts.map((a) => [a._id, a]))
    const practiceCountMap = new Map(
      practiceExamsByStudent.map((row) => [String(row._id), Number(row.count) || 0])
    )

    return NextResponse.json({
      students: students.map((s: any) => {
        const totalFees = Number(s.totalFees) || 0
        const completedFees = Number(s.completedFees) || 0
        const pendingFees =
          s.pendingFees !== undefined && s.pendingFees !== null && !isNaN(Number(s.pendingFees))
            ? Number(s.pendingFees)
            : Math.max(0, totalFees - completedFees)

        const isDeactivated = s.status === "deactivated" || s.isActive === false
        const status = isDeactivated ? "deactivated" : "active"

        const resolvedExamPassword =
          s.examPassword ||
          (typeof s.password === "string" && s.password && !s.password.startsWith("$2")
            ? s.password
            : "")

        const dId = s.departmentId ? String(s.departmentId) : ""
        const dept = dId ? deptMap[dId] : null

        return {
          _id: s._id.toString(),
          studentName: s.name,
          email: s.email,
          rollNumber: s.rollNumber || "",
          phone: s.phone || "",
          parentPhone: s.parentPhone || "",
          batch: s.batch || "",
          departmentId: dId || undefined,
          departmentName: dept?.name || undefined,
          departmentCode: dept?.code || undefined,
          totalFees,
          completedFees,
          pendingFees,
          status,
          isActive: !isDeactivated,
          deactivationReason: s.deactivationReason || "",
          examPassword: resolvedExamPassword,
          maxPracticeExams:
            typeof s.maxPracticeExams === "number" ? Math.max(0, s.maxPracticeExams) : 5,
          practiceExamsUsed: Math.max(
            Number(s.practiceExamsUsed) || 0,
            practiceCountMap.get(s._id.toString()) || 0
          ),
          createdAt: s.createdAt,
          totalAttempts: attemptMap.get(s.email)?.totalAttempts || 0,
          lastAttempt: attemptMap.get(s.email)?.lastAttempt || "",
          avgPercentage: attemptMap.get(s.email)?.avgPercentage,
        }
      }),
    })
  } catch (error) {
    console.error("Students error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

// PUT /api/admin/students - Edit student details, fees, department, or toggle status
export async function PUT(req: Request) {
  const session = await getSession(req)
  const canManage =
    session &&
    (["super_admin", "admin", "institute", "coaching_institute", "department", "team_member"].includes(session.role) ||
      Boolean(session.instituteId))
  if (!canManage) {
    return NextResponse.json({ error: "Only an authorized administrator can edit students." }, { status: 403 })
  }
  const teamCheck = await assertTeamFeaturePermission(session, "aspirants")
  if (!teamCheck.ok) {
    return NextResponse.json({ error: teamCheck.error }, { status: teamCheck.status })
  }

  try {
    const body = await req.json()
    const {
      id,
      name,
      email,
      rollNumber,
      password,
      phone,
      parentPhone,
      batch,
      departmentId: bodyDepartmentId,
      totalFees,
      completedFees,
      maxPracticeExams,
      action,
      status,
      deactivationReason,
    } = body

    if (!id && !email) {
      return NextResponse.json({ error: "Student ID or email is required." }, { status: 400 })
    }

    await connectDB()

    const query: any = id
      ? { _id: id, role: "student" }
      : { email: String(email).toLowerCase().trim(), role: "student" }
    if (session.instituteId) {
      query.instituteId = session.instituteId
    }
    if (isDepartmentSession(session)) {
      query.departmentId = session.departmentId
    }

    const student = await User.findOne(query)
    if (!student) {
      return NextResponse.json({ error: "Student not found in your scope." }, { status: 404 })
    }

    if (action === "toggle_status" || status !== undefined) {
      const newStatus = status === "deactivated" ? "deactivated" : "active"
      const reason =
        newStatus === "deactivated"
          ? String(deactivationReason || "").trim() || "Account deactivated by administration."
          : ""

      const updated = await User.findByIdAndUpdate(
        student._id,
        {
          $set: {
            status: newStatus,
            isActive: newStatus === "active",
            deactivationReason: reason,
          },
        },
        { new: true, lean: true }
      )
      if (!updated) {
        return NextResponse.json({ error: "Failed to update student status." }, { status: 404 })
      }

      return NextResponse.json({
        ok: true,
        message: newStatus === "active" ? "Student activated successfully." : "Student deactivated successfully.",
        student: {
          _id: updated._id.toString(),
          studentName: updated.name,
          email: updated.email,
          rollNumber: updated.rollNumber,
          phone: (updated as any).phone || "",
          parentPhone: (updated as any).parentPhone || "",
          batch: (updated as any).batch || "",
          departmentId: (updated as any).departmentId ? String((updated as any).departmentId) : undefined,
          totalFees: (updated as any).totalFees || 0,
          completedFees: (updated as any).completedFees || 0,
          pendingFees: (updated as any).pendingFees || 0,
          status: (updated as any).status || "active",
          isActive: (updated as any).isActive !== false,
          deactivationReason: (updated as any).deactivationReason || "",
          examPassword: (updated as any).examPassword || student.examPassword || "",
        },
      })
    }

    const cleanName = name !== undefined ? String(name).trim() : student.name
    const cleanEmail = email !== undefined ? String(email).trim().toLowerCase() : student.email
    const cleanRollNumber = rollNumber !== undefined ? String(rollNumber).trim() : student.rollNumber
    const cleanPhone = phone !== undefined ? String(phone).trim() : ((student as any).phone || "")
    const cleanParentPhone = parentPhone !== undefined ? String(parentPhone).trim() : ((student as any).parentPhone || "")
    const cleanBatch = batch !== undefined ? String(batch).trim() : ((student as any).batch || "")

    if (!cleanName || !cleanEmail || !cleanRollNumber) {
      return NextResponse.json({ error: "Name, email, and roll number cannot be empty." }, { status: 400 })
    }

    if (cleanEmail !== student.email || cleanRollNumber !== student.rollNumber) {
      const collisionQuery: any = {
        _id: { $ne: student._id },
        $or: [{ email: cleanEmail }],
      }
      if (session.instituteId) {
        collisionQuery.$or.push({ instituteId: session.instituteId, rollNumber: cleanRollNumber })
      } else {
        collisionQuery.$or.push({ rollNumber: cleanRollNumber })
      }

      const collision = await User.findOne(collisionQuery)
      if (collision) {
        if (collision.email === cleanEmail) {
          return NextResponse.json({ error: "Email is already used by another student." }, { status: 409 })
        }
        return NextResponse.json({ error: "Roll number is already in use by another student." }, { status: 409 })
      }
    }

    const parsedTotalFees =
      totalFees !== undefined ? Math.max(0, Number(totalFees) || 0) : ((student as any).totalFees || 0)
    const parsedCompletedFees =
      completedFees !== undefined
        ? Math.max(0, Number(completedFees) || 0)
        : ((student as any).completedFees || 0)
    const calculatedPendingFees = Math.max(0, parsedTotalFees - parsedCompletedFees)

    const updateSet: any = {
      name: cleanName,
      email: cleanEmail,
      rollNumber: cleanRollNumber,
      phone: cleanPhone,
      parentPhone: cleanParentPhone,
      batch: cleanBatch,
      totalFees: parsedTotalFees,
      completedFees: parsedCompletedFees,
      pendingFees: calculatedPendingFees,
    }

    if (maxPracticeExams !== undefined && maxPracticeExams !== null && maxPracticeExams !== "") {
      updateSet.maxPracticeExams = Math.max(0, Math.floor(Number(maxPracticeExams) || 0))
    }

    if (!isDepartmentSession(session) && bodyDepartmentId !== undefined) {
      if (bodyDepartmentId && mongoose.Types.ObjectId.isValid(String(bodyDepartmentId))) {
        updateSet.departmentId = String(bodyDepartmentId)
      } else if (bodyDepartmentId === "" || bodyDepartmentId === null) {
        updateSet.departmentId = undefined
      }
    }

    if (password && String(password).trim().length >= 6) {
      updateSet.password = await bcrypt.hash(String(password).trim(), 8)
      updateSet.examPassword = String(password).trim()
    }

    const updated = await User.findByIdAndUpdate(student._id, { $set: updateSet }, { new: true, lean: true })
    if (!updated) {
      return NextResponse.json({ error: "Failed to update student." }, { status: 404 })
    }

    return NextResponse.json({
      ok: true,
      student: {
        _id: updated._id.toString(),
        studentName: updated.name,
        email: updated.email,
        rollNumber: updated.rollNumber,
        phone: (updated as any).phone || "",
        batch: (updated as any).batch || "",
        departmentId: (updated as any).departmentId ? String((updated as any).departmentId) : undefined,
        totalFees: (updated as any).totalFees || 0,
        completedFees: (updated as any).completedFees || 0,
        pendingFees: (updated as any).pendingFees || 0,
        status: (updated as any).status || "active",
        isActive: (updated as any).isActive !== false,
        deactivationReason: (updated as any).deactivationReason || "",
        examPassword: (updated as any).examPassword || student.examPassword || "",
        maxPracticeExams:
          typeof (updated as any).maxPracticeExams === "number"
            ? (updated as any).maxPracticeExams
            : typeof (student as any).maxPracticeExams === "number"
            ? (student as any).maxPracticeExams
            : 5,
        practiceExamsUsed: Number((updated as any).practiceExamsUsed ?? (student as any).practiceExamsUsed ?? 0),
      },
    })
  } catch (error) {
    console.error("Edit student error:", error)
    return NextResponse.json({ error: "Failed to update student." }, { status: 500 })
  }
}

// DELETE /api/admin/students - Delete student from institute/department
export async function DELETE(req: Request) {
  const session = await getSession(req)
  const canManage =
    session &&
    (["super_admin", "admin", "institute", "coaching_institute", "department", "team_member"].includes(session.role) ||
      Boolean(session.instituteId))
  if (!canManage) {
    return NextResponse.json({ error: "Only an authorized administrator can remove students." }, { status: 403 })
  }
  const teamCheck = await assertTeamFeaturePermission(session, "aspirants")
  if (!teamCheck.ok) {
    return NextResponse.json({ error: teamCheck.error }, { status: teamCheck.status })
  }

  try {
    const { searchParams } = new URL(req.url)
    const id = searchParams.get("id")
    if (!id) {
      return NextResponse.json({ error: "Student ID is required." }, { status: 400 })
    }

    await connectDB()
    const query: any = { _id: id, role: "student" }
    if (session.instituteId) {
      query.instituteId = session.instituteId
    }
    if (isDepartmentSession(session)) {
      query.departmentId = session.departmentId
    }

    const deleted = await User.findOneAndDelete(query)
    if (!deleted) {
      return NextResponse.json({ error: "Student not found or already removed." }, { status: 404 })
    }

    return NextResponse.json({ ok: true, message: "Student removed successfully." })
  } catch (error) {
    console.error("Delete student error:", error)
    return NextResponse.json({ error: "Failed to remove student." }, { status: 500 })
  }
}
