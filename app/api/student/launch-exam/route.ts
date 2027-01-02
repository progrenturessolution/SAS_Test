import { NextResponse } from "next/server"
import mongoose from "mongoose"
import { resolveVerifiedCoachingStudent } from "@/lib/studentAuth"
import Exam from "@/models/Exam"
import Attempt from "@/models/Attempt"
import { TAKE_EXAM_SELECT_EXCLUSION } from "@/lib/examLaunchCache"
import { getOrLoadTakeExam } from "@/lib/serverExamCache"
import { getExamEndDateTime, getExamStartDateTime } from "@/lib/examSchedule"
import { getExamSeatCapacity, resolveExamInstitute } from "@/lib/examCapacity"

// POST /api/student/launch-exam - Start or resume an org or self-practice exam from authenticated Student Portal
export async function POST(req: Request) {
  try {
    const auth = await resolveVerifiedCoachingStudent(req)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const { student, institute } = auth
    const body = await req.json()
    const examId = String(body?.examId || "").trim()

    if (!examId || !mongoose.Types.ObjectId.isValid(examId)) {
      return NextResponse.json({ error: "Valid exam ID is required." }, { status: 400 })
    }

    const exam = (await Exam.findById(examId)
      .select(
        "status instituteId departmentId createdBy isStudentPractice studentOwnerId settings.startDate settings.startTime settings.endDate settings.endTime settings.showResults"
      )
      .lean()) as any

    if (!exam || exam.status !== "active") {
      return NextResponse.json({ error: "Exam is not active or available." }, { status: 400 })
    }

    if (exam.departmentId) {
      return NextResponse.json({ error: "This exam is restricted to a college department." }, { status: 403 })
    }

    if (exam.instituteId && String(exam.instituteId) !== institute._id) {
      return NextResponse.json({ error: "You do not have access to this organization's exam." }, { status: 403 })
    }

    if (exam.isStudentPractice && String(exam.studentOwnerId || "") !== student._id) {
      return NextResponse.json({ error: "This practice exam belongs to another student." }, { status: 403 })
    }

    const now = Date.now()
    if (!exam.isStudentPractice && exam.settings?.startDate) {
      const startDateTime = getExamStartDateTime(exam.settings)
      const setupAllowedTime = startDateTime ? startDateTime.getTime() - 5 * 60 * 1000 : 0
      if (startDateTime && now < setupAllowedTime) {
        return NextResponse.json(
          {
            error: `Exam opens 5 minutes before start (${new Date(setupAllowedTime).toLocaleTimeString([], {
              hour: "numeric",
              minute: "2-digit",
              hour12: true,
            })}).`,
          },
          { status: 403 }
        )
      }
    }

    if (!exam.isStudentPractice && exam.settings?.endDate) {
      const endDateTime = getExamEndDateTime(exam.settings)
      if (endDateTime && now > endDateTime.getTime()) {
        return NextResponse.json({ error: "This exam has ended and is closed." }, { status: 403 })
      }
    }

    const loadSanitizedTakeExam = async () => {
      const fullExam = await getOrLoadTakeExam(examId, () =>
        Exam.findById(examId).select(TAKE_EXAM_SELECT_EXCLUSION).lean()
      )
      if (!fullExam) return null
      try {
        const inst: any = await resolveExamInstitute(fullExam)
        if (inst) {
          fullExam.institute = {
            name: inst.name,
            code: inst.code,
            logo: inst.logo || null,
            themeColor: inst.themeColor || institute.themeColor || "#324158",
          }
        }
      } catch {
        fullExam.institute = {
          name: institute.name,
          code: institute.code,
          logo: institute.logo,
          themeColor: institute.themeColor || "#324158",
        }
      }
      return fullExam
    }

    const existing = (await Attempt.findOne({
      examId,
      studentEmail: student.email,
      status: { $in: ["in-progress", "submitted", "auto-submitted", "graded"] },
    })
      .select("_id examId studentName rollNumber candidateType answers timeLeft proctoring.warnings status")
      .lean()) as any

    const canShowResults = exam.isStudentPractice ? true : exam.settings?.showResults !== false

    if (existing) {
      if (existing.status !== "in-progress") {
        return NextResponse.json(
          { attempt: { _id: String(existing._id), status: existing.status }, alreadySubmitted: true },
          { status: 409 }
        )
      }
      const takeExam = await loadSanitizedTakeExam()
      return NextResponse.json(
        {
          attempt: existing,
          alreadySubmitted: false,
          resumed: true,
          exam: takeExam,
          showResults: canShowResults,
        },
        { status: 200 }
      )
    }

    if (!exam.isStudentPractice) {
      const seatCapacity = await getExamSeatCapacity(exam, { limits: institute.limits })
      if (seatCapacity && seatCapacity.limitReached) {
        return NextResponse.json(
          {
            error: `Exam participant limit reached (${seatCapacity.usedSeats}/${seatCapacity.maxStudents}). Only ${seatCapacity.maxStudents} students can sit for this exam.`,
          },
          { status: 403 }
        )
      }
    }

    const [attempt, takeExam] = await Promise.all([
      Attempt.create({
        examId,
        studentName: student.name,
        studentEmail: student.email,
        studentPhone: student.phone,
        rollNumber: student.rollNumber || `STU-${student._id.slice(-6).toUpperCase()}`,
        candidateType: "institute",
        startedAt: new Date(),
        answers: [],
        proctoring: { warnings: 0, events: [] },
      }),
      loadSanitizedTakeExam(),
    ])

    return NextResponse.json(
      {
        attempt: {
          _id: attempt._id,
          examId: attempt.examId,
          studentName: attempt.studentName,
          rollNumber: attempt.rollNumber,
          candidateType: attempt.candidateType,
          answers: [],
          proctoring: { warnings: 0 },
          status: attempt.status,
        },
        exam: takeExam,
        showResults: canShowResults,
      },
      { status: 201 }
    )
  } catch (error) {
    console.error("[StudentLaunchExam] Error:", error)
    return NextResponse.json({ error: "Failed to start exam." }, { status: 500 })
  }
}

