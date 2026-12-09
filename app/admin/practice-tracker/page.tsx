"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import Link from "next/link"
import {
  Sparkles,
  Search,
  X,
  Plus,
  Minus,
  Check,
  Loader2,
  Eye,
  Award,
  CheckCircle2,
  XCircle,
  Clock,
  FileText,
  BarChart2,
  Users,
  Edit3,
  Layers,
  MoreVertical,
  SlidersHorizontal,
} from "lucide-react"
import { toast } from "sonner"

interface StudentPracticeExamDetail {
  _id: string
  title: string
  examType: string
  subject: string
  class?: string
  duration: number
  totalMarks: number
  passMarks: number
  questionCount: number
  editCount: number
  aiRegeneratedEditCount: number
  quotaConsumed: number
  createdAt: string
  updatedAt: string
  attempt: {
    _id: string
    status: string
    score: number
    totalMarks: number
    percentage: number
    passed: boolean
    submittedAt?: string
  } | null
}

interface StudentPracticeRow {
  studentId: string
  name: string
  email: string
  rollNumber: string
  batch: string
  status: "active" | "deactivated"
  maxPracticeExams: number
  practiceExamsUsed: number
  remainingPracticeExams: number
  createdCount: number
  editedExamsCount: number
  totalEditsCount: number
  aiRegeneratedEditsCount: number
  quotaConsumed: number
  attemptedCount: number
  passedCount: number
  avgPercentage: number | null
  bestPercentage: number | null
  exams: StudentPracticeExamDetail[]
}

interface TrackerResponse {
  institute: {
    name: string
    code: string
    themeColor: string
    orgMaxExams: number
    orgTotalQuotaUsed: number
    orgExamsQuotaUsed: number
    studentPracticeQuotaUsed: number
    orgRemainingQuota: number
  }
  summary: {
    totalStudents: number
    activeCreators: number
    totalPracticeExamsCreated: number
    totalPracticeEdits: number
    totalAiRegenEdits: number
    totalQuotaConsumedByStudents: number
    overallAvgScore: number | null
  }
  students: StudentPracticeRow[]
}

interface PracticeActionMenuProps {
  isOpen: boolean
  onToggle: () => void
  onClose: () => void
  onView: () => void
  onEditQuota: () => void
}

function PracticeActionMenu({
  isOpen,
  onToggle,
  onClose,
  onView,
  onEditQuota,
}: PracticeActionMenuProps) {
  const [mounted, setMounted] = useState(false)
  const [menuPos, setMenuPos] = useState<{
    top?: number
    bottom?: number
    left: number
  } | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setMounted(true)
  }, [])

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return
    const rect = triggerRef.current.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) {
      setMenuPos(null)
      return
    }
    const viewportHeight = window.innerHeight
    const viewportWidth = window.innerWidth
    if (rect.bottom < 0 || rect.top > viewportHeight) {
      onClose()
      return
    }
    const menuWidth = 176
    let left = rect.right - menuWidth
    if (left < 8) left = 8
    if (left + menuWidth > viewportWidth - 8) {
      left = Math.max(8, viewportWidth - menuWidth - 8)
    }
    const spaceBelow = viewportHeight - rect.bottom
    const spaceAbove = rect.top
    if (spaceBelow < 110 && spaceAbove > spaceBelow) {
      setMenuPos({ bottom: viewportHeight - rect.top + 6, left })
    } else {
      setMenuPos({ top: rect.bottom + 6, left })
    }
  }, [onClose])

  useEffect(() => {
    if (!isOpen) {
      setMenuPos(null)
      return
    }
    updatePosition()

    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        menuRef.current &&
        !menuRef.current.contains(target)
      ) {
        onClose()
      }
    }
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("mousedown", handleOutside)
    window.addEventListener("touchstart", handleOutside, { passive: true })
    window.addEventListener("scroll", onClose, true)
    window.addEventListener("resize", updatePosition)
    window.addEventListener("keydown", handleEsc)
    return () => {
      window.removeEventListener("mousedown", handleOutside)
      window.removeEventListener("touchstart", handleOutside)
      window.removeEventListener("scroll", onClose, true)
      window.removeEventListener("resize", updatePosition)
      window.removeEventListener("keydown", handleEsc)
    }
  }, [isOpen, updatePosition, onClose])

  return (
    <div className="inline-flex justify-end">
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          onToggle()
        }}
        className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 flex items-center justify-center transition-colors cursor-pointer"
        aria-label="More options"
        aria-expanded={isOpen}
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      {mounted &&
        isOpen &&
        menuPos &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: "fixed",
              top: menuPos.top,
              bottom: menuPos.bottom,
              left: menuPos.left,
            }}
            className="z-[9999] w-44 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl space-y-0.5"
            role="menu"
          >
            <button
              type="button"
              onClick={() => {
                onClose()
                onView()
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[#324158] hover:bg-[#eaf0f8]/70 transition-colors cursor-pointer"
              role="menuitem"
            >
              <Eye className="w-3.5 h-3.5 text-[#324158]" />
              <span>View Details</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose()
                onEditQuota()
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[#324158] hover:bg-[#eaf0f8]/70 transition-colors cursor-pointer"
              role="menuitem"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#324158]" />
              <span>Edit Quota</span>
            </button>
          </div>,
          document.body
        )}
    </div>
  )
}

