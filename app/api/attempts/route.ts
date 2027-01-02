import crypto from "crypto"
import bcrypt from "bcryptjs"
import { NextResponse } from "next/server"
import connectDB from "@/lib/mongodb"
import Attempt from "@/models/Attempt"
import Exam from "@/models/Exam"
import Department from "@/models/Department"
import User from "@/models/User"
import { getPublicExamCapacity, resolveExamInstitute } from "@/lib/examCapacity"
import { TAKE_EXAM_SELECT_EXCLUSION } from "@/lib/examLaunchCache"
import { getOrLoadTakeExam } from "@/lib/serverExamCache"
import { getExamStartDateTime, getExamEndDateTime } from "@/lib/examSchedule"

// POST /api/attempts - start an exam attempt
export async function POST(req: Request) {
  try {
    await connectDB()
    const {
      examId,
      studentName,
      studentEmail,
      studentPhone,
      rollNumber,
      password,
      candidateType,
      includeExam,
      skipInstitute,
    } = await req.json()
    const shouldIncludeExam = Boolean(includeExam)
    const isPublic = candidateType === "public"
    let normalizedEmail = String(studentEmail || "").trim().toLowerCase()
    let resolvedName = String(studentName || "").trim()
    let resolvedPhone = String(studentPhone || "").trim()
    let normalizedRollNumber =
      String(rollNumber || "").trim() ||
      (isPublic ? `PUB-${crypto.randomUUID().slice(0, 8).toUpperCase()}` : "")
    if (!examId || !resolvedName || !normalizedEmail || (!isPublic && !normalizedRollNumber)) {
      return NextResponse.json({ error: "All required fields must be provided" }, { status: 400 })
    }
    if (isPublic && !resolvedPhone) {
      return NextResponse.json({ error: "Mobile number is required for public exam applicants" }, { status: 400 })
    }

    // Load only the minimal fields required for access/schedule verification (skip multi-MB question arrays)
    const exam = (await Exam.findById(examId)
      .select("status instituteId departmentId createdBy isStudentPractice studentOwnerId settings.startDate settings.startTime settings.endDate settings.endTime settings.showResults")
      .lean()) as any
    if (!exam || exam.status !== "active") {
      return NextResponse.json({ error: "Exam is not active or available" }, { status: 400 })
    }
    if (exam.isStudentPractice && isPublic) {
      return NextResponse.json({ error: "This practice exam is private to its creator." }, { status: 403 })
    }

    if (exam.departmentId) {
      const dept = (await Department.findById(exam.departmentId).select("status name").lean()) as any
      if (dept && dept.status === "suspended") {
        return NextResponse.json(
          { error: `The ${dept.name || "host"} department is currently suspended.` },
          { status: 403 }
        )
      }
    }

    // Enforce schedule window early before querying student/attempt/capacity records
    const now = Date.now()
    if (exam.settings?.startDate) {
      const startDateTime = getExamStartDateTime(exam.settings)
      const setupAllowedTime = startDateTime ? startDateTime.getTime() - 5 * 60 * 1000 : 0
      if (startDateTime && now < setupAllowedTime) {
        return NextResponse.json(
          {
            error: `Camera setup opens 5 minutes before the exam (at ${new Date(setupAllowedTime).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true })}).`,
          },
          { status: 403 }
        )
      }
    }

    if (exam.settings?.endDate) {
      const endDateTime = getExamEndDateTime(exam.settings)
      if (endDateTime && now > endDateTime.getTime()) {
        return NextResponse.json(
          {
            error: `This exam has ended and is closed.`,
          },
          { status: 403 }
        )
      }
    }

    // For non-public (institute/department registered) candidates, verify student credentials and department match
    if (!isPublic) {
      if (exam.instituteId) {
        const student = (await User.findOne({
          role: "student",
          instituteId: exam.instituteId,
          $or: [
            { email: normalizedEmail },
            { rollNumber: normalizedRollNumber },
          ],
        })
          .select("name email password rollNumber phone status isActive deactivationReason examPassword departmentId")
          .lean()) as any

        if (!student) {
          return NextResponse.json(
            { error: "Only students registered by this organization can enter this exam." },
            { status: 403 }
          )
        }

        if (exam.isStudentPractice && String(student._id) !== String(exam.studentOwnerId || "")) {
          return NextResponse.json(
            { error: "This practice exam belongs to another student." },
            { status: 403 }
          )
        }

        if (exam.departmentId && String(student.departmentId || "") !== String(exam.departmentId)) {
          return NextResponse.json(
            { error: "This exam is restricted to students enrolled in the host department." },
            { status: 403 }
          )
        }

        if (student.status === "deactivated" || student.isActive === false) {
          const reason =
            student.deactivationReason?.trim() ||
            "Your aspirant account has been deactivated. Please contact your coaching administrator."
          return NextResponse.json({ error: reason }, { status: 403 })
        }

        const fastExamPwMatch =
          Boolean(student.examPassword) &&
          typeof password === "string" &&
          password.trim() === String(student.examPassword).trim()
        const isValidExamPw =
          fastExamPwMatch || (Boolean(password) && (await bcrypt.compare(password, student.password)))
        if (!isValidExamPw) {
          return NextResponse.json(
            { error: "Invalid aspirant credentials or password." },
            { status: 403 }
          )
        }

        // Anchor identity to the verified User document so another candidate can never inherit someone else's session
        normalizedEmail = String(student.email || normalizedEmail).trim().toLowerCase()
        normalizedRollNumber = String(student.rollNumber || normalizedRollNumber).trim()
        resolvedName = String(student.name || resolvedName).trim()

        // Non-blocking backfill of plaintext examPassword for legacy aspirant accounts
        if (!student.examPassword && typeof password === "string" && password.trim()) {
          void User.updateOne(
            { _id: student._id },
            { $set: { examPassword: password.trim() } }
          ).catch(() => {})
        }
        if (!resolvedPhone && student.phone) {
          resolvedPhone = String(student.phone).trim()
        }
      } else {
        const student = (await User.findOne({
          role: "student",
          $or: [
            { email: normalizedEmail },
            { rollNumber: normalizedRollNumber },
          ],
        })
          .select("phone status isActive deactivationReason")
          .lean()) as any
        if (student && (student.status === "deactivated" || student.isActive === false)) {
          const reason =
            student.deactivationReason?.trim() ||
            "Your aspirant account has been deactivated. Please contact your coaching administrator."
          return NextResponse.json({ error: reason }, { status: 403 })
        }
        if (!resolvedPhone && student?.phone) {
          resolvedPhone = String(student.phone).trim()
        }
      }
    }

    const loadSanitizedTakeExam = async () => {
      if (!shouldIncludeExam) return null
      const fullExam = await getOrLoadTakeExam(examId, () =>
        Exam.findById(examId).select(TAKE_EXAM_SELECT_EXCLUSION).lean()
      )
      if (!fullExam) return null
      if (!skipInstitute) {
        try {
          const inst: any = await resolveExamInstitute(fullExam)
          if (inst) {
            fullExam.institute = {
              name: inst.name,
              code: inst.code,
              logo: inst.logo || null,
              themeColor: inst.themeColor || "#2D3A4A",
            }
          }
        } catch {
          // Branding fallback is non-fatal
        }
      }
      return fullExam
    }

    // Run existing-attempt lookup (slim projection) in parallel with public capacity check
    const existingQuery = Attempt.findOne({
      examId,
      studentEmail: normalizedEmail,
      status: { $in: ["in-progress", "submitted", "auto-submitted", "graded"] },
    })
      .select(
        shouldIncludeExam
          ? "_id examId studentName rollNumber candidateType answers timeLeft proctoring.warnings status"
          : "_id status"
      )
      .lean()

    const [existing, capacity] = await Promise.all([
      existingQuery,
      exam.isStudentPractice ? Promise.resolve(null) : getPublicExamCapacity(exam),
    ])

    if (existing) {
      if (existing.status !== "in-progress") {
        return NextResponse.json(
          { attempt: { _id: existing._id, status: existing.status }, alreadySubmitted: true },
          { status: 409 }
        )
      }
      const takeExam = await loadSanitizedTakeExam()
      return NextResponse.json(
        {
          attempt: existing,
          alreadySubmitted: false,
          resumed: true,
          ...(takeExam ? { exam: takeExam, showResults: exam.settings?.showResults !== false } : {}),
        },
        { status: 200 }
      )
    }

    // Enforce per-exam student seat limit (registered + public combined) on every organization exam
    if (capacity && capacity.limitReached) {
      return NextResponse.json(
        {
          error: `Exam participant limit reached (${capacity.usedSeats}/${capacity.maxStudents}). Only ${capacity.maxStudents} students can take this exam.`,
          limitReached: true,
          publicAccessLimit: capacity,
        },
        { status: 403 }
      )
    }

    const [attempt, takeExam] = await Promise.all([
      Attempt.create({
        examId,
        studentName: resolvedName,
        studentEmail: normalizedEmail,
        studentPhone: resolvedPhone,
        rollNumber: normalizedRollNumber,
        candidateType: isPublic ? "public" : "institute",
        startedAt: new Date(),
        answers: [],
        proctoring: { warnings: 0, events: [] },
      }),
      loadSanitizedTakeExam(),
    ])

    const slimAttempt = shouldIncludeExam
      ? {
          _id: attempt._id,
          examId: attempt.examId,
          studentName: attempt.studentName,
          rollNumber: attempt.rollNumber,
          candidateType: attempt.candidateType,
          answers: [],
          proctoring: { warnings: 0 },
          status: attempt.status,
        }
      : { _id: attempt._id, status: attempt.status }

    return NextResponse.json(
      {
        attempt: slimAttempt,
        ...(takeExam ? { exam: takeExam, showResults: exam.settings?.showResults !== false } : {}),
      },
      { status: 201 }
    )
  } catch (error) {
    console.error("[v0] Start attempt error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

// GET /api/attempts?examId=...
export async function GET(req: Request) {
  try {
    await connectDB()
    const { searchParams } = new URL(req.url)
    const examId = searchParams.get("examId")
    const rollNumber = searchParams.get("rollNumber")
    const studentEmail = searchParams.get("studentEmail")
    const isSlim = searchParams.get("slim") === "1"

    const query: any = {}
    if (examId) query.examId = examId
    if (rollNumber) query.rollNumber = rollNumber
    if (studentEmail) query.studentEmail = studentEmail

    const attemptQuery = Attempt.find(query)
    if (isSlim) {
      attemptQuery.select("_id examId status score maxScore percentage passed startedAt submittedAt timeSpent")
    }
    const attempts = await attemptQuery.sort({ startedAt: -1 }).lean()
    return NextResponse.json({ attempts })
  } catch (error) {
    console.error("[v0] Get attempts error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
