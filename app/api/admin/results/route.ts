import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import connectDB from "@/lib/mongodb"
import Attempt from "@/models/Attempt"
import Exam from "@/models/Exam"
import User from "@/models/User"

// GET /api/admin/results
export async function GET(req: Request) {
  const session = await getSession(req)
  const canViewResults = session && (
    ["super_admin", "admin", "institute", "coaching_institute"].includes(session.role) ||
    Boolean(session.instituteId)
  )
  if (!canViewResults) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  try {
    await connectDB()
    const { searchParams } = new URL(req.url)
    const examId = searchParams.get("examId")
    const candidateType = searchParams.get("candidateType")
    const fetchAll = searchParams.get("all") === "1" || searchParams.get("limit") === "all"
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1)
    const rawLimit = parseInt(searchParams.get("limit") || "50", 10)
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 50
    const skip = (page - 1) * limit

    let query: any = { status: { $ne: "in-progress" } }
    if (candidateType === "public") {
      query.candidateType = "public"
    } else if (candidateType === "institute") {
      query.$or = [
        { candidateType: "institute" },
        { candidateType: { $exists: false } },
        { candidateType: null },
      ]
    }
    if (session.instituteId) {
      const instituteExamQuery = {
        $or: [{ instituteId: session.instituteId }, { createdBy: session.id }],
      }
      if (examId) {
        const instituteExam = await Exam.findOne({ _id: examId, ...instituteExamQuery }, "_id").lean()
        if (!instituteExam) {
          return NextResponse.json({ error: "Exam does not belong to this institute." }, { status: 403 })
        }
        query.examId = instituteExam._id
      } else {
        const instExams = await Exam.find(instituteExamQuery, "_id").lean()
        query.examId = { $in: instExams.map((e) => e._id) }
      }
    } else if (examId) {
      query.examId = examId
    }

    const attemptCursor = Attempt.find(query).sort({ submittedAt: -1 })
    if (!fetchAll) {
      attemptCursor.skip(skip).limit(limit)
    }

    const [attempts, total] = await Promise.all([
      attemptCursor.lean(),
      Attempt.countDocuments(query),
    ])
    
    const examIds = [...new Set(attempts.map((a) => a.examId?.toString()).filter(Boolean))]
    const studentEmails = [...new Set(attempts.map((a) => String(a.studentEmail || "").trim().toLowerCase()).filter(Boolean))]
    const [exams, users] = await Promise.all([
      Exam.find({ _id: { $in: examIds } }, "title subject").lean(),
      studentEmails.length > 0
        ? User.find({ email: { $in: studentEmails } }, "email phone").lean()
        : Promise.resolve([]),
    ])
    const examMap = Object.fromEntries(exams.map((e) => [e._id.toString(), e]))
    const phoneMap = Object.fromEntries(
      (users as any[]).map((u) => [String(u.email || "").toLowerCase(), u.phone || ""])
    )

    const enriched = attempts.map((a: any) => ({
      ...a,
      examId: a.examId.toString(), // Keep as string for API response
      examTitle: examMap[a.examId?.toString()]?.title || "Unknown",
      examSubject: examMap[a.examId?.toString()]?.subject || "",
      studentPhone: a.studentPhone || phoneMap[String(a.studentEmail || "").toLowerCase()] || "",
      isGraded: !!a.isGraded,
      candidateType: a.candidateType || "institute",
    }))

    return NextResponse.json({ 
      results: enriched,
      pagination: {
        page: fetchAll ? 1 : page,
        limit: fetchAll ? enriched.length : limit,
        total,
        pages: fetchAll ? 1 : Math.ceil(total / limit),
      }
    })
  } catch (error) {
    console.error("Results error:", error)
    return NextResponse.json({ error: "Failed to fetch results" }, { status: 500 })
  }
}
