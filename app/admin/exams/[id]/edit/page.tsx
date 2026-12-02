"use client"

import { use, Suspense, useEffect, useState } from "react"
import Link from "next/link"
import { ArrowLeft, Loader2, Lock } from "lucide-react"
import ExamWizard from "@/components/exam/ExamWizard"

function EditExamContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const [hasExamAccess, setHasExamAccess] = useState<boolean | null>(null)

  useEffect(() => {
    fetch("/api/admin/institute-access", { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) {
          setHasExamAccess(true)
          return
        }
        setHasExamAccess(data.hasExamAccess !== false)
      })
      .catch(() => setHasExamAccess(true))
  }, [])

  if (hasExamAccess === null) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <div className="flex items-center gap-3 text-slate-500 bg-white px-5 py-3 rounded-2xl border border-slate-200/80 shadow-xs">
          <Loader2 className="animate-spin text-[#324158]" size={20} />
          <span className="text-sm font-semibold text-[#324158]">Checking permissions...</span>
        </div>
      </div>
    )
  }

  if (hasExamAccess === false) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 p-8 text-center shadow-sm space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
            <Lock size={24} />
          </div>
          <h2 className="text-xl font-bold text-[#324158]">Access Restricted</h2>
          <p className="text-sm text-slate-500">
            You do not have permission to edit exams in Standard Exam Creation. Contact your Organization Administrator.
          </p>
          <Link
            href="/admin"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#2D3A4A] text-white text-sm font-semibold hover:bg-[#1E293B] transition-colors"
          >
            <ArrowLeft size={16} /> Back to Dashboard
          </Link>
        </div>
      </div>
    )
  }

  return <ExamWizard editId={id} />
}

export default function EditExamPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
          <div className="flex items-center gap-3 text-slate-500 bg-white px-5 py-3 rounded-2xl border border-slate-200/80 shadow-xs">
            <Loader2 className="animate-spin text-[#324158]" size={20} />
            <span className="text-sm font-semibold text-[#324158]">Loading exam...</span>
          </div>
        </div>
      }
    >
      <EditExamContent params={params} />
    </Suspense>
  )
}
