"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import {
  FileText,
  Upload,
  Search,
  Filter,
  Calendar,
  Trash2,
  Edit3,
  ExternalLink,
  Loader2,
  X,
  ChevronDown,
  Layers,
  BookOpen,
} from "lucide-react"
import { toast } from "sonner"
import { Toaster } from "@/components/ui/toaster"
import { EXAM_TARGETS } from "@/lib/curriculumData"
import { PYQ_YEAR_OPTIONS } from "@/lib/pyqYears"

interface UploadedPaperSummary {
  pyqReference: string
  pyqYear: number | null
  count: number
  subjects: string[]
  subjectCounts?: Record<string, number>
  examTargets: string[]
  sourceFile?: string
  createdAt?: string | null
  updatedAt?: string | null
}

function getExamTitle(examId: string): string {
  return EXAM_TARGETS.find((e) => e.id === examId)?.title || examId.replace(/_/g, " ")
}

export default function UploadedPapersPage() {
  const [papers, setPapers] = useState<UploadedPaperSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [totalPyqQuestions, setTotalPyqQuestions] = useState(0)
  const [legacyHfCount, setLegacyHfCount] = useState(0)
  const [purgingHf, setPurgingHf] = useState(false)

  // Filters & View Mode
  const [search, setSearch] = useState("")
  const [examFilter, setExamFilter] = useState("")
  const [yearFilter, setYearFilter] = useState("")
  const [groupMode, setGroupMode] = useState<"year" | "list">("year")

  // Rename / Edit Paper Metadata Modal
  const [editingPaper, setEditingPaper] = useState<{
    oldReference: string
    oldYear: number | null
    newReference: string
    newYear: string
    examTargets: string[]
  } | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)

  const loadUploadedPapers = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch("/api/admin/question-bank?page=1&limit=10", {
        credentials: "include",
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to load uploaded papers")
      setPapers(Array.isArray(data.stats?.uploadedPapers) ? data.stats.uploadedPapers : [])
      setTotalPyqQuestions(Number(data.stats?.pyqTotal || 0))
      setLegacyHfCount(Number(data.stats?.legacyHfCount || 0))
    } catch (err: any) {
      toast.error(err?.message || "Failed to load uploaded papers")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadUploadedPapers()
  }, [loadUploadedPapers])

  const availableYears = useMemo(() => {
    const yrs = new Set<number>()
    for (const p of papers) {
      if (typeof p.pyqYear === "number" && p.pyqYear > 0) yrs.add(p.pyqYear)
    }
    return Array.from(yrs).sort((a, b) => b - a)
  }, [papers])

  const filteredPapers = useMemo(() => {
    const q = search.trim().toLowerCase()
    return papers.filter((p) => {
      if (examFilter && !p.examTargets.includes(examFilter)) return false
      if (yearFilter && String(p.pyqYear ?? "") !== yearFilter) return false
      if (q) {
        const hay = `${p.pyqReference} ${p.sourceFile || ""} ${p.examTargets.map(getExamTitle).join(" ")} ${p.pyqYear || ""}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [papers, examFilter, yearFilter, search])

  const groupedByYear = useMemo(() => {
    const map = new Map<string, UploadedPaperSummary[]>()
    for (const p of filteredPapers) {
      const key = p.pyqYear ? String(p.pyqYear) : "Year Unspecified"
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(p)
    }
    return Array.from(map.entries()).sort((a, b) => {
      const na = Number(a[0]) || 0
      const nb = Number(b[0]) || 0
      return nb - na
    })
  }, [filteredPapers])

  const totalQuestionsFiltered = useMemo(
    () => filteredPapers.reduce((s, p) => s + (p.count || 0), 0),
    [filteredPapers]
  )

  const handleDeletePaper = async (paper: UploadedPaperSummary) => {
    if (
      !window.confirm(
        `Delete uploaded paper "${paper.pyqReference}" (${paper.count} questions)? Organizations will no longer see this paper.`
      )
    ) {
      return
    }
    try {
      const params = new URLSearchParams()
      params.set("pyqReference", paper.pyqReference)
      if (paper.pyqYear) params.set("pyqYear", String(paper.pyqYear))
      const res = await fetch(`/api/admin/question-bank?${params.toString()}`, {
        method: "DELETE",
        credentials: "include",
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to delete uploaded paper")
      toast.success(`Deleted "${paper.pyqReference}" (${data.deletedCount || 0} questions)`)
      void loadUploadedPapers()
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete paper")
    }
  }

  const handleSaveRename = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingPaper || !editingPaper.newReference.trim()) {
      toast.error("Paper name cannot be empty.")
      return
    }
    setSavingEdit(true)
    try {
      const res = await fetch("/api/admin/question-bank", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          oldReference: editingPaper.oldReference,
          oldYear: editingPaper.oldYear,
          newReference: editingPaper.newReference.trim(),
          newYear: editingPaper.newYear ? Number(editingPaper.newYear) : null,
          examTargets: editingPaper.examTargets,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to update paper details")
      toast.success(`Updated paper details (${data.modifiedCount || 0} questions updated)`)
      setEditingPaper(null)
      void loadUploadedPapers()
    } catch (err: any) {
      toast.error(err?.message || "Failed to update paper")
    } finally {
      setSavingEdit(false)
    }
  }

  const handlePurgeLegacyHf = async () => {
    if (
      !window.confirm(
        `Remove ${legacyHfCount.toLocaleString()} legacy Hugging Face cached rows from MongoDB? None of your uploaded papers will be affected.`
      )
    ) {
      return
    }
    setPurgingHf(true)
    try {
      const res = await fetch("/api/admin/question-bank?cleanupHf=1", {
        method: "DELETE",
        credentials: "include",
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to clear legacy cache")
      toast.success(`Cleared ${data.deletedCount || 0} legacy Hugging Face rows.`)
      setLegacyHfCount(0)
    } catch (err: any) {
      toast.error(err?.message || "Cleanup failed")
    } finally {
      setPurgingHf(false)
    }
  }

  const renderPaperCard = (paper: UploadedPaperSummary) => {
    const viewParams = new URLSearchParams()
    if (paper.examTargets[0]) viewParams.set("exam", paper.examTargets[0])
    if (paper.pyqYear) viewParams.set("pyqYear", String(paper.pyqYear))
    viewParams.set("pyqReference", paper.pyqReference)

    const subjectOrder = ["Physics", "Chemistry", "Mathematics", "Biology"]
    const orderedSubjects = [...paper.subjects].sort(
      (a, b) =>
        (subjectOrder.indexOf(a) === -1 ? 99 : subjectOrder.indexOf(a)) -
        (subjectOrder.indexOf(b) === -1 ? 99 : subjectOrder.indexOf(b))
    )

    return (
      <div
        key={`${paper.pyqReference}::${paper.pyqYear ?? "na"}`}
        className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-xs hover:shadow-sm transition-all flex flex-col justify-between gap-3.5"
      >
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {paper.examTargets.map((ex) => (
                <span
                  key={ex}
                  className="px-2 py-0.5 rounded-md bg-[#eaf0f8] text-[#324158] text-[10px] font-bold"
                >
                  {getExamTitle(ex)}
                </span>
              ))}
              {paper.pyqYear && (
                <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                  {paper.pyqYear}
                </span>
              )}
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-[#324158] text-[11px] font-extrabold shrink-0">
              {paper.count} Qs
            </span>
          </div>

          <div>
            <h3 className="text-sm font-bold text-slate-900 leading-snug break-words">
              {paper.pyqReference}
            </h3>
            {paper.sourceFile && (
              <p className="text-[11px] text-slate-400 mt-0.5 truncate" title={paper.sourceFile}>
                File: {paper.sourceFile}
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {orderedSubjects.map((sub) => (
              <span
                key={sub}
                className="px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200/80 text-[11px] font-medium text-slate-600"
              >
                {sub}: <strong className="text-[#324158]">{paper.subjectCounts?.[sub] ?? "—"}</strong>
              </span>
            ))}
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400">
            {paper.updatedAt
              ? `Updated ${new Date(paper.updatedAt).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}`
              : "Active in PYQ Bank"}
          </span>

          <div className="flex items-center gap-1.5 shrink-0">
            <Link
              href={`/admin/question-bank?${viewParams.toString()}`}
              className="px-2.5 py-1.5 rounded-lg bg-[#eaf0f8] hover:bg-[#dce6f5] text-[#324158] text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
            >
              <span>Questions</span>
              <ExternalLink size={11} />
            </Link>
            <button
              type="button"
              onClick={() =>
                setEditingPaper({
                  oldReference: paper.pyqReference,
                  oldYear: paper.pyqYear,
                  newReference: paper.pyqReference,
                  newYear: paper.pyqYear ? String(paper.pyqYear) : "",
                  examTargets: paper.examTargets.length > 0 ? paper.examTargets : ["MHT_CET"],
                })
              }
              title="Rename Paper / Update Year"
              className="p-1.5 rounded-lg text-slate-400 hover:text-[#324158] hover:bg-slate-100 cursor-pointer transition-colors"
            >
              <Edit3 size={14} />
            </button>
            <button
              type="button"
              onClick={() => void handleDeletePaper(paper)}
              title="Delete Paper"
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer transition-colors"
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <Toaster />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900">
            Uploaded Papers
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Track every PYQ PDF &amp; paper set you have uploaded year-wise and exam-wise. All papers listed here automatically appear in Organization PYQ Section.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <Link
            href="/admin/question-bank"
            className="rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 shadow-2xs transition-all inline-flex items-center gap-1.5"
          >
            <BookOpen size={14} />
            <span>Browse All Questions</span>
          </Link>
          <Link
            href="/admin/question-bank?upload=1"
            className="rounded-xl px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#2D3A4A] hover:bg-[#1E293B] shadow-xs transition-all inline-flex items-center gap-2"
          >
            <Upload size={15} />
            <span>Upload New Paper</span>
          </Link>
        </div>
      </div>

      {legacyHfCount > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-amber-900">
            <strong>Legacy Cache Note:</strong> {legacyHfCount.toLocaleString()} old Hugging Face rows are hidden from this list &amp; organizations. Purge them anytime to save MongoDB space.
          </div>
          <button
            type="button"
            disabled={purgingHf}
            onClick={handlePurgeLegacyHf}
            className="px-3 py-1.5 rounded-xl bg-white border border-amber-300 hover:bg-amber-100 text-[11px] font-bold text-amber-900 cursor-pointer disabled:opacity-50"
          >
            {purgingHf ? "Purging..." : "Purge Legacy Cache"}
          </button>
        </div>
      )}

      {/* Clean Minimalist Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
            Total Uploaded Papers
          </p>
          <p className="text-2xl sm:text-3xl font-extrabold text-[#324158] tracking-tight">
            {papers.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">Named papers visible in PYQ Bank</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
            Questions Across Papers
          </p>
          <p className="text-2xl sm:text-3xl font-extrabold text-[#324158] tracking-tight">
            {totalPyqQuestions.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 mt-1">Ready for organizations &amp; students</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
            PYQ Years Covered
          </p>
          <p className="text-2xl sm:text-3xl font-extrabold text-[#324158] tracking-tight">
            {availableYears.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {availableYears.length > 0
              ? `${availableYears[availableYears.length - 1]} – ${availableYears[0]}`
              : "No years uploaded yet"}
          </p>
        </div>
      </div>

      {/* Filter & View Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 sm:gap-3 items-center">
          <div className="relative h-10 lg:col-span-5 flex items-center bg-slate-50/70 hover:bg-white focus-within:bg-white border border-slate-200 rounded-xl transition-all focus-within:border-[#324158]">
            <Search className="absolute left-3.5 text-slate-400 pointer-events-none" size={15} />
            <input
              type="text"
              placeholder="Search paper name, shift, or PDF filename..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-full bg-transparent pl-9 pr-8 text-xs sm:text-[13px] font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="relative h-10 lg:col-span-3 flex items-center bg-slate-50/70 border border-slate-200 rounded-xl">
            <Filter size={14} className="absolute left-3 text-slate-400 pointer-events-none" />
            <select
              value={examFilter}
              onChange={(e) => setExamFilter(e.target.value)}
              className="w-full h-full appearance-none bg-transparent pl-8 pr-7 text-xs font-medium text-slate-700 focus:outline-none cursor-pointer"
            >
              <option value="">All Exams</option>
              {EXAM_TARGETS.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.title}
                </option>
              ))}
            </select>
            <ChevronDown size={14} className="absolute right-2.5 text-slate-400 pointer-events-none" />
          </div>

          <div className="relative h-10 lg:col-span-2 flex items-center bg-slate-50/70 border border-slate-200 rounded-xl">
            <Calendar size={14} className="absolute left-3 text-slate-400 pointer-events-none" />
            <select
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="w-full h-full appearance-none bg-transparent pl-8 pr-7 text-xs font-medium text-slate-700 focus:outline-none cursor-pointer"
            >
              <option value="">All Years</option>
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
            <ChevronDown size={14} className="absolute right-2.5 text-slate-400 pointer-events-none" />
          </div>

          <div className="lg:col-span-2 flex items-center rounded-xl border border-slate-200 bg-slate-50/70 p-1">
            <button
              type="button"
              onClick={() => setGroupMode("year")}
              className={`flex-1 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                groupMode === "year" ? "bg-[#2D3A4A] text-white" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Year-wise
            </button>
            <button
              type="button"
              onClick={() => setGroupMode("list")}
              className={`flex-1 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                groupMode === "list" ? "bg-[#2D3A4A] text-white" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              All Grid
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-500">
          <span>
            Showing <strong className="text-[#324158]">{filteredPapers.length}</strong> paper(s) ·{" "}
            <strong className="text-[#324158]">{totalQuestionsFiltered.toLocaleString()}</strong> total questions
          </span>
          {(search || examFilter || yearFilter) && (
            <button
              type="button"
              onClick={() => {
                setSearch("")
                setExamFilter("")
                setYearFilter("")
              }}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-rose-600 hover:bg-rose-50 border border-rose-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <X size={12} /> Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Papers Display */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 flex items-center justify-center gap-2 text-xs font-medium text-slate-500">
          <Loader2 size={16} className="animate-spin" /> Loading Uploaded Papers...
        </div>
      ) : filteredPapers.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#eaf0f8] text-[#324158] flex items-center justify-center mx-auto">
            <FileText size={22} />
          </div>
          <h3 className="text-sm font-bold text-slate-900">
            {papers.length === 0 ? "No Papers Uploaded Yet" : "No Matching Uploaded Papers"}
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {papers.length === 0
              ? "Upload a previous year paper PDF from PYQ & Question Bank — every paper you import will show up cleanly here year-wise."
              : "Try clearing your search or exam/year filter."}
          </p>
          <Link
            href="/admin/question-bank?upload=1"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2D3A4A] text-white text-xs font-semibold hover:bg-[#1E293B]"
          >
            <Upload size={14} /> Upload Paper PDF
          </Link>
        </div>
      ) : groupMode === "year" ? (
        <div className="space-y-6">
          {groupedByYear.map(([yrLabel, list]) => {
            const yrQCount = list.reduce((s, p) => s + (p.count || 0), 0)
            return (
              <section key={yrLabel} className="space-y-3">
                <div className="flex items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2">
                    <span className="px-3 py-1 rounded-xl bg-[#2D3A4A] text-white text-xs font-bold inline-flex items-center gap-1.5">
                      <Layers size={13} /> {yrLabel}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">
                      {list.length} {list.length === 1 ? "paper" : "papers"} · {yrQCount.toLocaleString()} questions
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {list.map(renderPaperCard)}
                </div>
              </section>
            )
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredPapers.map(renderPaperCard)}
        </div>
      )}

      {/* Rename / Update Paper Metadata Modal */}
      {editingPaper && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveRename}
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm sm:text-base font-bold text-slate-900">Edit Paper Details</h3>
              <button
                type="button"
                onClick={() => setEditingPaper(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Paper / Shift Name</label>
                <input
                  type="text"
                  required
                  value={editingPaper.newReference}
                  onChange={(e) =>
                    setEditingPaper((prev) => (prev ? { ...prev, newReference: e.target.value } : prev))
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 text-slate-900 font-medium"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">PYQ Year</label>
                <select
                  value={editingPaper.newYear}
                  onChange={(e) =>
                    setEditingPaper((prev) => (prev ? { ...prev, newYear: e.target.value } : prev))
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white font-medium"
                >
                  <option value="">Keep Unchanged / None</option>
                  {PYQ_YEAR_OPTIONS.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1.5">Applicable Exam(s)</label>
                <div className="flex flex-wrap gap-1.5">
                  {EXAM_TARGETS.map((ex) => {
                    const active = editingPaper.examTargets.includes(ex.id)
                    return (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={() => {
                          setEditingPaper((prev) => {
                            if (!prev) return prev
                            const next = prev.examTargets.includes(ex.id)
                              ? prev.examTargets.length > 1
                                ? prev.examTargets.filter((x) => x !== ex.id)
                                : prev.examTargets
                              : [...prev.examTargets, ex.id]
                            return { ...prev, examTargets: next }
                          })
                        }}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                          active
                            ? "bg-[#2D3A4A] text-white border-[#2D3A4A]"
                            : "bg-slate-50 text-slate-600 border-slate-200"
                        }`}
                      >
                        {ex.title}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEditingPaper(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-5 py-2 rounded-xl bg-[#2D3A4A] hover:bg-[#1E293B] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {savingEdit ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

