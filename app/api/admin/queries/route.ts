import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import connectDB, { invalidateMongoCache } from "@/lib/mongodb"
import SupportQuery from "@/models/SupportQuery"
import Institute from "@/models/Institute"
import GlobalSettings from "@/models/GlobalSettings"
import {
  AUTO_REPLY_SENDER_NAME,
  buildSupportAutoReplyMessage,
  DEFAULT_SUPPORT_AUTO_REPLY_CONFIG,
} from "@/lib/supportAutoReply"
import {
  emitSupportAutoReplyUpdated,
  emitSupportQueryCreated,
} from "@/lib/supportSocketServer"
import { isDepartmentSession, isTeamMemberSession } from "@/lib/tenantScope"

async function getSupportAutoReplyConfig() {
  const settingsDoc = (await GlobalSettings.findOne()
    .select("supportAutoReply")
    .lean()) as { supportAutoReply?: Partial<typeof DEFAULT_SUPPORT_AUTO_REPLY_CONFIG> } | null
  return {
    enabled: settingsDoc?.supportAutoReply?.enabled ?? DEFAULT_SUPPORT_AUTO_REPLY_CONFIG.enabled,
    soundEnabled: settingsDoc?.supportAutoReply?.soundEnabled ?? DEFAULT_SUPPORT_AUTO_REPLY_CONFIG.soundEnabled,
    customMessage: settingsDoc?.supportAutoReply?.customMessage || "",
  }
}

