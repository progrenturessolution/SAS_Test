import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { handleSyllabusPdfRequest } from "@/lib/ai/syllabusParser"

export async function POST(req: Request) {
  try {
    const session = await getSession(req)
    const canParsePdf =
      session &&
      (["super_admin", "admin", "institute", "coaching_institute", "department"].includes(session.role) ||
        Boolean(session.instituteId))
    if (!canParsePdf) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    return await handleSyllabusPdfRequest(req)
  } catch (err: any) {
    console.error("[ParseSyllabusPdf] Error:", err)
    return NextResponse.json({ error: err?.message || "Internal server error" }, { status: 500 })
  }
}
