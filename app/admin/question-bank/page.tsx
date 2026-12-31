"use client"

import { Suspense, useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import {
  BookOpen,
  Plus,
  Search,
  Filter,
  ChevronDown,
  X,
  Loader2,
  Trash2,
  Edit3,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Check,
} from "lucide-react"
import { toast } from "sonner"
import { Toaster } from "@/components/ui/toaster"
import { CHAPTERS_DATABASE, EXAM_TARGETS, type CompetitiveSubject } from "@/lib/curriculumData"
import { PYQ_YEAR_OPTIONS } from "@/lib/pyqYears"
import { isBankOptionMarkedCorrect } from "@/lib/questionBankClientUtils"
import { MathRenderer } from "@/components/exam/MathRenderer"
import { QuestionDiagram } from "@/components/exam/QuestionDiagram"
import {
  type BankQuestionRow,
  QuestionBankQuestionEditorModal,
  SUBJECT_OPTIONS,
  normalizeQuestionBeforeSave,
} from "@/components/admin/QuestionBankQuestionEditorModal"
import {
  QuestionBankUploadModal,
  type UploadModalSavedMeta,
} from "@/components/admin/QuestionBankUploadModal"

function SuperAdminQuestionBankInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const initialExamParam = searchParams.get("exam") || ""
  const initialYearParam = searchParams.get("pyqYear") || ""
  const initialPaperParam = searchParams.get("pyqReference") || ""
  const initialSubjectParam = searchParams.get("subject") || ""
  const initialClassParam = searchParams.get("classLevel") || ""
  const initialChapterParam = searchParams.get("chapter") || ""
  const initialScopeParam = searchParams.get("scope") || ""
  const initialIsPyqParam = searchParams.get("isPYQ") || ""
  const initialOpenUpload = searchParams.get("upload") === "1"

  const resolvedInitialSubject: CompetitiveSubject = SUBJECT_OPTIONS.includes(
    initialSubjectParam as CompetitiveSubject
  )
    ? (initialSubjectParam as CompetitiveSubject)
    : "Physics"
  const matchedInitialChapter = useMemo(
    () =>
      initialChapterParam
        ? CHAPTERS_DATABASE.find(
            (c) =>
              c.name === initialChapterParam &&
              (!initialSubjectParam || c.subject === resolvedInitialSubject)
          )
        : undefined,
    [initialChapterParam, initialSubjectParam, resolvedInitialSubject]
  )

  const [items, setItems] = useState<BankQuestionRow[]>([])
  const [loading, setLoading] = useState(true)
  const [stats, setStats] = useState<{
    totalAll: number
    pyqTotal: number
    practiceTotal: number
    legacyHfCount?: number
    bySubject: Record<string, number>
    byExam: Record<string, number>
    byYear: Array<{ year: number; count: number }>
    uploadedPapers?: Array<{
      pyqReference: string
      pyqYear: number | null
      count: number
      subjects: string[]
      examTargets: string[]
      sourceFile?: string
    }>
  }>({
    totalAll: 0,
    pyqTotal: 0,
    practiceTotal: 0,
    legacyHfCount: 0,
    bySubject: {},
    byExam: {},
    byYear: [],
    uploadedPapers: [],
  })
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 })

  // Filters
  const [search, setSearch] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [examFilter, setExamFilter] = useState(initialExamParam)
  const [subjectFilter, setSubjectFilter] = useState(
    SUBJECT_OPTIONS.includes(initialSubjectParam as CompetitiveSubject) ? initialSubjectParam : ""
  )
  const [classFilter, setClassFilter] = useState(
    initialClassParam === "11" || initialClassParam === "12" ? initialClassParam : ""
  )
  const [chapterFilter, setChapterFilter] = useState(initialChapterParam)
  const [yearFilter, setYearFilter] = useState(initialYearParam)
  const [paperRefFilter, setPaperRefFilter] = useState(initialPaperParam)
  const [sourceFilter, setSourceFilter] = useState<"all" | "pyq" | "practice">("all")
  const [difficultyFilter, setDifficultyFilter] = useState("")
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [deletingIds, setDeletingIds] = useState(false)
  const [purgingLegacyHf, setPurgingLegacyHf] = useState(false)

  // Upload / Parse Modal (opened via ?upload=1 from Chapter-Wise Bank)
  const [showImportModal, setShowImportModal] = useState(initialOpenUpload)
  const [importExamTargets, setImportExamTargets] = useState<string[]>(
    matchedInitialChapter?.exams?.length
      ? [...matchedInitialChapter.exams]
      : initialExamParam
        ? [initialExamParam]
        : ["MHT_CET"]
  )
  const [uploadScope, setUploadScope] = useState<"subject_wise" | "full_set">(
    initialScopeParam === "subject_wise" || Boolean(initialChapterParam) ? "subject_wise" : "full_set"
  )
  const [importSubject, setImportSubject] = useState<CompetitiveSubject>(resolvedInitialSubject)
  const [importClassLevel, setImportClassLevel] = useState<"" | "11" | "12">(
    initialClassParam === "11" || initialClassParam === "12"
      ? initialClassParam
      : matchedInitialChapter?.grade || ""
  )
  const [importChapter, setImportChapter] = useState(initialChapterParam)
  const [importIsPYQ, setImportIsPYQ] = useState(initialIsPyqParam !== "0")

  // Add / Edit DB Modal
  const [modalQuestion, setModalQuestion] = useState<BankQuestionRow | null>(null)
  const [modalMode, setModalMode] = useState<"add" | "edit">("add")
  const [savingModal, setSavingModal] = useState(false)

  useEffect(() => {
    setExamFilter(initialExamParam)
    setYearFilter(initialYearParam)
    setPaperRefFilter(initialPaperParam)
    if (SUBJECT_OPTIONS.includes(initialSubjectParam as CompetitiveSubject)) {
      setSubjectFilter(initialSubjectParam)
      setImportSubject(initialSubjectParam as CompetitiveSubject)
    } else if (!initialOpenUpload) {
      setSubjectFilter("")
    }
    if (initialClassParam === "11" || initialClassParam === "12") {
      setClassFilter(initialClassParam)
      setImportClassLevel(initialClassParam)
    } else if (!initialOpenUpload) {
      setClassFilter("")
    }
    setChapterFilter(initialChapterParam)
    if (initialChapterParam) {
      setUploadScope("subject_wise")
      setImportChapter(initialChapterParam)
      const chObj = CHAPTERS_DATABASE.find(
        (c) => c.name === initialChapterParam && (!initialSubjectParam || c.subject === initialSubjectParam)
      )
      if (chObj?.exams?.length) {
        setImportExamTargets([...chObj.exams])
      } else if (initialExamParam) {
        setImportExamTargets([initialExamParam])
      }
      if (!initialClassParam && chObj?.grade) {
        setImportClassLevel(chObj.grade)
      }
    }
    if (initialScopeParam === "subject_wise") {
      setUploadScope("subject_wise")
    }
    if (initialIsPyqParam === "0") {
      setImportIsPYQ(false)
    } else if (initialIsPyqParam === "1") {
      setImportIsPYQ(true)
    }
    if (initialOpenUpload) setShowImportModal(true)
  }, [
    initialExamParam,
    initialYearParam,
    initialPaperParam,
    initialSubjectParam,
    initialClassParam,
    initialChapterParam,
    initialScopeParam,
    initialIsPyqParam,
    initialOpenUpload,
  ])

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 280)
    return () => clearTimeout(t)
  }, [search])

  const loadBank = useCallback(
    async (pageOverride?: number) => {
      setLoading(true)
      try {
        const params = new URLSearchParams()
        params.set("page", String(pageOverride ?? pagination.page))
        params.set("limit", "25")
        if (debouncedSearch) params.set("search", debouncedSearch)
        if (examFilter) params.set("exam", examFilter)
        if (subjectFilter) params.set("subject", subjectFilter)
        if (classFilter) params.set("classLevel", classFilter)
        if (chapterFilter) params.set("chapter", chapterFilter)
        if (yearFilter) params.set("pyqYear", yearFilter)
        if (paperRefFilter) params.set("pyqReference", paperRefFilter)
        if (sourceFilter !== "all") params.set("source", sourceFilter)
        if (difficultyFilter) params.set("difficulty", difficultyFilter)

        const res = await fetch(`/api/admin/question-bank?${params.toString()}`, {
          credentials: "include",
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || "Failed to load Question Bank")
        setItems(data.items || [])
        if (data.pagination) setPagination(data.pagination)
        if (data.stats) setStats(data.stats)
      } catch (err: any) {
        toast.error(err?.message || "Failed to fetch Question Bank")
      } finally {
        setLoading(false)
      }
    },
    [
      pagination.page,
      debouncedSearch,
      examFilter,
      subjectFilter,
      classFilter,
      chapterFilter,
      yearFilter,
      paperRefFilter,
      sourceFilter,
      difficultyFilter,
    ]
  )

  useEffect(() => {
    loadBank()
  }, [loadBank])

  const filterChaptersList = useMemo(() => {
    return CHAPTERS_DATABASE.filter((ch) => {
      if (subjectFilter && ch.subject !== subjectFilter) return false
      if (classFilter && ch.grade !== classFilter) return false
      return true
    })
  }, [subjectFilter, classFilter])

  const handlePurgeLegacyHf = async () => {
    if (
      !window.confirm(
        `Permanently remove ${stats.legacyHfCount || 0} legacy Hugging Face cached rows from MongoDB? Your uploaded papers and active exams will NOT be touched.`
      )
    ) {
      return
    }
    setPurgingLegacyHf(true)
    try {
      const res = await fetch("/api/admin/question-bank?cleanupHf=1", {
        method: "DELETE",
        credentials: "include",
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to cleanup legacy cache")
      toast.success(`Cleaned up ${data.deletedCount || 0} legacy Hugging Face rows from database.`)
      loadBank(1)
    } catch (err: any) {
      toast.error(err?.message || "Legacy cleanup failed")
    } finally {
      setPurgingLegacyHf(false)
    }
  }

  const openAddManualModal = () => {
    const defaultSub = (subjectFilter as CompetitiveSubject) || "Physics"
    const defaultCh =
      (chapterFilter
        ? CHAPTERS_DATABASE.find((c) => c.name === chapterFilter && c.subject === defaultSub)
        : undefined) || CHAPTERS_DATABASE.find((c) => c.subject === defaultSub)
    const isPracticeDefault = sourceFilter === "practice" || Boolean(chapterFilter && !yearFilter)
    setModalMode("add")
    setModalQuestion({
      examTargets: defaultCh?.exams?.length ? [...defaultCh.exams] : examFilter ? [examFilter] : ["NEET"],
      subject: defaultSub,
      classLevel: defaultCh?.grade || "12",
      chapter: chapterFilter || defaultCh?.name || "",
      isPYQ: !isPracticeDefault,
      pyqYear: isPracticeDefault ? null : 2025,
      pyqReference: isPracticeDefault ? "" : "NEET 2025",
      questionFormat: "mcq_single",
      type: "mcq",
      difficulty: "medium",
      questionText: "",
      questionImage: "",
      options: ["", "", "", ""],
      correctAnswer: "",
      explanation: "",
      marks: 4,
      negativeMark: 1,
    })
  }

  const handleUploadSaved = useCallback(
    (meta: UploadModalSavedMeta) => {
      if (meta.isPyq && meta.paperRef) {
        const qp = new URLSearchParams()
        qp.set("highlight", meta.paperRef)
        if (meta.paperYear) qp.set("highlightYear", String(meta.paperYear))
        qp.set("savedCount", String(meta.insertedCount))
        if (meta.skippedDuplicates > 0) qp.set("skippedDuplicates", String(meta.skippedDuplicates))
        router.push(`/admin/uploaded-papers?${qp.toString()}`)
        return
      }
      loadBank(1)
    },
    [router, loadBank]
  )

  const handleSaveModalQuestion = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!modalQuestion) return

    const check = normalizeQuestionBeforeSave(modalQuestion)
    if (!check.ok) {
      toast.error(check.error)
      return
    }
    const questionToSave = check.question

    setSavingModal(true)
    try {
      const isEdit = modalMode === "edit" && Boolean(questionToSave._id)
      const res = await fetch("/api/admin/question-bank", {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(isEdit ? { id: questionToSave._id, ...questionToSave } : { question: questionToSave }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to save question")
      if (!isEdit && data.insertedCount === 0) {
        toast.info("This question already exists in the Question Bank (duplicate skipped).")
      } else {
        toast.success(isEdit ? "Question updated!" : "Question added to Question Bank!")
      }
      setModalQuestion(null)
      loadBank()
    } catch (err: any) {
      toast.error(err?.message || "Failed to save question")
    } finally {
      setSavingModal(false)
    }
  }

  const handleDeleteSingle = async (id: string) => {
    if (!window.confirm("Remove this question from the global Question Bank?")) return
    try {
      const res = await fetch(`/api/admin/question-bank?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "include",
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to delete")
      toast.success("Question deleted")
      setSelectedIds((prev) => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
      loadBank()
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete question")
    }
  }

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return
    if (!window.confirm(`Delete ${selectedIds.size} selected question(s) from the Question Bank?`)) return
    setDeletingIds(true)
    try {
      const res = await fetch("/api/admin/question-bank", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ ids: Array.from(selectedIds) }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to delete")
      toast.success(`Deleted ${data.deletedCount || selectedIds.size} question(s)`)
      setSelectedIds(new Set())
      loadBank()
    } catch (err: any) {
      toast.error(err?.message || "Bulk delete failed")
    } finally {
      setDeletingIds(false)
    }
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <Toaster />

      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900">
            PYQ &amp; Question Bank
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Browse, filter, edit, or add individual questions for{" "}
            <strong className="text-slate-700">NEET, JEE Main, JEE Advanced, MHT CET PCM, MHT CET PCB &amp; Board</strong>.
          </p>
        </div>

        <div className="flex flex-nowrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openAddManualModal}
            className="rounded-lg px-3 py-1.5 text-xs font-semibold text-[#324158] bg-white border border-slate-200 hover:bg-slate-50 shadow-2xs transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus size={13} />
            <span>Add Question</span>
          </button>
        </div>
      </div>

      {Number(stats.legacyHfCount || 0) > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-amber-900">
            <strong>Legacy Cache Hidden:</strong> {Number(stats.legacyHfCount).toLocaleString()} old Hugging Face items exist in MongoDB (hidden from organizations). Purge them to free storage.
          </div>
          <button
            type="button"
            disabled={purgingLegacyHf}
            onClick={handlePurgeLegacyHf}
            className="px-3 py-1.5 rounded-xl bg-white border border-amber-300 hover:bg-amber-100 text-[11px] font-bold text-amber-900 cursor-pointer disabled:opacity-50"
          >
            {purgingLegacyHf ? "Purging..." : "Purge Legacy Cache"}
          </button>
        </div>
      )}

      {/* Clean 3-Card Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
            Total Questions
          </p>
          <p className="text-2xl sm:text-3xl font-extrabold text-[#324158] tracking-tight">
            {stats.totalAll.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {stats.pyqTotal.toLocaleString()} PYQ · {stats.practiceTotal.toLocaleString()} Practice
          </p>
        </div>

        <Link
          href="/admin/uploaded-papers"
          className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs hover:border-[#2D3A4A] transition-all block"
        >
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
            Uploaded Papers
          </p>
          <p className="text-2xl sm:text-3xl font-extrabold text-[#324158] tracking-tight">
            {stats.uploadedPapers?.length || 0}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {stats.byYear.length > 0
              ? `Years ${stats.byYear[stats.byYear.length - 1]?.year}–${stats.byYear[0]?.year} · View all →`
              : "Upload your first PDF paper →"}
          </p>
        </Link>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
            Subject Coverage
          </p>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs mt-1.5">
            {SUBJECT_OPTIONS.map((sub) => (
              <div key={sub} className="flex items-center justify-between text-slate-600">
                <span className="truncate">{sub.slice(0, 4)}</span>
                <span className="font-bold text-[#324158]">{stats.bySubject[sub] || 0}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {paperRefFilter && (
        <div className="rounded-2xl border border-[#cbd5e1] bg-[#eaf0f8] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#324158]">
          <span>
            Viewing Paper: <strong>{paperRefFilter}</strong> {yearFilter ? `(${yearFilter})` : ""}
          </span>
          <div className="flex items-center gap-2">
            <Link href="/admin/uploaded-papers" className="underline font-semibold">
              All Uploaded Papers
            </Link>
            <button
              type="button"
              onClick={() => {
                setPaperRefFilter("")
                setYearFilter("")
                setExamFilter("")
                setPagination((p) => ({ ...p, page: 1 }))
              }}
              className="px-2 py-0.5 rounded-lg bg-white border border-slate-300 font-semibold cursor-pointer"
            >
              Show All Questions
            </button>
          </div>
        </div>
      )}

      {!paperRefFilter && chapterFilter && (
        <div className="rounded-2xl border border-[#cbd5e1] bg-[#eaf0f8] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#324158]">
          <span>
            Viewing Chapter: <strong>{chapterFilter}</strong>{" "}
            {subjectFilter ? `(${subjectFilter}${classFilter ? ` · Cl. ${classFilter}` : ""})` : ""}
          </span>
          <div className="flex items-center gap-2">
            <Link href="/admin/chapter-wise" className="underline font-semibold">
              Back to Chapters
            </Link>
            <button
              type="button"
              onClick={() => {
                setChapterFilter("")
                setSubjectFilter("")
                setClassFilter("")
                setExamFilter("")
                setPagination((p) => ({ ...p, page: 1 }))
              }}
              className="px-2 py-0.5 rounded-lg bg-white border border-slate-300 font-semibold cursor-pointer"
            >
              Show All Questions
            </button>
          </div>
        </div>
      )}

      {/* Search & Filters Card */}
      <div id="question-bank-browser" className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 sm:gap-3 items-center">
          <div className="relative h-10 lg:col-span-4 flex items-center bg-slate-50/70 hover:bg-white focus-within:bg-white border border-slate-200 rounded-xl shadow-2xs transition-all focus-within:border-[#324158]">
            <Search className="absolute left-3.5 text-slate-400 pointer-events-none shrink-0" size={15} />
            <input
              type="text"
              placeholder="Search question text, chapter, PYQ reference..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPagination((p) => ({ ...p, page: 1 }))
              }}
              className="w-full h-full bg-transparent pl-9 pr-8 text-xs sm:text-[13px] font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 text-slate-400 hover:text-slate-600 cursor-pointer p-0.5"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="relative h-10 lg:col-span-2 flex items-center bg-slate-50/70 border border-slate-200 rounded-xl">
            <Filter size={14} className="absolute left-3 text-slate-400 pointer-events-none" />
            <select
              value={examFilter}
              onChange={(e) => {
                setExamFilter(e.target.value)
                setPagination((p) => ({ ...p, page: 1 }))
              }}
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
            <select
              value={subjectFilter}
              onChange={(e) => {
                setSubjectFilter(e.target.value)
                setChapterFilter("")
                setPagination((p) => ({ ...p, page: 1 }))
              }}
              className="w-full h-full appearance-none bg-transparent px-3 pr-7 text-xs font-medium text-slate-700 focus:outline-none cursor-pointer"
            >
              <option value="">All Subjects</option>
              {SUBJECT_OPTIONS.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>
            <ChevronDown size={14} className="absolute right-2.5 text-slate-400 pointer-events-none" />
          </div>

          <div className="relative h-10 lg:col-span-2 flex items-center bg-slate-50/70 border border-slate-200 rounded-xl">
            <select
              value={chapterFilter}
              onChange={(e) => {
                setChapterFilter(e.target.value)
                setPagination((p) => ({ ...p, page: 1 }))
              }}
              className="w-full h-full appearance-none bg-transparent px-3 pr-7 text-xs font-medium text-slate-700 focus:outline-none cursor-pointer truncate"
            >
              <option value="">All Chapters</option>
              {filterChaptersList.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
            <ChevronDown size={14} className="absolute right-2.5 text-slate-400 pointer-events-none" />
          </div>

          <div className="relative h-10 lg:col-span-2 flex items-center bg-slate-50/70 border border-slate-200 rounded-xl">
            <Calendar size={14} className="absolute left-3 text-slate-400 pointer-events-none" />
            <select
              value={yearFilter}
              onChange={(e) => {
                setYearFilter(e.target.value)
                setPagination((p) => ({ ...p, page: 1 }))
              }}
              className="w-full h-full appearance-none bg-transparent pl-8 pr-7 text-xs font-medium text-slate-700 focus:outline-none cursor-pointer"
            >
              <option value="">All PYQ Years</option>
              {PYQ_YEAR_OPTIONS.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
            <ChevronDown size={14} className="absolute right-2.5 text-slate-400 pointer-events-none" />
          </div>
        </div>

        {/* Second compact filter & status row */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={classFilter}
              onChange={(e) => {
                setClassFilter(e.target.value)
                setPagination((p) => ({ ...p, page: 1 }))
              }}
              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700"
            >
              <option value="">All Classes (11 &amp; 12)</option>
              <option value="11">Class 11</option>
              <option value="12">Class 12</option>
            </select>

            <select
              value={sourceFilter}
              onChange={(e) => {
                setSourceFilter(e.target.value as "all" | "pyq" | "practice")
                setPagination((p) => ({ ...p, page: 1 }))
              }}
              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700"
            >
              <option value="all">PYQ + Chapter Practice</option>
              <option value="pyq">PYQs Only (1999–2026)</option>
              <option value="practice">Chapter Practice Only</option>
            </select>

            <select
              value={difficultyFilter}
              onChange={(e) => {
                setDifficultyFilter(e.target.value)
                setPagination((p) => ({ ...p, page: 1 }))
              }}
              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700"
            >
              <option value="">All Difficulties</option>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>

            {(search || examFilter || subjectFilter || classFilter || chapterFilter || yearFilter || paperRefFilter || sourceFilter !== "all" || difficultyFilter) && (
              <button
                type="button"
                onClick={() => {
                  setSearch("")
                  setExamFilter("")
                  setSubjectFilter("")
                  setClassFilter("")
                  setChapterFilter("")
                  setYearFilter("")
                  setPaperRefFilter("")
                  setSourceFilter("all")
                  setDifficultyFilter("")
                  setPagination((p) => ({ ...p, page: 1 }))
                }}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-rose-600 hover:bg-rose-50 border border-rose-200 transition-colors inline-flex items-center gap-1 cursor-pointer"
              >
                <X size={12} /> Reset Filters
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            {selectedIds.size > 0 && (
              <button
                type="button"
                disabled={deletingIds}
                onClick={handleBulkDelete}
                className="px-3 py-1 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Trash2 size={12} /> Delete Selected ({selectedIds.size})
              </button>
            )}
            <p className="text-xs font-medium text-slate-500">
              Showing <span className="font-bold text-[#324158]">{items.length}</span> of{" "}
              <span className="font-semibold text-slate-700">{pagination.total}</span> matches
            </p>
          </div>
        </div>
      </div>

      {/* Question Bank List */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 flex items-center justify-center gap-2 text-xs font-medium text-slate-500">
          <Loader2 size={16} className="animate-spin" /> Loading Question Bank...
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#eaf0f8] text-[#324158] flex items-center justify-center mx-auto">
            <BookOpen size={22} />
          </div>
          <h3 className="text-sm font-bold text-slate-900">No Questions Found in Bank</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Upload your 1999–2026 PYQ papers (JSON or PDF) from the Uploaded Papers section, or add an individual question here.
          </p>
          <Link
            href="/admin/uploaded-papers"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2D3A4A] text-white text-xs font-semibold hover:bg-[#1E293B]"
          >
            Go to Uploaded Papers
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item, idx) => {
            const id = String(item._id || idx)
            const checked = item._id ? selectedIds.has(item._id) : false
            const globalQNumber = (pagination.page - 1) * pagination.limit + idx + 1
            const hasOptions = Array.isArray(item.options) && item.options.length > 0
            const isMissingMcqOptions =
              !hasOptions &&
              ["mcq_single", "mcq_multi", "assertion", "true_false"].includes(item.questionFormat)
            const rawAnswerText = Array.isArray(item.correctAnswer)
              ? item.correctAnswer.join(", ")
              : String(item.correctAnswer ?? item.blanks?.[0]?.answer ?? "").trim()
            return (
              <div key={id} className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    {item._id && (
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setSelectedIds((prev) => {
                            const next = new Set(prev)
                            if (next.has(item._id!)) next.delete(item._id!)
                            else next.add(item._id!)
                            return next
                          })
                        }}
                        className="w-4 h-4 rounded accent-[#2D3A4A] cursor-pointer"
                      />
                    )}
                    <span
                      className="px-2.5 py-0.5 rounded-lg bg-[#2D3A4A] text-white text-xs font-extrabold tabular-nums"
                      title={`Question ${globalQNumber} of ${pagination.total}`}
                    >
                      Q{globalQNumber}
                    </span>
                    {(item.examTargets || []).map((ex) => {
                      const examTitle = EXAM_TARGETS.find((t) => t.id === ex)?.title || ex.replace(/_/g, " ")
                      return (
                        <span
                          key={ex}
                          className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200/70 text-[10px] font-bold"
                        >
                          {examTitle}
                        </span>
                      )
                    })}
                    <span className="px-2 py-0.5 rounded-md bg-[#eaf0f8] text-[#324158] text-[11px] font-bold">
                      {item.subject} · Class {item.classLevel}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold">
                      {item.chapter}
                    </span>
                    {(item.isPYQ || item.pyqReference) && (
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                          item.isPYQ
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                            : "bg-slate-50 text-slate-600 border-slate-200"
                        }`}
                      >
                        {item.pyqReference || (item.pyqYear ? `PYQ ${item.pyqYear}` : "PYQ")}
                        {item.questionNumber ? ` · #${item.questionNumber}` : ""}
                      </span>
                    )}
                    {Array.isArray(item.correctAnswer) && item.correctAnswer.length >= 2 && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        {item.correctAnswer.length} Correct
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-semibold uppercase">
                      {item.difficulty}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setModalMode("edit")
                        setModalQuestion({ ...item })
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-[#324158] hover:bg-slate-100 cursor-pointer"
                      title="Edit Question"
                    >
                      <Edit3 size={15} />
                    </button>
                    {item._id && (
                      <button
                        type="button"
                        onClick={() => handleDeleteSingle(item._id!)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Delete Question"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="text-xs sm:text-sm text-slate-800">
                  <MathRenderer content={item.questionText} />
                </div>

                {item.questionImage && (
                  <div className="max-w-md">
                    <QuestionDiagram src={item.questionImage} />
                  </div>
                )}

                {hasOptions ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {item.options.map((opt, oi) => {
                      const label = ["A", "B", "C", "D"][oi] || String(oi + 1)
                      const optImg = item.optionImages?.[oi]
                      const isCorrect = isBankOptionMarkedCorrect(item, opt, oi)
                      const showOptText = !optImg || !/^Option\s+[A-D]$/i.test(opt.trim())
                      return (
                        <div
                          key={oi}
                          className={`px-3 py-2 rounded-xl border text-xs flex items-start gap-2 ${
                            isCorrect
                              ? "bg-emerald-50/70 border-emerald-400 text-emerald-950 font-medium"
                              : "bg-slate-50/60 border-slate-200 text-slate-700"
                          }`}
                        >
                          <span
                            className={`w-5 h-5 rounded-md flex items-center justify-center text-[11px] font-bold shrink-0 ${
                              isCorrect ? "bg-emerald-600 text-white" : "bg-white border border-slate-200 text-slate-600"
                            }`}
                          >
                            {isCorrect ? <Check size={12} /> : label}
                          </span>
                          <div className="flex-1 min-w-0 space-y-1.5">
                            {optImg && (
                              <img
                                src={optImg}
                                alt={`Option ${label}`}
                                className="max-h-24 rounded-lg border border-slate-200 bg-white object-contain"
                              />
                            )}
                            {showOptText && <MathRenderer content={opt} />}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {isMissingMcqOptions ? (
                      <span className="px-2.5 py-0.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-800 font-semibold">
                        Options missing — click Edit to add
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-600 font-semibold">
                        {item.questionFormat === "descriptive" ? "Descriptive" : "Numerical / Integer"}
                      </span>
                    )}
                    {rawAnswerText && (
                      <span className="px-2.5 py-0.5 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold inline-flex items-center gap-1">
                        <Check size={12} className="text-emerald-600 shrink-0" />
                        Answer: {rawAnswerText}
                      </span>
                    )}
                  </div>
                )}

                {item.explanation && (
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 text-xs text-slate-600">
                    <span className="font-semibold text-slate-700 block mb-1">Solution:</span>
                    <MathRenderer content={item.explanation} />
                  </div>
                )}
              </div>
            )
          })}

          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <p className="text-xs text-slate-500">
                Page <span className="font-semibold text-slate-800">{pagination.page}</span> of{" "}
                <span className="font-semibold text-slate-800">{pagination.totalPages}</span>
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => setPagination((p) => ({ ...p, page: Math.max(1, p.page - 1) }))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 disabled:opacity-40 cursor-pointer inline-flex items-center gap-1"
                >
                  <ChevronLeft size={14} /> Prev
                </button>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPagination((p) => ({ ...p, page: Math.min(p.totalPages, p.page + 1) }))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 disabled:opacity-40 cursor-pointer inline-flex items-center gap-1"
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <QuestionBankUploadModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        onSaved={handleUploadSaved}
        initialExamTargets={importExamTargets}
        initialScope={uploadScope}
        initialSubject={importSubject}
        initialClassLevel={importClassLevel}
        initialChapter={importChapter}
        initialIsPYQ={importIsPYQ}
      />

      <QuestionBankQuestionEditorModal
        question={modalQuestion}
        mode={modalMode}
        saving={savingModal}
        onClose={() => setModalQuestion(null)}
        onChange={setModalQuestion}
        onSubmit={handleSaveModalQuestion}
      />
    </div>
  )
}

export default function SuperAdminQuestionBankPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Loading Question Bank...</div>}>
      <SuperAdminQuestionBankInner />
    </Suspense>
  )
}
