"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Sparkles,
  CalendarClock,
  ClipboardCheck,
  TrendingUp,
  ArrowRight,
  Clock,
  Award,
  Play,
  BarChart2,
  CheckCircle2,
  Loader2,
  Lock,
} from "lucide-react"
import { launchStudentExam } from "@/lib/studentExamLauncher"
import {
  buildStudentResultHref,
  ResultLiveActionButton,
  ResultLivePill,
} from "@/components/student/ResultLiveBadge"
import { formatCountdown, formatScheduleDateTime, getExamStartDateTime } from "@/lib/examSchedule"
import { toast } from "sonner"

interface OverviewResponse {
  student: {
    _id: string
    name: string
    email: string
    rollNumber: string
    batch: string
    maxPracticeExams: number
    practiceExamsUsed: number
    remainingPracticeExams: number
  }
  institute: {
    _id: string
    name: string
    code: string
    themeColor: string
    canUseEntranceGenerator: boolean
  }
  stats: {
    givenExamsCount: number
    inProgressCount: number
    orgUpcomingLiveCount: number
    practiceCreatedCount: number
    avgPercentage: number
    bestPercentage: number
    passedCount: number
  }
  recentGiven: Array<{
    _id: string
    examId: string
    examTitle: string
    examType: string
    subject: string
    isStudentPractice: boolean
    status: string
    score: number
    totalMarks: number
    percentage: number
    passed: boolean
    submittedAt?: string
    resultsPublished?: boolean
    showResults: boolean
  }>
  upcomingPreview: Array<{
    _id: string
    title: string
    examType: string
    subject: string
    duration: number
    totalMarks: number
    questionCount: number
    settings: {
      startDate?: string
      startTime?: string
      endDate?: string
      endTime?: string
    }
    scheduleStatus: "live" | "upcoming" | "ended"
    startsInSeconds: number | null
    attemptId: string | null
    attemptStatus: string | null
    resultsPublished?: boolean
    showResults: boolean
  }>
  recentPracticeExams: Array<{
    _id: string
    title: string
    examType: string
    subject: string
    duration: number
    totalMarks: number
    questionCount: number
    createdAt: string
    attemptId: string | null
    attemptStatus: string | null
    percentage: number | null
  }>
}

