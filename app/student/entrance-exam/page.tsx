"use client"

import { Suspense, useCallback, useEffect, useState } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import {
  Sparkles,
  Play,
  Loader2,
  CheckCircle2,
  ArrowLeft,
} from "lucide-react"
import { launchStudentExam } from "@/lib/studentExamLauncher"
import { toast } from "sonner"

const EntranceExamStudio = dynamic(
  () => import("@/components/exams/EntranceExamStudio").then((m) => m.EntranceExamStudio),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-2.5 text-sm text-slate-500 px-4 text-center">
        <Loader2 className="w-6 h-6 animate-spin text-[#324158]" />
        <span>Loading Entrance Exam Studio...</span>
      </div>
    ),
  }
)

function StudentEntranceExamContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const editParam = searchParams.get("edit")
  const [quota, setQuota] = useState({
    maxPracticeExams: 5,
    practiceExamsUsed: 0,
    remainingPracticeExams: 5,
    orgQuotaReached: false,
  })
  const [newlyCreatedExam, setNewlyCreatedExam] = useState<any | null>(null)
  const [launchingId, setLaunchingId] = useState<string | null>(null)

  const loadQuota = useCallback(() => {
    fetch("/api/student/exams", { credentials: "include" })
      .then((r) => {
        if (r.status === 401) {
          router.push("/student/login")
          return null
        }
        return r.json()
      })
      .then((data) => {
        if (!data || data.error) return
        if (data.quota) setQuota((prev) => ({ ...prev, ...data.quota }))
      })
      .catch(() => {})
  }, [router])

  const handleQuotaLoaded = useCallback((loadedQuota: any) => {
    if (loadedQuota) setQuota((prev) => ({ ...prev, ...loadedQuota }))
  }, [])

  useEffect(() => {
    window.addEventListener("student-quota-updated", loadQuota)
    return () => window.removeEventListener("student-quota-updated", loadQuota)
  }, [loadQuota])

  const handleStartExam = async (examId: string) => {
    setLaunchingId(examId)
    const res = await launchStudentExam(examId, (href) => router.push(href))
    if (!res.ok) {
      setLaunchingId(null)
      if (res.alreadySubmitted && res.attemptId) {
        router.push(`/exam/${examId}/result/analytics?attemptId=${res.attemptId}&from=student&returnTo=${encodeURIComponent("/student/practice-tests")}`)
        return
      }
      toast.error(res.error || "Unable to launch practice exam.")
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      {/* Quota & Studio Context Header */}
      <div className="bg-white border-b border-slate-200/80 px-4 sm:px-8 py-3">
        <div className="mx-auto max-w-[1400px] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {editParam && (
              <Link
                href="/student/practice-tests"
                className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-[#324158] hover:bg-slate-50 inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>My Practice Tests</span>
              </Link>
            )}
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#eaf0f8] text-[#324158] text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{editParam ? "Editing Practice Exam" : "Create Entrance Exam"}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="px-3 py-1.5 rounded-full bg-[#eaf0f8] text-[#324158] font-semibold border border-slate-200">
              Used {quota.practiceExamsUsed} / {quota.maxPracticeExams} ·{" "}
              <strong className={quota.remainingPracticeExams > 0 ? "text-emerald-700" : "text-red-600"}>
                {quota.remainingPracticeExams} left
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* Entrance Exam Studio */}
      <EntranceExamStudio
        key={editParam || "create"}
        mode="student"
        onStudentQuotaLoaded={handleQuotaLoaded}
        onStudentExamCreated={(exam, updatedQuota) => {
          if (updatedQuota) setQuota((prev) => ({ ...prev, ...updatedQuota }))
          if (typeof window !== "undefined") {
            window.dispatchEvent(new Event("student-quota-updated"))
          }
          if (editParam) {
            router.push("/student/practice-tests")
          } else {
            setNewlyCreatedExam(exam)
          }
          loadQuota()
        }}
      />

      {/* Celebratory Modal Immediately After Student Creates Practice Exam */}
      {newlyCreatedExam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-2xs">
          <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 p-6 shadow-2xl space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#324158]">Practice Exam Created!</h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                <strong>{newlyCreatedExam.title}</strong> ({newlyCreatedExam.totalMarks} marks ·{" "}
                {newlyCreatedExam.duration} mins) is ready. Remaining quota:{" "}
                <strong>
                  {quota.remainingPracticeExams} / {quota.maxPracticeExams}
                </strong>
                .
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                disabled={launchingId === newlyCreatedExam._id}
                onClick={() => handleStartExam(newlyCreatedExam._id)}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#324158] hover:bg-[#263449] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {launchingId === newlyCreatedExam._id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Play className="w-4 h-4" />
                )}
                <span>Start Exam Now</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewlyCreatedExam(null)
                  router.push("/student/practice-tests")
                }}
                className="py-2.5 px-4 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs sm:text-sm font-semibold cursor-pointer"
              >
                My Practice Tests
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default function StudentEntranceExamPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[70vh] flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>Loading Student Entrance Exam Studio...</span>
        </div>
      }
    >
      <StudentEntranceExamContent />
    </Suspense>
  )
}
