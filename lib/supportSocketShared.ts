export const SUPPORT_SOCKET_PATH = "/api/socket/io"
export const SUPPORT_ADMIN_ROOM = "support:admins"

export const SUPPORT_TYPING_THROTTLE_MS = 1500
export const SUPPORT_TYPING_IDLE_STOP_MS = 2500
export const SUPPORT_TYPING_EXPIRY_MS = 3800

export function getInstituteSupportRoom(instituteId: string): string {
  return `support:institute:${String(instituteId || "").trim()}`
}

export interface SupportSessionIdentity {
  userId: string
  name: string
  email: string
  role: string
  instituteId: string
  instituteName: string
  instituteCode: string
  isSuperAdmin: boolean
  isInstitute: boolean
}

export function resolveSupportIdentityFromSession(payload: Record<string, any> | null | undefined): SupportSessionIdentity | null {
  if (!payload || typeof payload !== "object") return null

  const role = typeof payload.role === "string" ? payload.role : ""
  const instituteId = typeof payload.instituteId === "string" ? payload.instituteId.trim() : ""
  const instituteName = typeof payload.instituteName === "string" ? payload.instituteName.trim() : ""
  const instituteCode = typeof payload.instituteCode === "string" ? payload.instituteCode.trim() : ""

  const isSuperAdmin = !instituteId && (role === "super_admin" || role === "admin")
  const isInstitute = Boolean(
    instituteId &&
      (role === "institute" ||
        role === "coaching_institute" ||
        role === "department" ||
        role === "admin" ||
        Boolean(instituteName))
  )

  if (!isSuperAdmin && !isInstitute) {
    return null
  }

  return {
    userId: String(payload.id || payload.sub || ""),
    name: typeof payload.name === "string" && payload.name.trim() ? payload.name.trim() : "Support User",
    email: typeof payload.email === "string" ? payload.email : "",
    role,
    instituteId,
    instituteName: instituteName || "Organization",
    instituteCode,
    isSuperAdmin,
    isInstitute,
  }
}

export interface SerializedSupportReply {
  _id?: string
  senderRole: "admin" | "institute"
  senderName: string
  message: string
  createdAt: string
  isRead: boolean
  isAutoReply: boolean
}

export interface SerializedSupportQuery {
  _id: string
  instituteId: string
  instituteName: string
  instituteCode: string
  instituteCity: string
  contactEmail: string
  contactPhone: string
  submittedByName?: string
  subject: string
  category: string
  message: string
  status: "pending" | "replied" | "resolved"
  isReadByAdmin: boolean
  isReadByInstitute: boolean
  adminReply?: string
  adminRepliedAt?: string
  adminRepliedByName?: string
  replies: SerializedSupportReply[]
  createdAt: string
  updatedAt?: string
}

function toIsoStringSafe(value: unknown, fallback?: string): string {
  if (value instanceof Date) return value.toISOString()
  if (typeof value === "string" && value.trim()) return value
  return fallback || new Date().toISOString()
}

export function extractInstituteIdString(rawInstituteId: unknown): string {
  if (!rawInstituteId) return ""
  if (typeof rawInstituteId === "object" && rawInstituteId !== null) {
    const obj = rawInstituteId as Record<string, any>
    return String(obj._id || obj.id || "")
  }
  return String(rawInstituteId)
}

/**
 * Converts a Mongoose SupportQuery document or lean query record into a flat JSON payload
 * safe for broadcasting over Socket.IO and merging seamlessly into client query lists.
 */
