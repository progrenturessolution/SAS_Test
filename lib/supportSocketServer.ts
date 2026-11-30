import {
  getInstituteSupportRoom,
  serializeSupportQueryForSocket,
  SUPPORT_ADMIN_ROOM,
  type SupportQueryEventPayload,
} from "./supportSocketShared"

interface SocketServerEmitter {
  to: (room: string) => {
    emit: (event: string, payload: unknown) => void
  }
  emit: (event: string, payload: unknown) => void
}

const GLOBAL_SOCKET_KEY = "__sasSupportSocketIO"

export function setSupportSocketServer(io: SocketServerEmitter | null): void {
  ;(globalThis as Record<string, unknown>)[GLOBAL_SOCKET_KEY] = io
}

export function getSupportSocketServer(): SocketServerEmitter | null {
  return ((globalThis as Record<string, unknown>)[GLOBAL_SOCKET_KEY] as SocketServerEmitter | undefined) || null
}

function emitToSupportRooms(instituteId: string, event: string, payload: unknown): boolean {
  const io = getSupportSocketServer()
  if (!io) return false

  io.to(SUPPORT_ADMIN_ROOM).emit(event, payload)
  const cleanInstituteId = String(instituteId || "").trim()
  if (cleanInstituteId) {
    io.to(getInstituteSupportRoom(cleanInstituteId)).emit(event, payload)
  }
  return true
}

export function emitSupportQueryCreated(params: {
  query: Record<string, any>
  autoReplied?: boolean
}): boolean {
  const serialized = serializeSupportQueryForSocket(params.query)
  const payload: SupportQueryEventPayload = {
    query: serialized,
    action: "created",
    senderRole: "institute",
    autoReplied: Boolean(params.autoReplied),
  }
  return emitToSupportRooms(serialized.instituteId, "support:query-created", payload)
}

export function emitSupportQueryUpdated(params: {
  query: Record<string, any>
  action: "reply" | "mark-read" | "status"
  senderRole: "admin" | "institute"
  autoReplied?: boolean
  markRead?: boolean
}): boolean {
  const serialized = serializeSupportQueryForSocket(params.query)
  const payload: SupportQueryEventPayload = {
    query: serialized,
    action: params.action,
    senderRole: params.senderRole,
    autoReplied: Boolean(params.autoReplied),
    markRead: Boolean(params.markRead),
  }
  return emitToSupportRooms(serialized.instituteId, "support:query-updated", payload)
}

export function emitSupportAutoReplyUpdated(autoReplySettings: {
  enabled: boolean
  soundEnabled: boolean
  customMessage: string
}): void {
  const io = getSupportSocketServer()
  if (!io) return
  io.to(SUPPORT_ADMIN_ROOM).emit("support:auto-reply-updated", { autoReplySettings })
}

