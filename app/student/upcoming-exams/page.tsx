"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  CalendarClock,
  Clock,
  Play,
  BarChart2,
  CheckCircle2,
  Loader2,
  Search,
  X,
  FileText,
  ShieldCheck,
} from "lucide-react"
import {
  formatCountdown,
  formatScheduleDateTime,
  getExamEndDateTime,
  getExamStartDateTime,
  getScheduleStatus,
} from "@/lib/examSchedule"
import { launchStudentExam } from "@/lib/studentExamLauncher"
import {
  buildStudentResultHref,
  ResultLiveActionButton,
  ResultLivePill,
} from "@/components/student/ResultLiveBadge"
import { toast } from "sonner"

interface OrgExamItem {
  _id: string
  title: string
  examType: string
  subject: string
  class?: string
  description?: string
  duration: number
  totalMarks: number
  passMarks: number
  questionCount: number
  createdAt: string
  settings: {
    showResults?: boolean
    resultsPublished?: boolean
    startDate?: string
    startTime?: string
    endDate?: string
    endTime?: string
  }
  proctoring?: {
    enabled?: boolean
  }
  scheduleStatus: "live" | "upcoming" | "ended"
  startsInSeconds: number | null
  endsInSeconds: number | null
  attemptId: string | null
  attemptStatus: string | null
  attemptScore: number | null
  attemptPercentage: number | null
  attemptPassed: boolean | null
  resultsPublished?: boolean
  showResults: boolean
}

