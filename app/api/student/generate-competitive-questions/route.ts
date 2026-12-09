import { NextResponse } from "next/server"
import { resolveVerifiedCoachingStudent } from "@/lib/studentAuth"
import { runCompetitiveQuestionGeneration } from "@/lib/ai/competitiveRunner"
import {
  assertEditRegenerationAllowed,
  checkOrganizationExamQuota,
  recordEditRegenerationCharge,
} from "@/lib/examQuota"

export async function POST(req: Request) {
  try {
    const auth = await resolveVerifiedCoachingStudent(req)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const { student, institute } = auth

    if (institute.limits?.features?.neetJeeGenerator === false) {
      return NextResponse.json(
        { error: "Entrance Exam generator is disabled for your coaching organization." },
        { status: 403 }
      )
    }

    const body = await req.json()
    const isEditRegen = Boolean(body?.editExamId)

    if (isEditRegen) {
      const editQuotaCheck = await assertEditRegenerationAllowed({
        editExamId: String(body.editExamId),
        editRegenBatchId: body?.editRegenBatchId ? String(body.editRegenBatchId) : undefined,
        instituteId: institute._id,
        studentId: student._id,
      })
      if (!editQuotaCheck.ok) {
        return NextResponse.json(
          {
            error: editQuotaCheck.error || "Quota limit reached for regenerating questions.",
            quotaReached: true,
          },
          { status: editQuotaCheck.status }
        )
      }
    } else {
      if (student.remainingPracticeExams <= 0) {
        return NextResponse.json(
          {
            error: `Your practice Entrance Exam quota (${student.practiceExamsUsed}/${student.maxPracticeExams}) is full. Ask your coaching administrator to allow more exams.`,
            quotaReached: true,
          },
          { status: 403 }
        )
      }

      const orgQuotaCheck = await checkOrganizationExamQuota({ instituteId: institute._id })
      if (!orgQuotaCheck.ok) {
        return NextResponse.json(
          {
            error:
              orgQuotaCheck.error ||
              "Your coaching organization's exam quota limit has been reached. Please contact your coaching administrator.",
            quotaReached: true,
          },
          { status: 403 }
        )
      }
    }

    const response = await runCompetitiveQuestionGeneration(body)
    if (response.ok && body?.editExamId && body?.editRegenBatchId) {
      await recordEditRegenerationCharge({
        editExamId: String(body.editExamId),
        editRegenBatchId: String(body.editRegenBatchId),
        studentId: student._id,
      })
    }
    return response
  } catch (err: any) {
    console.error("[StudentCompetitiveAI] Error:", err?.message || err)
    return NextResponse.json(
      { error: err?.message || "Failed to generate questions" },
      { status: 500 }
    )
  }
}

