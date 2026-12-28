"use client"

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import {
  BookOpen,
  Upload,
  Plus,
  Search,
  Filter,
  ChevronDown,
  X,
  CheckCircle2,
  Loader2,
  Trash2,
  Edit3,
  FileSpreadsheet,
  Sparkles,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Check,
  ImagePlus,
  Eraser,
  ArrowLeftRight,
  Copy,
} from "lucide-react"
import { toast } from "sonner"
import { Toaster } from "@/components/ui/toaster"
import { CHAPTERS_DATABASE, EXAM_TARGETS, type CompetitiveSubject } from "@/lib/curriculumData"
import { PYQ_YEAR_OPTIONS } from "@/lib/pyqYears"
import {
  extractPaperMetaFromText,
  isBankOptionMarkedCorrect,
  sanitizeExtractedQuestionText,
  suggestPaperReferenceFromFilename,
} from "@/lib/questionBankClientUtils"
import { cleanDiagramPixelsAndGetTrim } from "@/lib/pdfDiagramUtils"
import { extractQuestionsFromPdfInBrowser } from "@/lib/pdfClientExtractor"
import { MathRenderer } from "@/components/exam/MathRenderer"
import { QuestionDiagram } from "@/components/exam/QuestionDiagram"

async function readImageFileAsCleanDataUrl(file: File): Promise<string> {
  const objUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error("Could not read selected image"))
      el.src = objUrl
    })

    const maxW = 820
    const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1
    const w = Math.max(1, Math.round(img.naturalWidth * scale))
    const h = Math.max(1, Math.round(img.naturalHeight * scale))

    const canvas = document.createElement("canvas")
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("Canvas context unavailable")

    ctx.fillStyle = "#ffffff"
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)

    let dataUrl = ""
    try {
      const imgData = ctx.getImageData(0, 0, w, h)
      const cleanRes = cleanDiagramPixelsAndGetTrim(imgData.data, w, h, { snappedToEmbedded: true })
      if (cleanRes.cleanedApplied && cleanRes.trimBox) {
        ctx.putImageData(imgData, 0, 0)
        const out = document.createElement("canvas")
        const pad = 8
        out.width = cleanRes.trimBox.w + pad * 2
        out.height = cleanRes.trimBox.h + pad * 2
        const outCtx = out.getContext("2d")
        if (outCtx) {
          outCtx.fillStyle = "#ffffff"
          outCtx.fillRect(0, 0, out.width, out.height)
          outCtx.drawImage(
            canvas,
            cleanRes.trimBox.x,
            cleanRes.trimBox.y,
            cleanRes.trimBox.w,
            cleanRes.trimBox.h,
            pad,
            pad,
            cleanRes.trimBox.w,
            cleanRes.trimBox.h
          )
          const png = out.toDataURL("image/png")
          dataUrl = png.length <= 95_000 ? png : out.toDataURL("image/jpeg", 0.9)
          out.width = 0
          out.height = 0
        }
      }
    } catch {
      // Fallback to direct canvas export
    }

    if (!dataUrl) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.9)
    }
    canvas.width = 0
    canvas.height = 0
    return dataUrl
  } finally {
    URL.revokeObjectURL(objUrl)
  }
}

interface BankQuestionRow {
  _id?: string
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
    id: number
    label?: string
    answer: string
    alsoAccept?: string[]
    caseInsensitive?: boolean
  }>
  explanation: string
  marks: number
  negativeMark: number
  stemHash?: string
  answerNeedsReview?: boolean
  alreadyExists?: boolean
}

const SUBJECT_OPTIONS: CompetitiveSubject[] = ["Physics", "Chemistry", "Mathematics", "Biology"]

const CHATGPT_JSON_PROMPT = `Read the attached PYQ question paper PDF visually page by page (do NOT rely only on plain text extraction because math/chemistry formulas may be vector graphics or images).

Extract ALL questions from the PDF in order (every single subject and every question, without skipping any) into a single strictly valid, downloadable JSON file.

Strict rules:
1. Keep exact question wording and all options verbatim — do NOT paraphrase, shorten, or skip any question.
2. Wrap all math, physics, and chemistry formulas in $...$ using KaTeX-compatible LaTeX, and double-escape every backslash in JSON (e.g. \\\\frac, \\\\mathrm, \\\\text, \\\\times, \\\\sqrt, \\\\rightarrow).
3. Match every question strictly to the official Answer Key inside the PDF (do NOT guess answers). Set "correctAnswer" to the option letter ("A", "B", "C", or "D") for MCQs, or the exact numerical value string for numerical questions (with "questionFormat": "fib").
4. If an answer key entry is missing / says "Scan QR" / "Bonus" / "Dropped", set "answerNeedsReview": true and leave "correctAnswer": "" (or add your solved suggestion in "explanation").
5. Detect the exam automatically into "examTargets": ["MHT_CET"] (PCM), ["MHT_CET_PCB"] (PCB), ["JEE_MAIN"], ["JEE_ADVANCED"], or ["NEET"]. Detect "pyqYear" (integer) and "pyqReference" (exact paper + date + shift name from the PDF cover/footer).
6. Set exact "subject" ("Physics", "Chemistry", "Mathematics", or "Biology"), accurate "classLevel" ("11" or "12"), and standard NCERT/HSC "chapter" name.
7. Set marking scheme per exam:
   - MHT_CET (PCM): Mathematics marks=2, Physics/Chemistry marks=1, negativeMark=0
   - MHT_CET_PCB (PCB): Physics/Chemistry/Biology marks=1, negativeMark=0
   - JEE_MAIN / JEE_ADVANCED / NEET: marks=4, negativeMark=1 (unless PDF states otherwise)
8. For any question containing a diagram/figure, set "questionFormat": "diagram" and keep exact text. If the 4 options themselves are diagrams, set "options": ["Option A", "Option B", "Option C", "Option D"].
9. Before outputting, verify the JSON count equals the exact total number of questions in the PDF with no duplicates or missing numbers, and validate that the JSON parses cleanly.

Use this exact schema for every item:
{
  "questionNumber": 1,
  "examTargets": ["MHT_CET"],
  "subject": "Chemistry",
  "classLevel": "12",
  "chapter": "Chapter Name",
  "isPYQ": true,
  "pyqYear": 2025,
  "pyqReference": "Exact Paper Title Date Shift",
  "questionFormat": "mcq_single",
  "difficulty": "medium",
  "questionText": "...",
  "options": ["...", "...", "...", "..."],
  "correctAnswer": "A",
  "marks": 1,
  "negativeMark": 0,
  "answerNeedsReview": false
}

Output ONLY the downloadable valid JSON array (no extra text). If the output is too long for one response, use Python/Code Interpreter to write the complete JSON to a .json file and give me the download link.`