export default function AdminPracticeTrackerPage() {
  const [data, setData] = useState<TrackerResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState("")
  const [search, setSearch] = useState("")
  const [filterTab, setFilterTab] = useState<"all" | "created" | "edited" | "exhausted">("all")
  const [activeMenuKey, setActiveMenuKey] = useState<string | null>(null)
  const [selectedStudent, setSelectedStudent] = useState<StudentPracticeRow | null>(null)
  const [editingQuotaStudent, setEditingQuotaStudent] = useState<StudentPracticeRow | null>(null)
  const [modalQuotaValue, setModalQuotaValue] = useState<number>(5)
  const [savingQuota, setSavingQuota] = useState(false)

  const closeMenu = useCallback(() => setActiveMenuKey(null), [])

  const loadData = useCallback(() => {
    setLoading(true)
    fetch("/api/admin/practice-tracker", { credentials: "include" })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}))
        if (!res.ok) {
          throw new Error(json.error || "Failed to load student practice analytics.")
        }
        return json as TrackerResponse
      })
      .then((json) => {
        setData(json)
        setSelectedStudent((prev) =>
          prev ? json.students.find((s) => s.studentId === prev.studentId) || null : null
        )
        setErrorMsg("")
      })
      .catch((err) => {
        setErrorMsg(err?.message || "Access restricted.")
      })
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  const filteredStudents = useMemo(() => {
    if (!data) return []
    const q = search.trim().toLowerCase()
    return data.students.filter((s) => {
      if (filterTab === "created" && s.createdCount === 0) return false
      if (filterTab === "edited" && s.totalEditsCount === 0) return false
      if (filterTab === "exhausted" && s.remainingPracticeExams > 0) return false
      if (q) {
        const hay = `${s.name} ${s.email} ${s.rollNumber} ${s.batch}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [data, search, filterTab])

  const openEditQuotaModal = (stu: StudentPracticeRow) => {
    setEditingQuotaStudent(stu)
    setModalQuotaValue(stu.maxPracticeExams)
  }

  const handleSaveQuota = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingQuotaStudent) return
    const safeMax = Math.max(0, Math.min(1000, Math.floor(Number(modalQuotaValue) || 0)))
    setSavingQuota(true)
    try {
      const res = await fetch("/api/admin/practice-tracker", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          studentId: editingQuotaStudent.studentId,
          maxPracticeExams: safeMax,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json.error || "Failed to update student quota")
      }

      setData((prev) => {
        if (!prev) return prev
        return {
          ...prev,
          students: prev.students.map((row) =>
            row.studentId === editingQuotaStudent.studentId
              ? {
                  ...row,
                  maxPracticeExams: json.maxPracticeExams,
                  remainingPracticeExams: json.remainingPracticeExams,
                }
              : row
          ),
        }
      })
      toast.success(`Updated ${editingQuotaStudent.name}'s practice quota to ${json.maxPracticeExams}`)
      setEditingQuotaStudent(null)
    } catch (err: any) {
      toast.error(err?.message || "Failed to update quota")
    } finally {
      setSavingQuota(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-8">
        <div className="flex items-center gap-3 text-[#324158]">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span className="text-sm font-medium">Loading Student Practice Tracker...</span>
        </div>
      </div>
    )
  }

  if (errorMsg || !data) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-8 text-center">
        <div className="max-w-md bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-3">
          <h2 className="text-lg font-bold text-[#324158]">Student Practice Unavailable</h2>
          <p className="text-xs sm:text-sm text-slate-500">{errorMsg || "Unable to load data."}</p>
          <Link
            href="/admin"
            className="inline-block px-5 py-2 rounded-xl bg-[#324158] text-white text-xs font-semibold"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>
    )
  }

  const { institute, summary } = data
  const themeColor = institute.themeColor || "#324158"

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#324158] tracking-tight">
            Student Practice &amp; Quotas
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Track self-practice exams created &amp; edited by aspirants, view scores, and adjust individual quotas. Student practice creations &amp; AI-regenerated edits count toward your organization&apos;s exam quota.
          </p>
        </div>

        {/* Organization Pool Summary Pill */}
        <div className="bg-white rounded-2xl border border-slate-200/90 px-4 py-3 shadow-2xs flex flex-wrap items-center gap-4 shrink-0">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
              Organization Quota Pool
            </span>
            <span className="text-sm sm:text-base font-extrabold text-[#324158]">
              {institute.orgTotalQuotaUsed} / {institute.orgMaxExams} used
            </span>
          </div>
          <div className="h-7 w-px bg-slate-200 hidden sm:block" />
          <div className="text-xs space-y-0.5">
            <p className="text-slate-600">
              Org Exams: <strong className="text-[#324158]">{institute.orgExamsQuotaUsed}</strong>
            </p>
            <p className="text-slate-600">
              Student Practice: <strong className="text-[#324158]">{institute.studentPracticeQuotaUsed}</strong>
            </p>
          </div>
        </div>
      </div>

      {/* 4 KPI Cards (Unified Core #324158 Icon Styling) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Active Creators
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#eaf0f8] border border-[#cbd5e1]/60 text-[#324158] flex items-center justify-center shrink-0">
              <Users size={17} />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-extrabold text-[#324158]">
            {summary.activeCreators}
            <span className="text-xs font-semibold text-slate-400 ml-1">/ {summary.totalStudents}</span>
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Students who generated practice tests</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Practice Created
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#eaf0f8] border border-[#cbd5e1]/60 text-[#324158] flex items-center justify-center shrink-0">
              <Sparkles size={17} />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-extrabold text-[#324158]">
            {summary.totalPracticeExamsCreated}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {summary.totalPracticeEdits} edits ({summary.totalAiRegenEdits} AI regen)
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Student Quota Used
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#eaf0f8] border border-[#cbd5e1]/60 text-[#324158] flex items-center justify-center shrink-0">
              <Layers size={17} />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-extrabold text-[#324158]">
            {summary.totalQuotaConsumedByStudents}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {institute.orgRemainingQuota} org quota slot(s) remaining
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Avg Practice Score
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#eaf0f8] border border-[#cbd5e1]/60 text-[#324158] flex items-center justify-center shrink-0">
              <Award size={17} />
            </div>
          </div>
          <p className="text-xl sm:text-2xl font-extrabold text-[#324158]">
            {summary.overallAvgScore !== null ? `${summary.overallAvgScore}%` : "—"}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Across submitted self-practice tests</p>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: "all", label: "All Students" },
            { id: "created", label: "Created Practice Exams" },
            { id: "edited", label: "Edited Exams" },
            { id: "exhausted", label: "Quota Full (0 Left)" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterTab(tab.id as any)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                filterTab === tab.id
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
            placeholder="Search student, roll no, batch..."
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

      {/* Table (Desktop) & Cards (Mobile) */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
        {filteredStudents.length === 0 ? (
          <div className="py-14 text-center space-y-2 px-4">
            <Sparkles className="w-9 h-9 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">No students match your criteria</p>
            <p className="text-xs text-slate-400">
              Add aspirants from the Aspirants section or adjust filters above.
            </p>
          </div>
        ) : (
          <>
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="px-5 py-3.5">Student</th>
                    <th className="px-5 py-3.5 text-center">Created</th>
                    <th className="px-5 py-3.5 text-center">Edited</th>
                    <th className="px-5 py-3.5">Marks / Avg Score</th>
                    <th className="px-5 py-3.5">Quota Used / Left</th>
                    <th className="px-5 py-3.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredStudents.map((stu) => {
                    const menuKey = `desktop-${stu.studentId}`
                    return (
                      <tr key={stu.studentId} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            <div
                              className="w-8 h-8 rounded-full text-white flex items-center justify-center text-xs font-bold shrink-0"
                              style={{ backgroundColor: themeColor }}
                            >
                              {stu.name?.charAt(0).toUpperCase() || "S"}
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-[#324158] truncate">{stu.name}</p>
                              <p className="text-[11px] text-slate-400 truncate">
                                {stu.rollNumber ? `Roll: ${stu.rollNumber} · ` : ""}
                                {stu.email}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="px-5 py-4 text-center">
                          <span className="font-bold text-[#324158]">{stu.createdCount}</span>
                        </td>

                        <td className="px-5 py-4 text-center">
                          <div className="space-y-0.5">
                            <span className="font-bold text-[#324158]">{stu.totalEditsCount}</span>
                            {stu.aiRegeneratedEditsCount > 0 && (
                              <span className="block text-[10px] font-semibold text-amber-700">
                                {stu.aiRegeneratedEditsCount} AI regen
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-5 py-4">
                          {stu.avgPercentage !== null ? (
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-[#324158]">{stu.avgPercentage}% avg</span>
                                <span className="text-[11px] text-slate-500">
                                  ({stu.passedCount}/{stu.attemptedCount} passed)
                                </span>
                              </div>
                              {stu.bestPercentage !== null && (
                                <p className="text-[10px] text-emerald-700 font-semibold">
                                  Best: {stu.bestPercentage}%
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">
                              {stu.createdCount > 0 ? "Not attempted yet" : "—"}
                            </span>
                          )}
                        </td>

                        <td className="px-5 py-4">
                          <div className="space-y-1">
                            <span className="text-xs font-bold text-[#324158]">
                              {stu.practiceExamsUsed} / {stu.maxPracticeExams} used
                            </span>
                            <div>
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  stu.remainingPracticeExams > 0
                                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                    : "bg-red-50 text-red-600 border border-red-200"
                                }`}
                              >
                                {stu.remainingPracticeExams} left
                              </span>
                            </div>
                          </div>
                        </td>

                        <td className="px-5 py-4 text-right">
                          <PracticeActionMenu
                            isOpen={activeMenuKey === menuKey}
                            onToggle={() =>
                              setActiveMenuKey(activeMenuKey === menuKey ? null : menuKey)
                            }
                            onClose={closeMenu}
                            onView={() => setSelectedStudent(stu)}
                            onEditQuota={() => openEditQuotaModal(stu)}
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="lg:hidden divide-y divide-slate-100">
              {filteredStudents.map((stu) => {
                const menuKey = `mobile-${stu.studentId}`
                return (
                  <div key={stu.studentId} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-[#324158]">{stu.name}</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {stu.rollNumber ? `Roll: ${stu.rollNumber} · ` : ""}
                          {stu.email}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            stu.remainingPracticeExams > 0
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-red-50 text-red-600 border border-red-200"
                          }`}
                        >
                          {stu.remainingPracticeExams} left
                        </span>
                        <PracticeActionMenu
                          isOpen={activeMenuKey === menuKey}
                          onToggle={() =>
                            setActiveMenuKey(activeMenuKey === menuKey ? null : menuKey)
                          }
                          onClose={closeMenu}
                          onView={() => setSelectedStudent(stu)}
                          onEditQuota={() => openEditQuotaModal(stu)}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 p-2.5 bg-slate-50 rounded-xl text-center text-xs">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-400 block">Created</span>
                        <span className="font-bold text-[#324158]">{stu.createdCount}</span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-400 block">Edited</span>
                        <span className="font-bold text-[#324158]">{stu.totalEditsCount}</span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-400 block">Avg Marks</span>
                        <span className="font-bold text-[#324158]">
                          {stu.avgPercentage !== null ? `${stu.avgPercentage}%` : "—"}
                        </span>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>

      {/* Edit Quota Modal (Increase / Decrease) */}
      {editingQuotaStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-2xs">
          <form
            onSubmit={handleSaveQuota}
            className="w-full max-w-md bg-white rounded-3xl border border-slate-200 p-6 shadow-2xl space-y-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#324158]">
                  Edit Practice Exam Quota
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editingQuotaStudent.name} ({editingQuotaStudent.email})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingQuotaStudent(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-[#eaf0f8]/60 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-600">Already Used</span>
                <span className="font-bold text-[#324158]">
                  {editingQuotaStudent.practiceExamsUsed} exam(s)
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Allowed Practice Entrance Exams
                </label>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setModalQuotaValue((v) => Math.max(0, v - 1))}
                    className="w-10 h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center text-[#324158] cursor-pointer"
                    title="Decrease by 1"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={modalQuotaValue}
                    onChange={(e) =>
                      setModalQuotaValue(Math.max(0, Math.min(1000, Math.floor(Number(e.target.value) || 0))))
                    }
                    className="flex-1 text-center rounded-xl border border-slate-200 bg-white py-2 text-base font-bold text-[#324158] outline-none focus:border-[#324158]"
                  />
                  <button
                    type="button"
                    onClick={() => setModalQuotaValue((v) => Math.min(1000, v + 1))}
                    className="w-10 h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center text-[#324158] cursor-pointer"
                    title="Increase by 1"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-200/80">
                <span className="font-semibold text-slate-600">Remaining After Save</span>
                <span className="font-bold text-[#324158]">
                  {Math.max(0, modalQuotaValue - editingQuotaStudent.practiceExamsUsed)} left
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEditingQuotaStudent(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingQuota}
                style={{ backgroundColor: themeColor }}
                className="px-5 py-2.5 rounded-xl text-white text-xs font-bold shadow-xs hover:opacity-90 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {savingQuota ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>Save Quota</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Student Exams & Scores Modal */}
      {selectedStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/45 backdrop-blur-2xs">
          <div className="w-full max-w-3xl bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#324158]">
                  {selectedStudent.name} — Practice Exams &amp; Scores
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Created: <strong>{selectedStudent.createdCount}</strong> · Total Edits:{" "}
                  <strong>{selectedStudent.totalEditsCount}</strong> ({selectedStudent.aiRegeneratedEditsCount} AI regen) · Quota:{" "}
                  <strong>
                    {selectedStudent.practiceExamsUsed} / {selectedStudent.maxPracticeExams} used
                  </strong>{" "}
                  ({selectedStudent.remainingPracticeExams} left)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStudent(null)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-3 flex-1 bg-slate-50/40">
              {selectedStudent.exams.length === 0 ? (
                <div className="py-10 text-center space-y-2 bg-white rounded-2xl border border-slate-200">
                  <FileText className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-semibold text-slate-700">
                    This student has not created any self-practice exams yet.
                  </p>
                </div>
              ) : (
                selectedStudent.exams.map((ex) => (
                  <div
                    key={ex._id}
                    className="bg-white rounded-2xl border border-slate-200/90 p-4 space-y-3 shadow-2xs"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#eaf0f8] text-[#324158]">
                            {ex.examType}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700">
                            Quota Units: {ex.quotaConsumed}
                          </span>
                          {ex.editCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 inline-flex items-center gap-1">
                              <Edit3 className="w-3 h-3" />
                              Edited {ex.editCount}x ({ex.aiRegeneratedEditCount} AI regen)
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm sm:text-base font-bold text-[#324158]">{ex.title}</h3>
                        <p className="text-xs text-slate-500">
                          {ex.subject} · {ex.questionCount} Qs · {ex.totalMarks} Marks ·{" "}
                          <Clock className="w-3 h-3 inline" /> {ex.duration}m · Created{" "}
                          {new Date(ex.createdAt).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </p>
                      </div>

                      <div className="shrink-0 text-right">
                        {ex.attempt ? (
                          ex.attempt.status === "in-progress" ? (
                            <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                              In Progress
                            </span>
                          ) : (
                            <div className="space-y-1">
                              <div
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${
                                  ex.attempt.passed
                                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                    : "bg-red-50 text-red-600 border border-red-200"
                                }`}
                              >
                                {ex.attempt.passed ? (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                ) : (
                                  <XCircle className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {ex.attempt.score} / {ex.attempt.totalMarks} ({ex.attempt.percentage}%)
                                </span>
                              </div>
                              <div>
                                <Link
                                  href={`/exam/${ex._id}/result/analytics?attemptId=${ex.attempt._id}`}
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#324158] hover:underline"
                                >
                                  <BarChart2 className="w-3 h-3" /> Open Full Analytics
                                </Link>
                              </div>
                            </div>
                          )
                        ) : (
                          <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-500">
                            Not Attempted
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
