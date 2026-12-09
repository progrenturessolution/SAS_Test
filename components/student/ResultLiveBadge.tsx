"use client"

import Link from "next/link"
import { BarChart2, ExternalLink } from "lucide-react"

/**
 * Returns the student analytics result URL, preserving a return flag so
 * header navigation inside analytics routes back to the student portal.
 */
export function buildStudentResultHref(examId: string, attemptId: string): string {
  return `/exam/${examId}/result/analytics?attemptId=${encodeURIComponent(attemptId)}&from=student`
}

interface ResultLivePillProps {
  examId: string
  attemptId: string
  className?: string
}

/**
 * Compact clickable "Result Live" badge displayed directly on exams whose
 * results were published by the organization administrator.
 */
export function ResultLivePill({ examId, attemptId, className = "" }: ResultLivePillProps) {
  return (
    <Link
      href={buildStudentResultHref(examId, attemptId)}
      title="Open published exam result"
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors ${className}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
      <span>Result Live</span>
    </Link>
  )
}

interface ResultLiveActionButtonProps {
  examId: string
  attemptId: string
  label?: string
  fullWidth?: boolean
}

/**
 * Primary action button for opening a published coaching exam result directly
 * in the comprehensive analytics view.
 */
export function ResultLiveActionButton({
  examId,
  attemptId,
  label = "Result Live",
  fullWidth = false,
}: ResultLiveActionButtonProps) {
  return (
    <Link
      href={buildStudentResultHref(examId, attemptId)}
      className={`${fullWidth ? "w-full py-2.5" : "px-3.5 py-2"} inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-2xs transition-colors`}
    >
      <BarChart2 className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
      <ExternalLink className="w-3 h-3 opacity-85 shrink-0" />
    </Link>
  )
}

