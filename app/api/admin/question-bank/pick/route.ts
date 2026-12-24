import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { getExamSectionSource } from "@/lib/examEditHelper"
import { assertTeamCanAccessCompetitiveSubject, assertTeamFeaturePermission } from "@/lib/teamAuth"
import connectDB from "@/lib/mongodb"
import { assertEditRegenerationAllowed, recordEditRegenerationCharge } from "@/lib/examQuota"
import { executeQuestionBankRequest } from "@/lib/questionBankService"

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
    const isAvailabilityCheck = body?.action === "availability"
    const resolvedTarget = String(body?.examTarget || body?.exam || "NEET").trim()
    const isEntranceTarget = getExamSectionSource({ examType: resolvedTarget }) === "entrance"
    const requestedSubjects: string[] = Array.isArray(body?.subjects)
      ? body.subjects.map(String).filter(Boolean)
      : body?.subject
        ? [String(body.subject)]
        : []

    if (!isAvailabilityCheck) {
      const teamCheck = isEntranceTarget
        ? await assertTeamCanAccessCompetitiveSubject(session, requestedSubjects)
        : await assertTeamFeaturePermission(session, "other")
      if (!teamCheck.ok) {
        return NextResponse.json({ error: teamCheck.error }, { status: teamCheck.status })
      }
    }

    if (session.instituteId) {
      await connectDB()
      const Institute = (await import("@/models/Institute")).default
      const inst = await Institute.findById(session.instituteId).select("limits").lean()
      if (inst?.limits?.features && inst.limits.features.neetJeeGenerator === false) {
        return NextResponse.json(
          { error: "Entrance Exam Studio is not enabled in your institute plan. Please contact support." },
          { status: 403 }
        )
      }

      if (!isAvailabilityCheck && (body?.isEditSession || body?.editExamId)) {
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
    }

    const result = await executeQuestionBankRequest(body, {
      instituteId: session.instituteId ? String(session.instituteId) : undefined,
    })

    if (!result.success) {
      return NextResponse.json({ error: (result as any).error }, { status: (result as any).status || 400 })
    }

    if (!isAvailabilityCheck && body?.editExamId && body?.editRegenBatchId && ((result as any).questions?.length || 0) > 0) {
      await connectDB()
      await recordEditRegenerationCharge({
        editExamId: String(body.editExamId),
        editRegenBatchId: String(body.editRegenBatchId),
      })
    }

    return NextResponse.json(result)
  } catch (err: any) {
    console.error("[AdminQuestionBankPick] Error:", err)
    return NextResponse.json({ error: err?.message || "Failed to load Question Bank questions" }, { status: 500 })
  }
}

