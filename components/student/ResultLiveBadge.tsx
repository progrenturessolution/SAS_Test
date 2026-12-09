"use client"

import Link from "next/link"
import { BarChart2, ExternalLink } from "lucide-react"

/**
 * Returns the student analytics result URL, preserving a return flag so
 * header navigation inside analytics routes back to the student portal.
 */
export function buildStudentResultHref(
  examId: string,
  attemptId: string,
  returnTo: string = "/student/results"
): string {
  const params = new URLSearchParams({
    attemptId,
    from: "student",
  })
  if (returnTo && returnTo.startsWith("/student")) {
    params.set("returnTo", returnTo)
  }
  return `/exam/${examId}/result/analytics?${params.toString()}`
}

interface ResultLivePillProps {
  examId: string
  attemptId: string
  returnTo?: string
  className?: string
}

/**
 * Compact clickable "Result Live" badge displayed directly on exams whose
 * results were published by the organization administrator.
 */
interface ResultStatusLightProps {
  examId: string
  attemptId: string
  showResults: boolean
  resultsPublished?: boolean
  returnTo?: string
  tooltipPosition?: "top" | "bottom"
}

/**
 * Tiny status indicator dot placed next to each exam in Results:
 * - Glowing green light when published live (hover shows "Result Live")
 * - Amber light when awaiting organization publish
 * - Neutral brand slate dot when instant/practice result is already available
 */
export function ResultStatusLight({
  examId,
  attemptId,
  showResults,
  resultsPublished,
  returnTo = "/student/results",
  tooltipPosition = "top",
}: ResultStatusLightProps) {
  const posClass =
    tooltipPosition === "bottom"
      ? "top-full left-0 mt-1.5"
      : "bottom-full left-0 mb-1.5"

  if (resultsPublished && showResults) {
    return (
      <Link
        href={buildStudentResultHref(examId, attemptId, returnTo)}
        aria-label="Result Live — Click to view result"
        className="relative inline-flex items-center justify-center w-3.5 h-3.5 group/status shrink-0"
      >
        <span className="absolute inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400 opacity-75 animate-ping" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-emerald-100" />
        <span
          role="tooltip"
          className={`pointer-events-none absolute ${posClass} z-30 opacity-0 scale-95 group-hover/status:opacity-100 group-hover/status:scale-100 group-focus-visible/status:opacity-100 group-focus-visible/status:scale-100 transition-all duration-150 px-2.5 py-1 rounded-md bg-[#324158] text-white text-[10px] font-semibold tracking-wide whitespace-nowrap shadow-md`}
        >
          Result Live
        </span>
      </Link>
    )
  }

  if (!showResults) {
    return (
      <span
        tabIndex={0}
        aria-label="Result pending publication"
        className="relative inline-flex items-center justify-center w-3.5 h-3.5 group/status cursor-help shrink-0 focus:outline-none"
      >
        <span className="inline-flex h-2 w-2 rounded-full bg-amber-400 ring-2 ring-amber-100" />
        <span
          role="tooltip"
          className={`pointer-events-none absolute ${posClass} z-30 opacity-0 scale-95 group-hover/status:opacity-100 group-hover/status:scale-100 group-focus-visible/status:opacity-100 group-focus-visible/status:scale-100 transition-all duration-150 px-2.5 py-1 rounded-md bg-[#324158] text-white text-[10px] font-semibold tracking-wide whitespace-nowrap shadow-md`}
        >
          Pending Publish
        </span>
      </span>
    )
  }

  return (
    <Link
      href={buildStudentResultHref(examId, attemptId, returnTo)}
      aria-label="Result Available — Click to view"
      className="relative inline-flex items-center justify-center w-3.5 h-3.5 group/status shrink-0"
    >
      <span className="inline-flex h-2 w-2 rounded-full bg-[#324158]/40 group-hover/status:bg-[#324158] transition-colors" />
      <span
        role="tooltip"
        className={`pointer-events-none absolute ${posClass} z-30 opacity-0 scale-95 group-hover/status:opacity-100 group-hover/status:scale-100 group-focus-visible/status:opacity-100 group-focus-visible/status:scale-100 transition-all duration-150 px-2.5 py-1 rounded-md bg-[#324158] text-white text-[10px] font-semibold tracking-wide whitespace-nowrap shadow-md`}
      >
        Result Available
      </span>
    </Link>
  )
}

export function ResultLivePill({
  examId,
  attemptId,
  returnTo = "/student/results",
  className = "",
}: ResultLivePillProps) {
  return (
    <Link
      href={buildStudentResultHref(examId, attemptId, returnTo)}
      title="Open published exam result"
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#eaf0f8] text-[#324158] border border-[#324158]/25 hover:bg-[#dce5f3] transition-colors ${className}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-[#324158] animate-pulse shrink-0" />
      <span>Result Live</span>
    </Link>
  )
}

interface ResultLiveActionButtonProps {
  examId: string
  attemptId: string
  returnTo?: string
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
  returnTo = "/student/results",
  label = "Result Live",
  fullWidth = false,
}: ResultLiveActionButtonProps) {
  return (
    <Link
      href={buildStudentResultHref(examId, attemptId, returnTo)}
      className={`${fullWidth ? "w-full py-2.5" : "px-3.5 py-2"} inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#324158] hover:bg-[#253244] text-white text-xs font-semibold shadow-2xs transition-colors`}
    >
      <BarChart2 className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
      <ExternalLink className="w-3 h-3 opacity-85 shrink-0" />
    </Link>
  )
}

