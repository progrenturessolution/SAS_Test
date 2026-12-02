"use client"

import { Suspense, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Code2,
  FileText,
  FileUp,
  GraduationCap,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Minus,
  Plus,
  RefreshCw,
  Shield,
  Sliders,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from "lucide-react"
import { toast } from "sonner"
import { ExamAboutField } from "@/components/exam/ExamAboutField"
import { ExamDateTimePicker } from "@/components/exam/ExamDateTimePicker"
import { QuestionDiagram } from "@/components/exam/QuestionDiagram"
import { MathRenderer } from "@/components/exam/MathRenderer"
import { resolveExamMarksMetadata } from "@/lib/examEditHelper"
import { getCleanExamDescription } from "@/lib/attemptHelpers"
import { getExamEndDateTime, getExamStartDateTime } from "@/lib/examSchedule"
import {
  buildDepartmentalTopicTasks,
  syncFormatCountsToTotal,
  type DepartmentalFormatRowInput,
  type DepartmentalQuestionFormat,
} from "@/lib/departmentalPlanner"

interface GeneratedQuestion {
  id?: string
  type: string
  questionFormat?: string
  topic?: string
  chapter?: string
  questionText: string
  questionImage?: string
  title?: string
  options?: string[]
  correctAnswer?: string | string[] | number | number[] | boolean
  explanation?: string
  modelAnswer?: string
  rubric?: string[]
  wordLimit?: number | string
  blanks?: Array<{ id?: number; label?: string; answer: string; alsoAccept?: string[] }>
  caseInsensitive?: boolean
  codeSnippet?: string
  codeLanguage?: string
  marks: number
  negativeMark?: number
  difficulty?: string
  constraints?: string[]
  codeTemplates?: Record<string, string>
  driverCode?: Record<string, string>
  testCases?: Array<{ input: string; expectedOutput: string; isHidden?: boolean }>
}

interface TopicRow {
  id: string
  topic: string
  count: number
}

interface FormatRow extends DepartmentalFormatRowInput {
  label: string
  badgeHint?: string
}

const STEPS = [
  { step: 1, label: "Course Setup" },
  { step: 2, label: "Topics & Blueprint" },
  { step: 3, label: "Questions" },
  { step: 4, label: "Exam Details" },
  { step: 5, label: "Settings" },
  { step: 6, label: "Publish" },
]

const ASSESSMENT_CATEGORIES = [
  { value: "Unit Test", label: "Unit Test / Quiz", subtitle: "Quick topic or weekly assessment" },
  { value: "Mid-Semester", label: "Mid-Semester Exam", subtitle: "Mid-term syllabus evaluation" },
  { value: "End-Semester", label: "End-Semester Theory", subtitle: "Comprehensive semester paper" },
  { value: "Lab Practical", label: "Lab / Practical Coding", subtitle: "Theory + coding lab problems" },
  { value: "Placement Prep", label: "Placement & Aptitude", subtitle: "Branch & interview readiness" },
]

const INITIAL_FORMAT_ROWS: FormatRow[] = [
  { format: "mcq_single", label: "Single-Choice MCQ", checked: true, count: 8, marks: 2 },
  { format: "mcq_multi", label: "Multi-Correct MCQ", checked: false, count: 2, marks: 3 },
  { format: "diagram", label: "Diagram Based (Visual SVG)", badgeHint: "Visual", checked: false, count: 2, marks: 4 },
  { format: "true_false", label: "True / False", checked: false, count: 2, marks: 1 },
  { format: "fib", label: "Fill in Blanks", checked: false, count: 2, marks: 2 },
  { format: "descriptive", label: "Descriptive / Long Answer", checked: true, count: 2, marks: 5 },
]

const DEFAULT_INSTRUCTIONS = [
  "Read all questions carefully before answering.",
  "Do not switch tabs or exit the exam screen during the test.",
  "Ensure you have completed all required questions before finishing the exam.",
]

function makeRowId() {
  return Math.random().toString(36).slice(2, 10)
}

function getFormatFilterKey(q: GeneratedQuestion): string {
  if (q.type === "coding") return "coding"
  if (q.questionFormat === "diagram" || /^<svg\b/i.test(String(q.questionImage || ""))) return "diagram"
  if (q.questionFormat === "mcq_multi" || Array.isArray(q.correctAnswer)) return "mcq_multi"
  if (q.type === "truefalse" || q.questionFormat === "true_false") return "true_false"
  if (q.type === "fillblanks" || q.questionFormat === "fib") return "fib"
  if (q.type === "descriptive" || q.questionFormat === "descriptive") return "descriptive"
  return "mcq_single"
}

function getFormatDisplayLabel(key: string): string {
  switch (key) {
    case "diagram":
      return "Diagram Based"
    case "mcq_multi":
      return "Multi-Correct"
    case "true_false":
      return "True / False"
    case "fib":
      return "Fill in Blanks"
    case "descriptive":
      return "Descriptive"
    case "coding":
      return "Coding Problem"
    default:
      return "MCQ"
  }
}

function toDateInputValue(rawDate?: string | Date | null): string {
  if (!rawDate) return ""
  const d = new Date(rawDate)
  if (Number.isNaN(d.getTime())) return ""
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

function toTimeInputValue(rawTime?: string | null, fallbackDate?: string | Date | null): string {
  if (rawTime && /^\d{1,2}:\d{2}/.test(rawTime)) {
    const [hh, mm] = rawTime.split(":")
    return `${hh.padStart(2, "0")}:${mm.slice(0, 2).padStart(2, "0")}`
  }
  if (!fallbackDate) return ""
  const d = new Date(fallbackDate)
  if (Number.isNaN(d.getTime())) return ""
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}

function DepartmentalExamsStudioContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const editExamId = searchParams.get("edit")
  const pdfInputRef = useRef<HTMLInputElement>(null)
  const abortControllerRef = useRef<AbortController | null>(null)

  const [editingExamId, setEditingExamId] = useState<string | null>(editExamId)
  const [loadingExistingExam, setLoadingExistingExam] = useState(Boolean(editExamId))
  const [accessLoading, setAccessLoading] = useState(true)
  const [hasAccess, setHasAccess] = useState(false)
  const [isCollegeAdmin, setIsCollegeAdmin] = useState(false)
  const [isQuotaReached, setIsQuotaReached] = useState(false)
  const [maxExams, setMaxExams] = useState(50)
  const [examCount, setExamCount] = useState(0)
  const [departmentName, setDepartmentName] = useState("")
  const [departmentCode, setDepartmentCode] = useState("")
  const [themeColor, setThemeColor] = useState("#2D3A4A")

  // Wizard step state (matches Entrance & Other Exams flow)
  const [currentStep, setCurrentStep] = useState(1)

  // Step 1: Course Setup & Syllabus PDF
  const [category, setCategory] = useState("Mid-Semester")
  const [subject, setSubject] = useState("")
  const [semester, setSemester] = useState("Sem IV")
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium")
  const [uploadingPdf, setUploadingPdf] = useState(false)
  const [pdfFileName, setPdfFileName] = useState("")
  const [syllabusSummary, setSyllabusSummary] = useState("")
  const [detectedTopics, setDetectedTopics] = useState<string[]>([])

  // Step 2: Multi-Topic Rows + Question Format Matrix + Negative Marking
  const [topicRows, setTopicRows] = useState<TopicRow[]>([
    { id: "topic_1", topic: "", count: 5 },
    { id: "topic_2", topic: "", count: 5 },
  ])
  const [formatRows, setFormatRows] = useState<FormatRow[]>(INITIAL_FORMAT_ROWS)
  const [formatCountsCustomized, setFormatCountsCustomized] = useState(false)
  const [negativeMarkingEnabled, setNegativeMarkingEnabled] = useState(false)
  const [negativeMarkPenalty, setNegativeMarkPenalty] = useState(0.25)
  const [customInstructions, setCustomInstructions] = useState("")

  // Step 3: Generated Questions + Filters + Streaming Progress + Lab Coding Add-on
  const [generating, setGenerating] = useState(false)
  const [generationProgress, setGenerationProgress] = useState<{ done: number; total: number } | null>(null)
  const [questions, setQuestions] = useState<GeneratedQuestion[]>([])
  const [activeQuestionFilter, setActiveQuestionFilter] = useState("all")
  const [codingPrompt, setCodingPrompt] = useState("")
  const [generatingCoding, setGeneratingCoding] = useState(false)

  // Step 4: Exam Details
  const [title, setTitle] = useState("")
  const [duration, setDuration] = useState(60)
  const [passingPercentage, setPassingPercentage] = useState(40)
  const [aboutExam, setAboutExam] = useState("")
  const [instructionsList, setInstructionsList] = useState<string[]>(DEFAULT_INSTRUCTIONS)

  // Step 5: Settings & Schedule
  const [randomizeQuestions, setRandomizeQuestions] = useState(true)
  const [showResults, setShowResults] = useState(true)
  const [allowReview, setAllowReview] = useState(false)
  const [faceDetection, setFaceDetection] = useState(true)
  const [tabSwitch, setTabSwitch] = useState(true)
  const [fullscreen, setFullscreen] = useState(true)
  const [startDate, setStartDate] = useState("")
  const [startTime, setStartTime] = useState("")
  const [endDate, setEndDate] = useState("")
  const [endTime, setEndTime] = useState("")

  // Step 6: Save / Publish state
  const [savingExam, setSavingExam] = useState<"draft" | "active" | null>(null)

  useEffect(() => {
    fetch("/api/admin/institute-access", { credentials: "include" })
      .then((r) => r.json())
      .then((d) => {
        setHasAccess(Boolean(d.hasDepartmentalExamsAccess))
        setIsCollegeAdmin(Boolean(d.isCollegeAdmin))
        setIsQuotaReached(Boolean(d.isExamQuotaReached))
        if (d.maxExams !== undefined) setMaxExams(Number(d.maxExams))
        if (d.examCount !== undefined) setExamCount(Number(d.examCount))
        if (d.departmentName) setDepartmentName(d.departmentName)
        if (d.departmentCode) setDepartmentCode(d.departmentCode)
        if (d.themeColor) setThemeColor(d.themeColor)
      })
      .catch(() => {
        setHasAccess(false)
      })
      .finally(() => setAccessLoading(false))
  }, [])

  // Load existing Departmental exam when ?edit=<id> is provided
  useEffect(() => {
    if (accessLoading || !hasAccess) return
    if (!editExamId) {
      setEditingExamId(null)
      setLoadingExistingExam(false)
      return
    }

    let cancelled = false
    setLoadingExistingExam(true)
    fetch(`/api/exams/${editExamId}`, { credentials: "include" })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data.exam) {
          throw new Error(data.error || "Failed to load exam for editing")
        }
        return data.exam
      })
      .then((exam) => {
        if (cancelled) return
        setEditingExamId(String(exam._id || editExamId))
        setTitle(String(exam.title || ""))
        setSubject(String(exam.subject || ""))
        if (exam.class) setSemester(String(exam.class))
        if (exam.duration) setDuration(Math.max(5, Number(exam.duration) || 60))

        const totalM = Number(exam.totalMarks) || 0
        const passM = Number(exam.passMarks) || 0
        if (totalM > 0 && passM > 0) {
          setPassingPercentage(Math.min(100, Math.max(1, Math.round((passM / totalM) * 100))))
        }

        const cleanAbout = getCleanExamDescription(exam.description, exam.instructions) || ""
        setAboutExam(cleanAbout)

        if (Array.isArray(exam.instructions) && exam.instructions.length > 0) {
          setInstructionsList(exam.instructions.map((line: unknown) => String(line || "")))
        }

        const firstSection = Array.isArray(exam.sections) ? exam.sections[0] : null
        if (firstSection?.name) {
          const parsedCat = String(firstSection.name).split("—")[0]?.trim()
          if (ASSESSMENT_CATEGORIES.some((c) => c.value === parsedCat)) {
            setCategory(parsedCat)
          }
        }
        if (firstSection?.negativeMarking !== undefined) {
          setNegativeMarkingEnabled(Boolean(firstSection.negativeMarking))
        }
        if (Number(firstSection?.sectionNegativeMark) > 0) {
          setNegativeMarkPenalty(Number(firstSection.sectionNegativeMark))
        }

        if (exam.settings) {
          setRandomizeQuestions(exam.settings.randomize ?? true)
          setShowResults(exam.settings.showResults ?? true)
          setAllowReview(exam.settings.allowReview ?? false)
          if (exam.settings.negativeMarking !== undefined) {
            setNegativeMarkingEnabled(Boolean(exam.settings.negativeMarking))
          }
          if (exam.settings.proctoring) {
            setFaceDetection(exam.settings.proctoring.faceDetection ?? true)
            setTabSwitch(exam.settings.proctoring.tabSwitch ?? true)
            setFullscreen(exam.settings.proctoring.fullscreen ?? true)
          }
          if (exam.settings.startDate) {
            setStartDate(toDateInputValue(exam.settings.startDate))
            setStartTime(toTimeInputValue(exam.settings.startTime, exam.settings.startDate))
          }
          if (exam.settings.endDate) {
            setEndDate(toDateInputValue(exam.settings.endDate))
            setEndTime(toTimeInputValue(exam.settings.endTime, exam.settings.endDate))
          }
        }

        const loadedQuestions: GeneratedQuestion[] = (exam.sections || []).flatMap((sec: any) =>
          Array.isArray(sec?.questions)
            ? sec.questions.map((q: any, idx: number) => ({
              ...q,
              id: q.id || q._id || `loaded_${idx}_${makeRowId()}`,
              marks: Math.max(1, Number(q.marks) || 1),
            }))
            : []
        )

        if (loadedQuestions.length > 0) {
          setQuestions(loadedQuestions)

          const firstDiff = String(loadedQuestions[0]?.difficulty || "").toLowerCase()
          if (firstDiff === "easy" || firstDiff === "medium" || firstDiff === "hard") {
            setDifficulty(firstDiff)
          }

          const topicCountMap = new Map<string, number>()
          for (const q of loadedQuestions) {
            const t = String(q.topic || q.chapter || "").trim()
            if (t) topicCountMap.set(t, (topicCountMap.get(t) || 0) + 1)
          }
          if (topicCountMap.size > 0) {
            setTopicRows(
              Array.from(topicCountMap.entries()).map(([topicName, cnt]) => ({
                id: makeRowId(),
                topic: topicName,
                count: cnt,
              }))
            )
          } else {
            setTopicRows([{ id: makeRowId(), topic: String(exam.subject || exam.title || ""), count: loadedQuestions.length }])
          }

          const fmtMap = new Map<DepartmentalQuestionFormat, { count: number; marks: number }>()
          for (const q of loadedQuestions) {
            const key = getFormatFilterKey(q)
            if (key === "coding") continue
            const typedKey = key as DepartmentalQuestionFormat
            const prevEntry = fmtMap.get(typedKey)
            fmtMap.set(typedKey, {
              count: (prevEntry?.count || 0) + 1,
              marks: q.marks || prevEntry?.marks || 2,
            })
          }
          if (fmtMap.size > 0) {
            setFormatCountsCustomized(true)
            setFormatRows((prev) =>
              prev.map((row) => {
                const found = fmtMap.get(row.format)
                return found
                  ? { ...row, checked: true, count: found.count, marks: found.marks }
                  : { ...row, checked: false, count: 0 }
              })
            )
          }

          setCurrentStep(3)
        } else {
          setCurrentStep(1)
        }

        toast.success(`Loaded "${exam.title}" for editing`)
      })
      .catch((err) => {
        if (!cancelled) {
          toast.error(err instanceof Error ? err.message : "Failed to load departmental exam.")
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingExistingExam(false)
      })

    return () => {
      cancelled = true
    }
  }, [editExamId, accessLoading, hasAccess])

  const validTopicRows = useMemo(
    () =>
      topicRows
        .map((r) => ({ ...r, topic: r.topic.trim(), count: Math.max(0, Math.round(Number(r.count) || 0)) }))
        .filter((r) => r.topic.length > 0 && r.count > 0),
    [topicRows]
  )

  const totalTopicQuestions = useMemo(
    () => topicRows.reduce((sum, r) => sum + (r.topic.trim() ? Math.max(0, Math.round(Number(r.count) || 0)) : 0), 0),
    [topicRows]
  )

  const allRowsCountSum = useMemo(
    () => topicRows.reduce((sum, r) => sum + Math.max(0, Math.round(Number(r.count) || 0)), 0),
    [topicRows]
  )

  // Automatically keep format row counts synced to topic counts unless manually customized
  useEffect(() => {
    if (formatCountsCustomized) return
    const target = totalTopicQuestions > 0 ? totalTopicQuestions : allRowsCountSum
    if (target <= 0) return
    setFormatRows((prev) => syncFormatCountsToTotal(prev, target) as FormatRow[])
  }, [totalTopicQuestions, allRowsCountSum, formatCountsCustomized])

  const activeFormatTotal = useMemo(
    () => formatRows.reduce((sum, f) => (f.checked ? sum + Math.max(0, Number(f.count) || 0) : sum), 0),
    [formatRows]
  )

  const estimatedBlueprintMarks = useMemo(
    () =>
      formatRows.reduce(
        (sum, f) => (f.checked ? sum + Math.max(0, Number(f.count) || 0) * Math.max(1, Number(f.marks) || 1) : sum),
        0
      ),
    [formatRows]
  )

  const totalQuestionMarks = useMemo(
    () => questions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0),
    [questions]
  )

  const resolvedMarksSummary = useMemo(
    () =>
      resolveExamMarksMetadata({
        totalMarks: totalQuestionMarks,
        passingPercentage,
        sections: [{ questions }],
      }),
    [totalQuestionMarks, passingPercentage, questions]
  )

  const formatCountsMap = useMemo(() => {
    const counts: Record<string, number> = {
      all: questions.length,
      mcq_single: 0,
      mcq_multi: 0,
      diagram: 0,
      true_false: 0,
      fib: 0,
      descriptive: 0,
      coding: 0,
    }
    for (const q of questions) {
      const key = getFormatFilterKey(q)
      counts[key] = (counts[key] || 0) + 1
    }
    return counts
  }, [questions])

  const filteredQuestions = useMemo(() => {
    if (activeQuestionFilter === "all") return questions.map((q, idx) => ({ q, idx }))
    return questions
      .map((q, idx) => ({ q, idx }))
      .filter(({ q }) => getFormatFilterKey(q) === activeQuestionFilter)
  }, [questions, activeQuestionFilter])

  const handleSyllabusUpload = async (file: File | undefined) => {
    if (!file) return
    setUploadingPdf(true)
    try {
      const formData = new FormData()
      formData.append("file", file)
      const res = await fetch("/api/admin/parse-syllabus-pdf", {
        method: "POST",
        credentials: "include",
        body: formData,
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || "Could not parse syllabus PDF.")
        return
      }
      setPdfFileName(file.name)
      setSyllabusSummary(data.extractedText || "")
      const topics: string[] = Array.isArray(data.detectedTopics) ? data.detectedTopics : []
      setDetectedTopics(topics)
      if (topics.length > 0 && validTopicRows.length === 0) {
        setTopicRows(
          topics.slice(0, 5).map((t) => ({
            id: makeRowId(),
            topic: t,
            count: 2,
          }))
        )
      }
      toast.success(`Extracted ${data.wordCount || 0} words and ${topics.length} topics from syllabus PDF.`)
    } catch {
      toast.error("Failed to upload syllabus PDF.")
    } finally {
      setUploadingPdf(false)
    }
  }

  const handleAddTopicRow = (prefillTopic = "") => {
    if (topicRows.length >= 15) {
      toast.error("Maximum 15 topic rows can be configured per exam batch.")
      return
    }
    if (prefillTopic && topicRows.some((r) => r.topic.trim().toLowerCase() === prefillTopic.toLowerCase())) {
      toast.info(`"${prefillTopic}" is already in your topic list.`)
      return
    }
    setTopicRows((prev) => {
      // Fill an empty row first if present
      const emptyIdx = prev.findIndex((r) => !r.topic.trim())
      if (prefillTopic && emptyIdx !== -1) {
        return prev.map((r, i) => (i === emptyIdx ? { ...r, topic: prefillTopic } : r))
      }
      return [...prev, { id: makeRowId(), topic: prefillTopic, count: 3 }]
    })
  }

  const updateTopicRow = (id: string, patch: Partial<TopicRow>) => {
    setTopicRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  }

  const removeTopicRow = (id: string) => {
    if (topicRows.length <= 1) return
    setTopicRows((prev) => prev.filter((r) => r.id !== id))
  }

  const toggleFormatRow = (fmt: DepartmentalQuestionFormat, checked: boolean) => {
    setFormatRows((prev) => {
      const updated = prev.map((row) =>
        row.format === fmt ? { ...row, checked, count: checked ? Math.max(1, row.count || 2) : 0 } : row
      )
      return !formatCountsCustomized && totalTopicQuestions > 0
        ? (syncFormatCountsToTotal(updated, totalTopicQuestions) as FormatRow[])
        : updated
    })
  }

  const updateFormatRow = (fmt: DepartmentalQuestionFormat, patch: Partial<FormatRow>) => {
    if (patch.count !== undefined) setFormatCountsCustomized(true)
    setFormatRows((prev) => prev.map((row) => (row.format === fmt ? { ...row, ...patch } : row)))
  }

  const handleSyncFormatsToTopicTotal = () => {
    if (totalTopicQuestions <= 0) {
      toast.error("Enter at least one topic with a question count first.")
      return
    }
    setFormatCountsCustomized(false)
    setFormatRows((prev) => syncFormatCountsToTotal(prev, totalTopicQuestions) as FormatRow[])
    toast.success(`Balanced formats to match ${totalTopicQuestions} topic questions!`)
  }

  const handleStopGeneration = () => {
    abortControllerRef.current?.abort()
  }

  const quotaBlocked = isQuotaReached && !editingExamId

  const handleGenerateQuestions = async () => {
    if (quotaBlocked) {
      toast.error(`Exam quota reached (${examCount}/${maxExams}). Contact College Admin.`)
      return
    }
    if (!subject.trim()) {
      toast.error("Please enter the Subject / Course name.")
      setCurrentStep(1)
      return
    }

    const effectiveTopics =
      validTopicRows.length > 0
        ? validTopicRows.map((r) => ({ topic: r.topic, count: r.count }))
        : syllabusSummary.trim()
          ? [{ topic: `${subject.trim()} — Syllabus Assessment`, count: Math.max(1, allRowsCountSum || 10) }]
          : []

    if (effectiveTopics.length === 0) {
      toast.error("Please add at least one topic and question count (or upload a syllabus PDF).")
      return
    }

    const totalRequested = effectiveTopics.reduce((sum, r) => sum + r.count, 0)
    if (totalRequested <= 0) {
      toast.error("Please allocate at least 1 question across your topics.")
      return
    }
    if (totalRequested > 40) {
      toast.error("Maximum 40 AI questions can be generated per batch.")
      return
    }
    if (!formatRows.some((f) => f.checked)) {
      toast.error("Select at least one Question Format.")
      return
    }

    const tasks = buildDepartmentalTopicTasks({
      topics: effectiveTopics,
      formats: formatRows,
      negativeMarkingEnabled,
      negativeMarkPenalty,
    })

    if (tasks.length === 0) {
      toast.error("Could not plan generation tasks. Check your topic counts and formats.")
      return
    }

    // Transition immediately to Step 3 workspace so questions stream in live
    setCurrentStep(3)
    window.scrollTo({ top: 0, behavior: "smooth" })

    const masterController = new AbortController()
    abortControllerRef.current = masterController
    setGenerating(true)
    setGenerationProgress({ done: 0, total: totalRequested })

    const seenTexts = new Set(questions.map((q) => q.questionText.trim().toLowerCase()).filter(Boolean))
    const baseInstructions = customInstructions.trim()
      ? `${category} (${semester}) college examination style. ${customInstructions.trim()}`
      : `${category} (${semester}) college examination style.`

    let completedTarget = 0
    let addedCount = 0
    let firstError = ""
    const queue = [...tasks]
    const workersCount = Math.min(3, Math.max(1, queue.length))

    try {
      const workers = Array.from({ length: workersCount }, async () => {
        while (queue.length > 0 && !masterController.signal.aborted) {
          const task = queue.shift()
          if (!task) break

          const chunkAbort = new AbortController()
          const onMasterAbort = () => chunkAbort.abort()
          masterController.signal.addEventListener("abort", onMasterAbort, { once: true })
          const timeoutId = window.setTimeout(() => chunkAbort.abort(), 45000)

          try {
            const res = await fetch("/api/admin/generate-exam-questions", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "include",
              signal: chunkAbort.signal,
              body: JSON.stringify({
                questionType: task.questionType,
                topic: task.topic,
                count: task.count,
                marks: task.marks,
                negativeMark: task.negativeMark,
                subject: subject.trim(),
                grade: semester,
                difficulty,
                syllabusSummary: syllabusSummary.trim() || undefined,
                customInstructions: baseInstructions,
                existingQuestions: Array.from(seenTexts)
                  .slice(-60)
                  .map((text, idx) => ({ id: `ex_${idx}`, questionText: text })),
              }),
            })

            const data = await res.json().catch(() => ({}))
            if (!res.ok) {
              if (!firstError) firstError = data.error || `Failed generating ${task.topic}`
            } else {
              const incoming: GeneratedQuestion[] = Array.isArray(data.questions) ? data.questions : []
              const uniqueBatch: GeneratedQuestion[] = []
              for (const item of incoming) {
                const key = String(item?.questionText || "").trim().toLowerCase()
                if (!key || seenTexts.has(key)) continue
                seenTexts.add(key)
                uniqueBatch.push({
                  ...item,
                  topic: item.topic || item.chapter || task.topic,
                  chapter: item.chapter || task.topic,
                })
              }
              if (uniqueBatch.length > 0) {
                addedCount += uniqueBatch.length
                setQuestions((prev) => [...prev, ...uniqueBatch])
              }
            }
          } catch (err) {
            if (!masterController.signal.aborted && !firstError) {
              firstError =
                err instanceof DOMException && err.name === "AbortError"
                  ? "Batch timed out — remaining topic batches continued"
                  : "Network error while generating questions."
            }
          } finally {
            window.clearTimeout(timeoutId)
            masterController.signal.removeEventListener("abort", onMasterAbort)
            completedTarget += task.count
            setGenerationProgress({
              done: Math.min(totalRequested, completedTarget),
              total: totalRequested,
            })
          }
        }
      })

      await Promise.all(workers)

      if (addedCount > 0) {
        if (!title.trim()) {
          setTitle(`${subject.trim()} — ${category} (${semester})`)
        }
        toast.success(
          masterController.signal.aborted
            ? `Stopped generation — kept ${addedCount} generated questions.`
            : `Generated ${addedCount} departmental questions across ${effectiveTopics.length} topic(s)!`
        )
      } else if (masterController.signal.aborted) {
        toast.info("Question generation stopped.")
      } else {
        toast.error(firstError || "Failed to generate departmental questions. Please retry.")
      }
    } finally {
      abortControllerRef.current = null
      setGenerating(false)
      setGenerationProgress(null)
    }
  }

  const handleGenerateCodingQuestion = async () => {
    if (!codingPrompt.trim()) {
      toast.error("Describe the lab coding problem first.")
      return
    }
    setGeneratingCoding(true)
    try {
      const res = await fetch("/api/admin/generate-coding-question", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          prompt: `${subject ? `${subject}: ` : ""}${codingPrompt.trim()}`,
          mode: "full",
          languages: ["python", "java", "cpp", "c"],
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.data) {
        toast.error(data.error || "Failed to generate coding problem.")
        return
      }
      const problem = data.data
      setQuestions((prev) => [
        ...prev,
        {
          id: `coding_${makeRowId()}`,
          type: "coding",
          topic: "Coding Lab",
          title: problem.title || "Coding Problem",
          questionText: problem.questionText || codingPrompt.trim(),
          difficulty: problem.difficulty || difficulty,
          marks: 10,
          constraints: problem.constraints || [],
          codeTemplates: problem.codeTemplates || {},
          driverCode: problem.driverCode || {},
          testCases: problem.testCases || [],
        },
      ])
      setCodingPrompt("")
      if (!title.trim() && subject.trim()) {
        setTitle(`${subject.trim()} — ${category} (${semester})`)
      }
      toast.success("Added LeetCode-style coding problem to exam!")
    } catch {
      toast.error("Network error generating coding question.")
    } finally {
      setGeneratingCoding(false)
    }
  }

  const handleStepNavigation = (targetStep: number) => {
    if (generating) return
    if (targetStep > 1 && !subject.trim()) {
      toast.error("Please enter the Subject / Course name first.")
      return
    }
    if (targetStep >= 4 && questions.length === 0) {
      toast.error("Generate or add at least 1 question before proceeding to Exam Details.")
      return
    }
    if (targetStep === 4 && !title.trim() && subject.trim()) {
      setTitle(`${subject.trim()} — ${category} (${semester})`)
    }
    if (targetStep >= 5 && !title.trim()) {
      toast.error("Exam Title is required before Settings.")
      return
    }
    if (targetStep === 6 && startDate && endDate) {
      const sDt = getExamStartDateTime({ startDate, startTime })
      const eDt = getExamEndDateTime({ endDate, endTime })
      if (sDt && eDt && eDt.getTime() <= sDt.getTime()) {
        toast.error("End Date & Time must be after Start Date & Time.")
        return
      }
    }
    setCurrentStep(targetStep)
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  const handleSaveExam = async (status: "draft" | "active") => {
    if (!title.trim() || !subject.trim()) {
      toast.error("Exam Title and Subject are required.")
      return
    }
    if (questions.length === 0) {
      toast.error("Generate or add at least 1 question before saving.")
      return
    }

    const startDt = startDate ? getExamStartDateTime({ startDate, startTime }) : null
    const endDt = endDate ? getExamEndDateTime({ endDate, endTime }) : null
    if (startDt && endDt && endDt.getTime() <= startDt.getTime()) {
      toast.error("End Date & Time must be after Start Date & Time.")
      setCurrentStep(5)
      return
    }

    const {
      totalMarks: computedTotalMarks,
      passMarks: computedPassMarks,
      passingPercentage: computedPassingPct,
    } = resolveExamMarksMetadata({
      totalMarks: totalQuestionMarks,
      passingPercentage,
      sections: [{ questions }],
    })

    const cleanInstructions = instructionsList.map((s) => s.trim()).filter(Boolean)

    setSavingExam(status)
    try {
      const targetUrl = editingExamId ? `/api/exams/${editingExamId}` : "/api/exams"
      const targetMethod = editingExamId ? "PUT" : "POST"
      const res = await fetch(targetUrl, {
        method: targetMethod,
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          title: title.trim(),
          subject: subject.trim(),
          class: semester,
          examType: "DEPARTMENTAL",
          duration: Math.max(5, Number(duration) || 60),
          passingPercentage: computedPassingPct,
          totalMarks: computedTotalMarks,
          passMarks: computedPassMarks,
          description: aboutExam.trim(),
          ...(cleanInstructions.length > 0 ? { instructions: cleanInstructions } : {}),
          status,
          sections: [
            {
              name: `${category} — ${subject.trim()}`,
              questionRange: `1-${questions.length}`,
              negativeMarking: negativeMarkingEnabled,
              sectionNegativeMark: negativeMarkingEnabled ? negativeMarkPenalty : 0,
              questions,
            },
          ],
          settings: {
            randomize: randomizeQuestions,
            showResults,
            allowReview,
            negativeMarking: negativeMarkingEnabled,
            ...(startDt ? { startDate: startDt.toISOString(), startTime } : {}),
            ...(endDt ? { endDate: endDt.toISOString(), endTime } : {}),
            proctoring: {
              faceDetection,
              tabSwitch,
              fullscreen,
              aiProctoring: false,
            },
          },
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || "Failed to save departmental exam.")
        return
      }

      toast.success(
        editingExamId
          ? status === "active"
            ? "Departmental exam updated and published cleanly!"
            : "Departmental exam draft updated cleanly!"
          : status === "active"
            ? "Departmental exam published cleanly!"
            : "Departmental exam saved as draft."
      )
      router.push("/admin/exams")
    } catch {
      toast.error("Failed to save departmental exam.")
    } finally {
      setSavingExam(null)
    }
  }

  if (accessLoading || loadingExistingExam) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3">
        <Loader2 className="h-7 w-7 animate-spin text-[#324158]" />
        {loadingExistingExam && (
          <p className="text-xs font-medium text-slate-500">Loading exam into Departmental Studio...</p>
        )}
      </div>
    )
  }

  if (!hasAccess) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
        <Lock className="mx-auto h-8 w-8 text-amber-600" />
        <h2 className="mt-3 text-base font-bold text-amber-950">
          Departmental Exam Studio Unavailable
        </h2>
        <p className="mt-1 text-xs text-amber-800">
          {isCollegeAdmin
            ? "College Admins oversee Departments and Students. Department Coordinators create Departmental Exams from /department/login."
            : "This module is enabled for active College Department logins."}
        </p>
        <Link
          href={isCollegeAdmin ? "/admin/departments" : "/admin"}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#324158] px-4 py-2 text-xs font-semibold text-white"
        >
          {isCollegeAdmin ? "Go to Departments" : "Back to Dashboard"}
        </Link>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-[1280px] space-y-5 pb-12">
      {/* Header Banner */}
      <div className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between shadow-2xs">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-[#324158] flex items-center gap-2">
              <GraduationCap className="h-5 w-5 text-indigo-600" />
              Departmental Exam Studio
            </h1>
            {editingExamId && (
              <span className="rounded-md bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                Editing Exam
              </span>
            )}
            {(departmentCode || departmentName) && (
              <span className="rounded-md bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                {departmentCode ? `${departmentCode} — ` : ""}
                {departmentName}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-gray-500">
            Step-by-step AI exam studio with multi-topic question allocation, visual SVG diagrams, and lab coding support.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {questions.length > 0 && (
            <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 font-semibold text-emerald-800">
              {questions.length} Qs • {totalQuestionMarks} Marks
            </span>
          )}
          <span className="rounded-lg bg-slate-100 px-3 py-1.5 font-semibold text-[#324158]">
            Dept Exams: {examCount} / {maxExams}
          </span>
        </div>
      </div>

      {quotaBlocked && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex items-center gap-2.5">
          <Lock className="h-4 w-4 text-amber-600 shrink-0" />
          <span>
            Exam quota reached ({examCount}/{maxExams}). Existing exams remain active; contact your College Admin to raise your department cap.
          </span>
        </div>
      )}

      {/* ─── Mobile Dedicated 6-Step Stepper (sm:hidden) ─── */}
      <div className="sm:hidden bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-lg bg-[#324158] text-white text-xs font-semibold flex items-center justify-center shadow-2xs">
              {currentStep}
            </span>
            <div>
              <p className="text-xs font-semibold text-slate-900 leading-none">
                {STEPS.find((s) => s.step === currentStep)?.label}
              </p>
              <p className="text-[10px] text-slate-400 mt-0.5">
                Step {currentStep} of {STEPS.length}
              </p>
            </div>
          </div>
          <span className="text-[11px] font-medium text-slate-600 bg-slate-100 px-2.5 py-1 rounded-full">
            {Math.round((currentStep / STEPS.length) * 100)}% Done
          </span>
        </div>

        <div className="grid grid-cols-6 gap-1.5 pt-0.5">
          {STEPS.map((s) => {
            const isCurrent = s.step === currentStep
            const isComplete = s.step < currentStep
            return (
              <button
                key={s.step}
                type="button"
                disabled={generating}
                onClick={() => handleStepNavigation(s.step)}
                className={`h-9 rounded-xl flex items-center justify-center text-xs font-medium transition-all cursor-pointer ${isCurrent
                    ? "bg-[#324158] text-white shadow-xs font-semibold ring-2 ring-[#324158]/25"
                    : isComplete
                      ? "bg-[#324158]/15 text-[#324158] border border-[#324158]/30 font-semibold"
                      : "bg-slate-50 text-slate-400 border border-slate-200/60 disabled:opacity-40"
                  }`}
                title={s.label}
              >
                {isComplete ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : s.step}
              </button>
            )
          })}
        </div>
      </div>

      {/* ─── Desktop 6-Step Stepper (hidden sm:block) ─── */}
      <div className="hidden sm:block bg-white rounded-2xl border border-slate-200/80 px-4 py-5 sm:px-8 shadow-xs">
        <div className="flex items-center justify-between">
          {STEPS.map((s, index) => {
            const isCurrent = s.step === currentStep
            const isComplete = s.step < currentStep
            return (
              <div key={s.step} className="flex-1 flex items-center">
                <div className="flex flex-col items-center flex-1">
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => handleStepNavigation(s.step)}
                    className={`flex items-center justify-center w-7 h-7 rounded-full text-[11px] font-medium transition-all cursor-pointer ${isCurrent
                        ? "bg-[#324158] text-white shadow-sm ring-2 ring-[#324158]/25 ring-offset-2"
                        : isComplete
                          ? "bg-[#324158] text-white shadow-sm"
                          : "bg-white text-slate-400 border border-slate-300 hover:border-slate-400 disabled:opacity-40"
                      }`}
                  >
                    {isComplete ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : s.step}
                  </button>
                  <span
                    className={`mt-1 text-[10px] sm:text-[11px] font-medium transition-colors text-center whitespace-nowrap ${isCurrent
                        ? "text-slate-900 font-semibold"
                        : isComplete
                          ? "text-[#324158] font-medium"
                          : "text-slate-400"
                      }`}
                  >
                    {s.label}
                  </span>
                </div>
                {index < STEPS.length - 1 && (
                  <div
                    className={`h-[1.5px] w-full -mt-4 mx-1 transition-colors ${s.step < currentStep ? "bg-[#324158]" : "bg-slate-200"
                      }`}
                  />
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* ─── STEP 1: COURSE SETUP & SYLLABUS PDF ─── */}
      {currentStep === 1 && (
        <div className="rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-8 shadow-xs space-y-6">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              STEP 1 · COURSE SETUP
            </p>
            <h2 className="mt-1 text-base sm:text-lg font-bold text-[#324158]">
              Select Assessment Type &amp; Course Information
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Choose the departmental examination category, course name, semester, and optionally attach your syllabus PDF.
            </p>
          </div>

          {/* Category Cards */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">Assessment Category</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {ASSESSMENT_CATEGORIES.map((c) => {
                const active = category === c.value
                return (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => setCategory(c.value)}
                    className={`text-left rounded-2xl border p-3.5 transition-all cursor-pointer ${active
                        ? "border-[#324158] bg-[#324158] text-white shadow-sm"
                        : "border-slate-200 bg-slate-50/60 hover:bg-white hover:border-slate-300 text-slate-800"
                      }`}
                  >
                    <p className="text-xs font-bold">{c.label}</p>
                    <p className={`mt-1 text-[11px] ${active ? "text-slate-200" : "text-slate-500"}`}>
                      {c.subtitle}
                    </p>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Subject, Semester & Difficulty */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="sm:col-span-1">
              <label className="block font-semibold text-slate-700 mb-1.5">
                Subject / Course Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                placeholder="e.g. Data Structures & Algorithms"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 focus:border-[#324158] focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1.5">Semester / Year</label>
              <select
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 focus:border-[#324158] focus:outline-none cursor-pointer"
              >
                {["Sem I", "Sem II", "Sem III", "Sem IV", "Sem V", "Sem VI", "Sem VII", "Sem VIII", "FY", "SY", "TY", "Final Year"].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1.5">Difficulty Level</label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as "easy" | "medium" | "hard")}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 focus:border-[#324158] focus:outline-none cursor-pointer"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard / End-Sem</option>
              </select>
            </div>
          </div>

          {/* Syllabus PDF Upload */}
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-4 text-xs space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[#324158] font-semibold">
                <FileUp className="h-4 w-4 text-indigo-600" />
                <span>Optional: Upload Course Syllabus PDF (Auto-detects units &amp; topics)</span>
              </div>
              <input
                ref={pdfInputRef}
                type="file"
                accept=".pdf"
                className="hidden"
                onChange={(e) => handleSyllabusUpload(e.target.files?.[0])}
              />
              <button
                type="button"
                disabled={uploadingPdf}
                onClick={() => pdfInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#324158] hover:bg-slate-100 cursor-pointer disabled:opacity-60"
              >
                {uploadingPdf ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
                <span>{pdfFileName ? "Replace PDF" : "Upload Syllabus PDF"}</span>
              </button>
            </div>
            {pdfFileName && (
              <p className="text-[11px] font-medium text-emerald-700">
                Loaded: {pdfFileName} ({detectedTopics.length} units/topics detected)
              </p>
            )}
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => handleStepNavigation(2)}
              style={{ backgroundColor: themeColor }}
              className="inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm hover:opacity-95 cursor-pointer"
            >
              <span>Next: Topics &amp; Blueprint</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* ─── STEP 2: MULTI-TOPIC QUESTION ALLOCATION + BLUEPRINT ─── */}
      {currentStep === 2 && (
        <div className="space-y-5">
          {/* Card 1: Multiple Topics with Per-Topic Question Count */}
          <div className="rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-7 shadow-xs space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  STEP 2 · MULTI-TOPIC PLANNER
                </p>
                <h2 className="mt-1 text-base sm:text-lg font-bold text-[#324158] flex items-center gap-2">
                  <Layers className="h-4 w-4 text-indigo-600" />
                  <span>Topics &amp; Questions Per Topic</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Add multiple syllabus topics and specify exactly how many questions you want generated on each topic.
                </p>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-[#324158]">
                  {validTopicRows.length} Topic{validTopicRows.length === 1 ? "" : "s"}
                </span>
                <span
                  className={`rounded-lg px-2.5 py-1 font-semibold ${totalTopicQuestions > 40
                      ? "bg-rose-50 text-rose-700 border border-rose-200"
                      : "bg-indigo-50 text-indigo-800 border border-indigo-200"
                    }`}
                >
                  {totalTopicQuestions} / 40 Total Qs
                </span>
              </div>
            </div>

            {detectedTopics.length > 0 && (
              <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 space-y-1.5">
                <span className="text-[11px] font-semibold text-indigo-900 block">
                  Quick Add Topics from Uploaded Syllabus PDF:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {detectedTopics.map((topicName) => (
                    <button
                      key={topicName}
                      type="button"
                      onClick={() => handleAddTopicRow(topicName)}
                      className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-medium text-indigo-800 hover:bg-indigo-100 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      <span>{topicName}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Multi-Topic Table Header */}
            <div className="hidden sm:grid grid-cols-[36px_1fr_170px_40px] gap-3 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <span>#</span>
              <span>Topic / Unit Name</span>
              <span className="text-center">Questions Needed</span>
              <span />
            </div>

            <div className="space-y-2.5">
              {topicRows.map((row, index) => (
                <div
                  key={row.id}
                  className="grid grid-cols-1 sm:grid-cols-[36px_1fr_170px_40px] items-center gap-2.5 sm:gap-3 rounded-2xl border border-slate-200 bg-slate-50/50 p-2.5 sm:p-3"
                >
                  <span className="hidden sm:flex h-7 w-7 items-center justify-center rounded-lg bg-[#324158] text-xs font-bold text-white">
                    {index + 1}
                  </span>

                  <div className="flex items-center gap-2">
                    <span className="sm:hidden flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#324158] text-[11px] font-bold text-white">
                      {index + 1}
                    </span>
                    <input
                      type="text"
                      value={row.topic}
                      onChange={(e) => updateTopicRow(row.id, { topic: e.target.value })}
                      placeholder={`Topic ${index + 1} (e.g. Trees & AVL Rotations, SQL Normalization...)`}
                      className="w-full h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#324158] focus:outline-none"
                    />
                  </div>

                  {/* Per-topic Question Count */}
                  <div className="flex items-center justify-between sm:justify-center gap-1.5">
                    <span className="sm:hidden text-xs font-medium text-slate-600">No. of Questions:</span>
                    <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-0.5 shadow-2xs">
                      <button
                        type="button"
                        onClick={() => updateTopicRow(row.id, { count: Math.max(1, (row.count || 1) - 1) })}
                        className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                        title="Decrease questions"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={40}
                        value={row.count}
                        onChange={(e) =>
                          updateTopicRow(row.id, {
                            count: Math.max(1, Math.min(40, parseInt(e.target.value, 10) || 1)),
                          })
                        }
                        aria-label={`Questions for topic ${index + 1}`}
                        className="w-12 text-center text-xs sm:text-sm font-bold text-[#324158] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => updateTopicRow(row.id, { count: Math.min(40, (row.count || 1) + 1) })}
                        className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                        title="Increase questions"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    {topicRows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeTopicRow(row.id)}
                        className="h-8 w-8 flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                        title="Remove topic row"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleAddTopicRow()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#324158]/25 bg-[#eaf0f8] px-3.5 py-2 text-xs font-semibold text-[#324158] hover:bg-[#dfe8f4] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Another Topic</span>
              </button>
              <span className="text-[11px] text-slate-500">
                Up to 40 total AI questions can be generated per batch across topics.
              </span>
            </div>
          </div>

          {/* Card 2: Question Formats & Marks Distribution */}
          <div className="rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-7 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-[#324158] flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-indigo-600" />
                  <span>Question Format Mix &amp; Marks</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Choose question types including Diagram Based (Visual SVG) questions. Counts balance automatically across your topics.
                </p>
              </div>

              {totalTopicQuestions > 0 && activeFormatTotal !== totalTopicQuestions && (
                <button
                  type="button"
                  onClick={handleSyncFormatsToTopicTotal}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Sync Formats to Topic Total ({totalTopicQuestions})</span>
                </button>
              )}
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="py-2.5 px-3 w-12 text-center">Use</th>
                    <th className="py-2.5 px-3">Question Type</th>
                    <th className="py-2.5 px-3 w-32 text-center">Questions</th>
                    <th className="py-2.5 px-3 w-32 text-center">Marks / Q</th>
                    <th className="py-2.5 px-3 w-24 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {formatRows.map((row) => {
                    const rowSubtotal = row.checked
                      ? Math.max(0, Number(row.count) || 0) * Math.max(1, Number(row.marks) || 1)
                      : 0
                    return (
                      <tr
                        key={row.format}
                        className={row.checked ? "bg-white" : "bg-slate-50/50 opacity-60"}
                      >
                        <td className="py-2.5 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={row.checked}
                            onChange={(e) => toggleFormatRow(row.format, e.target.checked)}
                            className="w-4 h-4 rounded text-[#324158] focus:ring-[#324158] cursor-pointer"
                          />
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-800">
                          <div className="flex items-center gap-2">
                            {row.format === "diagram" && <ImageIcon className="h-3.5 w-3.5 text-cyan-600 shrink-0" />}
                            <span>{row.label}</span>
                            {row.badgeHint && (
                              <span className="rounded-full bg-cyan-50 border border-cyan-200 px-2 py-0.5 text-[10px] font-semibold text-cyan-700">
                                {row.badgeHint}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <input
                            type="number"
                            min={0}
                            max={40}
                            disabled={!row.checked}
                            value={row.count}
                            onChange={(e) =>
                              updateFormatRow(row.format, {
                                count: Math.max(0, Math.min(40, parseInt(e.target.value, 10) || 0)),
                              })
                            }
                            className="w-20 text-center py-1 px-2 rounded-lg border border-slate-200 bg-white font-semibold text-slate-900 focus:outline-none focus:border-[#324158] disabled:bg-slate-100"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <input
                            type="number"
                            min={1}
                            max={50}
                            disabled={!row.checked}
                            value={row.marks}
                            onChange={(e) =>
                              updateFormatRow(row.format, {
                                marks: Math.max(1, parseInt(e.target.value, 10) || 1),
                              })
                            }
                            className="w-20 text-center py-1 px-2 rounded-lg border border-slate-200 bg-white font-semibold text-slate-900 focus:outline-none focus:border-[#324158] disabled:bg-slate-100"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-slate-800">
                          {rowSubtotal}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Negative Marking + Custom Instructions */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">Negative Marking</span>
                  <input
                    type="checkbox"
                    checked={negativeMarkingEnabled}
                    onChange={(e) => setNegativeMarkingEnabled(e.target.checked)}
                    className="w-4 h-4 rounded text-[#324158] cursor-pointer"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  Apply negative marks to objective questions (excluded for Descriptive).
                </p>
                {negativeMarkingEnabled && (
                  <div className="flex items-center gap-2 pt-1">
                    <span className="font-medium text-slate-600">Penalty:</span>
                    <select
                      value={negativeMarkPenalty}
                      onChange={(e) => setNegativeMarkPenalty(parseFloat(e.target.value) || 0.25)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-800"
                    >
                      <option value={0.25}>-0.25</option>
                      <option value={0.33}>-0.33</option>
                      <option value={0.5}>-0.50</option>
                      <option value={1}>-1.00</option>
                      <option value={2}>-2.00</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-1.5 text-xs">
                <label className="font-bold text-slate-800 block">
                  Optional AI Paper Instructions / Bloom&apos;s Focus
                </label>
                <textarea
                  rows={2}
                  value={customInstructions}
                  onChange={(e) => setCustomInstructions(e.target.value)}
                  placeholder="e.g. Include numericals, university pattern proofs, and real-world system cases..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-[#324158] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Step 2 Bottom Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setCurrentStep(1)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Course Setup</span>
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleStepNavigation(3)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#324158] hover:bg-slate-50 cursor-pointer"
              >
                {questions.length > 0 ? `View Questions (${questions.length})` : "Add Coding Problem Only"}
              </button>
              <button
                type="button"
                disabled={generating || quotaBlocked}
                onClick={handleGenerateQuestions}
                style={{ backgroundColor: themeColor }}
                className="inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm hover:opacity-95 cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" />
                <span>
                  Generate Questions ({totalTopicQuestions || activeFormatTotal || 0})
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── STEP 3: QUESTIONS PREVIEW, STREAMING & LAB CODING ADD-ON ─── */}
      {currentStep === 3 && (
        <div className="space-y-5">
          {/* Streaming Progress Banner */}
          {generating && generationProgress && (
            <div className="rounded-2xl border border-indigo-200 bg-white p-4 shadow-xs space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#324158]">
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                  <span>
                    Generating questions across {Math.max(1, validTopicRows.length)} topic(s)... ({generationProgress.done} /{" "}
                    {generationProgress.total})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleStopGeneration}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  <span>Stop</span>
                </button>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    backgroundColor: themeColor,
                    width: `${Math.max(
                      8,
                      Math.round((generationProgress.done / Math.max(1, generationProgress.total)) * 100)
                    )}%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Optional Coding Lab Add-on */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex-1 space-y-1">
              <label className="text-xs font-bold text-[#324158] flex items-center gap-1.5">
                <Code2 className="h-4 w-4 text-emerald-600" />
                <span>Optional: Add AI Lab Coding Problem</span>
              </label>
              <input
                type="text"
                placeholder="e.g. Implement Binary Search Tree insertion and inorder traversal..."
                value={codingPrompt}
                onChange={(e) => setCodingPrompt(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-[#324158] focus:outline-none"
              />
            </div>
            <button
              type="button"
              disabled={generatingCoding || quotaBlocked}
              onClick={handleGenerateCodingQuestion}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer disabled:opacity-60 shrink-0 sm:mt-5"
            >
              {generatingCoding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              <span>{generatingCoding ? "Building Problem..." : "Add Coding Problem"}</span>
            </button>
          </div>

          {/* Question List Workspace */}
          <div className="rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-7 shadow-xs space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-bold text-[#324158]">
                  Generated Question Paper ({questions.length} Questions • {totalQuestionMarks} Marks)
                </h2>
                <p className="text-xs text-slate-500">
                  Review questions by topic and format, edit text or marks, or remove unwanted questions.
                </p>
              </div>
              <button
                type="button"
                disabled={generating}
                onClick={() => setCurrentStep(2)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-[#324158] hover:bg-slate-100 cursor-pointer disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add More Topics / Regenerate</span>
              </button>
            </div>

            {/* Format Filter Pills */}
            {questions.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {[
                  { key: "all", label: "All" },
                  { key: "mcq_single", label: "MCQ" },
                  { key: "mcq_multi", label: "Multi-Correct" },
                  { key: "diagram", label: "Diagram Based" },
                  { key: "true_false", label: "True / False" },
                  { key: "fib", label: "Fill in Blanks" },
                  { key: "descriptive", label: "Descriptive" },
                  { key: "coding", label: "Coding" },
                ]
                  .filter((tab) => tab.key === "all" || (formatCountsMap[tab.key] || 0) > 0)
                  .map((tab) => {
                    const active = activeQuestionFilter === tab.key
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setActiveQuestionFilter(tab.key)}
                        className={`rounded-lg px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${active
                            ? "bg-[#324158] text-white"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                          }`}
                      >
                        {tab.label} ({formatCountsMap[tab.key] || 0})
                      </button>
                    )
                  })}
              </div>
            )}

            {filteredQuestions.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-10 text-center text-xs text-slate-500">
                {generating
                  ? "Generating questions from AI — verified questions will appear here shortly..."
                  : "No questions yet. Return to Topics & Blueprint to generate questions or add a Lab Coding problem above."}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredQuestions.map(({ q, idx }) => {
                  const fmtKey = getFormatFilterKey(q)
                  const isDiagram = fmtKey === "diagram"
                  return (
                    <div
                      key={q.id || idx}
                      className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-2.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="rounded bg-[#324158] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                            Q{idx + 1}
                          </span>
                          <span
                            className={`rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${isDiagram
                                ? "bg-cyan-50 border-cyan-200 text-cyan-800"
                                : "bg-indigo-50 border-indigo-200 text-indigo-700"
                              }`}
                          >
                            {getFormatDisplayLabel(fmtKey)}
                          </span>
                          {(q.topic || q.chapter) && (
                            <span className="rounded bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                              {q.topic || q.chapter}
                            </span>
                          )}
                          {q.title && q.type === "coding" && (
                            <span className="font-bold text-[#324158]">{q.title}</span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <label className="text-[11px] text-slate-500 flex items-center gap-1">
                            Marks:
                            <input
                              type="number"
                              min={1}
                              max={100}
                              value={q.marks}
                              onChange={(e) => {
                                const val = Math.max(1, Number(e.target.value) || 1)
                                setQuestions((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, marks: val } : item))
                                )
                              }}
                              className="w-14 rounded border border-slate-200 bg-white px-2 py-0.5 text-center font-semibold text-[#324158]"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => setQuestions((prev) => prev.filter((_, i) => i !== idx))}
                            className="rounded p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Remove question"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <textarea
                        rows={q.type === "coding" ? 4 : 2}
                        value={q.questionText}
                        onChange={(e) =>
                          setQuestions((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, questionText: e.target.value } : item))
                          )
                        }
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-[#324158] focus:border-[#324158] focus:outline-none"
                      />

                      {q.questionImage && (
                        <div className="rounded-xl border border-cyan-100 bg-white p-3 max-w-md">
                          <QuestionDiagram
                            src={q.questionImage}
                            alt={`Question ${idx + 1} diagram`}
                            className="max-h-56 mx-auto"
                          />
                        </div>
                      )}

                      {Array.isArray(q.options) && q.options.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-0.5">
                          {q.options.map((opt, oIdx) => {
                            const letter = String.fromCharCode(65 + oIdx)
                            const ca = q.correctAnswer
                            const isCorrect = Array.isArray(ca)
                              ? ca.some(
                                (a) =>
                                  String(a).trim() === letter ||
                                  String(a) === String(oIdx) ||
                                  String(a).trim().toLowerCase() === String(opt).trim().toLowerCase()
                              )
                              : ca === letter ||
                              String(ca) === String(oIdx) ||
                              String(ca ?? "").trim().toLowerCase() === String(opt).trim().toLowerCase()
                            return (
                              <div
                                key={oIdx}
                                className={`rounded-lg border px-2.5 py-1.5 text-[11px] flex items-center gap-1.5 ${isCorrect
                                    ? "border-emerald-300 bg-emerald-50 text-emerald-900 font-medium"
                                    : "border-slate-200 bg-white text-slate-700"
                                  }`}
                              >
                                <strong>{letter}.</strong>
                                <span className="flex-1 min-w-0 break-words">
                                  <MathRenderer content={opt} />
                                </span>
                              </div>
                            )
                          })}
                        </div>
                      )}

                      {q.type === "truefalse" && q.correctAnswer !== undefined && (
                        <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          <span>Answer: {String(q.correctAnswer)}</span>
                        </div>
                      )}

                      {q.type === "fillblanks" && Array.isArray(q.blanks) && q.blanks.length > 0 && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-1.5 text-[11px] text-amber-900">
                          <strong>Answers:</strong>{" "}
                          {q.blanks.map((b, bIdx) => `[${bIdx + 1}] ${b.answer}`).join(" • ")}
                        </div>
                      )}

                      {q.type === "descriptive" && q.modelAnswer && (
                        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600 space-y-1">
                          <div className="font-semibold text-slate-800">Model / Reference Answer:</div>
                          <div className="line-clamp-3">
                            <MathRenderer content={q.modelAnswer} />
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              disabled={generating}
              onClick={() => setCurrentStep(2)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Blueprint</span>
            </button>

            <button
              type="button"
              disabled={generating || questions.length === 0}
              onClick={() => handleStepNavigation(4)}
              style={{ backgroundColor: themeColor }}
              className="inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm hover:opacity-95 cursor-pointer disabled:opacity-50"
            >
              <span>Next: Exam Details ({questions.length})</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* ─── STEP 4: EXAM DETAILS & OVERVIEW ─── */}
      {currentStep === 4 && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            {/* Left Card: Form */}
            <div className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-8 shadow-xs space-y-5">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  STEP 4 · DETAILS
                </p>
                <h2 className="mt-1 text-base sm:text-lg font-bold text-[#324158]">
                  Exam Details
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure the title, duration, passing criteria, About section, and student guidelines.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Exam Title <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={`${subject || "Subject"} — ${category} (${semester})`}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs sm:text-sm text-slate-800 focus:border-[#324158] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1.5">
                      Duration (mins) <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={300}
                      value={duration}
                      onChange={(e) => setDuration(Math.max(5, Number(e.target.value) || 5))}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800 focus:border-[#324158] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1.5 flex items-center justify-between">
                      <span>Total Marks</span>
                      <Lock className="h-3 w-3 text-slate-400" />
                    </label>
                    <input
                      type="number"
                      disabled
                      readOnly
                      value={resolvedMarksSummary.totalMarks}
                      className="w-full rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1.5">
                      Passing %{" "}
                      <span className="font-normal text-slate-400">
                        ({resolvedMarksSummary.passMarks}m)
                      </span>
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={passingPercentage}
                      onChange={(e) => setPassingPercentage(Math.min(100, Math.max(1, Number(e.target.value) || 1)))}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800 focus:border-[#324158] focus:outline-none"
                    />
                  </div>
                </div>

                <ExamAboutField value={aboutExam} onChange={setAboutExam} />

                <div className="pt-1">
                  <label className="block text-xs font-bold text-slate-800 mb-1">
                    Exam Instructions
                  </label>
                  <p className="text-[11px] text-slate-500 mb-2">
                    Guidelines shown to students before starting the test.
                  </p>
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/40 p-3.5 space-y-2">
                    {instructionsList.map((inst, idx) => (
                      <div key={idx} className="flex items-center gap-2 group">
                        <span className="text-xs text-slate-400 font-semibold w-5">{idx + 1}.</span>
                        <input
                          type="text"
                          value={inst}
                          onChange={(e) => {
                            const next = [...instructionsList]
                            next[idx] = e.target.value
                            setInstructionsList(next)
                          }}
                          className="flex-1 rounded-lg border border-transparent bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-slate-300 focus:outline-none"
                        />
                        {instructionsList.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setInstructionsList((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="Remove instruction"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => setInstructionsList((prev) => [...prev, "Carry your student ID card."])}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#324158] hover:underline pt-1 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Instruction</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Card: Overview */}
            <div className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-8 shadow-xs flex flex-col justify-between space-y-5">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#324158]">Exam Overview</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Live summary of your departmental examination paper.
                </p>

                <div className="mt-5 space-y-3 text-xs">
                  {[
                    ["Assessment Category", category],
                    ["Subject / Course", subject],
                    ["Semester / Year", semester],
                    ["Difficulty", difficulty.toUpperCase()],
                    [
                      "Topics Covered",
                      validTopicRows.length > 0
                        ? validTopicRows.map((t) => `${t.topic} (${t.count})`).join(", ")
                        : pdfFileName || "Course Syllabus",
                    ],
                    ["Total Questions", `${questions.length} Questions`],
                    ["Total Marks", `${resolvedMarksSummary.totalMarks} Marks`],
                    ["Pass Cutoff", `${resolvedMarksSummary.passMarks} Marks (${resolvedMarksSummary.passingPercentage}%)`],
                    [
                      "Negative Marking",
                      negativeMarkingEnabled ? `Yes (-${negativeMarkPenalty} per wrong objective)` : "None",
                    ],
                  ].map(([k, v]) => (
                    <div key={k} className="flex items-baseline justify-between gap-4 py-2 border-b border-slate-100">
                      <span className="text-slate-500 shrink-0">{k}</span>
                      <span className="font-semibold text-slate-800 text-right">{v}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4 text-xs text-indigo-900">
                <p className="font-semibold flex items-center gap-1.5">
                  <BookOpen className="h-4 w-4 text-indigo-600" />
                  <span>Departmental Scope Ready</span>
                </p>
                <p className="mt-1 text-[11px] text-indigo-800/80">
                  This exam will be scoped automatically to {departmentName || "your Department"} and visible to department students on launch.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setCurrentStep(3)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Questions</span>
            </button>

            <button
              type="button"
              onClick={() => handleStepNavigation(5)}
              style={{ backgroundColor: themeColor }}
              className="inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm hover:opacity-95 cursor-pointer"
            >
              <span>Next: Settings</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* ─── STEP 5: SETTINGS & SCHEDULE ─── */}
      {currentStep === 5 && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Delivery & Security Controls */}
            <div className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-8 shadow-xs space-y-5">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  STEP 5 · DELIVERY &amp; PROCTORING
                </p>
                <h2 className="mt-1 text-base sm:text-lg font-bold text-[#324158] flex items-center gap-2">
                  <Sliders className="h-4 w-4 text-indigo-600" />
                  <span>Evaluation &amp; Security Settings</span>
                </h2>
              </div>

              <div className="space-y-3 text-xs">
                {[
                  {
                    label: "Randomize Question Order",
                    desc: "Shuffle question order independently for every student.",
                    checked: randomizeQuestions,
                    toggle: setRandomizeQuestions,
                  },
                  {
                    label: "Show Results Immediately",
                    desc: "Display objective score summary right after submission.",
                    checked: showResults,
                    toggle: setShowResults,
                  },
                  {
                    label: "Allow Post-Exam Review",
                    desc: "Let students review answers and explanations after submission.",
                    checked: allowReview,
                    toggle: setAllowReview,
                  },
                ].map((opt) => (
                  <label
                    key={opt.label}
                    className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 cursor-pointer"
                  >
                    <div>
                      <p className="font-semibold text-slate-800">{opt.label}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={opt.checked}
                      onChange={(e) => opt.toggle(e.target.checked)}
                      className="mt-1 h-4 w-4 rounded text-[#324158]"
                    />
                  </label>
                ))}
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-3 text-xs">
                <p className="font-bold text-[#324158] flex items-center gap-1.5">
                  <Shield className="h-4 w-4 text-indigo-600" />
                  <span>Proctoring Controls</span>
                </p>
                {[
                  { label: "Face Detection Monitoring", checked: faceDetection, toggle: setFaceDetection },
                  { label: "Tab Switch Prevention", checked: tabSwitch, toggle: setTabSwitch },
                  { label: "Enforce Fullscreen Mode", checked: fullscreen, toggle: setFullscreen },
                ].map((ctrl) => (
                  <label
                    key={ctrl.label}
                    className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 cursor-pointer"
                  >
                    <span className="font-medium text-slate-800">{ctrl.label}</span>
                    <input
                      type="checkbox"
                      checked={ctrl.checked}
                      onChange={(e) => ctrl.toggle(e.target.checked)}
                      className="h-4 w-4 rounded text-[#324158]"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Optional Exam Window Schedule */}
            <div className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-8 shadow-xs space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-[#324158] flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-indigo-600" />
                    <span>Schedule Window (Optional)</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Leave blank for immediate access on publish, or restrict attempts to an exam window.
                  </p>
                </div>
                {(startDate || endDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      setStartDate("")
                      setStartTime("")
                      setEndDate("")
                      setEndTime("")
                    }}
                    className="text-xs font-medium text-rose-600 hover:underline cursor-pointer shrink-0"
                  >
                    Clear Dates
                  </button>
                )}
              </div>

              <div className="space-y-4">
                <ExamDateTimePicker
                  label="Start Date & Time"
                  sublabel="When students can begin entering"
                  date={startDate}
                  time={startTime}
                  onDateChange={setStartDate}
                  onTimeChange={setStartTime}
                />

                <ExamDateTimePicker
                  label="End Date & Time"
                  sublabel="Exam closes after this window"
                  date={endDate}
                  time={endTime}
                  minDate={startDate || undefined}
                  referenceStart={startDate ? { date: startDate, time: startTime } : undefined}
                  onDateChange={setEndDate}
                  onTimeChange={setEndTime}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setCurrentStep(4)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Exam Details</span>
            </button>

            <button
              type="button"
              onClick={() => handleStepNavigation(6)}
              style={{ backgroundColor: themeColor }}
              className="inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm hover:opacity-95 cursor-pointer"
            >
              <span>Next: Publish</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* ─── STEP 6: FINAL REVIEW & PUBLISH ─── */}
      {currentStep === 6 && (
        <div className="bg-white rounded-3xl border border-slate-200/90 p-6 sm:p-10 shadow-xs space-y-6">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              STEP 6 · FINAL PUBLISH
            </p>
            <h2 className="mt-1 text-lg sm:text-xl font-bold text-[#324158]">
              Ready to Publish Departmental Exam
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Review your paper summary below, then save as draft or publish live to students.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-slate-200 p-4 space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                COURSE &amp; TITLE
              </span>
              <p className="text-sm font-bold text-slate-900">{title}</p>
              <p className="text-xs text-slate-500">
                {subject} • {category} ({semester})
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 p-4 space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                PAPER &amp; PASS MARKS
              </span>
              <p className="text-sm font-bold text-slate-900">
                {questions.length} Questions • {resolvedMarksSummary.totalMarks} Marks
              </p>
              <p className="text-xs text-slate-500">
                Pass: {resolvedMarksSummary.passMarks}m ({resolvedMarksSummary.passingPercentage}%) • {duration} mins
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 p-4 space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                SCHEDULE &amp; SECURITY
              </span>
              <p className="text-sm font-bold text-slate-900">
                {startDate ? `${startDate} ${startTime || ""}` : "Immediate on Publish"}
              </p>
              <p className="text-xs text-slate-500">
                {[faceDetection && "Face", tabSwitch && "Tab Guard", fullscreen && "Fullscreen"]
                  .filter(Boolean)
                  .join(" • ") || "Standard delivery"}
              </p>
            </div>
          </div>

          {validTopicRows.length > 0 && (
            <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4 space-y-2">
              <span className="text-[11px] font-bold text-slate-700 block">Topic Question Breakdown:</span>
              <div className="flex flex-wrap gap-2">
                {validTopicRows.map((row) => (
                  <span
                    key={row.id}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700"
                  >
                    {row.topic}: <strong>{row.count} Qs</strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={savingExam !== null}
              onClick={() => setCurrentStep(5)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Settings</span>
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={savingExam !== null || quotaBlocked}
                onClick={() => handleSaveExam("draft")}
                className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                {savingExam === "draft" ? "Saving Draft..." : editingExamId ? "Save Draft Changes" : "Save as Draft"}
              </button>
              <button
                type="button"
                disabled={savingExam !== null || quotaBlocked}
                onClick={() => handleSaveExam("active")}
                style={{ backgroundColor: themeColor }}
                className="inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm hover:opacity-95 cursor-pointer disabled:opacity-50"
              >
                {savingExam === "active" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                <span>
                  {savingExam === "active"
                    ? editingExamId
                      ? "Updating..."
                      : "Publishing..."
                    : editingExamId
                      ? "Update & Publish Exam"
                      : "Publish Exam"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default function DepartmentalExamsStudioPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-[#324158]" />
        </div>
      }
    >
      <DepartmentalExamsStudioContent />
    </Suspense>
  )
}
