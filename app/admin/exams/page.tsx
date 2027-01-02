"use client"

import { useEffect, useState, useMemo } from "react"
import Link from "next/link"
import { Eye, EyeOff, Pencil, Trash2, Link2, BarChart2, Plus, Share2, GraduationCap, Lock, Layers, Search, X, FileText, UserCheck, Loader2, AlertTriangle } from "lucide-react"
import { AdminListSkeleton } from "@/components/SkeletonLoaders"
import { ExamActionMenu } from "@/components/ExamActionMenu"
import { SendParentSmsModal } from "@/components/admin/SendParentSmsModal"
import { toast } from "sonner"
import { getExamEditUrl, getExamSectionLabel, getExamSectionSource, type ExamSectionSource } from "@/lib/examEditHelper"
import { formatScheduleDateTime, getExamEndDateTime, getExamStartDateTime } from "@/lib/examSchedule"
import { getInstituteAccessCached } from "@/lib/clientAccessCache"

interface Exam {
  _id: string
  title: string
  subject: string
  class?: string
  createdBy?: string
  createdByName?: string
  createdByRole?: string
  sections: { questions: unknown[] }[]
  duration: number
  totalMarks?: number
  passMarks?: number
  status: string
  createdAt: string
  proctoring?: { enabled?: boolean; maxWarnings?: number }
  examType?: string
  settings?: {
    showResults?: boolean
    resultsPublished?: boolean
    startDate?: string | Date
    startTime?: string
    endDate?: string | Date
    endTime?: string
  }
}