export default function StudentUpcomingExamsPage() {
  const router = useRouter()
  const [exams, setExams] = useState<OrgExamItem[]>([])
  const [instituteName, setInstituteName] = useState("Your Coaching Organization")
  const [themeColor, setThemeColor] = useState("#324158")
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<"upcoming_live" | "results_live" | "attempted" | "all">("upcoming_live")
  const [search, setSearch] = useState("")
  const [launchingId, setLaunchingId] = useState<string | null>(null)
  const [, setNowTick] = useState(Date.now())

  useEffect(() => {
    fetch("/api/student/upcoming-exams", { credentials: "include" })
      .then((r) => {
        if (r.status === 401) {
          router.push("/student/login")
          return null
        }
        return r.json()
      })
      .then((data) => {
        if (data && !data.error) {
          setExams(Array.isArray(data.exams) ? data.exams : [])
          if (data.instituteName) setInstituteName(data.instituteName)
          if (data.themeColor) setThemeColor(data.themeColor)
        }
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [router])

  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 30000)
    return () => clearInterval(id)
  }, [])

  const computedExams = useMemo(() => {
    return exams.map((ex) => {
      const liveSched = getScheduleStatus(ex.settings || {})
      const scheduleStatus: "live" | "upcoming" | "ended" = liveSched.isAfterEnd
        ? "ended"
        : liveSched.isBeforeStart
        ? "upcoming"
        : "live"
      return {
        ...ex,
        scheduleStatus,
        startsInSeconds: liveSched.secondsUntilStart > 0 ? liveSched.secondsUntilStart : null,
        endsInSeconds: liveSched.secondsUntilEnd,
      }
    })
  }, [exams])

  const upcomingLivePendingCount = useMemo(() => {
    return computedExams.filter((ex) => {
      const isCompleted = ex.attemptStatus && ex.attemptStatus !== "in-progress"
      return ex.scheduleStatus !== "ended" && !isCompleted
    }).length
  }, [computedExams])

  const publishedResultsCount = useMemo(() => {
    return computedExams.filter((ex) => {
      const isCompleted = ex.attemptStatus && ex.attemptStatus !== "in-progress"
      return Boolean(isCompleted && ex.resultsPublished && ex.showResults && ex.attemptId)
    }).length
  }, [computedExams])

  useEffect(() => {
    if (loading || typeof window === "undefined") return
    window.dispatchEvent(
      new CustomEvent("student-upcoming-updated", { detail: upcomingLivePendingCount })
    )
  }, [loading, upcomingLivePendingCount])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return computedExams.filter((ex) => {
      const isCompleted = ex.attemptStatus && ex.attemptStatus !== "in-progress"
      if (tab === "upcoming_live") {
        if (ex.scheduleStatus === "ended" && !isCompleted) return false
        if (isCompleted) return false
      } else if (tab === "results_live") {
        if (!isCompleted || !ex.resultsPublished || !ex.showResults || !ex.attemptId) return false
      } else if (tab === "attempted") {
        if (!ex.attemptStatus) return false
      }
      if (q) {
        const hay = `${ex.title} ${ex.subject} ${ex.examType} ${ex.class || ""}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [computedExams, tab, search])

  const handleStartExam = async (examId: string) => {
    setLaunchingId(examId)
    const res = await launchStudentExam(examId, (href) => router.push(href))
    if (!res.ok) {
      setLaunchingId(null)
      if (res.alreadySubmitted && res.attemptId) {
        router.push(buildStudentResultHref(examId, res.attemptId))
        return
      }
      toast.error(res.error || "Unable to open exam.")
    }
  }

  return (
    <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#324158] tracking-tight">
            Upcoming Coaching Exams
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Live and upcoming scheduled tests published by <strong className="text-[#324158]">{instituteName}</strong>.
          </p>
        </div>

        <Link
          href="/student/entrance-exam"
          className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-[#324158] transition-colors w-fit"
        >
          Need extra practice? Create Entrance Exam
        </Link>
      </div>

      {/* Filters & Search */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: "upcoming_live", label: "Upcoming & Live" },
            { id: "results_live", label: "Results Live", count: publishedResultsCount },
            { id: "attempted", label: "Already Attempted" },
            { id: "all", label: "All Active Org Exams" },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as "upcoming_live" | "results_live" | "attempted" | "all")}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                tab === item.id
                  ? "bg-[#324158] text-white shadow-2xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
              }`}
            >
              <span>{item.label}</span>
              {typeof item.count === "number" && item.count > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                    tab === item.id
                      ? "bg-emerald-500 text-white"
                      : "bg-emerald-100 text-emerald-700"
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search exams or subjects..."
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

      {/* Exams Grid */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 flex items-center justify-center gap-2 text-slate-500 text-sm">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>Loading scheduled organization exams...</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-14 text-center space-y-2">
          <CalendarClock className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">
            {tab === "upcoming_live"
              ? "No pending upcoming or live exams right now."
              : tab === "results_live"
                ? "No published exam results yet."
                : "No exams match your filter."}
          </p>
          <p className="text-xs text-slate-400">
            Check &ldquo;All Active Org Exams&rdquo; to see previously attempted or closed tests.
          </p>
          {tab === "upcoming_live" && publishedResultsCount > 0 && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setTab("results_live")}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                <span>View {publishedResultsCount} Live Exam {publishedResultsCount === 1 ? "Result" : "Results"}</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {filtered.map((ex) => {
            const isLive = ex.scheduleStatus === "live"
            const isUpcoming = ex.scheduleStatus === "upcoming"
            const isEnded = ex.scheduleStatus === "ended"
            const canLaunchEarlySetup =
              isUpcoming && ex.startsInSeconds !== null && ex.startsInSeconds <= 300
            const isCompleted = ex.attemptStatus && ex.attemptStatus !== "in-progress"
            const isInProgress = ex.attemptStatus === "in-progress"
            const isLaunching = launchingId === ex._id

            return (
              <div
                key={ex._id}
                className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs flex flex-col justify-between gap-4 hover:border-slate-300 transition-all"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          isLive
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : isUpcoming
                            ? "bg-blue-50 text-blue-700 border border-blue-200"
                            : "bg-slate-100 text-slate-600 border border-slate-200"
                        }`}
                      >
                        {isLive ? "Live Now" : isUpcoming ? "Upcoming" : "Window Ended"}
                      </span>
                      {isCompleted && ex.resultsPublished && ex.showResults && ex.attemptId && (
                        <ResultLivePill examId={ex._id} attemptId={ex.attemptId} />
                      )}
                    </div>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#eaf0f8] text-[#324158]">
                      {ex.examType}
                    </span>
                  </div>

                  <div>
                    <h2 className="text-base font-bold text-[#324158] line-clamp-2">{ex.title}</h2>
                    {ex.subject && (
                      <p className="text-xs font-medium text-slate-500 mt-0.5">
                        {ex.subject}
                        {ex.class ? ` · ${ex.class}` : ""}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-center text-xs">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">Questions</span>
                      <span className="font-bold text-[#324158]">{ex.questionCount}</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">Marks</span>
                      <span className="font-bold text-[#324158]">{ex.totalMarks}</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">Duration</span>
                      <span className="font-bold text-[#324158]">{ex.duration}m</span>
                    </div>
                  </div>

                  <div className="space-y-1 text-xs text-slate-600">
                    {ex.settings?.startDate && (
                      <div className="flex items-center gap-1.5">
                        <CalendarClock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>
                          Starts: {formatScheduleDateTime(getExamStartDateTime(ex.settings))}
                        </span>
                      </div>
                    )}
                    {ex.settings?.endDate && (
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>
                          Ends: {formatScheduleDateTime(getExamEndDateTime(ex.settings))}
                        </span>
                      </div>
                    )}
                    {ex.proctoring?.enabled && (
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                        <ShieldCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>Proctored Examination</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100">
                  {isCompleted ? (
                    ex.resultsPublished && ex.showResults && ex.attemptId ? (
                      <ResultLiveActionButton
                        examId={ex._id}
                        attemptId={ex.attemptId}
                        label={`Result Live · ${ex.attemptPercentage ?? 0}%`}
                        fullWidth
                      />
                    ) : ex.showResults && ex.attemptId ? (
                      <Link
                        href={buildStudentResultHref(ex._id, ex.attemptId)}
                        className="w-full py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#324158] flex items-center justify-center gap-1.5"
                      >
                        <BarChart2 className="w-3.5 h-3.5" />
                        <span>
                          Completed ({ex.attemptPercentage ?? 0}%) · View Analytics
                        </span>
                      </Link>
                    ) : (
                      <div className="w-full py-2.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-semibold flex items-center justify-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Submitted · Result Pending</span>
                      </div>
                    )
                  ) : isInProgress ? (
                    <button
                      type="button"
                      disabled={isLaunching}
                      onClick={() => handleStartExam(ex._id)}
                      className="w-full py-2.5 rounded-xl bg-[#324158] hover:bg-[#253244] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60"
                    >
                      {isLaunching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                      <span>Resume Exam</span>
                    </button>
                  ) : isLive || canLaunchEarlySetup ? (
                    <button
                      type="button"
                      disabled={isLaunching}
                      onClick={() => handleStartExam(ex._id)}
                      className="w-full py-2.5 rounded-xl bg-[#324158] hover:bg-[#253244] text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {isLaunching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{canLaunchEarlySetup ? "Enter Setup (Starts < 5m)" : "Start Exam"}</span>
                    </button>
                  ) : isEnded ? (
                    <div className="w-full py-2.5 rounded-xl bg-slate-100 text-slate-500 text-xs font-semibold text-center">
                      Exam Window Closed
                    </div>
                  ) : (
                    <div className="w-full py-2.5 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold flex items-center justify-center gap-1.5">
                      <FileText className="w-3.5 h-3.5" />
                      <span>
                        {ex.startsInSeconds
                          ? `Opens in ${formatCountdown(ex.startsInSeconds)}`
                          : "Scheduled Exam"}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

