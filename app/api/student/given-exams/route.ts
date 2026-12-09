import { NextResponse } from "next/server"
import mongoose from "mongoose"
import { resolveVerifiedCoachingStudent } from "@/lib/studentAuth"
import Attempt from "@/models/Attempt"
import Exam from "@/models/Exam"

export async function GET(req: Request) {
  try {
    const auth = await resolveVerifiedCoachingStudent(req)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const { student } = auth

    const attempts = (await Attempt.find({ studentEmail: student.email })
      .select(
        "examId status score totalMarks percentage passed startedAt submittedAt proctoring.warnings"
      )
      .sort({ submittedAt: -1, startedAt: -1 })
      .lean()) as any[]

    const examIds = Array.from(
      new Set(
        attempts
          .map((a) => String(a.examId || ""))
          .filter((id) => mongoose.Types.ObjectId.isValid(id))
      )
    )

    const exams =
      examIds.length > 0
        ? await Exam.find({ _id: { $in: examIds } })
            .select("title examType subject class duration totalMarks passMarks isStudentPractice settings.showResults settings.resultsPublished")
            .lean()
        : []

    const examMap = new Map((exams as any[]).map((e) => [String(e._id), e]))

    const enriched = attempts.map((a) => {
      const ex = examMap.get(String(a.examId || ""))
      const startMs = a.startedAt ? new Date(a.startedAt).getTime() : 0
      const endMs = a.submittedAt ? new Date(a.submittedAt).getTime() : 0
      const timeTakenSeconds =
        startMs > 0 && endMs > startMs ? Math.round((endMs - startMs) / 1000) : null

      const resultsPublished = Boolean(!ex?.isStudentPractice && ex?.settings?.resultsPublished === true)
      const showResults = ex?.isStudentPractice
        ? true
        : ex?.settings?.showResults !== false || resultsPublished

      return {
        _id: String(a._id),
        examId: String(a.examId || ""),
        examTitle: ex?.title || "Deleted Exam",
        examType: ex?.examType || "CUSTOM",
        subject: ex?.subject || "",
        class: ex?.class || "",
        duration: ex?.duration || 0,
        isStudentPractice: Boolean(ex?.isStudentPractice),
        status: a.status,
        score: a.score ?? 0,
        totalMarks: a.totalMarks ?? ex?.totalMarks ?? 0,
        passMarks: ex?.passMarks ?? 0,
        percentage: Math.round(Number(a.percentage) || 0),
        passed: Boolean(a.passed),
        warnings: a.proctoring?.warnings || 0,
        startedAt: a.startedAt,
        submittedAt: a.submittedAt,
        timeTakenSeconds,
        resultsPublished,
        showResults,
      }
    })

    const completed = enriched.filter((a) => a.status !== "in-progress")
    const passedCount = completed.filter((a) => a.passed).length
    const avgPercentage =
      completed.length > 0
        ? Math.round(completed.reduce((sum, a) => sum + a.percentage, 0) / completed.length)
        : 0
    const bestPercentage =
      completed.length > 0 ? Math.max(...completed.map((a) => a.percentage)) : 0

    return NextResponse.json({
      attempts: enriched,
      summary: {
        totalGiven: completed.length,
        inProgress: enriched.length - completed.length,
        passedCount,
        avgPercentage,
        bestPercentage,
      },
    })
  } catch (error) {
    console.error("[StudentGivenExams] Error:", error)
    return NextResponse.json({ error: "Failed to load attempted exams." }, { status: 500 })
  }
}

