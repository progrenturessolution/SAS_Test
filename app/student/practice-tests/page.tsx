"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Sparkles,
  Play,
  BarChart2,
  Loader2,
  Clock,
  Edit3,
  Search,
  X,
} from "lucide-react"
import { launchStudentExam } from "@/lib/studentExamLauncher"
import { buildStudentResultHref } from "@/components/student/ResultLiveBadge"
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

export default function StudentPracticeTestsPage() {
  const router = useRouter()
  const [practiceExams, setPracticeExams] = useState<StudentPracticeExam[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [launchingId, setLaunchingId] = useState<string | null>(null)
  const [quota, setQuota] = useState({
    maxPracticeExams: 5,
    practiceExamsUsed: 0,
    remainingPracticeExams: 5,
    orgQuotaReached: false,
  })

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
        if (data && !data.error) {
          setPracticeExams(Array.isArray(data.exams) ? data.exams : [])
          if (data.quota) setQuota((prev) => ({ ...prev, ...data.quota }))
        }
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [router])

  useEffect(() => {
    loadPracticeExams()
    window.addEventListener("student-quota-updated", loadPracticeExams)
    return () => window.removeEventListener("student-quota-updated", loadPracticeExams)
  }, [loadPracticeExams])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return practiceExams
    return practiceExams.filter((ex) =>
      `${ex.title} ${ex.examType} ${ex.subject}`.toLowerCase().includes(q)
    )
  }, [practiceExams, search])

  const handleStartExam = async (examId: string) => {
    setLaunchingId(examId)
    const res = await launchStudentExam(examId, (href) => router.push(href))
    if (!res.ok) {
      setLaunchingId(null)
      if (res.alreadySubmitted && res.attemptId) {
        router.push(buildStudentResultHref(examId, res.attemptId, "/student/practice-tests"))
        return
      }
      toast.error(res.error || "Unable to launch practice exam.")
    }
  }

  return (
    <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#324158] tracking-tight">
            My Practice Tests
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Start, edit, resume, or review analytics for the self-practice entrance tests you created.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="px-3 py-1.5 rounded-full bg-[#eaf0f8] text-[#324158] text-xs font-semibold border border-slate-200">
            Used {quota.practiceExamsUsed} / {quota.maxPracticeExams} ·{" "}
            <strong className={quota.remainingPracticeExams > 0 ? "text-emerald-700" : "text-red-600"}>
              {quota.remainingPracticeExams} left
            </strong>
          </span>
          <Link
            href="/student/entrance-exam"
            className="px-4 py-2 rounded-xl bg-[#324158] hover:bg-[#263449] text-white text-xs sm:text-sm font-semibold shadow-2xs transition-colors inline-flex items-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Create Practice Exam</span>
          </Link>
        </div>
      </div>

      {/* Search */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-slate-500 font-medium">
          Showing <strong className="text-[#324158]">{filtered.length}</strong> of{" "}
          <strong className="text-[#324158]">{practiceExams.length}</strong> created practice tests
        </p>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search practice tests..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-8 py-2 text-xs sm:text-sm outline-none focus:bg-white focus:border-[#324158]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 flex items-center justify-center gap-2 text-slate-500 text-sm">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>Loading your practice tests...</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
          <Sparkles className="w-9 h-9 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">
            {practiceExams.length === 0
              ? "No self-practice exams created yet"
              : "No practice tests match your search"}
          </p>
          {practiceExams.length === 0 && (
            <Link
              href="/student/entrance-exam"
              className="inline-flex px-5 py-2.5 rounded-xl bg-[#324158] text-white text-xs font-semibold hover:bg-[#263449]"
            >
              Create Your First Practice Exam
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((ex) => {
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
                      href={buildStudentResultHref(ex._id, ex.attemptId, "/student/practice-tests")}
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

                  <Link
                    href={`/student/entrance-exam?edit=${ex._id}`}
                    className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#324158] inline-flex items-center gap-1.5"
                    title="Edit Practice Exam"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </Link>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

