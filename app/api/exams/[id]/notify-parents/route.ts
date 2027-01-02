import { NextResponse } from "next/server"
import mongoose from "mongoose"
import { getSession } from "@/lib/auth"
import connectDB from "@/lib/mongodb"
import Exam from "@/models/Exam"
import Institute from "@/models/Institute"
import User from "@/models/User"
import Attempt from "@/models/Attempt"
import { isDepartmentSession, isTeamMemberSession } from "@/lib/tenantScope"
import {
  buildParentAbsentMessage,
  buildParentResultMessage,
  normalizeIndianPhone,
  sendTextBeeSms,
} from "@/lib/smsGateway"

const isValidObjectId = (id: string) =>
  mongoose.isValidObjectId(id) && /^[0-9a-fA-F]{24}$/.test(id)

interface RecipientItem {
  studentId: string
  name: string
  rollNumber: string
  email: string
  parentPhone: string
  normalizedPhone: string | null
  category: "present" | "absent"
  score?: number
  maxScore?: number
  percentage?: number
  passed?: boolean
  message: string
}

async function buildParentNotificationPlan(req: Request, examId: string) {
  const session = await getSession(req)
  const canManage =
    session &&
    (["super_admin", "admin", "institute", "coaching_institute", "department", "team_member"].includes(
      session.role
    ) ||
      Boolean(session.instituteId))
  if (!canManage || !session) {
    return { error: "Unauthorized", status: 401 as const }
  }

  if (!isValidObjectId(examId)) {
    return { error: "Exam not found", status: 404 as const }
  }

  await connectDB()
  const exam = (await Exam.findById(examId)
    .select("title totalMarks passMarks instituteId departmentId createdBy isStudentPractice")
    .lean()) as any
  if (!exam || exam.isStudentPractice) {
    return { error: "Exam not found", status: 404 as const }
  }

  // Enforce tenant scoping matching DELETE/PUT /api/exams/[id]
  if (isDepartmentSession(session)) {
    if (
      String(exam.instituteId || "") !== String(session.instituteId) ||
      String(exam.departmentId || "") !== String(session.departmentId)
    ) {
      return { error: "You can only notify parents for your department's exams.", status: 403 as const }
    }
  } else if (isTeamMemberSession(session)) {
    if (
      String(exam.instituteId || "") !== String(session.instituteId) ||
      String(exam.createdBy || "") !== String(session.id)
    ) {
      return { error: "You can only notify parents for exams created by you.", status: 403 as const }
    }
  } else if (
    session.role !== "super_admin" &&
    session.role !== "admin" &&
    (!session.instituteId || String(exam.instituteId || "") !== String(session.instituteId))
  ) {
    return { error: "You can only notify parents for your organization's exams.", status: 403 as const }
  }

  const targetInstituteId = exam.instituteId ? String(exam.instituteId) : session.instituteId || ""
  if (!targetInstituteId) {
    return { error: "This exam is not linked to an organization.", status: 400 as const }
  }

  const [institute, students, attempts] = await Promise.all([
    Institute.findById(targetInstituteId).select("name smsGateway").lean() as Promise<any>,
    User.find({
      role: "student",
      instituteId: targetInstituteId,
      isActive: { $ne: false },
      status: { $ne: "deactivated" },
      ...(exam.departmentId ? { departmentId: exam.departmentId } : {}),
    })
      .select("name email rollNumber parentPhone")
      .sort({ name: 1 })
      .lean() as Promise<any[]>,
    Attempt.find({
      examId,
      candidateType: { $ne: "public" },
      status: { $in: ["submitted", "auto-submitted", "graded"] },
    })
      .select("studentEmail rollNumber score maxScore percentage passed submittedAt")
      .sort({ submittedAt: -1 })
      .lean() as Promise<any[]>,
  ])

  const attemptByEmail = new Map<string, any>()
  const attemptByRoll = new Map<string, any>()
  for (const att of attempts) {
    const emailKey = String(att.studentEmail || "").trim().toLowerCase()
    const rollKey = String(att.rollNumber || "").trim().toLowerCase()
    if (emailKey && !attemptByEmail.has(emailKey)) attemptByEmail.set(emailKey, att)
    if (rollKey && !attemptByRoll.has(rollKey)) attemptByRoll.set(rollKey, att)
  }

  const present: RecipientItem[] = []
  const absent: RecipientItem[] = []
  let missingPhoneCount = 0

  for (const stu of students) {
    const emailKey = String(stu.email || "").trim().toLowerCase()
    const rollKey = String(stu.rollNumber || "").trim().toLowerCase()
    const rawParentPhone = String(stu.parentPhone || "").trim()
    const normalizedPhone = normalizeIndianPhone(rawParentPhone)
    if (!normalizedPhone) missingPhoneCount += 1

    const matchedAttempt =
      (emailKey ? attemptByEmail.get(emailKey) : null) ||
      (rollKey ? attemptByRoll.get(rollKey) : null)

    if (matchedAttempt) {
      const score = Number(matchedAttempt.score ?? 0)
      const maxScore = Number(matchedAttempt.maxScore ?? exam.totalMarks ?? 0)
      const percentage =
        matchedAttempt.percentage !== undefined && matchedAttempt.percentage !== null
          ? Number(matchedAttempt.percentage)
          : maxScore > 0
            ? Math.round((score / maxScore) * 100)
            : 0
      const passed =
        matchedAttempt.passed !== undefined && matchedAttempt.passed !== null
          ? Boolean(matchedAttempt.passed)
          : score >= Number(exam.passMarks || 0)

      present.push({
        studentId: String(stu._id),
        name: String(stu.name || "Student"),
        rollNumber: String(stu.rollNumber || ""),
        email: String(stu.email || ""),
        parentPhone: rawParentPhone,
        normalizedPhone,
        category: "present",
        score,
        maxScore,
        percentage,
        passed,
        message: buildParentResultMessage({
          studentName: String(stu.name || "Student"),
          examTitle: String(exam.title || "Exam"),
          score,
          maxScore,
          percentage,
          passed,
        }),
      })
    } else {
      absent.push({
        studentId: String(stu._id),
        name: String(stu.name || "Student"),
        rollNumber: String(stu.rollNumber || ""),
        email: String(stu.email || ""),
        parentPhone: rawParentPhone,
        normalizedPhone,
        category: "absent",
        message: buildParentAbsentMessage({
          studentName: String(stu.name || "Student"),
          examTitle: String(exam.title || "Exam"),
        }),
      })
    }
  }

  const gateway = institute?.smsGateway
  const hasApiKey = Boolean(String(gateway?.apiKey || "").trim())
  const isGatewayEnabled = Boolean(gateway?.enabled)
  const gatewayConfigured = hasApiKey && isGatewayEnabled
  const gatewayStatusMessage = !hasApiKey
    ? "No TextBee API Key saved yet. Go to Settings → Parent Result SMS Gateway, paste your API Key, and click Save SMS Gateway."
    : !isGatewayEnabled
      ? "Your TextBee API Key is saved, but the SMS Gateway toggle is currently Disabled in Settings. Turn it ON and click Save SMS Gateway."
      : ""

  return {
    status: 200 as const,
    examTitle: String(exam.title || "Exam"),
    instituteName: String(institute?.name || ""),
    gatewayConfigured,
    gatewayStatusMessage,
    gateway,
    present,
    absent,
    missingPhoneCount,
  }
}