export default function ExamsListPage() {
  const [exams, setExams] = useState<Exam[]>([])
  const [loading, setLoading] = useState(true)
  const [copied, setCopied] = useState<string | null>(null)
  const [copiedPublic, setCopiedPublic] = useState<string | null>(null)
  const [filter, setFilter] = useState("all")
  const [sectionFilter, setSectionFilter] = useState<"all" | ExamSectionSource>("all")
  const [creatorFilter, setCreatorFilter] = useState("all")
  const [search, setSearch] = useState("")
  const [isTeamMember, setIsTeamMember] = useState(false)
  const [hasCompetitiveAccess, setHasCompetitiveAccess] = useState(true)
  const [hasExamAccess, setHasExamAccess] = useState(true)
  const [hasOtherExamsAccess, setHasOtherExamsAccess] = useState(true)
  const [isExamQuotaReached, setIsExamQuotaReached] = useState(false)
  const [maxExams, setMaxExams] = useState(20)
  const [examCount, setExamCount] = useState(0)
  const [showDeleteAllModal, setShowDeleteAllModal] = useState(false)
  const [deleteAllConfirmText, setDeleteAllConfirmText] = useState("")
  const [deletingAll, setDeletingAll] = useState(false)
  const [smsExam, setSmsExam] = useState<{ _id: string; title: string } | null>(null)

  useEffect(() => {
    fetch("/api/exams", { credentials: "include" })
      .then((r) => r.json())
      .then((d) => { setExams(d.exams || []); setLoading(false) })
    
    getInstituteAccessCached()
      .then((d) => {
        if (!d) return
        setIsTeamMember(Boolean(d.isTeamMember))
        setHasCompetitiveAccess(d.hasCompetitiveAccess !== false)
        setHasExamAccess(d.hasExamAccess !== false)
        setHasOtherExamsAccess(d.hasOtherExamsAccess !== false)
        setIsExamQuotaReached(Boolean(d.isExamQuotaReached))
        if (d.maxExams !== undefined) setMaxExams(Number(d.maxExams))
        if (d.examCount !== undefined) setExamCount(Number(d.examCount))
      })
      .catch(() => {})
  }, [])

  const handleToggleStatus = async (id: string, currentStatus: string) => {
    const newStatus = currentStatus === "active" ? "draft" : "active"
    setExams((prev) => prev.map((e) => e._id === id ? { ...e, status: newStatus } : e))
    try {
      await fetch(`/api/exams/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ status: newStatus }),
      })
    } catch (error) {
      console.error("Failed to toggle status:", error)
      // Revert on error
      setExams((prev) => prev.map((e) => e._id === id ? { ...e, status: currentStatus } : e))
    }
  }

  const handleTogglePublishResults = async (id: string, nextPublished: boolean) => {
    const prevExam = exams.find((e) => e._id === id)
    const nextSettings = nextPublished
      ? { ...(prevExam?.settings || {}), resultsPublished: true }
      : { ...(prevExam?.settings || {}), resultsPublished: false, showResults: false }

    setExams((prev) =>
      prev.map((e) => (e._id === id ? { ...e, settings: nextSettings } : e))
    )
    try {
      const res = await fetch(`/api/exams/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          settings: nextPublished
            ? { resultsPublished: true }
            : { resultsPublished: false, showResults: false },
        }),
      })
      if (!res.ok) throw new Error("Failed to update result visibility")
    } catch (error) {
      setExams((prev) =>
        prev.map((e) => (e._id === id ? { ...e, settings: prevExam?.settings } : e))
      )
      throw error
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this exam?")) return
    await fetch(`/api/exams/${id}`, { method: "DELETE", credentials: "include" })
    setExams((prev) => prev.filter((e) => e._id !== id))
  }

  const handleDeleteAllExams = async () => {
    if (deleteAllConfirmText.trim() !== "DELETE" || deletingAll) return
    setDeletingAll(true)
    try {
      const res = await fetch("/api/exams", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ confirm: "DELETE" }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete exams")
      }
      setExams([])
      setExamCount(0)
      setIsExamQuotaReached(false)
      setShowDeleteAllModal(false)
      setDeleteAllConfirmText("")
      toast.success(data.message || "All exams deleted successfully.")
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete all exams")
    } finally {
      setDeletingAll(false)
    }
  }

  const handleShare = async (id: string, email: string) => {
    try {
      const res = await fetch(`/api/exams/${id}/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email })
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to share")
    } catch (err: any) {
      throw new Error(err.message)
    }
  }

  const handleCopy = (id: string) => {
    navigator.clipboard.writeText(`${window.location.origin}/exam/${id}`)
    setCopied(id)
    toast.success("Exam link copied to clipboard")
    setTimeout(() => setCopied(null), 2000)
  }

  const handleCopyPublic = (id: string) => {
    navigator.clipboard.writeText(`${window.location.origin}/exam/${id}?type=public`)
    setCopiedPublic(id)
    toast.success("Public exam link copied! Anyone can take this exam without institute login.")
    setTimeout(() => setCopiedPublic(null), 2000)
  }

  const getExamScheduleDetails = (exam: Exam) => {
    const startDateTime = getExamStartDateTime({
      startDate: exam.settings?.startDate,
      startTime: exam.settings?.startTime,
    })
    const endDateTime = getExamEndDateTime({
      endDate: exam.settings?.endDate,
      endTime: exam.settings?.endTime,
    })

    if (startDateTime && endDateTime) {
      return `${formatScheduleDateTime(startDateTime)} – ${formatScheduleDateTime(endDateTime)}`
    }
    if (startDateTime) return `Starts ${formatScheduleDateTime(startDateTime)}`
    if (endDateTime) return `Ends ${formatScheduleDateTime(endDateTime)}`
    return "Not scheduled"
  }

  const sectionCounts = useMemo(() => {
    const counts = { all: exams.length, exam: 0, entrance: 0, other: 0, departmental: 0 }
    for (const e of exams) {
      counts[getExamSectionSource(e)] += 1
    }
    return counts
  }, [exams])

  const teamCreators = useMemo(() => {
    const map = new Map<string, string>()
    for (const e of exams) {
      if (e.createdBy && e.createdByRole === "team_member" && e.createdByName) {
        map.set(String(e.createdBy), e.createdByName)
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }))
  }, [exams])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return exams.filter((e) => {
      const matchStatus = filter === "all" || e.status === filter
      if (!matchStatus) return false
      const source = getExamSectionSource(e)
      const matchSection = sectionFilter === "all" || source === sectionFilter
      if (!matchSection) return false
      if (creatorFilter === "owner" && e.createdByRole === "team_member") return false
      if (creatorFilter !== "all" && creatorFilter !== "owner" && String(e.createdBy || "") !== creatorFilter) {
        return false
      }
      if (!q) return true

      const titleMatch = e.title?.toLowerCase().includes(q)
      const subjectMatch = e.subject?.toLowerCase().includes(q)
      const classMatch = e.class?.toLowerCase().includes(q)
      const examTypeMatch = e.examType?.toLowerCase().includes(q)
      const creatorMatch = e.createdByName?.toLowerCase().includes(q)
      const sectionLabelMatch = getExamSectionLabel(e).toLowerCase().includes(q)
      const statusMatch = e.status?.toLowerCase().includes(q)
      const createdMatch = e.createdAt
        ? new Date(e.createdAt)
            .toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
            .toLowerCase()
            .includes(q)
        : false

      return Boolean(
        titleMatch ||
          subjectMatch ||
          classMatch ||
          examTypeMatch ||
          creatorMatch ||
          sectionLabelMatch ||
          statusMatch ||
          createdMatch
      )
    })
  }, [exams, filter, sectionFilter, creatorFilter, search])

  const sectionBadgeClass = (_source: ExamSectionSource) => {
    return "bg-[#eaf0f8] text-[#324158] border border-[#324158]/20"
  }

  const quotaReached = isExamQuotaReached || (maxExams > 0 && exams.length >= maxExams)
  const currentExamCount = Math.max(examCount, exams.length)
  const quotaReachedMessage = `Exam Limit Reached: Your organization has reached the limit of ${maxExams} exams (${currentExamCount}/${maxExams} used). Please contact administrator to increase your exam quota.`

  const statusColor = (s: string) => {
    if (s === "active") return "bg-[#eaf0f8] text-[#324158] border border-[#324158]/20"
    if (s === "draft") return "bg-slate-100 text-slate-600 border border-slate-200"
    return "bg-gray-50 text-gray-600 border border-gray-100"
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-lg sm:text-xl font-medium tracking-tight text-slate-900">All Exams</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {!loading && exams.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setDeleteAllConfirmText("")
                setShowDeleteAllModal(true)
              }}
              className="flex items-center gap-2 px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-sm font-medium shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 size={15} />
              <span>Delete All Exams</span>
            </button>
          )}
          {/* Create Exam Button */}
          <div className="relative group">
            {!quotaReached && hasExamAccess ? (
              <Link
                href="/admin/exams/create"
                className="flex items-center gap-2 px-3.5 py-2 bg-[#324158] hover:bg-[#253244] text-white rounded-lg text-sm font-medium shadow-sm transition-colors cursor-pointer"
              >
                <Plus size={16} /> Create Exam
              </Link>
            ) : !quotaReached && isTeamMember && hasCompetitiveAccess ? (
              <Link
                href="/admin/ai-generator"
                className="flex items-center gap-2 px-3.5 py-2 bg-[#324158] hover:bg-[#253244] text-white rounded-lg text-sm font-medium shadow-sm transition-colors cursor-pointer"
              >
                <Plus size={16} /> Create Entrance Exam
              </Link>
            ) : !quotaReached && isTeamMember && hasOtherExamsAccess ? (
              <Link
                href="/admin/other-exams"
                className="flex items-center gap-2 px-3.5 py-2 bg-[#324158] hover:bg-[#253244] text-white rounded-lg text-sm font-medium shadow-sm transition-colors cursor-pointer"
              >
                <Plus size={16} /> Create Other Exam
              </Link>
            ) : (
              <button
                type="button"
                onClick={() =>
                  toast.error(
                    quotaReached
                      ? quotaReachedMessage
                      : "Access Restricted: You do not have permission to create Exams. Contact administrator."
                  )
                }
                className="flex items-center gap-2 px-3.5 py-2 bg-gray-100 text-gray-400 border border-gray-200 rounded-lg text-sm font-medium cursor-not-allowed"
              >
                <Lock size={15} className="text-gray-400" />
                <span>Create Exam</span>
              </button>
            )}
            {(quotaReached || (!hasExamAccess && !(isTeamMember && (hasCompetitiveAccess || hasOtherExamsAccess)))) && (
              <div className="pointer-events-none absolute right-0 top-full mt-2 z-50 hidden group-hover:flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#1E293B] px-3 py-1.5 text-xs text-white shadow-xl border border-gray-700 animate-in fade-in duration-150">
                <Lock size={12} className="text-amber-400 shrink-0" />
                <span>
                  {quotaReached
                    ? `Exam Limit Reached: ${currentExamCount}/${maxExams} exams used. Contact administrator.`
                    : "Access Restricted: You do not have permission to create Exams."}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Exam Quota Reached Banner */}
      {quotaReached && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm flex items-start gap-3 shadow-xs">
          <Lock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold text-amber-950">
              Exam Quota Reached ({currentExamCount} / {maxExams} exams created)
            </p>
            <p className="text-amber-800 text-xs mt-0.5">
              Your institute has reached its maximum exam creation limit. Creating new exams (Competitive, Other, or Custom) is currently locked. Existing exams remain fully operational. Please contact your platform administrator to increase your exam quota.
            </p>
          </div>
        </div>
      )}

      {/* Search and Filters Bar */}
      <div className="space-y-3 pt-1">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Search Input Box */}
          <div className="relative w-full sm:w-72 md:w-80 shrink-0">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={15} />
            <input
              type="text"
              className="w-full pl-9 pr-9 py-2 border border-slate-200 rounded-xl text-xs sm:text-sm bg-white text-slate-800 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-800 shadow-2xs transition-all"
              placeholder="Search exams by title, subject, class..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors cursor-pointer"
                title="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Status Filter Tabs & Counter */}
          <div className="flex flex-wrap items-center gap-2">
            {["all", "active", "draft", "closed"].map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-4 py-1.5 rounded-full text-xs font-bold capitalize transition-all tracking-wider cursor-pointer ${filter === f
                    ? "bg-primary text-white shadow-md shadow-primary/20 scale-105"
                    : "bg-white text-gray-400 border border-gray-100 hover:bg-gray-50"
                  }`}
              >
                {f}
              </button>
            ))}
            {(search || filter !== "all" || sectionFilter !== "all" || creatorFilter !== "all") && (
              <button
                type="button"
                onClick={() => {
                  setSearch("")
                  setFilter("all")
                  setSectionFilter("all")
                  setCreatorFilter("all")
                }}
                className="px-2.5 py-1.5 rounded-full text-xs font-semibold text-rose-600 hover:bg-rose-50 border border-rose-200 transition-colors flex items-center gap-1 cursor-pointer"
                title="Reset all filters and search"
              >
                <X size={12} />
                <span>Reset</span>
              </button>
            )}
            {exams.length > 0 && (
              <span className="text-[11px] font-medium text-gray-400 ml-1">
                Showing {filtered.length} of {exams.length}
              </span>
            )}
          </div>
        </div>

        {/* Section / Source Filter Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 mr-1">
              Created In:
            </span>
            {(
              [
                { id: "all", label: "All Sections", count: sectionCounts.all },
                ...(hasExamAccess || sectionCounts.exam > 0
                  ? [{ id: "exam" as const, label: "Exam Section", count: sectionCounts.exam }]
                  : []),
                ...(sectionCounts.departmental > 0
                  ? [{ id: "departmental" as const, label: "Departmental Exams", count: sectionCounts.departmental }]
                  : []),
                ...(hasCompetitiveAccess
                  ? [{ id: "entrance" as const, label: "Entrance Exam", count: sectionCounts.entrance }]
                  : []),
                ...(hasOtherExamsAccess
                  ? [{ id: "other" as const, label: "Other Exams", count: sectionCounts.other }]
                  : []),
              ] as const
            ).map((sec) => {
              const active = sectionFilter === sec.id
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setSectionFilter(sec.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 border ${
                    active
                      ? "bg-[#324158] text-white border-[#324158] shadow-xs"
                      : "bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  <span>{sec.label}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                      active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {sec.count}
                  </span>
                </button>
              )
            })}
          </div>

          {!isTeamMember && teamCreators.length > 0 && (
            <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-xs transition-colors hover:border-slate-300 focus-within:border-[#324158] focus-within:ring-2 focus-within:ring-[#324158]/10">
              <span className="whitespace-nowrap text-[11px] font-semibold text-slate-500">Created by</span>
              <select
                value={creatorFilter}
                onChange={(e) => setCreatorFilter(e.target.value)}
                aria-label="Filter exams by creator"
                className="min-w-32 cursor-pointer bg-transparent pr-1 text-xs font-semibold text-slate-700 outline-none"
              >
                <option value="all">All creators</option>
                <option value="owner">Organization admin</option>
                {teamCreators.map((creator) => (
                  <option key={creator.id} value={creator.id}>
                    {creator.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-100 shadow-xs overflow-hidden">
        {loading ? (
          <AdminListSkeleton />
        ) : (
          <>
            {/* Mobile View: Dedicated Touch-Friendly Cards */}
            <div className="block sm:hidden divide-y divide-gray-100">
              {filtered.length === 0 ? (
                <div className="p-8 text-center text-gray-400 text-sm flex flex-col items-center justify-center gap-2">
                  <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 mb-1">
                    {search || filter !== "all" || sectionFilter !== "all" ? <Search size={22} /> : <FileText size={22} />}
                  </div>
                  <p className="font-semibold text-slate-700 text-sm">
                    {search || filter !== "all" || sectionFilter !== "all" ? "No exams match your filters" : "No exams found"}
                  </p>
                  <p className="text-xs text-gray-400 max-w-xs">
                    {search
                      ? `No exams found matching "${search}" with current filters.`
                      : sectionFilter !== "all"
                      ? `No exams found in this section.`
                      : filter !== "all"
                      ? `No exams with status "${filter}".`
                      : "Create your first examination to get started."}
                  </p>
                  {(search || filter !== "all" || sectionFilter !== "all" || creatorFilter !== "all") && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearch("")
                        setFilter("all")
                        setSectionFilter("all")
                        setCreatorFilter("all")
                      }}
                      className="mt-1 text-xs text-primary font-semibold hover:underline cursor-pointer"
                    >
                      Clear search & filters
                    </button>
                  )}
                </div>
              ) : (
                filtered.map((exam) => (
                  <div key={exam._id} className="p-4 hover:bg-gray-50/50 transition-colors">
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-[#324158] text-sm leading-snug line-clamp-2">{exam.title}</p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          <span className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-semibold ${sectionBadgeClass(getExamSectionSource(exam))}`}>
                            {getExamSectionLabel(exam)}
                          </span>
                          {exam.createdByRole === "team_member" && exam.createdByName && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#eaf0f8] text-[#324158] border border-[#324158]/20">
                              <UserCheck size={10} className="text-[#324158] shrink-0" />
                              By {exam.createdByName}
                            </span>
                          )}
                          {exam.class && (
                            <span className="text-[10px] text-gray-500 bg-gray-50 border border-gray-200 px-1.5 py-0.5 rounded">
                              {exam.class}
                            </span>
                          )}
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize whitespace-nowrap shrink-0 ${statusColor(exam.status)}`}>
                            {exam.status}
                          </span>
                          {exam.settings?.resultsPublished && (
                            <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap shrink-0">
                              Results Live
                            </span>
                          )}
                          <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
                            exam.proctoring?.enabled
                              ? "text-green-600 bg-green-50"
                              : "text-gray-400 bg-gray-50"
                          }`}>
                            Proctoring {exam.proctoring?.enabled ? "On" : "Off"}
                          </span>
                        </div>
                      </div>
                      <div className="shrink-0 pt-0.5">
                        <ExamActionMenu
                          exam={exam}
                          onToggleStatus={handleToggleStatus}
                          onTogglePublishResults={handleTogglePublishResults}
                          onDelete={handleDelete}
                          onShare={handleShare}
                          onCopy={handleCopy}
                          onCopyPublic={handleCopyPublic}
                          onNotifyParents={(ex) => setSmsExam(ex)}
                          copied={copied === exam._id}
                          copiedPublic={copiedPublic === exam._id}
                        />
                      </div>
                    </div>

                    {/* Metrics Grid */}
                    <div className="grid grid-cols-2 gap-2 py-2 px-3 bg-gray-50/80 rounded-lg text-xs mt-3">
                      <div className="col-span-2 min-w-0">
                        <span className="text-gray-400 text-[10px] uppercase font-semibold block">Exam Details (Date &amp; Time)</span>
                        <span className="font-medium text-gray-700 break-words">{getExamScheduleDetails(exam)}</span>
                      </div>
                      <div>
                        <span className="text-gray-400 text-[10px] uppercase font-semibold block">Duration</span>
                        <span className="font-bold text-gray-800">{exam.duration}m</span>
                      </div>
                      <div>
                        <span className="text-gray-400 text-[10px] uppercase font-semibold block">Passing</span>
                        <span className="font-bold text-gray-800">{exam.passMarks ?? "—"} / {exam.totalMarks ?? "—"}</span>
                      </div>
                      <div className="col-span-2">
                        <span className="text-gray-400 text-[10px] uppercase font-semibold block">Created</span>
                        <span className="font-medium text-gray-700 text-[11px]">
                          {new Date(exam.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                        </span>
                      </div>
                    </div>

                    {/* Quick 1-Tap Action Links */}
                    <div className="flex items-center gap-2 mt-3 pt-2.5 border-t border-gray-100">
                      <button
                        type="button"
                        onClick={() => handleCopy(exam._id)}
                        className="flex-1 py-1.5 px-2 rounded-lg border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50 flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Link2 size={13} className="text-gray-400 shrink-0" />
                        <span className="truncate">{copied === exam._id ? "Copied!" : "Copy Link"}</span>
                      </button>
                      <Link
                        href={getExamEditUrl(exam)}
                        className="flex-1 py-1.5 px-2 rounded-lg border border-gray-200 text-xs font-medium text-gray-700 hover:bg-gray-50 flex items-center justify-center gap-1.5 transition-colors text-center"
                      >
                        <Pencil size={13} className="text-emerald-500 shrink-0" />
                        <span>Edit</span>
                      </Link>
                      <Link
                        href={`/admin/results?examId=${exam._id}`}
                        className="flex-1 py-1.5 px-2 rounded-lg bg-primary/5 border border-primary/20 text-xs font-medium text-primary hover:bg-primary/10 flex items-center justify-center gap-1.5 transition-colors text-center"
                      >
                        <BarChart2 size={13} className="text-primary shrink-0" />
                        <span>Results</span>
                      </Link>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Desktop View: Wide Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full min-w-[1060px] text-left">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50/50">
                    {["Exam Name", "Exam Details (Date & Time)", "Duration", "Passing", "Proctoring", "Status", "Created", "Actions"].map((h) => (
                      <th key={h} className="text-left text-xs font-semibold text-gray-400 uppercase tracking-wider px-4 sm:px-5 py-3 whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={8} className="text-center py-12 text-gray-400 text-sm">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 mb-1">
                            {search || filter !== "all" || sectionFilter !== "all" ? <Search size={22} /> : <FileText size={22} />}
                          </div>
                          <p className="font-semibold text-slate-700 text-sm">
                            {search || filter !== "all" || sectionFilter !== "all" ? "No exams match your filters" : "No exams found"}
                          </p>
                          <p className="text-xs text-gray-400 max-w-sm">
                            {search
                              ? `No exams found matching "${search}" with current filters.`
                              : sectionFilter !== "all"
                              ? "No exams found in this section."
                              : filter !== "all"
                              ? `No exams with status "${filter}".`
                              : "Create your first examination to get started."}
                          </p>
                          {(search || filter !== "all" || sectionFilter !== "all" || creatorFilter !== "all") && (
                            <button
                              type="button"
                              onClick={() => {
                                setSearch("")
                                setFilter("all")
                                setSectionFilter("all")
                                setCreatorFilter("all")
                              }}
                              className="mt-1 text-xs text-primary font-semibold hover:underline cursor-pointer"
                            >
                              Clear search & filters
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                  {filtered.map((exam) => (
                    <tr key={exam._id} className="border-b border-gray-50 hover:bg-gray-50/80 last:border-0 transition-colors">
                      <td className="px-4 sm:px-5 py-3.5 sm:py-4">
                        <p className="font-medium text-[#324158] text-sm line-clamp-1">{exam.title}</p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-semibold ${sectionBadgeClass(getExamSectionSource(exam))}`}>
                            {getExamSectionLabel(exam)}
                          </span>
                          {exam.createdByRole === "team_member" && exam.createdByName && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#eaf0f8] text-[#324158] border border-[#324158]/20 whitespace-nowrap">
                              <UserCheck size={10} className="text-[#324158] shrink-0" />
                              By {exam.createdByName}
                            </span>
                          )}
                          {exam.class && <span className="text-xs text-gray-400">{exam.class}</span>}
                        </div>
                      </td>
                      <td className="px-4 sm:px-5 py-3.5 sm:py-4 text-xs text-gray-600 min-w-[220px]">
                        <span className="leading-relaxed">{getExamScheduleDetails(exam)}</span>
                      </td>
                      <td className="px-4 sm:px-5 py-3.5 sm:py-4 text-sm text-gray-600 whitespace-nowrap">{exam.duration} mins</td>
                      <td className="px-4 sm:px-5 py-3.5 sm:py-4 text-sm text-gray-700 whitespace-nowrap font-semibold">
                        {exam.passMarks ?? "—"} / {exam.totalMarks ?? "—"}
                      </td>
                      <td className="px-4 sm:px-5 py-3.5 sm:py-4 whitespace-nowrap">
                        {exam.proctoring?.enabled ? (
                          <span className="text-xs text-green-600 bg-green-50 px-2 py-0.5 rounded-full font-medium whitespace-nowrap">On · {exam.proctoring.maxWarnings ?? 0}w</span>
                        ) : (
                          <span className="text-xs text-gray-400 bg-gray-50 px-2 py-0.5 rounded-full whitespace-nowrap">Off</span>
                        )}
                      </td>
                      <td className="px-4 sm:px-5 py-3.5 sm:py-4 whitespace-nowrap">
                        <div className="flex flex-nowrap items-center gap-1.5">
                          <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-medium capitalize whitespace-nowrap shrink-0 ${statusColor(exam.status)}`}>{exam.status}</span>
                          {exam.settings?.resultsPublished && (
                            <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap shrink-0">
                              Results Live
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 sm:px-5 py-3.5 sm:py-4 text-sm text-gray-500 whitespace-nowrap">
                        {new Date(exam.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                      </td>
                      <td className="px-4 sm:px-5 py-3.5 sm:py-4">
                        <ExamActionMenu
                          exam={exam}
                          onToggleStatus={handleToggleStatus}
                          onTogglePublishResults={handleTogglePublishResults}
                          onDelete={handleDelete}
                          onShare={handleShare}
                          onCopy={handleCopy}
                          onCopyPublic={handleCopyPublic}
                          onNotifyParents={(ex) => setSmsExam(ex)}
                          copied={copied === exam._id}
                          copiedPublic={copiedPublic === exam._id}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Delete All Exams Confirmation Modal */}
      {showDeleteAllModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !deletingAll && setShowDeleteAllModal(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                  <AlertTriangle size={20} />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Delete All Exams</h2>
                  <p className="text-xs text-slate-500">
                    This will permanently delete <strong>{exams.length}</strong> exam{exams.length === 1 ? "" : "s"}.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={deletingAll}
                onClick={() => setShowDeleteAllModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-40"
                aria-label="Close modal"
              >
                <X size={16} />
              </button>
            </div>

            <div className="rounded-xl bg-rose-50 border border-rose-200/80 p-3 text-xs text-rose-800 leading-relaxed">
              This action cannot be undone. Only exams inside your account scope will be deleted (student self-practice exams are not affected).
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700 block">
                Type <span className="font-bold text-rose-700">DELETE</span> to confirm
              </label>
              <input
                type="text"
                value={deleteAllConfirmText}
                onChange={(e) => setDeleteAllConfirmText(e.target.value)}
                placeholder="DELETE"
                disabled={deletingAll}
                autoFocus
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-400"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingAll}
                onClick={() => setShowDeleteAllModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingAll || deleteAllConfirmText.trim() !== "DELETE"}
                onClick={() => void handleDeleteAllExams()}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {deletingAll ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 size={14} />
                    <span>Delete All ({exams.length})</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
      <SendParentSmsModal exam={smsExam} onClose={() => setSmsExam(null)} />
    </div>
  )
}
