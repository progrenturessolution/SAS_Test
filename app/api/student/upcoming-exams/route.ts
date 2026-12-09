import { NextResponse } from "next/server"
import mongoose from "mongoose"
import { resolveVerifiedCoachingStudent } from "@/lib/studentAuth"
import Exam from "@/models/Exam"
import Attempt from "@/models/Attempt"
import { getScheduleStatus } from "@/lib/examSchedule"

export async function GET(req: Request) {
  try {
    const auth = await resolveVerifiedCoachingStudent(req)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const { student, institute } = auth
    const instObjId = mongoose.Types.ObjectId.isValid(institute._id)
      ? new mongoose.Types.ObjectId(institute._id)
      : null
    const instMatchValues: unknown[] = instObjId ? [instObjId, institute._id] : [institute._id]

    const orgExams = await Exam.aggregate([
      {
        $match: {
          instituteId: { $in: instMatchValues },
          status: "active",
          isStudentPractice: { $ne: true },
          $or: [{ departmentId: null }, { departmentId: { $exists: false } }],
        },
      },
      {
        $project: {
          title: 1,
          examType: 1,
          subject: 1,
          class: 1,
          description: 1,
          duration: 1,
          totalMarks: 1,
          passMarks: 1,
          createdAt: 1,
          proctoring: 1,
          "settings.showResults": 1,
          "settings.resultsPublished": 1,
          "settings.allowCalculator": 1,
          "settings.enableCalculator": 1,
          "settings.startDate": 1,
          "settings.startTime": 1,
          "settings.endDate": 1,
          "settings.endTime": 1,
          "settings.proctoring": 1,
          questionCount: {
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
      { $sort: { "settings.startDate": 1, createdAt: -1 } },
    ])

    const examIds = (orgExams as any[]).map((e) => e._id)
    const studentAttempts =
      examIds.length > 0
        ? await Attempt.find({
            examId: { $in: examIds },
            studentEmail: student.email,
          })
            .select("examId status score totalMarks percentage passed submittedAt")
            .sort({ startedAt: -1 })
            .lean()
        : []

    const attemptMap = new Map<string, any>()
    for (const a of studentAttempts as any[]) {
      const id = String(a.examId || "")
      if (!id) continue
      const existing = attemptMap.get(id)
      if (!existing || (existing.status === "in-progress" && a.status !== "in-progress")) {
        attemptMap.set(id, a)
      }
    }

    const exams = (orgExams as any[]).map((ex) => {
      const sched = getScheduleStatus(ex.settings || {})
      const att = attemptMap.get(String(ex._id))
      const scheduleStatus = sched.isAfterEnd ? "ended" : sched.isBeforeStart ? "upcoming" : "live"
      return {
        _id: String(ex._id),
        title: ex.title,
        examType: ex.examType,
        subject: ex.subject,
        class: ex.class,
        description: ex.description || "",
        duration: ex.duration,
        totalMarks: ex.totalMarks,
        passMarks: ex.passMarks,
        questionCount: ex.questionCount || 0,
        createdAt: ex.createdAt,
        settings: ex.settings || {},
        proctoring: ex.proctoring || {},
        scheduleStatus,
        startsInSeconds: sched.secondsUntilStart > 0 ? sched.secondsUntilStart : null,
        endsInSeconds: sched.secondsUntilEnd,
        attemptId: att ? String(att._id) : null,
        attemptStatus: att?.status || null,
        attemptScore: att?.score ?? null,
        attemptPercentage: att?.percentage !== undefined ? Math.round(Number(att.percentage)) : null,
        attemptPassed: att?.passed ?? null,
        resultsPublished: ex.settings?.resultsPublished === true,
        showResults: ex.settings?.showResults !== false || ex.settings?.resultsPublished === true,
      }
    })

    return NextResponse.json({
      exams,
      instituteName: institute.name,
      themeColor: institute.themeColor,
    })
  } catch (error) {
    console.error("[StudentUpcomingExams] Error:", error)
    return NextResponse.json({ error: "Failed to fetch organization exams." }, { status: 500 })
  }
}

