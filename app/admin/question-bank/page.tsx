"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import * as XLSX from "xlsx"
import {
  BookOpen,
  Upload,
  Plus,
  Search,
  Filter,
  ChevronDown,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
  Edit3,
  FileSpreadsheet,
  Sparkles,
  Calendar,
  Download,
  ChevronLeft,
  ChevronRight,
  Database,
  RefreshCw,
} from "lucide-react"
import { toast } from "sonner"
import { Toaster } from "@/components/ui/toaster"
import { CHAPTERS_DATABASE, EXAM_TARGETS, type CompetitiveSubject } from "@/lib/curriculumData"
import { PYQ_YEAR_OPTIONS } from "@/lib/pyqYears"
import { HF_DATASET_PRESETS, type HfDatasetPreset } from "@/lib/huggingFacePresets"
import { extractQuestionsFromPdfInBrowser } from "@/lib/pdfClientExtractor"
import { MathRenderer } from "@/components/exam/MathRenderer"
import { QuestionDiagram } from "@/components/exam/QuestionDiagram"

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

const FORMAT_OPTIONS = [
  { value: "mcq_single", label: "MCQ (Single Correct)" },
  { value: "mcq_multi", label: "MCQ (Multiple Correct)" },
  { value: "assertion", label: "Assertion & Reason" },
  { value: "diagram", label: "Diagram / Visual" },
  { value: "true_false", label: "True / False" },
  { value: "fib", label: "Fill in the Blanks" },
  { value: "descriptive", label: "Descriptive" },
]

