import mongoose from "mongoose"
import Exam from "@/models/Exam"
import Institute from "@/models/Institute"
import Department from "@/models/Department"
import User from "@/models/User"

export interface OrgExamQuotaUsage {
  totalQuotaUsed: number
  orgQuotaUsed: number
  studentPracticeQuotaUsed: number
  orgExamDocsCount: number
  studentPracticeDocsCount: number
}

export function buildInstituteExamMatchConditions(
  instituteId: string,
  adminUserId?: unknown
): Record<string, unknown>[] {
  const instObjId = mongoose.Types.ObjectId.isValid(instituteId)
    ? new mongoose.Types.ObjectId(instituteId)
    : null
  const conditions: Record<string, unknown>[] = [
    { instituteId },
    { instituteId: String(instituteId) },
    ...(instObjId ? [{ instituteId: instObjId }] : []),
  ]

  if (adminUserId) {
    const adminIdStr = String(adminUserId)
    const adminObjId = mongoose.Types.ObjectId.isValid(adminIdStr)
      ? new mongoose.Types.ObjectId(adminIdStr)
      : null
    conditions.push({ createdBy: adminIdStr })
    if (adminObjId) {
      conditions.push({ createdBy: adminObjId })
    }
  }

  return conditions
}

/**
 * Computes exact exam quota usage for an organization across:
 * - organization-created exams (including AI-regenerated edit increments)
 * - student-created self-practice exams (including AI-regenerated edit increments)
 */
export async function getInstituteExamQuotaUsage(
  instituteId: string,
  adminUserId?: unknown
): Promise<OrgExamQuotaUsage> {
  if (!instituteId) {
    return {
      totalQuotaUsed: 0,
      orgQuotaUsed: 0,
      studentPracticeQuotaUsed: 0,
      orgExamDocsCount: 0,
      studentPracticeDocsCount: 0,
    }
  }

  const conditions = buildInstituteExamMatchConditions(instituteId, adminUserId)
  const agg = await Exam.aggregate<{
    _id: null
    totalQuotaUsed: number
    orgQuotaUsed: number
    studentPracticeQuotaUsed: number
    orgExamDocsCount: number
    studentPracticeDocsCount: number
  }>([
    { $match: { $or: conditions } },
    {
      $project: {
        isPractice: { $eq: ["$isStudentPractice", true] },
        quotaUnits: {
          $cond: [
            { $gt: [{ $ifNull: ["$quotaConsumed", 1] }, 1] },
            { $ifNull: ["$quotaConsumed", 1] },
            1,
          ],
        },
      },
    },
    {
      $group: {
        _id: null,
        totalQuotaUsed: { $sum: "$quotaUnits" },
        orgQuotaUsed: {
          $sum: { $cond: ["$isPractice", 0, "$quotaUnits"] },
        },
        studentPracticeQuotaUsed: {
          $sum: { $cond: ["$isPractice", "$quotaUnits", 0] },
        },
        orgExamDocsCount: {
          $sum: { $cond: ["$isPractice", 0, 1] },
        },
        studentPracticeDocsCount: {
          $sum: { $cond: ["$isPractice", 1, 0] },
        },
      },
    },
  ])

  const row = agg[0]
  return {
    totalQuotaUsed: Number(row?.totalQuotaUsed || 0),
    orgQuotaUsed: Number(row?.orgQuotaUsed || 0),
    studentPracticeQuotaUsed: Number(row?.studentPracticeQuotaUsed || 0),
    orgExamDocsCount: Number(row?.orgExamDocsCount || 0),
    studentPracticeDocsCount: Number(row?.studentPracticeDocsCount || 0),
  }
}

