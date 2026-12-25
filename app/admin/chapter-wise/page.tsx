"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  BookOpen,
  CheckCircle2,
  Eye,
  Layers,
  Loader2,
  Search,
  Upload,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { Toaster } from "@/components/ui/toaster"
import {
  CHAPTERS_DATABASE,
  EXAM_TARGETS,
  type Chapter,
  type CompetitiveSubject,
  type ExamTarget,
} from "@/lib/curriculumData"

interface ChapterCountEntry {
  total: number
  practiceCount?: number
  pyqCount?: number
  byExam?: Record<string, number>
}

const ALL_SUBJECTS: CompetitiveSubject[] = ["Physics", "Chemistry", "Mathematics", "Biology"]

const getExamTitle = (id: string) =>
  EXAM_TARGETS.find((e) => e.id === id)?.title || id.replace(/_/g, " ")

export default function SuperAdminChapterWisePage() {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [chapterCounts, setChapterCounts] = useState<Record<string, ChapterCountEntry>>({})

  const [selectedExam, setSelectedExam] = useState<string>("all")
  const [selectedSubject, setSelectedSubject] = useState<CompetitiveSubject>("Physics")
  const [selectedClass, setSelectedClass] = useState<"" | "11" | "12">("")
  const [coverageFilter, setCoverageFilter] = useState<"all" | "with_qs" | "empty">("all")
  const [searchQuery, setSearchQuery] = useState("")

  const loadCounts = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch("/api/admin/question-bank?page=1&limit=10", {
        credentials: "include",
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to load chapter stats")
      setChapterCounts(data?.stats?.chapterCounts || {})
    } catch (err: any) {
      toast.error(err?.message || "Failed to load chapter stats")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadCounts()
  }, [loadCounts])

  const availableSubjects = useMemo<CompetitiveSubject[]>(() => {
    if (selectedExam === "all") return ALL_SUBJECTS
    const meta = EXAM_TARGETS.find((e) => e.id === selectedExam)
    return meta?.subjects?.length ? meta.subjects : ALL_SUBJECTS
  }, [selectedExam])

  useEffect(() => {
    if (!availableSubjects.includes(selectedSubject)) {
      setSelectedSubject(availableSubjects[0] || "Physics")
    }
  }, [availableSubjects, selectedSubject])

  const getCountForChapter = useCallback(
    (ch: Chapter) => {
      const entry = chapterCounts[ch.name]
      if (!entry) return { total: 0, practiceCount: 0, pyqCount: 0 }
      if (selectedExam !== "all") {
        const exCnt = Number(entry.byExam?.[selectedExam] || 0)
        return {
          total: exCnt,
          practiceCount: Number(entry.practiceCount || 0),
          pyqCount: Number(entry.pyqCount || 0),
        }
      }
      return {
        total: Number(entry.total || 0),
        practiceCount: Number(entry.practiceCount || 0),
        pyqCount: Number(entry.pyqCount || 0),
      }
    },
    [chapterCounts, selectedExam]
  )

  const filteredChapters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return CHAPTERS_DATABASE.filter((ch) => {
      if (ch.subject !== selectedSubject) return false
      if (selectedExam !== "all" && !ch.exams.includes(selectedExam as ExamTarget)) return false
      if (selectedClass && ch.grade !== selectedClass) return false
      if (q && !ch.name.toLowerCase().includes(q) && !(ch.part || "").toLowerCase().includes(q)) {
        return false
      }
      const { total } = getCountForChapter(ch)
      if (coverageFilter === "with_qs" && total === 0) return false
      if (coverageFilter === "empty" && total > 0) return false
      return true
    })
  }, [selectedSubject, selectedExam, selectedClass, searchQuery, coverageFilter, getCountForChapter])

  const class11Chapters = useMemo(
    () => filteredChapters.filter((ch) => ch.grade === "11"),
    [filteredChapters]
  )
  const class12Chapters = useMemo(
    () => filteredChapters.filter((ch) => ch.grade === "12"),
    [filteredChapters]
  )

  const summary = useMemo(() => {
    let covered = 0
    let totalQs = 0
    for (const ch of filteredChapters) {
      const { total } = getCountForChapter(ch)
      if (total > 0) covered += 1
      totalQs += total
    }
    return {
      listed: filteredChapters.length,
      covered,
      totalQs,
    }
  }, [filteredChapters, getCountForChapter])

  const openChapterUpload = (ch: Chapter) => {
    const params = new URLSearchParams()
    params.set("scope", "subject_wise")
    params.set("subject", ch.subject)
    params.set("classLevel", ch.grade)
    params.set("chapter", ch.name)
    params.set("isPYQ", "0")
    params.set("upload", "1")
    const targetExam =
      selectedExam !== "all" && ch.exams.includes(selectedExam as ExamTarget)
        ? selectedExam
        : ch.exams[0] || "NEET"
    params.set("exam", targetExam)
    router.push(`/admin/question-bank?${params.toString()}`)
  }

  const renderChapterGrid = (chapters: Chapter[], gradeLabel: string) => {
    if (chapters.length === 0) return null
    return (
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-[#2D3A4A] text-white text-xs font-bold">
              {gradeLabel}
            </span>
            <span className="text-xs font-medium text-slate-500">
              {chapters.length} chapter{chapters.length === 1 ? "" : "s"}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {chapters.map((ch, idx) => {
            const { total, practiceCount, pyqCount } = getCountForChapter(ch)
            const viewParams = new URLSearchParams()
            viewParams.set("subject", ch.subject)
            viewParams.set("chapter", ch.name)

            return (
              <div
                key={ch.id}
                onClick={() => openChapterUpload(ch)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault()
                    openChapterUpload(ch)
                  }
                }}
                className="group bg-white rounded-2xl border border-slate-200/90 hover:border-[#2D3A4A] p-4 shadow-xs hover:shadow-sm transition-all cursor-pointer flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-bold text-slate-400">#{idx + 1}</span>
                      <span className="px-2 py-0.5 rounded bg-[#eaf0f8] text-[#324158] text-[10px] font-bold">
                        Cl. {ch.grade}
                      </span>
                      {ch.part && (
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                          {ch.part}
                        </span>
                      )}
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold shrink-0 ${
                        total > 0
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {total} Q
                    </span>
                  </div>

                  <h3 className="text-sm font-bold text-slate-900 leading-snug group-hover:text-[#2D3A4A]">
                    {ch.name}
                  </h3>

                  <div className="flex flex-wrap gap-1">
                    {ch.exams.map((ex) => (
                      <span
                        key={ex}
                        className="px-1.5 py-0.5 rounded bg-slate-50 border border-slate-200/80 text-[10px] font-medium text-slate-600"
                      >
                        {getExamTitle(ex)}
                      </span>
                    ))}
                  </div>

                  {selectedExam === "all" && total > 0 && (
                    <p className="text-[10px] text-slate-500">
                      {practiceCount} Chapter Practice · {pyqCount} PYQ
                    </p>
                  )}
                </div>

                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-400">
                    {total > 0 ? `${total} Q ready` : "No Qs uploaded"}
                  </span>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {total > 0 && (
                      <Link
                        href={`/admin/question-bank?${viewParams.toString()}`}
                        onClick={(e) => e.stopPropagation()}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Eye size={11} /> View
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        openChapterUpload(ch)
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#2D3A4A] hover:bg-[#1E293B] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Upload size={11} /> Upload
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </section>
    )
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <Toaster />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900">
            Chapter-Wise Question Bank
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Exact Class 11 &amp; 12 chapters shown to Organizations — click any chapter card to upload or browse its questions.
          </p>
        </div>

        <div className="flex flex-nowrap items-center gap-2 shrink-0">
          <Link
            href="/admin/question-bank?scope=subject_wise&isPYQ=0&upload=1"
            className="rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white bg-[#2D3A4A] hover:bg-[#1E293B] shadow-xs transition-all inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Upload size={13} />
            <span>Upload Chapter PDF</span>
          </Link>
        </div>
      </div>

      {/* 3 Clean Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              {selectedSubject} Chapters
            </span>
            <Layers size={16} className="text-[#324158]" />
          </div>
          <p className="text-2xl font-bold text-[#324158] mt-2">{summary.listed}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Synced with Organization syllabus</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Chapters Covered
            </span>
            <CheckCircle2 size={16} className="text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">
            {summary.covered} <span className="text-sm font-semibold text-slate-400">/ {summary.listed}</span>
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Chapters ready for chapter-wise tests</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Questions in Shown Chapters
            </span>
            <BookOpen size={16} className="text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">{summary.totalQs.toLocaleString()}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Available in Organization Question Bank</p>
        </div>
      </div>

      {/* Exam & Subject Selector + Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-xs space-y-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedExam("all")}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
              selectedExam === "all"
                ? "bg-[#2D3A4A] text-white border-[#2D3A4A]"
                : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
            }`}
          >
            All Exams
          </button>
          {EXAM_TARGETS.map((ex) => (
            <button
              key={ex.id}
              type="button"
              onClick={() => setSelectedExam(ex.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                selectedExam === ex.id
                  ? "bg-[#2D3A4A] text-white border-[#2D3A4A]"
                  : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
              }`}
            >
              {ex.title}
            </button>
          ))}
        </div>

        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-2.5 border-t border-slate-100">
          <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 xl:pb-0">
            {availableSubjects.map((sub) => (
              <button
                key={sub}
                type="button"
                onClick={() => setSelectedSubject(sub)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  selectedSubject === sub
                    ? "bg-[#eaf0f8] text-[#2D3A4A] border-[#324158]"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                {sub}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
            <div className="relative min-w-[210px] flex-1 sm:w-56">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search chapter name..."
                className="w-full h-9 pl-8 pr-8 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#2D3A4A]/20"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value as "" | "11" | "12")}
              className="h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 shrink-0"
            >
              <option value="">All Classes</option>
              <option value="11">Class 11</option>
              <option value="12">Class 12</option>
            </select>

            <select
              value={coverageFilter}
              onChange={(e) => setCoverageFilter(e.target.value as "all" | "with_qs" | "empty")}
              className="h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 shrink-0"
            >
              <option value="all">All Chapters</option>
              <option value="with_qs">Has Questions</option>
              <option value="empty">Empty (0 Q)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Chapters Content */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 flex items-center justify-center gap-2 text-xs font-medium text-slate-500">
          <Loader2 size={16} className="animate-spin" /> Loading Chapters &amp; Counts...
        </div>
      ) : filteredChapters.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">
          No chapters match your current filter.
        </div>
      ) : (
        <div className="space-y-6">
          {renderChapterGrid(class11Chapters, "Class 11")}
          {renderChapterGrid(class12Chapters, "Class 12")}
        </div>
      )}
    </div>
  )
}