export default function SuperAdminQuestionBankPage() {
  const [items, setItems] = useState<BankQuestionRow[]>([])
  const [loading, setLoading] = useState(true)
  const [stats, setStats] = useState<{
    totalAll: number
    pyqTotal: number
    practiceTotal: number
    bySubject: Record<string, number>
    byExam: Record<string, number>
    byYear: Array<{ year: number; count: number }>
    examYearSets?: Record<
      string,
      {
        exam: string
        total: number
        pyqTotal: number
        practiceTotal: number
        bySubject: Record<string, number>
        years: Array<{ year: number; total: number; bySubject: Record<string, number> }>
      }
    >
    chapterCounts?: Record<string, { total: number; byExam: Record<string, number> }>
  }>({
    totalAll: 0,
    pyqTotal: 0,
    practiceTotal: 0,
    bySubject: {},
    byExam: {},
    byYear: [],
    examYearSets: {},
    chapterCounts: {},
  })
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 })
  const [bankSectionTab, setBankSectionTab] = useState<"full_paper" | "chapter_wise">("full_paper")

  // Chapter-Wise Auto Builder states (Zero PDF)
  const [cwExamFilter, setCwExamFilter] = useState<string>("JEE_MAIN")
  const [cwSubjectFilter, setCwSubjectFilter] = useState<CompetitiveSubject>("Physics")
  const [cwClassFilter, setCwClassFilter] = useState<"" | "11" | "12">("")
  const [cwSelectedChapters, setCwSelectedChapters] = useState<Set<string>>(new Set())
  const [cwPerChapterCount, setCwPerChapterCount] = useState<number>(10)
  const [cwDifficulty, setCwDifficulty] = useState<"balanced" | "easy" | "medium" | "hard">("balanced")
  const [cwBuilding, setCwBuilding] = useState(false)
  const cwCancelRef = useRef(false)
  const [cwProgress, setCwProgress] = useState<{ done: number; total: number; saved: number; label: string } | null>(null)

  // Auto Full Paper Set Builder Modal (Zero PDF)
  const [showAutoPaperModal, setShowAutoPaperModal] = useState(false)
  const [apExamTargets, setApExamTargets] = useState<string[]>(["JEE_MAIN"])
  const [apYear, setApYear] = useState<string>("2025")
  const [apDifficulty, setApDifficulty] = useState<"balanced" | "easy" | "medium" | "hard">("balanced")
  const [apSubjectCounts, setApSubjectCounts] = useState<Record<string, number>>({
    Physics: 10,
    Chemistry: 10,
    Mathematics: 10,
    Biology: 10,
  })
  const [apBuilding, setApBuilding] = useState(false)
  const [apProgress, setApProgress] = useState<{ done: number; total: number; saved: number; label: string } | null>(null)

  // Filters
  const [search, setSearch] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [examFilter, setExamFilter] = useState("")
  const [subjectFilter, setSubjectFilter] = useState("")
  const [classFilter, setClassFilter] = useState("")
  const [chapterFilter, setChapterFilter] = useState("")
  const [yearFilter, setYearFilter] = useState("")
  const [sourceFilter, setSourceFilter] = useState<"all" | "pyq" | "practice">("all")
  const [difficultyFilter, setDifficultyFilter] = useState("")
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [deletingIds, setDeletingIds] = useState(false)

  // Upload / Parse Modal
  const [showImportModal, setShowImportModal] = useState(false)
  const importFileRef = useRef<HTMLInputElement>(null)
  const [importFile, setImportFile] = useState<File | null>(null)
  const [importRawText, setImportRawText] = useState("")
  const [importExamTargets, setImportExamTargets] = useState<string[]>(["NEET"])
  const [uploadScope, setUploadScope] = useState<"subject_wise" | "full_set">("subject_wise")
  const [importSubject, setImportSubject] = useState<CompetitiveSubject>("Physics")
  const [importClassLevel, setImportClassLevel] = useState<"" | "11" | "12">("")
  const [importChapter, setImportChapter] = useState("")
  const [importIsPYQ, setImportIsPYQ] = useState(true)
  const [importPyqYear, setImportPyqYear] = useState<string>("")
  const [importDifficulty, setImportDifficulty] = useState<"easy" | "medium" | "hard">("medium")
  const [importParseMode, setImportParseMode] = useState<"smart_ai" | "pattern">("smart_ai")
  const [parsingImport, setParsingImport] = useState(false)
  const [parseProgressText, setParseProgressText] = useState("")
  const [parseMethodLabel, setParseMethodLabel] = useState("")
  const [previewItems, setPreviewItems] = useState<BankQuestionRow[]>([])
  const [previewSubjectFilter, setPreviewSubjectFilter] = useState<string>("all")
  const [previewSelected, setPreviewSelected] = useState<Set<number>>(new Set())
  const [savingImport, setSavingImport] = useState(false)
  const [editingPreviewIndex, setEditingPreviewIndex] = useState<number | null>(null)

  // Hugging Face Sync Modal
  const [showHfModal, setShowHfModal] = useState(false)
  const [hfDatasetInput, setHfDatasetInput] = useState(HF_DATASET_PRESETS[0].id)
  const [hfExamTargets, setHfExamTargets] = useState<string[]>(HF_DATASET_PRESETS[0].defaultExamTargets)
  const [hfSkipImages, setHfSkipImages] = useState(true)
  const [hfDefaultYear, setHfDefaultYear] = useState("")
  const [hfTokenInput, setHfTokenInput] = useState("")
  const [hfInspecting, setHfInspecting] = useState(false)
  const [hfSyncing, setHfSyncing] = useState(false)
  const hfCancelRef = useRef(false)
  const [hfSelectedSplitKey, setHfSelectedSplitKey] = useState("ALL")
  const [hfInspectResult, setHfInspectResult] = useState<{
    dataset: string
    totalRows: number
    hasEnvToken?: boolean
    splits: Array<{ config: string; split: string; numRowsTotal: number; unavailableError?: string }>
    sampleQuestions: BankQuestionRow[]
  } | null>(null)
  const [hfProgress, setHfProgress] = useState<{
    fetched: number
    total: number
    inserted: number
    skippedDuplicates: number
    skippedImages: number
    skippedInvalid: number
    label: string
    done: boolean
  } | null>(null)

  // Add / Edit DB Modal
  const [modalQuestion, setModalQuestion] = useState<BankQuestionRow | null>(null)
  const [modalMode, setModalMode] = useState<"add" | "edit" | "preview">("add")
  const [savingModal, setSavingModal] = useState(false)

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

  const handleDownloadSampleExcel = () => {
    const sample = [
      {
        Exam: "NEET",
        Subject: "Physics",
        Class: "11",
        Chapter: "Motion in a Plane",
        "PYQ Year": 2022,
        Difficulty: "medium",
        Format: "mcq_single",
        Question: "A ball is thrown vertically upwards with velocity 20 m/s. Find the maximum height reached ($g = 10\\text{ m/s}^2$).",
        "Option A": "10 m",
        "Option B": "20 m",
        "Option C": "30 m",
        "Option D": "40 m",
        Answer: "B",
        Explanation: "At maximum height $v=0$, so $H = \\frac{u^2}{2g} = \\frac{400}{20} = 20\\text{ m}$.",
      },
      {
        Exam: "JEE_MAIN, MHT_CET",
        Subject: "Chemistry",
        Class: "12",
        Chapter: "Solutions",
        "PYQ Year": "",
        Difficulty: "easy",
        Format: "mcq_single",
        Question: "Which colligative property is preferred for determining molar mass of macromolecules like proteins?",
        "Option A": "Relative lowering of vapour pressure",
        "Option B": "Elevation of boiling point",
        "Option C": "Depression in freezing point",
        "Option D": "Osmotic pressure",
        Answer: "Osmotic pressure",
        Explanation: "Osmotic pressure gives measurable values even for dilute macromolecular solutions at room temperature.",
      },
    ]
    const ws = XLSX.utils.json_to_sheet(sample)
    ws["!cols"] = [
      { wch: 16 },
      { wch: 12 },
      { wch: 8 },
      { wch: 24 },
      { wch: 10 },
      { wch: 10 },
      { wch: 12 },
      { wch: 48 },
      { wch: 18 },
      { wch: 18 },
      { wch: 18 },
      { wch: 18 },
      { wch: 18 },
      { wch: 44 },
    ]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, "QuestionBank")
    XLSX.writeFile(wb, "pyq-question-bank-template.xlsx")
    toast.success("Sample Question Bank Excel template downloaded!")
  }

  const toggleImportExamTarget = (id: string) => {
    setImportExamTargets((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((x) => x !== id)
          : prev
        : [...prev, id]
    )
  }

  const resetImportModal = () => {
    setImportFile(null)
    setImportRawText("")
    setPreviewItems([])
    setPreviewSubjectFilter("all")
    setPreviewSelected(new Set())
    setParseMethodLabel("")
    if (importFileRef.current) importFileRef.current.value = ""
  }

  const openImplementSetModal = (examId: string, _scope: "full_set" | "subject_wise" = "full_set") => {
    setApExamTargets([examId])
    setApProgress(null)
    const examMeta = EXAM_TARGETS.find((e) => e.id === examId)
    const subs = examMeta?.subjects || ["Physics", "Chemistry", "Mathematics"]
    setApSubjectCounts({
      Physics: subs.includes("Physics") ? 10 : 0,
      Chemistry: subs.includes("Chemistry") ? 10 : 0,
      Mathematics: subs.includes("Mathematics") ? 10 : 0,
      Biology: subs.includes("Biology") ? 10 : 0,
    })
    setShowAutoPaperModal(true)
  }

  const openManualUploadModal = (examId = "JEE_MAIN", scope: "full_set" | "subject_wise" = "full_set") => {
    resetImportModal()
    setImportExamTargets([examId])
    setUploadScope(scope)
    setImportIsPYQ(true)
    const examMeta = EXAM_TARGETS.find((e) => e.id === examId)
    if (examMeta?.subjects?.length) {
      setImportSubject(examMeta.subjects[0])
    }
    setShowImportModal(true)
  }

  const handleAutoBuildPaperSet = async () => {
    const primaryExam = apExamTargets[0] || "JEE_MAIN"
    const examMeta = EXAM_TARGETS.find((e) => e.id === primaryExam)
    const allowedSubs = examMeta?.subjects || ["Physics", "Chemistry", "Mathematics"]
    const queue = allowedSubs
      .map((sub) => ({ subject: sub, count: Math.max(0, Math.min(25, Number(apSubjectCounts[sub] || 0))) }))
      .filter((x) => x.count > 0)

    if (queue.length === 0) {
      toast.error("Set at least 1 question count for a subject.")
      return
    }

    setApBuilding(true)
    let savedTotal = 0
    setApProgress({ done: 0, total: queue.length, saved: 0, label: `Preparing ${examMeta?.title || primaryExam} ${apYear} set...` })

    try {
      for (let i = 0; i < queue.length; i++) {
        const task = queue[i]
        setApProgress({
          done: i,
          total: queue.length,
          saved: savedTotal,
          label: `Generating ${task.subject} (${task.count} Qs) for ${examMeta?.title || primaryExam} ${apYear}...`,
        })

        const res = await fetch("/api/admin/question-bank/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            mode: "full_paper",
            examTargets: apExamTargets,
            subject: task.subject,
            count: task.count,
            difficulty: apDifficulty,
            isPYQ: true,
            pyqYear: Number(apYear) || 2025,
          }),
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || `Failed generating ${task.subject}`)
        savedTotal += Number(data.insertedCount || 0)
        setApProgress({
          done: i + 1,
          total: queue.length,
          saved: savedTotal,
          label: `Saved ${task.subject} (+${data.insertedCount || 0} Qs)`,
        })
      }

      toast.success(`Implemented ${savedTotal} questions for ${examMeta?.title || primaryExam} (${apYear})!`)
      loadBank(1)
    } catch (err: any) {
      toast.error(err?.message || "Failed building question set")
    } finally {
      setApBuilding(false)
    }
  }

  const handleBuildChapterWiseSets = async (explicitChapters?: string[]) => {
    const targets = explicitChapters && explicitChapters.length > 0 ? explicitChapters : Array.from(cwSelectedChapters)
    if (targets.length === 0) {
      toast.error("Select at least one chapter to generate.")
      return
    }

    cwCancelRef.current = false
    setCwBuilding(true)
    let savedTotal = 0
    setCwProgress({ done: 0, total: targets.length, saved: 0, label: "Starting chapter set builder..." })

    try {
      for (let i = 0; i < targets.length; i++) {
        if (cwCancelRef.current) break
        const chName = targets[i]
        const chMeta = CHAPTERS_DATABASE.find((c) => c.name === chName && c.subject === cwSubjectFilter)
        setCwProgress({
          done: i,
          total: targets.length,
          saved: savedTotal,
          label: `Building "${chName}" (${i + 1}/${targets.length})...`,
        })

        const res = await fetch("/api/admin/question-bank/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            mode: "chapter_wise",
            examTargets: [cwExamFilter || "JEE_MAIN"],
            subject: cwSubjectFilter,
            grade: chMeta?.grade || "12",
            chapters: [chName],
            count: cwPerChapterCount,
            difficulty: cwDifficulty,
            isPYQ: false,
          }),
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || `Failed generating ${chName}`)
        savedTotal += Number(data.insertedCount || 0)
        setCwProgress({
          done: i + 1,
          total: targets.length,
          saved: savedTotal,
          label: `Built "${chName}" (+${data.insertedCount || 0} saved)`,
        })
      }

      toast.success(`Chapter-wise Question Set updated: +${savedTotal} questions added to Bank!`)
      if (!explicitChapters) setCwSelectedChapters(new Set())
      loadBank(1)
    } catch (err: any) {
      toast.error(err?.message || "Chapter-wise generation failed")
    } finally {
      setCwBuilding(false)
    }
  }

  const openHfSyncForExam = (examId: string) => {
    const preset =
      HF_DATASET_PRESETS.find((p) => p.defaultExamTargets.includes(examId)) || HF_DATASET_PRESETS[0]
    selectHfPreset(preset)
    setHfExamTargets([examId])
    setShowHfModal(true)
  }

  const filterByImplementedSet = (examId: string, year?: number | "practice") => {
    setExamFilter(examId)
    setSubjectFilter("")
    setClassFilter("")
    setChapterFilter("")
    setSearch("")
    if (year === "practice") {
      setSourceFilter("practice")
      setYearFilter("")
    } else if (typeof year === "number") {
      setSourceFilter("pyq")
      setYearFilter(String(year))
    } else {
      setSourceFilter("all")
      setYearFilter("")
    }
    setPagination((p) => ({ ...p, page: 1 }))
    if (typeof document !== "undefined") {
      setTimeout(() => {
        document.getElementById("question-bank-browser")?.scrollIntoView({ behavior: "smooth", block: "start" })
      }, 60)
    }
  }

  const handleParseDocument = async () => {
    if (!importFile && !importRawText.trim()) {
      toast.error("Please select a PDF, Word (.docx), Excel/CSV, or JSON file, or paste questions text.")
      return
    }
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
            isPYQ: importIsPYQ,
            pyqYear: importPyqYear ? Number(importPyqYear) : null,
            difficulty: importDifficulty,
            onProgress: (prog) => setParseProgressText(prog.message),
          })
          if (pdfRes.questions.length > 0) {
            const extracted = pdfRes.questions as unknown as BankQuestionRow[]
            setPreviewItems(extracted)
            setPreviewSubjectFilter("all")
            setParseMethodLabel(pdfRes.extractionMethod)
            const newIndices = new Set<number>()
            extracted.forEach((q, idx) => {
              if (!q.alreadyExists) newIndices.add(idx)
            })
            setPreviewSelected(newIndices)
            toast.success(
              `Extracted ${extracted.length} question(s) visually${
                pdfRes.answerKeyCount > 0 ? ` (${pdfRes.answerKeyCount} answers auto-merged)` : ""
              }${pdfRes.duplicateCount > 0 ? ` · ${pdfRes.duplicateCount} already in bank` : ""}!`
            )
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
      if (importPyqYear) fd.append("pyqYear", importPyqYear)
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
      setPreviewItems(extracted)
      setPreviewSubjectFilter("all")
      setParseMethodLabel(data.extractionMethod || "")
      // Automatically check all non-duplicate extracted questions
      const newIndices = new Set<number>()
      extracted.forEach((q, idx) => {
        if (!q.alreadyExists) newIndices.add(idx)
      })
      setPreviewSelected(newIndices)
      toast.success(
        `Extracted ${extracted.length} question(s)${data.duplicateCount > 0 ? ` (${data.duplicateCount} already in bank)` : ""}!`
      )
    } catch (err: any) {
      toast.error(err?.message || "Failed to parse document")
    } finally {
      setParsingImport(false)
      setParseProgressText("")
    }
  }

  const selectHfPreset = (preset: HfDatasetPreset) => {
    setHfDatasetInput(preset.id)
    setHfExamTargets([...preset.defaultExamTargets])
    setHfInspectResult(null)
    setHfProgress(null)
    setHfSelectedSplitKey("ALL")
  }

  const toggleHfExamTarget = (examId: string) => {
    setHfExamTargets((prev) =>
      prev.includes(examId) ? (prev.length > 1 ? prev.filter((e) => e !== examId) : prev) : [...prev, examId]
    )
  }

  const handleInspectHfDataset = async () => {
    if (!hfDatasetInput.trim()) {
      toast.error("Enter a Hugging Face dataset ID or URL.")
      return
    }
    setHfInspecting(true)
    setHfInspectResult(null)
    setHfProgress(null)
    try {
      const res = await fetch("/api/admin/question-bank/huggingface", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action: "inspect",
          dataset: hfDatasetInput.trim(),
          examTargets: hfExamTargets,
          skipImageQuestions: hfSkipImages,
          defaultPyqYear: hfDefaultYear ? Number(hfDefaultYear) : null,
          ...(hfTokenInput.trim() ? { hfToken: hfTokenInput.trim() } : {}),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to inspect Hugging Face dataset")
      setHfInspectResult({
        dataset: data.dataset,
        totalRows: Number(data.totalRows || 0),
        hasEnvToken: Boolean(data.hasEnvToken),
        splits: Array.isArray(data.splits) ? data.splits : [],
        sampleQuestions: Array.isArray(data.sampleQuestions) ? data.sampleQuestions : [],
      })
      setHfSelectedSplitKey("ALL")
      toast.success(`Found ${Number(data.totalRows || 0).toLocaleString()} readable rows in ${data.dataset}`)
    } catch (err: any) {
      toast.error(err?.message || "Failed to inspect dataset")
    } finally {
      setHfInspecting(false)
    }
  }

  const handleRunHfSync = async () => {
    if (!hfInspectResult) {
      toast.error("Inspect the dataset first.")
      return
    }
    const readableSplits = hfInspectResult.splits.filter((s) => s.numRowsTotal > 0)
    const targetSplits =
      hfSelectedSplitKey === "ALL"
        ? readableSplits
        : readableSplits.filter((s) => `${s.config}::${s.split}` === hfSelectedSplitKey)

    if (targetSplits.length === 0) {
      toast.error("No readable splits selected.")
      return
    }

    const totalToFetch = targetSplits.reduce((s, sp) => s + sp.numRowsTotal, 0)
    hfCancelRef.current = false
    setHfSyncing(true)

    let fetched = 0
    let inserted = 0
    let skippedDuplicates = 0
    let skippedImages = 0
    let skippedInvalid = 0

    setHfProgress({
      fetched: 0,
      total: totalToFetch,
      inserted: 0,
      skippedDuplicates: 0,
      skippedImages: 0,
      skippedInvalid: 0,
      label: "Starting batch sync...",
      done: false,
    })

    try {
      for (const sp of targetSplits) {
        if (hfCancelRef.current) break
        let offset = 0
        let hasMore = true
        while (hasMore && !hfCancelRef.current) {
          const res = await fetch("/api/admin/question-bank/huggingface", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({
              action: "sync_batch",
              dataset: hfInspectResult.dataset,
              config: sp.config,
              split: sp.split,
              offset,
              length: 100,
              examTargets: hfExamTargets,
              skipImageQuestions: hfSkipImages,
              defaultPyqYear: hfDefaultYear ? Number(hfDefaultYear) : null,
              ...(hfTokenInput.trim() ? { hfToken: hfTokenInput.trim() } : {}),
            }),
          })
          const data = await res.json()
          if (!res.ok) {
            throw new Error(data.error || `Sync failed on ${sp.config}/${sp.split} @ offset ${offset}`)
          }

          fetched += Number(data.fetchedCount || 0)
          inserted += Number(data.insertedCount || 0)
          skippedDuplicates += Number(data.skippedDuplicates || 0)
          skippedImages += Number(data.skippedImages || 0)
          skippedInvalid += Number(data.skippedInvalid || 0)
          hasMore = Boolean(data.hasMore)
          offset = Number(data.nextOffset || offset + 100)

          setHfProgress({
            fetched,
            total: totalToFetch,
            inserted,
            skippedDuplicates,
            skippedImages,
            skippedInvalid,
            label: `Syncing ${sp.config}/${sp.split} (${Math.min(offset, sp.numRowsTotal)}/${sp.numRowsTotal})...`,
            done: false,
          })
        }
      }

      setHfProgress({
        fetched,
        total: totalToFetch,
        inserted,
        skippedDuplicates,
        skippedImages,
        skippedInvalid,
        label: hfCancelRef.current ? "Sync stopped by admin." : "Sync completed!",
        done: true,
      })

      toast.success(`Synced ${inserted.toLocaleString()} new PYQs to Question Bank!`)
      loadBank(1)
    } catch (err: any) {
      toast.error(err?.message || "Hugging Face sync failed mid-way")
    } finally {
      setHfSyncing(false)
    }
  }

  const handleSavePreviewToBank = async () => {
    const selectedQuestions = previewItems.filter((_, idx) => previewSelected.has(idx))
    if (selectedQuestions.length === 0) {
      toast.error("Select at least one question to import.")
      return
    }
    setSavingImport(true)
    try {
      const res = await fetch("/api/admin/question-bank", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          questions: selectedQuestions,
          sourceFile: importFile?.name || "Pasted Import",
          defaults: {
            examTargets: importExamTargets,
            subject: uploadScope === "full_set" ? "AUTO" : importSubject,
            classLevel: uploadScope === "subject_wise" ? importClassLevel || undefined : undefined,
            chapter: uploadScope === "subject_wise" ? importChapter || undefined : undefined,
            isPYQ: importIsPYQ,
            pyqYear: importPyqYear ? Number(importPyqYear) : null,
          },
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to save questions")

      toast.success(
        `Saved ${data.insertedCount} question(s) to Question Bank${
          data.skippedDuplicates > 0 ? ` (${data.skippedDuplicates} duplicates skipped)` : ""
        }!`
      )
      setShowImportModal(false)
      resetImportModal()
      loadBank(1)
    } catch (err: any) {
      toast.error(err?.message || "Failed to save imported questions")
    } finally {
      setSavingImport(false)
    }
  }

  const openAddManualModal = () => {
    const defaultSub = (subjectFilter as CompetitiveSubject) || "Physics"
    const defaultCh = CHAPTERS_DATABASE.find((c) => c.subject === defaultSub)
    setModalMode("add")
    setModalQuestion({
      examTargets: examFilter ? [examFilter] : ["NEET"],
      subject: defaultSub,
      classLevel: defaultCh?.grade || "12",
      chapter: defaultCh?.name || "",
      isPYQ: true,
      pyqYear: 2024,
      pyqReference: "NEET 2024",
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900">
            Global Question Bank &amp; Entrance PYQ Sets
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Implement PYQ papers &amp; chapter practice for{" "}
            <strong className="text-slate-700">NEET, JEE Main, JEE Advanced, MHT-CET &amp; Board</strong> here — they automatically show up in Entrance Exam Studio.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto w-full sm:w-auto">
          <button
            type="button"
            onClick={handleDownloadSampleExcel}
            className="flex-1 sm:flex-initial rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 shadow-2xs transition-all cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Download size={14} className="text-emerald-600" />
            <span>Excel Template</span>
          </button>
          <button
            type="button"
            onClick={openAddManualModal}
            className="flex-1 sm:flex-initial rounded-xl px-3.5 py-2.5 text-xs font-semibold text-[#324158] bg-white border border-slate-200 hover:bg-slate-50 shadow-2xs transition-all cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Plus size={15} />
            <span>Add Single Question</span>
          </button>
          <button
            type="button"
            onClick={() => openHfSyncForExam("JEE_MAIN")}
            className="flex-1 sm:flex-initial rounded-xl px-3.5 py-2.5 text-xs font-semibold text-[#324158] bg-[#eaf0f8] border border-[#cbd5e1] hover:bg-[#dce6f5] shadow-2xs transition-all cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Database size={14} className="text-[#324158]" />
            <span>Open Bank Sync</span>
          </button>
          <button
            type="button"
            onClick={() => openManualUploadModal("JEE_MAIN", "full_set")}
            className="flex-1 sm:flex-initial rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 shadow-2xs transition-all cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Upload size={14} />
            <span>Upload PDF / File</span>
          </button>
          <button
            type="button"
            onClick={() => openImplementSetModal("JEE_MAIN", "full_set")}
            className="w-full sm:w-auto rounded-xl px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#2D3A4A] hover:bg-[#1E293B] shadow-xs transition-all cursor-pointer flex items-center justify-center gap-2"
          >
            <Sparkles size={15} />
            <span>+ Implement Question Set</span>
          </button>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 md:gap-5">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
            Total Bank Questions
          </p>
          <p className="text-2xl sm:text-3xl font-extrabold text-[#324158] tracking-tight">
            {stats.totalAll.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 mt-1">Verified questions ready</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
            PYQ Archive (1999–2026)
          </p>
          <p className="text-2xl sm:text-3xl font-extrabold text-[#324158] tracking-tight">
            {stats.pyqTotal.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {stats.byYear.length > 0
              ? `Spanning ${stats.byYear[stats.byYear.length - 1]?.year}–${stats.byYear[0]?.year}`
              : "No PYQ years tagged yet"}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
            Chapter Practice Bank
          </p>
          <p className="text-2xl sm:text-3xl font-extrabold text-[#324158] tracking-tight">
            {stats.practiceTotal.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 mt-1">Non-PYQ topic questions</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
            Subject Coverage
          </p>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs mt-1">
            {SUBJECT_OPTIONS.map((sub) => (
              <div key={sub} className="flex items-center justify-between text-slate-600">
                <span className="truncate">{sub.slice(0, 4)}</span>
                <span className="font-bold text-[#324158]">{stats.bySubject[sub] || 0}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 2-Mode Question Set Management: Full Question Papers vs Chapter-Wise Question Sets */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setBankSectionTab("full_paper")}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                bankSectionTab === "full_paper"
                  ? "bg-[#2D3A4A] text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              1. Full Question Papers (Exam &amp; Year PYQs)
            </button>
            <button
              type="button"
              onClick={() => setBankSectionTab("chapter_wise")}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                bankSectionTab === "chapter_wise"
                  ? "bg-[#2D3A4A] text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              2. Chapter-Wise Question Sets (All Subjects)
            </button>
          </div>

          {(examFilter || yearFilter || chapterFilter) && (
            <button
              type="button"
              onClick={() => {
                setExamFilter("")
                setYearFilter("")
                setChapterFilter("")
                setSourceFilter("all")
                setPagination((p) => ({ ...p, page: 1 }))
              }}
              className="self-start sm:self-auto px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Reset Browser Selection
            </button>
          )}
        </div>

        {bankSectionTab === "full_paper" ? (
          <div className="space-y-3">
            <p className="text-xs text-slate-500">
              Implement full PYQ year sets for <strong>NEET, JEE Main, JEE Advanced, MHT-CET &amp; Board</strong> (no manual PDF required). Click any year pill below to inspect questions.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {EXAM_TARGETS.map((examMeta) => {
            const setInfo = stats.examYearSets?.[examMeta.id]
            const totalForExam = setInfo?.total || 0
            const yearsList = setInfo?.years || []
            const practiceCount = setInfo?.practiceTotal || 0
            const isExamSelected = examFilter === examMeta.id
            const canHfSync = examMeta.id === "JEE_MAIN" || examMeta.id === "JEE_ADVANCED"

            return (
              <div
                key={examMeta.id}
                className={`rounded-2xl border p-3.5 space-y-2.5 transition-all ${
                  isExamSelected
                    ? "border-[#2D3A4A] bg-[#f8fafd] ring-1 ring-[#2D3A4A]"
                    : "border-slate-200 bg-slate-50/40 hover:bg-white"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => filterByImplementedSet(examMeta.id)}
                        className="text-xs sm:text-[13px] font-bold text-[#324158] hover:underline cursor-pointer text-left"
                      >
                        {examMeta.title}
                      </button>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          totalForExam > 0
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {totalForExam.toLocaleString()} Qs
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {examMeta.subjects.map((s) => `${s.slice(0, 4)}: ${setInfo?.bySubject?.[s] || 0}`).join(" · ")}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {canHfSync && (
                      <button
                        type="button"
                        onClick={() => openHfSyncForExam(examMeta.id)}
                        title={`Bulk sync open ${examMeta.title} PYQs`}
                        className="px-2 py-1 rounded-lg border border-[#cbd5e1] bg-[#eaf0f8] hover:bg-[#dce6f5] text-[10px] font-bold text-[#324158] cursor-pointer"
                      >
                        Sync
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openImplementSetModal(examMeta.id, "full_set")}
                      className="px-2.5 py-1 rounded-lg bg-[#2D3A4A] hover:bg-[#1E293B] text-white text-[10px] font-semibold cursor-pointer inline-flex items-center gap-1"
                    >
                      <Plus size={11} /> Add Set
                    </button>
                  </div>
                </div>

                {yearsList.length > 0 || practiceCount > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {yearsList.map((yrObj) => {
                      const activeYr = isExamSelected && yearFilter === String(yrObj.year)
                      const subSummary = Object.entries(yrObj.bySubject)
                        .map(([s, c]) => `${s}: ${c}`)
                        .join(", ")
                      return (
                        <button
                          key={yrObj.year}
                          type="button"
                          title={subSummary}
                          onClick={() => filterByImplementedSet(examMeta.id, yrObj.year)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-all ${
                            activeYr
                              ? "bg-[#2D3A4A] text-white border-[#2D3A4A]"
                              : "bg-white text-slate-700 border-slate-200 hover:border-[#2D3A4A]"
                          }`}
                        >
                          {yrObj.year} · {yrObj.total} Q
                        </button>
                      )
                    })}
                    {practiceCount > 0 && (
                      <button
                        type="button"
                        onClick={() => filterByImplementedSet(examMeta.id, "practice")}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-all ${
                          isExamSelected && sourceFilter === "practice"
                            ? "bg-[#2D3A4A] text-white border-[#2D3A4A]"
                            : "bg-white text-slate-600 border-slate-200 hover:border-slate-400"
                        }`}
                      >
                        Practice · {practiceCount} Q
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-white/80 px-3 py-2 text-[11px] text-slate-500">
                    No PYQ year sets implemented yet for {examMeta.title}.
                  </div>
                )}
              </div>
            )
          })}
            </div>
          </div>
        ) : (
          /* Tab 2: Chapter-Wise Question Sets */
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5 bg-slate-50/70 rounded-2xl border border-slate-200 p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={cwExamFilter}
                  onChange={(e) => {
                    const nextEx = e.target.value
                    setCwExamFilter(nextEx)
                    setCwSelectedChapters(new Set())
                    const meta = EXAM_TARGETS.find((x) => x.id === nextEx)
                    if (meta && !meta.subjects.includes(cwSubjectFilter)) {
                      setCwSubjectFilter(meta.subjects[0])
                    }
                  }}
                  className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800"
                >
                  {EXAM_TARGETS.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.title}
                    </option>
                  ))}
                </select>

                <div className="flex flex-wrap gap-1">
                  {(EXAM_TARGETS.find((e) => e.id === cwExamFilter)?.subjects || SUBJECT_OPTIONS).map((sub) => (
                    <button
                      key={sub}
                      type="button"
                      onClick={() => {
                        setCwSubjectFilter(sub)
                        setCwSelectedChapters(new Set())
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                        cwSubjectFilter === sub
                          ? "bg-[#2D3A4A] text-white border-[#2D3A4A]"
                          : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      {sub}
                    </button>
                  ))}
                </div>

                <select
                  value={cwClassFilter}
                  onChange={(e) => setCwClassFilter(e.target.value as "" | "11" | "12")}
                  className="h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700"
                >
                  <option value="">Cl. 11 &amp; 12</option>
                  <option value="11">Class 11</option>
                  <option value="12">Class 12</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={cwPerChapterCount}
                  onChange={(e) => setCwPerChapterCount(Number(e.target.value))}
                  className="h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                >
                  <option value={5}>5 Qs / chapter</option>
                  <option value={10}>10 Qs / chapter</option>
                  <option value={15}>15 Qs / chapter</option>
                  <option value={20}>20 Qs / chapter</option>
                </select>

                <select
                  value={cwDifficulty}
                  onChange={(e) => setCwDifficulty(e.target.value as any)}
                  className="h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                >
                  <option value="balanced">Balanced</option>
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>

                <button
                  type="button"
                  disabled={cwBuilding}
                  onClick={() => {
                    const emptyChs = CHAPTERS_DATABASE.filter(
                      (c) =>
                        c.subject === cwSubjectFilter &&
                        (!cwClassFilter || c.grade === cwClassFilter) &&
                        c.exams.includes(cwExamFilter as any) &&
                        (stats.chapterCounts?.[c.name]?.byExam?.[cwExamFilter] || 0) === 0
                    )
                      .slice(0, 5)
                      .map((c) => c.name)
                    setCwSelectedChapters(new Set(emptyChs))
                    if (emptyChs.length === 0) toast.info("All visible chapters already have questions!")
                  }}
                  className="h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Pick 5 Empty
                </button>

                {cwBuilding ? (
                  <button
                    type="button"
                    onClick={() => {
                      cwCancelRef.current = true
                    }}
                    className="h-9 px-4 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    Stop Build
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={cwSelectedChapters.size === 0}
                    onClick={() => void handleBuildChapterWiseSets()}
                    className="h-9 px-4 rounded-xl bg-[#2D3A4A] hover:bg-[#1E293B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles size={13} /> Build Selected ({cwSelectedChapters.size})
                  </button>
                )}
              </div>
            </div>

            {cwProgress && (
              <div className="rounded-xl border border-[#cbd5e1] bg-[#f4f7fb] px-4 py-2.5 flex items-center justify-between text-xs font-semibold text-[#324158]">
                <span>{cwProgress.label}</span>
                <span>
                  {cwProgress.done}/{cwProgress.total} chapters · +{cwProgress.saved} Qs saved
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-80 overflow-y-auto pr-1">
              {CHAPTERS_DATABASE.filter(
                (c) =>
                  c.subject === cwSubjectFilter &&
                  (!cwClassFilter || c.grade === cwClassFilter) &&
                  c.exams.includes(cwExamFilter as any)
              ).map((ch) => {
                const countForExam = stats.chapterCounts?.[ch.name]?.byExam?.[cwExamFilter] || 0
                const totalForChapter = stats.chapterCounts?.[ch.name]?.total || 0
                const isChecked = cwSelectedChapters.has(ch.name)

                return (
                  <div
                    key={ch.id}
                    className={`rounded-xl border p-3 flex items-center justify-between gap-2 transition-all ${
                      isChecked
                        ? "border-[#2D3A4A] bg-[#f4f7fb]"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={cwBuilding}
                        onChange={() => {
                          setCwSelectedChapters((prev) => {
                            const next = new Set(prev)
                            if (next.has(ch.name)) next.delete(ch.name)
                            else next.add(ch.name)
                            return next
                          })
                        }}
                        className="w-4 h-4 mt-0.5 accent-[#2D3A4A] cursor-pointer shrink-0"
                      />
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => {
                            setExamFilter(cwExamFilter)
                            setSubjectFilter(ch.subject)
                            setChapterFilter(ch.name)
                            setYearFilter("")
                            setSourceFilter("all")
                            setPagination((p) => ({ ...p, page: 1 }))
                            document
                              .getElementById("question-bank-browser")
                              ?.scrollIntoView({ behavior: "smooth", block: "start" })
                          }}
                          className="text-xs font-bold text-[#324158] hover:underline text-left truncate block max-w-full cursor-pointer"
                        >
                          {ch.name}
                        </button>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          Class {ch.grade} · {countForExam > 0 ? `${countForExam} in ${cwExamFilter.replace("_", " ")}` : `0 in ${cwExamFilter.replace("_", " ")}`}
                          {totalForChapter > countForExam ? ` (${totalForChapter} total)` : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          countForExam > 0
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {countForExam} Q
                      </span>
                      <button
                        type="button"
                        disabled={cwBuilding}
                        title={`Auto-build ${cwPerChapterCount} questions for ${ch.name}`}
                        onClick={() => void handleBuildChapterWiseSets([ch.name])}
                        className="px-2 py-1 rounded-lg bg-[#eaf0f8] hover:bg-[#dce6f5] text-[#324158] text-[10px] font-bold cursor-pointer disabled:opacity-50"
                      >
                        + {cwPerChapterCount} Q
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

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

            {(search || examFilter || subjectFilter || classFilter || chapterFilter || yearFilter || sourceFilter !== "all" || difficultyFilter) && (
              <button
                type="button"
                onClick={() => {
                  setSearch("")
                  setExamFilter("")
                  setSubjectFilter("")
                  setClassFilter("")
                  setChapterFilter("")
                  setYearFilter("")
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
                      const isCorrect = Array.isArray(item.correctAnswer)
                        ? item.correctAnswer.includes(opt) || item.correctAnswer.includes(label)
                        : item.correctAnswer === opt || item.correctAnswer === label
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
                          <div className="flex-1 min-w-0">
                            <MathRenderer content={opt} />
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
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Implement PYQ Set or Chapter Questions
                </h2>
                <p className="text-xs text-slate-500">
                  1. Choose Exam &amp; Year → 2. Upload Paper (PDF / Word / Excel / JSON) → 3. Save directly to Question Bank.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 flex-1">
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

                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">Default PYQ Year</label>
                      <select
                        disabled={!importIsPYQ}
                        value={importPyqYear}
                        onChange={(e) => setImportPyqYear(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-medium bg-white disabled:opacity-50"
                      >
                        <option value="">Auto-detect year from text (e.g. [2019])</option>
                        {PYQ_YEAR_OPTIONS.map((yr) => (
                          <option key={yr} value={yr}>
                            {yr}
                          </option>
                        ))}
                      </select>
                    </div>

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
                  </div>

                  {/* File Upload Box */}
                  <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/60 p-5 text-center space-y-2.5">
                    <input
                      ref={importFileRef}
                      type="file"
                      accept=".pdf,.docx,.xlsx,.xls,.csv,.json,.txt"
                      onChange={(e) => setImportFile(e.target.files?.[0] || null)}
                      className="hidden"
                    />
                    <div className="w-11 h-11 rounded-2xl bg-[#eaf0f8] text-[#324158] flex items-center justify-center mx-auto">
                      <FileSpreadsheet size={20} />
                    </div>
                    <div>
                      <p className="text-xs sm:text-sm font-semibold text-slate-800">
                        {importFile ? importFile.name : "Select PDF, Word (.docx), Excel/CSV, or JSON file"}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Supports text &amp; scanned PDFs, MS Word `.docx` files, spreadsheets, and structured JSON arrays.
                      </p>
                    </div>
                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => importFileRef.current?.click()}
                        className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        Choose File
                      </button>
                      {importFile && (
                        <button
                          type="button"
                          onClick={() => {
                            setImportFile(null)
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
                    <div className="text-xs text-[#324158]">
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

                  {/* Subject breakdown filter tabs in preview */}
                  {(() => {
                    const counts: Record<string, number> = {}
                    for (const it of previewItems) {
                      counts[it.subject] = (counts[it.subject] || 0) + 1
                    }
                    const subjectsPresent = Object.keys(counts)
                    if (subjectsPresent.length === 0) return null
                    return (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewSubjectFilter("all")}
                          className={`px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer ${
                            previewSubjectFilter === "all"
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
                            onClick={() => setPreviewSubjectFilter(sub)}
                            className={`px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer ${
                              previewSubjectFilter === sub
                                ? "bg-[#2D3A4A] text-white border-[#2D3A4A]"
                                : "bg-white text-slate-600 border-slate-200"
                            }`}
                          >
                            {sub} ({counts[sub]})
                          </button>
                        ))}
                      </div>
                    )
                  })()}

                  <div className="space-y-3">
                    {previewItems
                      .map((q, idx) => ({ q, idx }))
                      .filter(({ q }) => previewSubjectFilter === "all" || q.subject === previewSubjectFilter)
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
                                  Check Answer
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setEditingPreviewIndex(idx)
                                setModalMode("preview")
                                setModalQuestion({ ...q })
                              }}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer inline-flex items-center gap-1"
                            >
                              <Edit3 size={12} /> Edit
                            </button>
                          </div>

                          <div className="text-xs text-slate-800">
                            <MathRenderer content={q.questionText} />
                          </div>

                          {q.questionImage && (
                            <div className="my-2 max-w-sm rounded-xl border border-slate-200 bg-white p-2">
                              <QuestionDiagram
                                src={q.questionImage}
                                alt={`Diagram for Question ${q.questionNumber || idx + 1}`}
                              />
                            </div>
                          )}

                          {q.options.length > 0 ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                              {q.options.map((opt, oi) => {
                                const isAns = Array.isArray(q.correctAnswer)
                                  ? q.correctAnswer.includes(opt)
                                  : q.correctAnswer === opt
                                return (
                                  <div
                                    key={oi}
                                    className={`px-2.5 py-1.5 rounded-lg border ${
                                      isAns ? "bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold" : "bg-slate-50 border-slate-200 text-slate-600"
                                    }`}
                                  >
                                    <MathRenderer content={opt} />
                                  </div>
                                )
                              })}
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

            <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-3 bg-slate-50/70">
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

      {/* Hugging Face Open PYQ Sync Modal */}
      {showHfModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#324158] flex items-center gap-2">
                  <Database size={18} className="text-[#324158]" />
                  <span>Sync Open-License PYQs from Hugging Face</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Fetch pure text &amp; LaTeX PYQ datasets directly via API (~1 KB/question — keeps MongoDB Free Tier compact).
                </p>
              </div>
              <button
                type="button"
                disabled={hfSyncing}
                onClick={() => setShowHfModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer disabled:opacity-40"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* Curated Verified Open Presets */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  Verified Open-License PYQ Presets
                </label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {HF_DATASET_PRESETS.map((preset) => {
                    const active = hfDatasetInput.trim().toLowerCase() === preset.id.toLowerCase()
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={hfSyncing || hfInspecting}
                        onClick={() => selectHfPreset(preset)}
                        className={`text-left rounded-2xl border p-3.5 transition-all cursor-pointer disabled:opacity-60 ${
                          active
                            ? "border-[#2D3A4A] bg-[#f4f7fb] ring-1 ring-[#2D3A4A]"
                            : "border-slate-200 bg-white hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 truncate">{preset.title}</span>
                          <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold shrink-0">
                            {preset.license}
                          </span>
                        </div>
                        <p className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">{preset.id}</p>
                        <p className="text-[11px] text-slate-600 mt-1 line-clamp-2">{preset.summary}</p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-2 text-[10px] font-semibold text-slate-600">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100">{preset.yearCoverage}</span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100">~{preset.approxRows.toLocaleString()} rows</span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100">{preset.subjects.join(", ")}</span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Dataset ID + Exam & Storage Config */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-end">
                <div className="lg:col-span-6">
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Dataset ID or Hugging Face URL
                  </label>
                  <input
                    type="text"
                    disabled={hfSyncing}
                    value={hfDatasetInput}
                    onChange={(e) => {
                      setHfDatasetInput(e.target.value)
                      setHfInspectResult(null)
                    }}
                    placeholder="e.g. PhysicsWallahAI/JEE-Main-2025-Math"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-mono bg-white"
                  />
                </div>

                <div className="lg:col-span-3">
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Fallback PYQ Year (If missing)
                  </label>
                  <select
                    disabled={hfSyncing}
                    value={hfDefaultYear}
                    onChange={(e) => setHfDefaultYear(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-medium bg-white"
                  >
                    <option value="">Auto-detect from row</option>
                    {PYQ_YEAR_OPTIONS.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="lg:col-span-3">
                  <button
                    type="button"
                    disabled={hfInspecting || hfSyncing || !hfDatasetInput.trim()}
                    onClick={handleInspectHfDataset}
                    className="w-full h-10 px-4 rounded-xl bg-[#2D3A4A] hover:bg-[#1E293B] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {hfInspecting ? (
                      <>
                        <Loader2 size={14} className="animate-spin" /> Inspecting...
                      </>
                    ) : (
                      <>
                        <RefreshCw size={14} /> Inspect Dataset
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                    Tag Questions Under Exam(s)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {EXAM_TARGETS.map((ex) => {
                      const active = hfExamTargets.includes(ex.id)
                      return (
                        <button
                          key={ex.id}
                          type="button"
                          disabled={hfSyncing}
                          onClick={() => toggleHfExamTarget(ex.id)}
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

                <div className="space-y-2">
                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hfSkipImages}
                      disabled={hfSyncing}
                      onChange={(e) => setHfSkipImages(e.target.checked)}
                      className="w-4 h-4 mt-0.5 accent-[#2D3A4A]"
                    />
                    <span className="text-xs text-slate-700">
                      <strong>Text-Only Storage Protection</strong> — skip rows requiring diagrams/images so MongoDB stays lightweight (~1 KB/question).
                    </span>
                  </label>

                  <input
                    type="password"
                    disabled={hfSyncing}
                    value={hfTokenInput}
                    onChange={(e) => setHfTokenInput(e.target.value)}
                    placeholder="Optional Hugging Face Read Token (hf_...) to avoid rate limits"
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs bg-white"
                  />
                </div>
              </div>

              {/* Dataset Splits & Live Sample Preview */}
              {hfInspectResult && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-[#324158]">
                        {hfInspectResult.dataset} — {hfInspectResult.totalRows.toLocaleString()} total readable rows
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {hfInspectResult.hasEnvToken
                          ? "Server HF_TOKEN active for higher API rate limits."
                          : "Using public Hugging Face Dataset Viewer API."}
                      </p>
                    </div>

                    <select
                      disabled={hfSyncing}
                      value={hfSelectedSplitKey}
                      onChange={(e) => setHfSelectedSplitKey(e.target.value)}
                      className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                    >
                      <option value="ALL">
                        Sync All Readable Splits ({hfInspectResult.totalRows.toLocaleString()} rows)
                      </option>
                      {hfInspectResult.splits
                        .filter((s) => s.numRowsTotal > 0)
                        .map((s) => (
                          <option key={`${s.config}::${s.split}`} value={`${s.config}::${s.split}`}>
                            {s.config} / {s.split} ({s.numRowsTotal.toLocaleString()} rows)
                          </option>
                        ))}
                    </select>
                  </div>

                  {hfInspectResult.sampleQuestions.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Live Normalized Sample Preview ({hfInspectResult.sampleQuestions.length})
                      </p>
                      <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                        {hfInspectResult.sampleQuestions.map((sq, i) => (
                          <div key={i} className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                              <span className="px-2 py-0.5 rounded bg-[#eaf0f8] text-[#324158]">{sq.subject}</span>
                              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">{sq.chapter}</span>
                              {sq.pyqYear && (
                                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  PYQ {sq.pyqYear}
                                </span>
                              )}
                              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 uppercase">
                                {sq.questionFormat}
                              </span>
                            </div>
                            <div className="text-xs text-slate-800 line-clamp-3">
                              <MathRenderer content={sq.questionText} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Sync Progress Bar */}
              {hfProgress && (
                <div className="rounded-2xl border border-[#cbd5e1] bg-[#f4f7fb] p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-bold text-[#324158]">
                    <span>{hfProgress.label}</span>
                    <span>
                      {hfProgress.total > 0
                        ? `${Math.min(100, Math.round((hfProgress.fetched / hfProgress.total) * 100))}%`
                        : "100%"}
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-white border border-slate-200 overflow-hidden">
                    <div
                      className="h-full bg-[#2D3A4A] transition-all duration-300"
                      style={{
                        width: `${
                          hfProgress.total > 0
                            ? Math.min(100, Math.round((hfProgress.fetched / hfProgress.total) * 100))
                            : 100
                        }%`,
                      }}
                    />
                  </div>
                  <div className="flex flex-wrap gap-3 text-[11px] font-semibold text-slate-600">
                    <span className="text-emerald-700">New Saved: {hfProgress.inserted.toLocaleString()}</span>
                    <span>Duplicates Skipped: {hfProgress.skippedDuplicates.toLocaleString()}</span>
                    <span>Image-Rows Skipped: {hfProgress.skippedImages.toLocaleString()}</span>
                    {hfProgress.skippedInvalid > 0 && (
                      <span>Incomplete Skipped: {hfProgress.skippedInvalid.toLocaleString()}</span>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-3 bg-slate-50/70">
              {hfSyncing ? (
                <button
                  type="button"
                  onClick={() => {
                    hfCancelRef.current = true
                  }}
                  className="px-4 py-2 rounded-xl border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 cursor-pointer"
                >
                  Stop After Current Batch
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowHfModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Close
                </button>
              )}

              <button
                type="button"
                disabled={hfSyncing || !hfInspectResult || hfInspectResult.totalRows === 0}
                onClick={handleRunHfSync}
                className="px-5 py-2.5 rounded-xl bg-[#2D3A4A] hover:bg-[#1E293B] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {hfSyncing ? (
                  <>
                    <Loader2 size={14} className="animate-spin" /> Syncing Batches...
                  </>
                ) : (
                  <>
                    <Sparkles size={14} /> Sync Questions to Bank
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Auto Implement Full Paper / Year Set Modal (Zero Manual PDF) */}
      {showAutoPaperModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#324158]">
                  Implement Full Question Paper / PYQ Set
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  No PDF upload needed — auto-build a year set directly or sync from open JEE repositories.
                </p>
              </div>
              <button
                type="button"
                disabled={apBuilding}
                onClick={() => setShowAutoPaperModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer disabled:opacity-40"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              {/* Target Exam Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
                  1. Select Exam(s)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {EXAM_TARGETS.map((ex) => {
                    const active = apExamTargets.includes(ex.id)
                    return (
                      <button
                        key={ex.id}
                        type="button"
                        disabled={apBuilding}
                        onClick={() => {
                          setApExamTargets([ex.id])
                          setApSubjectCounts({
                            Physics: ex.subjects.includes("Physics") ? 10 : 0,
                            Chemistry: ex.subjects.includes("Chemistry") ? 10 : 0,
                            Mathematics: ex.subjects.includes("Mathematics") ? 10 : 0,
                            Biology: ex.subjects.includes("Biology") ? 10 : 0,
                          })
                        }}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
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

              {/* Quick Open Sync Option for JEE Main / JEE Adv */}
              {(apExamTargets.includes("JEE_MAIN") || apExamTargets.includes("JEE_ADVANCED")) && (
                <div className="rounded-2xl border border-[#cbd5e1] bg-[#eaf0f8]/70 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-[#324158]">
                      Fastest Option: 1-Click Open Hugging Face PYQ Sync
                    </p>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      Import hundreds of structured JEE Main (2025, Multi-year) &amp; JEE Advanced (2016–2026) PYQs instantly without waiting.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAutoPaperModal(false)
                      openHfSyncForExam(apExamTargets[0] || "JEE_MAIN")
                    }}
                    className="px-3.5 py-2 rounded-xl bg-[#2D3A4A] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Database size={13} /> Open HF Sync
                  </button>
                </div>
              )}

              {/* Auto-Build Full Paper Year Set via AI (Works for CET, NEET, JEE, Board) */}
              <div className="rounded-2xl border border-slate-200 p-4 space-y-3.5 bg-slate-50/40">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-[#324158]">
                      2. Auto-Build Full Year Paper Set (Works for NEET, MHT-CET, JEE &amp; Board)
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Generates clean text + LaTeX questions directly into this exam &amp; year set inside Question Bank.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1">PYQ / Paper Year</label>
                    <select
                      disabled={apBuilding}
                      value={apYear}
                      onChange={(e) => setApYear(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                    >
                      {PYQ_YEAR_OPTIONS.map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1">Difficulty Profile</label>
                    <select
                      disabled={apBuilding}
                      value={apDifficulty}
                      onChange={(e) => setApDifficulty(e.target.value as any)}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                    >
                      <option value="balanced">Balanced (Exam Mix)</option>
                      <option value="easy">Easy</option>
                      <option value="medium">Medium</option>
                      <option value="hard">Hard</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                    Questions per Subject (0–25 per batch)
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {(EXAM_TARGETS.find((e) => e.id === (apExamTargets[0] || "JEE_MAIN"))?.subjects || SUBJECT_OPTIONS).map(
                      (sub) => (
                        <div key={sub} className="rounded-xl border border-slate-200 bg-white p-2.5">
                          <label className="text-[11px] font-bold text-slate-700 block mb-1">{sub}</label>
                          <input
                            type="number"
                            min={0}
                            max={25}
                            disabled={apBuilding}
                            value={apSubjectCounts[sub] ?? 0}
                            onChange={(e) =>
                              setApSubjectCounts((prev) => ({
                                ...prev,
                                [sub]: Math.max(0, Math.min(25, Number(e.target.value) || 0)),
                              }))
                            }
                            className="w-full h-8 px-2 rounded-lg border border-slate-200 text-xs font-bold text-[#324158]"
                          />
                        </div>
                      )
                    )}
                  </div>
                </div>

                {apProgress && (
                  <div className="rounded-xl border border-[#cbd5e1] bg-white p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-bold text-[#324158]">
                      <span>{apProgress.label}</span>
                      <span>
                        {apProgress.done}/{apProgress.total} subjects · +{apProgress.saved} Qs
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
              <button
                type="button"
                disabled={apBuilding}
                onClick={() => {
                  setShowAutoPaperModal(false)
                  openManualUploadModal(apExamTargets[0] || "JEE_MAIN", "full_set")
                }}
                className="text-xs font-semibold text-slate-600 hover:text-[#324158] underline cursor-pointer"
              >
                Or upload a PDF / Word / Excel manually
              </button>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={apBuilding}
                  onClick={() => setShowAutoPaperModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={apBuilding}
                  onClick={handleAutoBuildPaperSet}
                  className="px-5 py-2.5 rounded-xl bg-[#2D3A4A] hover:bg-[#1E293B] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {apBuilding ? (
                    <>
                      <Loader2 size={14} className="animate-spin" /> Building Set...
                    </>
                  ) : (
                    <>
                      <Sparkles size={14} /> Auto-Build &amp; Save Set
                    </>
                  )}
                </button>
              </div>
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
                                pyqReference: yr ? `${prev.examTargets[0]?.replace("_", " ")} ${yr}` : "PYQ",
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
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Question Text (supports $...$ LaTeX)</label>
                <textarea
                  required
                  rows={3}
                  value={modalQuestion.questionText}
                  onChange={(e) => setModalQuestion((prev) => (prev ? { ...prev, questionText: e.target.value } : prev))}
                  className="w-full p-2.5 rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Diagram SVG / Image URL (Optional)
                </label>
                <input
                  type="text"
                  value={modalQuestion.questionImage || ""}
                  onChange={(e) =>
                    setModalQuestion((prev) => (prev ? { ...prev, questionImage: e.target.value } : prev))
                  }
                  placeholder="<svg ...>...</svg> or image URL"
                  className="w-full h-9 px-3 rounded-xl border border-slate-200"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {[0, 1, 2, 3].map((oi) => (
                  <div key={oi}>
                    <label className="font-semibold text-slate-700 block mb-1">
                      Option {["A", "B", "C", "D"][oi]}
                    </label>
                    <input
                      type="text"
                      value={modalQuestion.options[oi] || ""}
                      onChange={(e) => {
                        setModalQuestion((prev) => {
                          if (!prev) return prev
                          const opts = [...(prev.options || ["", "", "", ""])]
                          while (opts.length < 4) opts.push("")
                          opts[oi] = e.target.value
                          return { ...prev, options: opts }
                        })
                      }}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-200"
                    />
                  </div>
                ))}
              </div>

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
