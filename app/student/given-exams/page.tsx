"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Search,
  BarChart2,
  Play,
  CheckCircle2,
  XCircle,
  Clock,
  Award,
  Loader2,
  ClipboardCheck,
  X,
} from "lucide-react"
import { launchStudentExam } from "@/lib/studentExamLauncher"
import {
  buildStudentResultHref,
  ResultLiveActionButton,
  ResultLivePill,
} from "@/components/student/ResultLiveBadge"
import { toast } from "sonner"

interface GivenAttemptItem {
  _id: string
  examId: string
  examTitle: string
  examType: string
  subject: string
  class: string
  duration: number
  isStudentPractice: boolean
  status: string
  score: number
  totalMarks: number
  passMarks: number
  percentage: number
  passed: boolean
  warnings: number
  startedAt: string
  submittedAt?: string
  timeTakenSeconds: number | null
  resultsPublished?: boolean
  showResults: boolean
}

function formatDurationSeconds(sec: number | null) {
  if (sec === null || sec <= 0) return "—"
  const mins = Math.floor(sec / 60)
  const rem = sec % 60
  if (mins === 0) return `${rem}s`
  return `${mins}m ${rem}s`
}

export default function StudentGivenExamsPage() {
  const router = useRouter()
  const [attempts, setAttempts] = useState<GivenAttemptItem[]>([])
  const [summary, setSummary] = useState({
    totalGiven: 0,
    inProgress: 0,
    passedCount: 0,
    avgPercentage: 0,
    bestPercentage: 0,
  })
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [sourceFilter, setSourceFilter] = useState<"all" | "org" | "practice">("all")
  const [launchingExamId, setLaunchingExamId] = useState<string | null>(null)

  useEffect(() => {
    fetch("/api/student/given-exams", { credentials: "include" })
      .then((r) => {
        if (r.status === 401) {
          router.push("/student/login")
          return null
        }
        return r.json()
      })
      .then((data) => {
        if (data && !data.error) {
          setAttempts(Array.isArray(data.attempts) ? data.attempts : [])
          if (data.summary) setSummary(data.summary)
        }
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [router])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return attempts.filter((a) => {
      if (sourceFilter === "org" && a.isStudentPractice) return false
      if (sourceFilter === "practice" && !a.isStudentPractice) return false
      if (q) {
        const hay = `${a.examTitle} ${a.examType} ${a.subject}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [attempts, search, sourceFilter])

  const handleResume = async (examId: string) => {
    setLaunchingExamId(examId)
    const res = await launchStudentExam(examId, (href) => router.push(href))
    if (!res.ok) {
      setLaunchingExamId(null)
      toast.error(res.error || "Unable to resume exam.")
    }
  }

  return (
    <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#324158] tracking-tight">
            Given Exams
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Complete history of every organization and self-practice exam you have attempted so far.
          </p>
        </div>

        <Link
          href="/student/upcoming-exams"
          className="px-4 py-2 rounded-xl bg-[#324158] hover:bg-[#263449] text-white text-xs sm:text-sm font-semibold shadow-2xs transition-colors w-fit"
        >
          Browse Upcoming Exams
        </Link>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs">
          <p className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Total Completed
          </p>
          <p className="text-2xl font-extrabold text-[#324158] mt-1">{summary.totalGiven}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs">
          <p className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Exams Passed
          </p>
          <p className="text-2xl font-extrabold text-emerald-600 mt-1">{summary.passedCount}</p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs">
          <p className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Average Score
          </p>
          <p className="text-2xl font-extrabold text-[#324158] mt-1">
            {summary.totalGiven > 0 ? `${summary.avgPercentage}%` : "—"}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs">
          <p className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider">
            Best Score
          </p>
          <p className="text-2xl font-extrabold text-[#324158] mt-1">
            {summary.totalGiven > 0 ? `${summary.bestPercentage}%` : "—"}
          </p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: "all", label: "All Exams" },
            { id: "org", label: "Coaching Org Exams" },
            { id: "practice", label: "My Practice Exams" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSourceFilter(tab.id as "all" | "org" | "practice")}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                sourceFilter === tab.id
                  ? "bg-[#324158] text-white shadow-2xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by exam title or subject..."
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

      {/* Table & Cards */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
        {loading ? (
          <div className="p-12 flex items-center justify-center gap-2 text-slate-500 text-sm">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>Loading attempted exams...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center px-4 space-y-2">
            <ClipboardCheck className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">No exam attempts found</p>
            <p className="text-xs text-slate-400">
              {attempts.length === 0
                ? "Once you attempt a test, your score and analytics report will show up here."
                : "Try clearing your search or switching filters."}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="px-6 py-3.5">Exam</th>
                    <th className="px-6 py-3.5">Source</th>
                    <th className="px-6 py-3.5">Date</th>
                    <th className="px-6 py-3.5">Time Taken</th>
                    <th className="px-6 py-3.5">Score</th>
                    <th className="px-6 py-3.5">Status</th>
                    <th className="px-6 py-3.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filtered.map((att) => {
                    const isInProgress = att.status === "in-progress"
                    return (
                      <tr key={att._id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-6 py-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-semibold text-[#324158]">{att.examTitle}</p>
                            {!isInProgress && att.resultsPublished && att.showResults && (
                              <ResultLivePill examId={att.examId} attemptId={att._id} />
                            )}
                          </div>
                          <p className="text-xs text-slate-400 mt-0.5">
                            {att.examType}
                            {att.subject ? ` · ${att.subject}` : ""}
                          </p>
                        </td>
                        <td className="px-6 py-4">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                              att.isStudentPractice
                                ? "bg-[#eaf0f8] text-[#324158]"
                                : "bg-indigo-50 text-indigo-700"
                            }`}
                          >
                            {att.isStudentPractice ? "Self-Practice" : "Coaching Exam"}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-xs text-slate-600">
                          {new Date(att.submittedAt || att.startedAt).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </td>
                        <td className="px-6 py-4 text-xs font-medium text-slate-600">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            {formatDurationSeconds(att.timeTakenSeconds)}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          {isInProgress ? (
                            <span className="text-xs text-slate-400">—</span>
                          ) : att.showResults ? (
                            <div>
                              <span className="font-bold text-[#324158]">
                                {att.score} / {att.totalMarks}
                              </span>
                              <span className="ml-1.5 text-xs font-semibold text-slate-500">
                                ({att.percentage}%)
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Hidden</span>
                          )}
                        </td>
                        <td className="px-6 py-4">
                          {isInProgress ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                              In Progress
                            </span>
                          ) : !att.showResults ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600">
                              Submitted
                            </span>
                          ) : att.passed ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3" /> Passed
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-red-50 text-red-600 border border-red-200">
                              <XCircle className="w-3 h-3" /> Failed
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-right">
                          {isInProgress ? (
                            <button
                              type="button"
                              disabled={launchingExamId === att.examId}
                              onClick={() => handleResume(att.examId)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#324158] hover:bg-[#253244] text-white text-xs font-semibold transition-colors cursor-pointer"
                            >
                              {launchingExamId === att.examId ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Play className="w-3.5 h-3.5" />
                              )}
                              <span>Resume</span>
                            </button>
                          ) : att.resultsPublished && att.showResults ? (
                            <ResultLiveActionButton
                              examId={att.examId}
                              attemptId={att._id}
                              label="Result Live"
                            />
                          ) : att.showResults ? (
                            <Link
                              href={buildStudentResultHref(att.examId, att._id)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[#324158]"
                            >
                              <BarChart2 className="w-3.5 h-3.5" />
                              <span>Analytics</span>
                            </Link>
                          ) : (
                            <span className="text-xs text-slate-400">Result Pending</span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {filtered.map((att) => {
                const isInProgress = att.status === "in-progress"
                return (
                  <div key={att._id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              att.isStudentPractice
                                ? "bg-[#eaf0f8] text-[#324158]"
                                : "bg-indigo-50 text-indigo-700"
                            }`}
                          >
                            {att.isStudentPractice ? "Self-Practice" : "Coaching Exam"}
                          </span>
                          {!isInProgress && att.resultsPublished && att.showResults && (
                            <ResultLivePill examId={att.examId} attemptId={att._id} />
                          )}
                        </div>
                        <h3 className="text-sm font-bold text-[#324158]">{att.examTitle}</h3>
                        <p className="text-xs text-slate-500">
                          {att.examType} ·{" "}
                          {new Date(att.submittedAt || att.startedAt).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </p>
                      </div>
                      {isInProgress ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 shrink-0">
                          In Progress
                        </span>
                      ) : !att.showResults ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600 shrink-0">
                          Submitted
                        </span>
                      ) : att.passed ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                          Passed
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-50 text-red-600 border border-red-200 shrink-0">
                          Failed
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-400 block">Score</span>
                        <span className="font-bold text-[#324158]">
                          {isInProgress || !att.showResults
                            ? "—"
                            : `${att.score}/${att.totalMarks} (${att.percentage}%)`}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-400 block">Time Taken</span>
                        <span className="font-semibold text-slate-700">
                          {formatDurationSeconds(att.timeTakenSeconds)}
                        </span>
                      </div>
                    </div>

                    {isInProgress ? (
                      <button
                        type="button"
                        onClick={() => handleResume(att.examId)}
                        className="w-full py-2 rounded-xl bg-[#324158] hover:bg-[#253244] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" /> Resume Exam
                      </button>
                    ) : att.resultsPublished && att.showResults ? (
                      <ResultLiveActionButton
                        examId={att.examId}
                        attemptId={att._id}
                        label="Result Live · View Result"
                        fullWidth
                      />
                    ) : att.showResults ? (
                      <Link
                        href={buildStudentResultHref(att.examId, att._id)}
                        className="w-full py-2 rounded-xl border border-slate-200 bg-white text-[#324158] text-xs font-semibold flex items-center justify-center gap-1.5"
                      >
                        <Award className="w-3.5 h-3.5" /> View Analytics
                      </Link>
                    ) : null}
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