export async function getDepartmentExamQuotaUsage(
  instituteId: string,
  departmentId: string
): Promise<number> {
  if (!instituteId || !departmentId) return 0
  const instMatches: unknown[] = mongoose.Types.ObjectId.isValid(instituteId)
    ? [new mongoose.Types.ObjectId(instituteId), instituteId]
    : [instituteId]
  const deptMatches: unknown[] = mongoose.Types.ObjectId.isValid(departmentId)
    ? [new mongoose.Types.ObjectId(departmentId), departmentId]
    : [departmentId]

  const agg = await Exam.aggregate<{ _id: null; used: number }>([
    {
      $match: {
        instituteId: { $in: instMatches },
        departmentId: { $in: deptMatches },
      },
    },
    {
      $group: {
        _id: null,
        used: {
          $sum: {
            $cond: [
              { $gt: [{ $ifNull: ["$quotaConsumed", 1] }, 1] },
              { $ifNull: ["$quotaConsumed", 1] },
              1,
            ],
          },
        },
      },
    },
  ])

  return Number(agg[0]?.used || 0)
}

export async function getStudentPracticeQuotaTotals(studentId: string): Promise<{
  practiceExamsUsed: number
  maxPracticeExams: number
  remainingPracticeExams: number
}> {
  if (!studentId || !mongoose.Types.ObjectId.isValid(studentId)) {
    return { practiceExamsUsed: 0, maxPracticeExams: 0, remainingPracticeExams: 0 }
  }
  const studentObjId = new mongoose.Types.ObjectId(studentId)
  const [userDoc, examSum] = await Promise.all([
    User.findById(studentObjId).select("maxPracticeExams practiceExamsUsed").lean() as Promise<any>,
    Exam.aggregate<{ _id: null; total: number }>([
      {
        $match: {
          isStudentPractice: true,
          studentOwnerId: { $in: [studentObjId, studentId] },
        },
      },
      {
        $group: {
          _id: null,
          total: {
            $sum: {
              $cond: [
                { $gt: [{ $ifNull: ["$quotaConsumed", 1] }, 1] },
                { $ifNull: ["$quotaConsumed", 1] },
                1,
              ],
            },
          },
        },
      },
    ]),
  ])

  const maxPracticeExams =
    typeof userDoc?.maxPracticeExams === "number" ? Math.max(0, userDoc.maxPracticeExams) : 5
  const liveSum = Number(examSum[0]?.total || 0)
  const storedUsed = Math.max(0, Number(userDoc?.practiceExamsUsed) || 0)
  const practiceExamsUsed = Math.max(storedUsed, liveSum)

  return {
    practiceExamsUsed,
    maxPracticeExams,
    remainingPracticeExams: Math.max(0, maxPracticeExams - practiceExamsUsed),
  }
}

