import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { getExamSectionSource } from "@/lib/examEditHelper"
import {
  assertTeamCanAccessCompetitiveSubject,
  assertTeamFeaturePermission,
} from "@/lib/teamAuth"
import connectDB from "@/lib/mongodb"
import { runCompetitiveQuestionGeneration } from "@/lib/ai/competitiveRunner"
import {
  assertEditRegenerationAllowed,
  recordEditRegenerationCharge,
} from "@/lib/examQuota"

export async function POST(req: Request) {
  try {
    const session = await getSession(req)
    const canGenerate =
      session &&
      (["admin", "institute", "super_admin", "coaching_institute", "team_member"].includes(session.role) ||
        Boolean(session.instituteId))
    if (!canGenerate) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = await req.json()
    const resolvedTarget = String(body?.examTarget || body?.exam || "").trim()
    const isEntranceTarget = getExamSectionSource({ examType: resolvedTarget }) === "entrance"
    const teamCheck = isEntranceTarget
      ? await assertTeamCanAccessCompetitiveSubject(session, [String(body?.subject || "")])
      : await assertTeamFeaturePermission(session, "other")
    if (!teamCheck.ok) {
      return NextResponse.json({ error: teamCheck.error }, { status: teamCheck.status })
    }

    if (session.instituteId) {
      try {
        await connectDB()
        const Institute = (await import("@/models/Institute")).default
        const inst = await Institute.findById(session.instituteId).select("limits").lean()
        if (inst?.limits?.features && inst.limits.features.neetJeeGenerator === false) {
          return NextResponse.json(
            { error: "AI Question Studio is not enabled in your institute plan. Please contact support." },
            { status: 403 }
          )
        }
        const allowedExamTypes = Array.isArray(inst?.limits?.examTypes)
          ? inst.limits.examTypes.map((type: string) => String(type).trim().toUpperCase())
          : ["NEET", "JEE_MAIN", "JEE_ADVANCED", "MHT_CET", "MHT_CET_PCB", "CBSE_BOARD", "CUSTOM", "OTHER"]

        const hasCompetitiveAccess = allowedExamTypes.some((type: string) =>
          ["COMPETITIVE", "NEET", "JEE_MAIN", "JEE_ADVANCED", "MHT_CET", "MHT_CET_PCB", "CBSE_BOARD", "OTHER", "OTHER_EXAMS"].includes(type)
        )
        if (!hasCompetitiveAccess) {
          return NextResponse.json(
            { error: "Your institute does not have access to AI question generation. Contact administrator." },
            { status: 403 }
          )
        }
        if (body?.isEditSession || body?.editExamId) {
          const quotaCheck = await assertEditRegenerationAllowed({
            editExamId: body?.editExamId ? String(body.editExamId) : undefined,
            editRegenBatchId: body?.editRegenBatchId ? String(body.editRegenBatchId) : undefined,
            instituteId: String(session.instituteId),
            departmentId: session.departmentId,
          })
          if (!quotaCheck.ok) {
            return NextResponse.json(
              { error: quotaCheck.error || "Exam quota limit reached for regenerating questions." },
              { status: quotaCheck.status }
            )
          }
        }
      } catch (dbErr: any) {
        console.warn("[CompetitiveAI] Institute limits check warning:", dbErr.message)
      }
    }

    const response = await runCompetitiveQuestionGeneration(body)
    if (response.ok && body?.editExamId && body?.editRegenBatchId) {
      await connectDB()
      await recordEditRegenerationCharge({
        editExamId: String(body.editExamId),
        editRegenBatchId: String(body.editRegenBatchId),
      })
    }
    return response
  } catch (err: any) {
    console.error("[CompetitiveAI] Error:", err?.message || err)
    return NextResponse.json(
      { error: err?.message || "Failed to generate questions" },
      { status: 500 }
    )
  }
}
