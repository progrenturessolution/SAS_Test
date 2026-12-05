"use client"

import Link from "next/link"
import { ArrowLeft, Info } from "lucide-react"

export interface ResultPendingEvaluationProps {
  backHref: string
  backLabel?: string
  examTitle?: string
  studentName?: string
  rollNumber?: string
  submittedAt?: string
}

function formatSubmittedTimestamp(value?: string): string | null {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  })
}

export function ResultPendingEvaluation({
  backHref,
  backLabel = "Back to Exam",
  examTitle,
  studentName,
  rollNumber,
  submittedAt,
}: ResultPendingEvaluationProps) {
  const formattedTime = formatSubmittedTimestamp(submittedAt)

  return (
    <div className="w-full max-w-xl mx-auto px-4 py-8 sm:py-12 text-center flex flex-col items-center">
      {/* Custom Vector Illustration matching clean evaluation-pending aesthetic */}
      <div className="mb-6 select-none" aria-hidden="true">
        <svg
          viewBox="0 0 220 156"
          className="w-48 sm:w-56 h-auto mx-auto drop-shadow-[0_6px_18px_rgba(99,115,175,0.08)]"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Layered soft lavender organic background blobs */}
          <path
            d="M46 62C42 36 66 18 96 20C124 22 146 10 166 28C188 48 184 86 164 106C146 124 108 134 78 124C52 115 50 86 46 62Z"
            fill="#EAEFFA"
          />
          <ellipse cx="148" cy="90" rx="34" ry="26" fill="#E3E9FA" opacity="0.85" />
          <ellipse cx="62" cy="74" rx="22" ry="20" fill="#E6ECFB" opacity="0.8" />

          {/* Tilted card / report tablet */}
          <g transform="rotate(-6 108 78)">
            <rect
              x="60"
              y="36"
              width="98"
              height="74"
              rx="13"
              fill="#FFFFFF"
              stroke="#B4C2DD"
              strokeWidth="2.5"
            />
            <rect
              x="64"
              y="40"
              width="90"
              height="66"
              rx="10"
              fill="#F8FAFF"
            />
            {/* Top summary header lines inside report */}
            <rect x="75" y="50" width="44" height="5" rx="2.5" fill="#CBD6EF" />
            <rect x="75" y="59" width="28" height="4.5" rx="2.25" fill="#DCE4F6" />

            {/* Ascending analytics bars inside report */}
            <rect x="86" y="82" width="11" height="16" rx="3" fill="#DCE4F7" />
            <rect x="103" y="74" width="11" height="24" rx="3" fill="#B5C4EE" />
            <rect x="120" y="64" width="12" height="34" rx="3" fill="#8296DE" />
          </g>

          {/* Subtle sparkle rays top-right */}
          <line x1="168" y1="22" x2="173" y2="14" stroke="#6277D8" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="178" y1="27" x2="186" y2="21" stroke="#6277D8" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="181" y1="36" x2="189" y2="35" stroke="#6277D8" strokeWidth="2.5" strokeLinecap="round" />

          {/* Overlapping circular clock badge bottom-right */}
          <circle
            cx="144"
            cy="108"
            r="19"
            fill="#FFFFFF"
            stroke="#A5B5E4"
            strokeWidth="2.5"
          />
          <circle cx="144" cy="108" r="14.5" fill="#F4F7FF" />
          <path
            d="M144 99.5V108.5L150 112"
            stroke="#5D71D6"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {/* Main Heading */}
      <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
        Result will be available after evaluation
      </h1>

      {/* Supporting Description */}
      <p className="mt-2.5 text-sm text-slate-500 leading-relaxed max-w-md mx-auto">
        Results are not shown immediately for this exam. They will be generated and published by the organizer once the evaluation is complete.
      </p>

      {(examTitle || studentName || rollNumber || formattedTime) && (
        <section className="mt-5 w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white text-left shadow-sm">
          <h2 className="bg-[#324158] px-4 py-2.5 text-xs font-semibold tracking-wide text-white">
            Candidate Profile
          </h2>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-3 p-4 sm:grid-cols-2">
            {studentName && (
              <div className="min-w-0">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Candidate Name</dt>
                <dd className="mt-0.5 break-words text-sm font-semibold text-slate-800">{studentName}</dd>
              </div>
            )}
            {rollNumber && (
              <div className="min-w-0">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Roll Number</dt>
                <dd className="mt-0.5 break-words text-sm font-semibold text-slate-800">{rollNumber}</dd>
              </div>
            )}
            {examTitle && (
              <div className="min-w-0">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Exam</dt>
                <dd className="mt-0.5 break-words text-sm font-medium text-slate-700">{examTitle}</dd>
              </div>
            )}
            {formattedTime && (
              <div className="min-w-0">
                <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Submitted</dt>
                <dd className="mt-0.5 break-words text-sm font-medium text-slate-700">{formattedTime}</dd>
              </div>
            )}
          </dl>
        </section>
      )}

      {/* Soft Indigo Note Callout */}
      <div className="mt-6 w-full max-w-lg rounded-xl bg-[#EEF2FE] border border-[#DCE4FC] px-4 py-3 text-left flex items-start gap-2.5 shadow-2xs">
        <Info className="w-4 h-4 text-[#5D71D6] shrink-0 mt-0.5" />
        <p className="text-xs sm:text-[13px] text-slate-700 leading-relaxed">
          <strong className="font-semibold text-slate-900">Note:</strong> Enable &ldquo;Show Results Immediately&rdquo; in exam settings to display results to students right after submission.
        </p>
      </div>

      {/* Primary Navigation Button */}
      <div className="mt-7">
        <Link
          href={backHref}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#2A3648] hover:bg-[#1E293B] text-white text-xs sm:text-sm font-semibold shadow-sm transition-all active:scale-[0.99]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{backLabel}</span>
        </Link>
      </div>
    </div>
  )
}

