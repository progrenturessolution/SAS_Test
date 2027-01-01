"use client"

import Link from "next/link"
import { Home } from "lucide-react"
import { ProcrentureLogo } from "@/components/exam/BrandLogo"
import { ResultPendingEvaluation } from "@/components/exam/ResultPendingEvaluation"
import { getExamPortalUrl } from "@/lib/attemptHelpers"

interface InstituteBrand {
  name?: string
  code?: string
  logo?: string | null
  themeColor?: string
}

export interface SubmissionConfirmationProps {
  examId: string
  examTitle?: string
  studentName?: string
  rollNumber?: string
  submittedAt?: string
  autoSubmitted?: boolean
  autoSubmitReason?: string
  institute?: InstituteBrand | null
  isPublic?: boolean
}

export function SubmissionConfirmation({
  examId,
  examTitle,
  studentName,
  rollNumber,
  submittedAt,
  autoSubmitted,
  autoSubmitReason,
  institute,
  isPublic = false,
}: SubmissionConfirmationProps) {
  const portalUrl = getExamPortalUrl(examId, isPublic)

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="bg-white border-b border-slate-100 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 min-h-20 sm:min-h-24 grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)] items-center gap-2 sm:gap-4">
          <div className="min-w-0 justify-self-start">
            <ProcrentureLogo
              small={false}
              src={institute?.logo}
              alt={institute?.name}
            />
          </div>
          <span className="hidden min-w-0 text-center text-xs sm:block sm:text-base font-bold text-slate-700 truncate">
            {institute?.name || ""}
          </span>
          <Link
            href={portalUrl}
            className="inline-flex items-center justify-self-end gap-1.5 text-[11px] sm:text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap"
          >
            <Home className="w-3.5 h-3.5" />
            Exam Portal
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 pb-10">
        <ResultPendingEvaluation
          backHref={portalUrl}
          backLabel="Go to Exam"
          examTitle={examTitle}
          studentName={studentName}
          rollNumber={rollNumber}
          submittedAt={submittedAt}
          autoSubmitted={autoSubmitted}
          autoSubmitReason={autoSubmitReason}
        />
      </main>
    </div>
  )
}
