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
  institute?: InstituteBrand | null
  isPublic?: boolean
}

export function SubmissionConfirmation({
  examId,
  examTitle,
  studentName,
  rollNumber,
  submittedAt,
  institute,
  isPublic = false,
}: SubmissionConfirmationProps) {
  const portalUrl = getExamPortalUrl(examId, isPublic)

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="bg-white border-b border-slate-100 sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <ProcrentureLogo
              small={!institute?.logo}
              src={institute?.logo}
              alt={institute?.name}
            />
            {institute?.name && (
              <span className="text-sm font-bold text-slate-700 truncate">
                {institute.name}
              </span>
            )}
          </div>
          <Link
            href={portalUrl}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors shrink-0"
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
        />
      </main>
    </div>
  )
}
