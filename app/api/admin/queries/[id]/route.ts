import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import connectDB from "@/lib/mongodb"
import SupportQuery from "@/models/SupportQuery"
import Institute from "@/models/Institute"
import GlobalSettings from "@/models/GlobalSettings"
import {
  AUTO_REPLY_SENDER_NAME,
  buildSupportAutoReplyMessage,
  shouldSendFollowUpAutoReply,
} from "@/lib/supportAutoReply"
import { emitSupportQueryUpdated } from "@/lib/supportSocketServer"
import { isDepartmentSession, isTeamMemberSession } from "@/lib/tenantScope"

// PATCH /api/admin/queries/[id] - Reply or mark as read
export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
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

    const { id } = await context.params
    if (!id) {
      return NextResponse.json({ error: "Missing query ID" }, { status: 400 })
    }

    await connectDB()
    const query = await SupportQuery.findById(id)
    if (!query) {
      return NextResponse.json({ error: "Query not found" }, { status: 404 })
    }

    const isSuperAdmin = session.role === "super_admin" || (session.role === "admin" && !session.instituteId)
    const body = await req.json()

    // 1. Sending a reply / follow-up message
    if (body.reply !== undefined) {
      const replyText = String(body.reply || "").trim()
      if (!replyText) {
        return NextResponse.json({ error: "Reply text cannot be empty" }, { status: 400 })
      }

      if (!query.replies) {
        query.replies = []
      }

      // If there was a legacy adminReply not in replies array, seed it first
      if (query.adminReply && query.replies.length === 0) {
        query.replies.push({
          senderRole: "admin",
          senderName: query.adminRepliedByName || "Platform Admin",
          message: query.adminReply,
          createdAt: query.adminRepliedAt || query.updatedAt || new Date(),
        })
      }

      let autoReplied = false
      let autoReplyMessage = ""

      if (isSuperAdmin) {
        const senderName = session.name || "Platform Admin"
        query.replies.push({
          senderRole: "admin",
          senderName,
          message: replyText,
          createdAt: new Date(),
          isRead: false,
          isAutoReply: false,
        })

        // Admin replying confirms admin has read all messages in this query
        if (query.replies) {
          query.replies.forEach((r) => {
            if (r.senderRole === "institute") {
              r.isRead = true
            }
          })
        }

        query.adminReply = replyText
        query.adminRepliedAt = new Date()
        query.adminRepliedByName = senderName
        query.status = body.status === "resolved" ? "resolved" : "replied"
        query.isReadByAdmin = true
        query.isReadByInstitute = false // marks unread for institute
      } else if (session.instituteId && String(query.instituteId) === String(session.instituteId)) {
        // Institute sending a follow up message in this thread
        const senderName = session.name || query.instituteName || "Organization Admin"
        const now = new Date()
        query.replies.push({
          senderRole: "institute",
          senderName,
          message: replyText,
          createdAt: now,
          isRead: false,
        })

        // Institute replying confirms institute has read all previous admin messages in this query
        if (query.replies) {
          query.replies.forEach((r) => {
            if (r.senderRole === "admin") {
              r.isRead = true
            }
          })
        }

        query.status = "pending"
        query.isReadByAdmin = false // marks unread for super admin
        query.isReadByInstitute = true

        // Send contextual admin auto-reply if enabled and not inside rapid-message cooldown
        const settingsDoc = (await GlobalSettings.findOne()
          .select("supportAutoReply")
          .lean()) as { supportAutoReply?: { enabled?: boolean; customMessage?: string } } | null
        const autoReplyEnabled = settingsDoc?.supportAutoReply?.enabled !== false

        if (autoReplyEnabled && shouldSendFollowUpAutoReply(query.replies, now.getTime())) {
          autoReplyMessage = buildSupportAutoReplyMessage({
            instituteName: query.instituteName,
            category: query.category,
            subject: query.subject,
            message: replyText,
            customMessage: settingsDoc?.supportAutoReply?.customMessage,
          })
          query.replies.push({
            senderRole: "admin",
            senderName: AUTO_REPLY_SENDER_NAME,
            message: autoReplyMessage,
            createdAt: new Date(now.getTime() + 400),
            isRead: false,
            isAutoReply: true,
          })
          query.adminReply = autoReplyMessage
          query.adminRepliedAt = new Date(now.getTime() + 400)
          query.adminRepliedByName = AUTO_REPLY_SENDER_NAME
          query.isReadByInstitute = false
          autoReplied = true
        }
      } else {
        return NextResponse.json({ error: "Unauthorized to reply to this query" }, { status: 403 })
      }

      await query.save()
      const instDoc = query.instituteId
        ? await Institute.findById(query.instituteId).select("name code city email phone").lean()
        : null

      const socketEmitted = emitSupportQueryUpdated({
        query: {
          ...query.toObject(),
          instituteName: (instDoc as any)?.name || query.instituteName,
          instituteCode: (instDoc as any)?.code || query.instituteCode,
          instituteCity: (instDoc as any)?.city || "",
          contactEmail: query.contactEmail || (instDoc as any)?.email || "",
          contactPhone: query.contactPhone || (instDoc as any)?.phone || "",
        },
        action: "reply",
        senderRole: isSuperAdmin ? "admin" : "institute",
        autoReplied,
      })

      return NextResponse.json({
        success: true,
        query,
        autoReplied,
        autoReplyMessage: autoReplied ? autoReplyMessage : undefined,
        socketEmitted,
        message: "Message sent successfully",
      })
    }

    // 2. Mark as read
    if (body.markRead) {
      if (isSuperAdmin) {
        query.isReadByAdmin = true
        if (query.replies) {
          query.replies.forEach((r) => {
            if (r.senderRole === "institute") {
              r.isRead = true
            }
          })
        }
      } else if (session.instituteId && String(query.instituteId) === String(session.instituteId)) {
        query.isReadByInstitute = true
        if (query.replies) {
          query.replies.forEach((r) => {
            if (r.senderRole === "admin") {
              r.isRead = true
            }
          })
        }
      }
      await query.save()
      emitSupportQueryUpdated({
        query: query.toObject(),
        action: "mark-read",
        senderRole: isSuperAdmin ? "admin" : "institute",
        markRead: true,
      })
      return NextResponse.json({ success: true, query })
    }

    // 3. Status change only (e.g. resolve)
    if (body.status && isSuperAdmin) {
      query.status = body.status
      if (body.status === "resolved") {
        query.isReadByAdmin = true
      }
      await query.save()
      emitSupportQueryUpdated({
        query: query.toObject(),
        action: "status",
        senderRole: "admin",
      })
      return NextResponse.json({ success: true, query })
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 })
  } catch (error: any) {
    console.error("PATCH /api/admin/queries/[id] error:", error)
    return NextResponse.json({ error: error.message || "Failed to process query action" }, { status: 500 })
  }
}