// GET /api/admin/queries - Get queries
export async function GET(req: Request) {
  try {
    const session = await getSession(req)
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
    if (session.role === "department" || isDepartmentSession(session) || isTeamMemberSession(session)) {
      return NextResponse.json(
        { error: "Access restricted: Only the Organization Admin has access to Contact Support." },
        { status: 403 }
      )
    }

    const isSuperAdmin = session.role === "super_admin" || (session.role === "admin" && !session.instituteId)
    const { searchParams } = new URL(req.url)
    const status = searchParams.get("status")

    const runQuery = async () => {
      await connectDB()

      if (isSuperAdmin) {
        const filter: any = {}
        if (status && status !== "all") {
          filter.status = status
        }

        const [rawQueries, unreadCount, pendingCount, autoReplySettings] = await Promise.all([
          SupportQuery.find(filter)
            .populate("instituteId", "name code phone email city")
            .sort({ createdAt: -1 })
            .limit(200)
            .lean(),
          SupportQuery.countDocuments({ isReadByAdmin: false }),
          SupportQuery.countDocuments({ status: "pending" }),
          getSupportAutoReplyConfig(),
        ])

        const queries = rawQueries.map((q: any) => ({
          ...q,
          instituteName: q.instituteId?.name || q.instituteName || "Organization",
          instituteCode: q.instituteId?.code || q.instituteCode || "",
          instituteCity: q.instituteId?.city || "",
          contactEmail: q.contactEmail || q.instituteId?.email || "",
          contactPhone: q.contactPhone || q.instituteId?.phone || "",
        }))

        return {
          success: true,
          isSuperAdmin: true,
          queries,
          unreadCount,
          pendingCount,
          autoReplySettings,
        }
      }

      // Coaching institute: only their own queries
      if (!session.instituteId) {
        return { error: "No organization linked", statusCode: 403 as const }
      }

      const [queries, autoReplySettings] = await Promise.all([
        SupportQuery.find({ instituteId: session.instituteId })
          .sort({ createdAt: -1 })
          .lean(),
        getSupportAutoReplyConfig(),
      ])

      const unreadCount = queries.filter((q) => q.isReadByInstitute === false).length

      return {
        success: true,
        isSuperAdmin: false,
        queries,
        unreadReplies: unreadCount,
        unreadCount,
        autoReplySettings,
        institute: {
          id: session.instituteId,
          name: session.instituteName || "Organization",
          code: session.instituteCode || "",
        },
      }
    }

    let payload: Awaited<ReturnType<typeof runQuery>>
    try {
      payload = await runQuery()
    } catch (firstErr: any) {
      const msg = String(firstErr?.message || "")
      const isNetworkBlip =
        msg.includes("ENOTFOUND") ||
        msg.includes("EAI_AGAIN") ||
        String(firstErr?.name || "").includes("MongoNetworkError") ||
        String(firstErr?.name || "").includes("MongoServerSelectionError")
      if (!isNetworkBlip) throw firstErr
      invalidateMongoCache()
      payload = await runQuery()
    }

    if ("statusCode" in payload) {
      return NextResponse.json({ error: payload.error }, { status: payload.statusCode })
    }
    return NextResponse.json(payload)
  } catch (error: any) {
    const msg = String(error?.message || "Failed to fetch queries")
    const isOffline =
      msg.includes("ENOTFOUND") ||
      msg.includes("EAI_AGAIN") ||
      String(error?.name || "").includes("MongoNetworkError") ||
      String(error?.name || "").includes("MongoServerSelectionError")
    if (isOffline) {
      console.warn("GET /api/admin/queries temporary DB connectivity warning:", msg)
      return NextResponse.json({ error: "Database temporarily unreachable. Retrying shortly." }, { status: 503 })
    }
    console.error("GET /api/admin/queries error:", error)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

// POST /api/admin/queries - Submit a new query from an organization
export async function POST(req: Request) {
  try {
    const session = await getSession(req)
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
    if (session.role === "department" || isDepartmentSession(session) || isTeamMemberSession(session)) {
      return NextResponse.json(
        { error: "Access restricted: Only the Organization Admin has access to Contact Support." },
        { status: 403 }
      )
    }

    let instituteId = session.instituteId
    let instituteName = session.instituteName || "Organization"
    let instituteCode = session.instituteCode || ""
    let instituteCity = ""

    await connectDB()

    if (instituteId) {
      const inst = await Institute.findById(instituteId).select("name code city email phone").lean()
      if (inst) {
        instituteName = inst.name || instituteName
        instituteCode = inst.code || instituteCode
        instituteCity = (inst as any).city || ""
      }
    } else if (session.role === "institute") {
      const inst = await Institute.findOne({ adminUserId: session.id }).select("name code city email phone").lean()
      if (inst) {
        instituteId = inst._id.toString()
        instituteName = inst.name || instituteName
        instituteCode = inst.code || instituteCode
        instituteCity = (inst as any).city || ""
      }
    }

    if (!instituteId) {
      return NextResponse.json({ error: "Only organizations can submit support queries" }, { status: 403 })
    }

    const body = await req.json()
    const { subject, category, message, contactEmail, contactPhone } = body

    if (!subject || !subject.trim()) {
      return NextResponse.json({ error: "Subject is required" }, { status: 400 })
    }
    if (!message || !message.trim()) {
      return NextResponse.json({ error: "Message is required" }, { status: 400 })
    }

    const email = (contactEmail || session.email || "").trim()
    const phone = (contactPhone || "").trim()
    const autoReplyConfig = await getSupportAutoReplyConfig()
    const autoReplyEnabled = autoReplyConfig.enabled !== false

    const now = new Date()
    const autoReplyMessage = autoReplyEnabled
      ? buildSupportAutoReplyMessage({
          instituteName,
          category,
          subject: subject.trim(),
          message: message.trim(),
          customMessage: autoReplyConfig.customMessage,
        })
      : ""

    const query = await SupportQuery.create({
      instituteId,
      instituteName,
      instituteCode,
      contactEmail: email,
      contactPhone: phone,
      submittedBy: session.id,
      submittedByName: session.name || "Institute Admin",
      subject: subject.trim(),
      category: category || "general",
      message: message.trim(),
      // Keep status pending and unread by admin even when instant auto-reply runs so admins still act on it
      status: "pending",
      isReadByAdmin: false,
      isReadByInstitute: !autoReplyEnabled,
      ...(autoReplyEnabled
        ? {
            adminReply: autoReplyMessage,
            adminRepliedAt: new Date(now.getTime() + 400),
            adminRepliedByName: AUTO_REPLY_SENDER_NAME,
            replies: [
              {
                senderRole: "admin",
                senderName: AUTO_REPLY_SENDER_NAME,
                message: autoReplyMessage,
                createdAt: new Date(now.getTime() + 400),
                isRead: false,
                isAutoReply: true,
              },
            ],
          }
        : {}),
    })

    const socketEmitted = emitSupportQueryCreated({
      query: {
        ...query.toObject(),
        instituteCity,
      },
      autoReplied: autoReplyEnabled,
    })

    const categoryLabels: Record<string, string> = {
      quota_increase: "Exam / Aspirant Quota Increase",
      billing_fees: "Billing, License & Validity",
      feature_request: "Feature Request / Customization",
      technical_issue: "Technical Support / Bug",
      other: "General Query",
    }
    const catLabel = categoryLabels[category] || category || "General"

    // Construct standard mailto link to support@progrentures.com with the exact query
    const emailSubject = `REQUEST For Change - ${instituteName}${instituteCode ? ` (${instituteCode})` : ""} - ${subject.trim()}`
    const emailBody = `Hello Progrentures Support Team,

Please review the following change request submitted from the coaching institute portal:

--------------------------------------------------
INSTITUTE DETAILS:
--------------------------------------------------
Organization Name : ${instituteName}
Institute Code    : ${instituteCode || "N/A"}
Contact Email     : ${email}
Contact Phone     : ${phone || "N/A"}
Request Category  : ${catLabel}
Request Subject   : ${subject.trim()}

--------------------------------------------------
QUERY / REQUEST DETAILS:
--------------------------------------------------
${message.trim()}

--------------------------------------------------
Status: Logged into Admin Portal Desk
Submitted via: Progrentures Exam Platform`

    const mailtoUrl = `mailto:support@progrentures.com?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}`

    return NextResponse.json(
      {
        success: true,
        query,
        mailtoUrl,
        autoReplied: autoReplyEnabled,
        autoReplyMessage: autoReplyEnabled ? autoReplyMessage : undefined,
        socketEmitted,
        message: autoReplyEnabled
          ? "Your query has been submitted with an instant confirmation from Support Desk."
          : "Your query has been submitted. Platform administrators have been notified.",
      },
      { status: 201 }
    )
  } catch (error: any) {
    console.error("POST /api/admin/queries error:", error)
    return NextResponse.json({ error: error.message || "Failed to submit query" }, { status: 500 })
  }
}

// PUT /api/admin/queries - Update platform admin support auto-reply settings
export async function PUT(req: Request) {
  try {
    const session = await getSession(req)
    const isSuperAdmin = session && (session.role === "super_admin" || (session.role === "admin" && !session.instituteId))
    if (!isSuperAdmin) {
      return NextResponse.json({ error: "Only platform administrators can update auto-reply settings" }, { status: 403 })
    }

    await connectDB()
    const body = await req.json()
    const nextEnabled = typeof body.enabled === "boolean" ? body.enabled : DEFAULT_SUPPORT_AUTO_REPLY_CONFIG.enabled
    const nextSound = typeof body.soundEnabled === "boolean" ? body.soundEnabled : DEFAULT_SUPPORT_AUTO_REPLY_CONFIG.soundEnabled
    const nextCustom = typeof body.customMessage === "string" ? body.customMessage.trim() : ""

    const existing = await GlobalSettings.findOne()
    if (existing) {
      existing.supportAutoReply = {
        enabled: nextEnabled,
        soundEnabled: nextSound,
        customMessage: nextCustom,
      }
      await existing.save()
    } else {
      await GlobalSettings.create({
        supportAutoReply: {
          enabled: nextEnabled,
          soundEnabled: nextSound,
          customMessage: nextCustom,
        },
      })
    }

    const autoReplySettings = {
      enabled: nextEnabled,
      soundEnabled: nextSound,
      customMessage: nextCustom,
    }
    emitSupportAutoReplyUpdated(autoReplySettings)

    return NextResponse.json({
      success: true,
      autoReplySettings,
    })
  } catch (error: any) {
    console.error("PUT /api/admin/queries error:", error)
    return NextResponse.json({ error: error.message || "Failed to save auto-reply settings" }, { status: 500 })
  }
}

