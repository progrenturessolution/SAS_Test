"use client"

import { Suspense, useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import {
  Sparkles,
  Play,
  BarChart2,
  Loader2,
  CheckCircle2,
  Clock,
  Layers,
  Edit3,
} from "lucide-react"
import { EntranceExamStudio } from "@/components/exams/EntranceExamStudio"
import { launchStudentExam } from "@/lib/studentExamLauncher"
import { toast } from "sonner"

interface StudentPracticeExam {
  _id: string
  title: string
  examType: string
  subject: string
  class?: string
  duration: number
  totalMarks: number
  questionCount: number
  editCount?: number
  aiRegeneratedEditCount?: number
  quotaConsumed?: number
  createdAt: string
  attemptId: string | null
  attemptStatus: string | null
  attemptPercentage: number | null
}

function StudentEntranceExamContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const editParam = searchParams.get("edit")
  const [view, setView] = useState<"studio" | "library">(editParam ? "studio" : "studio")
  const [practiceExams, setPracticeExams] = useState<StudentPracticeExam[]>([])
  const [quota, setQuota] = useState({
    maxPracticeExams: 5,
    practiceExamsUsed: 0,
    remainingPracticeExams: 5,
    orgQuotaReached: false,
  })
  const [newlyCreatedExam, setNewlyCreatedExam] = useState<any | null>(null)
  const [launchingId, setLaunchingId] = useState<string | null>(null)

  useEffect(() => {
    if (editParam) setView("studio")
  }, [editParam])

  const loadPracticeExams = useCallback(() => {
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
        setPracticeExams(Array.isArray(data.exams) ? data.exams : [])
        if (data.quota) setQuota((prev) => ({ ...prev, ...data.quota }))
      })
      .catch(() => {})
  }, [router])

  useEffect(() => {
    loadPracticeExams()
    window.addEventListener("student-quota-updated", loadPracticeExams)
    return () => window.removeEventListener("student-quota-updated", loadPracticeExams)
  }, [loadPracticeExams])

  const handleStartExam = async (examId: string) => {
    setLaunchingId(examId)
    const res = await launchStudentExam(examId, (href) => router.push(href))
    if (!res.ok) {
      setLaunchingId(null)
      if (res.alreadySubmitted && res.attemptId) {
        router.push(`/exam/${examId}/result/analytics?attemptId=${res.attemptId}`)
        return
      }
      toast.error(res.error || "Unable to launch practice exam.")
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      {/* Student Top Sub-Navigation Bar */}
      <div className="bg-white border-b border-slate-200/80 px-4 sm:px-8 py-3">
        <div className="mx-auto max-w-[1400px] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setView("studio")}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                view === "studio"
                  ? "bg-[#324158] text-white shadow-2xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{editParam ? "Editing Practice Exam" : "Create Entrance Exam"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (editParam) router.replace("/student/entrance-exam")
                loadPracticeExams()
                setView("library")
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                view === "library"
                  ? "bg-[#324158] text-white shadow-2xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>My Practice Tests ({practiceExams.length})</span>
            </button>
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

      {/* Main Content */}
      {view === "studio" ? (
        <EntranceExamStudio
          key={editParam || "create"}
          mode="student"
          onStudentExamCreated={(exam, updatedQuota) => {
            if (updatedQuota) setQuota((prev) => ({ ...prev, ...updatedQuota }))
            if (editParam) {
              router.replace("/student/entrance-exam")
              setView("library")
            } else {
              setNewlyCreatedExam(exam)
            }
            loadPracticeExams()
          }}
        />
      ) : (
        <div className="mx-auto max-w-[1400px] px-4 sm:px-8 py-6 sm:py-8 space-y-5">
          <div>
            <h1 className="text-xl font-bold text-[#324158]">My Self-Practice Entrance Exams</h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Start, edit, resume, or inspect analytics for the custom practice tests you created. Regenerating AI questions during edit consumes +1 exam quota.
            </p>
          </div>

          {practiceExams.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
              <Sparkles className="w-9 h-9 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-700">No self-practice exams created yet</p>
              <button
                type="button"
                onClick={() => setView("studio")}
                className="px-5 py-2.5 rounded-xl bg-[#324158] text-white text-xs font-semibold cursor-pointer hover:bg-[#263449]"
              >
                Create Your First Practice Exam
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {practiceExams.map((ex) => {
                const isCompleted = ex.attemptStatus && ex.attemptStatus !== "in-progress"
                const isLaunching = launchingId === ex._id
                return (
                  <div
                    key={ex._id}
                    className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#eaf0f8] text-[#324158]">
                            {ex.examType}
                          </span>
                          {(ex.editCount ?? 0) > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                              Edited {ex.editCount}x
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-400">
                          {new Date(ex.createdAt).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-[#324158] line-clamp-2">{ex.title}</h3>
                      <p className="text-xs text-slate-500">{ex.subject}</p>
                      <div className="flex items-center gap-3 text-xs text-slate-600 pt-1">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-slate-400" /> {ex.duration}m
                        </span>
                        <span>{ex.questionCount} Qs · {ex.totalMarks} Marks</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {isCompleted && ex.attemptId ? (
                        <Link
                          href={`/exam/${ex._id}/result/analytics?attemptId=${ex.attemptId}`}
                          className="flex-1 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#324158] flex items-center justify-center gap-1.5"
                        >
                          <BarChart2 className="w-3.5 h-3.5" />
                          <span>Score: {ex.attemptPercentage ?? 0}%</span>
                        </Link>
                      ) : (
                        <button
                          type="button"
                          disabled={isLaunching}
                          onClick={() => handleStartExam(ex._id)}
                          className="flex-1 py-2.5 rounded-xl bg-[#324158] hover:bg-[#263449] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          {isLaunching ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Play className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {ex.attemptStatus === "in-progress" ? "Resume" : "Start Test"}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          router.push(`/student/entrance-exam?edit=${ex._id}`)
                          setView("studio")
                        }}
                        className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#324158] inline-flex items-center gap-1.5 cursor-pointer"
                        title="Edit Practice Exam"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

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
                  setView("library")
                }}
                className="py-2.5 px-4 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs sm:text-sm font-semibold cursor-pointer"
              >
                Save for Later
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
