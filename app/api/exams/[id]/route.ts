import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import connectDB from "@/lib/mongodb"
import { getPublicExamCapacity, resolveExamInstitute } from "@/lib/examCapacity"
import { TAKE_EXAM_SELECT_EXCLUSION } from "@/lib/examLaunchCache"
import { getOrLoadSummaryExam, getOrLoadTakeExam, invalidateExamCache } from "@/lib/serverExamCache"
import Exam from "@/models/Exam"
import Department from "@/models/Department"
import GlobalSettings from "@/models/GlobalSettings"
import mongoose from "mongoose"
import { getExamStartDateTime, getExamEndDateTime } from "@/lib/examSchedule"
import { resolveExamMarksMetadata } from "@/lib/examEditHelper"
import { assertEditRegenerationAllowed } from "@/lib/examQuota"
import { assertTeamCanAccessExamType } from "@/lib/teamAuth"
import {
  extractEntranceSubjectsFromExamPayload,
  isDepartmentSession,
  isTeamMemberSession,
} from "@/lib/tenantScope"

const isValidObjectId = (id: string) => mongoose.isValidObjectId(id) && /^[0-9a-fA-F]{24}$/.test(id)

// GET /api/exams/[id]
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await connectDB()
    const { id } = await params
    if (!isValidObjectId(id)) {
      return NextResponse.json({ error: "Exam not found" }, { status: 404 })
    }

    const { searchParams } = new URL(req.url)
    const isSummary = searchParams.get("summary") === "1" || searchParams.get("summary") === "true"
    const isTakeMode = searchParams.get("mode") === "take"
    const wantCapacity = searchParams.get("capacity") !== "0"
    const skipLogo = searchParams.get("skipLogo") === "1" || searchParams.get("skipLogo") === "true"

    let exam: any = null

    if (isSummary) {
      // Summary mode for exam login / result lookup pages: aggregate question counts without transferring questions/SVGs
      exam = await getOrLoadSummaryExam(id, async () => {
        const aggregated = await Exam.aggregate([
          { $match: { _id: new mongoose.Types.ObjectId(id) } },
          {
            $project: {
              title: 1,
              examType: 1,
              subject: 1,
              class: 1,
              description: 1,
              instructions: 1,
              duration: 1,
              minDuration: 1,
              totalMarks: 1,
              passMarks: 1,
              status: 1,
              proctoring: 1,
              createdBy: 1,
              instituteId: 1,
              "settings.minDuration": 1,
              "settings.randomize": 1,
              "settings.showResults": 1,
              "settings.resultsPublished": 1,
              "settings.allowReview": 1,
              "settings.negativeMarking": 1,
              "settings.timingMode": 1,
              "settings.timingGroups": 1,
              "settings.allowCalculator": 1,
              "settings.enableCalculator": 1,
              "settings.startDate": 1,
              "settings.startTime": 1,
              "settings.endDate": 1,
              "settings.endTime": 1,
              "settings.proctoring": 1,
              sections: {
                $map: {
                  input: { $ifNull: ["$sections", []] },
                  as: "sec",
                  in: {
                    name: "$$sec.name",
                    title: "$$sec.title",
                    subject: "$$sec.subject",
                    duration: "$$sec.duration",
                    type: "$$sec.type",
                    questionCount: { $size: { $ifNull: ["$$sec.questions", []] } },
                  },
                },
              },
            },
          },
        ])
        const row = aggregated[0] || null
        if (row) {
          row.totalQuestions = Array.isArray(row.sections)
            ? row.sections.reduce((sum: number, s: any) => sum + (s.questionCount || 0), 0)
            : 0
        }
        return row
      })
    } else if (isTakeMode) {
      // Take mode omits answer keys, explanations, rubrics, and generator setup to shrink payload & protect answers
      exam = await getOrLoadTakeExam(id, () =>
        Exam.findById(id).select(TAKE_EXAM_SELECT_EXCLUSION).lean()
      )
    } else {
      exam = await Exam.findById(id).lean()
    }

    if (!exam) return NextResponse.json({ error: "Exam not found" }, { status: 404 })

    if (!isSummary && !isTakeMode && exam.settings?.competitiveGenerator) {
      const session = await getSession(req)
      const canReadGeneratorSetup = Boolean(
        session &&
          (session.role === "super_admin" ||
            session.role === "admin" ||
            (isTeamMemberSession(session)
              ? String(exam.instituteId || "") === String(session.instituteId) &&
                String(exam.createdBy) === String(session.id)
              : session.instituteId &&
                (String(exam.instituteId || "") === String(session.instituteId) ||
                  String(exam.createdBy) === String(session.id))))
      )
      if (!canReadGeneratorSetup) {
        delete exam.settings.competitiveGenerator
      }
    }

    // Attach coaching institute / college branding and department metadata if applicable
    try {
      const inst: any = await resolveExamInstitute(exam)
      if (inst) {
        exam.institute = {
          name: inst.name,
          code: inst.code,
          logo: skipLogo ? undefined : (inst.logo || null),
          themeColor: inst.themeColor || "#2D3A4A",
        }
        if (wantCapacity && !isTakeMode) {
          const capacity = await getPublicExamCapacity(exam, inst)
          if (capacity) {
            exam.publicAccessLimit = capacity
          }
        }
      }
      if (exam.departmentId) {
        const deptDoc: any = await Department.findById(exam.departmentId).select("name code").lean()
        if (deptDoc) {
          exam.department = { id: String(deptDoc._id), name: deptDoc.name, code: deptDoc.code }
          exam.departmentName = deptDoc.name
          exam.departmentCode = deptDoc.code
        }
      }
    } catch (instErr) {
      console.warn("[GetExam] Could not load institute branding:", instErr)
    }

    return NextResponse.json({ exam })
  } catch (error) {
    const err = error as { name?: string }
    if (err?.name === "CastError") {
      return NextResponse.json({ error: "Exam not found" }, { status: 404 })
    }
    console.error("Get exam error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

// PUT /api/exams/[id]
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession(req)
  const canManageExams = session && (
    ["admin", "institute", "super_admin", "coaching_institute", "department", "team_member"].includes(session.role) ||
    Boolean(session.instituteId)
  )
  if (!canManageExams) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  try {
    await connectDB()
    const { id } = await params
    if (!isValidObjectId(id)) return NextResponse.json({ error: "Exam not found" }, { status: 404 })
    const body = await req.json()
    const existingExam = await Exam.findById(id).lean()
    if (!existingExam) return NextResponse.json({ error: "Exam not found" }, { status: 404 })
    if (isDepartmentSession(session)) {
      if (
        String(existingExam.instituteId || "") !== String(session.instituteId) ||
        String((existingExam as any).departmentId || "") !== String(session.departmentId)
      ) {
        return NextResponse.json({ error: "You can only manage exams created by your department." }, { status: 403 })
      }
    } else if (isTeamMemberSession(session)) {
      if (
        String(existingExam.instituteId || "") !== String(session.instituteId) ||
        String(existingExam.createdBy || "") !== String(session.id)
      ) {
        return NextResponse.json({ error: "You can only edit or publish exams created by you." }, { status: 403 })
      }
      const existingCheck = await assertTeamCanAccessExamType(
        session,
        (existingExam as any).examType,
        extractEntranceSubjectsFromExamPayload(existingExam as any)
      )
      if (!existingCheck.ok) {
        return NextResponse.json({ error: existingCheck.error }, { status: existingCheck.status })
      }
      if (body.examType !== undefined || body.subject !== undefined || body.sections !== undefined || body.settings !== undefined) {
        const nextCheck = await assertTeamCanAccessExamType(
          session,
          body.examType ?? (existingExam as any).examType,
          extractEntranceSubjectsFromExamPayload({
            subject: body.subject ?? (existingExam as any).subject,
            sections: body.sections ?? (existingExam as any).sections,
            settings: body.settings ?? (existingExam as any).settings,
          })
        )
        if (!nextCheck.ok) {
          return NextResponse.json({ error: nextCheck.error }, { status: nextCheck.status })
        }
      }
    } else if (
      session.role !== "super_admin" &&
      session.role !== "admin" &&
      !(
        session.instituteId &&
        (
          String(existingExam.instituteId || "") === String(session.instituteId) ||
          String(existingExam.createdBy) === String(session.id)
        )
      )
    ) {
      return NextResponse.json({ error: "You can only edit exams created by your institute." }, { status: 403 })
    }

    if (session.instituteId && body.examType !== undefined) {
      const Institute = (await import("@/models/Institute")).default
      const institute = await Institute.findById(session.instituteId).select("limits").lean()
      const allowedExamTypes = Array.isArray(institute?.limits?.examTypes)
        ? institute.limits.examTypes.map((type) => String(type).trim().toUpperCase())
        : ["NEET", "JEE_MAIN", "JEE_ADVANCED", "MHT_CET", "MHT_CET_PCB", "CBSE_BOARD", "CUSTOM", "OTHER", "OTHER_EXAMS"]
      const examType = String(body.examType).trim().toUpperCase()

      const isCompetitive = ["NEET", "JEE_MAIN", "JEE_ADVANCED", "MHT_CET", "MHT_CET_PCB", "CBSE_BOARD", "COMPETITIVE"].includes(examType)
      const isStandardExam = ["CUSTOM", "EXAM", "DEPARTMENTAL"].includes(examType) || examType.startsWith("DEPARTMENTAL_")
      const isOtherExam = ["OTHER", "OTHER_EXAMS"].includes(examType)

      const hasCompAccess = allowedExamTypes.some((t) =>
        ["COMPETITIVE", "NEET", "JEE_MAIN", "JEE_ADVANCED", "MHT_CET", "MHT_CET_PCB", "CBSE_BOARD"].includes(t)
      )
      // Standard Exams section is always enabled for all organizations
      const hasExamAccess = true
      const hasOtherAccess = allowedExamTypes.some((t) => ["OTHER", "OTHER_EXAMS"].includes(t))

      const isAllowed =
        (isCompetitive && hasCompAccess) ||
        (isStandardExam && hasExamAccess) ||
        (isOtherExam && hasOtherAccess) ||
        allowedExamTypes.includes(examType)

      if (!isAllowed) {
        return NextResponse.json(
          { error: `This institute is not permitted to conduct ${examType.replaceAll("_", " ")} exams.` },
          { status: 403 }
        )
      }
      body.examType = examType
    }
    // All standard custom question types (including coding) are enabled across organizations
    
    // Properly handle nested settings update with Date conversion
    const regeneratedQuestions = Boolean(body?.regeneratedQuestions)
    const editRegenBatchId = typeof body?.editRegenBatchId === "string" ? body.editRegenBatchId.trim() : ""
    const alreadyChargedThisBatch = Boolean(
      editRegenBatchId &&
        (existingExam as any).lastChargedEditBatchId &&
        String((existingExam as any).lastChargedEditBatchId) === editRegenBatchId
    )
    const needsFallbackQuotaCharge = regeneratedQuestions && !alreadyChargedThisBatch

    if (needsFallbackQuotaCharge && existingExam.instituteId) {
      const quotaCheck = await assertEditRegenerationAllowed({
        editExamId: id,
        editRegenBatchId: editRegenBatchId || undefined,
        instituteId: String(existingExam.instituteId),
        departmentId: (existingExam as any).departmentId
          ? String((existingExam as any).departmentId)
          : undefined,
      })
      if (!quotaCheck.ok) {
        return NextResponse.json(
          { error: quotaCheck.error || "Exam quota limit reached for regenerating questions." },
          { status: quotaCheck.status }
        )
      }
    }

    const updateData = { ...body }
    delete updateData.createdBy
    delete updateData.createdByName
    delete updateData.createdByRole
    delete updateData.instituteId
    delete updateData.departmentId
    delete updateData.quotaConsumed
    delete updateData.editCount
    delete updateData.aiRegeneratedEditCount
    delete updateData.lastChargedEditBatchId
    delete updateData.editRegenBatchId
    delete updateData.isStudentPractice
    delete updateData.studentOwnerId
    delete updateData.regeneratedQuestions
    if (updateData.settings) {
      const mergedSettings = {
        ...((existingExam as any).settings || {}),
        ...updateData.settings,
      }
      if (updateData.settings.startDate) {
        mergedSettings.startDate = getExamStartDateTime(mergedSettings) || new Date(updateData.settings.startDate)
      }
      if (updateData.settings.endDate) {
        mergedSettings.endDate = getExamEndDateTime(mergedSettings) || new Date(updateData.settings.endDate)
      }
      updateData.settings = mergedSettings
    }
    
    if (Array.isArray(updateData.sections)) {
      const { normalizeStoredQuestion, toExamQuestionPayload } = await import("@/lib/ai/canonicalSchema")
      updateData.sections = updateData.sections.map((sec: any) => ({
        ...sec,
        questions: Array.isArray(sec.questions)
          ? sec.questions.map((q: any, qIdx: number) => ({
              ...q,
              ...toExamQuestionPayload(normalizeStoredQuestion(q, qIdx)),
            }))
          : [],
      }))
    }

    if (
      updateData.totalMarks !== undefined ||
      updateData.passMarks !== undefined ||
      updateData.passingPercentage !== undefined ||
      Array.isArray(updateData.sections)
    ) {
      const resolvedMarks = resolveExamMarksMetadata({
        totalMarks: updateData.totalMarks ?? existingExam.totalMarks,
        passMarks: updateData.passMarks,
        passingPercentage: updateData.passingPercentage,
        sections: Array.isArray(updateData.sections) ? updateData.sections : (existingExam as any).sections,
      })
      updateData.totalMarks = resolvedMarks.totalMarks
      if (updateData.passMarks !== undefined || updateData.passingPercentage !== undefined) {
        updateData.passMarks = resolvedMarks.passMarks
      }
    }

    const currentQuota = Math.max(1, Number((existingExam as any).quotaConsumed) || 1)
    const currentEdits = Math.max(0, Number((existingExam as any).editCount) || 0)
    const currentAiRegens = Math.max(0, Number((existingExam as any).aiRegeneratedEditCount) || 0)

    updateData.editCount = currentEdits + 1
    if (needsFallbackQuotaCharge) {
      updateData.quotaConsumed = currentQuota + 1
      updateData.aiRegeneratedEditCount = currentAiRegens + 1
      if (editRegenBatchId) {
        updateData.lastChargedEditBatchId = editRegenBatchId
      }
    }

    const exam = await Exam.findByIdAndUpdate(
      id,
      { $set: updateData },
      { returnDocument: "after", runValidators: true }
    )
    if (!exam) return NextResponse.json({ error: "Exam not found" }, { status: 404 })
    invalidateExamCache(id)
    return NextResponse.json({ exam })
  } catch (error) {
    console.error("Update exam error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

// DELETE /api/exams/[id]
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession(req)
  const canManageExams = session && (
    ["admin", "institute", "super_admin", "coaching_institute", "department", "team_member"].includes(session.role) ||
    Boolean(session.instituteId)
  )
  if (!canManageExams) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  try {
    await connectDB()
    const { id } = await params
    if (!isValidObjectId(id)) return NextResponse.json({ error: "Exam not found" }, { status: 404 })
    const existingExam = await Exam.findById(id).lean()
    if (!existingExam) return NextResponse.json({ error: "Exam not found" }, { status: 404 })
    if (isDepartmentSession(session)) {
      if (
        String(existingExam.instituteId || "") !== String(session.instituteId) ||
        String((existingExam as any).departmentId || "") !== String(session.departmentId)
      ) {
        return NextResponse.json({ error: "You can only delete exams created by your department." }, { status: 403 })
      }
    } else if (isTeamMemberSession(session)) {
      if (
        String(existingExam.instituteId || "") !== String(session.instituteId) ||
        String(existingExam.createdBy || "") !== String(session.id)
      ) {
        return NextResponse.json({ error: "You can only delete exams created by you." }, { status: 403 })
      }
      const deleteCheck = await assertTeamCanAccessExamType(session, (existingExam as any).examType)
      if (!deleteCheck.ok) {
        return NextResponse.json({ error: deleteCheck.error }, { status: deleteCheck.status })
      }
    } else if (
      session.role !== "super_admin" &&
      session.role !== "admin" &&
      !(
        session.instituteId &&
        (
          String(existingExam.instituteId || "") === String(session.instituteId) ||
          String(existingExam.createdBy) === String(session.id)
        )
      )
    ) {
      return NextResponse.json({ error: "You can only delete exams created by your institute." }, { status: 403 })
    }
    await Exam.findByIdAndDelete(id)
    invalidateExamCache(id)
    return NextResponse.json({ message: "Exam deleted" })
  } catch (error) {
    console.error("Delete exam error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