export async function checkOrganizationExamQuota(params: {
  instituteId?: string | null
  departmentId?: string | null
}): Promise<{
  ok: boolean
  status: number
  error?: string
  used: number
  maxExams: number
  remaining: number
  usage: OrgExamQuotaUsage
}> {
  const emptyUsage: OrgExamQuotaUsage = {
    totalQuotaUsed: 0,
    orgQuotaUsed: 0,
    studentPracticeQuotaUsed: 0,
    orgExamDocsCount: 0,
    studentPracticeDocsCount: 0,
  }

  if (!params.instituteId) {
    return { ok: true, status: 200, used: 0, maxExams: 999999, remaining: 999999, usage: emptyUsage }
  }

  const institute = (await Institute.findById(params.instituteId)
    .select("limits adminUserId status validUntil")
    .lean()) as any

  if (!institute) {
    return {
      ok: false,
      status: 404,
      error: "Organization account not found.",
      used: 0,
      maxExams: 0,
      remaining: 0,
      usage: emptyUsage,
    }
  }

  if (institute.status !== "active") {
    return {
      ok: false,
      status: 403,
      error: "Your organization account is currently suspended or inactive.",
      used: 0,
      maxExams: 0,
      remaining: 0,
      usage: emptyUsage,
    }
  }

  if (institute.validUntil && new Date(institute.validUntil).getTime() < Date.now()) {
    return {
      ok: false,
      status: 403,
      error: "Your organization subscription has expired. Contact platform administrator.",
      used: 0,
      maxExams: 0,
      remaining: 0,
      usage: emptyUsage,
    }
  }

  const maxExams = typeof institute.limits?.maxExams === "number" ? institute.limits.maxExams : 20
  const usage = await getInstituteExamQuotaUsage(String(institute._id), institute.adminUserId)

  if (params.departmentId) {
    const deptDoc = (await Department.findById(params.departmentId).select("limits status").lean()) as any
    if (!deptDoc || deptDoc.status === "suspended") {
      return {
        ok: false,
        status: 403,
        error: "Your department account is suspended or unavailable.",
        used: usage.totalQuotaUsed,
        maxExams,
        remaining: Math.max(0, maxExams - usage.totalQuotaUsed),
        usage,
      }
    }
    const deptMaxExams = Number(deptDoc.limits?.maxExams || 0)
    if (deptMaxExams > 0) {
      const deptUsed = await getDepartmentExamQuotaUsage(String(institute._id), String(params.departmentId))
      if (deptUsed >= deptMaxExams) {
        return {
          ok: false,
          status: 403,
          error: `Department exam quota reached (${deptUsed}/${deptMaxExams}). Contact your College administrator.`,
          used: deptUsed,
          maxExams: deptMaxExams,
          remaining: 0,
          usage,
        }
      }
    }
  }

  const remaining = Math.max(0, maxExams - usage.totalQuotaUsed)
  if (usage.totalQuotaUsed >= maxExams) {
    return {
      ok: false,
      status: 403,
      error: `Organization exam quota reached (${usage.totalQuotaUsed}/${maxExams} used across org & student exams). Contact administrator to increase quota.`,
      used: usage.totalQuotaUsed,
      maxExams,
      remaining: 0,
      usage,
    }
  }

  return {
    ok: true,
    status: 200,
    used: usage.totalQuotaUsed,
    maxExams,
    remaining,
    usage,
  }
}

/**
 * Verifies whether AI question generation/regeneration during an exam edit is permitted.
 * Multi-request generation runs share an `editRegenBatchId` so continuation batches within
 * the same click are allowed cleanly without re-checking against a just-consumed slot.
 */
export async function assertEditRegenerationAllowed(params: {
  editExamId?: string | null
  editRegenBatchId?: string | null
  instituteId?: string | null
  departmentId?: string | null
  studentId?: string | null
}): Promise<{ ok: boolean; status: number; error?: string; alreadyChargedBatch?: boolean }> {
  const { editExamId, editRegenBatchId, instituteId, departmentId, studentId } = params

  if (editExamId && mongoose.Types.ObjectId.isValid(editExamId)) {
    const existingExam = (await Exam.findById(editExamId)
      .select("instituteId departmentId isStudentPractice studentOwnerId lastChargedEditBatchId")
      .lean()) as any

    if (existingExam) {
      if (studentId && (!existingExam.isStudentPractice || String(existingExam.studentOwnerId || "") !== studentId)) {
        return { ok: false, status: 403, error: "Practice exam not found in your account." }
      }
      if (
        editRegenBatchId &&
        existingExam.lastChargedEditBatchId &&
        String(existingExam.lastChargedEditBatchId) === String(editRegenBatchId)
      ) {
        return { ok: true, status: 200, alreadyChargedBatch: true }
      }

      const targetInst = existingExam.instituteId ? String(existingExam.instituteId) : instituteId
      const targetDept = existingExam.departmentId ? String(existingExam.departmentId) : departmentId

      if (studentId) {
        const stuQuota = await getStudentPracticeQuotaTotals(studentId)
        if (stuQuota.remainingPracticeExams <= 0) {
          return {
            ok: false,
            status: 403,
            error: `Your practice Entrance Exam quota (${stuQuota.practiceExamsUsed}/${stuQuota.maxPracticeExams}) is full. Ask your coaching administrator to allow more exams.`,
          }
        }
      }

      const orgCheck = await checkOrganizationExamQuota({
        instituteId: targetInst,
        departmentId: targetDept,
      })
      if (!orgCheck.ok) {
        return { ok: false, status: orgCheck.status, error: orgCheck.error }
      }
      return { ok: true, status: 200, alreadyChargedBatch: false }
    }
  }

  if (studentId) {
    const stuQuota = await getStudentPracticeQuotaTotals(studentId)
    if (stuQuota.remainingPracticeExams <= 0) {
      return {
        ok: false,
        status: 403,
        error: `Your practice Entrance Exam quota (${stuQuota.practiceExamsUsed}/${stuQuota.maxPracticeExams}) is full. Ask your coaching administrator to allow more exams.`,
      }
    }
  }

  const orgCheck = await checkOrganizationExamQuota({ instituteId, departmentId })
  if (!orgCheck.ok) {
    return { ok: false, status: orgCheck.status, error: orgCheck.error }
  }
  return { ok: true, status: 200, alreadyChargedBatch: false }
}

