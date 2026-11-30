"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { acquireSupportSocket, getExistingSupportSocket, releaseSupportSocket } from "@/lib/supportSocketClient"
import {
  SUPPORT_TYPING_EXPIRY_MS,
  SUPPORT_TYPING_IDLE_STOP_MS,
  SUPPORT_TYPING_THROTTLE_MS,
  type SupportPresencePayload,
  type SupportQueryEventPayload,
  type SupportTypingPayload,
} from "@/lib/supportSocketShared"

export type SupportSocketConnectionState = "connecting" | "connected" | "disconnected"

interface UseSupportSocketOptions {
  enabled?: boolean
  onQueryCreated?: (payload: SupportQueryEventPayload) => void
  onQueryUpdated?: (payload: SupportQueryEventPayload) => void
  onSyncNudge?: (payload: { threadId?: string; senderRole?: string; autoReplied?: boolean }) => void
  onAutoReplyUpdated?: (payload: {
    autoReplySettings: { enabled: boolean; soundEnabled: boolean; customMessage: string }
  }) => void
  onReconnect?: () => void
}

export function useSupportSocket(options: UseSupportSocketOptions = {}) {
  const { enabled = true, onQueryCreated, onQueryUpdated, onSyncNudge, onAutoReplyUpdated, onReconnect } = options

  // Keep initial SSR & client hydration render identical; live status updates inside useEffect
  const [connectionState, setConnectionState] = useState<SupportSocketConnectionState>("connecting")
  const [typingByThread, setTypingByThread] = useState<Record<string, SupportTypingPayload>>({})
  const [presence, setPresence] = useState<SupportPresencePayload>({
    adminOnlineCount: 0,
    onlineInstituteIds: [],
  })

  const callbacksRef = useRef({ onQueryCreated, onQueryUpdated, onSyncNudge, onAutoReplyUpdated, onReconnect })
  callbacksRef.current = { onQueryCreated, onQueryUpdated, onSyncNudge, onAutoReplyUpdated, onReconnect }

  const typingExpiryTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  const lastTypingEmitTimeRef = useRef<number>(0)
  const typingIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isLocallyTypingRef = useRef<boolean>(false)
  const activeTypingTargetRef = useRef<{ threadId?: string; queryId?: string }>({})
  const hasConnectedOnceRef = useRef<boolean>(false)

  const clearTypingExpiry = useCallback((threadId: string) => {
    const timer = typingExpiryTimersRef.current[threadId]
    if (timer) {
      clearTimeout(timer)
      delete typingExpiryTimersRef.current[threadId]
    }
  }, [])

  const stopTyping = useCallback((threadId?: string, queryId?: string) => {
    if (typingIdleTimerRef.current) {
      clearTimeout(typingIdleTimerRef.current)
      typingIdleTimerRef.current = null
    }
    if (!isLocallyTypingRef.current) return
    isLocallyTypingRef.current = false
    const targetThreadId = threadId ?? activeTypingTargetRef.current.threadId
    const targetQueryId = queryId ?? activeTypingTargetRef.current.queryId
    activeTypingTargetRef.current = {}
    const socket = getExistingSupportSocket()
    if (socket?.connected) {
      socket.emit("support:typing", {
        threadId: targetThreadId,
        queryId: targetQueryId,
        isTyping: false,
      })
    }
  }, [])

  const notifyTyping = useCallback(
    (threadId?: string, queryId?: string) => {
      const socket = getExistingSupportSocket()
      if (!socket?.connected) return

      activeTypingTargetRef.current = { threadId, queryId }
      const now = Date.now()
      if (!isLocallyTypingRef.current || now - lastTypingEmitTimeRef.current >= SUPPORT_TYPING_THROTTLE_MS) {
        isLocallyTypingRef.current = true
        lastTypingEmitTimeRef.current = now
        socket.emit("support:typing", {
          threadId,
          queryId,
          isTyping: true,
        })
      }

      if (typingIdleTimerRef.current) {
        clearTimeout(typingIdleTimerRef.current)
      }
      typingIdleTimerRef.current = setTimeout(() => {
        stopTyping(threadId, queryId)
      }, SUPPORT_TYPING_IDLE_STOP_MS)
    },
    [stopTyping]
  )

  useEffect(() => {
    if (!enabled) return

    const socket = acquireSupportSocket()
    if (!socket) return

    if (socket.connected) {
      setConnectionState("connected")
      hasConnectedOnceRef.current = true
    } else {
      setConnectionState("connecting")
    }

    const handleConnect = () => {
      const wasReconnect = hasConnectedOnceRef.current
      hasConnectedOnceRef.current = true
      setConnectionState("connected")
      if (wasReconnect) {
        callbacksRef.current.onReconnect?.()
      }
    }

    const handleDisconnect = () => {
      setConnectionState("disconnected")
      setTypingByThread({})
    }

    const handleConnectError = () => {
      setConnectionState("disconnected")
    }

    const handleQueryCreated = (payload: SupportQueryEventPayload) => {
      callbacksRef.current.onQueryCreated?.(payload)
    }

    const handleQueryUpdated = (payload: SupportQueryEventPayload) => {
      callbacksRef.current.onQueryUpdated?.(payload)
    }

    const handleAutoReplyUpdated = (payload: {
      autoReplySettings: { enabled: boolean; soundEnabled: boolean; customMessage: string }
    }) => {
      callbacksRef.current.onAutoReplyUpdated?.(payload)
    }

    const handleSyncNudge = (payload: { threadId?: string; senderRole?: string; autoReplied?: boolean }) => {
      callbacksRef.current.onSyncNudge?.(payload)
    }

    const handleTyping = (payload: SupportTypingPayload) => {
      if (!payload?.threadId) return
      clearTypingExpiry(payload.threadId)

      if (!payload.isTyping) {
        setTypingByThread((prev) => {
          if (!prev[payload.threadId]) return prev
          const next = { ...prev }
          delete next[payload.threadId]
          return next
        })
        return
      }

      setTypingByThread((prev) => ({
        ...prev,
        [payload.threadId]: payload,
      }))

      typingExpiryTimersRef.current[payload.threadId] = setTimeout(() => {
        setTypingByThread((prev) => {
          if (!prev[payload.threadId]) return prev
          const next = { ...prev }
          delete next[payload.threadId]
          return next
        })
        delete typingExpiryTimersRef.current[payload.threadId]
      }, SUPPORT_TYPING_EXPIRY_MS)
    }

    const handlePresence = (payload: SupportPresencePayload) => {
      if (!payload) return
      setPresence({
        adminOnlineCount: Number(payload.adminOnlineCount || 0),
        onlineInstituteIds: Array.isArray(payload.onlineInstituteIds) ? payload.onlineInstituteIds : [],
      })
    }

    // Reconnect promptly on mobile background->foreground wake or network restoration
    const handleVisibilityOrOnline = () => {
      if (typeof document !== "undefined" && document.hidden) {
        stopTyping()
        return
      }
      if (socket.disconnected) {
        socket.connect()
      }
    }

    socket.on("connect", handleConnect)
    socket.on("disconnect", handleDisconnect)
    socket.on("connect_error", handleConnectError)
    socket.on("support:query-created", handleQueryCreated)
    socket.on("support:query-updated", handleQueryUpdated)
    socket.on("support:sync-nudge", handleSyncNudge)
    socket.on("support:auto-reply-updated", handleAutoReplyUpdated)
    socket.on("support:typing", handleTyping)
    socket.on("support:presence", handlePresence)

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityOrOnline)
    }
    if (typeof window !== "undefined") {
      window.addEventListener("online", handleVisibilityOrOnline)
    }

    return () => {
      stopTyping()
      Object.values(typingExpiryTimersRef.current).forEach(clearTimeout)
      typingExpiryTimersRef.current = {}

      socket.off("connect", handleConnect)
      socket.off("disconnect", handleDisconnect)
      socket.off("connect_error", handleConnectError)
      socket.off("support:query-created", handleQueryCreated)
      socket.off("support:query-updated", handleQueryUpdated)
      socket.off("support:sync-nudge", handleSyncNudge)
      socket.off("support:auto-reply-updated", handleAutoReplyUpdated)
      socket.off("support:typing", handleTyping)
      socket.off("support:presence", handlePresence)

      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibilityOrOnline)
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("online", handleVisibilityOrOnline)
      }

      releaseSupportSocket()
    }
  }, [enabled, clearTypingExpiry, stopTyping])

  const emitSyncNudge = useCallback((threadId?: string, autoReplied?: boolean) => {
    const socket = getExistingSupportSocket()
    if (socket?.connected) {
      socket.emit("support:sync-nudge", { threadId, autoReplied: Boolean(autoReplied) })
    }
  }, [])

  return {
    connectionState,
    typingByThread,
    presence,
    notifyTyping,
    stopTyping,
    emitSyncNudge,
  }
}