export default function StudentDashboardPage() {
  const router = useRouter()
  const [data, setData] = useState<OverviewResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [launchingId, setLaunchingId] = useState<string | null>(null)

  useEffect(() => {
    fetch("/api/student/overview", { credentials: "include" })
      .then((res) => {
        if (res.status === 401) {
          router.push("/student/login")
          return null
        }
        return res.json()
      })
      .then((json) => {
        if (json && !json.error) setData(json)
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [router])

  const handleLaunch = async (examId: string) => {
    setLaunchingId(examId)
    const res = await launchStudentExam(examId, (href) => router.push(href))
    if (!res.ok) {
      setLaunchingId(null)
      if (res.alreadySubmitted && res.attemptId) {
        router.push(buildStudentResultHref(examId, res.attemptId))
        return
      }
      toast.error(res.error || "Failed to launch exam")
    }
  }

  if (loading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-8">
        <div className="flex items-center gap-3 text-[#324158]">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span className="text-sm font-medium">Loading Student Dashboard...</span>
        </div>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="p-8 text-center text-sm text-slate-500">
        Unable to load your dashboard right now. Please refresh the page.
      </div>
    )
  }

  const { student, institute, stats, recentGiven, upcomingPreview, recentPracticeExams } = data
  const themeColor = institute.themeColor || "#324158"

  return (
    <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Header Welcome Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-7 shadow-2xs flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#eaf0f8] text-[#324158] text-[11px] font-semibold">
              {institute.name}
            </span>
            {student.rollNumber && (
              <span className="font-mono text-[11px] font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                Roll: {student.rollNumber}
              </span>
            )}
            {student.batch && (
              <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-slate-50 text-slate-600 border border-slate-200">
                {student.batch}
              </span>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#324158] tracking-tight">
            Welcome back, {student.name}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Track upcoming coaching exams, inspect your completed exam analytics, and create self-practice entrance tests.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            href="/student/upcoming-exams"
            className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-[#324158] transition-colors inline-flex items-center gap-2"
          >
            <CalendarClock className="w-4 h-4" />
            <span>Upcoming Exams</span>
          </Link>
          <Link
            href="/student/entrance-exam"
            className="px-4 py-2.5 rounded-xl bg-[#324158] hover:bg-[#253244] text-xs sm:text-sm font-semibold text-white transition-colors shadow-xs inline-flex items-center gap-2"
          >
            <Sparkles className="w-4 h-4" />
            <span>Create Practice Exam</span>
          </Link>
        </div>
      </div>

      {/* 4 Summary Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
        <Link
          href="/student/entrance-exam"
          className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-2xs hover:border-[#324158]/40 transition-all group"
        >
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Practice Exam Quota
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#eaf0f8] text-[#324158] flex items-center justify-center">
              {student.remainingPracticeExams > 0 ? <Sparkles size={16} /> : <Lock size={16} />}
            </div>
          </div>
          <p className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-[#324158]">
            {student.remainingPracticeExams}
            <span className="text-sm font-semibold text-slate-400 ml-1">
              / {student.maxPracticeExams} left
            </span>
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {student.practiceExamsUsed} self-practice created
          </p>
        </Link>

        <Link
          href="/student/upcoming-exams"
          className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-2xs hover:border-[#324158]/40 transition-all"
        >
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Upcoming &amp; Live
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#eaf0f8] text-[#324158] flex items-center justify-center">
              <CalendarClock size={16} />
            </div>
          </div>
          <p className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-[#324158]">
            {stats.orgUpcomingLiveCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Active coaching organization tests
          </p>
        </Link>

        <Link
          href="/student/given-exams"
          className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-2xs hover:border-[#324158]/40 transition-all"
        >
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Exams Given
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#eaf0f8] text-[#324158] flex items-center justify-center">
              <ClipboardCheck size={16} />
            </div>
          </div>
          <p className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-[#324158]">
            {stats.givenExamsCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {stats.passedCount} passed · {stats.inProgressCount} in progress
          </p>
        </Link>

        <Link
          href="/student/given-exams"
          className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-2xs hover:border-[#324158]/40 transition-all"
        >
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Avg Performance
            </span>
            <div className="w-8 h-8 rounded-xl bg-[#eaf0f8] text-[#324158] flex items-center justify-center">
              <TrendingUp size={16} />
            </div>
          </div>
          <p className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-[#324158]">
            {stats.givenExamsCount > 0 ? `${stats.avgPercentage}%` : "—"}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {stats.givenExamsCount > 0 ? `Best score: ${stats.bestPercentage}%` : "No completed tests yet"}
          </p>
        </Link>
      </div>

      {/* Main Split Grid: Upcoming Coaching Exams + Recent Given Exams */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Upcoming Organization Exams */}
        <section className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#324158]">
                Upcoming &amp; Live Coaching Exams
              </h2>
              <p className="text-xs text-slate-500">
                Scheduled tests published by {institute.name}
              </p>
            </div>
            <Link
              href="/student/upcoming-exams"
              className="text-xs font-semibold text-[#324158] hover:underline inline-flex items-center gap-1 shrink-0"
            >
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="p-4 sm:p-5 space-y-3 flex-1">
            {upcomingPreview.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <CalendarClock className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-medium text-slate-600">No upcoming coaching exams right now.</p>
                <p className="text-xs text-slate-400">
                  Use the Entrance Exam section to generate a self-practice test anytime.
                </p>
              </div>
            ) : (
              upcomingPreview.map((ex) => {
                const isLive = ex.scheduleStatus === "live"
                const isCompleted = ex.attemptStatus && ex.attemptStatus !== "in-progress"
                const isResumable = ex.attemptStatus === "in-progress"
                const isLaunching = launchingId === ex._id

                return (
                  <div
                    key={ex._id}
                    className="p-3.5 rounded-xl border border-slate-200/90 hover:border-slate-300 bg-slate-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            isLive
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-blue-50 text-blue-700 border border-blue-200"
                          }`}
                        >
                          {isLive ? "Live Now" : "Upcoming"}
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                          {ex.examType}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-[#324158] truncate">{ex.title}</h3>
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {ex.duration} min
                        </span>
                        <span>{ex.questionCount} Qs · {ex.totalMarks} Marks</span>
                        {ex.settings?.startDate && (
                          <span>
                            {ex.scheduleStatus === "upcoming" && ex.startsInSeconds
                              ? `Starts in ${formatCountdown(ex.startsInSeconds)}`
                              : formatScheduleDateTime(getExamStartDateTime(ex.settings))}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0">
                      {isCompleted ? (
                        ex.resultsPublished && ex.showResults && ex.attemptId ? (
                          <ResultLiveActionButton
                            examId={ex._id}
                            attemptId={ex.attemptId}
                            label="Result Live"
                          />
                        ) : ex.showResults && ex.attemptId ? (
                          <Link
                            href={buildStudentResultHref(ex._id, ex.attemptId)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#324158]"
                          >
                            <BarChart2 className="w-3.5 h-3.5" />
                            <span>View Analytics</span>
                          </Link>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Submitted
                          </span>
                        )
                      ) : isLive || isResumable || (ex.startsInSeconds !== null && ex.startsInSeconds <= 300) ? (
                        <button
                          type="button"
                          disabled={isLaunching}
                          onClick={() => handleLaunch(ex._id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#324158] hover:bg-[#253244] text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer disabled:opacity-60"
                        >
                          {isLaunching ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Play className="w-3.5 h-3.5" />
                          )}
                          <span>{isResumable ? "Resume" : "Start Exam"}</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center px-3 py-1.5 rounded-xl bg-blue-50 text-blue-700 text-[11px] font-semibold border border-blue-200">
                          Scheduled
                        </span>
                      )}
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </section>

        {/* Recent Given Exams */}
        <section className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#324158]">
                Recent Given Exams
              </h2>
              <p className="text-xs text-slate-500">
                Your latest exam attempts and scorecards
              </p>
            </div>
            <Link
              href="/student/given-exams"
              className="text-xs font-semibold text-[#324158] hover:underline inline-flex items-center gap-1 shrink-0"
            >
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="p-4 sm:p-5 space-y-3 flex-1">
            {recentGiven.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <Award className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-medium text-slate-600">You have not attempted any exams yet.</p>
                <p className="text-xs text-slate-400">
                  Start an upcoming exam or build a self-practice test to get started.
                </p>
              </div>
            ) : (
              recentGiven.map((att) => (
                <div
                  key={att._id}
                  className="p-3.5 rounded-xl border border-slate-200/90 bg-slate-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          att.isStudentPractice
                            ? "bg-[#eaf0f8] text-[#324158]"
                            : "bg-indigo-50 text-indigo-700"
                        }`}
                      >
                        {att.isStudentPractice ? "Self-Practice" : "Coaching Exam"}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-500">{att.examType}</span>
                      {att.status !== "in-progress" && att.resultsPublished && att.showResults && (
                        <ResultLivePill examId={att.examId} attemptId={att._id} />
                      )}
                    </div>
                    <h3 className="text-sm font-semibold text-[#324158] truncate">{att.examTitle}</h3>
                    <p className="text-[11px] text-slate-500">
                      {att.status === "in-progress"
                        ? "In Progress"
                        : att.showResults
                        ? `Score: ${att.score} / ${att.totalMarks} (${att.percentage}%)`
                        : "Submitted — Result Pending"}
                    </p>
                  </div>

                  <div className="shrink-0">
                    {att.status === "in-progress" ? (
                      <button
                        type="button"
                        onClick={() => handleLaunch(att.examId)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#324158] hover:bg-[#253244] text-white text-xs font-semibold cursor-pointer transition-colors"
                      >
                        <Play className="w-3.5 h-3.5" />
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
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#324158]"
                      >
                        <BarChart2 className="w-3.5 h-3.5" />
                        <span>Analytics</span>
                      </Link>
                    ) : (
                      <span className="inline-flex items-center px-3 py-1.5 rounded-xl bg-slate-100 text-slate-600 text-[11px] font-semibold">
                        Result Hidden
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Created Self-Practice Tests Preview */}
      {recentPracticeExams.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#324158]">
                My Created Practice Entrance Exams
              </h2>
              <p className="text-xs text-slate-500">
                Practice tests generated within your coaching self-practice allowance
              </p>
            </div>
            <Link
              href="/student/entrance-exam"
              className="text-xs font-semibold text-[#324158] hover:underline inline-flex items-center gap-1"
            >
              <span>Open Entrance Exam Studio</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {recentPracticeExams.map((ex) => {
              const isCompleted = ex.attemptStatus && ex.attemptStatus !== "in-progress"
              return (
                <div
                  key={ex._id}
                  className="p-4 rounded-xl border border-slate-200/90 bg-slate-50/50 flex flex-col justify-between gap-3"
                >
                  <div>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[#eaf0f8] text-[#324158]">
                      {ex.examType}
                    </span>
                    <h3 className="mt-2 text-sm font-semibold text-[#324158] line-clamp-2">{ex.title}</h3>
                    <p className="text-[11px] text-slate-500 mt-1">
                      {ex.questionCount} Qs · {ex.totalMarks} Marks · {ex.duration}m
                    </p>
                  </div>

                  {isCompleted && ex.attemptId ? (
                    <Link
                      href={buildStudentResultHref(ex._id, ex.attemptId)}
                      className="w-full py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#324158] text-center"
                    >
                      Result: {ex.percentage ?? 0}% · Analytics
                    </Link>
                  ) : (
                    <button
                      type="button"
                      disabled={launchingId === ex._id}
                      onClick={() => handleLaunch(ex._id)}
                      style={{ backgroundColor: themeColor }}
                      className="w-full py-2 rounded-xl text-white text-xs font-semibold hover:opacity-90 cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      {launchingId === ex._id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                      <span>{ex.attemptStatus === "in-progress" ? "Resume Test" : "Start Practice Test"}</span>
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}

