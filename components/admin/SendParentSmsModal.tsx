"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import {
  X,
  MessageSquare,
  Loader2,
  Send,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Smartphone,
} from "lucide-react"
import { toast } from "sonner"
import { buildSmsHref } from "@/lib/smsGateway"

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

interface DeliveryResult {
  studentId: string
  name: string
  category: "present" | "absent"
  phone: string
  status: "sent" | "failed" | "skipped"
  error?: string
}

interface SendParentSmsModalProps {
  exam: { _id: string; title: string } | null
  onClose: () => void
}

export function SendParentSmsModal({ exam, onClose }: SendParentSmsModalProps) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [gatewayConfigured, setGatewayConfigured] = useState(false)
  const [gatewayStatusMessage, setGatewayStatusMessage] = useState("")
  const [present, setPresent] = useState<RecipientItem[]>([])
  const [absent, setAbsent] = useState<RecipientItem[]>([])
  const [missingPhoneCount, setMissingPhoneCount] = useState(0)
  const [mode, setMode] = useState<"both" | "present" | "absent">("both")
  const [sending, setSending] = useState(false)
  const [summary, setSummary] = useState<{
    sentCount: number
    failedCount: number
    skippedCount: number
    results: DeliveryResult[]
  } | null>(null)

  useEffect(() => {
    if (!exam?._id) return
    let cancelled = false
    setLoading(true)
    setError("")
    setSummary(null)
    setMode("both")

    fetch(`/api/exams/${exam._id}/notify-parents`, { credentials: "include" })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || "Failed to load parent SMS preview.")
        return data
      })
      .then((data) => {
        if (cancelled) return
        setGatewayConfigured(Boolean(data.gatewayConfigured))
        setGatewayStatusMessage(typeof data.gatewayStatusMessage === "string" ? data.gatewayStatusMessage : "")
        setPresent(Array.isArray(data.present) ? data.present : [])
        setAbsent(Array.isArray(data.absent) ? data.absent : [])
        setMissingPhoneCount(Number(data.missingPhoneCount || 0))
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || "Failed to load recipients.")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [exam?._id])

  if (!exam) return null

  const activeRecipients =
    mode === "present" ? present : mode === "absent" ? absent : [...present, ...absent]
  const validTargetsCount = activeRecipients.filter((r) => Boolean(r.normalizedPhone)).length
  const missingInSelection = activeRecipients.length - validTargetsCount

  const handleSend = async () => {
    if (!gatewayConfigured || validTargetsCount === 0 || sending) return
    setSending(true)
    setError("")
    try {
      const res = await fetch(`/api/exams/${exam._id}/notify-parents`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ mode }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "Failed to send SMS messages.")
      setSummary({
        sentCount: Number(data.sentCount || 0),
        failedCount: Number(data.failedCount || 0),
        skippedCount: Number(data.skippedCount || 0),
        results: Array.isArray(data.results) ? data.results : [],
      })
      toast.success(
        `SMS finished: ${data.sentCount || 0} sent, ${data.failedCount || 0} failed, ${data.skippedCount || 0} skipped.`
      )
    } catch (err: any) {
      const msg = err?.message || "Failed to send SMS messages."
      setError(msg)
      toast.error(msg)
    } finally {
      setSending(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={() => !sending && onClose()}
    >
      <div
        className="w-full max-w-2xl max-h-[calc(100dvh-2rem)] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#324158] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <MessageSquare size={18} />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold truncate">Send Parent SMS</h2>
              <p className="text-[11px] text-slate-200 truncate">{exam.title}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={sending}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-200 hover:text-white hover:bg-white/10 cursor-pointer disabled:opacity-40"
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 size={20} className="animate-spin text-[#324158]" />
              <span>Loading present &amp; absent students...</span>
            </div>
          ) : (
            <>
              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 flex items-start gap-2">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {!gatewayConfigured && (
                <div className="rounded-xl border border-[#324158]/20 bg-[#eaf0f8] p-3.5 text-xs text-[#324158] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2">
                    <Smartphone size={16} className="shrink-0 mt-0.5" />
                    <p className="leading-relaxed">
                      <strong>SMS Gateway not ready.</strong>{" "}
                      {gatewayStatusMessage ||
                        "Add your TextBee API Key in Settings to send automatically from your coaching phone, or use the manual SMS buttons below."}
                    </p>
                  </div>
                  <Link
                    href="/admin/settings"
                    onClick={onClose}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#324158] text-white text-[11px] font-semibold shrink-0 hover:bg-[#26354B]"
                  >
                    Open Settings <ExternalLink size={12} />
                  </Link>
                </div>
              )}

              {/* Summary Counters */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Present</p>
                  <p className="text-lg font-bold text-[#324158] tabular-nums">{present.length}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Absent</p>
                  <p className="text-lg font-bold text-[#324158] tabular-nums">{absent.length}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Missing #</p>
                  <p className="text-lg font-bold text-slate-700 tabular-nums">{missingPhoneCount}</p>
                </div>
              </div>

              {/* Delivery Report */}
              {summary ? (
                <div className="space-y-3">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900 flex items-center gap-2.5">
                    <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                    <span>
                      <strong>Sent:</strong> {summary.sentCount} · <strong>Failed:</strong> {summary.failedCount} ·{" "}
                      <strong>Skipped:</strong> {summary.skippedCount}
                    </span>
                  </div>
                  <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 max-h-64 overflow-y-auto">
                    {summary.results.map((r) => (
                      <div key={r.studentId} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">{r.name}</p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {r.category === "present" ? "Present" : "Absent"} · {r.phone || "No parent phone"}
                            {r.error ? ` · ${r.error}` : ""}
                          </p>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                            r.status === "sent"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : r.status === "failed"
                                ? "bg-rose-50 text-rose-700 border border-rose-200"
                                : "bg-slate-100 text-slate-600 border border-slate-200"
                          }`}
                        >
                          {r.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  {/* Mode Selector */}
                  <div className="flex flex-wrap items-center gap-2">
                    {(
                      [
                        { id: "both", label: `Both (${present.length + absent.length})` },
                        { id: "present", label: `Present Only (${present.length})` },
                        { id: "absent", label: `Absent Only (${absent.length})` },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={sending}
                        onClick={() => setMode(opt.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                          mode === opt.id
                            ? "bg-[#324158] text-white border-[#324158]"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {/* Recipient Preview */}
                  {activeRecipients.length === 0 ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 py-8 text-center text-xs text-slate-500">
                      No students found in this category.
                    </div>
                  ) : (
                    <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 max-h-64 overflow-y-auto">
                      {activeRecipients.map((item) => (
                        <div key={item.studentId} className="px-3.5 py-2.5 flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="text-xs font-semibold text-slate-900">{item.name}</p>
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-[#eaf0f8] text-[#324158] border border-[#324158]/20">
                                {item.category === "present"
                                  ? `${item.score}/${item.maxScore} (${item.percentage}%)`
                                  : "Absent"}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 break-words">{item.message}</p>
                            <p className="text-[10px] font-medium text-slate-400">
                              Parent: {item.normalizedPhone || item.parentPhone || "Not provided (will be skipped)"}
                            </p>
                          </div>
                          {item.normalizedPhone && (
                            <a
                              href={buildSmsHref(item.normalizedPhone, item.message)}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[10px] font-semibold text-[#324158] shrink-0 whitespace-nowrap"
                              title="Open in phone/PC SMS app"
                            >
                              SMS App
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {missingInSelection > 0 && (
                    <p className="text-[11px] text-slate-500">
                      {missingInSelection} student{missingInSelection === 1 ? "" : "s"} in this selection{" "}
                      {missingInSelection === 1 ? "has" : "have"} no valid Parent Mobile number and will be skipped.
                    </p>
                  )}
                </>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            disabled={sending}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
          >
            {summary ? "Close" : "Cancel"}
          </button>

          {!summary && (
            <button
              type="button"
              disabled={loading || sending || !gatewayConfigured || validTargetsCount === 0}
              onClick={() => void handleSend()}
              className="px-4 py-2 rounded-xl bg-[#324158] hover:bg-[#26354B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {sending ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>Sending SMS...</span>
                </>
              ) : (
                <>
                  <Send size={14} />
                  <span>Send SMS ({validTargetsCount})</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

