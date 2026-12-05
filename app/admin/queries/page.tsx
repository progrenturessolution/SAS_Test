"use client"

import Link from "next/link"
import { useState, useEffect, useMemo, useRef } from "react"
import { Lock, ShieldCheck, User } from "lucide-react"
import { toast } from "sonner"
import { AdminListSkeleton } from "@/components/SkeletonLoaders"
import {
  getSupportSoundPreference,
  playSupportNotificationSound,
  setSupportSoundPreference,
} from "@/lib/supportSound"
import { useSupportSocket } from "@/hooks/use-support-socket"
import { SupportTypingIndicator } from "@/components/admin/SupportTypingIndicator"
import {
  extractInstituteIdString,
  upsertSupportQueryList,
  type SupportQueryEventPayload,
} from "@/lib/supportSocketShared"

interface QueryReply {
  _id?: string
  senderRole: "admin" | "institute"
  senderName: string
  message: string
  createdAt: string
  isRead?: boolean
  isAutoReply?: boolean
}

interface QueryItem {
  _id: string
  instituteId?: string
  instituteName: string
  instituteCode?: string
  instituteCity?: string
  contactEmail: string
  contactPhone?: string
  submittedByName?: string
  subject: string
  category: string
  message: string
  status: "pending" | "replied" | "resolved"
  isReadByAdmin: boolean
  isReadByInstitute?: boolean
  adminReply?: string
  adminRepliedAt?: string
  adminRepliedByName?: string
  replies?: QueryReply[]
  createdAt: string
}

interface InstituteThread {
  instituteId: string
  instituteName: string
  instituteCode: string
  instituteCity: string
  contactEmail: string
  contactPhone: string
  queries: QueryItem[]
  latestQuery: QueryItem
  unreadCount: number
  pendingCount: number
  status: "pending" | "replied" | "resolved"
}

interface ChatMessage {
  id: string
  queryId: string
  senderRole: "admin" | "institute"
  senderName: string
  message: string
  subject?: string
  category?: string
  status?: string
  createdAt: string
  isOriginalQuery?: boolean
  isRead?: boolean
  isAutoReply?: boolean
}

const CATEGORY_META: Record<string, { label: string; bg: string; text: string }> = {
  quota_increase: { label: "Quota Increase", bg: "bg-purple-50 border-purple-200", text: "text-purple-700" },
  billing_fees: { label: "Billing & Fees", bg: "bg-blue-50 border-blue-200", text: "text-blue-700" },
  feature_request: { label: "Feature Request", bg: "bg-indigo-50 border-indigo-200", text: "text-indigo-700" },
  technical_issue: { label: "Technical Issue", bg: "bg-rose-50 border-rose-200", text: "text-rose-700" },
  general: { label: "General Query", bg: "bg-slate-50 border-slate-200", text: "text-slate-700" },
  other: { label: "General Query", bg: "bg-slate-50 border-slate-200", text: "text-slate-700" },
}

const QUICK_TEMPLATES = [
  "Hello! We have reviewed your request and your quota has been successfully increased.",
  "Hello! This issue has been addressed and updated. Please verify on your portal.",
  "Hello! Could you please share more details or a screenshot so we can help you promptly?",
]

// Extract all messages from a query (initial message + each reply in order)
function getQueryMessages(q: QueryItem): ChatMessage[] {
  const msgs: ChatMessage[] = []

  // 1. Initial query from institute (read status = admin has read it)
  msgs.push({
    id: `query-${q._id}`,
    queryId: q._id,
    senderRole: "institute",
    senderName: q.submittedByName || q.instituteName || "Institute Admin",
    subject: q.subject,
    category: q.category,
    message: q.message,
    status: q.status,
    createdAt: q.createdAt,
    isOriginalQuery: true,
    isRead: Boolean(q.isReadByAdmin),
  })

  // 2. All subsequent replies
  if (Array.isArray(q.replies) && q.replies.length > 0) {
    q.replies.forEach((r, idx) => {
      const isMsgRead =
        typeof r.isRead === "boolean"
          ? r.isRead
          : r.senderRole === "admin"
          ? Boolean(q.isReadByInstitute)
          : Boolean(q.isReadByAdmin)

      msgs.push({
        id: r._id || `reply-${q._id}-${idx}`,
        queryId: q._id,
        senderRole: r.senderRole || "admin",
        senderName: r.senderName || (r.senderRole === "admin" ? "Progrentures Support Desk" : q.instituteName),
        message: r.message,
        createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : q.createdAt,
        isOriginalQuery: false,
        isRead: isMsgRead,
        isAutoReply: Boolean(r.isAutoReply),
      })
    })
  } else if (q.adminReply) {
    // Fallback for legacy queries with single adminReply
    msgs.push({
      id: `admin-reply-${q._id}`,
      queryId: q._id,
      senderRole: "admin",
      senderName: q.adminRepliedByName || "Progrentures Support Desk",
      message: q.adminReply,
      createdAt: q.adminRepliedAt ? new Date(q.adminRepliedAt).toISOString() : q.createdAt,
      isOriginalQuery: false,
      isRead: Boolean(q.isReadByInstitute),
    })
  }

  return msgs.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
}

