import { NextResponse } from "next/server"
import { resolveVerifiedCoachingStudent } from "@/lib/studentAuth"
import { handleSyllabusPdfRequest } from "@/lib/ai/syllabusParser"

export async function POST(req: Request) {
  try {
    const auth = await resolveVerifiedCoachingStudent(req)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    if (auth.student.remainingPracticeExams <= 0) {
      return NextResponse.json(
        { error: "Practice Entrance Exam limit reached. Ask your coaching admin to increase your quota." },
        { status: 403 }
      )
    }

    return await handleSyllabusPdfRequest(req)
  } catch (err: any) {
    console.error("[StudentParseSyllabusPdf] Error:", err)
    return NextResponse.json({ error: err?.message || "Internal server error" }, { status: 500 })
  }
}

