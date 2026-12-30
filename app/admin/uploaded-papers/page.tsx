"use client"

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import {
  FileText,
  Upload,
  Search,
  Filter,
  Calendar,
  Trash2,
  Edit3,
  Loader2,
  X,
  ChevronDown,
  Layers,
  BookOpen,
  ArrowLeft,
  Download,
  Printer,
  FileDown,
  Check,
  Hash,
} from "lucide-react"
import { toast } from "sonner"
import { Toaster } from "@/components/ui/toaster"
import { EXAM_TARGETS } from "@/lib/curriculumData"
import { PYQ_YEAR_OPTIONS } from "@/lib/pyqYears"
import { isBankOptionMarkedCorrect } from "@/lib/questionBankClientUtils"
import { MathRenderer } from "@/components/exam/MathRenderer"
import { QuestionDiagram } from "@/components/exam/QuestionDiagram"
import {
  PrintableExamPaper,
  type GeneratedCompetitiveQuestion,
} from "@/components/admin/PrintableExamPaper"
import {
  QuestionBankUploadModal,
  type UploadModalSavedMeta,
} from "@/components/admin/QuestionBankUploadModal"
import {
  type BankQuestionRow,
  QuestionBankQuestionEditorModal,
  normalizeQuestionBeforeSave,
} from "@/components/admin/QuestionBankQuestionEditorModal"

const DEFAULT_UPLOAD_EXAMS = ["MHT_CET"]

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

interface PaperQuestionItem {
  _id: string
  questionNumber?: number
  examTargets: string[]
  subject: string
  classLevel: string
  chapter: string
  topic?: string
  isPYQ: boolean
  pyqYear: number | null
  pyqReference: string
  questionFormat: string
  type: string
  difficulty: "easy" | "medium" | "hard"
  questionText: string
  questionImage?: string
  options: string[]
  optionImages?: string[]
  correctAnswer: string | string[]
  blanks?: Array<{
    id?: number
    label?: string
    answer: string
    alsoAccept?: string[]
  }>
  explanation: string
  marks: number
  negativeMark: number
}

function getExamTitle(examId: string): string {
  return EXAM_TARGETS.find((e) => e.id === examId)?.title || examId.replace(/_/g, " ")
}

function sortPaperQuestions(list: PaperQuestionItem[]): PaperQuestionItem[] {
  return [...list].sort((a, b) => {
    const na = typeof a.questionNumber === "number" && a.questionNumber > 0 ? a.questionNumber : 999999
    const nb = typeof b.questionNumber === "number" && b.questionNumber > 0 ? b.questionNumber : 999999
    if (na !== nb) return na - nb
    return String(a._id || "").localeCompare(String(b._id || ""))
  })
}

function UploadedPapersPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const highlightParam = searchParams.get("highlight") || ""
  const highlightYearParam = searchParams.get("highlightYear") || ""
  const savedCountParam = searchParams.get("savedCount")
  const skippedDuplicatesParam = searchParams.get("skippedDuplicates")

  const [papers, setPapers] = useState<UploadedPaperSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [totalPyqQuestions, setTotalPyqQuestions] = useState(0)
  const [legacyHfCount, setLegacyHfCount] = useState(0)
  const [purgingHf, setPurgingHf] = useState(false)
  const [highlightedPaperKey, setHighlightedPaperKey] = useState<string | null>(null)
  const [showUploadModal, setShowUploadModal] = useState(false)
  const [pendingHighlight, setPendingHighlight] = useState<UploadModalSavedMeta | null>(null)
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const handledHighlightRef = useRef<string | null>(null)

  // Filters & View Mode
  const [search, setSearch] = useState("")
  const [examFilter, setExamFilter] = useState("")
  const [yearFilter, setYearFilter] = useState("")
  const [groupMode, setGroupMode] = useState<"year" | "list">("year")

  // In-page Paper Question Viewer + Download State
  const [activePaper, setActivePaper] = useState<UploadedPaperSummary | null>(null)
  const [paperQuestions, setPaperQuestions] = useState<PaperQuestionItem[]>([])
  const [loadingPaperQuestions, setLoadingPaperQuestions] = useState(false)
  const [paperSubjectFilter, setPaperSubjectFilter] = useState<string>("all")
  const [paperSearch, setPaperSearch] = useState("")
  const [showNumberJump, setShowNumberJump] = useState(false)
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false)
  const [printableMode, setPrintableMode] = useState<"student" | "teacher" | null>(null)
  const [printableData, setPrintableData] = useState<{
    paper: UploadedPaperSummary
    questions: GeneratedCompetitiveQuestion[]
  } | null>(null)
  const [downloadingPaperKey, setDownloadingPaperKey] = useState<string | null>(null)

  // Rename / Edit Paper Metadata Modal
  const [editingPaper, setEditingPaper] = useState<{
    oldReference: string
    oldYear: number | null
    newReference: string
    newYear: string
    examTargets: string[]
  } | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)

  // In-page Single Question Edit Modal
  const [editingQuestion, setEditingQuestion] = useState<BankQuestionRow | null>(null)
  const [savingQuestionEdit, setSavingQuestionEdit] = useState(false)

  const fetchPaperQuestionsList = useCallback(async (paper: UploadedPaperSummary) => {
    const params = new URLSearchParams()
    params.set("page", "1")
    params.set("limit", "300")
    params.set("pyqReference", paper.pyqReference)
    if (paper.pyqYear) params.set("pyqYear", String(paper.pyqYear))

    const res = await fetch(`/api/admin/question-bank?${params.toString()}`, {
      credentials: "include",
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || "Failed to load paper questions")
    return sortPaperQuestions(Array.isArray(data.items) ? data.items : [])
  }, [])

  const openPaperQuestions = useCallback(
    async (paper: UploadedPaperSummary) => {
      setActivePaper(paper)
      setPaperSubjectFilter("all")
      setPaperSearch("")
      setShowNumberJump(false)
      setDownloadMenuOpen(false)
      setLoadingPaperQuestions(true)
      try {
        const list = await fetchPaperQuestionsList(paper)
        setPaperQuestions(list)
      } catch (err: any) {
        toast.error(err?.message || "Failed to load questions for this paper")
        setPaperQuestions([])
      } finally {
        setLoadingPaperQuestions(false)
      }
    },
    [fetchPaperQuestionsList]
  )

  const toPrintableQuestions = useCallback(
    (list: PaperQuestionItem[]): GeneratedCompetitiveQuestion[] =>
      list.map((q, idx) => ({
        id: String(q._id || idx + 1),
        type: (q.type || "mcq") as GeneratedCompetitiveQuestion["type"],
        questionFormat: q.questionFormat,
        questionText: q.questionText,
        ...(q.questionImage ? { questionImage: q.questionImage } : {}),
        difficulty: q.difficulty || "medium",
        marks: q.marks || 4,
        negativeMark: q.negativeMark ?? 0,
        options: Array.isArray(q.options) ? q.options : [],
        ...(Array.isArray(q.optionImages) && q.optionImages.some(Boolean)
          ? { optionImages: q.optionImages }
          : {}),
        correctAnswer: q.correctAnswer,
        ...(Array.isArray(q.blanks) && q.blanks.length > 0 ? { blanks: q.blanks } : {}),
        explanation: q.explanation || "",
        chapter: q.chapter || q.subject || "General",
        pyqReference: q.pyqReference,
      })),
    []
  )

  const triggerDownloadPdf = async (
    paper: UploadedPaperSummary,
    mode: "student" | "teacher",
    preloadedQuestions?: PaperQuestionItem[]
  ) => {
    const key = `${paper.pyqReference}::${paper.pyqYear ?? "na"}`
    setDownloadMenuOpen(false)
    try {
      let list = preloadedQuestions
      if (!list) {
        setDownloadingPaperKey(key)
        list = await fetchPaperQuestionsList(paper)
      }
      if (list.length === 0) {
        toast.error("No questions found in this paper to download.")
        return
      }
      setPrintableData({
        paper,
        questions: toPrintableQuestions(list),
      })
      setPrintableMode(mode)
    } catch (err: any) {
      toast.error(err?.message || "Failed to prepare PDF download")
    } finally {
      setDownloadingPaperKey(null)
    }
  }

  const triggerDownloadJson = async (
    paper: UploadedPaperSummary,
    preloadedQuestions?: PaperQuestionItem[]
  ) => {
    const key = `${paper.pyqReference}::${paper.pyqYear ?? "na"}`
    setDownloadMenuOpen(false)
    try {
      let list = preloadedQuestions
      if (!list) {
        setDownloadingPaperKey(key)
        list = await fetchPaperQuestionsList(paper)
      }
      if (list.length === 0) {
        toast.error("No questions found to export.")
        return
      }
      const payload = {
        paper: paper.pyqReference,
        pyqYear: paper.pyqYear,
        examTargets: paper.examTargets,
        totalQuestions: list.length,
        exportedAt: new Date().toISOString(),
        questions: list.map((q, idx) => ({
          questionNumber: q.questionNumber ?? idx + 1,
          subject: q.subject,
          classLevel: q.classLevel,
          chapter: q.chapter,
          questionFormat: q.questionFormat,
          difficulty: q.difficulty,
          questionText: q.questionText,
          ...(q.questionImage ? { questionImage: q.questionImage } : {}),
          options: q.options,
          ...(q.optionImages?.some(Boolean) ? { optionImages: q.optionImages } : {}),
          correctAnswer: q.correctAnswer,
          explanation: q.explanation,
          marks: q.marks,
          negativeMark: q.negativeMark,
        })),
      }
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      const slug = paper.pyqReference
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
      a.href = url
      a.download = `${slug || "pyq-paper"}.json`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      toast.success(`Downloaded ${list.length} questions as JSON`)
    } catch (err: any) {
      toast.error(err?.message || "Failed to export paper")
    } finally {
      setDownloadingPaperKey(null)
    }
  }

  const openQuestionEditor = (q: PaperQuestionItem) => {
    setEditingQuestion({
      ...q,
      examTargets: Array.isArray(q.examTargets) ? [...q.examTargets] : [],
      options: Array.isArray(q.options) ? [...q.options] : [],
      optionImages: Array.isArray(q.optionImages) ? [...q.optionImages] : undefined,
      correctAnswer: Array.isArray(q.correctAnswer) ? [...q.correctAnswer] : q.correctAnswer,
      blanks: Array.isArray(q.blanks)
        ? q.blanks.map((b, idx) => ({
            ...b,
            id: typeof b.id === "number" ? b.id : idx + 1,
          }))
        : undefined,
    })
  }

  const handleSaveEditedQuestion = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingQuestion || !editingQuestion._id) return

    const check = normalizeQuestionBeforeSave(editingQuestion)
    if (!check.ok) {
      toast.error(check.error)
      return
    }
    const questionToSave = check.question

    setSavingQuestionEdit(true)
    try {
      const res = await fetch("/api/admin/question-bank", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ id: questionToSave._id, ...questionToSave }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to update question")

      const updated: PaperQuestionItem = data.item
        ? {
            ...data.item,
            _id: String(data.item._id || questionToSave._id),
          }
        : ({
            ...questionToSave,
            _id: String(questionToSave._id),
          } as PaperQuestionItem)

      const staysInActivePaper = Boolean(
        activePaper &&
          updated.isPYQ &&
          updated.pyqReference === activePaper.pyqReference &&
          (updated.pyqYear ?? null) === (activePaper.pyqYear ?? null)
      )

      setPaperQuestions((prev) =>
        staysInActivePaper
          ? sortPaperQuestions(prev.map((item) => (item._id === updated._id ? updated : item)))
          : prev.filter((item) => item._id !== updated._id)
      )
      setEditingQuestion(null)
      toast.success(
        staysInActivePaper ? "Question updated!" : "Question updated and moved out of this paper."
      )
      void loadUploadedPapers()
    } catch (err: any) {
      toast.error(err?.message || "Failed to update question")
    } finally {
      setSavingQuestionEdit(false)
    }
  }

  const handleDeleteSingleQuestion = async (qId: string) => {
    if (!window.confirm("Delete this question from this uploaded paper?")) return
    try {
      const res = await fetch(`/api/admin/question-bank?id=${encodeURIComponent(qId)}`, {
        method: "DELETE",
        credentials: "include",
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to delete question")
      setPaperQuestions((prev) => prev.filter((item) => item._id !== qId))
      toast.success("Question deleted from paper")
      void loadUploadedPapers()
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete question")
    }
  }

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

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (loading || !highlightParam || papers.length === 0) return
    const token = `${highlightParam.toLowerCase()}::${highlightYearParam}`
    if (handledHighlightRef.current === token) return

    const normTarget = highlightParam.trim().toLowerCase()
    const matched =
      papers.find(
        (p) =>
          p.pyqReference.trim().toLowerCase() === normTarget &&
          (!highlightYearParam || String(p.pyqYear ?? "") === highlightYearParam)
      ) || papers.find((p) => p.pyqReference.trim().toLowerCase() === normTarget)

    if (!matched) return
    handledHighlightRef.current = token
    const matchedKey = `${matched.pyqReference}::${matched.pyqYear ?? "na"}`
    const cardDomId = `paper-card-${matched.pyqReference.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${matched.pyqYear ?? "na"}`

    setActivePaper(null)
    setSearch("")
    setExamFilter("")
    setYearFilter("")
    setHighlightedPaperKey(matchedKey)

    if (savedCountParam !== null) {
      const skipped = Number(skippedDuplicatesParam || 0)
      toast.success(
        `Saved ${savedCountParam} question(s) to "${matched.pyqReference}"${
          skipped > 0 ? ` (${skipped} duplicates skipped)` : ""
        }!`
      )
    }

    window.setTimeout(() => {
      document.getElementById(cardDomId)?.scrollIntoView({ behavior: "smooth", block: "center" })
    }, 120)

    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current)
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedPaperKey(null)
      highlightTimerRef.current = null
    }, 6000)

    router.replace("/admin/uploaded-papers", { scroll: false })
  }, [loading, highlightParam, highlightYearParam, savedCountParam, skippedDuplicatesParam, papers, router])

  useEffect(() => {
    if (loading || !pendingHighlight || papers.length === 0) return
    const normTarget = pendingHighlight.paperRef.trim().toLowerCase()
    const matched =
      papers.find(
        (p) =>
          p.pyqReference.trim().toLowerCase() === normTarget &&
          (!pendingHighlight.paperYear || p.pyqYear === pendingHighlight.paperYear)
      ) || papers.find((p) => p.pyqReference.trim().toLowerCase() === normTarget)

    if (!matched) return
    const matchedKey = `${matched.pyqReference}::${matched.pyqYear ?? "na"}`
    const cardDomId = `paper-card-${matched.pyqReference.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${matched.pyqYear ?? "na"}`

    setActivePaper(null)
    setSearch("")
    setExamFilter("")
    setYearFilter("")
    setHighlightedPaperKey(matchedKey)
    setPendingHighlight(null)

    window.setTimeout(() => {
      document.getElementById(cardDomId)?.scrollIntoView({ behavior: "smooth", block: "center" })
    }, 120)

    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current)
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedPaperKey(null)
      highlightTimerRef.current = null
    }, 6000)
  }, [loading, pendingHighlight, papers])

  const handleUploadSaved = useCallback(
    (meta: UploadModalSavedMeta) => {
      if (meta.isPyq && meta.paperRef) {
        setPendingHighlight(meta)
      }
      void loadUploadedPapers()
    },
    [loadUploadedPapers]
  )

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

  const paperSubjectsSummary = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const q of paperQuestions) {
      const sub = q.subject || "Physics"
      counts[sub] = (counts[sub] || 0) + 1
    }
    const order = ["Physics", "Chemistry", "Mathematics", "Biology"]
    return Object.entries(counts).sort(
      (a, b) => (order.indexOf(a[0]) === -1 ? 99 : order.indexOf(a[0])) - (order.indexOf(b[0]) === -1 ? 99 : order.indexOf(b[0]))
    )
  }, [paperQuestions])

  const filteredPaperQuestions = useMemo(() => {
    const term = paperSearch.trim().toLowerCase()
    const numTerm = term.replace(/^q/i, "").trim()
    const isNumQuery = /^\d{1,3}$/.test(numTerm)
    return paperQuestions.filter((q, idx) => {
      if (paperSubjectFilter !== "all" && q.subject !== paperSubjectFilter) return false
      if (!term) return true
      const displayNum = String(q.questionNumber ?? idx + 1)
      if (isNumQuery && displayNum === numTerm) return true
      const hay = `${displayNum} ${q.questionText} ${q.chapter} ${q.subject}`.toLowerCase()
      return hay.includes(term)
    })
  }, [paperQuestions, paperSubjectFilter, paperSearch])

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
      if (
        activePaper &&
        activePaper.pyqReference === paper.pyqReference &&
        activePaper.pyqYear === paper.pyqYear
      ) {
        setActivePaper(null)
        setPaperQuestions([])
      }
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

    const cardKey = `${paper.pyqReference}::${paper.pyqYear ?? "na"}`
    const cardDomId = `paper-card-${paper.pyqReference.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${paper.pyqYear ?? "na"}`
    const isHighlighted = highlightedPaperKey === cardKey

    const subjectOrder = ["Physics", "Chemistry", "Mathematics", "Biology"]
    const orderedSubjects = [...paper.subjects].sort(
      (a, b) =>
        (subjectOrder.indexOf(a) === -1 ? 99 : subjectOrder.indexOf(a)) -
        (subjectOrder.indexOf(b) === -1 ? 99 : subjectOrder.indexOf(b))
    )

    return (
      <div
        id={cardDomId}
        key={cardKey}
        className={`rounded-2xl p-4 sm:p-5 transition-all duration-500 flex flex-col justify-between gap-3.5 ${
          isHighlighted
            ? "bg-[#eaf0f8]/65 border-2 border-[#324158] uploaded-paper-glow"
            : "bg-white border border-slate-200/90 shadow-xs hover:shadow-sm"
        }`}
      >
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {isHighlighted && (
                <span className="px-2 py-0.5 rounded-full bg-[#324158] text-white text-[10px] font-bold">
                  Just Uploaded
                </span>
              )}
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
            <button
              type="button"
              onClick={() => void openPaperQuestions(paper)}
              className="px-2.5 py-1 rounded-lg bg-[#eaf0f8] hover:bg-[#dce6f5] text-[#324158] text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <BookOpen size={11} />
              <span>Questions</span>
            </button>
            <button
              type="button"
              disabled={downloadingPaperKey === `${paper.pyqReference}::${paper.pyqYear ?? "na"}`}
              onClick={() => void triggerDownloadPdf(paper, "teacher")}
              title="Download Paper PDF (With Answer Key)"
              className="p-1.5 rounded-lg text-slate-500 hover:text-[#2D3A4A] hover:bg-slate-100 cursor-pointer transition-colors disabled:opacity-50"
            >
              {downloadingPaperKey === `${paper.pyqReference}::${paper.pyqYear ?? "na"}` ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Download size={14} />
              )}
            </button>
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

      {activePaper ? (
        <div className="space-y-5">
          {/* Opened Paper Header */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-1.5 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setActivePaper(null)
                    setPaperQuestions([])
                    setDownloadMenuOpen(false)
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#324158] hover:text-slate-900 cursor-pointer"
                >
                  <ArrowLeft size={14} />
                  <span>Back to Uploaded Papers</span>
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg sm:text-xl font-bold text-slate-900 break-words">
                    {activePaper.pyqReference}
                  </h1>
                  {activePaper.pyqYear && (
                    <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                      {activePaper.pyqYear}
                    </span>
                  )}
                  {activePaper.examTargets.map((ex) => (
                    <span
                      key={ex}
                      className="px-2 py-0.5 rounded-md bg-[#eaf0f8] text-[#324158] text-[10px] font-bold"
                    >
                      {getExamTitle(ex)}
                    </span>
                  ))}
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-[#324158] text-[11px] font-extrabold">
                    {loadingPaperQuestions ? "..." : `${paperQuestions.length} Questions`}
                  </span>
                </div>
              </div>

              <div className="flex flex-nowrap items-center gap-1.5 shrink-0 relative">
                <button
                  type="button"
                  disabled={loadingPaperQuestions || paperQuestions.length === 0}
                  onClick={() => setShowNumberJump((p) => !p)}
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                    showNumberJump
                      ? "bg-[#eaf0f8] border-[#324158] text-[#2D3A4A]"
                      : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <Hash size={12} /> Jump to Q#
                </button>

                <div className="relative shrink-0">
                  <button
                    type="button"
                    disabled={loadingPaperQuestions || paperQuestions.length === 0}
                    onClick={() => setDownloadMenuOpen((p) => !p)}
                    className="px-3 py-1.5 rounded-lg bg-[#2D3A4A] hover:bg-[#1E293B] text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    <Download size={12} />
                    <span>Download Paper</span>
                    <ChevronDown size={12} />
                  </button>

                  {downloadMenuOpen && (
                    <div className="absolute right-0 mt-1.5 w-64 rounded-2xl border border-slate-200 bg-white shadow-xl p-1.5 z-30 space-y-1">
                      <button
                        type="button"
                        onClick={() => void triggerDownloadPdf(activePaper, "student", paperQuestions)}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-50 text-xs font-semibold text-slate-800 flex items-center gap-2 cursor-pointer"
                      >
                        <Printer size={14} className="text-[#324158]" />
                        <div>
                          <p>Download PDF (Question Paper)</p>
                          <p className="text-[10px] font-normal text-slate-500">Clean exam booklet without ticks</p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void triggerDownloadPdf(activePaper, "teacher", paperQuestions)}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-50 text-xs font-semibold text-slate-800 flex items-center gap-2 cursor-pointer"
                      >
                        <Printer size={14} className="text-emerald-600" />
                        <div>
                          <p>Download PDF (With Answer Key)</p>
                          <p className="text-[10px] font-normal text-slate-500">Includes answers, grid &amp; solutions</p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void triggerDownloadJson(activePaper, paperQuestions)}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-50 text-xs font-semibold text-slate-800 flex items-center gap-2 cursor-pointer"
                      >
                        <FileDown size={14} className="text-blue-600" />
                        <div>
                          <p>Download JSON</p>
                          <p className="text-[10px] font-normal text-slate-500">Structured Q1–Q{paperQuestions.length} export</p>
                        </div>
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void handleDeletePaper(activePaper)}
                  className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 size={12} /> Delete Paper
                </button>
              </div>
            </div>

            {/* Subject Filter Pills + Search */}
            <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPaperSubjectFilter("all")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                    paperSubjectFilter === "all"
                      ? "bg-[#2D3A4A] text-white border-[#2D3A4A]"
                      : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  All ({paperQuestions.length})
                </button>
                {paperSubjectsSummary.map(([sub, cnt]) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setPaperSubjectFilter(sub)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                      paperSubjectFilter === sub
                        ? "bg-[#eaf0f8] text-[#2D3A4A] border-[#324158]"
                        : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    {sub} ({cnt})
                  </button>
                ))}
              </div>

              <div className="relative min-w-[220px] sm:w-72">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={paperSearch}
                  onChange={(e) => setPaperSearch(e.target.value)}
                  placeholder="Filter by Q no (e.g. 136), text, chapter..."
                  className="w-full h-9 pl-8 pr-8 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#2D3A4A]/20"
                />
                {paperSearch && (
                  <button
                    type="button"
                    onClick={() => setPaperSearch("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>

            {/* Question Number Navigator Strip */}
            {showNumberJump && filteredPaperQuestions.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <p className="text-[11px] font-semibold text-slate-500">
                  Click any question number to jump directly:
                </p>
                <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-1">
                  {filteredPaperQuestions.map((q, idx) => {
                    const num = q.questionNumber ?? idx + 1
                    return (
                      <button
                        key={q._id || num}
                        type="button"
                        onClick={() => {
                          const el = document.getElementById(`paper-q-${q._id || idx}`)
                          el?.scrollIntoView({ behavior: "smooth", block: "center" })
                        }}
                        className="min-w-[34px] h-7 px-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-[#2D3A4A] hover:text-white hover:border-[#2D3A4A] text-[11px] font-bold text-[#324158] cursor-pointer transition-colors"
                      >
                        Q{num}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Paper Questions List */}
          {loadingPaperQuestions ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 flex items-center justify-center gap-2 text-xs font-medium text-slate-500">
              <Loader2 size={16} className="animate-spin" /> Loading paper questions...
            </div>
          ) : filteredPaperQuestions.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">
              No questions matched your filter inside this paper.
            </div>
          ) : (
            <div className="space-y-3.5">
              {filteredPaperQuestions.map((q, idx) => {
                const displayNum = q.questionNumber ?? idx + 1

                return (
                  <div
                    id={`paper-q-${q._id || idx}`}
                    key={q._id || idx}
                    className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-xs space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-1 rounded-lg bg-[#2D3A4A] text-white text-xs font-extrabold">
                          Q{displayNum}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-[#eaf0f8] text-[#324158] text-[11px] font-bold">
                          {q.subject} · Class {q.classLevel}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold">
                          {q.chapter}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-slate-600 text-[10px] font-semibold uppercase">
                          {q.difficulty}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openQuestionEditor(q)}
                          title="Edit Question"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-[#324158] hover:bg-slate-100 cursor-pointer"
                        >
                          <Edit3 size={14} />
                        </button>
                        {q._id && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteSingleQuestion(q._id)}
                            title="Delete Question"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="text-xs sm:text-sm text-slate-800">
                      <MathRenderer content={q.questionText} />
                    </div>

                    {q.questionImage && (
                      <div className="max-w-md">
                        <QuestionDiagram src={q.questionImage} alt={`Question ${displayNum} diagram`} />
                      </div>
                    )}

                    {q.options && q.options.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {q.options.map((opt, oi) => {
                          const label = ["A", "B", "C", "D"][oi] || String(oi + 1)
                          const optImg = q.optionImages?.[oi]
                          const isCorrect = isBankOptionMarkedCorrect(q, opt, oi)
                          const showOptText = !optImg || !/^Option\s+[A-D]$/i.test(opt.trim())
                          return (
                            <div
                              key={oi}
                              className={`px-3 py-2 rounded-xl border text-xs flex items-start gap-2 ${
                                isCorrect
                                  ? "bg-emerald-50/75 border-emerald-400 text-emerald-950 font-medium"
                                  : "bg-slate-50/60 border-slate-200 text-slate-700"
                              }`}
                            >
                              <span
                                className={`w-5 h-5 rounded-md flex items-center justify-center text-[11px] font-bold shrink-0 ${
                                  isCorrect
                                    ? "bg-emerald-600 text-white"
                                    : "bg-white border border-slate-200 text-slate-600"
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
                        <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-600 font-semibold">
                          Numerical / Integer
                        </span>
                        <span className="px-2.5 py-0.5 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold">
                          Answer: {Array.isArray(q.correctAnswer) ? q.correctAnswer.join(", ") : q.correctAnswer}
                        </span>
                      </div>
                    )}

                    {q.explanation && (
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 text-xs text-slate-600">
                        <span className="font-semibold text-slate-700 block mb-0.5">Answer / Note:</span>
                        <MathRenderer content={q.explanation} />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Header (Pinned at top so Upload button never moves while scrolling) */}
          <div className="sticky top-0 z-30 -mx-4 sm:-mx-6 lg:-mx-8 -mt-4 sm:-mt-6 lg:-mt-8 px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 lg:pt-8 pb-3.5 bg-[#F5F6FA]/95 backdrop-blur-xs border-b border-slate-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900">
                Uploaded Papers
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Track every PYQ PDF &amp; paper set year-wise and exam-wise. Click Questions to view Q1–Qn or download cleanly.
              </p>
            </div>

            <div className="flex flex-nowrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowUploadModal(true)}
                className="rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white bg-[#2D3A4A] hover:bg-[#1E293B] shadow-xs transition-all inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload size={13} />
                <span>Upload PYQ / JSON</span>
              </button>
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
              ? "Click Upload PYQ / JSON to upload a previous year paper (JSON or PDF) — every paper you import will show up cleanly here year-wise."
              : "Try clearing your search or exam/year filter."}
          </p>
          <button
            type="button"
            onClick={() => setShowUploadModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2D3A4A] text-white text-xs font-semibold hover:bg-[#1E293B] cursor-pointer"
          >
            <Upload size={14} /> Upload PYQ / JSON
          </button>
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
        </>
      )}

      {printableMode && printableData && (
        <PrintableExamPaper
          isOpen={true}
          onClose={() => {
            setPrintableMode(null)
            setPrintableData(null)
          }}
          questions={printableData.questions}
          examTitle={printableData.paper.pyqReference}
          subject={printableData.paper.subjects.join(", ") || "All Subjects"}
          examTarget={printableData.paper.examTargets[0] || "MHT_CET"}
          grade="11 & 12"
          durationMinutes={printableData.questions.length >= 140 ? 180 : 90}
          defaultMode={printableMode}
          instituteName="PYQ Question Bank"
        />
      )}

      <QuestionBankUploadModal
        isOpen={showUploadModal}
        onClose={() => setShowUploadModal(false)}
        onSaved={handleUploadSaved}
        initialExamTargets={DEFAULT_UPLOAD_EXAMS}
        initialScope="full_set"
        initialIsPYQ={true}
      />

      <QuestionBankQuestionEditorModal
        question={editingQuestion}
        mode="edit"
        saving={savingQuestionEdit}
        onClose={() => setEditingQuestion(null)}
        onChange={setEditingQuestion}
        onSubmit={handleSaveEditedQuestion}
      />

      <style>{`
        @keyframes uploadedPaperGlow {
          0% {
            box-shadow: 0 0 0 0 rgba(50, 65, 88, 0.45), 0 8px 24px -6px rgba(50, 65, 88, 0.25);
          }
          25% {
            box-shadow: 0 0 0 8px rgba(50, 65, 88, 0.16), 0 12px 32px -4px rgba(50, 65, 88, 0.34);
          }
          50% {
            box-shadow: 0 0 0 2px rgba(50, 65, 88, 0.28), 0 8px 24px -6px rgba(50, 65, 88, 0.22);
          }
          75% {
            box-shadow: 0 0 0 7px rgba(50, 65, 88, 0.14), 0 10px 28px -4px rgba(50, 65, 88, 0.28);
          }
          100% {
            box-shadow: 0 0 0 0 rgba(50, 65, 88, 0), 0 4px 12px -4px rgba(50, 65, 88, 0.12);
          }
        }
        .uploaded-paper-glow {
          animation: uploadedPaperGlow 2s ease-in-out 3;
        }
      `}</style>
    </div>
  )
}

export default function UploadedPapersPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Loading Uploaded Papers...</div>}>
      <UploadedPapersPageInner />
    </Suspense>
  )
}