export function serializeSupportQueryForSocket(rawQuery: Record<string, any>): SerializedSupportQuery {
  const plain =
    typeof (rawQuery as any)?.toObject === "function" ? (rawQuery as any).toObject() : { ...rawQuery }

  const instObj =
    typeof plain.instituteId === "object" && plain.instituteId !== null ? (plain.instituteId as Record<string, any>) : null
  const createdAt = toIsoStringSafe(plain.createdAt)

  const replies: SerializedSupportReply[] = Array.isArray(plain.replies)
    ? plain.replies.map((reply: any) => ({
        ...(reply?._id ? { _id: String(reply._id) } : {}),
        senderRole: reply?.senderRole === "institute" ? "institute" : "admin",
        senderName: String(reply?.senderName || ""),
        message: String(reply?.message || ""),
        createdAt: toIsoStringSafe(reply?.createdAt, createdAt),
        isRead: Boolean(reply?.isRead),
        isAutoReply: Boolean(reply?.isAutoReply),
      }))
    : []

  return {
    _id: String(plain._id || plain.id || ""),
    instituteId: extractInstituteIdString(plain.instituteId),
    instituteName: String(instObj?.name || plain.instituteName || "Organization"),
    instituteCode: String(instObj?.code || plain.instituteCode || ""),
    instituteCity: String(instObj?.city || plain.instituteCity || ""),
    contactEmail: String(plain.contactEmail || instObj?.email || ""),
    contactPhone: String(plain.contactPhone || instObj?.phone || ""),
    submittedByName: plain.submittedByName ? String(plain.submittedByName) : undefined,
    subject: String(plain.subject || ""),
    category: String(plain.category || "general"),
    message: String(plain.message || ""),
    status: (["pending", "replied", "resolved"].includes(plain.status) ? plain.status : "pending") as
      | "pending"
      | "replied"
      | "resolved",
    isReadByAdmin: Boolean(plain.isReadByAdmin),
    isReadByInstitute: Boolean(plain.isReadByInstitute),
    adminReply: plain.adminReply ? String(plain.adminReply) : undefined,
    adminRepliedAt: plain.adminRepliedAt ? toIsoStringSafe(plain.adminRepliedAt, createdAt) : undefined,
    adminRepliedByName: plain.adminRepliedByName ? String(plain.adminRepliedByName) : undefined,
    replies,
    createdAt,
    ...(plain.updatedAt ? { updatedAt: toIsoStringSafe(plain.updatedAt, createdAt) } : {}),
  }
}

/**
 * Idempotently inserts or updates a query record while preserving already-loaded organization contact info.
 */
export function upsertSupportQueryList<T extends Record<string, any>>(
  existingQueries: T[],
  incomingQuery: T
): T[] {
  const incomingId = String(incomingQuery?._id || "")
  if (!incomingId) return existingQueries

  let matched = false
  const next = existingQueries.map((existing) => {
    if (String(existing?._id || "") !== incomingId) return existing
    matched = true
    return {
      ...existing,
      ...incomingQuery,
      instituteId: extractInstituteIdString(incomingQuery.instituteId) || existing.instituteId,
      instituteName: incomingQuery.instituteName || existing.instituteName,
      instituteCode: incomingQuery.instituteCode || existing.instituteCode,
      instituteCity: incomingQuery.instituteCity || existing.instituteCity,
      contactEmail: incomingQuery.contactEmail || existing.contactEmail,
      contactPhone: incomingQuery.contactPhone || existing.contactPhone,
    }
  })

  if (!matched) {
    return [incomingQuery, ...next].sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    )
  }

  return next
}

export function countUnreadQueriesForViewer(
  queries: Array<{ isReadByAdmin?: boolean; isReadByInstitute?: boolean }>,
  isSuperAdmin: boolean
): number {
  return queries.reduce((count, query) => {
    const isUnread = isSuperAdmin ? !query.isReadByAdmin : query.isReadByInstitute === false
    return count + (isUnread ? 1 : 0)
  }, 0)
}

export interface SupportTypingPayload {
  threadId: string
  queryId?: string
  senderRole: "admin" | "institute"
  senderName: string
  isTyping: boolean
  timestamp: number
}

export interface SupportPresencePayload {
  adminOnlineCount: number
  onlineInstituteIds: string[]
}

export interface SupportQueryEventPayload {
  query: SerializedSupportQuery
  action: "created" | "reply" | "mark-read" | "status"
  senderRole: "admin" | "institute"
  autoReplied?: boolean
  markRead?: boolean
}

