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
    const studentObjId = mongoose.Types.ObjectId.isValid(student._id)
      ? new mongoose.Types.ObjectId(student._id)
      : null

    const instMatchValues: unknown[] = instObjId ? [instObjId, institute._id] : [institute._id]
    const ownerMatchValues: unknown[] = studentObjId ? [studentObjId, student._id] : [student._id]

    const [orgExams, practiceExams, studentAttempts] = await Promise.all([
      Exam.aggregate([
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
            duration: 1,
            totalMarks: 1,
            passMarks: 1,
            createdAt: 1,
            "settings.showResults": 1,
            "settings.resultsPublished": 1,
            "settings.startDate": 1,
            "settings.startTime": 1,
            "settings.endDate": 1,
            "settings.endTime": 1,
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
      ]),
      Exam.aggregate([
        {
          $match: {
            isStudentPractice: true,
            studentOwnerId: { $in: ownerMatchValues },
          },
        },
        {
          $project: {
            title: 1,
            examType: 1,
            subject: 1,
            class: 1,
            duration: 1,
            totalMarks: 1,
            passMarks: 1,
            status: 1,
            createdAt: 1,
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
        { $sort: { createdAt: -1 } },
      ]),
      Attempt.find({ studentEmail: student.email })
        .select(
          "examId status score totalMarks percentage passed startedAt submittedAt proctoring.warnings"
        )
        .sort({ submittedAt: -1, startedAt: -1 })
        .lean(),
    ])

    const attemptByExamId = new Map<string, any>()
    for (const a of studentAttempts as any[]) {
      const eId = String(a.examId || "")
      if (!eId) continue
      const existing = attemptByExamId.get(eId)
      if (!existing || (existing.status === "in-progress" && a.status !== "in-progress")) {
        attemptByExamId.set(eId, a)
      }
    }

    const attemptExamIds = Array.from(
      new Set(
        (studentAttempts as any[])
          .map((a) => String(a.examId || ""))
          .filter((id) => mongoose.Types.ObjectId.isValid(id))
      )
    )
    const attemptExamDocs =
      attemptExamIds.length > 0
        ? await Exam.find({ _id: { $in: attemptExamIds } })
            .select("title examType subject isStudentPractice totalMarks passMarks duration settings.showResults settings.resultsPublished")
            .lean()
        : []
    const examMap = new Map((attemptExamDocs as any[]).map((e) => [String(e._id), e]))

    const completedAttempts = (studentAttempts as any[]).filter((a) => a.status !== "in-progress")
    const passedCount = completedAttempts.filter((a) => a.passed).length
    const avgPercentage =
      completedAttempts.length > 0
        ? Math.round(
            completedAttempts.reduce((sum, a) => sum + (Number(a.percentage) || 0), 0) /
              completedAttempts.length
          )
        : 0
    const bestPercentage =
      completedAttempts.length > 0
        ? Math.round(
            Math.max(...completedAttempts.map((a) => Number(a.percentage) || 0))
          )
        : 0

    const enrichedOrgExams = (orgExams as any[])
      .map((ex) => {
        const sched = getScheduleStatus(ex.settings || {})
        const att = attemptByExamId.get(String(ex._id))
        const scheduleStatus = sched.isAfterEnd ? "ended" : sched.isBeforeStart ? "upcoming" : "live"
        return {
          _id: String(ex._id),
          title: ex.title,
          examType: ex.examType,
          subject: ex.subject,
          class: ex.class,
          duration: ex.duration,
          totalMarks: ex.totalMarks,
          passMarks: ex.passMarks,
          questionCount: ex.questionCount || 0,
          settings: ex.settings || {},
          scheduleStatus,
          startsInSeconds: sched.secondsUntilStart > 0 ? sched.secondsUntilStart : null,
          endsInSeconds: sched.secondsUntilEnd,
          attemptId: att ? String(att._id) : null,
          attemptStatus: att?.status || null,
          resultsPublished: ex.settings?.resultsPublished === true,
          showResults: ex.settings?.showResults !== false || ex.settings?.resultsPublished === true,
        }
      })
      .filter((ex) => {
        if (ex.scheduleStatus === "ended") return false
        const isCompleted = ex.attemptStatus && ex.attemptStatus !== "in-progress"
        return !isCompleted
      })

    const formatAttemptPreview = (a: any) => {
      const ex = examMap.get(String(a.examId || ""))
      const resultsPublished = Boolean(!ex?.isStudentPractice && ex?.settings?.resultsPublished === true)
      const showResults = ex?.isStudentPractice
        ? true
        : ex?.settings?.showResults !== false || resultsPublished
      return {
        _id: String(a._id),
        examId: String(a.examId || ""),
        examTitle: ex?.title || "Exam",
        examType: ex?.examType || "CUSTOM",
        subject: ex?.subject || "",
        isStudentPractice: Boolean(ex?.isStudentPractice),
        status: a.status,
        score: a.score ?? 0,
        totalMarks: a.totalMarks ?? ex?.totalMarks ?? 0,
        percentage: Math.round(Number(a.percentage) || 0),
        passed: Boolean(a.passed),
        startedAt: a.startedAt,
        submittedAt: a.submittedAt,
        resultsPublished,
        showResults,
      }
    }

    const recentSlice = (studentAttempts as any[]).slice(0, 5).map(formatAttemptPreview)
    const recentIds = new Set(recentSlice.map((item) => item._id))
    const olderPublishedAttempts = (studentAttempts as any[])
      .slice(5)
      .filter((a) => {
        if (a.status === "in-progress" || recentIds.has(String(a._id))) return false
        const ex = examMap.get(String(a.examId || ""))
        return Boolean(!ex?.isStudentPractice && ex?.settings?.resultsPublished === true)
      })
      .map(formatAttemptPreview)
    const recentGiven = [...olderPublishedAttempts, ...recentSlice].slice(0, 6)

    return NextResponse.json({
      student,
      institute: {
        _id: institute._id,
        name: institute.name,
        code: institute.code,
        logo: institute.logo,
        themeColor: institute.themeColor,
        canUseEntranceGenerator: institute.limits?.features?.neetJeeGenerator !== false,
      },
      stats: {
        givenExamsCount: completedAttempts.length,
        inProgressCount: (studentAttempts as any[]).length - completedAttempts.length,
        orgUpcomingLiveCount: enrichedOrgExams.length,
        practiceCreatedCount: practiceExams.length,
        avgPercentage,
        bestPercentage,
        passedCount,
      },
      recentGiven,
      upcomingPreview: enrichedOrgExams.slice(0, 5),
      recentPracticeExams: (practiceExams as any[]).slice(0, 4).map((ex) => {
        const att = attemptByExamId.get(String(ex._id))
        return {
          _id: String(ex._id),
          title: ex.title,
          examType: ex.examType,
          subject: ex.subject,
          duration: ex.duration,
          totalMarks: ex.totalMarks,
          questionCount: ex.questionCount || 0,
          createdAt: ex.createdAt,
          attemptId: att ? String(att._id) : null,
          attemptStatus: att?.status || null,
          percentage: att ? Math.round(Number(att.percentage) || 0) : null,
        }
      }),
    })
  } catch (error) {
    console.error("[StudentOverview] Error:", error)
    return NextResponse.json({ error: "Failed to load student overview." }, { status: 500 })
  }
}

