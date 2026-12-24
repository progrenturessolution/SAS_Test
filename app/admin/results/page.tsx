"use client"

import { useEffect, useState, useMemo, Suspense } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import Link from "next/link"
import { Filter, Share2, Check, Globe, Users, Search, X, Mail, Phone, Hash, Award, Calendar, Clock, ShieldAlert, ExternalLink, User, FileDown, Loader2, Lock, ArrowLeft, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react"
import { AdminListSkeleton } from "@/components/SkeletonLoaders"
import { Toaster } from "@/components/ui/toaster"
import { ResultActionMenu } from "@/components/ResultActionMenu"
import { PrintableResultsReport } from "@/components/admin/PrintableResultsReport"
import { filterResultsByQuery, paginateResultsSlice } from "@/lib/resultExportHelpers"
import { getInstituteAccessCached } from "@/lib/clientAccessCache"
import { toast } from "sonner"

interface Result {
  _id: string
  examId?: string
  examTitle: string
  examSubject: string
  departmentId?: string
  departmentName?: string
  departmentCode?: string
  studentName: string
  studentEmail: string
  studentPhone?: string
  rollNumber: string
  candidateType?: "institute" | "public"
  score?: number
  maxScore?: number
  percentage?: number
  passed?: boolean
  status: string
  startedAt?: string
  submittedAt?: string
  timeSpent?: number
  proctoring: { warnings: number; autoSubmitted?: boolean }
  isGraded?: boolean
}

function formatResultTimeTaken(result: Result): string {
  const savedSeconds =
    result.timeSpent !== undefined && result.timeSpent !== null ? Number(result.timeSpent) : NaN
  const elapsedSeconds =
    result.startedAt && result.submittedAt
      ? (new Date(result.submittedAt).getTime() - new Date(result.startedAt).getTime()) / 1000
      : NaN

  let seconds: number | null = null
  if (Number.isFinite(savedSeconds) && savedSeconds > 0) {
    seconds = Math.floor(savedSeconds)
  } else if (Number.isFinite(elapsedSeconds) && elapsedSeconds > 0) {
    seconds = Math.floor(elapsedSeconds)
  } else if (Number.isFinite(savedSeconds) && savedSeconds === 0 && result.submittedAt) {
    seconds = 0
  }

  if (seconds === null) return "—"

  const hrs = Math.floor(seconds / 3600)
  const mins = Math.floor((seconds % 3600) / 60)
  const secs = seconds % 60
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`
  return `${mins > 0 ? `${mins}m ` : ""}${secs > 0 ? `${secs}s` : mins > 0 ? "" : "0s"}`
}

function ResultsPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const examId = searchParams.get("examId")
  const departmentIdParam = searchParams.get("departmentId") || ""
  const [results, setResults] = useState<Result[]>([])
  const [exams, setExams] = useState<{_id: string, title: string}[]>([])
  const [departments, setDepartments] = useState<{ _id: string; name: string; code: string }[]>([])
  const [organizationType, setOrganizationType] = useState<"coaching" | "college">("coaching")
  const [isCollegeAdmin, setIsCollegeAdmin] = useState(false)
  const [departmentFilter, setDepartmentFilter] = useState(departmentIdParam)
  const [candidateTypeFilter, setCandidateTypeFilter] = useState<"all" | "institute" | "public">("all")
  const [search, setSearch] = useState("")
  const [loading, setLoading] = useState(true)
  const [copied, setCopied] = useState(false)
  const [profileResult, setProfileResult] = useState<Result | null>(null)
  const [organizationName, setOrganizationName] = useState("Organization")
  const [organizationCode, setOrganizationCode] = useState("")
  const [organizationLogo, setOrganizationLogo] = useState<string | null>(null)
  const [themeColor, setThemeColor] = useState("#324158")
  const [departmentLabel, setDepartmentLabel] = useState("")
  const [totalResultsCount, setTotalResultsCount] = useState(0)
  const [extractingPdf, setExtractingPdf] = useState(false)
  const [pdfModalOpen, setPdfModalOpen] = useState(false)
  const [exportResults, setExportResults] = useState<Result[]>([])
  const [hasResultsAccess, setHasResultsAccess] = useState<boolean | null>(null)
  const [rowsPerPage, setRowsPerPage] = useState<"all" | 50 | 100>("all")
  const [currentPage, setCurrentPage] = useState(1)

  useEffect(() => {
    setDepartmentFilter(departmentIdParam)
  }, [departmentIdParam])

  const copyShareLink = () => {
    if (!examId) return
    const url = `${window.location.origin}/exam/${examId}/results`
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    })
  }

  useEffect(() => {
    getInstituteAccessCached()
      .then((d) => {
        if (!d) return
        const orgKind = d.organizationType === "college" ? "college" : "coaching"
        setOrganizationType(orgKind)
        const collegeAdmin = orgKind === "college" && !d.isDepartment
        setIsCollegeAdmin(collegeAdmin)
        if (d.instituteName) setOrganizationName(d.instituteName)
        if (d.instituteCode) setOrganizationCode(d.instituteCode)
        if (d.logo) setOrganizationLogo(d.logo)
        if (d.themeColor) setThemeColor(d.themeColor)
        if (d.departmentId) setDepartmentLabel("")
        setHasResultsAccess(d.hasResultsAccess !== false)
        if (d.isDepartment && d.departmentName) {
          setDepartmentLabel(d.departmentCode ? `${d.departmentName} (${d.departmentCode})` : d.departmentName)
        }
        if (collegeAdmin) {
          fetch("/api/admin/departments", { credentials: "include" })
            .then((dr) => dr.json())
            .then((dd) => setDepartments(Array.isArray(dd.departments) ? dd.departments : []))
            .catch(() => {})
        }
      })
      .catch(() => {
        setHasResultsAccess(true)
      })
  }, [])

  useEffect(() => {
    const qs = departmentFilter ? `?departmentId=${encodeURIComponent(departmentFilter)}` : ""
    fetch(`/api/exams${qs}`)
      .then(r => r.json())
      .then(data => setExams(data.exams || []))
  }, [departmentFilter])

  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams()
    if (examId) params.append("examId", examId)
    if (departmentFilter) params.append("departmentId", departmentFilter)
    if (candidateTypeFilter !== "all") params.append("candidateType", candidateTypeFilter)
    params.append("all", "1")
    const url = `/api/admin/results?${params.toString()}`
    setLoading(true)
    fetch(url, { credentials: "include", signal: controller.signal })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(d.error || "Failed to load results")
        return d
      })
      .then((d) => {
        const list = Array.isArray(d.results) ? d.results : []
        setResults(list)
        setTotalResultsCount(Number(d.pagination?.total ?? list.length))
        setCurrentPage(1)
        setLoading(false)
      })
      .catch((err) => {
        if (err?.name === "AbortError") return
        toast.error(err instanceof Error ? err.message : "Failed to load results")
        setLoading(false)
      })
    return () => controller.abort()
  }, [examId, departmentFilter, candidateTypeFilter])

  const buildResultsUrl = (nextExamId: string | null, nextDeptId: string) => {
    const params = new URLSearchParams()
    if (nextExamId && nextExamId !== "all") params.set("examId", nextExamId)
    if (nextDeptId) params.set("departmentId", nextDeptId)
    const qs = params.toString()
    return qs ? `/admin/results?${qs}` : "/admin/results"
  }

  const handleExamChange = (id: string) => {
    router.push(buildResultsUrl(id === "all" ? null : id, departmentFilter))
  }

  const handleDepartmentChange = (deptId: string) => {
    setDepartmentFilter(deptId)
    router.push(buildResultsUrl(null, deptId))
  }

  const filteredResults = useMemo(
    () => filterResultsByQuery(results, search),
    [results, search]
  )

  useEffect(() => {
    setCurrentPage(1)
  }, [search, rowsPerPage])

  const paginatedView = useMemo(
    () => paginateResultsSlice(filteredResults, currentPage, rowsPerPage),
    [filteredResults, currentPage, rowsPerPage]
  )
  const visibleResults = paginatedView.items

  const handleOpenExtractPdf = async () => {
    setExtractingPdf(true)
    try {
      let sourceRows = results
      if (totalResultsCount > results.length) {
        const params = new URLSearchParams()
        if (examId) params.append("examId", examId)
        if (departmentFilter) params.append("departmentId", departmentFilter)
        if (candidateTypeFilter !== "all") params.append("candidateType", candidateTypeFilter)
        params.append("all", "1")
        const res = await fetch(`/api/admin/results?${params.toString()}`, { credentials: "include" })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || "Failed to load complete results for PDF export")
        if (Array.isArray(data.results)) {
          sourceRows = data.results
        }
      }

      const matchingRows = filterResultsByQuery(sourceRows, search)
      if (matchingRows.length === 0) {
        toast.info("No student results available to extract for the current filters.")
        return
      }
      setExportResults(matchingRows)
      setPdfModalOpen(true)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to extract results")
    } finally {
      setExtractingPdf(false)
    }
  }

  const selectedExamTitle = examId
    ? exams.find((e) => e._id === examId)?.title || results[0]?.examTitle
    : undefined

  const activeDepartmentName = departmentFilter
    ? (() => {
        const matched = departments.find((d) => d._id === departmentFilter)
        return matched ? `${matched.name} (${matched.code})` : departmentLabel
      })()
    : departmentLabel

  const baseCandidateScope =
    candidateTypeFilter === "public"
      ? "External / Public Candidates"
      : candidateTypeFilter === "institute"
      ? organizationType === "college"
        ? "Enrolled Students"
        : "Enrolled Aspirants (Institute)"
      : "All Candidates"

  const candidateScopeLabel = activeDepartmentName
    ? `${baseCandidateScope} • ${activeDepartmentName}`
    : baseCandidateScope

  const avg = filteredResults.length
    ? Math.round(filteredResults.reduce((s, r) => s + (r.percentage || 0), 0) / filteredResults.length)
    : 0

  const passed = filteredResults.filter((r) => r.passed).length

  if (hasResultsAccess === false) {
    return (
      <div className="p-6 sm:p-10 max-w-xl mx-auto">
        <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center shadow-sm space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
            <Lock size={24} />
          </div>
          <h2 className="text-xl font-bold text-[#324158]">Access Restricted</h2>
          <p className="text-sm text-slate-500">
            Results access is not enabled for your account. Please contact your Organization Administrator.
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

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg sm:text-xl font-medium tracking-tight text-slate-900">
            {examId ? "Exam Results" : "All Results"}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time candidate submissions, proctoring alerts, and automated scoring analysis
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleOpenExtractPdf}
            disabled={loading || extractingPdf}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:opacity-90 text-white text-xs sm:text-sm font-semibold transition-all shadow-xs cursor-pointer disabled:opacity-50"
          >
            {extractingPdf ? (
              <><Loader2 size={14} className="animate-spin" /> Extracting...</>
            ) : (
              <><FileDown size={14} /> Extract Result (PDF)</>
            )}
          </button>

          {examId && (
            <button
              onClick={copyShareLink}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all shadow-xs cursor-pointer ${
                copied
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs"
                  : "bg-[#1E293B] hover:bg-[#0F172A] text-white hover:shadow-md"
              }`}
            >
              {copied ? (
                <><Check size={14} className="stroke-[2.5]" /> Link Copied!</>
              ) : (
                <><Share2 size={14} /> Share Results Link</>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Top Clean Minimalist Metric Cards (No Emojis / No Icons) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        {/* Card 1: Total Submissions */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-sm transition-all">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
            Total Attempts
          </p>
          <p className="text-2xl sm:text-3xl font-extrabold text-[#324158] tracking-tight">
            {filteredResults.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {candidateTypeFilter === "public"
              ? "External public attempts"
              : candidateTypeFilter === "institute"
              ? "Enrolled aspirant attempts"
              : examId
              ? "Selected exam"
              : "Across all active exams"}
          </p>
        </div>

        {/* Card 2: Passed */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-sm transition-all">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
            Passed Aspirants
          </p>
          <p className="text-2xl sm:text-3xl font-extrabold text-[#324158] tracking-tight">
            {passed}
          </p>
          <p className="text-xs text-slate-500 font-medium mt-1">
            {filteredResults.length > 0 ? `${Math.round((passed / filteredResults.length) * 100)}% Pass Rate` : "No attempts yet"}
          </p>
        </div>

        {/* Card 3: Failed / Retake */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-sm transition-all">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
            Failed / Retake
          </p>
          <p className="text-2xl sm:text-3xl font-extrabold text-[#324158] tracking-tight">
            {filteredResults.length - passed}
          </p>
          <p className="text-xs text-slate-500 font-medium mt-1">
            {filteredResults.length > 0 ? `${Math.round(((filteredResults.length - passed) / filteredResults.length) * 100)}% Below Passing` : "0% Fail Rate"}
          </p>
        </div>

        {/* Card 4: Average Score */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-sm transition-all">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
            Average Score
          </p>
          <p className="text-2xl sm:text-3xl font-extrabold text-[#324158] tracking-tight">
            {avg}%
          </p>
          <p className="text-xs text-slate-500 font-medium mt-1">
            Mean score of attempts
          </p>
        </div>
      </div>

      {/* Dedicated Filter & Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 sm:gap-3 items-center">
          {/* Search Input */}
          <div
            className={`relative h-10 flex items-center bg-slate-50/70 hover:bg-white focus-within:bg-white border border-slate-200 rounded-xl shadow-2xs transition-all focus-within:border-[#324158] focus-within:ring-2 focus-within:ring-[#324158]/10 ${
              isCollegeAdmin && departments.length > 0
                ? "lg:col-span-4"
                : "sm:col-span-2 lg:col-span-5"
            }`}
          >
            <Search className="absolute left-3.5 text-slate-400 pointer-events-none shrink-0" size={15} />
            <input
              type="text"
              placeholder="Search by name, roll, email, or exam..."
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

          {/* Dropdown 1: Department Filter (College Admin only) */}
          {isCollegeAdmin && departments.length > 0 && (
            <div className="relative lg:col-span-3 h-10 flex items-center bg-slate-50/70 hover:bg-white focus-within:bg-white border border-slate-200 rounded-xl shadow-2xs transition-all focus-within:border-[#324158] focus-within:ring-2 focus-within:ring-[#324158]/10">
              <Filter size={14} className="absolute left-3.5 text-slate-400 pointer-events-none shrink-0" />
              <select
                value={departmentFilter}
                onChange={(e) => handleDepartmentChange(e.target.value)}
                aria-label="Filter by department"
                className="w-full h-full appearance-none bg-transparent pl-9 pr-8 text-xs sm:text-[13px] font-medium text-slate-700 focus:outline-none cursor-pointer truncate"
              >
                <option value="">All Departments</option>
                {departments.map((d) => (
                  <option key={d._id} value={d._id}>
                    {d.code} — {d.name}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="absolute right-3 text-slate-400 pointer-events-none shrink-0" />
            </div>
          )}

          {/* Dropdown 2: Exam Filter */}
          <div
            className={`relative h-10 flex items-center bg-slate-50/70 hover:bg-white focus-within:bg-white border border-slate-200 rounded-xl shadow-2xs transition-all focus-within:border-[#324158] focus-within:ring-2 focus-within:ring-[#324158]/10 ${
              isCollegeAdmin && departments.length > 0 ? "lg:col-span-3" : "lg:col-span-4"
            }`}
          >
            <Filter size={14} className="absolute left-3.5 text-slate-400 pointer-events-none shrink-0" />
            <select
              value={examId || "all"}
              onChange={(e) => handleExamChange(e.target.value)}
              aria-label="Filter by exam"
              className="w-full h-full appearance-none bg-transparent pl-9 pr-8 text-xs sm:text-[13px] font-medium text-slate-700 focus:outline-none cursor-pointer truncate"
            >
              <option value="all">All Exams</option>
              {exams.map((e) => (
                <option key={e._id} value={e._id}>
                  {e.title}
                </option>
              ))}
            </select>
            <ChevronDown size={14} className="absolute right-3 text-slate-400 pointer-events-none shrink-0" />
          </div>

          {/* Dropdown 3: Candidate Registration Type Filter */}
          <div
            className={`relative h-10 flex items-center bg-slate-50/70 hover:bg-white focus-within:bg-white border border-slate-200 rounded-xl shadow-2xs transition-all focus-within:border-[#324158] focus-within:ring-2 focus-within:ring-[#324158]/10 ${
              isCollegeAdmin && departments.length > 0 ? "lg:col-span-2" : "lg:col-span-3"
            }`}
          >
            <Users size={14} className="absolute left-3.5 text-slate-400 pointer-events-none shrink-0" />
            <select
              value={candidateTypeFilter}
              onChange={(e) => setCandidateTypeFilter(e.target.value as "all" | "institute" | "public")}
              aria-label="Filter by candidate type"
              className="w-full h-full appearance-none bg-transparent pl-9 pr-8 text-xs sm:text-[13px] font-medium text-slate-700 focus:outline-none cursor-pointer truncate"
            >
              <option value="all">All Candidates</option>
              <option value="institute">
                {organizationType === "college" ? "Enrolled Students" : "Enrolled Aspirants (Institute)"}
              </option>
              <option value="public">External / Public Candidates</option>
            </select>
            <ChevronDown size={14} className="absolute right-3 text-slate-400 pointer-events-none shrink-0" />
          </div>
        </div>

        {/* Bottom Status, Display Mode & Reset Row */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-xs font-medium text-slate-500">
              Showing{" "}
              <span className="font-bold text-[#324158]">
                {paginatedView.totalPages > 1
                  ? `${paginatedView.startIndex}–${paginatedView.endIndex}`
                  : filteredResults.length}
              </span>{" "}
              of <span className="font-semibold text-slate-700">{filteredResults.length}</span>{" "}
              {search.trim() && results.length !== filteredResults.length
                ? `matched (total ${Math.max(results.length, totalResultsCount)})`
                : "attempts"}
            </p>

            {filteredResults.length > 50 && (
              <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50/70 p-0.5 text-[11px] font-semibold text-slate-600">
                <span className="px-1.5 text-slate-400 font-medium">Rows:</span>
                {(["all", 50, 100] as const).map((option) => (
                  <button
                    key={String(option)}
                    type="button"
                    onClick={() => setRowsPerPage(option)}
                    className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                      rowsPerPage === option
                        ? "bg-[#324158] text-white shadow-2xs"
                        : "text-slate-600 hover:bg-white hover:text-slate-900"
                    }`}
                  >
                    {option === "all" ? "All" : option}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {paginatedView.totalPages > 1 && (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  disabled={paginatedView.currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronLeft size={12} /> Prev
                </button>
                <span className="px-2 text-[11px] font-semibold text-slate-600">
                  Page {paginatedView.currentPage} / {paginatedView.totalPages}
                </span>
                <button
                  type="button"
                  disabled={paginatedView.currentPage >= paginatedView.totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(paginatedView.totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  Next <ChevronRight size={12} />
                </button>
              </div>
            )}

            {(search || examId || departmentFilter || candidateTypeFilter !== "all") && (
              <button
                type="button"
                onClick={() => {
                  setSearch("")
                  setCandidateTypeFilter("all")
                  setDepartmentFilter("")
                  setCurrentPage(1)
                  if (examId || departmentFilter) router.push("/admin/results")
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
      </div>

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

      {!loading && visibleResults.length > 0 && (
        <div className="space-y-3 lg:hidden">
          {visibleResults.map((r) => {
            const warningCount = r.proctoring?.warnings || 0
            return (
              <article key={r._id} className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => setProfileResult(r)}
                      className="max-w-full text-left text-sm font-semibold text-[#324158] hover:underline cursor-pointer"
                      title="View Candidate Profile"
                    >
                      <span className="block truncate">{r.studentName}</span>
                    </button>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-slate-500">{r.rollNumber}</span>
                      <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                        {r.candidateType === "public" ? "Public Candidate" : "Enrolled"}
                      </span>
                    </div>
                  </div>
                  <ResultActionMenu result={r} onViewProfile={() => setProfileResult(r)} />
                </div>

                <div className="mt-3 border-t border-slate-100 pt-3">
                  <p className="text-xs font-semibold text-slate-800 break-words">{r.examTitle}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-500">{r.examSubject}</span>
                    {(r.departmentCode || r.departmentName) && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-[#324158]">
                        {r.departmentCode || r.departmentName}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-slate-50 p-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Score</p>
                    <p className="mt-0.5 text-sm font-bold text-[#324158]">
                      {r.score ?? "—"} / {r.maxScore ?? "—"}
                      <span className="ml-1 text-[11px] font-medium text-slate-500">{r.percentage ?? "—"}%</span>
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Result</p>
                    <span className={`mt-1 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                      r.passed
                        ? "border-emerald-100 bg-emerald-50 text-emerald-700"
                        : "border-rose-100 bg-rose-50 text-rose-700"
                    }`}>
                      {r.passed ? "Pass" : "Fail"}
                    </span>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-semibold text-slate-700">
                    <Clock size={11} className="text-slate-400 shrink-0" />
                    <span>{formatResultTimeTaken(r)}</span>
                  </span>
                  <span className={`text-[10px] font-semibold ${
                    warningCount > 0 ? "text-amber-700" : "text-slate-500"
                  }`}>
                    {warningCount === 0 ? "No warnings" : `${warningCount} ${warningCount === 1 ? "warning" : "warnings"}`}
                  </span>
                  <span className="w-full text-[10px] text-slate-400">
                    Submitted {r.submittedAt
                      ? new Date(r.submittedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
                      : "—"}
                  </span>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {!loading && filteredResults.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center lg:hidden">
          <p className="text-sm font-semibold text-slate-700">No results match your criteria</p>
          <p className="mt-1 text-xs text-slate-400">
            {search
              ? `No candidates match "${search}". Try adjusting your search query.`
              : "No candidate attempts found for the selected filter combination."}
          </p>
          {(search || examId || departmentFilter || candidateTypeFilter !== "all") && (
            <button
              type="button"
              onClick={() => {
                setSearch("")
                setCandidateTypeFilter("all")
                setDepartmentFilter("")
                if (examId || departmentFilter) router.push("/admin/results")
              }}
              className="mt-3 text-xs font-semibold text-primary hover:underline cursor-pointer"
            >
              Clear all filters
            </button>
          )}
        </div>
      )}

      <div className="hidden lg:block bg-white rounded-xl border border-gray-100 overflow-auto custom-scrollbar max-h-[calc(100vh-320px)] shadow-sm">
        {loading ? (
          <AdminListSkeleton />
        ) : (
          <table className="w-full min-w-[1000px] border-collapse">
            <thead className="sticky top-0 bg-white z-10 shadow-sm">
              <tr className="border-b border-gray-100">
                {["Aspirant", "Exam", "Score", "Result", "Time Taken", "Warnings", "Submitted", "Actions"].map((h) => (
                  <th key={h} className={`text-xs font-semibold text-gray-400 uppercase tracking-wider px-5 py-4 ${h === "Actions" ? "text-right" : "text-left"}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredResults.length === 0 && (
                <tr>
                  <td colSpan={8} className="text-center py-16 text-gray-400 text-sm">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 mb-1">
                        <Search size={22} />
                      </div>
                      <p className="font-semibold text-slate-700 text-sm">No results match your criteria</p>
                      <p className="text-xs text-gray-400 max-w-sm">
                        {search
                          ? `No candidates match "${search}". Try adjusting your search query.`
                          : "No candidate attempts found for the selected filter combination."}
                      </p>
                      {(search || examId || departmentFilter || candidateTypeFilter !== "all") && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearch("")
                            setCandidateTypeFilter("all")
                            setDepartmentFilter("")
                            if (examId || departmentFilter) router.push("/admin/results")
                          }}
                          className="mt-1 text-xs text-primary font-semibold hover:underline cursor-pointer"
                        >
                          Clear all filters
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )}
              {visibleResults.map((r) => {
                const warningCount = r.proctoring?.warnings || 0
                return (
                <tr key={r._id} className="border-b border-gray-50 hover:bg-gray-50 last:border-0">
                  <td className="px-5 py-4">
                    <button
                      type="button"
                      onClick={() => setProfileResult(r)}
                      className="text-left group cursor-pointer"
                      title="View Candidate Profile"
                    >
                      <p className="text-sm font-medium text-foreground group-hover:text-primary group-hover:underline">
                        {r.studentName}
                      </p>
                    </button>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <span className="text-xs text-gray-400">{r.rollNumber}</span>
                      {r.candidateType === "public" ? (
                        <button
                          type="button"
                          onClick={() => setProfileResult(r)}
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 px-2 py-0.5 rounded-full cursor-pointer transition-colors"
                          title="Open Public Candidate Profile"
                        >
                          <Globe size={10} className="shrink-0" />
                          Public Candidate
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-600 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">
                          <Users size={10} className="shrink-0" />
                          Enrolled
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-5 py-4">
                    <p className="text-sm text-gray-700">{r.examTitle}</p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                      <p className="text-xs text-gray-400">{r.examSubject}</p>
                      {(r.departmentCode || r.departmentName) && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                          {r.departmentCode || r.departmentName}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-5 py-4">
                    <div className="flex flex-col gap-1">
                      <span className="text-sm text-gray-600 font-bold">{r.score ?? "—"} / {r.maxScore ?? "—"}</span>
                      <div className="flex items-center gap-1.5">
                        <div className="w-12 h-1 bg-gray-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${(r.percentage || 0) >= 40 ? "bg-[#10B981]" : "bg-red-400"}`}
                            style={{ width: `${Math.min(r.percentage || 0, 100)}%` }}
                          />
                        </div>
                        <span className="text-[10px] text-gray-400">{r.percentage ?? "—"}%</span>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-4">
                    {r.passed ? (
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full w-fit border border-emerald-100">
                        Pass
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold text-rose-700 bg-rose-50 px-2.5 py-1 rounded-full w-fit border border-rose-100">
                        Fail
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-4 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-50 px-2.5 py-1 rounded-full border border-slate-200/80">
                      <Clock size={12} className="text-slate-400 shrink-0" />
                      <span>{formatResultTimeTaken(r)}</span>
                    </span>
                  </td>
                  <td className="px-5 py-4 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center whitespace-nowrap text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
                        warningCount > 0
                          ? "text-amber-800 bg-amber-50 border-amber-200/80"
                          : "text-slate-600 bg-slate-50 border-slate-200/80"
                      }`}
                    >
                      {warningCount === 0
                        ? "No warnings"
                        : `${warningCount} ${warningCount === 1 ? "warning" : "warnings"}`}
                    </span>
                  </td>
                  <td className="px-5 py-4 whitespace-nowrap text-[11px] font-medium text-gray-500">
                    {r.submittedAt ? new Date(r.submittedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—"}
                  </td>
                  <td className="px-5 py-4 text-right">
                    <ResultActionMenu result={r} onViewProfile={() => setProfileResult(r)} />
                  </td>
                </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
      {profileResult && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setProfileResult(null)}
        >
          <div
            className="w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-2xl animate-in fade-in-0 zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="px-4 sm:px-5 py-3.5 sm:py-4 text-white flex items-center justify-between gap-3"
              style={{ backgroundColor: themeColor }}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center text-sm font-bold shrink-0" style={{ color: themeColor }}>
                  {profileResult.studentName?.charAt(0).toUpperCase() || <User size={18} />}
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-white truncate">
                    {profileResult.studentName}
                  </h2>
                  <div className="flex items-center gap-2 mt-0.5">
                    {profileResult.candidateType === "public" ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-blue-500/20 text-blue-200 px-2 py-0.5 rounded-full">
                        <Globe size={10} /> Public Exam Applicant
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-white/15 text-slate-200 px-2 py-0.5 rounded-full">
                        <Users size={10} /> Enrolled Aspirant
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProfileResult(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="Close profile"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-3.5 sm:p-5 space-y-4">
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 divide-y divide-slate-200/70 text-xs">
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <span className="inline-flex items-center gap-1.5 text-slate-500 font-medium shrink-0">
                    <Mail size={13} className="text-slate-400" /> Email
                  </span>
                  <span className="font-semibold text-slate-800 break-all text-right">
                    {profileResult.studentEmail || "—"}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <span className="inline-flex items-center gap-1.5 text-slate-500 font-medium shrink-0">
                    <Phone size={13} className="text-slate-400" /> Mobile Number
                  </span>
                  <span className="font-semibold text-slate-800 text-right">
                    {profileResult.studentPhone || "Not provided"}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <span className="inline-flex items-center gap-1.5 text-slate-500 font-medium shrink-0">
                    <Hash size={13} className="text-slate-400" /> Roll / Applicant ID
                  </span>
                  <span className="font-semibold text-slate-800 text-right">
                    {profileResult.rollNumber || "—"}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <span className="inline-flex items-center gap-1.5 text-slate-500 font-medium shrink-0">
                    <Award size={13} className="text-slate-400" /> Exam
                  </span>
                  <span className="font-semibold text-slate-800 text-right truncate max-w-[220px]" title={profileResult.examTitle}>
                    {profileResult.examTitle}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <span className="inline-flex items-center gap-1.5 text-slate-500 font-medium shrink-0">
                    <Calendar size={13} className="text-slate-400" /> Submitted
                  </span>
                  <span className="font-semibold text-slate-800 text-right">
                    {profileResult.submittedAt
                      ? new Date(profileResult.submittedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
                      : "—"}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-xl border border-slate-200 p-2.5">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Score</p>
                  <p className="text-sm font-bold text-slate-900 mt-0.5">
                    {profileResult.score ?? "—"} / {profileResult.maxScore ?? "—"}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-2.5">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Percentage</p>
                  <p className="text-sm font-bold text-slate-900 mt-0.5">
                    {profileResult.percentage ?? "—"}%
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-2.5">
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Warnings</p>
                  <p className="text-sm font-bold text-slate-900 mt-0.5">
                    {profileResult.proctoring?.warnings || 0}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <Link
                  href={`/admin/results/${profileResult._id}`}
                  onClick={() => setProfileResult(null)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <ShieldAlert size={13} /> Proctoring
                </Link>
                <Link
                  href={`/admin/results/${profileResult._id}/review`}
                  onClick={() => setProfileResult(null)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <Award size={13} /> Review &amp; Grade
                </Link>
                {profileResult.examId && (
                  <Link
                    href={`/exam/${profileResult.examId}/result/analytics?attemptId=${profileResult._id}`}
                    target="_blank"
                    onClick={() => setProfileResult(null)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary hover:opacity-90 text-xs font-semibold text-white transition-colors"
                  >
                    <span>Analytics</span>
                    <ExternalLink size={12} />
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <PrintableResultsReport
        isOpen={pdfModalOpen}
        onClose={() => setPdfModalOpen(false)}
        results={exportResults}
        organizationName={organizationName}
        organizationCode={organizationCode}
        organizationLogo={organizationLogo}
        themeColor={themeColor}
        examTitle={selectedExamTitle}
        candidateScopeLabel={candidateScopeLabel}
        searchFilter={search}
      />

      <Toaster />
    </div>
  )
}

export default function ResultsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Loading...</div>}>
      <ResultsPageInner />
    </Suspense>
  )
}
