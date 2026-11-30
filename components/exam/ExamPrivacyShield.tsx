"use client"

import { ShieldAlert, Lock } from "lucide-react"
import type { PrivacyShieldReason } from "@/hooks/use-anti-screenshot"

interface ExamPrivacyShieldProps {
  enabled: boolean
  shieldReason: PrivacyShieldReason
  cooldownSeconds: number
  captureAttempts: number
  onDismiss: () => void
  studentName?: string
  rollNumber?: string
}

const WATERMARK_SLOTS = Array.from({ length: 18 }, (_, i) => i)

export function ExamPrivacyShield({
  enabled,
  shieldReason,
  cooldownSeconds,
  captureAttempts,
  onDismiss,
  studentName = "Candidate",
  rollNumber = "",
}: ExamPrivacyShieldProps) {
  if (!enabled) return null

  const cleanLabel = `${studentName}${rollNumber ? ` (${rollNumber})` : ""} · EXAM PROTECTED`

  const copy =
    shieldReason === "screenshot-key"
      ? {
          title: "Screenshot Capture Blocked",
          detail:
            "Taking screenshots or screen captures is disabled during this exam. This attempt has been logged.",
        }
      : shieldReason === "print"
      ? {
          title: "Printing & Save PDF Blocked",
          detail:
            "Printing or exporting exam questions is prohibited during the examination.",
        }
      : shieldReason === "devtools"
      ? {
          title: "Developer Tools Restricted",
          detail:
            "Inspecting page source or developer tools is disabled during an active exam.",
        }
      : {
          title: "Exam Screen Protected",
          detail:
            "Exam content is automatically hidden whenever focus leaves the test window or a capture overlay is active.",
        }

  return (
    <>
      {/* Subtle diagonal candidate watermark overlay (non-blocking during normal reading, traceable in photos) */}
      <div
        aria-hidden="true"
        className="exam-no-print-capture fixed inset-0 z-30 pointer-events-none select-none overflow-hidden"
      >
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-12 w-[140%] -ml-[20%] h-[140%] -mt-[10%] content-around justify-items-center -rotate-24">
          {WATERMARK_SLOTS.map((slot) => (
            <span
              key={slot}
              className="text-[10px] sm:text-[11px] font-semibold tracking-widest uppercase text-[#324158]/[0.045] whitespace-nowrap"
            >
              {cleanLabel}
            </span>
          ))}
        </div>
      </div>

      {/* Print-only fallback shown if system Print / Save-as-PDF is invoked */}
      <div className="hidden exam-print-blocked-msg fixed inset-0 bg-white items-center justify-center p-10 text-center z-[9999]">
        <div className="max-w-md space-y-2 border-2 border-[#324158] rounded-2xl p-8">
          <p className="text-lg font-bold text-[#324158]">Printing &amp; Screenshots Disabled</p>
          <p className="text-xs text-slate-600">
            Exam questions cannot be printed or exported during an active examination.
            {cleanLabel ? ` Candidate: ${cleanLabel}` : ""}
          </p>
        </div>
      </div>

      {/* Opaque blackout shield when capture shortcut or focus loss is detected */}
      {shieldReason && (
        <div className="exam-no-print-capture fixed inset-0 z-[120] bg-[#0F172A] flex items-center justify-center p-4 sm:p-6 select-none">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 sm:p-7 text-center shadow-2xl space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
              {shieldReason === "focus-loss" ? <Lock size={22} /> : <ShieldAlert size={22} />}
            </div>

            <div className="space-y-1.5">
              <h2 className="text-base sm:text-lg font-semibold text-[#324158] tracking-tight">
                {copy.title}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {copy.detail}
              </p>
            </div>

            {captureAttempts > 0 && shieldReason !== "focus-loss" && (
              <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-700">
                Blocked capture attempts recorded: {captureAttempts}
              </div>
            )}

            <button
              type="button"
              onClick={onDismiss}
              disabled={cooldownSeconds > 0}
              className="w-full min-h-[42px] px-4 py-2.5 rounded-xl bg-[#324158] hover:bg-[#253244] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed touch-manipulation"
            >
              {cooldownSeconds > 0
                ? `Resume Exam (${cooldownSeconds}s)`
                : "I Understand — Resume Exam"}
            </button>
          </div>
        </div>
      )}
    </>
  )
}