export default function AdminQueriesPage() {
  const [queries, setQueries] = useState<QueryItem[]>([])
  const [isSuperAdmin, setIsSuperAdmin] = useState(true)
  const [currentInstitute, setCurrentInstitute] = useState<any>(null)
  const [accessRestricted, setAccessRestricted] = useState(false)
  const [loading, setLoading] = useState(true)
  const [themeColor, setThemeColor] = useState<string>("#2D3A4A")
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<"all" | "unread" | "pending" | "replied" | "resolved">("all")
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null)
  const [replyText, setReplyText] = useState("")
  const [targetQueryId, setTargetQueryId] = useState<string | null>(null)
  const [submittingReply, setSubmittingReply] = useState(false)
  const [mobileChatOpen, setMobileChatOpen] = useState(false)

  // State for Organization creating a new query
  const [showNewQueryModal, setShowNewQueryModal] = useState(false)
  const [newSubject, setNewSubject] = useState("")
  const [newCategory, setNewCategory] = useState("quota_increase")
  const [newMessage, setNewMessage] = useState("")
  const [submittingNewQuery, setSubmittingNewQuery] = useState(false)

  // Sound & Admin Auto-Reply controls
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true)
  const [showAutoReplyModal, setShowAutoReplyModal] = useState(false)
  const [autoReplyEnabled, setAutoReplyEnabled] = useState<boolean>(true)
  const [autoReplyCustomMessage, setAutoReplyCustomMessage] = useState("")
  const [savingAutoReply, setSavingAutoReply] = useState(false)

  const chatEndRef = useRef<HTMLDivElement>(null)
  const replyTextareaRef = useRef<HTMLTextAreaElement>(null)
  const prevUnreadRef = useRef<number>(0)
  const hasLoadedOnceRef = useRef<boolean>(false)
  const isSuperAdminRef = useRef<boolean>(isSuperAdmin)
  isSuperAdminRef.current = isSuperAdmin
  const selectedThreadIdRef = useRef<string | null>(selectedThreadId)
  selectedThreadIdRef.current = selectedThreadId
  const mobileChatOpenRef = useRef<boolean>(mobileChatOpen)
  mobileChatOpenRef.current = mobileChatOpen
  const handledSoundKeysRef = useRef<Set<string>>(new Set())
  const prevThreadForScrollRef = useRef<string | null>(null)
  const prevMessageCountRef = useRef<number>(0)

  const recordHandledSoundKey = (key: string) => {
    handledSoundKeysRef.current.add(key)
    if (handledSoundKeysRef.current.size > 200) {
      const oldest = handledSoundKeysRef.current.values().next().value
      if (oldest) handledSoundKeysRef.current.delete(oldest)
    }
  }

  const markThreadQueriesRead = async (unreadList: QueryItem[]) => {
    if (!unreadList.length) return
    const unreadIds = new Set(unreadList.map((u) => u._id))
    const superAdminNow = isSuperAdminRef.current

    // Optimistic local read state + blue checkmarks for replies from peer
    setQueries((prev) =>
      prev.map((q) => {
        if (!unreadIds.has(q._id)) return q
        const updatedReplies = Array.isArray(q.replies)
          ? q.replies.map((r) => ({
              ...r,
              isRead: (superAdminNow && r.senderRole === "institute") || (!superAdminNow && r.senderRole === "admin")
                ? true
                : r.isRead,
            }))
          : q.replies
        return {
          ...q,
          [superAdminNow ? "isReadByAdmin" : "isReadByInstitute"]: true,
          replies: updatedReplies,
        }
      })
    )

    await Promise.all(
      unreadList.map((q) =>
        fetch(`/api/admin/queries/${q._id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ markRead: true }),
        }).catch((e) => {
          console.error("Mark read error:", e)
        })
      )
    )

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("queries-updated"))
    }
  }

  useEffect(() => {
    setSoundEnabled(getSupportSoundPreference())
  }, [])

  const fetchQueries = async (isBackground = false) => {
    try {
      if (!isBackground) setLoading(true)
      const res = await fetch("/api/admin/queries", { credentials: "include" })
      if (res.status === 403) {
        setAccessRestricted(true)
        setQueries([])
        return
      }
      const data = await res.json()
      if (data.success) {
        const fetchedQueries: QueryItem[] = data.queries || []
        const incomingUnread = Number(data.unreadCount || 0)

        if (hasLoadedOnceRef.current && isBackground && incomingUnread > prevUnreadRef.current) {
          playSupportNotificationSound("incoming")
        }
        prevUnreadRef.current = incomingUnread
        hasLoadedOnceRef.current = true

        setQueries(fetchedQueries)
        setIsSuperAdmin(data.isSuperAdmin !== false)
        if (data.institute) setCurrentInstitute(data.institute)
        if (data.autoReplySettings) {
          setAutoReplyEnabled(data.autoReplySettings.enabled !== false)
          setAutoReplyCustomMessage(data.autoReplySettings.customMessage || "")
        }
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("queries-updated"))
        }
      }
    } catch (err) {
      console.error("Failed to load queries:", err)
      if (!isBackground) toast.error("Failed to load organization queries")
    } finally {
      if (!isBackground) setLoading(false)
    }
  }

  const handleRealtimeQueryPayload = (payload: SupportQueryEventPayload) => {
    if (!payload?.query?._id) return
    const incoming = payload.query as unknown as QueryItem
    const incomingThreadId = extractInstituteIdString(incoming.instituteId)

    setQueries((prev) => upsertSupportQueryList(prev, incoming))
    hasLoadedOnceRef.current = true

    const superAdminNow = isSuperAdminRef.current
    const isFromOtherSide =
      (superAdminNow && payload.senderRole === "institute") ||
      (!superAdminNow && (payload.senderRole === "admin" || payload.autoReplied))

    const soundKey = `${incoming._id}:${payload.action}:${incoming.replies?.length || 0}:${payload.autoReplied ? "auto" : "msg"}`
    if (
      isFromOtherSide &&
      payload.action !== "mark-read" &&
      payload.action !== "status" &&
      !handledSoundKeysRef.current.has(soundKey)
    ) {
      recordHandledSoundKey(soundKey)
      playSupportNotificationSound(payload.autoReplied ? "auto-reply" : "incoming")
    }

    // If user is currently viewing this exact conversation, send immediate read receipt for real-time blue ticks
    const isViewingChat =
      typeof window !== "undefined" &&
      !document.hidden &&
      selectedThreadIdRef.current === incomingThreadId &&
      (window.innerWidth >= 768 || mobileChatOpenRef.current)

    if (isViewingChat && isFromOtherSide && payload.action !== "mark-read") {
      void markThreadQueriesRead([incoming])
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("queries-updated"))
    }
  }

  const {
    connectionState,
    typingByThread,
    presence,
    notifyTyping,
    stopTyping,
    emitSyncNudge,
  } = useSupportSocket({
    enabled: !accessRestricted,
    onQueryCreated: handleRealtimeQueryPayload,
    onQueryUpdated: handleRealtimeQueryPayload,
    onSyncNudge: () => {
      void fetchQueries(true)
    },
    onAutoReplyUpdated: ({ autoReplySettings }) => {
      if (!autoReplySettings) return
      setAutoReplyEnabled(autoReplySettings.enabled !== false)
      setAutoReplyCustomMessage(autoReplySettings.customMessage || "")
    },
    onReconnect: () => {
      void fetchQueries(true)
    },
  })

  useEffect(() => {
    fetchQueries()
  }, [])

  // Keep lightweight safety sync in case a proxy strips WebSockets (relaxes to 60s when Socket.IO is connected)
  useEffect(() => {
    if (accessRestricted) return
    const pollMs = connectionState === "connected" ? 60000 : 12000
    const interval = setInterval(() => fetchQueries(true), pollMs)
    return () => clearInterval(interval)
  }, [connectionState, accessRestricted])

  useEffect(() => {
    fetch("/api/admin/institute-access", { credentials: "include" })
      .then((res) => res.json())
      .then((data) => {
        if (data.themeColor) setThemeColor(data.themeColor)
      })
      .catch(() => {})
  }, [])

  // Group queries into WhatsApp-like Institute Threads (normalize populated instituteId object -> string key!)
  const instituteThreads = useMemo(() => {
    const threadMap: Record<string, InstituteThread> = {}

    queries.forEach((q) => {
      const rawInstId =
        typeof q.instituteId === "object" && q.instituteId !== null
          ? (q.instituteId as any)._id || (q.instituteId as any).id
          : q.instituteId
      const key = String(rawInstId || q.instituteCode || q.instituteName || "unknown")
      if (!threadMap[key]) {
        threadMap[key] = {
          instituteId: key,
          instituteName: q.instituteName || "Organization",
          instituteCode: q.instituteCode || "",
          instituteCity: q.instituteCity || "",
          contactEmail: q.contactEmail || "",
          contactPhone: q.contactPhone || "",
          queries: [],
          latestQuery: q,
          unreadCount: 0,
          pendingCount: 0,
          status: "resolved",
        }
      }

      threadMap[key].queries.push(q)
      if (isSuperAdmin ? !q.isReadByAdmin : !q.isReadByInstitute) {
        threadMap[key].unreadCount += 1
      }
      if (q.status === "pending") threadMap[key].pendingCount += 1

      if (new Date(q.createdAt) > new Date(threadMap[key].latestQuery.createdAt)) {
        threadMap[key].latestQuery = q
      }
    })

    // Sort queries inside each thread chronologically
    Object.values(threadMap).forEach((thread) => {
      thread.queries.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
      if (thread.pendingCount > 0) {
        thread.status = "pending"
      } else if (thread.queries.some((q) => q.status === "replied")) {
        thread.status = "replied"
      } else {
        thread.status = "resolved"
      }
    })

    return Object.values(threadMap).sort(
      (a, b) => new Date(b.latestQuery.createdAt).getTime() - new Date(a.latestQuery.createdAt).getTime()
    )
  }, [queries, isSuperAdmin])

  // Filtered threads based on search and status
  const filteredThreads = useMemo(() => {
    return instituteThreads.filter((thread) => {
      const query = search.trim().toLowerCase()
      const matchesSearch =
        !query ||
        thread.instituteName.toLowerCase().includes(query) ||
        thread.instituteCode.toLowerCase().includes(query) ||
        thread.contactEmail.toLowerCase().includes(query) ||
        thread.queries.some(
          (q) => q.subject.toLowerCase().includes(query) || q.message.toLowerCase().includes(query)
        )

      if (!matchesSearch) return false

      if (statusFilter === "unread") return thread.unreadCount > 0
      if (statusFilter === "pending") return thread.pendingCount > 0
      if (statusFilter === "replied") return thread.status === "replied"
      if (statusFilter === "resolved") return thread.status === "resolved"

      return true
    })
  }, [instituteThreads, search, statusFilter])

  // Select initial thread on first load
  useEffect(() => {
    if (!selectedThreadId && filteredThreads.length > 0) {
      setSelectedThreadId(filteredThreads[0].instituteId)
    }
  }, [filteredThreads, selectedThreadId])

  // Current active thread
  const activeThread = useMemo(() => {
    return instituteThreads.find((t) => t.instituteId === selectedThreadId) || null
  }, [instituteThreads, selectedThreadId])

  // Flatten all messages for the active thread chronologically
  const activeThreadMessages = useMemo(() => {
    if (!activeThread) return []
    const allMsgs: ChatMessage[] = []
    activeThread.queries.forEach((q) => {
      allMsgs.push(...getQueryMessages(q))
    })
    return allMsgs.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
  }, [activeThread])

  // Auto-scroll chat to bottom and ensure targetQueryId belongs to the open thread
  useEffect(() => {
    if (activeThread) {
      const switchedThread = prevThreadForScrollRef.current !== activeThread.instituteId
      const addedMessages = activeThreadMessages.length > prevMessageCountRef.current
      const isCurrentlyTyping = Boolean(typingByThread[activeThread.instituteId]?.isTyping)
      if (switchedThread || addedMessages || isCurrentlyTyping) {
        chatEndRef.current?.scrollIntoView({ behavior: switchedThread ? "auto" : "smooth" })
      }
      prevThreadForScrollRef.current = activeThread.instituteId
      prevMessageCountRef.current = activeThreadMessages.length

      const currentBelongsToThread = activeThread.queries.some((q) => q._id === targetQueryId)
      if (!currentBelongsToThread) {
        const latestPending = [...activeThread.queries].reverse().find((q) => q.status === "pending")
        if (latestPending) {
          setTargetQueryId(latestPending._id)
        } else if (activeThread.queries.length > 0) {
          setTargetQueryId(activeThread.queries[activeThread.queries.length - 1]._id)
        }
      }
    }
  }, [activeThread?.instituteId, activeThreadMessages.length, targetQueryId, typingByThread])

  // Auto-size composer textarea smoothly across mobile & desktop up to 112px
  useEffect(() => {
    const el = replyTextareaRef.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 42), 112)}px`
  }, [replyText, mobileChatOpen, selectedThreadId])

  // Handle selecting a thread
  const handleSelectThread = async (thread: InstituteThread) => {
    if (selectedThreadId && selectedThreadId !== thread.instituteId) {
      stopTyping(selectedThreadId, targetQueryId || undefined)
    }
    setSelectedThreadId(thread.instituteId)
    setMobileChatOpen(true)
    setReplyText("")

    // Mark unread queries in this thread as read immediately in parallel
    const unreadQueries = thread.queries.filter((q) => (isSuperAdmin ? !q.isReadByAdmin : !q.isReadByInstitute))
    if (unreadQueries.length > 0) {
      await markThreadQueriesRead(unreadQueries)
    }
  }

  // Handle sending a reply (Appends to replies without overwriting or losing selected chat!)
  const handleSendReply = async (status: "replied" | "resolved" = "replied") => {
    const trimmedReply = replyText.trim()
    if (!targetQueryId || !trimmedReply) {
      toast.error("Please enter a reply message before sending.")
      return
    }

    stopTyping(activeThread?.instituteId, targetQueryId)

    try {
      setSubmittingReply(true)
      const res = await fetch(`/api/admin/queries/${targetQueryId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reply: trimmedReply, status }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to send message")

      if (data.query?._id) {
        const len = data.query.replies?.length || 0
        recordHandledSoundKey(`${data.query._id}:reply:${len}:${data.autoReplied ? "auto" : "msg"}`)
      }
      if (!data.socketEmitted) {
        emitSyncNudge(activeThread?.instituteId, Boolean(data.autoReplied))
      }

      if (data.autoReplied) {
        playSupportNotificationSound("auto-reply")
        toast.success("Message sent — instant auto-reply received from Support Desk!")
      } else {
        playSupportNotificationSound("sent")
        toast.success(status === "resolved" ? "Query resolved and reply saved!" : "Message sent successfully!")
      }
      setReplyText("")

      const updatedTimestamp = new Date().toISOString()
      const newReplyObj: QueryReply = {
        senderRole: isSuperAdmin ? "admin" : "institute",
        senderName: isSuperAdmin ? "Progrentures Support Desk" : (currentInstitute?.name || "Institute Admin"),
        message: trimmedReply,
        createdAt: updatedTimestamp,
        isRead: false,
      }

      setQueries((prev) =>
        prev.map((q) => {
          if (q._id !== targetQueryId) return q
          if (data.query) {
            return {
              ...q,
              ...data.query,
              instituteName: q.instituteName,
              instituteCode: q.instituteCode,
              instituteCity: q.instituteCity,
            }
          }
          const existingReplies: QueryReply[] = q.replies
            ? [...q.replies]
            : (q.adminReply
            ? [{ senderRole: "admin" as const, senderName: q.adminRepliedByName || "Support", message: q.adminReply, createdAt: q.adminRepliedAt || q.createdAt, isRead: q.isReadByInstitute }]
            : [])
          return {
            ...q,
            adminReply: isSuperAdmin ? trimmedReply : q.adminReply,
            status: isSuperAdmin ? status : "pending",
            isReadByAdmin: isSuperAdmin,
            isReadByInstitute: !isSuperAdmin,
            adminRepliedAt: isSuperAdmin ? updatedTimestamp : q.adminRepliedAt,
            replies: [...existingReplies, newReplyObj],
          }
        })
      )
    } catch (err: any) {
      toast.error(err.message || "Failed to send reply")
    } finally {
      setSubmittingReply(false)
    }
  }

  // Handle saving Super Admin Auto-Reply configuration
  const handleSaveAutoReplySettings = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      setSavingAutoReply(true)
      const res = await fetch("/api/admin/queries", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: autoReplyEnabled,
          soundEnabled,
          customMessage: autoReplyCustomMessage.trim(),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to save auto-reply settings")
      toast.success(`Admin Auto-Reply ${autoReplyEnabled ? "enabled" : "disabled"}!`)
      setShowAutoReplyModal(false)
    } catch (err: any) {
      toast.error(err.message || "Failed to save settings")
    } finally {
      setSavingAutoReply(false)
    }
  }

  const handleToggleSound = () => {
    const next = !soundEnabled
    setSoundEnabled(next)
    setSupportSoundPreference(next)
    if (next) {
      playSupportNotificationSound("auto-reply")
      toast.success("Support notification sound turned ON")
    } else {
      toast.info("Support notification sound muted")
    }
  }

  // Handle submitting a brand new support query (for Institute)
  const handleSubmitNewQuery = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newSubject.trim() || !newMessage.trim()) {
      toast.error("Subject and message details are required.")
      return
    }

    try {
      setSubmittingNewQuery(true)
      const res = await fetch("/api/admin/queries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: newSubject.trim(),
          category: newCategory,
          message: newMessage.trim(),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to submit request")

      if (data.autoReplied) {
        playSupportNotificationSound("auto-reply")
        toast.success("Support query submitted — instant auto-reply received!")
      } else {
        playSupportNotificationSound("sent")
        toast.success("Support query submitted successfully!")
      }
      setShowNewQueryModal(false)
      setNewSubject("")
      setNewMessage("")
      if (data.query?._id) {
        recordHandledSoundKey(
          `${data.query._id}:created:${data.query.replies?.length || 0}:${data.autoReplied ? "auto" : "msg"}`
        )
        const createdThreadId = extractInstituteIdString(data.query.instituteId)
        if (!data.socketEmitted) {
          emitSyncNudge(createdThreadId, Boolean(data.autoReplied))
        }
        setQueries((prev) => upsertSupportQueryList(prev, data.query))
        if (createdThreadId) setSelectedThreadId(createdThreadId)
        setTargetQueryId(data.query._id)
        setMobileChatOpen(true)
      } else {
        await fetchQueries()
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to submit request")
    } finally {
      setSubmittingNewQuery(false)
    }
  }

  const totalUnread = instituteThreads.reduce((acc, t) => acc + t.unreadCount, 0)
  const totalPending = instituteThreads.reduce((acc, t) => acc + t.pendingCount, 0)
  const activeTyping = activeThread ? typingByThread[activeThread.instituteId] : undefined
  const isPeerOnlineInActiveThread = activeThread
    ? isSuperAdmin
      ? presence.onlineInstituteIds.includes(activeThread.instituteId)
      : presence.adminOnlineCount > 0
    : false

  const getInitials = (name: string) => {
    const clean = (name || "").replace(/[^a-zA-Z0-9 ]/g, "").trim()
    const parts = clean.split(" ").filter(Boolean)
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
    return clean.slice(0, 2).toUpperCase() || "OR"
  }

  const formatTime = (isoString: string) => {
    const date = new Date(isoString)
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  }

  const formatDateHeader = (isoString: string) => {
    const date = new Date(isoString)
    const today = new Date()
    const isToday =
      date.getDate() === today.getDate() &&
      date.getMonth() === today.getMonth() &&
      date.getFullYear() === today.getFullYear()
    if (isToday) return "Today"
    return date.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })
  }

  if (accessRestricted) {
    return (
      <div className="p-6">
        <div className="mx-auto max-w-xl rounded-2xl border border-[#cbd5e1] bg-[#eaf0f8] p-6 text-center space-y-3">
          <Lock className="mx-auto h-8 w-8 text-[#324158]" />
          <h1 className="text-base font-bold text-[#324158]">
            Contact Support Restricted
          </h1>
          <p className="text-xs text-[#324158]">
            Only your College Administrator has access to Contact Support &amp; Platform Requests.
          </p>
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#324158] px-4 py-2 text-xs font-semibold text-white"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div
      className={`h-[calc(100dvh-4.25rem)] lg:h-dvh flex flex-col min-h-0 overflow-hidden max-w-7xl mx-auto ${
        mobileChatOpen ? "p-0 md:p-5 md:space-y-3" : "p-2.5 sm:p-5 space-y-2.5 sm:space-y-3"
      }`}
    >
      {/* Page Header */}
      <div
        className={`shrink-0 ${
          mobileChatOpen ? "hidden md:flex" : "flex"
        } flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3 pb-2.5 border-b border-gray-200`}
      >
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-medium tracking-tight text-slate-900">
            {isSuperAdmin ? "Organization Communications" : "Platform Support & Communications"}
          </h1>
          <p className="text-[11px] sm:text-xs text-gray-500 mt-0.5">
            {isSuperAdmin
              ? "WhatsApp-style communication hub for organization queries & requests."
              : "Live support chat with Progrentures Platform Administrator."}
          </p>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 flex-wrap justify-start sm:justify-end">
          <span
            className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold ${
              connectionState === "connected"
                ? "bg-emerald-50/70 border-emerald-200 text-emerald-700"
                : "bg-[#eaf0f8] border-[#cbd5e1] text-[#324158]"
            }`}
            title={
              connectionState === "connected"
                ? "Socket.IO real-time connection active"
                : "Socket.IO disconnected (restart server with npm run dev / npm run start for instant sync)"
            }
          >
            <span
              className={`w-2 h-2 rounded-full ${
                connectionState === "connected" ? "bg-emerald-500 animate-pulse" : "bg-[#324158]"
              }`}
            />
            <span>{connectionState === "connected" ? "Live" : "Polling"}</span>
          </span>

          <button
            type="button"
            onClick={handleToggleSound}
            className={`flex items-center min-h-[34px] px-2.5 sm:px-3 py-1.5 rounded-xl border text-[11px] sm:text-xs font-semibold transition-colors shadow-2xs cursor-pointer touch-manipulation ${
              soundEnabled
                ? "bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100"
                : "bg-slate-50 border-gray-200 text-gray-500 hover:bg-gray-100"
            }`}
            title={soundEnabled ? "Sound notifications ON (click to mute)" : "Sound muted (click to turn ON)"}
          >
            <span>{soundEnabled ? "Sound ON" : "Muted"}</span>
          </button>

          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => setShowAutoReplyModal(true)}
              className={`flex items-center min-h-[34px] px-2.5 sm:px-3 py-1.5 rounded-xl border text-[11px] sm:text-xs font-semibold transition-colors shadow-2xs cursor-pointer touch-manipulation ${
                autoReplyEnabled
                  ? "bg-blue-50 border-blue-200 text-blue-800 hover:bg-blue-100"
                  : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"
              }`}
              title="Configure instant admin auto-reply"
            >
              <span>Auto-Reply: {autoReplyEnabled ? "ON" : "OFF"}</span>
            </button>
          )}

          {!isSuperAdmin && (
            <button
              type="button"
              onClick={() => setShowNewQueryModal(true)}
              className="flex items-center min-h-[34px] px-3 sm:px-3.5 py-1.5 bg-[#324158] text-white rounded-xl text-[11px] sm:text-xs font-semibold hover:bg-[#1e2a38] transition-colors shadow-2xs cursor-pointer touch-manipulation"
            >
              <span>New Request</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => fetchQueries(false)}
            disabled={loading}
            className="flex items-center min-h-[34px] px-2.5 sm:px-3 py-1.5 bg-white border border-gray-200 rounded-xl text-[11px] sm:text-xs font-semibold text-gray-700 hover:bg-[#eaf0f8] hover:text-[#324158] transition-colors shadow-2xs cursor-pointer touch-manipulation"
          >
            <span>{loading ? "Refreshing..." : "Refresh"}</span>
          </button>
        </div>
      </div>

      {/* Main WhatsApp Hub Container (With strict min-h-0 and overscroll containment to fix mouse wheel scrolling!) */}
      <div
        className={`flex-1 min-h-0 flex overflow-hidden bg-white shadow-xs ${
          mobileChatOpen
            ? "rounded-none md:rounded-2xl border-0 md:border border-gray-200"
            : "rounded-xl sm:rounded-2xl border border-gray-200"
        }`}
      >
        {/* ─── LEFT COLUMN: WhatsApp Chats List ─── */}
        <aside
          className={`w-full md:w-[300px] lg:w-[360px] xl:w-[390px] shrink-0 md:border-r border-gray-200 flex flex-col min-h-0 h-full bg-white overflow-hidden ${
            mobileChatOpen ? "hidden md:flex" : "flex"
          }`}
        >
          {/* Top Bar of Left Column */}
          <div className="p-3 bg-slate-50/90 border-b border-gray-200 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#324158] tracking-wider uppercase truncate">
                {isSuperAdmin ? `Institutes (${instituteThreads.length})` : "Your Topics"}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                {totalPending > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#eaf0f8] text-[#324158] border border-[#cbd5e1]">
                    {totalPending} Pending
                  </span>
                )}
                {totalUnread > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500 text-white animate-pulse">
                    {totalUnread} New
                  </span>
                )}
              </div>
            </div>

            {/* Search Bar */}
            <input
              type="text"
              placeholder={isSuperAdmin ? "Search institute, code, query..." : "Search topics, messages..."}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full px-3 py-2 sm:py-1.5 text-base sm:text-xs rounded-xl border border-gray-200 bg-white focus:outline-none focus:ring-2 focus:ring-[#324158]/15 focus:border-[#324158] transition-all"
            />

            {/* Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none text-[11px]">
              <button
                type="button"
                onClick={() => setStatusFilter("all")}
                style={statusFilter === "all" ? { backgroundColor: themeColor || "#2D3A4A" } : undefined}
                className={`min-h-[30px] px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer shrink-0 touch-manipulation ${
                  statusFilter === "all"
                    ? "text-white shadow-xs font-bold"
                    : "bg-white text-gray-600 hover:bg-gray-100 border border-gray-200"
                }`}
              >
                All ({instituteThreads.length})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter("pending")}
                style={statusFilter === "pending" ? { backgroundColor: themeColor || "#2D3A4A" } : undefined}
                className={`min-h-[30px] px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer shrink-0 touch-manipulation ${
                  statusFilter === "pending"
                    ? "text-white shadow-xs font-bold"
                    : "bg-white text-gray-600 hover:bg-gray-100 border border-gray-200"
                }`}
              >
                Pending {totalPending > 0 && `(${totalPending})`}
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter("unread")}
                style={statusFilter === "unread" ? { backgroundColor: themeColor || "#2D3A4A" } : undefined}
                className={`min-h-[30px] px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer shrink-0 touch-manipulation ${
                  statusFilter === "unread"
                    ? "text-white shadow-xs font-bold"
                    : "bg-white text-gray-600 hover:bg-gray-100 border border-gray-200"
                }`}
              >
                Unread {totalUnread > 0 && `(${totalUnread})`}
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter("replied")}
                style={statusFilter === "replied" ? { backgroundColor: themeColor || "#2D3A4A" } : undefined}
                className={`min-h-[30px] px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer shrink-0 touch-manipulation ${
                  statusFilter === "replied"
                    ? "text-white shadow-xs font-bold"
                    : "bg-white text-gray-600 hover:bg-gray-100 border border-gray-200"
                }`}
              >
                Replied
              </button>
            </div>
          </div>

          {/* Scrollable List with strict overscroll containment */}
          <div
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-gray-100"
            style={{ overscrollBehavior: "contain" }}
          >
            {loading && queries.length === 0 ? (
              <div className="p-8 text-center text-xs text-gray-400">Loading conversations...</div>
            ) : filteredThreads.length === 0 ? (
              <div className="p-8 sm:p-10 text-center space-y-2.5">
                <p className="text-xs font-bold text-gray-800">No conversations found</p>
                <p className="text-[11px] text-gray-400">
                  {!isSuperAdmin && queries.length === 0
                    ? "Start a conversation with Progrentures Support Desk."
                    : "No requests match the selected filter."}
                </p>
                {!isSuperAdmin && queries.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setShowNewQueryModal(true)}
                    className="inline-flex items-center min-h-[38px] px-4 py-2 bg-[#324158] text-white rounded-xl text-xs font-semibold hover:bg-[#1e2a38] transition-colors shadow-xs cursor-pointer touch-manipulation"
                  >
                    New Request
                  </button>
                )}
              </div>
            ) : (
              filteredThreads.map((thread) => {
                const isSelected = selectedThreadId === thread.instituteId
                const hasUnread = thread.unreadCount > 0
                const hasPending = thread.pendingCount > 0
                const latest = thread.latestQuery
                const threadMsgs = thread.queries.flatMap((q) => getQueryMessages(q))
                const lastMsg = threadMsgs[threadMsgs.length - 1] || null
                const isLastMsgMine = lastMsg
                  ? isSuperAdmin
                    ? lastMsg.senderRole === "admin"
                    : lastMsg.senderRole === "institute"
                  : false
                const isThreadTyping = Boolean(typingByThread[thread.instituteId]?.isTyping)
                const isThreadOnline = isSuperAdmin
                  ? presence.onlineInstituteIds.includes(thread.instituteId)
                  : presence.adminOnlineCount > 0

                return (
                  <div
                    key={thread.instituteId}
                    onClick={() => handleSelectThread(thread)}
                    className={`p-3 sm:p-3.5 sm:px-4 transition-all cursor-pointer flex items-start gap-2.5 sm:gap-3 border-l-4 active:bg-slate-100 touch-manipulation ${
                      isSelected
                        ? "bg-[#eaf0f8]/80 border-l-[#324158]"
                        : hasUnread
                        ? "bg-[#eaf0f8]/70 border-l-[#324158] hover:bg-[#eaf0f8]"
                        : "border-l-transparent hover:bg-slate-50/80"
                    }`}
                  >
                    {/* Avatar */}
                    <div className="relative shrink-0">
                      <div className="w-10 h-10 rounded-2xl bg-[#324158] text-white flex items-center justify-center font-bold text-xs shadow-xs">
                        {isSuperAdmin ? getInitials(thread.instituteName) : <ShieldCheck size={18} />}
                      </div>
                      {isThreadOnline ? (
                        <span
                          className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white"
                          title="Online"
                        />
                      ) : hasPending ? (
                        <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#324158] border-2 border-white" />
                      ) : null}
                    </div>

                    {/* Preview */}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <h3 className="text-xs font-bold text-gray-900 truncate">{thread.instituteName}</h3>
                          {thread.instituteCode && (
                            <span className="text-[9px] font-mono px-1.5 py-0.2 bg-gray-100 text-[#324158] font-bold rounded shrink-0">
                              {thread.instituteCode}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-gray-400 shrink-0">
                          {formatTime(lastMsg ? lastMsg.createdAt : latest.createdAt)}
                        </span>
                      </div>

                      <p className="text-xs font-semibold text-[#324158] truncate">{latest.subject}</p>
                      <p className="text-[11px] text-gray-500 truncate flex items-center gap-1.5">
                        {isThreadTyping ? (
                          <SupportTypingIndicator label="typing" />
                        ) : (
                          <>
                            {isLastMsgMine && (
                              <span
                                className={`text-[10px] font-semibold shrink-0 ${
                                  lastMsg?.isRead ? "text-sky-600" : "text-gray-400"
                                }`}
                                title={lastMsg?.isRead ? "Read by recipient" : "Delivered"}
                              >
                                {lastMsg?.isRead ? "Read:" : "Sent:"}
                              </span>
                            )}
                            <span className="truncate">{lastMsg?.message || latest.message}</span>
                          </>
                        )}
                      </p>

                      <div className="flex items-center justify-between pt-0.5 text-[10px]">
                        <span className="text-gray-400 font-medium">
                          {thread.queries.length} {thread.queries.length === 1 ? "ticket" : "tickets"}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {hasPending ? (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-[#eaf0f8] text-[#324158]">
                              Pending
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-emerald-100 text-emerald-800">
                              Replied
                            </span>
                          )}
                          {hasUnread && (
                            <span className="min-w-4 h-4 px-1 rounded-full bg-rose-500 text-white font-extrabold text-[9px] flex items-center justify-center">
                              {thread.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </aside>

        {/* ─── RIGHT COLUMN: WhatsApp Chat Stream & Message Input ─── */}
        <main
          className={`flex-1 min-w-0 h-full flex flex-col min-h-0 overflow-hidden bg-[#f8fafc] ${
            mobileChatOpen ? "flex" : "hidden md:flex"
          }`}
        >
          {activeThread ? (
            <>
              {/* WhatsApp Chat Top Header */}
              <div className="p-2.5 px-3 sm:p-3 sm:px-6 bg-white border-b border-gray-200 flex items-center justify-between gap-2 sm:gap-3 shrink-0 shadow-2xs">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => setMobileChatOpen(false)}
                    className="md:hidden min-h-[36px] px-2.5 py-1.5 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-100 active:bg-gray-200 cursor-pointer shrink-0 touch-manipulation"
                    title="Back to list"
                  >
                    Back
                  </button>

                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-[#324158] text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-xs">
                    {isSuperAdmin ? getInitials(activeThread.instituteName) : <ShieldCheck size={18} />}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <h2 className="text-xs sm:text-sm font-bold text-gray-900 truncate">
                        {activeThread.instituteName}
                      </h2>
                      {activeThread.instituteCode && (
                        <span className="text-[9px] sm:text-[10px] font-mono px-1.5 sm:px-2 py-0.5 bg-[#eaf0f8] text-[#324158] font-bold rounded shrink-0">
                          {activeThread.instituteCode}
                        </span>
                      )}
                    </div>
                    {activeTyping?.isTyping ? (
                      <div className="mt-0.5">
                        <SupportTypingIndicator label="typing" className="text-[11px]" />
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-[11px] text-gray-500 mt-0.5 min-w-0">
                        {isPeerOnlineInActiveThread && (
                          <span className="inline-flex items-center gap-1 text-emerald-600 font-semibold shrink-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            <span>Online</span>
                          </span>
                        )}
                        <a
                          href={`mailto:${activeThread.contactEmail}`}
                          className="hover:text-[#324158] hover:underline truncate min-w-0"
                        >
                          {activeThread.contactEmail}
                        </a>
                        {activeThread.contactPhone && (
                          <a
                            href={`tel:${activeThread.contactPhone}`}
                            className="hidden sm:inline hover:text-[#324158] hover:underline shrink-0"
                          >
                            {activeThread.contactPhone}
                          </a>
                        )}
                        {activeThread.instituteCity && (
                          <span className="hidden md:inline text-gray-400 truncate">
                            {activeThread.instituteCity}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  {!isSuperAdmin && (
                    <button
                      type="button"
                      onClick={() => setShowNewQueryModal(true)}
                      className="md:hidden min-h-[34px] px-2.5 py-1 bg-[#324158] text-white rounded-xl text-[11px] font-semibold hover:bg-[#1e2a38] transition-colors cursor-pointer touch-manipulation"
                    >
                      New Request
                    </button>
                  )}
                  <span
                    className={`px-2 sm:px-2.5 py-1 rounded-full text-[9px] sm:text-[10px] font-bold uppercase tracking-wider whitespace-nowrap ${
                      activeThread.pendingCount > 0
                        ? "bg-[#eaf0f8] text-[#324158] border border-[#cbd5e1]"
                        : "bg-emerald-100 text-emerald-800 border border-emerald-200"
                    }`}
                  >
                    {activeThread.pendingCount > 0 ? `${activeThread.pendingCount} Pending` : "All Replied"}
                  </span>
                </div>
              </div>

              {/* WhatsApp Messages Scroll Canvas (With overscroll-contain so mouse wheel scrolling never escapes!) */}
              <div
                className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 sm:p-6 space-y-3 sm:space-y-4 bg-[#f8fafc]"
                style={{ overscrollBehavior: "contain" }}
              >
                {activeThreadMessages.map((msg, idx) => {
                  const cat = msg.category ? (CATEGORY_META[msg.category] || CATEGORY_META.general) : null
                  const showDateHeader =
                    idx === 0 ||
                    formatDateHeader(msg.createdAt) !== formatDateHeader(activeThreadMessages[idx - 1].createdAt)

                  // Determine side:
                  // For Super Admin: Admin is Right, Institute is Left
                  // For Institute: Institute is Right, Admin is Left
                  const isSenderUser = isSuperAdmin ? msg.senderRole === "admin" : msg.senderRole === "institute"

                  return (
                    <div key={msg.id} className="space-y-3">
                      {showDateHeader && (
                        <div className="flex items-center justify-center my-2 sm:my-3">
                          <span className="px-3 py-1 rounded-full text-[10px] font-bold text-gray-500 bg-white border border-gray-200 shadow-2xs">
                            {formatDateHeader(msg.createdAt)}
                          </span>
                        </div>
                      )}

                      {/* Chat Bubble Container */}
                      <div className={`flex items-start gap-1.5 sm:gap-2 max-w-[92%] sm:max-w-[78%] ${isSenderUser ? "ml-auto justify-end" : ""}`}>
                        {!isSenderUser && (
                          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-[10px] shrink-0 mt-1">
                            {isSuperAdmin ? getInitials(activeThread.instituteName) : <ShieldCheck size={14} className="text-[#324158]" />}
                          </div>
                        )}

                        <div
                          className={`p-3 sm:p-3.5 rounded-2xl shadow-xs text-left min-w-0 w-full space-y-1.5 break-words ${
                            isSenderUser
                              ? "bg-[#324158] text-white rounded-tr-xs"
                              : "bg-white text-gray-900 border border-gray-200 rounded-tl-xs"
                          }`}
                        >
                          {/* Bubble Top Row for query details */}
                          {msg.isOriginalQuery && (
                            <div
                              className={`flex flex-wrap items-center justify-between gap-1.5 border-b pb-1.5 ${
                                isSenderUser ? "border-white/15" : "border-gray-100"
                              }`}
                            >
                              {cat && (
                                <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${cat.bg} ${cat.text}`}>
                                  {cat.label}
                                </span>
                              )}
                              <span
                                className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full ${
                                  msg.status === "resolved"
                                    ? "bg-slate-100 text-slate-700"
                                    : msg.status === "replied"
                                    ? "bg-blue-50 text-blue-700"
                                    : "bg-[#eaf0f8] text-[#324158]"
                                }`}
                              >
                                {msg.status}
                              </span>
                            </div>
                          )}

                          {/* Message Header */}
                          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                            <span className={`text-[11px] font-bold flex items-center gap-1.5 flex-wrap ${isSenderUser ? "text-slate-200" : "text-gray-700"}`}>
                              <span>{msg.senderName}</span>
                              {msg.isAutoReply && (
                                <span className={`inline-flex items-center px-1.5 py-0.2 rounded text-[9px] font-bold uppercase tracking-wide ${
                                  isSenderUser
                                    ? "bg-white/15 text-slate-200 border border-white/20"
                                    : "bg-blue-50 text-blue-700 border border-blue-200"
                                }`}>
                                  Auto-Reply
                                </span>
                              )}
                            </span>
                            {msg.subject && msg.isOriginalQuery && (
                              <span className={`text-[10px] font-bold truncate max-w-full sm:max-w-[220px] ${isSenderUser ? "text-slate-300" : "text-[#324158]"}`}>
                                {msg.subject}
                              </span>
                            )}
                          </div>

                          {/* Subject banner if original query */}
                          {msg.subject && !isSenderUser && msg.isOriginalQuery && (
                            <h4 className="text-xs font-bold text-[#324158] break-words">{msg.subject}</h4>
                          )}

                          {/* Message Body */}
                          <p className={`text-xs whitespace-pre-wrap leading-relaxed break-words [overflow-wrap:anywhere] ${isSenderUser ? "text-slate-100" : "text-gray-800"}`}>
                            {msg.message}
                          </p>

                          {/* Footer with time & read status */}
                          <div className={`flex items-center justify-end gap-1.5 text-[10px] pt-0.5 ${isSenderUser ? "text-slate-300" : "text-gray-400"}`}>
                            <span className="tabular-nums">{formatTime(msg.createdAt)}</span>
                            {isSenderUser && (
                              <span
                                className={`ml-0.5 font-semibold ${
                                  msg.isRead ? "text-sky-300" : "text-slate-400"
                                }`}
                              >
                                {msg.isRead ? "Read" : "Sent"}
                              </span>
                            )}
                          </div>
                        </div>

                        {isSenderUser && (
                          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-[#324158] text-white flex items-center justify-center shrink-0 mt-1 shadow-xs">
                            {isSuperAdmin ? <ShieldCheck size={14} /> : <User size={14} />}
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
                {activeTyping?.isTyping && (
                  <div className="flex items-start gap-1.5 sm:gap-2 max-w-[85%] sm:max-w-[70%] animate-in fade-in slide-in-from-bottom-1 duration-150">
                    <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-[10px] shrink-0 mt-0.5">
                      {isSuperAdmin ? getInitials(activeThread.instituteName) : <ShieldCheck size={14} className="text-[#324158]" />}
                    </div>
                    <div className="px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-2xl rounded-tl-xs bg-white border border-emerald-200 shadow-xs flex items-center">
                      <SupportTypingIndicator symbolOnly label="typing" />
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Bottom Message Input Bar */}
              <div className="p-2.5 sm:p-4 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:pb-4 bg-white border-t border-gray-200 space-y-2 shrink-0">
                {/* Target Query Selector if multiple tickets exist */}
                {activeThread.queries.length > 1 && (
                  <div className="flex items-center gap-2 text-xs min-w-0">
                    <span className="text-gray-500 text-[11px] font-semibold shrink-0">Thread:</span>
                    <select
                      value={targetQueryId || ""}
                      onChange={(e) => setTargetQueryId(e.target.value)}
                      className="flex-1 min-w-0 w-full sm:max-w-sm text-base sm:text-xs px-2.5 py-1.5 sm:py-1 rounded-lg border border-gray-200 bg-gray-50 font-medium text-gray-800 focus:outline-none focus:border-[#324158] truncate"
                    >
                      {activeThread.queries.map((q) => (
                        <option key={q._id} value={q._id}>
                          [{q.status.toUpperCase()}] {q.subject} ({formatDateHeader(q.createdAt)})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Quick Templates (for Admin) */}
                {isSuperAdmin && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
                    <span className="text-[10px] font-bold text-gray-400 shrink-0">
                      Quick:
                    </span>
                    {QUICK_TEMPLATES.map((tmpl, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setReplyText(tmpl)}
                        className="px-2.5 py-1.5 sm:py-1 rounded-lg bg-gray-50 hover:bg-[#eaf0f8] hover:text-[#324158] text-[11px] sm:text-[10px] text-gray-600 font-medium border border-gray-200 transition-colors shrink-0 text-left cursor-pointer touch-manipulation"
                      >
                        {tmpl.slice(0, 38)}...
                      </button>
                    ))}
                  </div>
                )}

                {/* Input & Action Buttons */}
                <div
                  className={
                    isSuperAdmin
                      ? "flex flex-col sm:flex-row items-stretch sm:items-end gap-2 sm:gap-2.5"
                      : "flex items-end gap-2 sm:gap-2.5"
                  }
                >
                  <textarea
                    ref={replyTextareaRef}
                    rows={1}
                    enterKeyHint="send"
                    value={replyText}
                    onChange={(e) => {
                      const val = e.target.value
                      setReplyText(val)
                      if (val.trim()) {
                        notifyTyping(activeThread.instituteId, targetQueryId || undefined)
                      } else {
                        stopTyping(activeThread.instituteId, targetQueryId || undefined)
                      }
                    }}
                    onBlur={() => stopTyping(activeThread.instituteId, targetQueryId || undefined)}
                    onKeyDown={(e) => {
                      const isDesktopPointer =
                        typeof window !== "undefined" &&
                        typeof window.matchMedia === "function" &&
                        window.matchMedia("(pointer: fine)").matches
                      if (e.key === "Enter" && !e.shiftKey && isDesktopPointer) {
                        e.preventDefault()
                        if (!submittingReply && replyText.trim()) {
                          void handleSendReply("replied")
                        }
                      }
                    }}
                    placeholder={
                      isSuperAdmin
                        ? `Type your reply to ${activeThread.instituteName}...`
                        : "Type your message to Support Desk..."
                    }
                    className="flex-1 min-w-0 w-full min-h-[42px] max-h-28 text-base sm:text-xs px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#324158]/15 focus:border-[#324158] transition-all resize-none leading-snug sm:leading-relaxed"
                  />

                  <div
                    className={
                      isSuperAdmin
                        ? "grid grid-cols-2 sm:flex items-center justify-end gap-2 shrink-0"
                        : "flex items-center justify-end gap-2 shrink-0"
                    }
                  >
                    {isSuperAdmin && (
                      <button
                        type="button"
                        onClick={() => handleSendReply("resolved")}
                        disabled={submittingReply || !replyText.trim()}
                        className="min-h-[42px] px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200 transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center touch-manipulation"
                        title="Send response and mark as resolved"
                      >
                        <span className="whitespace-nowrap">Resolve</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleSendReply("replied")}
                      disabled={submittingReply || !replyText.trim()}
                      className="min-h-[42px] px-4 sm:px-5 py-2.5 rounded-xl text-xs font-semibold bg-[#324158] text-white hover:bg-[#1e2a38] shadow-xs transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center touch-manipulation"
                    >
                      {submittingReply ? (
                        <span className="whitespace-nowrap">Sending...</span>
                      ) : isSuperAdmin ? (
                        <span className="whitespace-nowrap">Send Message</span>
                      ) : (
                        <>
                          <span className="sm:hidden whitespace-nowrap">Send</span>
                          <span className="hidden sm:inline whitespace-nowrap">Send Message</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </>
          ) : (
            /* Empty State */
            <div className="flex-1 flex flex-col items-center justify-center p-6 sm:p-8 text-center space-y-2.5">
              <h3 className="text-base font-bold text-gray-800">
                {isSuperAdmin ? "Progrentures Support Desk" : "Welcome to Support"}
              </h3>
              <p className="text-xs text-gray-500 max-w-sm">
                {isSuperAdmin
                  ? "Select an organization from the left chat list to view communications, send messages, or resolve requests."
                  : "Click 'New Request' above to submit a quota increase or support inquiry to our team."}
              </p>
              {!isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => setShowNewQueryModal(true)}
                  className="inline-flex items-center min-h-[38px] px-4 py-2 bg-[#324158] text-white rounded-xl text-xs font-semibold hover:bg-[#1e2a38] transition-colors shadow-xs cursor-pointer touch-manipulation"
                >
                  New Request
                </button>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Super Admin Auto-Reply Settings Modal */}
      {showAutoReplyModal && isSuperAdmin && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-2.5 sm:p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-gray-200 w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
            <div className="shrink-0 flex items-center justify-between p-4 px-5 border-b border-gray-100 bg-slate-50/70">
              <h3 className="text-sm font-bold text-[#324158]">Admin Auto-Reply Settings</h3>
              <button
                type="button"
                onClick={() => setShowAutoReplyModal(false)}
                className="min-h-[34px] text-xs font-semibold text-gray-500 hover:text-gray-800 cursor-pointer px-2.5 py-1 rounded-lg hover:bg-gray-100 touch-manipulation"
              >
                Close
              </button>
            </div>

            <form
              onSubmit={handleSaveAutoReplySettings}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-4 text-xs"
            >
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <p className="font-bold text-slate-800">Enable Instant Auto-Reply</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Automatically send an admin acknowledgment when an organization submits an issue or query.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAutoReplyEnabled((prev) => !prev)}
                  className={`w-11 h-6 flex items-center rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ml-3 touch-manipulation ${
                    autoReplyEnabled ? "bg-[#324158]" : "bg-slate-300"
                  }`}
                >
                  <span
                    className={`bg-white w-5 h-5 rounded-full shadow-xs transform transition-transform ${
                      autoReplyEnabled ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">
                  Custom Auto-Reply Message <span className="font-normal text-gray-400">(Optional)</span>
                </label>
                <textarea
                  rows={4}
                  placeholder="Leave blank to send the default Progrentures Support Desk opening message (or write custom text using {institute} and {subject})."
                  value={autoReplyCustomMessage}
                  onChange={(e) => setAutoReplyCustomMessage(e.target.value)}
                  className="w-full p-3 rounded-xl border border-gray-200 text-base sm:text-xs font-medium focus:outline-none focus:border-[#324158] resize-none leading-relaxed"
                />
                <p className="text-[10px] text-gray-400 mt-1">
                  Note: Tickets stay marked as <strong>Pending</strong> so your admin team never misses manual follow-ups.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setShowAutoReplyModal(false)}
                  className="flex-1 sm:flex-none min-h-[42px] px-4 py-2 rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-50 cursor-pointer font-medium touch-manipulation"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAutoReply}
                  className="flex-1 sm:flex-none min-h-[42px] px-5 py-2 rounded-xl bg-[#324158] text-white hover:bg-[#1e2a38] font-bold shadow-xs cursor-pointer disabled:opacity-50 touch-manipulation"
                >
                  {savingAutoReply ? "Saving..." : "Save Settings"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Request Modal for Institute */}
      {showNewQueryModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-2.5 sm:p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-gray-200 w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
            <div className="shrink-0 flex items-center justify-between p-4 px-5 border-b border-gray-100 bg-slate-50/70">
              <h3 className="text-sm font-bold text-[#324158]">New Support Request</h3>
              <button
                type="button"
                onClick={() => {
                  stopTyping(currentInstitute?.id)
                  setShowNewQueryModal(false)
                }}
                className="min-h-[34px] text-xs font-semibold text-gray-500 hover:text-gray-800 cursor-pointer px-2.5 py-1 rounded-lg hover:bg-gray-100 touch-manipulation"
              >
                Close
              </button>
            </div>

            <form
              onSubmit={handleSubmitNewQuery}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-4 text-xs"
            >
              <div>
                <label className="font-bold text-gray-700 block mb-1">Request Category:</label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="w-full px-3 py-2.5 sm:py-2 rounded-xl border border-gray-200 bg-white text-base sm:text-xs font-medium focus:outline-none focus:border-[#324158]"
                >
                  <option value="quota_increase">Exam / Aspirant Quota Increase</option>
                  <option value="billing_fees">Billing, License & Validity</option>
                  <option value="feature_request">Feature Request / Customization</option>
                  <option value="technical_issue">Technical Support / Bug</option>
                  <option value="general">General Support</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">Subject / Summary:</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Request to increase max exams from 20 to 50"
                  value={newSubject}
                  onChange={(e) => {
                    const val = e.target.value
                    setNewSubject(val)
                    if (val.trim()) notifyTyping(currentInstitute?.id)
                  }}
                  onBlur={() => stopTyping(currentInstitute?.id)}
                  className="w-full px-3 py-2.5 sm:py-2 rounded-xl border border-gray-200 text-base sm:text-xs font-medium focus:outline-none focus:border-[#324158]"
                />
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">Message Details:</label>
                <textarea
                  required
                  rows={4}
                  placeholder="Describe your requirement, reason, or details..."
                  value={newMessage}
                  onChange={(e) => {
                    const val = e.target.value
                    setNewMessage(val)
                    if (val.trim()) notifyTyping(currentInstitute?.id)
                    else stopTyping(currentInstitute?.id)
                  }}
                  onBlur={() => stopTyping(currentInstitute?.id)}
                  className="w-full p-3 rounded-xl border border-gray-200 text-base sm:text-xs font-medium focus:outline-none focus:border-[#324158] resize-none leading-relaxed"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => {
                    stopTyping(currentInstitute?.id)
                    setShowNewQueryModal(false)
                  }}
                  className="flex-1 sm:flex-none min-h-[42px] px-4 py-2 rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-50 cursor-pointer font-medium touch-manipulation"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingNewQuery}
                  className="flex-1 sm:flex-none min-h-[42px] px-5 py-2 rounded-xl bg-[#324158] text-white hover:bg-[#1e2a38] font-bold shadow-xs cursor-pointer disabled:opacity-50 flex items-center justify-center touch-manipulation"
                >
                  <span>{submittingNewQuery ? "Submitting..." : "Send Request"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