// GET /api/exams/[id]/notify-parents - preview present/absent recipients and SMS text
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const plan = await buildParentNotificationPlan(req, id)
    if ("error" in plan) {
      return NextResponse.json({ error: plan.error }, { status: plan.status })
    }

    return NextResponse.json({
      examTitle: plan.examTitle,
      gatewayConfigured: plan.gatewayConfigured,
      gatewayStatusMessage: plan.gatewayStatusMessage,
      presentCount: plan.present.length,
      absentCount: plan.absent.length,
      missingPhoneCount: plan.missingPhoneCount,
      present: plan.present,
      absent: plan.absent,
    })
  } catch (err: any) {
    console.error("[NotifyParents GET] Error:", err)
    return NextResponse.json({ error: err?.message || "Internal server error" }, { status: 500 })
  }
}

// POST /api/exams/[id]/notify-parents - send SMS via the organization's TextBee gateway
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const body = await req.json().catch(() => ({}))
    const mode: "both" | "present" | "absent" =
      body?.mode === "present" || body?.mode === "absent" ? body.mode : "both"

    const plan = await buildParentNotificationPlan(req, id)
    if ("error" in plan) {
      return NextResponse.json({ error: plan.error }, { status: plan.status })
    }

    if (!plan.gatewayConfigured || !plan.gateway?.apiKey) {
      return NextResponse.json(
        {
          error:
            plan.gatewayStatusMessage ||
            "SMS Gateway is not configured yet. Go to Settings → Parent SMS Gateway and add your TextBee API Key.",
        },
        { status: 400 }
      )
    }

    const targets =
      mode === "present"
        ? plan.present
        : mode === "absent"
          ? plan.absent
          : [...plan.present, ...plan.absent]

    if (targets.length === 0) {
      return NextResponse.json({ error: "No matching students found to notify." }, { status: 400 })
    }

    const MAX_PER_REQUEST = 100
    if (targets.length > MAX_PER_REQUEST) {
      return NextResponse.json(
        {
          error: `Too many recipients (${targets.length}). Please send Present and Absent separately (max ${MAX_PER_REQUEST} per batch).`,
        },
        { status: 400 }
      )
    }

    const results: Array<{
      studentId: string
      name: string
      category: "present" | "absent"
      phone: string
      status: "sent" | "failed" | "skipped"
      error?: string
    }> = []

    let sentCount = 0
    let failedCount = 0
    let skippedCount = 0

    for (let i = 0; i < targets.length; i++) {
      const item = targets[i]
      if (!item.normalizedPhone) {
        skippedCount += 1
        results.push({
          studentId: item.studentId,
          name: item.name,
          category: item.category,
          phone: item.parentPhone,
          status: "skipped",
          error: "Missing or invalid parent phone number",
        })
        continue
      }

      const sendRes = await sendTextBeeSms({
        apiKey: String(plan.gateway.apiKey),
        deviceId: plan.gateway.deviceId || "",
        simSlotIndex: plan.gateway.simSlotIndex ?? null,
        recipient: item.normalizedPhone,
        message: item.message,
      })

      if (sendRes.ok) {
        sentCount += 1
        results.push({
          studentId: item.studentId,
          name: item.name,
          category: item.category,
          phone: item.normalizedPhone,
          status: "sent",
        })
      } else {
        failedCount += 1
        results.push({
          studentId: item.studentId,
          name: item.name,
          category: item.category,
          phone: item.normalizedPhone,
          status: "failed",
          error: sendRes.error || "Failed to send SMS",
        })
      }

      // Gentle delay between SMS calls to reduce SIM burst throttling
      if (i < targets.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 600))
      }
    }

    return NextResponse.json({
      ok: true,
      sentCount,
      failedCount,
      skippedCount,
      results,
    })
  } catch (err: any) {
    console.error("[NotifyParents POST] Error:", err)
    return NextResponse.json({ error: err?.message || "Internal server error" }, { status: 500 })
  }
}

