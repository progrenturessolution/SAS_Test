import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import connectDB from "@/lib/mongodb"
import { assertTeamCanAccessCompetitiveSubject, assertTeamFeaturePermission } from "@/lib/teamAuth"
import { executeQuestionBankParseRequest } from "@/lib/questionBankParseHandler"

export async function POST(req: Request) {
  try {
    const session = await getSession(req)
    const canParse =
      session &&
      (["admin", "institute", "super_admin", "coaching_institute", "team_member"].includes(
        session.role
      ) ||
        Boolean(session.instituteId))
    if (!canParse) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const entranceCheck = await assertTeamFeaturePermission(session, "entrance")
    if (!entranceCheck.ok) {
      return NextResponse.json({ error: entranceCheck.error }, { status: entranceCheck.status })
    }

    if (session.instituteId) {
      await connectDB()
      const Institute = (await import("@/models/Institute")).default
      const inst = await Institute.findById(session.instituteId).select("status validUntil limits").lean()
      const isExpired = Boolean(inst?.validUntil && new Date(inst.validUntil).getTime() < Date.now())
      if (!inst || inst.status === "suspended" || inst.status === "expired" || isExpired) {
        return NextResponse.json(
          { error: "Your coaching organization account is suspended or expired." },
          { status: 403 }
        )
      }
      if (inst.limits?.features && inst.limits.features.neetJeeGenerator === false) {
        return NextResponse.json(
          { error: "Entrance Exam Studio is not enabled in your institute plan. Please contact support." },
          { status: 403 }
        )
      }
    }

    return await executeQuestionBankParseRequest(req, {
      checkExistingInBank: false,
      beforeParse: async ({ uploadScope, subject }) => {
        if (uploadScope === "subject_wise" && subject && subject !== "AUTO") {
          const subjectCheck = await assertTeamCanAccessCompetitiveSubject(session, [subject])
          if (!subjectCheck.ok) {
            return NextResponse.json({ error: subjectCheck.error }, { status: subjectCheck.status })
          }
        }
        return null
      },
    })
  } catch (err: any) {
    const errMsg = String(err?.message || "Failed to extract questions from uploaded paper")
    const isRecitation = /RECITATION/i.test(errMsg)
    const isAllKeysFailed = !isRecitation && /Gemini API key\(s\) failed/i.test(errMsg)
    const isQuotaError = /429|quota|resource_exhausted|rate/i.test(errMsg)
    console.error("[EntrancePaper][Parse] Error:", err)
    return NextResponse.json(
      {
        error: errMsg,
        ...(isRecitation ? { recitationBlocked: true } : {}),
        ...(isAllKeysFailed ? { allKeysFailed: true } : {}),
      },
      { status: isRecitation ? 422 : isAllKeysFailed ? (isQuotaError ? 429 : 503) : 500 }
    )
  }
}