/**
 * Records +1 quota usage once per AI-regeneration batch (`editRegenBatchId`) on an edited exam.
 * Uses explicit numeric read + 1 (not bare $inc on missing legacy fields) so exams created before
 * `quotaConsumed` existed also increment accurately from 1 -> 2 -> 3.
 */
export async function recordEditRegenerationCharge(params: {
  editExamId?: string | null
  editRegenBatchId?: string | null
  studentId?: string | null
}): Promise<{ charged: boolean; quotaConsumed?: number }> {
  const { editExamId, editRegenBatchId, studentId } = params
  if (!editExamId || !editRegenBatchId || !mongoose.Types.ObjectId.isValid(editExamId)) {
    return { charged: false }
  }

  const existing = (await Exam.findById(editExamId)
    .select("lastChargedEditBatchId quotaConsumed aiRegeneratedEditCount isStudentPractice studentOwnerId")
    .lean()) as any

  if (!existing) return { charged: false }
  if (String(existing.lastChargedEditBatchId || "") === String(editRegenBatchId)) {
    return { charged: false, quotaConsumed: Math.max(1, Number(existing.quotaConsumed) || 1) }
  }
  if (studentId && (!existing.isStudentPractice || String(existing.studentOwnerId || "") !== studentId)) {
    return { charged: false }
  }

  const currentQuota = Math.max(1, Number(existing.quotaConsumed) || 1)
  const currentAiRegens = Math.max(0, Number(existing.aiRegeneratedEditCount) || 0)
  const nextQuota = currentQuota + 1
  const nextAiRegens = currentAiRegens + 1

  const updated = (await Exam.findOneAndUpdate(
    {
      _id: existing._id,
      $or: [
        { lastChargedEditBatchId: { $ne: String(editRegenBatchId) } },
        { lastChargedEditBatchId: { $exists: false } },
      ],
    },
    {
      $set: {
        lastChargedEditBatchId: String(editRegenBatchId),
        quotaConsumed: nextQuota,
        aiRegeneratedEditCount: nextAiRegens,
      },
    },
    { new: true }
  ).lean()) as any

  if (!updated) {
    return { charged: false }
  }

  const ownerId = studentId || (existing.isStudentPractice && existing.studentOwnerId ? String(existing.studentOwnerId) : "")
  if (ownerId && mongoose.Types.ObjectId.isValid(ownerId)) {
    const stuTotals = await getStudentPracticeQuotaTotals(ownerId)
    await User.updateOne(
      { _id: new mongoose.Types.ObjectId(ownerId) },
      { $set: { practiceExamsUsed: stuTotals.practiceExamsUsed } }
    ).catch(() => {})
  }

  return { charged: true, quotaConsumed: nextQuota }
}