const FORMAT_OPTIONS = [
  { value: "mcq_single", label: "MCQ (Single Correct)" },
  { value: "mcq_multi", label: "MCQ (Multiple Correct)" },
  { value: "assertion", label: "Assertion & Reason" },
  { value: "diagram", label: "Diagram / Visual" },
  { value: "true_false", label: "True / False" },
  { value: "fib", label: "Fill in the Blanks" },
  { value: "descriptive", label: "Descriptive" },
]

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

  // Upload / Parse Modal
  const [showImportModal, setShowImportModal] = useState(initialOpenUpload)
  const importFileRef = useRef<HTMLInputElement>(null)
  const importScrollRef = useRef<HTMLDivElement>(null)
  const [importFile, setImportFile] = useState<File | null>(null)
  const [importRawText, setImportRawText] = useState("")
  const [importExamTargets, setImportExamTargets] = useState<string[]>(
    matchedInitialChapter?.exams?.length
      ? [...matchedInitialChapter.exams]
      : initialExamParam
        ? [initialExamParam]
        : ["NEET"]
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
  const [importPyqYear, setImportPyqYear] = useState<string>("2025")
  const [importPyqReference, setImportPyqReference] = useState<string>("")
  const [importDifficulty, setImportDifficulty] = useState<"easy" | "medium" | "hard">("medium")
  const [importParseMode, setImportParseMode] = useState<"smart_ai" | "pattern">("smart_ai")
  const [parsingImport, setParsingImport] = useState(false)
  const [parseProgressText, setParseProgressText] = useState("")
  const [parseMethodLabel, setParseMethodLabel] = useState("")
  const [previewItems, setPreviewItems] = useState<BankQuestionRow[]>([])
  const [previewSubjectFilter, setPreviewSubjectFilter] = useState<string>("all")
  const [previewOnlyReview, setPreviewOnlyReview] = useState(false)
  const [previewFromJson, setPreviewFromJson] = useState(false)
  const [jsonMetaSummary, setJsonMetaSummary] = useState<{
    count: number
    subjects: string[]
    needsReview: number
  } | null>(null)
  const [previewSelected, setPreviewSelected] = useState<Set<number>>(new Set())
  const [pendingAnswerTick, setPendingAnswerTick] = useState<{ previewIdx: number; optIdx: number } | null>(null)
  const [savingImport, setSavingImport] = useState(false)
  const [editingPreviewIndex, setEditingPreviewIndex] = useState<number | null>(null)

  // Add / Edit DB Modal
  const [modalQuestion, setModalQuestion] = useState<BankQuestionRow | null>(null)
  const [modalMode, setModalMode] = useState<"add" | "edit" | "preview">("add")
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

  const importChaptersList = useMemo(() => {
    return CHAPTERS_DATABASE.filter((ch) => {
      if (ch.subject !== importSubject) return false
      if (importClassLevel && ch.grade !== importClassLevel) return false
      return true
    })
  }, [importSubject, importClassLevel])

  const modalChaptersList = useMemo(() => {
    if (!modalQuestion) return []
    return CHAPTERS_DATABASE.filter((ch) => ch.subject === modalQuestion.subject)
  }, [modalQuestion])

  const toggleImportExamTarget = (id: string) => {
    setImportExamTargets((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((x) => x !== id)
          : prev
        : [...prev, id]
    )
  }

  const previewNeedsReviewCount = useMemo(
    () => previewItems.filter((it) => Boolean(it.answerNeedsReview)).length,
    [previewItems]
  )

  const previewPaperMeta = useMemo(() => {
    const firstPyq = previewItems.find((it) => it.pyqReference?.trim())
    const title =
      (previewFromJson ? firstPyq?.pyqReference?.trim() : "") ||
      importPyqReference.trim() ||
      firstPyq?.pyqReference?.trim() ||
      ""
    const year =
      (previewFromJson ? firstPyq?.pyqYear : null) ||
      (importIsPYQ && importPyqYear ? Number(importPyqYear) : null) ||
      firstPyq?.pyqYear ||
      null
    const examId =
      (previewFromJson ? firstPyq?.examTargets?.[0] : "") ||
      importExamTargets[0] ||
      ""
    const examTitle = EXAM_TARGETS.find((ex) => ex.id === examId)?.title || ""
    return { title, year, examTitle }
  }, [previewItems, previewFromJson, importPyqReference, importIsPYQ, importPyqYear, importExamTargets])

  const togglePreviewOnlyReview = () => {
    setPendingAnswerTick(null)
    setPreviewOnlyReview((prev) => !prev)
    importScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" })
  }

  const resetImportModal = () => {
    setImportFile(null)
    setImportRawText("")
    setImportPyqReference("")
    setPreviewItems([])
    setPreviewSubjectFilter("all")
    setPreviewOnlyReview(false)
    setPreviewFromJson(false)
    setJsonMetaSummary(null)
    setPreviewSelected(new Set())
    setPendingAnswerTick(null)
    setParseMethodLabel("")
    if (importFileRef.current) importFileRef.current.value = ""
  }

  const handleCopyChatGptPrompt = async () => {
    try {
      await navigator.clipboard.writeText(CHATGPT_JSON_PROMPT)
      toast.success("ChatGPT JSON prompt copied! Attach your PDF in ChatGPT and paste it.")
    } catch {
      toast.error("Could not copy to clipboard — please allow clipboard access.")
    }
  }

  const handleSelectImportFile = async (file: File | null) => {
    setImportFile(file)
    setJsonMetaSummary(null)
    if (!file) return

    if (file.name.toLowerCase().endsWith(".json")) {
      try {
        const text = await file.text()
        const parsed = JSON.parse(text)
        const arr: Array<Record<string, unknown>> = Array.isArray(parsed)
          ? parsed
          : parsed && typeof parsed === "object" && Array.isArray((parsed as any).questions)
            ? (parsed as any).questions
            : []
        if (arr.length === 0) {
          toast.error("JSON file has no questions array.")
          return
        }
        const first = arr[0] || {}
        const subjectsFound = Array.from(
          new Set(arr.map((q) => String(q?.subject || "").trim()).filter(Boolean))
        )
        const examsFound = Array.from(
          new Set(
            arr.flatMap((q) =>
              Array.isArray(q?.examTargets)
                ? q.examTargets.map((e) => String(e || "").trim()).filter(Boolean)
                : []
            )
          )
        )
        const validExamIds = examsFound.filter((e) => EXAM_TARGETS.some((t) => t.id === e))
        if (validExamIds.length > 0) setImportExamTargets(validExamIds)

        if (subjectsFound.length > 1) {
          setUploadScope("full_set")
        } else if (subjectsFound.length === 1 && SUBJECT_OPTIONS.includes(subjectsFound[0] as CompetitiveSubject)) {
          setUploadScope("subject_wise")
          setImportSubject(subjectsFound[0] as CompetitiveSubject)
        }

        const yrVal = Number(first.pyqYear ?? first.year ?? 0)
        const hasPyqFlag = arr.some((q) => q?.isPYQ === true) || (yrVal >= 1999 && yrVal <= 2026)
        setImportIsPYQ(hasPyqFlag)
        if (yrVal >= 1999 && yrVal <= 2026) setImportPyqYear(String(Math.round(yrVal)))

        const refStr = String(first.pyqReference || "").trim()
        if (refStr) {
          setImportPyqReference(refStr)
        } else {
          setImportPyqReference(
            suggestPaperReferenceFromFilename(
              file.name,
              validExamIds.length > 0 ? validExamIds : importExamTargets,
              yrVal >= 1999 && yrVal <= 2026 ? yrVal : null
            )
          )
        }

        const needsReview = arr.filter(
          (q) => Boolean(q?.answerNeedsReview) || !String(q?.correctAnswer ?? "").trim()
        ).length
        setJsonMetaSummary({ count: arr.length, subjects: subjectsFound, needsReview })
        toast.success(
          `JSON ready: ${arr.length} questions detected${refStr ? ` (${refStr})` : ""}${
            needsReview > 0 ? ` · ${needsReview} flagged for review` : ""
          }`
        )
      } catch (err: any) {
        toast.error(`Invalid JSON file: ${err?.message || "syntax error"}. Check escaped LaTeX backslashes.`)
      }
      return
    }

    const meta = extractPaperMetaFromText(file.name)
    if (meta.examTarget && (!importExamTargets.length || importExamTargets.length === 1)) {
      setImportExamTargets([meta.examTarget])
    }
    const nextYr = meta.pyqYear ? String(meta.pyqYear) : importPyqYear
    if (meta.pyqYear) {
      setImportPyqYear(String(meta.pyqYear))
      setImportIsPYQ(true)
    }
    const suggestedRef = suggestPaperReferenceFromFilename(
      file.name,
      meta.examTarget ? [meta.examTarget] : importExamTargets,
      nextYr ? Number(nextYr) : null
    )
    setImportPyqReference((prev) => prev.trim() || suggestedRef)
  }

  const openManualUploadModal = (examId = "MHT_CET", scope: "full_set" | "subject_wise" = "full_set") => {
    resetImportModal()
    setImportExamTargets([examId])
    setUploadScope(scope)
    setImportClassLevel("")
    setImportChapter("")
    setImportIsPYQ(true)
    const examMeta = EXAM_TARGETS.find((e) => e.id === examId)
    if (examMeta?.subjects?.length) {
      setImportSubject(examMeta.subjects[0])
    }
    setShowImportModal(true)
  }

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

  const handleParseDocument = async () => {
    if (!importFile && !importRawText.trim()) {
      toast.error("Please select a PDF, Word (.docx), Excel/CSV, or JSON file, or paste questions text.")
      return
    }
    const resolvedPaperRef = importIsPYQ
      ? importPyqReference.trim() ||
        (importFile
          ? suggestPaperReferenceFromFilename(
              importFile.name,
              importExamTargets,
              importPyqYear ? Number(importPyqYear) : null
            )
          : "")
      : importPyqReference.trim()

    setParsingImport(true)
    setParseProgressText("")
    try {
      if (importFile && importFile.name.toLowerCase().endsWith(".pdf") && importParseMode === "smart_ai") {
        try {
          const pdfRes = await extractQuestionsFromPdfInBrowser({
            file: importFile,
            uploadScope,
            examTargets: importExamTargets,
            subject: uploadScope === "full_set" ? "AUTO" : importSubject,
            classLevel: uploadScope === "subject_wise" ? importClassLevel || undefined : undefined,
            chapter: uploadScope === "subject_wise" ? importChapter || undefined : undefined,
            lockChapter: uploadScope === "subject_wise" && Boolean(importChapter),
            isPYQ: importIsPYQ,
            pyqYear: importIsPYQ && importPyqYear ? Number(importPyqYear) : null,
            pyqReference: resolvedPaperRef || undefined,
            difficulty: importDifficulty,
            onProgress: (prog) => setParseProgressText(prog.message),
          })
          if (pdfRes.questions.length > 0) {
            const extracted = pdfRes.questions as unknown as BankQuestionRow[]
            setPreviewItems(extracted)
            setPreviewSubjectFilter("all")
            setPreviewOnlyReview(false)
            setPendingAnswerTick(null)
            setParseMethodLabel(pdfRes.extractionMethod)
            const newIndices = new Set<number>()
            extracted.forEach((q, idx) => {
              if (!q.alreadyExists) newIndices.add(idx)
            })
            setPreviewSelected(newIndices)
            const missingList = Array.isArray(pdfRes.missingQuestionNumbers)
              ? pdfRes.missingQuestionNumbers
              : []
            const missingNote =
              missingList.length > 0
                ? ` · Missing: ${missingList
                    .slice(0, 8)
                    .map((n) => `Q${n}`)
                    .join(", ")}${missingList.length > 8 ? ` +${missingList.length - 8} more` : ""}`
                : ""
            const summaryMsg = `Extracted ${extracted.length} question(s) visually${
              pdfRes.recoveredCount ? ` (${pdfRes.recoveredCount} skipped Q recovered)` : ""
            }${
              pdfRes.answerKeyCount > 0 ? ` (${pdfRes.answerKeyCount} answers auto-merged)` : ""
            }${pdfRes.duplicateCount > 0 ? ` · ${pdfRes.duplicateCount} already in bank` : ""}${
              pdfRes.failedBatchCount > 0
                ? ` · ${pdfRes.failedBatchCount} batch skipped (${pdfRes.lastError ? pdfRes.lastError.slice(0, 90) : "timeout"})`
                : ""
            }${missingNote}!`
            if (missingList.length > 0) {
              toast.warning(summaryMsg)
            } else {
              toast.success(summaryMsg)
            }
            return
          }
        } catch (clientErr) {
          console.warn("[QuestionBank] Client visual PDF extractor fell back to server:", clientErr)
          setParseProgressText("Retrying via server extractor...")
        }
      }

      const fd = new FormData()
      if (importFile) fd.append("file", importFile)
      if (importRawText.trim()) fd.append("rawText", importRawText.trim())
      fd.append("uploadScope", uploadScope)
      fd.append("examTargets", JSON.stringify(importExamTargets))
      fd.append("subject", uploadScope === "full_set" ? "AUTO" : importSubject)
      if (uploadScope === "subject_wise" && importClassLevel) fd.append("classLevel", importClassLevel)
      if (uploadScope === "subject_wise" && importChapter) fd.append("chapter", importChapter)
      fd.append("isPYQ", String(importIsPYQ))
      if (importIsPYQ && importPyqYear) fd.append("pyqYear", importPyqYear)
      if (resolvedPaperRef) fd.append("pyqReference", resolvedPaperRef)
      fd.append("difficulty", importDifficulty)
      fd.append("parseMode", importParseMode)

      const res = await fetch("/api/admin/question-bank/parse", {
        method: "POST",
        credentials: "include",
        body: fd,
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to parse questions")

      const extracted: BankQuestionRow[] = Array.isArray(data.questions) ? data.questions : []
      const isJsonFile = Boolean(importFile && importFile.name.toLowerCase().endsWith(".json"))
      setPreviewItems(extracted)
      setPreviewSubjectFilter("all")
      setPreviewOnlyReview(false)
      setPreviewFromJson(isJsonFile)
      setPendingAnswerTick(null)
      setParseMethodLabel(data.extractionMethod || "")
      const newIndices = new Set<number>()
      extracted.forEach((q, idx) => {
        if (!q.alreadyExists) newIndices.add(idx)
      })
      setPreviewSelected(newIndices)
      const reviewNote =
        Number(data.needsReviewCount || 0) > 0 ? ` · ${data.needsReviewCount} need answer review` : ""
      toast.success(
        `Extracted ${extracted.length} question(s)${isJsonFile ? " from JSON" : ""}${reviewNote}${
          data.duplicateCount > 0 ? ` (${data.duplicateCount} already in bank)` : ""
        }!`
      )
    } catch (err: any) {
      toast.error(err?.message || "Failed to parse document")
    } finally {
      setParsingImport(false)
      setParseProgressText("")
    }
  }

  const handlePreviewSelectCorrectOption = (previewIdx: number, optIdx: number) => {
    const targetQ = previewItems[previewIdx]
    if (!targetQ) return
    const optText = String(targetQ.options?.[optIdx] || "")
    if (isBankOptionMarkedCorrect(targetQ, optText, optIdx)) {
      if (pendingAnswerTick?.previewIdx === previewIdx) setPendingAnswerTick(null)
      return
    }
    setPendingAnswerTick({ previewIdx, optIdx })
  }

  const confirmPendingAnswerTick = () => {
    if (!pendingAnswerTick) return
    const { previewIdx, optIdx } = pendingAnswerTick
    const targetQ = previewItems[previewIdx]
    if (!targetQ) {
      setPendingAnswerTick(null)
      return
    }
    const letter = ["A", "B", "C", "D"][optIdx] || String(optIdx + 1)
    const label = `Option ${letter}`
    const optText = String(targetQ.options?.[optIdx] || "").trim()
    const nextAnswer = optText || label
    const nextItems = previewItems.map((q, i) =>
      i === previewIdx ? { ...q, correctAnswer: nextAnswer, answerNeedsReview: false } : q
    )
    const remainingReview = nextItems.filter((it) => Boolean(it.answerNeedsReview)).length
    setPreviewItems(nextItems)
    setPendingAnswerTick(null)
    if (previewOnlyReview && remainingReview === 0) {
      setPreviewOnlyReview(false)
      toast.success(`Q${targetQ.questionNumber || previewIdx + 1} set to Option ${letter} · All flagged answers reviewed!`)
    } else {
      toast.success(`Q${targetQ.questionNumber || previewIdx + 1} answer confirmed as Option ${letter}`)
    }
  }

  const handlePreviewRemoveItem = (previewIdx: number) => {
    setPreviewItems((prev) => prev.filter((_, i) => i !== previewIdx))
    setPreviewSelected((prev) => {
      const next = new Set<number>()
      prev.forEach((selectedIdx) => {
        if (selectedIdx < previewIdx) next.add(selectedIdx)
        else if (selectedIdx > previewIdx) next.add(selectedIdx - 1)
      })
      return next
    })
    setPendingAnswerTick((prev) => {
      if (!prev) return null
      if (prev.previewIdx === previewIdx) return null
      if (prev.previewIdx > previewIdx) return { ...prev, previewIdx: prev.previewIdx - 1 }
      return prev
    })
    toast.success("Removed question from upload preview")
  }

  const handlePreviewClearStemDiagram = (previewIdx: number) => {
    setPreviewItems((prev) =>
      prev.map((q, i) => {
        if (i !== previewIdx) return q
        const hasOptImgs = Boolean(q.optionImages?.some(Boolean))
        return {
          ...q,
          questionImage: "",
          questionFormat: !hasOptImgs && q.questionFormat === "diagram" ? "mcq_single" : q.questionFormat,
        }
      })
    )
    toast.success("Removed question diagram from preview")
  }

  const handleModalImageUploadOrPaste = async (
    target: { kind: "stem" } | { kind: "option"; index: number },
    file: File
  ) => {
    try {
      const dataUrl = await readImageFileAsCleanDataUrl(file)
      setModalQuestion((prev) => {
        if (!prev) return prev
        if (target.kind === "stem") {
          return {
            ...prev,
            questionImage: dataUrl,
            questionFormat: prev.questionFormat === "mcq_single" ? "diagram" : prev.questionFormat,
          }
        }
        const nextOpts = [...(prev.options || ["", "", "", ""])]
        while (nextOpts.length < 4) {
          nextOpts.push(`Option ${["A", "B", "C", "D"][nextOpts.length]}`)
        }
        if (!nextOpts[target.index]?.trim()) {
          nextOpts[target.index] = `Option ${["A", "B", "C", "D"][target.index] || target.index + 1}`
        }
        const nextOptImgs = [...(prev.optionImages || ["", "", "", ""])]
        while (nextOptImgs.length < 4) nextOptImgs.push("")
        nextOptImgs[target.index] = dataUrl
        return {
          ...prev,
          options: nextOpts,
          optionImages: nextOptImgs,
          questionFormat: prev.questionFormat === "mcq_single" ? "diagram" : prev.questionFormat,
        }
      })
      toast.success(
        target.kind === "stem"
          ? "Updated question diagram image"
          : `Updated Option ${["A", "B", "C", "D"][target.index]} image`
      )
    } catch (err: any) {
      toast.error(err?.message || "Could not load image")
    }
  }

  const handleModalSwapOption = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return
    setModalQuestion((prev) => {
      if (!prev) return prev
      const nextOpts = [...(prev.options || ["", "", "", ""])]
      while (nextOpts.length < 4) nextOpts.push(`Option ${["A", "B", "C", "D"][nextOpts.length]}`)
      const nextImgs = [...(prev.optionImages || ["", "", "", ""])]
      while (nextImgs.length < 4) nextImgs.push("")

      const tmpImg = nextImgs[fromIdx]
      nextImgs[fromIdx] = nextImgs[toIdx]
      nextImgs[toIdx] = tmpImg

      const fromIsGeneric = /^Option\s+[A-D]$/i.test(nextOpts[fromIdx].trim())
      const toIsGeneric = /^Option\s+[A-D]$/i.test(nextOpts[toIdx].trim())
      if (!fromIsGeneric || !toIsGeneric) {
        const tmpText = nextOpts[fromIdx]
        nextOpts[fromIdx] = nextOpts[toIdx]
        nextOpts[toIdx] = tmpText
      }

      // Keep ticked correctAnswer aligned with whichever slot moved
      let nextAns = prev.correctAnswer
      if (typeof prev.correctAnswer === "string") {
        const wasFrom = isBankOptionMarkedCorrect(prev, prev.options?.[fromIdx] || "", fromIdx)
        const wasTo = isBankOptionMarkedCorrect(prev, prev.options?.[toIdx] || "", toIdx)
        if (wasFrom && !wasTo) {
          nextAns = nextOpts[toIdx]?.trim() || `Option ${["A", "B", "C", "D"][toIdx]}`
        } else if (wasTo && !wasFrom) {
          nextAns = nextOpts[fromIdx]?.trim() || `Option ${["A", "B", "C", "D"][fromIdx]}`
        }
      }

      return { ...prev, options: nextOpts, optionImages: nextImgs, correctAnswer: nextAns }
    })
    toast.success(`Swapped Option ${["A", "B", "C", "D"][fromIdx]} and Option ${["A", "B", "C", "D"][toIdx]}`)
  }

  const handleModalClipboardPaste = (
    e: React.ClipboardEvent,
    target: { kind: "stem" } | { kind: "option"; index: number }
  ) => {
    const items = Array.from(e.clipboardData?.items || [])
    const imgItem = items.find((it) => it.type.startsWith("image/"))
    if (!imgItem) return
    e.preventDefault()
    const file = imgItem.getAsFile()
    if (file) void handleModalImageUploadOrPaste(target, file)
  }

  const handleSavePreviewToBank = async () => {
    if (pendingAnswerTick !== null) {
      toast.warning("Please confirm or cancel the pending answer selection before saving.")
      return
    }
    const selectedQuestions = previewItems.filter((_, idx) => previewSelected.has(idx))
    if (selectedQuestions.length === 0) {
      toast.error("Select at least one question to import.")
      return
    }
    const resolvedPaperRef = importIsPYQ
      ? importPyqReference.trim() ||
        (importFile
          ? suggestPaperReferenceFromFilename(
              importFile.name,
              importExamTargets,
              importPyqYear ? Number(importPyqYear) : null
            )
          : "")
      : importPyqReference.trim()

    setSavingImport(true)
    try {
      const res = await fetch("/api/admin/question-bank", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          questions: selectedQuestions,
          sourceFile: importFile?.name || "Pasted Import",
          preferItemMetadata: previewFromJson,
          defaults: {
            examTargets: importExamTargets,
            subject: uploadScope === "full_set" ? "AUTO" : importSubject,
            classLevel: uploadScope === "subject_wise" ? importClassLevel || undefined : undefined,
            chapter: uploadScope === "subject_wise" ? importChapter || undefined : undefined,
            lockChapter: uploadScope === "subject_wise" && Boolean(importChapter),
            isPYQ: importIsPYQ,
            pyqYear: importIsPYQ && importPyqYear ? Number(importPyqYear) : null,
            ...(resolvedPaperRef ? { pyqReference: resolvedPaperRef } : {}),
          },
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to save questions")

      const firstSavedPyq = selectedQuestions.find((q) => q.isPYQ || Boolean(q.pyqReference?.trim()))
      const effectiveIsPyq = previewFromJson
        ? Boolean(firstSavedPyq?.isPYQ ?? importIsPYQ)
        : importIsPYQ
      const targetPaperRef =
        (previewFromJson && firstSavedPyq?.pyqReference?.trim()) || resolvedPaperRef
      const targetPaperYear =
        (previewFromJson && firstSavedPyq?.pyqYear) ||
        (importIsPYQ && importPyqYear ? Number(importPyqYear) : null)

      toast.success(
        `Saved ${data.insertedCount} question(s) to Question Bank${
          data.skippedDuplicates > 0 ? ` (${data.skippedDuplicates} duplicates skipped)` : ""
        }!`
      )
      setShowImportModal(false)
      resetImportModal()

      if (effectiveIsPyq && targetPaperRef) {
        const qp = new URLSearchParams()
        qp.set("highlight", targetPaperRef)
        if (targetPaperYear) qp.set("highlightYear", String(targetPaperYear))
        if (data.insertedCount !== undefined) qp.set("savedCount", String(data.insertedCount))
        if (data.skippedDuplicates > 0) qp.set("skippedDuplicates", String(data.skippedDuplicates))
        router.push(`/admin/uploaded-papers?${qp.toString()}`)
        return
      }
      loadBank(1)
    } catch (err: any) {
      toast.error(err?.message || "Failed to save imported questions")
    } finally {
      setSavingImport(false)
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

  const handleSaveModalQuestion = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!modalQuestion) return

    if (modalMode === "preview" && editingPreviewIndex !== null) {
      setPreviewItems((prev) =>
        prev.map((it, i) => (i === editingPreviewIndex ? { ...modalQuestion, answerNeedsReview: false } : it))
      )
      setEditingPreviewIndex(null)
      setModalQuestion(null)
      toast.success("Updated extracted question preview")
      return
    }

    setSavingModal(true)
    try {
      const isEdit = modalMode === "edit" && Boolean(modalQuestion._id)
      const res = await fetch("/api/admin/question-bank", {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(isEdit ? { id: modalQuestion._id, ...modalQuestion } : { question: modalQuestion }),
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
            Upload previous year PDFs or add single questions for{" "}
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
          <button
            type="button"
            onClick={() => openManualUploadModal("MHT_CET", "full_set")}
            className="rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white bg-[#2D3A4A] hover:bg-[#1E293B] shadow-xs transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Upload size={13} />
            <span>Upload PYQ / JSON</span>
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
            Upload your 1999–2026 PYQ or chapter-wise PDF, Word (.docx), Excel, or JSON files to populate the instant Question Bank.
          </p>
          <button
            type="button"
            onClick={() => {
              resetImportModal()
              setShowImportModal(true)
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2D3A4A] text-white text-xs font-semibold hover:bg-[#1E293B] cursor-pointer"
          >
            <Upload size={14} /> Upload First Document
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item, idx) => {
            const id = String(item._id || idx)
            const checked = item._id ? selectedIds.has(item._id) : false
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
                    <span className="px-2 py-0.5 rounded-md bg-[#eaf0f8] text-[#324158] text-[11px] font-bold">
                      {item.subject} · Class {item.classLevel}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold">
                      {item.chapter}
                    </span>
                    {item.examTargets.map((ex) => (
                      <span
                        key={ex}
                        className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200/70 text-[10px] font-semibold"
                      >
                        {ex.replace("_", " ")}
                      </span>
                    ))}
                    {item.isPYQ && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                        {item.pyqReference || (item.pyqYear ? `PYQ ${item.pyqYear}` : "PYQ")}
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

                {item.options && item.options.length > 0 && (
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
                            {isCorrect ? "✓" : label}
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

      {/* Upload & Parse Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-900">
                  Implement PYQ Set or Chapter Questions
                </h2>
                {previewPaperMeta.title ? (
                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                    <span className="text-xs font-semibold text-[#324158] break-words">
                      {previewPaperMeta.title}
                    </span>
                    {previewPaperMeta.examTitle && (
                      <span className="px-1.5 py-0.5 rounded bg-[#eaf0f8] text-[#2D3A4A] text-[10px] font-bold">
                        {previewPaperMeta.examTitle}
                      </span>
                    )}
                    {previewPaperMeta.year && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold">
                        {previewPaperMeta.year}
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    1. Choose Exam &amp; Year → 2. Upload Paper (PDF / Word / Excel / JSON) → 3. Save directly to Question Bank.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div ref={importScrollRef} className="p-6 overflow-y-auto space-y-5 flex-1">
              {previewItems.length === 0 ? (
                <>
                  {/* Upload Scope Selector: Subject-wise vs Full Question Set */}
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                      Upload Scope
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setUploadScope("subject_wise")}
                        className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer ${
                          uploadScope === "subject_wise"
                            ? "bg-white border-[#2D3A4A] ring-1 ring-[#2D3A4A] shadow-2xs"
                            : "bg-slate-50/70 border-slate-200 hover:bg-white"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs sm:text-[13px] font-bold text-slate-900">
                            Subject-wise Questions
                          </span>
                          <span
                            className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                              uploadScope === "subject_wise" ? "bg-[#2D3A4A] border-[#2D3A4A] text-white" : "border-slate-300"
                            }`}
                          >
                            {uploadScope === "subject_wise" && <CheckCircle2 size={11} />}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1">
                          Upload questions for one subject (e.g. Physics only or Chapter-wise bank).
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setUploadScope("full_set")}
                        className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer ${
                          uploadScope === "full_set"
                            ? "bg-white border-[#2D3A4A] ring-1 ring-[#2D3A4A] shadow-2xs"
                            : "bg-slate-50/70 border-slate-200 hover:bg-white"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs sm:text-[13px] font-bold text-slate-900">
                            Full Question Set (All Subjects)
                          </span>
                          <span
                            className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                              uploadScope === "full_set" ? "bg-[#2D3A4A] border-[#2D3A4A] text-white" : "border-slate-300"
                            }`}
                          >
                            {uploadScope === "full_set" && <CheckCircle2 size={11} />}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1">
                          Upload a complete paper (NEET / JEE / CET). Auto-detects Physics, Chemistry, Biology &amp; Maths.
                        </p>
                      </button>
                    </div>
                  </div>

                  {/* Exam Targets Multi-check */}
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                      Applicable Exams
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {EXAM_TARGETS.map((ex) => {
                        const active = importExamTargets.includes(ex.id)
                        return (
                          <button
                            key={ex.id}
                            type="button"
                            onClick={() => toggleImportExamTarget(ex.id)}
                            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
                              active
                                ? "bg-[#2D3A4A] text-white border-[#2D3A4A]"
                                : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                            }`}
                          >
                            {ex.title}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* Defaults Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {uploadScope === "subject_wise" ? (
                      <>
                        {importChapter && (
                          <div className="sm:col-span-2 lg:col-span-3 rounded-xl bg-emerald-50/80 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                            <span>
                              <strong>Uploading to Chapter:</strong> {importChapter} ({importSubject}
                              {importClassLevel ? ` · Class ${importClassLevel}` : ""}) — All extracted questions will stay in this chapter.
                            </span>
                            <Link
                              href="/admin/chapter-wise"
                              onClick={() => setShowImportModal(false)}
                              className="underline font-semibold text-emerald-800 shrink-0"
                            >
                              Change Chapter
                            </Link>
                          </div>
                        )}
                        <div>
                          <label className="text-xs font-semibold text-slate-700 block mb-1">Subject</label>
                          <select
                            value={importSubject}
                            onChange={(e) => {
                              setImportSubject(e.target.value as CompetitiveSubject)
                              setImportChapter("")
                            }}
                            className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-medium bg-white"
                          >
                            {SUBJECT_OPTIONS.map((sub) => (
                              <option key={sub} value={sub}>
                                {sub}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="text-xs font-semibold text-slate-700 block mb-1">Default Class</label>
                          <select
                            value={importClassLevel}
                            onChange={(e) => setImportClassLevel(e.target.value as "" | "11" | "12")}
                            className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-medium bg-white"
                          >
                            <option value="">Auto-detect from Chapter</option>
                            <option value="11">Class 11</option>
                            <option value="12">Class 12</option>
                          </select>
                        </div>

                        <div>
                          <label className="text-xs font-semibold text-slate-700 block mb-1">Default Chapter (Optional)</label>
                          <select
                            value={importChapter}
                            onChange={(e) => setImportChapter(e.target.value)}
                            className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-medium bg-white"
                          >
                            <option value="">Auto-match per question</option>
                            {importChaptersList.map((ch) => (
                              <option key={ch.id} value={ch.name}>
                                {ch.name} (Cl. {ch.grade})
                              </option>
                            ))}
                          </select>
                        </div>
                      </>
                    ) : (
                      <div className="sm:col-span-2 lg:col-span-3 rounded-xl bg-[#eaf0f8] border border-[#cbd5e1] px-3.5 py-2.5 text-xs text-[#324158] flex items-center gap-2">
                        <Sparkles size={15} className="text-[#324158] shrink-0" />
                        <span>
                          <strong>Full Question Set Mode:</strong> Each question&apos;s Subject, Chapter &amp; Class (11/12) will be automatically classified across Physics, Chemistry, Biology &amp; Mathematics.
                        </span>
                      </div>
                    )}

                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">Question Category</label>
                      <select
                        value={importIsPYQ ? "pyq" : "practice"}
                        onChange={(e) => setImportIsPYQ(e.target.value === "pyq")}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-medium bg-white"
                      >
                        <option value="pyq">Previous Year Questions (PYQ 1999–2026)</option>
                        <option value="practice">Chapter-wise Practice Questions</option>
                      </select>
                    </div>

                    {importIsPYQ && (
                      <>
                        <div>
                          <label className="text-xs font-semibold text-slate-700 block mb-1">PYQ Year</label>
                          <select
                            value={importPyqYear}
                            onChange={(e) => setImportPyqYear(e.target.value)}
                            className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-medium bg-white"
                          >
                            <option value="">Auto-detect year from text (e.g. [2025])</option>
                            {PYQ_YEAR_OPTIONS.map((yr) => (
                              <option key={yr} value={yr}>
                                {yr}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="text-xs font-semibold text-slate-700 block mb-1">
                            Paper / Shift Name (Shown to Organizations)
                          </label>
                          <input
                            type="text"
                            value={importPyqReference}
                            onChange={(e) => setImportPyqReference(e.target.value)}
                            placeholder="e.g. MHT CET PCM 2025 (19 Apr Shift 1)"
                            className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-medium bg-white"
                          />
                        </div>
                      </>
                    )}

                    {!(importFile && importFile.name.toLowerCase().endsWith(".json")) && (
                      <div>
                        <label className="text-xs font-semibold text-slate-700 block mb-1">PDF / Word Extraction Mode</label>
                        <select
                          value={importParseMode}
                          onChange={(e) => setImportParseMode(e.target.value as "smart_ai" | "pattern")}
                          className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-medium bg-white"
                        >
                          <option value="smart_ai">Smart AI Extractor (Best for PDF/Word &amp; LaTeX)</option>
                          <option value="pattern">Fast Pattern Parser (Clean Q1/A/B/C/D files)</option>
                        </select>
                      </div>
                    )}
                  </div>

                  {/* File Upload Box */}
                  <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/60 p-5 text-center space-y-2.5">
                    <input
                      ref={importFileRef}
                      type="file"
                      accept=".pdf,.docx,.xlsx,.xls,.csv,.json,.txt"
                      onChange={(e) => {
                        void handleSelectImportFile(e.target.files?.[0] || null)
                      }}
                      className="hidden"
                    />
                    <div className="w-11 h-11 rounded-2xl bg-[#eaf0f8] text-[#324158] flex items-center justify-center mx-auto">
                      <FileSpreadsheet size={20} />
                    </div>
                    <div>
                      <p className="text-xs sm:text-sm font-semibold text-slate-800">
                        {importFile ? importFile.name : "Select JSON (Recommended), PDF, Word (.docx), or Excel/CSV"}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Direct <strong>.json</strong> import skips AI OCR completely (exact LaTeX, answers &amp; diagrams in 1 second).
                      </p>
                      {jsonMetaSummary && (
                        <div className="mt-2 inline-flex flex-wrap items-center justify-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800">
                          <CheckCircle2 size={12} />
                          <span>
                            {jsonMetaSummary.count} questions ready
                            {jsonMetaSummary.subjects.length > 0 ? ` · ${jsonMetaSummary.subjects.join(", ")}` : ""}
                            {jsonMetaSummary.needsReview > 0 ? ` · ${jsonMetaSummary.needsReview} need answer review` : ""}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => importFileRef.current?.click()}
                        className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        Choose File
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyChatGptPrompt}
                        className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[#324158] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Copy size={13} /> Copy ChatGPT Prompt
                      </button>
                      {importFile && (
                        <button
                          type="button"
                          onClick={() => {
                            setImportFile(null)
                            setJsonMetaSummary(null)
                            if (importFileRef.current) importFileRef.current.value = ""
                          }}
                          className="px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Or Paste Text */}
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1">
                      Or Paste Questions Text Directly (Optional)
                    </label>
                    <textarea
                      rows={4}
                      value={importRawText}
                      onChange={(e) => setImportRawText(e.target.value)}
                      placeholder="Paste PYQs here (e.g. Q1. ... (A) ... (B) ... (C) ... (D) ... Ans: B [NEET 2019])"
                      className="w-full p-3 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-[#324158]"
                    />
                  </div>
                </>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-[#eaf0f8] border border-[#cbd5e1] rounded-2xl p-3.5">
                    <div className="text-xs text-[#324158] min-w-0">
                      {previewPaperMeta.title && (
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <span className="text-sm font-extrabold text-slate-900 break-words">
                            {previewPaperMeta.title}
                          </span>
                          {previewPaperMeta.examTitle && (
                            <span className="px-2 py-0.5 rounded-md bg-[#2D3A4A] text-white text-[10px] font-bold">
                              {previewPaperMeta.examTitle}
                            </span>
                          )}
                          {previewPaperMeta.year && (
                            <span className="px-2 py-0.5 rounded-md bg-white border border-slate-300 text-[#324158] text-[10px] font-bold">
                              {previewPaperMeta.year}
                            </span>
                          )}
                        </div>
                      )}
                      <span className="font-bold">Parsed {previewItems.length} Questions</span>
                      {parseMethodLabel ? <span className="text-slate-600"> via {parseMethodLabel}</span> : null}
                      <span className="block text-[11px] text-slate-600 mt-0.5">
                        {previewSelected.size} selected for import (existing duplicates unchecked automatically).
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const allNew = new Set<number>()
                          previewItems.forEach((q, idx) => {
                            if (!q.alreadyExists) allNew.add(idx)
                          })
                          setPreviewSelected(allNew)
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 cursor-pointer"
                      >
                        Select All New
                      </button>
                      <button
                        type="button"
                        onClick={resetImportModal}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-600 cursor-pointer"
                      >
                        Parse Another File
                      </button>
                    </div>
                  </div>

                  {/* Subject breakdown filter tabs + review filter in preview */}
                  {(() => {
                    const counts: Record<string, number> = {}
                    const subNumFreq = new Map<string, number>()
                    let needsReviewCount = 0
                    let unnumberedCount = 0
                    for (const it of previewItems) {
                      counts[it.subject] = (counts[it.subject] || 0) + 1
                      if (it.answerNeedsReview) needsReviewCount += 1
                      if (it.questionNumber) {
                        const k = `${it.subject}::${it.questionNumber}`
                        subNumFreq.set(k, (subNumFreq.get(k) || 0) + 1)
                      } else {
                        unnumberedCount += 1
                      }
                    }
                    let dupQNumCount = 0
                    subNumFreq.forEach((v) => {
                      if (v > 1) dupQNumCount += v
                    })
                    const subjectsPresent = Object.keys(counts)
                    if (subjectsPresent.length === 0) return null
                    return (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewSubjectFilter("all")
                            setPreviewOnlyReview(false)
                          }}
                          className={`px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer ${
                            previewSubjectFilter === "all" && !previewOnlyReview
                              ? "bg-[#2D3A4A] text-white border-[#2D3A4A]"
                              : "bg-white text-slate-600 border-slate-200"
                          }`}
                        >
                          All Subjects ({previewItems.length})
                        </button>
                        {subjectsPresent.map((sub) => (
                          <button
                            key={sub}
                            type="button"
                            onClick={() => {
                              setPreviewSubjectFilter(sub)
                              setPreviewOnlyReview(false)
                            }}
                            className={`px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer ${
                              previewSubjectFilter === sub && !previewOnlyReview
                                ? "bg-[#2D3A4A] text-white border-[#2D3A4A]"
                                : "bg-white text-slate-600 border-slate-200"
                            }`}
                          >
                            {sub} ({counts[sub]})
                          </button>
                        ))}
                        {dupQNumCount > 0 && (
                          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                            Duplicate Q# ({dupQNumCount})
                          </span>
                        )}
                        {unnumberedCount > 0 && (
                          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                            No Q# ({unnumberedCount})
                          </span>
                        )}
                        {needsReviewCount > 0 && (
                          <button
                            type="button"
                            onClick={togglePreviewOnlyReview}
                            className={`px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer ${
                              previewOnlyReview
                                ? "bg-rose-600 text-white border-rose-600"
                                : "bg-rose-50 text-rose-700 border-rose-200"
                            }`}
                          >
                            Check Answer ({needsReviewCount})
                          </button>
                        )}
                      </div>
                    )
                  })()}

                  <div className="space-y-3">
                    {previewItems
                      .map((q, idx) => ({ q, idx }))
                      .filter(({ q }) => previewSubjectFilter === "all" || q.subject === previewSubjectFilter)
                      .filter(({ q }) => !previewOnlyReview || Boolean(q.answerNeedsReview))
                      .map(({ q, idx }) => {
                      const isChecked = previewSelected.has(idx)
                      return (
                        <div
                          key={idx}
                          className={`rounded-2xl border p-4 space-y-2 ${
                            q.alreadyExists
                              ? "border-amber-200 bg-amber-50/30"
                              : isChecked
                                ? "border-slate-300 bg-white"
                                : "border-slate-200 bg-slate-50/60 opacity-65"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => {
                                  setPreviewSelected((prev) => {
                                    const next = new Set(prev)
                                    if (next.has(idx)) next.delete(idx)
                                    else next.add(idx)
                                    return next
                                  })
                                }}
                                className="w-4 h-4 accent-[#2D3A4A] cursor-pointer"
                              />
                              <span className="text-xs font-bold text-[#324158]">
                                {q.questionNumber ? `Q${q.questionNumber}` : `#${idx + 1}`}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-[#eaf0f8] text-[#324158] text-[11px] font-bold">
                                {q.subject}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-slate-100 text-[11px] font-semibold text-slate-700">
                                {q.chapter} (Cl. {q.classLevel})
                              </span>
                              {q.pyqYear && (
                                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                  PYQ {q.pyqYear}
                                </span>
                              )}
                              {q.alreadyExists && (
                                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                  Already in Bank
                                </span>
                              )}
                              {q.answerNeedsReview && (
                                <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">
                                  {q.correctAnswer === "Pending Review" ? "Pending Review" : "Check Answer"}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingPreviewIndex(idx)
                                  setModalMode("preview")
                                  setModalQuestion({ ...q })
                                }}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer inline-flex items-center gap-1"
                              >
                                <Edit3 size={12} /> Edit / Fix
                              </button>
                              <button
                                type="button"
                                onClick={() => handlePreviewRemoveItem(idx)}
                                title="Remove question from upload preview"
                                className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>

                          <div className="text-xs text-slate-800">
                            <MathRenderer content={q.questionText} />
                          </div>

                          {q.questionImage && (
                            <div className="my-2 max-w-md rounded-xl border border-slate-200 bg-white p-2 relative group/diag">
                              <button
                                type="button"
                                onClick={() => handlePreviewClearStemDiagram(idx)}
                                title="Remove diagram image if wrong or unwanted"
                                className="absolute top-2 left-2 z-10 px-2 py-0.5 rounded-md bg-white/95 border border-slate-200 text-[10px] font-semibold text-slate-600 hover:text-rose-600 hover:border-rose-200 shadow-2xs opacity-0 group-hover/diag:opacity-100 transition-opacity cursor-pointer"
                              >
                                Remove Image
                              </button>
                              <QuestionDiagram
                                src={q.questionImage}
                                alt={`Diagram for Question ${q.questionNumber || idx + 1}`}
                              />
                            </div>
                          )}

                          {q.options.length > 0 ? (
                            <div className="space-y-1.5">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                                {q.options.map((opt, oi) => {
                                  const label = ["A", "B", "C", "D"][oi] || String(oi + 1)
                                  const optImg = q.optionImages?.[oi]
                                  const isAns = isBankOptionMarkedCorrect(q, opt, oi)
                                  const isPendingTick =
                                    pendingAnswerTick?.previewIdx === idx && pendingAnswerTick?.optIdx === oi
                                  const showOptText = !optImg || !/^Option\s+[A-D]$/i.test(opt.trim())
                                  return (
                                    <button
                                      key={oi}
                                      type="button"
                                      onClick={() => handlePreviewSelectCorrectOption(idx, oi)}
                                      title="Click to select this option, then confirm to save"
                                      className={`text-left px-2.5 py-2 rounded-lg border flex items-start gap-2 transition-all cursor-pointer ${
                                        isPendingTick
                                          ? "bg-amber-50 border-amber-400 text-amber-950 font-semibold ring-1 ring-amber-300/70"
                                          : isAns
                                            ? "bg-emerald-50 border-emerald-400 text-emerald-950 font-semibold ring-1 ring-emerald-300/60"
                                            : "bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-white"
                                      }`}
                                    >
                                      <span
                                        className={`w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-bold shrink-0 ${
                                          isPendingTick
                                            ? "bg-amber-500 text-white"
                                            : isAns
                                              ? "bg-emerald-600 text-white"
                                              : "bg-white border border-slate-200 text-slate-600"
                                        }`}
                                      >
                                        {isAns ? <Check size={12} /> : label}
                                      </span>
                                      <div className="flex-1 min-w-0 space-y-1">
                                        {optImg && (
                                          <img
                                            src={optImg}
                                            alt={`Option ${label}`}
                                            className="max-h-20 rounded border border-slate-200 bg-white object-contain"
                                          />
                                        )}
                                        {showOptText && <MathRenderer content={opt} />}
                                      </div>
                                    </button>
                                  )
                                })}
                              </div>
                              {pendingAnswerTick?.previewIdx === idx ? (
                                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
                                  <span>
                                    Set{" "}
                                    <strong>
                                      Option {["A", "B", "C", "D"][pendingAnswerTick.optIdx] || pendingAnswerTick.optIdx + 1}
                                    </strong>{" "}
                                    as the correct answer for{" "}
                                    <strong>{q.questionNumber ? `Q${q.questionNumber}` : `#${idx + 1}`}</strong>?
                                  </span>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => setPendingAnswerTick(null)}
                                      className="px-2.5 py-1 rounded-lg border border-amber-300 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      onClick={confirmPendingAnswerTick}
                                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Check size={12} /> Confirm Answer
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <p className="text-[10px] text-slate-400">
                                  Click an option and confirm to change the correct answer, or use Edit / Fix to update images, swap options, or clean text.
                                </p>
                              )}
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">
                                Numerical / Fill-in-Blank
                              </span>
                              {q.correctAnswer && (
                                <span className="px-2.5 py-0.5 rounded-lg border bg-emerald-50 border-emerald-300 text-emerald-900 font-bold">
                                  Answer: {Array.isArray(q.correctAnswer) ? q.correctAnswer.join(", ") : q.correctAnswer}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-100 flex flex-wrap items-center justify-end gap-3 bg-slate-50/70">
              {previewItems.length > 0 && previewNeedsReviewCount > 0 && (
                <button
                  type="button"
                  onClick={togglePreviewOnlyReview}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-all ${
                    previewOnlyReview
                      ? "bg-rose-600 text-white border-rose-600 hover:bg-rose-700"
                      : "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
                  }`}
                >
                  {previewOnlyReview
                    ? `Show All (${previewItems.length})`
                    : `Check Answer (${previewNeedsReviewCount})`}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              {previewItems.length === 0 ? (
                <button
                  type="button"
                  disabled={parsingImport}
                  onClick={handleParseDocument}
                  className="px-5 py-2.5 rounded-xl bg-[#2D3A4A] hover:bg-[#1E293B] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {parsingImport ? (
                    <>
                      <Loader2 size={14} className="animate-spin" /> {parseProgressText || "Extracting Questions..."}
                    </>
                  ) : (
                    <>
                      <Sparkles size={14} /> Extract &amp; Preview
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={savingImport || previewSelected.size === 0}
                  onClick={handleSavePreviewToBank}
                  className="px-5 py-2.5 rounded-xl bg-[#2D3A4A] hover:bg-[#1E293B] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {savingImport ? (
                    <>
                      <Loader2 size={14} className="animate-spin" /> Saving...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={14} /> Save {previewSelected.size} to Bank
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Question Modal */}
      {modalQuestion && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveModalQuestion}
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {modalMode === "edit"
                  ? "Edit Bank Question"
                  : modalMode === "preview"
                    ? "Edit Extracted Preview Question"
                    : "Add Question to Bank"}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setModalQuestion(null)
                  setEditingPreviewIndex(null)
                }}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 flex-1 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1.5">Applicable Exams</label>
                <div className="flex flex-wrap gap-2">
                  {EXAM_TARGETS.map((ex) => {
                    const active = modalQuestion.examTargets.includes(ex.id)
                    return (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={() => {
                          setModalQuestion((prev) => {
                            if (!prev) return prev
                            const next = prev.examTargets.includes(ex.id)
                              ? prev.examTargets.length > 1
                                ? prev.examTargets.filter((x) => x !== ex.id)
                                : prev.examTargets
                              : [...prev.examTargets, ex.id]
                            return { ...prev, examTargets: next }
                          })
                        }}
                        className={`px-3 py-1 rounded-lg border font-semibold cursor-pointer ${
                          active ? "bg-[#2D3A4A] text-white border-[#2D3A4A]" : "bg-slate-50 text-slate-600 border-slate-200"
                        }`}
                      >
                        {ex.title}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Subject</label>
                  <select
                    value={modalQuestion.subject}
                    onChange={(e) => {
                      const nextSub = e.target.value
                      const firstCh = CHAPTERS_DATABASE.find((c) => c.subject === nextSub)
                      setModalQuestion((prev) =>
                        prev ? { ...prev, subject: nextSub, chapter: firstCh?.name || "", classLevel: firstCh?.grade || "12" } : prev
                      )
                    }}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                  >
                    {SUBJECT_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Chapter</label>
                  <select
                    value={modalQuestion.chapter}
                    onChange={(e) => {
                      const matched = CHAPTERS_DATABASE.find((c) => c.name === e.target.value)
                      setModalQuestion((prev) =>
                        prev ? { ...prev, chapter: e.target.value, classLevel: matched?.grade || prev.classLevel } : prev
                      )
                    }}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                  >
                    {modalChaptersList.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Class</label>
                  <select
                    value={modalQuestion.classLevel}
                    onChange={(e) => setModalQuestion((prev) => (prev ? { ...prev, classLevel: e.target.value } : prev))}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="11">Class 11</option>
                    <option value="12">Class 12</option>
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Format</label>
                  <select
                    value={modalQuestion.questionFormat}
                    onChange={(e) =>
                      setModalQuestion((prev) => (prev ? { ...prev, questionFormat: e.target.value } : prev))
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                  >
                    {FORMAT_OPTIONS.map((f) => (
                      <option key={f.value} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Difficulty</label>
                  <select
                    value={modalQuestion.difficulty}
                    onChange={(e) =>
                      setModalQuestion((prev) =>
                        prev ? { ...prev, difficulty: e.target.value as "easy" | "medium" | "hard" } : prev
                      )
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">PYQ Year (1999–2026)</label>
                  <select
                    value={modalQuestion.isPYQ ? String(modalQuestion.pyqYear || "") : "practice"}
                    onChange={(e) => {
                      if (e.target.value === "practice") {
                        setModalQuestion((prev) => (prev ? { ...prev, isPYQ: false, pyqYear: null, pyqReference: "" } : prev))
                      } else {
                        const yr = e.target.value ? Number(e.target.value) : null
                        setModalQuestion((prev) =>
                          prev
                            ? {
                                ...prev,
                                isPYQ: true,
                                pyqYear: yr,
                                pyqReference:
                                  prev.pyqReference ||
                                  (yr ? `${prev.examTargets[0]?.replace("_", " ")} ${yr}` : "PYQ"),
                              }
                            : prev
                        )
                      }
                    }}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="practice">Chapter Practice (Non-PYQ)</option>
                    <option value="">PYQ (Year Unknown)</option>
                    {PYQ_YEAR_OPTIONS.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>

                {modalQuestion.isPYQ && (
                  <div className="sm:col-span-3">
                    <label className="font-semibold text-slate-700 block mb-1">Paper / Shift Reference</label>
                    <input
                      type="text"
                      value={modalQuestion.pyqReference || ""}
                      onChange={(e) =>
                        setModalQuestion((prev) => (prev ? { ...prev, pyqReference: e.target.value } : prev))
                      }
                      placeholder="e.g. MHT CET PCM 2025 (19 Apr Shift 1)"
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                    />
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="font-semibold text-slate-700">Question Text (supports $...$ LaTeX)</label>
                  {(modalQuestion.questionImage ||
                    /\\begin\{(?:matrix|minipage)\}|\\includegraphics|diagram_placeholder/i.test(
                      modalQuestion.questionText
                    )) && (
                    <button
                      type="button"
                      onClick={() =>
                        setModalQuestion((prev) =>
                          prev
                            ? {
                                ...prev,
                                questionText: sanitizeExtractedQuestionText(
                                  prev.questionText,
                                  Boolean(prev.questionImage)
                                ),
                              }
                            : prev
                        )
                      }
                      className="px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Eraser size={11} /> Strip Duplicate / Broken Diagram LaTeX
                    </button>
                  )}
                </div>
                <textarea
                  required
                  rows={3}
                  value={modalQuestion.questionText}
                  onChange={(e) => setModalQuestion((prev) => (prev ? { ...prev, questionText: e.target.value } : prev))}
                  className="w-full p-2.5 rounded-xl border border-slate-200"
                />
              </div>

              {/* Question Diagram Editor (Preview + Upload + Paste Screenshot + Clear) */}
              <div
                tabIndex={0}
                onPaste={(e) => handleModalClipboardPaste(e, { kind: "stem" })}
                className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-2.5 focus:outline-none focus:ring-2 focus:ring-[#2D3A4A]/20"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="font-semibold text-slate-700">
                    Question Diagram / Figure (Upload image or click here &amp; Ctrl+V screenshot)
                  </label>
                  <div className="flex items-center gap-2">
                    <label className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer">
                      <ImagePlus size={12} /> {modalQuestion.questionImage ? "Replace Image" : "Upload Image"}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0]
                          if (f) void handleModalImageUploadOrPaste({ kind: "stem" }, f)
                          e.target.value = ""
                        }}
                      />
                    </label>
                    {modalQuestion.questionImage && (
                      <button
                        type="button"
                        onClick={() =>
                          setModalQuestion((prev) => (prev ? { ...prev, questionImage: "" } : prev))
                        }
                        className="px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 size={11} /> Clear
                      </button>
                    )}
                  </div>
                </div>

                {modalQuestion.questionImage && (
                  <div className="max-w-sm rounded-xl border border-slate-200 bg-white p-2">
                    <QuestionDiagram src={modalQuestion.questionImage} alt="Question Diagram Preview" />
                  </div>
                )}

                <input
                  type="text"
                  value={modalQuestion.questionImage || ""}
                  onChange={(e) =>
                    setModalQuestion((prev) => (prev ? { ...prev, questionImage: e.target.value } : prev))
                  }
                  placeholder="Optional: paste data URI, <svg ...>...</svg>, or image URL"
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-[11px]"
                />
              </div>

              {/* Options A-D Editor (Text + Option Images + Swap + Tick Correct) */}
              {modalQuestion.questionFormat !== "fib" && modalQuestion.questionFormat !== "descriptive" && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="font-semibold text-slate-700">
                      Options A–D (Tick correct answer, upload/paste image, or swap mismatched option images)
                    </label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {[0, 1, 2, 3].map((oi) => {
                      const label = ["A", "B", "C", "D"][oi]
                      const optVal = modalQuestion.options[oi] || ""
                      const optImg = modalQuestion.optionImages?.[oi] || ""
                      const isChecked = isBankOptionMarkedCorrect(modalQuestion, optVal, oi)
                      return (
                        <div
                          key={oi}
                          tabIndex={0}
                          onPaste={(e) => handleModalClipboardPaste(e, { kind: "option", index: oi })}
                          className={`p-2.5 rounded-xl border space-y-2 transition-colors focus:outline-none focus:ring-2 focus:ring-[#2D3A4A]/20 ${
                            isChecked ? "bg-emerald-50/50 border-emerald-300" : "bg-slate-50/60 border-slate-200"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setModalQuestion((prev) => {
                                  if (!prev) return prev
                                  const nextAns = (prev.options?.[oi] || "").trim() || `Option ${label}`
                                  return { ...prev, correctAnswer: nextAns }
                                })
                              }
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer border ${
                                isChecked
                                  ? "bg-emerald-600 text-white border-emerald-600"
                                  : "bg-white text-slate-600 border-slate-200 hover:border-emerald-300"
                              }`}
                            >
                              {isChecked ? <Check size={10} /> : null}
                              Option {label} {isChecked ? "· Correct" : "· Set Correct"}
                            </button>

                            <div className="flex items-center gap-1">
                              <div className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] text-slate-600">
                                <ArrowLeftRight size={10} />
                                <select
                                  value=""
                                  onChange={(e) => {
                                    if (e.target.value !== "") {
                                      handleModalSwapOption(oi, Number(e.target.value))
                                    }
                                  }}
                                  aria-label={`Swap Option ${label} with another option`}
                                  className="bg-transparent text-[10px] font-semibold focus:outline-none cursor-pointer"
                                >
                                  <option value="">Swap</option>
                                  {[0, 1, 2, 3]
                                    .filter((ti) => ti !== oi)
                                    .map((ti) => (
                                      <option key={ti} value={ti}>
                                        with {["A", "B", "C", "D"][ti]}
                                      </option>
                                    ))}
                                </select>
                              </div>
                              <label
                                title="Upload or replace image (or click box & Ctrl+V)"
                                className="px-1.5 py-0.5 rounded bg-white border border-slate-200 hover:bg-slate-50 text-[10px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <ImagePlus size={10} /> Img
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0]
                                    if (f) void handleModalImageUploadOrPaste({ kind: "option", index: oi }, f)
                                    e.target.value = ""
                                  }}
                                />
                              </label>
                              {optImg && (
                                <button
                                  type="button"
                                  title="Clear option image"
                                  onClick={() =>
                                    setModalQuestion((prev) => {
                                      if (!prev) return prev
                                      const nextImgs = [...(prev.optionImages || [])]
                                      nextImgs[oi] = ""
                                      return { ...prev, optionImages: nextImgs }
                                    })
                                  }
                                  className="p-0.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                >
                                  <X size={12} />
                                </button>
                              )}
                            </div>
                          </div>

                          {optImg && (
                            <img
                              src={optImg}
                              alt={`Option ${label} graphic`}
                              className="max-h-20 w-full rounded-lg border border-slate-200 bg-white object-contain p-1"
                            />
                          )}

                          <input
                            type="text"
                            value={optVal}
                            placeholder={`Option ${label} text (or leave as Option ${label} for image)`}
                            onChange={(e) => {
                              setModalQuestion((prev) => {
                                if (!prev) return prev
                                const opts = [...(prev.options || ["", "", "", ""])]
                                while (opts.length < 4) opts.push("")
                                const prevText = opts[oi]
                                opts[oi] = e.target.value
                                const syncAns =
                                  typeof prev.correctAnswer === "string" && prev.correctAnswer === prevText
                                    ? e.target.value
                                    : prev.correctAnswer
                                return { ...prev, options: opts, correctAnswer: syncAns }
                              })
                            }}
                            className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                          />
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Correct Answer (Exact option text, or A/B/C/D)
                </label>
                <input
                  type="text"
                  required
                  value={
                    Array.isArray(modalQuestion.correctAnswer)
                      ? modalQuestion.correctAnswer.join(", ")
                      : modalQuestion.correctAnswer
                  }
                  onChange={(e) =>
                    setModalQuestion((prev) => (prev ? { ...prev, correctAnswer: e.target.value } : prev))
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-200"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Explanation / Solution</label>
                <textarea
                  rows={2}
                  value={modalQuestion.explanation}
                  onChange={(e) =>
                    setModalQuestion((prev) => (prev ? { ...prev, explanation: e.target.value } : prev))
                  }
                  className="w-full p-2.5 rounded-xl border border-slate-200"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-3 bg-slate-50/70">
              <button
                type="button"
                onClick={() => {
                  setModalQuestion(null)
                  setEditingPreviewIndex(null)
                }}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingModal}
                className="px-5 py-2 rounded-xl bg-[#2D3A4A] hover:bg-[#1E293B] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {savingModal ? "Saving..." : modalMode === "preview" ? "Apply to Preview" : "Save Question"}
              </button>
            </div>
          </form>
        </div>
      )}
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
