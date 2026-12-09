"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Search,
  BarChart2,
  Clock,
  Award,
  X,
  Filter,
  ChevronDown,
  MoreVertical,
  ExternalLink,
  FileText,
  Lock,
} from "lucide-react"
import { AdminListSkeleton } from "@/components/SkeletonLoaders"
import { buildStudentResultHref, ResultStatusLight } from "@/components/student/ResultLiveBadge"

interface StudentResultItem {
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

interface MenuPosition {
  top?: number
  bottom?: number
  left: number
  maxHeight: number
}

function formatResultTimeTaken(sec: number | null) {
  if (sec === null || sec < 0) return "—"
  const mins = Math.floor(sec / 60)
  const rem = sec % 60
  if (mins === 0) return `${rem}s`
  return `${mins}m ${rem}s`
}

function StudentResultActionMenu({
  result,
  onViewSummary,
}: {
  result: StudentResultItem
  onViewSummary: () => void
}) {
  const [open, setOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [menuPos, setMenuPos] = useState<MenuPosition>({ top: 0, left: 0, maxHeight: 240 })
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return
    const rect = triggerRef.current.getBoundingClientRect()
    const viewportHeight = window.innerHeight
    const viewportWidth = window.innerWidth

    if (rect.bottom < 0 || rect.top > viewportHeight) {
      setOpen(false)
      return
    }

    const menuWidth = 205
    const menuEstimatedHeight = 140
    let left = rect.right - menuWidth
    if (left < 8) left = 8
    if (left + menuWidth > viewportWidth - 8) {
      left = Math.max(8, viewportWidth - menuWidth - 8)
    }

    const spaceBelow = viewportHeight - rect.bottom
    const spaceAbove = rect.top

    if (spaceBelow < menuEstimatedHeight && spaceAbove > spaceBelow) {
      setMenuPos({
        top: undefined,
        bottom: viewportHeight - rect.top + 6,
        left,
        maxHeight: Math.max(120, spaceAbove - 16),
      })
    } else {
      setMenuPos({
        top: rect.bottom + 6,
        bottom: undefined,
        left,
        maxHeight: Math.max(120, spaceBelow - 16),
      })
    }
  }, [])

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (!open) return

    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setOpen(false)
      }
    }

    const handleScrollOrResize = () => updatePosition()

    document.addEventListener("mousedown", handleClickOutside)
    document.addEventListener("touchstart", handleClickOutside, { passive: true })
    document.addEventListener("scroll", handleScrollOrResize, { capture: true, passive: true })
    window.addEventListener("resize", handleScrollOrResize, { passive: true })

    return () => {
      document.removeEventListener("mousedown", handleClickOutside)
      document.removeEventListener("touchstart", handleClickOutside)
      document.removeEventListener("scroll", handleScrollOrResize, { capture: true })
      window.removeEventListener("resize", handleScrollOrResize)
    }
  }, [open, updatePosition])

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!open) {
      updatePosition()
      setOpen(true)
    } else {
      setOpen(false)
    }
  }

  return (
    <div className="relative inline-block text-left">
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        className="p-1.5 rounded-lg text-slate-400 hover:text-[#324158] hover:bg-slate-100 transition-colors cursor-pointer"
        title="More actions"
        aria-label="Result Actions"
      >
        <MoreVertical size={16} />
      </button>

      {mounted &&
        open &&
        createPortal(
          <>
            <div
              className="fixed inset-0 cursor-default"
              style={{ zIndex: 9998 }}
              onClick={(e) => {
                e.stopPropagation()
                setOpen(false)
              }}
            />
            <div
              ref={menuRef}
              style={{
                position: "fixed",
                top: menuPos.top !== undefined ? `${menuPos.top}px` : "auto",
                bottom: menuPos.bottom !== undefined ? `${menuPos.bottom}px` : "auto",
                left: `${menuPos.left}px`,
                maxHeight: `${menuPos.maxHeight}px`,
                zIndex: 9999,
              }}
              className="w-52 rounded-2xl bg-white border border-slate-200/90 shadow-xl py-1.5 overflow-y-auto text-xs font-medium text-slate-700 animate-in fade-in-0 zoom-in-95 duration-100"
            >
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  onViewSummary()
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-slate-50 hover:text-[#324158] transition-colors cursor-pointer text-left"
              >
                <FileText size={14} className="text-slate-500" />
                <span className="font-semibold text-slate-800">Result Details</span>
              </button>

              <div className="my-1 border-t border-slate-100" />

              {result.showResults ? (
                <Link
                  href={buildStudentResultHref(result.examId, result._id, "/student/results")}
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between px-3.5 py-2 hover:bg-[#eaf0f8]/60 hover:text-[#324158] transition-colors"
                >
                  <div className="flex items-center gap-2.5">
                    <BarChart2 size={14} className="text-[#324158]" />
                    <span className="font-semibold text-[#324158]">
                      {result.resultsPublished ? "View Live Result" : "View Result"}
                    </span>
                  </div>
                  <ExternalLink size={11} className="text-slate-400" />
                </Link>
              ) : (
                <div className="flex items-center gap-2.5 px-3.5 py-2 text-slate-400 cursor-not-allowed">
                  <Lock size={14} />
                  <span>Pending Publication</span>
                </div>
              )}
            </div>
          </>,
          document.body
        )}
    </div>
  )
}

export default function StudentResultsPage() {
  const router = useRouter()
  const [attempts, setAttempts] = useState<StudentResultItem[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [sourceFilter, setSourceFilter] = useState<"all" | "live" | "org" | "practice">("all")
  const [statusFilter, setStatusFilter] = useState<"all" | "passed" | "failed" | "pending">("all")
  const [selectedResult, setSelectedResult] = useState<StudentResultItem | null>(null)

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
        if (data && !data.error && Array.isArray(data.attempts)) {
          setAttempts(data.attempts.filter((a: StudentResultItem) => a.status !== "in-progress"))
        }
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [router])

  const filteredResults = useMemo(() => {
    const q = search.trim().toLowerCase()
    return attempts.filter((a) => {
      if (sourceFilter === "live" && !(a.resultsPublished && a.showResults)) return false
      if (sourceFilter === "org" && a.isStudentPractice) return false
      if (sourceFilter === "practice" && !a.isStudentPractice) return false

      if (statusFilter === "passed" && (!a.showResults || !a.passed)) return false
      if (statusFilter === "failed" && (!a.showResults || a.passed)) return false
      if (statusFilter === "pending" && a.showResults) return false

      if (q) {
        const hay = `${a.examTitle} ${a.examType} ${a.subject} ${a.class || ""}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [attempts, sourceFilter, statusFilter, search])

  const metrics = useMemo(() => {
    const visible = filteredResults.filter((a) => a.showResults)
    const liveCount = filteredResults.filter((a) => Boolean(a.resultsPublished && a.showResults)).length
    const passedCount = visible.filter((a) => a.passed).length
    const avgPercentage =
      visible.length > 0
        ? Math.round(visible.reduce((sum, a) => sum + Number(a.percentage || 0), 0) / visible.length)
        : 0

    return {
      total: filteredResults.length,
      liveCount,
      passedCount,
      visibleCount: visible.length,
      avgPercentage,
    }
  }, [filteredResults])

  const hasActiveFilters = Boolean(search || sourceFilter !== "all" || statusFilter !== "all")

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg sm:text-xl font-medium tracking-tight text-slate-900">
            All Results
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Published coaching exam results, scorecards, and question-by-question analytics
          </p>
        </div>

        <Link
          href="/student/given-exams"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#324158] hover:bg-[#253244] text-white text-xs sm:text-sm font-semibold transition-all shadow-xs w-fit"
        >
          View Given Exams
        </Link>
      </div>

      {/* Top Clean Minimalist Metric Cards (Same style as Organization Results) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-sm transition-all">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
            Total Results
          </p>
          <p className="text-2xl sm:text-3xl font-extrabold text-[#324158] tracking-tight">
            {metrics.total}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {metrics.liveCount > 0 ? `${metrics.liveCount} published live` : "Completed exams"}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-sm transition-all">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
            Results Live
          </p>
          <p className="text-2xl sm:text-3xl font-extrabold text-[#324158] tracking-tight">
            {metrics.liveCount}
          </p>
          <p className="text-xs text-slate-500 font-medium mt-1">
            Published by organization
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-sm transition-all">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
            Passed Exams
          </p>
          <p className="text-2xl sm:text-3xl font-extrabold text-[#324158] tracking-tight">
            {metrics.passedCount}
          </p>
          <p className="text-xs text-slate-500 font-medium mt-1">
            {metrics.visibleCount > 0
              ? `${Math.round((metrics.passedCount / metrics.visibleCount) * 100)}% Pass Rate`
              : "No released scores yet"}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-sm transition-all">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
            Average Score
          </p>
          <p className="text-2xl sm:text-3xl font-extrabold text-[#324158] tracking-tight">
            {metrics.visibleCount > 0 ? `${metrics.avgPercentage}%` : "—"}
          </p>
          <p className="text-xs text-slate-500 font-medium mt-1">
            Mean across released results
          </p>
        </div>
      </div>

      {/* Dedicated Filter & Search Bar (Same layout as Organization Results) */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 sm:gap-3 items-center">
          {/* Search Input */}
          <div className="relative h-10 flex items-center bg-slate-50/70 hover:bg-white focus-within:bg-white border border-slate-200 rounded-xl shadow-2xs transition-all focus-within:border-[#324158] focus-within:ring-2 focus-within:ring-[#324158]/10 sm:col-span-2 lg:col-span-6">
            <Search className="absolute left-3.5 text-slate-400 pointer-events-none shrink-0" size={15} />
            <input
              type="text"
              placeholder="Search by exam title, subject, or type..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-full bg-transparent pl-9 pr-8 text-xs sm:text-[13px] font-medium text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 text-slate-400 hover:text-slate-600 cursor-pointer p-0.5"
                title="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Source Filter */}
          <div className="relative lg:col-span-3 h-10 flex items-center bg-slate-50/70 hover:bg-white focus-within:bg-white border border-slate-200 rounded-xl shadow-2xs transition-all focus-within:border-[#324158] focus-within:ring-2 focus-within:ring-[#324158]/10">
            <Filter size={14} className="absolute left-3.5 text-slate-400 pointer-events-none shrink-0" />
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as "all" | "live" | "org" | "practice")}
              aria-label="Filter by result source"
              className="w-full h-full appearance-none bg-transparent pl-9 pr-8 text-xs sm:text-[13px] font-medium text-slate-700 focus:outline-none cursor-pointer truncate"
            >
              <option value="all">All Result Sources</option>
              <option value="live">Results Live Only</option>
              <option value="org">Coaching Exams</option>
              <option value="practice">My Practice Tests</option>
            </select>
            <ChevronDown size={14} className="absolute right-3 text-slate-400 pointer-events-none shrink-0" />
          </div>

          {/* Result Status Filter */}
          <div className="relative lg:col-span-3 h-10 flex items-center bg-slate-50/70 hover:bg-white focus-within:bg-white border border-slate-200 rounded-xl shadow-2xs transition-all focus-within:border-[#324158] focus-within:ring-2 focus-within:ring-[#324158]/10">
            <Award size={14} className="absolute left-3.5 text-slate-400 pointer-events-none shrink-0" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "all" | "passed" | "failed" | "pending")}
              aria-label="Filter by pass or pending status"
              className="w-full h-full appearance-none bg-transparent pl-9 pr-8 text-xs sm:text-[13px] font-medium text-slate-700 focus:outline-none cursor-pointer truncate"
            >
              <option value="all">All Statuses</option>
              <option value="passed">Passed Only</option>
              <option value="failed">Failed Only</option>
              <option value="pending">Pending Publication</option>
            </select>
            <ChevronDown size={14} className="absolute right-3 text-slate-400 pointer-events-none shrink-0" />
          </div>
        </div>

        {/* Bottom Status & Reset Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
          <p className="text-xs font-medium text-slate-500">
            Showing <span className="font-bold text-[#324158]">{filteredResults.length}</span> of{" "}
            <span className="font-semibold text-slate-700">{attempts.length}</span> results
          </p>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch("")
                setSourceFilter("all")
                setStatusFilter("all")
              }}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-rose-600 hover:bg-rose-50 border border-rose-200 transition-colors inline-flex items-center gap-1 cursor-pointer"
              title="Reset all filters and search"
            >
              <X size={12} />
              <span>Reset Filters</span>
            </button>
          )}
        </div>
      </div>

      {/* Mobile Skeleton */}
      {loading && (
        <div className="lg:hidden space-y-3">
          {[1, 2, 3].map((item) => (
            <div key={item} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs animate-pulse">
              <div className="h-4 w-2/5 rounded bg-slate-200" />
              <div className="mt-2 h-3 w-1/3 rounded bg-slate-100" />
              <div className="mt-5 h-12 rounded-xl bg-slate-100" />
            </div>
          ))}
        </div>
      )}

      {/* Mobile Cards */}
      {!loading && filteredResults.length > 0 && (
        <div className="space-y-3 lg:hidden">
          {filteredResults.map((r) => (
            <article key={r._id} className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-start gap-2">
                    <div className="pt-1 shrink-0">
                      <ResultStatusLight
                        examId={r.examId}
                        attemptId={r._id}
                        showResults={r.showResults}
                        resultsPublished={r.resultsPublished}
                        returnTo="/student/results"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (r.showResults) {
                          router.push(buildStudentResultHref(r.examId, r._id, "/student/results"))
                        } else {
                          setSelectedResult(r)
                        }
                      }}
                      className="max-w-full text-left text-sm font-semibold text-[#324158] hover:underline cursor-pointer"
                    >
                      <span className="block break-words">{r.examTitle}</span>
                    </button>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 pl-5">
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                      {r.isStudentPractice ? "Self-Practice" : "Coaching Exam"}
                    </span>
                  </div>
                </div>
                <StudentResultActionMenu
                  result={r}
                  onViewSummary={() => setSelectedResult(r)}
                />
              </div>

              <div className="mt-3 border-t border-slate-100 pt-3 grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Score</p>
                  <p className="mt-0.5 text-sm font-bold text-[#324158]">
                    {r.showResults ? (
                      <>
                        {r.score} / {r.totalMarks}
                        <span className="ml-1 text-[11px] font-medium text-slate-500">{r.percentage}%</span>
                      </>
                    ) : (
                      "—"
                    )}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Result</p>
                  {!r.showResults ? (
                    <span className="mt-1 inline-flex rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-600">
                      Pending
                    </span>
                  ) : r.passed ? (
                    <span className="mt-1 inline-flex rounded-full border border-[#324158]/20 bg-[#eaf0f8] px-2 py-0.5 text-[10px] font-bold text-[#324158]">
                      Pass
                    </span>
                  ) : (
                    <span className="mt-1 inline-flex rounded-full border border-rose-100 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                      Fail
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-semibold text-slate-700">
                  <Clock size={11} className="text-slate-400 shrink-0" />
                  <span>{formatResultTimeTaken(r.timeTakenSeconds)}</span>
                </span>
                <span className="text-[10px] text-slate-400">
                  Submitted{" "}
                  {r.submittedAt || r.startedAt
                    ? new Date(r.submittedAt || r.startedAt).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })
                    : "—"}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Mobile Empty State */}
      {!loading && filteredResults.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center lg:hidden">
          <p className="text-sm font-semibold text-slate-700">No results match your criteria</p>
          <p className="mt-1 text-xs text-slate-400">
            {search
              ? `No exams match "${search}". Try adjusting your search query.`
              : "No completed exam results found for this filter."}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch("")
                setSourceFilter("all")
                setStatusFilter("all")
              }}
              className="mt-3 text-xs font-semibold text-[#324158] hover:underline cursor-pointer"
            >
              Clear all filters
            </button>
          )}
        </div>
      )}

      {/* Desktop Table (Same clean table as Organization Results) */}
      <div className="hidden lg:block bg-white rounded-xl border border-gray-100 overflow-auto custom-scrollbar max-h-[calc(100vh-320px)] shadow-sm">
        {loading ? (
          <AdminListSkeleton />
        ) : (
          <table className="w-full min-w-[920px] border-collapse">
            <thead className="sticky top-0 bg-white z-10 shadow-sm">
              <tr className="border-b border-gray-100">
                {["Exam", "Source", "Score", "Result", "Time Taken", "Submitted", "Actions"].map((h) => (
                  <th
                    key={h}
                    className={`text-xs font-semibold text-gray-400 uppercase tracking-wider px-5 py-4 ${
                      h === "Actions" ? "text-right" : "text-left"
                    }`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredResults.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-center py-16 text-gray-400 text-sm">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 mb-1">
                        <Search size={22} />
                      </div>
                      <p className="font-semibold text-slate-700 text-sm">No results match your criteria</p>
                      <p className="text-xs text-gray-400 max-w-sm">
                        {search
                          ? `No exams match "${search}". Try adjusting your search query.`
                          : "No completed exam results found for the selected filter combination."}
                      </p>
                      {hasActiveFilters && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearch("")
                            setSourceFilter("all")
                            setStatusFilter("all")
                          }}
                          className="mt-1 text-xs text-[#324158] font-semibold hover:underline cursor-pointer"
                        >
                          Clear all filters
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )}
              {filteredResults.map((r, rowIdx) => (
                <tr key={r._id} className="border-b border-gray-50 hover:bg-gray-50 last:border-0">
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-2">
                      <ResultStatusLight
                        examId={r.examId}
                        attemptId={r._id}
                        showResults={r.showResults}
                        resultsPublished={r.resultsPublished}
                        returnTo="/student/results"
                        tooltipPosition={rowIdx === 0 ? "bottom" : "top"}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (r.showResults) {
                            router.push(buildStudentResultHref(r.examId, r._id, "/student/results"))
                          } else {
                            setSelectedResult(r)
                          }
                        }}
                        className="text-left group cursor-pointer"
                        title={r.showResults ? "Open Result Analytics" : "View Result Status"}
                      >
                        <p className="text-sm font-medium text-[#324158] group-hover:underline">
                          {r.examTitle}
                        </p>
                      </button>
                    </div>
                    <p className="text-xs text-gray-400 mt-1 pl-5.5">
                      {r.examType}
                      {r.subject ? ` · ${r.subject}` : ""}
                    </p>
                  </td>
                  <td className="px-5 py-4 whitespace-nowrap">
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200/80">
                      {r.isStudentPractice ? "Self-Practice" : "Coaching Exam"}
                    </span>
                  </td>
                  <td className="px-5 py-4">
                    {r.showResults ? (
                      <div className="flex flex-col gap-1">
                        <span className="text-sm text-gray-700 font-bold">
                          {r.score} / {r.totalMarks}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <div className="w-12 h-1 bg-gray-100 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#324158]"
                              style={{ width: `${Math.min(Math.max(r.percentage || 0, 0), 100)}%` }}
                            />
                          </div>
                          <span className="text-[10px] text-gray-500 font-medium">{r.percentage}%</span>
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">Hidden</span>
                    )}
                  </td>
                  <td className="px-5 py-4 whitespace-nowrap">
                    {!r.showResults ? (
                      <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-full border border-slate-200">
                        Pending Publish
                      </span>
                    ) : r.passed ? (
                      <span className="text-[10px] font-bold text-[#324158] bg-[#eaf0f8] px-2.5 py-1 rounded-full border border-[#324158]/20">
                        Pass
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold text-rose-700 bg-rose-50 px-2.5 py-1 rounded-full border border-rose-100">
                        Fail
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-4 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-50 px-2.5 py-1 rounded-full border border-slate-200/80">
                      <Clock size={12} className="text-slate-400 shrink-0" />
                      <span>{formatResultTimeTaken(r.timeTakenSeconds)}</span>
                    </span>
                  </td>
                  <td className="px-5 py-4 whitespace-nowrap text-[11px] font-medium text-gray-500">
                    {r.submittedAt || r.startedAt
                      ? new Date(r.submittedAt || r.startedAt).toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })
                      : "—"}
                  </td>
                  <td className="px-5 py-4 text-right">
                    <StudentResultActionMenu
                      result={r}
                      onViewSummary={() => setSelectedResult(r)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Result Details Modal (Matching Organization Result Modal) */}
      {selectedResult && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setSelectedResult(null)}
        >
          <div
            className="w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-2xl animate-in fade-in-0 zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 text-white flex items-center justify-between gap-3 bg-[#324158]">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center text-sm font-bold shrink-0 text-[#324158]">
                  <Award size={18} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-white truncate">
                    {selectedResult.examTitle}
                  </h2>
                  <p className="text-[11px] text-white/80 font-medium truncate">
                    {selectedResult.examType}
                    {selectedResult.subject ? ` · ${selectedResult.subject}` : ""}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedResult(null)}
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
                title="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Score</p>
                  <p className="text-sm font-bold text-[#324158] mt-0.5">
                    {selectedResult.showResults
                      ? `${selectedResult.score} / ${selectedResult.totalMarks} (${selectedResult.percentage}%)`
                      : "Pending Publication"}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Time Taken</p>
                  <p className="text-sm font-bold text-[#324158] mt-0.5">
                    {formatResultTimeTaken(selectedResult.timeTakenSeconds)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Source</p>
                  <p className="text-xs font-semibold text-slate-800 mt-0.5">
                    {selectedResult.isStudentPractice ? "Self-Practice" : "Coaching Exam"}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Status</p>
                  <p className="text-xs font-semibold text-slate-800 mt-0.5">
                    {!selectedResult.showResults
                      ? "Pending Publication"
                      : selectedResult.resultsPublished
                        ? `Result Live (${selectedResult.passed ? "Pass" : "Fail"})`
                        : selectedResult.passed
                          ? "Pass"
                          : "Fail"}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedResult(null)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Close
                </button>
                {selectedResult.showResults && (
                  <Link
                    href={buildStudentResultHref(selectedResult.examId, selectedResult._id, "/student/results")}
                    onClick={() => setSelectedResult(null)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#324158] hover:opacity-90 text-xs font-semibold text-white transition-colors"
                  >
                    <span>View Result</span>
                    <ExternalLink size={12} />
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
