"use client"

import { Suspense, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { getInstituteAccessCached } from "@/lib/clientAccessCache"
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calculator,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  Code2,
  Edit3,
  FileText,
  Info,
  Layers,
  Loader2,
  Lock,
  Minus,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Shield,
  Sliders,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from "lucide-react"
import { toast } from "sonner"
import { CodingStudioModal, DEFAULT_DRIVERS, DEFAULT_TEMPLATES, type StudioCodingQuestion } from "@/components/exam/CodingStudioModal"
import { PrintableExamPaper, type GeneratedCompetitiveQuestion } from "@/components/admin/PrintableExamPaper"
import { ExamAboutField } from "@/components/exam/ExamAboutField"
import { QuestionDiagram } from "@/components/exam/QuestionDiagram"
import { MathRenderer } from "@/components/exam/MathRenderer"
import { resolveExamMarksMetadata } from "@/lib/examEditHelper"
import { getCleanExamDescription } from "@/lib/attemptHelpers"
import {
  formatScheduleDateTime,
  getExamEndDateTime,
  getExamEndScheduleInputFromDuration,
  getExamStartDateTime,
} from "@/lib/examSchedule"
import {
  CODING_OUTPUT_LANGUAGES,
  getCodingOutputLanguageLabel,
  normalizeCodingOutputLanguage,
  normalizeTemplateMap,
} from "@/lib/codingProblem"
import {
  buildDepartmentalTopicTasks,
  takeUniqueDepartmentalQuestions,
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
  languages?: string[]
  codeTemplate?: string
  codeTemplates?: Record<string, string>
  driverCode?: Record<string, string>
  testCases?: Array<{ input: string; expectedOutput: string; hidden?: boolean; isHidden?: boolean }>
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
  { step: 2, label: "Content & Blueprint" },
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
  {
    format: "coding_mcq",
    label: "Coding Output Based Question",
    badgeHint: "Code Output",
    codeLanguage: "python",
    checked: false,
    count: 2,
    marks: 3,
  },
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
  if (q.questionFormat === "coding_mcq" || Boolean(q.codeSnippet)) return "coding_mcq"
  if (q.questionFormat === "diagram" || /^<svg\b/i.test(String(q.questionImage || ""))) return "diagram"
  if (q.questionFormat === "mcq_multi" || Array.isArray(q.correctAnswer)) return "mcq_multi"
  if (q.type === "truefalse" || q.questionFormat === "true_false") return "true_false"
  if (q.type === "fillblanks" || q.questionFormat === "fib") return "fib"
  if (q.type === "descriptive" || q.questionFormat === "descriptive") return "descriptive"
  return "mcq_single"
}

function getFormatDisplayLabel(key: string): string {
  switch (key) {
    case "coding_mcq":
      return "Coding Output Based"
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
      return "Coding Challenge"
    default:
      return "MCQ"
  }
}

function toStudioCodingQuestion(q: GeneratedQuestion, fallbackIdx = 0): StudioCodingQuestion {
  const diffRaw = String(q.difficulty || "").toLowerCase()
  const difficulty: "easy" | "medium" | "hard" =
    diffRaw === "easy" || diffRaw === "hard" ? diffRaw : "medium"
  const normalizedTemplates = normalizeTemplateMap(q.codeTemplates)
  const normalizedDrivers = normalizeTemplateMap(q.driverCode)
  const languages =
    Array.isArray(q.languages) && q.languages.length > 0
      ? q.languages.map((lang) => String(lang || "").trim()).filter(Boolean)
      : ["Python", "JavaScript"]
  const testCases =
    Array.isArray(q.testCases) && q.testCases.length > 0
      ? q.testCases.map((tc) => ({
          input: String(tc?.input ?? ""),
          expectedOutput: String(tc?.expectedOutput ?? ""),
          hidden: Boolean(tc?.hidden ?? tc?.isHidden),
        }))
      : [{ input: "", expectedOutput: "", hidden: false }]

  return {
    id: q.id || `coding_${fallbackIdx}_${makeRowId()}`,
    type: "coding",
    questionText: String(q.questionText || ""),
    difficulty,
    marks: Math.max(1, Number(q.marks) || 15),
    negativeMark: Math.max(0, Number(q.negativeMark) || 0),
    codeTemplate:
      (typeof q.codeTemplate === "string" && q.codeTemplate) ||
      normalizedTemplates.python ||
      DEFAULT_TEMPLATES.python,
    codeTemplates: {
      ...DEFAULT_TEMPLATES,
      ...(q.codeTemplate ? { python: q.codeTemplate } : {}),
      ...normalizedTemplates,
    },
    driverCode: {
      ...DEFAULT_DRIVERS,
      ...normalizedDrivers,
    },
    testCases,
    constraints: Array.isArray(q.constraints) ? q.constraints : [],
    languages,
    questionImage: q.questionImage,
  }
}

function fromStudioCodingQuestion(saved: StudioCodingQuestion): GeneratedQuestion {
  return {
    id: saved.id || `coding_${makeRowId()}`,
    type: "coding",
    questionFormat: "coding",
    topic: "Coding Challenge",
    questionText: saved.questionText,
    difficulty: saved.difficulty,
    marks: Math.max(1, Number(saved.marks) || 15),
    negativeMark: Math.max(0, Number(saved.negativeMark) || 0),
    codeTemplate: saved.codeTemplate,
    codeTemplates: saved.codeTemplates,
    driverCode: saved.driverCode,
    testCases: (saved.testCases || []).map((tc) => ({
      input: tc.input,
      expectedOutput: tc.expectedOutput,
      hidden: Boolean(tc.hidden),
    })),
    constraints: saved.constraints || [],
    languages: saved.languages && saved.languages.length > 0 ? saved.languages : ["Python", "JavaScript"],
    ...(saved.questionImage ? { questionImage: saved.questionImage } : {}),
  }
}

function toPrintableQuestions(
  list: GeneratedQuestion[],
  fallbackSubject: string
): GeneratedCompetitiveQuestion[] {
  return list.map((q, idx) => {
    const diffRaw = String(q.difficulty || "medium").toLowerCase()
    const difficulty: "easy" | "medium" | "hard" =
      diffRaw === "easy" || diffRaw === "hard" ? diffRaw : "medium"
    const normalizedCorrect: string | string[] =
      Array.isArray(q.correctAnswer)
        ? q.correctAnswer.map((item) => String(item))
        : q.correctAnswer !== undefined && q.correctAnswer !== null
          ? String(q.correctAnswer)
          : q.modelAnswer || ""

    return {
      id: q.id || `dept_q_${idx + 1}`,
      type: q.type,
      questionFormat: q.questionFormat || q.type,
      questionText: q.questionText,
      ...(q.questionImage ? { questionImage: q.questionImage } : {}),
      ...(q.codeSnippet ? { codeSnippet: q.codeSnippet } : {}),
      ...(q.codeLanguage ? { codeLanguage: q.codeLanguage } : {}),
      difficulty,
      marks: Math.max(1, Number(q.marks) || 1),
      negativeMark: Math.max(0, Number(q.negativeMark) || 0),
      ...(Array.isArray(q.options) ? { options: q.options } : {}),
      correctAnswer: normalizedCorrect,
      ...(Array.isArray(q.blanks) ? { blanks: q.blanks } : {}),
      ...(q.modelAnswer ? { modelAnswer: q.modelAnswer } : {}),
      ...(Array.isArray(q.rubric) ? { rubric: q.rubric } : {}),
      ...(typeof q.wordLimit === "number" ? { wordLimit: q.wordLimit } : {}),
      explanation: q.explanation || "",
      chapter: q.topic || q.chapter || fallbackSubject || "Course Syllabus",
      ...(Array.isArray(q.constraints) ? { constraints: q.constraints } : {}),
      ...(Array.isArray(q.languages) ? { languages: q.languages } : {}),
      ...(Array.isArray(q.testCases)
        ? {
            testCases: q.testCases.map((tc) => ({
              input: String(tc?.input ?? ""),
              expectedOutput: String(tc?.expectedOutput ?? ""),
              hidden: Boolean(tc?.hidden ?? tc?.isHidden),
            })),
          }
        : {}),
    }
  })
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
  const [instituteName, setInstituteName] = useState("")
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

  // Step 3: Generated Questions + Filters + Streaming Progress + Coding Challenge Studio
  const [generating, setGenerating] = useState(false)
  const [generationProgress, setGenerationProgress] = useState<{ done: number; total: number } | null>(null)
  const [questions, setQuestions] = useState<GeneratedQuestion[]>([])
  const [activeQuestionFilter, setActiveQuestionFilter] = useState("all")
  const [showCodingModal, setShowCodingModal] = useState(false)
  const [editingCodingIndex, setEditingCodingIndex] = useState<number | null>(null)
  const [printModalOpen, setPrintModalOpen] = useState(false)
  const [printMode, setPrintMode] = useState<"student" | "teacher">("student")
  const [printDropdownOpen, setPrintDropdownOpen] = useState(false)

  // Step 4: Exam Details
  const [title, setTitle] = useState("")
  const [duration, setDuration] = useState(60)
  const [passingPercentage, setPassingPercentage] = useState(40)
  const [aboutExam, setAboutExam] = useState("")
  const [instructionsList, setInstructionsList] = useState<string[]>(DEFAULT_INSTRUCTIONS)

  // Step 5: Settings & Schedule
  const [randomizeQuestions, setRandomizeQuestions] = useState(true)
  const [showResults, setShowResults] = useState(false)
  const [allowReview, setAllowReview] = useState(false)
  const [allowCalculator, setAllowCalculator] = useState(false)
  const [faceDetection, setFaceDetection] = useState(false)
  const [tabSwitch, setTabSwitch] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [aiProctoring, setAiProctoring] = useState(false)
  const [canUseAiProctoring, setCanUseAiProctoring] = useState(true)
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
  })
  const [startHour, setStartHour] = useState<string>(() => {
    const h = new Date().getHours() % 12 || 12
    return String(h).padStart(2, "0")
  })
  const [startMinute, setStartMinute] = useState<string>(() => {
    const m = Math.floor(new Date().getMinutes() / 5) * 5
    return String(m).padStart(2, "0")
  })
  const [startPeriod, setStartPeriod] = useState<"AM" | "PM">(() => (new Date().getHours() >= 12 ? "PM" : "AM"))
  const [endDate, setEndDate] = useState<string>(() => {
    const d = new Date()
    d.setDate(d.getDate() + 7)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
  })
  const [endHour, setEndHour] = useState<string>("11")
  const [endMinute, setEndMinute] = useState<string>("59")
  const [endPeriod, setEndPeriod] = useState<"AM" | "PM">("PM")

  const startDateInputRef = useRef<HTMLInputElement>(null)
  const endDateInputRef = useRef<HTMLInputElement>(null)

  const openDatePicker = (inputRef: React.RefObject<HTMLInputElement | null>) => {
    if (!inputRef.current) return
    try {
      inputRef.current.showPicker?.()
    } catch {
      inputRef.current.focus()
    }
  }

  const formatDateDisplay = (dateStr: string) => {
    if (!dateStr) return "Select Date"
    try {
      const [y, m, d] = dateStr.split("-").map(Number)
      if (!y || !m || !d) return dateStr
      return new Date(y, m - 1, d).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    } catch {
      return dateStr
    }
  }

  const to24HourTime = (hourStr: string, minStr: string, period: "AM" | "PM") => {
    let h = parseInt(hourStr, 10)
    if (Number.isNaN(h)) h = 10
    if (period === "PM" && h < 12) h += 12
    if (period === "AM" && h === 12) h = 0
    return `${String(h).padStart(2, "0")}:${(minStr || "00").padStart(2, "0").slice(0, 2)}`
  }

  const getMinuteOptions = (currentMinute: string) => {
    const base = ["00", "05", "10", "15", "20", "25", "30", "35", "40", "45", "50", "55"]
    if (currentMinute && !base.includes(currentMinute)) {
      return [...base, currentMinute].sort((a, b) => Number(a) - Number(b))
    }
    return base
  }

  const apply24HourTime = (
    time24: string,
    setH: (v: string) => void,
    setM: (v: string) => void,
    setP: (v: "AM" | "PM") => void
  ) => {
    if (!time24) return
    const [hRaw, mRaw] = time24.split(":")
    const hNum = Math.min(23, Math.max(0, parseInt(hRaw || "10", 10) || 0))
    const mNum = Math.min(59, Math.max(0, parseInt(mRaw || "0", 10) || 0))
    setP(hNum >= 12 ? "PM" : "AM")
    setH(String(hNum % 12 === 0 ? 12 : hNum % 12).padStart(2, "0"))
    setM(String(mNum).padStart(2, "0"))
  }

  const startTime = to24HourTime(startHour, startMinute, startPeriod)
  const endTime = to24HourTime(endHour, endMinute, endPeriod)

  useEffect(() => {
    const endSchedule = getExamEndScheduleInputFromDuration(
      { startDate, startTime },
      duration,
    )
    if (!endSchedule) return

    setEndDate(endSchedule.endDate)
    const [hour, minute] = endSchedule.endTime.split(":").map(Number)
    setEndHour(String(hour % 12 || 12).padStart(2, "0"))
    setEndMinute(String(minute).padStart(2, "0"))
    setEndPeriod(hour >= 12 ? "PM" : "AM")
  }, [startDate, startTime, duration])

  const syncEndSchedule = (date: string, time: string, durationMinutes: number) => {
    const endSchedule = getExamEndScheduleInputFromDuration(
      { startDate: date, startTime: time },
      durationMinutes,
    )
    if (!endSchedule) return

    setEndDate(endSchedule.endDate)
    const [hour, minute] = endSchedule.endTime.split(":").map(Number)
    setEndHour(String(hour % 12 || 12).padStart(2, "0"))
    setEndMinute(String(minute).padStart(2, "0"))
    setEndPeriod(hour >= 12 ? "PM" : "AM")
  }

  // Step 6: Save / Publish state
  const [savingExam, setSavingExam] = useState<"draft" | "active" | null>(null)
  const [hasRegeneratedQuestions, setHasRegeneratedQuestions] = useState(false)
  const activeEditRegenBatchRef = useRef<string | null>(null)

  useEffect(() => {
    getInstituteAccessCached()
      .then((d) => {
        if (!d) return
        setHasAccess(Boolean(d.hasDepartmentalExamsAccess))
        setIsCollegeAdmin(Boolean(d.isCollegeAdmin))
        setIsQuotaReached(Boolean(d.isExamQuotaReached))
        if (d.maxExams !== undefined) setMaxExams(Number(d.maxExams))
        if (d.examCount !== undefined) setExamCount(Number(d.examCount))
        if (d.departmentName) setDepartmentName(d.departmentName)
        if (d.departmentCode) setDepartmentCode(d.departmentCode)
        if (d.instituteName) setInstituteName(d.instituteName)
        if (d.themeColor) setThemeColor(d.themeColor)
        setCanUseAiProctoring(d.features?.aiProctoring !== false)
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
    setHasRegeneratedQuestions(false)
    activeEditRegenBatchRef.current = null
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
          setShowResults(exam.settings.showResults ?? false)
          setAllowReview(exam.settings.allowReview ?? false)
          setAllowCalculator(
            Boolean(exam.settings.allowCalculator ?? exam.settings.enableCalculator ?? exam.allowCalculator)
          )
          if (exam.settings.negativeMarking !== undefined) {
            setNegativeMarkingEnabled(Boolean(exam.settings.negativeMarking))
          }
          if (exam.settings.proctoring) {
            setFaceDetection(exam.settings.proctoring.faceDetection ?? false)
            setTabSwitch(exam.settings.proctoring.tabSwitch ?? false)
            setFullscreen(exam.settings.proctoring.fullscreen ?? false)
            setAiProctoring(Boolean(exam.settings.proctoring.aiProctoring ?? exam.settings.proctoring.aiStatusAnalysis))
          }
          if (exam.settings.startDate) {
            setStartDate(toDateInputValue(exam.settings.startDate))
            const parsedStart = toTimeInputValue(exam.settings.startTime, exam.settings.startDate)
            if (parsedStart) apply24HourTime(parsedStart, setStartHour, setStartMinute, setStartPeriod)
          }
          if (exam.settings.endDate) {
            setEndDate(toDateInputValue(exam.settings.endDate))
            const parsedEnd = toTimeInputValue(exam.settings.endTime, exam.settings.endDate)
            if (parsedEnd) apply24HourTime(parsedEnd, setEndHour, setEndMinute, setEndPeriod)
          }
        }

        const loadedQuestions: GeneratedQuestion[] = (exam.sections || []).flatMap((sec: any) =>
          Array.isArray(sec?.questions)
            ? sec.questions.map((q: any, idx: number) => {
                if (q?.type === "coding") {
                  return fromStudioCodingQuestion(toStudioCodingQuestion(q, idx))
                }
                return {
                  ...q,
                  id: q.id || q._id || `loaded_${idx}_${makeRowId()}`,
                  marks: Math.max(1, Number(q.marks) || 1),
                }
              })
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

          const fmtMap = new Map<DepartmentalQuestionFormat, { count: number; marks: number; codeLanguage?: string }>()
          for (const q of loadedQuestions) {
            const key = getFormatFilterKey(q)
            if (key === "coding") continue
            const typedKey = key as DepartmentalQuestionFormat
            const prevEntry = fmtMap.get(typedKey)
            fmtMap.set(typedKey, {
              count: (prevEntry?.count || 0) + 1,
              marks: q.marks || prevEntry?.marks || 2,
              ...(typedKey === "coding_mcq" && q.codeLanguage
                ? { codeLanguage: normalizeCodingOutputLanguage(q.codeLanguage) }
                : prevEntry?.codeLanguage
                  ? { codeLanguage: prevEntry.codeLanguage }
                  : {}),
            })
          }
          if (fmtMap.size > 0) {
            setFormatCountsCustomized(true)
            setFormatRows((prev) =>
              prev.map((row) => {
                const found = fmtMap.get(row.format)
                return found
                  ? {
                      ...row,
                      checked: true,
                      count: found.count,
                      marks: found.marks,
                      ...(found.codeLanguage ? { codeLanguage: found.codeLanguage } : {}),
                    }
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
        (sum, f) => (f.checked ? sum + Math.max(0, Number(f.count) || 0) * Math.max(0, Number(f.marks) || 0) : sum),
        0
      ),
    [formatRows]
  )

  const expectedStep2TopicTotal = useMemo(() => {
    if (validTopicRows.length > 0) return totalTopicQuestions
    if (syllabusSummary.trim()) return Math.max(1, allRowsCountSum || 10)
    return totalTopicQuestions
  }, [validTopicRows.length, totalTopicQuestions, syllabusSummary, allRowsCountSum])

  const step2ValidationErrors = useMemo(() => {
    const errors: string[] = []
    const hasTopicInput = validTopicRows.length > 0 || Boolean(syllabusSummary.trim())
    if (!hasTopicInput) {
      errors.push("Add at least one topic with a question count (or upload a syllabus PDF).")
    }
    if (expectedStep2TopicTotal <= 0) {
      errors.push("Allocate at least 1 question across your topics.")
    } else if (expectedStep2TopicTotal > 40) {
      errors.push("Maximum 40 AI questions can be generated per batch across topics.")
    }

    const checkedFormats = formatRows.filter((f) => f.checked)
    if (checkedFormats.length === 0) {
      errors.push("Select at least one Question Format in Question Format Mix & Marks.")
    }

    if (expectedStep2TopicTotal > 0 && checkedFormats.length > 0 && activeFormatTotal !== expectedStep2TopicTotal) {
      errors.push(
        `Question count mismatch: Topics total is ${expectedStep2TopicTotal} question${expectedStep2TopicTotal === 1 ? "" : "s"}, but Question Format Mix total is ${activeFormatTotal}.`
      )
    }

    if (checkedFormats.some((f) => (Number(f.count) || 0) > 0 && (Number(f.marks) || 0) < 1)) {
      errors.push("Each active question format must have at least 1 mark per question.")
    }

    if (checkedFormats.length > 0 && activeFormatTotal > 0 && estimatedBlueprintMarks <= 0) {
      errors.push("Total marks across selected formats must be greater than 0.")
    }

    return errors
  }, [
    validTopicRows.length,
    syllabusSummary,
    expectedStep2TopicTotal,
    formatRows,
    activeFormatTotal,
    estimatedBlueprintMarks,
  ])

  const isStep2Valid = step2ValidationErrors.length === 0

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
      coding_mcq: 0,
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

  const resolvedSubject = useMemo(
    () =>
      subject.trim() ||
      validTopicRows[0]?.topic ||
      (pdfFileName ? pdfFileName.replace(/\.pdf$/i, "") : "") ||
      category,
    [subject, validTopicRows, pdfFileName, category]
  )

  const printableQuestions = useMemo(
    () => toPrintableQuestions(questions, resolvedSubject),
    [questions, resolvedSubject]
  )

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
        row.format === fmt
          ? {
              ...row,
              checked,
              count: checked ? Math.max(1, row.count || 2) : 0,
              ...(fmt === "coding_mcq" ? { codeLanguage: row.codeLanguage || "python" } : {}),
            }
          : row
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
    if (expectedStep2TopicTotal <= 0) {
      toast.error("Enter at least one topic with a question count first.")
      return
    }
    setFormatCountsCustomized(false)
    setFormatRows((prev) => syncFormatCountsToTotal(prev, expectedStep2TopicTotal) as FormatRow[])
    toast.success(`Balanced formats to match ${expectedStep2TopicTotal} topic questions!`)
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
    if (!isStep2Valid) {
      toast.error(step2ValidationErrors[0] || "Fix Question & Marks configuration before generating.")
      return
    }

    const effectiveTopics =
      validTopicRows.length > 0
        ? validTopicRows.map((r) => ({ topic: r.topic, count: r.count }))
        : syllabusSummary.trim()
          ? [{ topic: `${resolvedSubject} — Syllabus Assessment`, count: Math.max(1, allRowsCountSum || 10) }]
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
    if (activeFormatTotal !== totalRequested) {
      toast.error(
        `Question count mismatch: Topic total (${totalRequested}) must equal Question Format Mix total (${activeFormatTotal}).`
      )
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

    if (editingExamId) {
      activeEditRegenBatchRef.current =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `regen_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    }

    // Transition immediately to Step 3 workspace so questions stream in live
    setCurrentStep(3)
    window.scrollTo({ top: 0, behavior: "smooth" })

    const masterController = new AbortController()
    abortControllerRef.current = masterController
    setGenerating(true)
    setGenerationProgress({ done: 0, total: totalRequested })

    const makeSeenKey = (item: Pick<GeneratedQuestion, "questionText" | "codeSnippet">) =>
      `${String(item.questionText || "").trim().toLowerCase()}${
        item.codeSnippet ? `\n${String(item.codeSnippet).trim().toLowerCase()}` : ""
      }`

    const seenKeys = new Set(questions.map((q) => makeSeenKey(q)).filter(Boolean))
    const seenPayloads = questions
      .filter((q) => Boolean(q.questionText?.trim()))
      .map((q, idx) => ({
        id: q.id || `ex_${idx}`,
        questionText: q.questionText,
        ...(q.codeSnippet ? { codeSnippet: q.codeSnippet } : {}),
      }))
    const baseInstructions = customInstructions.trim()
      ? `${category} (${semester}) college examination style. ${customInstructions.trim()}`
      : `${category} (${semester}) college examination style.`

    let completedTarget = 0
    let addedCount = 0
    let firstError = ""
    const queue = [...tasks]
    const workersCount = Math.min(4, Math.max(1, queue.length))
    const maxAttemptsPerTask = 3

    try {
      const workers = Array.from({ length: workersCount }, async () => {
        while (queue.length > 0 && !masterController.signal.aborted) {
          const task = queue.shift()
          if (!task) break

          let remainingCount = task.count
          let attempts = 0
          while (remainingCount > 0 && attempts < maxAttemptsPerTask && !masterController.signal.aborted) {
            attempts += 1
            const requestedCount = remainingCount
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
                  ...(task.codeLanguage ? { codeLanguage: task.codeLanguage } : {}),
                  topic: task.topic,
                  count: requestedCount,
                  marks: task.marks,
                  negativeMark: task.negativeMark,
                  subject: resolvedSubject,
                  grade: semester,
                  difficulty,
                  syllabusSummary: syllabusSummary.trim() || undefined,
                  customInstructions: baseInstructions,
                  isEditSession: Boolean(editingExamId),
                  ...(editingExamId
                    ? { editExamId, editRegenBatchId: activeEditRegenBatchRef.current || undefined }
                    : {}),
                  existingQuestions: seenPayloads.slice(-60),
                }),
              })

              const data = await res.json().catch(() => ({}))
              if (!res.ok) {
                if (!firstError) firstError = data.error || `Failed generating ${task.topic}`
              } else {
                const incoming: GeneratedQuestion[] = Array.isArray(data.questions) ? data.questions : []
                const uniqueBatch = takeUniqueDepartmentalQuestions(
                  incoming,
                  requestedCount,
                  seenKeys,
                  makeSeenKey
                )
                for (const item of uniqueBatch) {
                  seenPayloads.push({
                    id: item.id || `gen_${seenPayloads.length}`,
                    questionText: item.questionText,
                    ...(item.codeSnippet ? { codeSnippet: item.codeSnippet } : {}),
                  })
                }
                const normalizedBatch = uniqueBatch.map((item) => ({
                  ...item,
                  ...(task.questionType === "coding_mcq" && !item.codeLanguage && task.codeLanguage
                    ? { codeLanguage: task.codeLanguage }
                    : {}),
                  topic: item.topic || item.chapter || task.topic,
                  chapter: item.chapter || task.topic,
                }))
                if (normalizedBatch.length > 0) {
                  if (editingExamId) setHasRegeneratedQuestions(true)
                  remainingCount -= normalizedBatch.length
                  addedCount += normalizedBatch.length
                  completedTarget += normalizedBatch.length
                  setQuestions((prev) => [...prev, ...normalizedBatch])
                  setGenerationProgress({
                    done: Math.min(totalRequested, completedTarget),
                    total: totalRequested,
                  })
                }
              }
            } catch (err) {
              if (!masterController.signal.aborted && !firstError) {
                firstError =
                  err instanceof DOMException && err.name === "AbortError"
                    ? "A question batch timed out."
                    : "Network error while generating questions."
              }
            } finally {
              window.clearTimeout(timeoutId)
              masterController.signal.removeEventListener("abort", onMasterAbort)
            }
          }

          if (remainingCount > 0 && !masterController.signal.aborted && !firstError) {
            firstError = `Could only generate ${task.count - remainingCount} of ${task.count} questions for ${task.topic} after retries.`
          }
        }
      })

      await Promise.all(workers)

      if (addedCount > 0) {
        if (editingExamId && typeof window !== "undefined") {
          window.dispatchEvent(new Event("institute-settings-updated"))
        }
        if (!title.trim()) {
          setTitle(`${subject.trim()} — ${category} (${semester})`)
        }
        if (masterController.signal.aborted) {
          toast.info(`Stopped generation — kept ${addedCount} of ${totalRequested} requested questions.`)
        } else if (addedCount === totalRequested) {
          toast.success(`Generated ${addedCount} departmental questions across ${effectiveTopics.length} topic(s)!`)
        } else {
          toast.error(
            `Generated ${addedCount} of ${totalRequested} requested questions. ${
              firstError || "Some questions could not be generated after retries."
            }`
          )
        }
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

  const handleOpenCodingStudio = (editIdx: number | null = null) => {
    setCurrentStep(3)
    setEditingCodingIndex(editIdx)
    setShowCodingModal(true)
  }

  const handleStepNavigation = (targetStep: number) => {
    if (generating) return
    if (targetStep >= 4 && questions.length === 0) {
      toast.error("Generate or add at least 1 question before proceeding to Exam Details.")
      return
    }
    if (targetStep === 4 && !title.trim()) {
      setTitle(`${resolvedSubject} — ${category} (${semester})`)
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
    if (!title.trim()) {
      toast.error("Exam Title is required.")
      return
    }
    const finalSubject = subject.trim() || validTopicRows[0]?.topic || title.trim() || category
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

    const serializedQuestions = questions.map((q, idx) =>
      q.type === "coding" ? fromStudioCodingQuestion(toStudioCodingQuestion(q, idx)) : q
    )
    const sectionType = serializedQuestions.every((q) => q.type === "coding") ? "coding" : "mcq"

    setSavingExam(status)
    try {
      const targetUrl = editingExamId ? `/api/exams/${editingExamId}` : "/api/exams"
      const targetMethod = editingExamId ? "PUT" : "POST"
      const res = await fetch(targetUrl, {
        method: targetMethod,
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          ...(editingExamId
            ? {
                regeneratedQuestions: hasRegeneratedQuestions,
                editRegenBatchId: activeEditRegenBatchRef.current || undefined,
              }
            : {}),
          title: title.trim(),
          subject: finalSubject,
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
              name: `${category} — ${finalSubject}`,
              type: sectionType,
              questionRange: `1-${serializedQuestions.length}`,
              negativeMarking: negativeMarkingEnabled,
              sectionNegativeMark: negativeMarkingEnabled ? negativeMarkPenalty : 0,
              questions: serializedQuestions,
            },
          ],
          settings: {
            randomize: randomizeQuestions,
            showResults,
            allowReview,
            allowCalculator,
            enableCalculator: allowCalculator,
            negativeMarking: negativeMarkingEnabled,
            ...(startDt ? { startDate: startDt.toISOString(), startTime } : {}),
            ...(endDt ? { endDate: endDt.toISOString(), endTime } : {}),
            proctoring: {
              faceDetection,
              tabSwitch,
              fullscreen,
              aiProctoring: canUseAiProctoring ? aiProctoring : false,
            },
          },
          allowCalculator,
          enableCalculator: allowCalculator,
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || "Failed to save departmental exam.")
        return
      }

      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("institute-settings-updated"))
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
    <div
      className={`min-h-screen bg-[#F8FAFC] pt-6 sm:pt-8 ${
        currentStep === 3 && questions.length > 0 ? "pb-28 sm:pb-32" : "pb-16"
      }`}
    >
      <div className="mx-auto max-w-[1400px] px-3 sm:px-8 lg:px-10">
        {/* ─── Breadcrumbs ─── */}
        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 mb-2">
          <Link href="/admin/exams" className="hover:text-slate-900 transition-colors">
            Exams
          </Link>
          <span>/</span>
          <span className="text-slate-900 font-semibold">Departmental Exam</span>
        </div>

        {/* ─── Studio Title & Badges Header (Matches Entrance Exam) ─── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-5">
          <div>
            <h1 className="text-lg sm:text-xl font-medium tracking-tight text-slate-900">
              Departmental Exam Section
            </h1>
            <p className="sm:hidden text-xs text-slate-500 mt-0.5">
              Step {currentStep} of {STEPS.length}: {STEPS.find((s) => s.step === currentStep)?.label}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(departmentCode || departmentName) && (
              <span className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] text-[11px] sm:text-xs font-medium">
                <Layers className="w-3.5 h-3.5 text-[#2563EB]" />
                <span>
                  {departmentCode ? `${departmentCode} — ` : ""}
                  {departmentName}
                </span>
              </span>
            )}
            {questions.length > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0] text-[11px] sm:text-xs font-medium">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#059669]" />
                <span>
                  {questions.length} Qs • {totalQuestionMarks} Marks
                </span>
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[11px] sm:text-xs font-medium">
              Dept Exams: {examCount} / {maxExams}
            </span>
          </div>
        </div>

        {editingExamId && (
          <div className="mb-4 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
              <span>
                <strong>Editing Mode:</strong> Updating existing exam <strong>&quot;{title || subject}&quot;</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingExamId(null)
                router.push("/admin/departmental-exams")
              }}
              className="text-amber-700 hover:text-amber-900 font-semibold underline cursor-pointer text-xs shrink-0"
            >
              Cancel Edit
            </button>
          </div>
        )}

        <div className="space-y-6">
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
                <span className="w-6 h-6 rounded-lg bg-primary text-white text-xs font-semibold flex items-center justify-center shadow-2xs">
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
                    className={`h-9 rounded-xl flex items-center justify-center text-xs font-medium transition-all cursor-pointer ${
                      isCurrent
                        ? "bg-primary text-white shadow-xs font-semibold ring-2 ring-primary/25"
                        : isComplete
                          ? "bg-primary/15 text-primary border border-primary/30 font-semibold"
                          : "bg-slate-50 text-slate-400 border border-slate-200/60 disabled:opacity-40"
                    }`}
                    title={s.label}
                  >
                    {s.step}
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
                        className={`flex items-center justify-center w-7 h-7 rounded-full text-[11px] font-medium transition-all cursor-pointer ${
                          isCurrent
                            ? "bg-primary text-white shadow-sm ring-2 ring-primary/25 ring-offset-2"
                            : isComplete
                              ? "bg-primary text-white shadow-sm"
                              : "bg-white text-slate-400 border border-slate-300 hover:border-slate-400 disabled:opacity-40"
                        }`}
                      >
                        {s.step}
                      </button>
                      <span
                        className={`mt-1 text-[10px] sm:text-[11px] font-medium transition-colors text-center whitespace-nowrap ${
                          isCurrent
                            ? "text-slate-900 font-semibold"
                            : isComplete
                              ? "text-primary font-medium"
                              : "text-slate-400"
                        }`}
                      >
                        {s.label}
                      </span>
                    </div>
                    {index < STEPS.length - 1 && (
                      <div
                        className={`h-[1.5px] w-full max-w-[120px] -mt-5 transition-colors ${
                          s.step < currentStep ? "bg-primary" : "bg-slate-200"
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
        <div className="relative z-20 space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 pb-6 shadow-xs animate-in fade-in duration-200 sm:space-y-5 sm:p-6">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">STEP 1</p>
            <h2 className="mt-0.5 text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
              Course Setup
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Choose an assessment category and optionally upload a syllabus PDF.
            </p>
          </div>

          <div className="space-y-2.5">
            <label className="block text-xs font-semibold text-slate-700">Assessment Category</label>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3">
              {ASSESSMENT_CATEGORIES.map((c) => {
                const active = category === c.value
                return (
                  <button
                    key={c.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setCategory(c.value)}
                    className={`group flex min-h-[72px] flex-col items-center justify-center rounded-xl px-3.5 py-3 text-center transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-800 focus-visible:ring-offset-2 ${
                      active
                        ? "border-2 border-slate-900 bg-slate-50/90 shadow-xs"
                        : "border border-slate-200/90 bg-white shadow-2xs hover:border-slate-300 hover:bg-slate-50/50 hover:shadow-xs"
                    }`}
                  >
                    <span className={`text-[11.5px] leading-tight tracking-tight sm:text-xs ${
                      active
                        ? "font-bold text-slate-950"
                        : "font-medium text-slate-800 group-hover:text-slate-950"
                    }`}>
                      {c.label}
                    </span>
                    <span className={`mt-1 text-[10px] ${
                      active ? "font-medium text-slate-700" : "font-normal text-slate-500"
                    }`}>
                      {c.subtitle}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-slate-800">Optional: Upload Course Syllabus PDF</p>
                <p className="mt-0.5 text-[11px] text-slate-500">Auto-detect units and topics to speed up your question setup.</p>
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
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#324158] shadow-2xs transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {uploadingPdf ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
                <span>{uploadingPdf ? "Uploading..." : pdfFileName ? "Replace PDF" : "Upload Syllabus PDF"}</span>
              </button>
            </div>
            {pdfFileName && (
              <p className="mt-2 text-[11px] font-medium text-emerald-700">
                Loaded: {pdfFileName} ({detectedTopics.length} units/topics detected)
              </p>
            )}
          </div>
        </div>
      )}

      {/* ─── STEP 2: MULTI-TOPIC QUESTION ALLOCATION + BLUEPRINT ─── */}
      {currentStep === 2 && (
        <div className="space-y-5">
          {/* Top Context Summary Bar (Matches Entrance Exam) */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200/80 px-4 py-3.5 sm:px-5 shadow-2xs">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className="px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200/80 font-semibold text-slate-800">
                {category}
              </span>
              {subject.trim() && (
                <span className="px-2.5 py-1 rounded-full bg-slate-50 border border-slate-200/80">
                  Course: <b className="text-slate-800">{subject.trim()}</b>
                </span>
              )}
              <span className="px-2.5 py-1 rounded-full bg-slate-50 border border-slate-200/80 uppercase">
                Difficulty: <b className="text-slate-800">{difficulty}</b>
              </span>
              <button
                type="button"
                onClick={() => setCurrentStep(1)}
                title="Edit Assessment Category"
                className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-2 text-xs shrink-0">
              <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200/70 font-semibold">
                {validTopicRows.length} Topic{validTopicRows.length === 1 ? "" : "s"} • {totalTopicQuestions}/40 Qs
              </span>
            </div>
          </div>

          {/* Difficulty Selector Card in Step 2 */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 sm:px-6 shadow-xs">
            <div>
              <label htmlFor="departmental-difficulty" className="text-xs sm:text-sm font-bold text-[#324158] block">
                Difficulty Level
              </label>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Choose the target difficulty level for your departmental exam questions.
              </p>
            </div>
            <div id="departmental-difficulty" className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-1 self-start sm:self-auto">
              {[
                { value: "easy" as const, label: "Easy" },
                { value: "medium" as const, label: "Medium" },
                { value: "hard" as const, label: "Hard / End-Sem" },
              ].map((lvl) => {
                const active = difficulty === lvl.value
                return (
                  <button
                    key={lvl.value}
                    type="button"
                    onClick={() => setDifficulty(lvl.value)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      active
                        ? "bg-[#324158] text-white shadow-2xs"
                        : "text-slate-600 hover:text-slate-900 hover:bg-white/80"
                    }`}
                  >
                    {lvl.label}
                  </button>
                )
              })}
            </div>
          </div>
          {/* Card 1: Multiple Topics with Per-Topic Question Count */}
          <div className="rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-7 shadow-xs space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  STEP 2 · MULTI-TOPIC PLANNER
                </p>
                <h2 className="mt-1 text-base sm:text-lg font-bold text-[#324158]">
                  Topics &amp; Questions Per Topic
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
                <h3 className="text-sm sm:text-base font-bold text-[#324158]">
                  Question Format Mix &amp; Marks
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Choose question types including Diagram Based (Visual SVG) questions. Format totals must match your Topic Question count.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold border ${
                    expectedStep2TopicTotal > 0 && activeFormatTotal === expectedStep2TopicTotal && estimatedBlueprintMarks > 0
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                      : "bg-rose-50 text-rose-700 border-rose-200"
                  }`}
                >
                  {activeFormatTotal} / {expectedStep2TopicTotal} Qs • {estimatedBlueprintMarks} Marks
                </span>

                {expectedStep2TopicTotal > 0 && activeFormatTotal !== expectedStep2TopicTotal && (
                  <button
                    type="button"
                    onClick={handleSyncFormatsToTopicTotal}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Sync Formats to Topic Total ({expectedStep2TopicTotal})</span>
                  </button>
                )}
              </div>
            </div>

            {!isStep2Valid && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50/90 px-4 py-3 text-xs text-rose-800 flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-rose-900">Fix Question &amp; Marks Mismatch Before Generating</p>
                  {step2ValidationErrors.map((errMsg) => (
                    <p key={errMsg} className="text-[11px] text-rose-700">
                      {errMsg}
                    </p>
                  ))}
                </div>
              </div>
            )}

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
                      ? Math.max(0, Number(row.count) || 0) * Math.max(0, Number(row.marks) || 0)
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
                          <div className="space-y-2">
                            <button
                              type="button"
                              onClick={() => toggleFormatRow(row.format, !row.checked)}
                              className="flex items-center gap-2 text-left cursor-pointer"
                            >
                              <span>{row.label}</span>
                              {row.badgeHint && (
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                    row.format === "coding_mcq"
                                      ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                      : "bg-cyan-50 border-cyan-200 text-cyan-700"
                                  }`}
                                >
                                  {row.badgeHint}
                                </span>
                              )}
                            </button>

                            {row.format === "coding_mcq" && row.checked && (
                              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5 space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <span className="text-[11px] font-semibold text-emerald-900">
                                    Select Language for Coding Output Questions:
                                  </span>
                                  <span className="text-[10px] font-medium text-emerald-700">
                                    Topic questions will be in{" "}
                                    <strong>{getCodingOutputLanguageLabel(row.codeLanguage)}</strong>
                                  </span>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {CODING_OUTPUT_LANGUAGES.map((langOption) => {
                                    const activeLang =
                                      normalizeCodingOutputLanguage(row.codeLanguage) === langOption.value
                                    return (
                                      <button
                                        key={langOption.value}
                                        type="button"
                                        onClick={() =>
                                          updateFormatRow("coding_mcq", { codeLanguage: langOption.value })
                                        }
                                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                                          activeLang
                                            ? "bg-[#324158] border-[#324158] text-white shadow-2xs"
                                            : "bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                                        }`}
                                      >
                                        {langOption.label}
                                      </button>
                                    )
                                  })}
                                </div>
                              </div>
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
                            onChange={(e) => {
                              const parsed = parseInt(e.target.value, 10)
                              updateFormatRow(row.format, {
                                marks: Number.isNaN(parsed) ? 0 : Math.max(0, Math.min(50, parsed)),
                              })
                            }}
                            className={`w-20 text-center py-1 px-2 rounded-lg border bg-white font-semibold focus:outline-none disabled:bg-slate-100 ${
                              row.checked && (Number(row.count) || 0) > 0 && (Number(row.marks) || 0) < 1
                                ? "border-rose-400 text-rose-700 focus:border-rose-500"
                                : "border-slate-200 text-slate-900 focus:border-[#324158]"
                            }`}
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

          {/* Action Bar Header Card (Matches Entrance Exam) */}
          {questions.length > 0 && (
            <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 p-3.5 sm:p-6 shadow-xs space-y-3.5 sm:space-y-4">
              {/* Top Row: Created Summary, Marks & Print Dropdown */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] sm:text-xs font-medium uppercase tracking-wider flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{questions.length} Questions Created</span>
                  </span>
                  <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
                    Total Marks: {totalQuestionMarks}
                  </span>
                  <span className="text-xs text-slate-500">
                    Pass Cutoff: {resolvedMarksSummary.passMarks}m ({resolvedMarksSummary.passingPercentage}%)
                  </span>
                </div>

                {/* Top Right Print Dropdown */}
                <div className="relative self-end sm:self-auto">
                  <button
                    type="button"
                    onClick={() => !generating && setPrintDropdownOpen((prev) => !prev)}
                    disabled={generating}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 sm:py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-medium shadow-xs transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    title="Print Question Paper"
                  >
                    <Printer className="w-4 h-4 text-slate-700" />
                    <span>Print Paper</span>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                  </button>

                  {printDropdownOpen && !generating && (
                    <div className="absolute right-0 mt-1.5 w-64 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-20">
                      <button
                        type="button"
                        onClick={() => {
                          setPrintMode("student")
                          setPrintModalOpen(true)
                          setPrintDropdownOpen(false)
                        }}
                        className="w-full px-3 py-2 text-left text-xs hover:bg-slate-50 flex items-start gap-2.5 transition-colors cursor-pointer"
                      >
                        <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 mt-0.5">
                          <BookOpen className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="font-semibold text-slate-800">Aspirant Copy</div>
                          <div className="text-[11px] text-slate-500">Only questions &amp; options (No solutions)</div>
                        </div>
                      </button>

                      <div className="border-t border-slate-100 my-1" />

                      <button
                        type="button"
                        onClick={() => {
                          setPrintMode("teacher")
                          setPrintModalOpen(true)
                          setPrintDropdownOpen(false)
                        }}
                        className="w-full px-3 py-2 text-left text-xs hover:bg-slate-50 flex items-start gap-2.5 transition-colors cursor-pointer"
                      >
                        <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 mt-0.5">
                          <FileText className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="font-semibold text-slate-800">Teacher &amp; Coaching Copy</div>
                          <div className="text-[11px] text-slate-500">With verified answers &amp; explanations</div>
                        </div>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Middle Row: Exam Title Input */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2.5">
                <label className="text-xs font-medium text-slate-600 shrink-0">Exam Title:</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={`${subject || "Subject"} — ${category} (${semester})`}
                  className="px-3.5 py-2 text-xs sm:text-sm font-normal rounded-xl border border-slate-200 bg-slate-50 text-slate-900 w-full sm:max-w-md focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 focus:bg-white"
                />
              </div>

              {/* Bottom Row: Blueprint, Coding Studio & Quick Print Buttons */}
              <div className="flex items-center gap-2 pt-1 flex-wrap">
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => setCurrentStep(2)}
                  className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-40"
                >
                  <Sliders className="w-3.5 h-3.5 text-slate-500" />
                  <span>Tweak Blueprint</span>
                </button>

                <button
                  type="button"
                  disabled={quotaBlocked || generating}
                  onClick={() => handleOpenCodingStudio(null)}
                  className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Code2 className="w-3.5 h-3.5 text-[#324158]" />
                  <span>Open Coding Studio</span>
                </button>

                <button
                  type="button"
                  disabled={generating}
                  onClick={() => {
                    setPrintMode("student")
                    setPrintModalOpen(true)
                  }}
                  className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl border border-blue-200 bg-blue-50/70 hover:bg-blue-100/70 text-blue-800 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  title="Print clean question paper for students"
                >
                  <Printer className="w-3.5 h-3.5 text-blue-600" />
                  <span>Print for Aspirants</span>
                </button>

                <button
                  type="button"
                  disabled={generating}
                  onClick={() => {
                    setPrintMode("teacher")
                    setPrintModalOpen(true)
                  }}
                  className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/70 text-emerald-800 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  title="Print complete solutions and answer key for teachers"
                >
                  <FileText className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Print Teacher Solutions</span>
                </button>
              </div>
            </div>
          )}

          {/* Question List Workspace */}
          <div className="rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-7 shadow-xs space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-bold text-[#324158]">
                  Generated Question Paper ({questions.length} Questions • {totalQuestionMarks} Marks)
                </h2>
                <p className="text-xs text-slate-500">
                  Review questions by topic and format, edit marks, or add Lab Coding challenges anytime.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {questions.length === 0 && (
                  <button
                    type="button"
                    disabled={quotaBlocked || generating}
                    onClick={() => handleOpenCodingStudio(null)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#324158] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#253244] cursor-pointer disabled:opacity-50"
                  >
                    <Code2 className="h-3.5 w-3.5" />
                    <span>Open Coding Studio</span>
                  </button>
                )}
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
            </div>

            {/* Format Filter Pills */}
            {questions.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {[
                  { key: "all", label: "All" },
                  { key: "mcq_single", label: "MCQ" },
                  { key: "mcq_multi", label: "Multi-Correct" },
                  { key: "coding_mcq", label: "Coding Output" },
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
                  const isCodingMcq = fmtKey === "coding_mcq"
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
                            className={`rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                              isDiagram
                                ? "bg-cyan-50 border-cyan-200 text-cyan-800"
                                : isCodingMcq
                                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                  : "bg-indigo-50 border-indigo-200 text-indigo-700"
                            }`}
                          >
                            {getFormatDisplayLabel(fmtKey)}
                          </span>
                          {isCodingMcq && q.codeLanguage && (
                            <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-300">
                              {getCodingOutputLanguageLabel(q.codeLanguage)}
                            </span>
                          )}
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
                          {q.type === "coding" && (
                            <button
                              type="button"
                              onClick={() => handleOpenCodingStudio(idx)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#324158] hover:bg-slate-100 cursor-pointer"
                              title="Edit in Coding Studio"
                            >
                              <Pencil className="h-3 w-3" />
                              <span>Edit in Studio</span>
                            </button>
                          )}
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

                      {q.codeSnippet && (
                        <div className="rounded-xl border border-slate-700 bg-[#131B2A] overflow-hidden">
                          {q.codeLanguage && (
                            <div className="px-3.5 py-1.5 border-b border-slate-700/80 bg-[#0e1522] text-[10px] font-mono uppercase tracking-wider text-slate-300">
                              {getCodingOutputLanguageLabel(q.codeLanguage)}
                            </div>
                          )}
                          <pre className="px-3.5 py-3 text-xs font-mono text-emerald-100 overflow-x-auto leading-relaxed">
                            {q.codeSnippet}
                          </pre>
                        </div>
                      )}

                      {q.type === "coding" && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-[#324158]">
                            {q.testCases?.length || 0} Test Case{(q.testCases?.length || 0) === 1 ? "" : "s"}
                          </span>
                          {(q.languages || ["Python", "JavaScript"]).map((lang) => (
                            <span
                              key={lang}
                              className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300"
                            >
                              {lang}
                            </span>
                          ))}
                        </div>
                      )}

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

        </div>
      )}

      {/* ─── STEP 4: EXAM DETAILS & OVERVIEW ─── */}
      {currentStep === 4 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          {/* Left Card: Exam Details */}
          <div className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-7 shadow-xs flex flex-col justify-between">
            <div>
              <div className="mb-5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  STEP 4 · EXAM DETAILS
                </p>
                <h2 className="mt-1 text-base sm:text-lg font-medium tracking-tight text-slate-900">
                  Exam Details
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure exam metadata, pass threshold, optional About summary, and student guidelines.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1.5">
                    Exam Title <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={`${resolvedSubject} — ${category} (${semester})`}
                    className="w-full px-3.5 py-2 text-xs font-normal rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-all placeholder:text-slate-400"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="departmental-details-subject" className="block text-[11px] font-medium text-slate-500 mb-1.5">
                      Subject / Course Name
                    </label>
                    <input
                      id="departmental-details-subject"
                      type="text"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder={resolvedSubject}
                      className="w-full px-3.5 py-2 text-xs font-normal rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-all placeholder:text-slate-400"
                    />
                  </div>
                  <div>
                    <label htmlFor="departmental-details-semester" className="block text-[11px] font-medium text-slate-500 mb-1.5">
                      Semester / Year
                    </label>
                    <select
                      id="departmental-details-semester"
                      value={semester}
                      onChange={(e) => setSemester(e.target.value)}
                      className="w-full px-3.5 py-2 text-xs font-normal rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-all cursor-pointer"
                    >
                      {["Sem I", "Sem II", "Sem III", "Sem IV", "Sem V", "Sem VI", "Sem VII", "Sem VIII", "FY", "SY", "TY", "Final Year"].map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1.5 truncate">
                      Duration (minutes) <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={300}
                      value={duration}
                      onChange={(e) => {
                        const durationMinutes = Math.max(5, Number(e.target.value) || 5)
                        setDuration(durationMinutes)
                        syncEndSchedule(startDate, startTime, durationMinutes)
                      }}
                      className="w-full px-3.5 py-2 text-xs font-normal rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1.5 truncate flex items-center justify-between">
                      <span>Total Marks</span>
                      <span className="text-[10px] text-slate-400 font-normal flex items-center gap-1">
                        <Lock size={10} className="text-slate-400" /> Auto
                      </span>
                    </label>
                    <input
                      type="number"
                      disabled
                      readOnly
                      value={resolvedMarksSummary.totalMarks}
                      title="Calculated automatically from the question paper."
                      className="w-full px-3.5 py-2 text-xs font-bold rounded-xl border border-slate-200 bg-slate-100/80 text-slate-700 cursor-not-allowed select-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1.5 truncate flex items-center justify-between gap-1">
                      <span>Passing % <span className="text-red-500">*</span></span>
                      <span className="text-[10px] font-semibold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded-md">
                        {resolvedMarksSummary.passMarks}m pass
                      </span>
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={passingPercentage}
                      onChange={(e) => setPassingPercentage(Math.min(100, Math.max(1, Number(e.target.value) || 1)))}
                      className="w-full px-3.5 py-2 text-xs font-normal rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-all"
                    />
                  </div>
                </div>

                <ExamAboutField value={aboutExam} onChange={setAboutExam} />

                <div className="pt-1">
                  <h3 className="text-sm font-semibold text-slate-800">Instructions</h3>
                  <p className="text-xs text-slate-500 mb-2">
                    Important guidelines shown to students before starting the test.
                  </p>
                  <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 space-y-2">
                    {instructionsList.map((inst, idx) => (
                      <div key={idx} className="flex items-start gap-2.5 group">
                        <span className="text-xs sm:text-sm font-normal text-slate-500 shrink-0 mt-0.5">
                          {idx + 1}.
                        </span>
                        <input
                          type="text"
                          value={inst}
                          onChange={(e) => {
                            const next = [...instructionsList]
                            next[idx] = e.target.value
                            setInstructionsList(next)
                          }}
                          className="w-full bg-transparent border-0 border-b border-transparent hover:border-slate-200 focus:border-slate-400 px-1 py-0.5 text-xs sm:text-sm font-normal text-slate-700 focus:outline-none transition-colors"
                        />
                        {instructionsList.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setInstructionsList((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-slate-400 hover:text-rose-600 p-0.5 transition-colors sm:opacity-0 sm:group-hover:opacity-100 cursor-pointer shrink-0"
                            title="Remove instruction"
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => setInstructionsList((prev) => [...prev, "Carry your student ID card."])}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 pt-1 cursor-pointer"
                    >
                      <Plus size={14} />
                      <span>Add Instruction</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Card: Exam Overview (Matches Entrance Exam) */}
          <div className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-7 shadow-xs flex flex-col justify-between">
            <div>
              <div className="mb-5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  PAPER OVERVIEW
                </p>
                <h2 className="mt-1 text-base sm:text-lg font-medium tracking-tight text-slate-900">
                  Exam Overview
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Live summary of your departmental examination configuration.
                </p>
              </div>

              <div className="space-y-2.5 sm:space-y-3">
                {[
                  ["Assessment Category", category],
                  ["Subject / Course", resolvedSubject],
                  ["Semester / Year", semester],
                  ["Difficulty Level", difficulty.toUpperCase()],
                  [
                    "Topics Covered",
                    validTopicRows.length > 0
                      ? validTopicRows.map((t) => `${t.topic} (${t.count})`).join(", ")
                      : pdfFileName || "Course Syllabus",
                  ],
                  ["Pass Cutoff", `${resolvedMarksSummary.passMarks} Marks (${resolvedMarksSummary.passingPercentage}%)`],
                  [
                    "Negative Marking",
                    negativeMarkingEnabled ? `Yes (-${negativeMarkPenalty} per wrong objective)` : "None",
                  ],
                ].map(([k, v], idx, arr) => (
                  <div
                    key={k}
                    className={`flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 sm:gap-4 py-1.5 ${
                      idx < arr.length - 1 ? "border-b border-slate-100/80" : ""
                    }`}
                  >
                    <span className="text-xs font-normal text-slate-500 w-auto sm:w-36 shrink-0">{k}</span>
                    <span className="text-xs font-medium text-slate-800 text-left sm:text-right break-words">
                      {v}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-4 mt-6">
              {/* Bottom Summary Stats Strip (Matches Entrance Exam) */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 sm:p-5 grid grid-cols-3 divide-x divide-slate-200">
                <div className="text-center px-1 sm:px-2">
                  <p className="text-[10px] sm:text-[11px] font-normal text-slate-500 mb-0.5">Duration</p>
                  <p className="text-sm sm:text-base font-medium text-slate-800">
                    {duration} <span className="text-[10px] sm:text-xs font-normal text-slate-500">min</span>
                  </p>
                </div>
                <div className="text-center px-1 sm:px-2">
                  <p className="text-[10px] sm:text-[11px] font-normal text-slate-500 mb-0.5">Total Questions</p>
                  <p className="text-sm sm:text-base font-medium text-slate-800">{questions.length}</p>
                </div>
                <div className="text-center px-1 sm:px-2">
                  <p className="text-[10px] sm:text-[11px] font-normal text-slate-500 mb-0.5">Total Marks</p>
                  <p className="text-sm sm:text-base font-medium text-slate-800">{resolvedMarksSummary.totalMarks}</p>
                </div>
              </div>

              <div className="rounded-2xl border border-[#324158]/25 bg-[#eaf0f8] p-3.5 text-xs text-[#324158] flex items-start gap-2.5">
                <BookOpen className="h-4 w-4 text-[#324158] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Departmental Scope Ready</p>
                  <p className="mt-0.5 text-[11px] text-[#324158]/85">
                    Scoped automatically to {departmentName || "your Department"} and ready for department students on launch.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── STEP 5: SETTINGS (SCHEDULE & EVALUATION & PROCTORING) ─── */}
      {currentStep === 5 && (() => {
        const startDt = startDate ? getExamStartDateTime({ startDate, startTime }) : null
        const endDt = endDate ? getExamEndDateTime({ endDate, endTime }) : null
        const isInvalidWindow = Boolean(startDt && endDt && endDt.getTime() <= startDt.getTime())

        return (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch animate-in fade-in duration-200">
            {/* Left Card: Exam Schedule */}
            <div className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-8 shadow-xs relative overflow-hidden flex flex-col justify-between">
              {/* Subtle decorative background wave in top right */}
              <div className="absolute top-0 right-0 w-48 h-32 bg-gradient-to-bl from-blue-50/70 to-transparent rounded-bl-full pointer-events-none" />

              <div>
                <div className="mb-5 relative z-10">
                  <h2 className="text-base sm:text-lg font-medium tracking-tight text-slate-900">
                    Exam Schedule
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Set the exam start and end date with time.
                  </p>
                </div>

                <div className="space-y-6 relative z-10">
                  {/* ── Start Date & Time ── */}
                  <div>
                    <div className="flex items-center gap-2 mb-3">
                      <span className="w-1.5 h-4.5 bg-[#324158] rounded-full inline-block" />
                      <h3 className="text-sm font-semibold text-slate-800 tracking-tight">
                        Start Date &amp; Time
                      </h3>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                      {/* Interactive Active Date Picker */}
                      <div
                        onClick={() => openDatePicker(startDateInputRef)}
                        className="relative flex-1 min-w-[140px] cursor-pointer group"
                      >
                        <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:border-[#324158]/50 group-hover:bg-slate-50/80 transition-all shadow-2xs">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Calendar className="w-4 h-4 text-[#324158] shrink-0" />
                            <span className="text-xs sm:text-sm font-medium text-slate-800 truncate">
                              {formatDateDisplay(startDate)}
                            </span>
                          </div>
                          <span className="text-[10px] font-medium text-[#324158] bg-[#eaf0f8] px-2 py-0.5 rounded-md border border-[#324158]/20 shrink-0">
                            Select Date
                          </span>
                        </div>
                        <input
                          ref={startDateInputRef}
                          type="date"
                          value={startDate}
                          onChange={(e) => {
                            const date = e.target.value
                            setStartDate(date)
                            syncEndSchedule(date, startTime, duration)
                          }}
                          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                        />
                      </div>

                      {/* Time Controls Group */}
                      <div className="flex items-center gap-2 w-full sm:w-auto">
                        <div className="relative flex-1 sm:w-20 sm:flex-none">
                          <select
                            value={startHour}
                            onChange={(e) => {
                              const hour = e.target.value
                              setStartHour(hour)
                              syncEndSchedule(startDate, to24HourTime(hour, startMinute, startPeriod), duration)
                            }}
                            className="w-full appearance-none px-3.5 py-2.5 text-xs sm:text-sm font-normal rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-all cursor-pointer pr-7 shadow-2xs"
                          >
                            {["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"].map((h) => (
                              <option key={h} value={h}>
                                {h}
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>

                        <div className="relative flex-1 sm:w-20 sm:flex-none">
                          <select
                            value={startMinute}
                            onChange={(e) => {
                              const minute = e.target.value
                              setStartMinute(minute)
                              syncEndSchedule(startDate, to24HourTime(startHour, minute, startPeriod), duration)
                            }}
                            className="w-full appearance-none px-3.5 py-2.5 text-xs sm:text-sm font-normal rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-all cursor-pointer pr-7 shadow-2xs"
                          >
                            {getMinuteOptions(startMinute).map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>

                        <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50/70 p-1 shadow-2xs shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setStartPeriod("AM")
                              syncEndSchedule(startDate, to24HourTime(startHour, startMinute, "AM"), duration)
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                              startPeriod === "AM"
                                ? "bg-[#324158] text-white shadow-2xs"
                                : "text-slate-500 hover:text-slate-800"
                            }`}
                          >
                            AM
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setStartPeriod("PM")
                              syncEndSchedule(startDate, to24HourTime(startHour, startMinute, "PM"), duration)
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                              startPeriod === "PM"
                                ? "bg-[#324158] text-white shadow-2xs"
                                : "text-slate-500 hover:text-slate-800"
                            }`}
                          >
                            PM
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* ── End Date & Time ── */}
                  <div>
                    <div className="flex items-center gap-2 mb-3">
                      <span className="w-1.5 h-4.5 bg-[#324158] rounded-full inline-block" />
                      <h3 className="text-sm font-semibold text-slate-800 tracking-tight">
                        End Date &amp; Time
                      </h3>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                      {/* Interactive Active Date Picker */}
                      <div
                        onClick={() => openDatePicker(endDateInputRef)}
                        className="relative flex-1 min-w-[140px] cursor-pointer group"
                      >
                        <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:border-[#324158]/50 group-hover:bg-slate-50/80 transition-all shadow-2xs">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Calendar className="w-4 h-4 text-[#324158] shrink-0" />
                            <span className="text-xs sm:text-sm font-medium text-slate-800 truncate">
                              {formatDateDisplay(endDate)}
                            </span>
                          </div>
                          <span className="text-[10px] font-medium text-[#324158] bg-[#eaf0f8] px-2 py-0.5 rounded-md border border-[#324158]/20 shrink-0">
                            Select Date
                          </span>
                        </div>
                        <input
                          ref={endDateInputRef}
                          type="date"
                          value={endDate}
                          onChange={(e) => setEndDate(e.target.value)}
                          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                        />
                      </div>

                      {/* Time Controls Group */}
                      <div className="flex items-center gap-2 w-full sm:w-auto">
                        <div className="relative flex-1 sm:w-20 sm:flex-none">
                          <select
                            value={endHour}
                            onChange={(e) => setEndHour(e.target.value)}
                            className="w-full appearance-none px-3.5 py-2.5 text-xs sm:text-sm font-normal rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-all cursor-pointer pr-7 shadow-2xs"
                          >
                            {["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"].map((h) => (
                              <option key={h} value={h}>
                                {h}
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>

                        <div className="relative flex-1 sm:w-20 sm:flex-none">
                          <select
                            value={endMinute}
                            onChange={(e) => setEndMinute(e.target.value)}
                            className="w-full appearance-none px-3.5 py-2.5 text-xs sm:text-sm font-normal rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-all cursor-pointer pr-7 shadow-2xs"
                          >
                            {getMinuteOptions(endMinute).map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>

                        <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50/70 p-1 shadow-2xs shrink-0">
                          <button
                            type="button"
                            onClick={() => setEndPeriod("AM")}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                              endPeriod === "AM"
                                ? "bg-[#324158] text-white shadow-2xs"
                                : "text-slate-500 hover:text-slate-800"
                            }`}
                          >
                            AM
                          </button>
                          <button
                            type="button"
                            onClick={() => setEndPeriod("PM")}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                              endPeriod === "PM"
                                ? "bg-[#324158] text-white shadow-2xs"
                                : "text-slate-500 hover:text-slate-800"
                            }`}
                          >
                            PM
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {isInvalidWindow && (
                    <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs sm:text-sm text-red-600 font-medium flex items-center gap-2">
                      <AlertCircle size={16} className="shrink-0" />
                      <span>End Date &amp; Time must be after Start Date &amp; Time!</span>
                    </div>
                  )}

                  {startDt && endDt && !isInvalidWindow && (
                    <div className="p-3.5 bg-[#eaf0f8] border border-[#324158]/25 rounded-xl text-xs sm:text-sm text-[#324158] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 shadow-2xs">
                      <div className="flex items-center gap-2.5">
                        <Clock size={16} className="text-[#324158] shrink-0" />
                        <span className="leading-snug">
                          <strong className="font-semibold text-[#324158]">Active Exam Window: </strong>
                          {formatScheduleDateTime(startDt)} → {formatScheduleDateTime(endDt)}
                        </span>
                      </div>
                      <span className="text-[10px] font-bold uppercase tracking-wider bg-[#324158] text-white px-2.5 py-0.5 rounded-full shrink-0 self-start sm:self-auto">
                        Strict Timed Access
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Right Card: Evaluation Options & Proctoring Security */}
            <div className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-8 shadow-xs flex flex-col justify-between">
              <div>
                {/* ── Evaluation Options ── */}
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <span className="w-1.5 h-4.5 bg-[#1E293B] rounded-full inline-block" />
                    <h3 className="text-sm font-semibold text-slate-800 tracking-tight">
                      Evaluation Options
                    </h3>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {[
                      {
                        label: "Randomize Questions",
                        checked: randomizeQuestions,
                        toggle: setRandomizeQuestions,
                      },
                      {
                        label: "Show Results Immediately",
                        checked: showResults,
                        toggle: setShowResults,
                      },
                      {
                        label: "Allow Review",
                        checked: allowReview,
                        toggle: setAllowReview,
                      },
                    ].map((opt) => (
                      <div key={opt.label} className="flex items-center justify-between py-2.5">
                        <span className="text-xs font-normal text-slate-700">{opt.label}</span>
                        <button
                          type="button"
                          onClick={() => opt.toggle(!opt.checked)}
                          className={`w-11 h-6 flex items-center rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                            opt.checked ? "bg-[#1E293B]" : "bg-slate-200"
                          }`}
                        >
                          <div
                            className={`bg-white w-5 h-5 rounded-full shadow-sm transform transition-transform ${
                              opt.checked ? "translate-x-5" : "translate-x-0"
                            }`}
                          />
                        </button>
                      </div>
                    ))}

                    <div className="flex items-center justify-between py-2.5">
                      <div className="flex items-center gap-2">
                        <Calculator className="w-4 h-4 text-[#324158]" />
                        <div>
                          <span className="text-xs font-normal text-slate-700 block">
                            Enable Student Calculator
                          </span>
                          <span className="text-[10px] text-slate-400 block">
                            Allow on-screen scientific calculator during exam
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAllowCalculator((prev) => !prev)}
                        className={`w-11 h-6 flex items-center rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                          allowCalculator ? "bg-[#1E293B]" : "bg-slate-200"
                        }`}
                      >
                        <div
                          className={`bg-white w-5 h-5 rounded-full shadow-sm transform transition-transform ${
                            allowCalculator ? "translate-x-5" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </div>

                {/* ── Proctoring Security ── */}
                <div className="mt-5">
                  <div className="flex items-center gap-2 mb-3">
                    <span className="w-1.5 h-4.5 bg-[#1E293B] rounded-full inline-block" />
                    <h3 className="text-sm font-semibold text-slate-800 tracking-tight">
                      Proctoring Security
                    </h3>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {[
                      { label: "Face Detection", checked: faceDetection, toggle: setFaceDetection, disabled: false },
                      { label: "Tab-Switch Prevention", checked: tabSwitch, toggle: setTabSwitch, disabled: false },
                      { label: "Enforce Fullscreen", checked: fullscreen, toggle: setFullscreen, disabled: false },
                      { label: "AI Status Analysis", checked: canUseAiProctoring && aiProctoring, toggle: setAiProctoring, disabled: !canUseAiProctoring },
                    ].map((ctrl) => (
                      <div key={ctrl.label} className="flex items-center justify-between py-2.5">
                        <span className={`text-xs font-normal ${ctrl.disabled ? "text-slate-400" : "text-slate-700"}`}>
                          {ctrl.label}
                        </span>
                        <button
                          type="button"
                          disabled={ctrl.disabled}
                          onClick={() => !ctrl.disabled && ctrl.toggle(!ctrl.checked)}
                          className={`w-11 h-6 flex items-center rounded-full p-0.5 transition-colors shrink-0 ${
                            ctrl.disabled ? "opacity-50 cursor-not-allowed bg-slate-200" : ctrl.checked ? "bg-[#1E293B] cursor-pointer" : "bg-slate-200 cursor-pointer"
                          }`}
                        >
                          <div
                            className={`bg-white w-5 h-5 rounded-full shadow-sm transform transition-transform ${
                              ctrl.checked ? "translate-x-5" : "translate-x-0"
                            }`}
                          />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Pro-Tip Note Callout */}
              <div className="mt-6 rounded-2xl bg-[#eaf0f8] border border-[#324158]/25 p-3.5 sm:p-4 flex items-center gap-2.5 text-xs text-[#324158]">
                <Info className="w-4 h-4 text-[#324158] shrink-0" />
                <span className="leading-relaxed">
                  <strong className="font-medium text-[#324158]">Pro-Tip:</strong> Face Detection &amp; AI Status Analysis require students to have a working webcam.
                </span>
              </div>
            </div>
          </div>
        )
      })()}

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
                {resolvedSubject} • {category} ({semester})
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
                {startDate ? formatScheduleDateTime(getExamStartDateTime({ startDate, startTime })) : "Immediate on Publish"}
              </p>
              <p className="text-xs text-slate-500">
                {[faceDetection && "Face", tabSwitch && "Tab Guard", fullscreen && "Fullscreen", allowCalculator && "Calculator"]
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

        {/* ─── Unified Bottom Navigation Bar (Steps 1–5, Matches Entrance Exam) ─── */}
        {currentStep < 6 && (
          <div
            className={
              currentStep === 3 && questions.length > 0
                ? "fixed bottom-0 left-0 lg:left-[272px] right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_25px_rgba(0,0,0,0.08)] py-3 px-4 sm:px-8 transition-all"
                : "mt-6 sm:mt-8 flex items-center justify-between gap-3 pt-2"
            }
          >
            <div className="mx-auto max-w-[1400px] flex items-center justify-between gap-2 sm:gap-3 w-full">
              <button
                type="button"
                disabled={generating}
                onClick={() => {
                  if (currentStep > 1) {
                    setCurrentStep((step) => step - 1)
                    window.scrollTo({ top: 0, behavior: "smooth" })
                  } else {
                    router.push("/admin/exams")
                  }
                }}
                className="px-4 sm:px-6 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 font-medium text-xs sm:text-sm hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer shrink-0 flex items-center gap-1.5 disabled:opacity-50"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>

              {currentStep === 1 && (
                <div className="flex items-center gap-2.5">
                  {questions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleStepNavigation(3)}
                      className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-medium text-xs sm:text-sm hidden sm:inline-flex items-center gap-2 shadow-2xs transition-all cursor-pointer"
                    >
                      <span>Skip to Questions ({questions.length})</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleStepNavigation(2)}
                    style={{ backgroundColor: themeColor }}
                    className="px-4 sm:px-6 py-2.5 rounded-xl text-white font-semibold text-xs sm:text-sm flex items-center gap-2 shadow-sm hover:opacity-95 transition-all cursor-pointer"
                  >
                    <span>Next: Content &amp; Blueprint</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )}

              {currentStep === 2 && (
                <div className="flex items-center gap-2 flex-wrap justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      questions.length > 0 ? handleStepNavigation(3) : handleOpenCodingStudio(null)
                    }
                    className="px-3.5 sm:px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#324158] font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer"
                  >
                    {questions.length === 0 && <Code2 className="w-4 h-4 text-[#324158]" />}
                    <span>
                      {questions.length > 0 ? `View Questions (${questions.length})` : "Open Coding Studio"}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={generating || quotaBlocked || !isStep2Valid}
                    onClick={handleGenerateQuestions}
                    title={!isStep2Valid ? step2ValidationErrors[0] : "Generate departmental questions"}
                    style={{ backgroundColor: themeColor }}
                    className="px-4 sm:px-6 py-2.5 rounded-xl text-white font-semibold text-xs sm:text-sm inline-flex items-center gap-2 shadow-sm hover:opacity-95 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Generate Questions ({totalTopicQuestions || activeFormatTotal || 0})</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )}

              {currentStep === 3 && (
                <div className="flex items-center gap-2 sm:gap-3 justify-end">
                  {questions.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setPrintMode("student")
                          setPrintModalOpen(true)
                        }}
                        disabled={generating}
                        className="hidden lg:inline-flex px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-medium text-xs sm:text-sm items-center gap-1.5 shadow-xs transition-all cursor-pointer disabled:opacity-40"
                        title="Print question paper for students (Without Solutions)"
                      >
                        <Printer className="w-4 h-4 text-blue-600 shrink-0" />
                        <span>Print Aspirant Copy</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setPrintMode("teacher")
                          setPrintModalOpen(true)
                        }}
                        disabled={generating}
                        className="hidden lg:inline-flex px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-medium text-xs sm:text-sm items-center gap-1.5 shadow-xs transition-all cursor-pointer disabled:opacity-40"
                        title="Print question paper with answers and explanations"
                      >
                        <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>Print Teacher Copy</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    disabled={generating || questions.length === 0}
                    onClick={() => handleStepNavigation(4)}
                    style={{ backgroundColor: themeColor }}
                    className="px-4 sm:px-7 py-2.5 rounded-xl text-white font-semibold text-xs sm:text-sm flex items-center gap-2 shadow-md transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-95 shrink-0"
                  >
                    <span>Next: Exam Details ({questions.length})</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )}

              {currentStep === 4 && (
                <button
                  type="button"
                  onClick={() => handleStepNavigation(5)}
                  style={{ backgroundColor: themeColor }}
                  className="px-4 sm:px-6 py-2.5 rounded-xl text-white font-semibold text-xs sm:text-sm inline-flex items-center gap-2 shadow-sm hover:opacity-95 cursor-pointer"
                >
                  <span>Next: Exam Settings</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              {currentStep === 5 && (
                <button
                  type="button"
                  onClick={() => handleStepNavigation(6)}
                  style={{ backgroundColor: themeColor }}
                  className="px-4 sm:px-6 py-2.5 rounded-xl text-white font-semibold text-xs sm:text-sm inline-flex items-center gap-2 shadow-sm hover:opacity-95 cursor-pointer"
                >
                  <span>Next: Publish</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Print Preview Modal (Aspirant & Teacher Copy) */}
      <PrintableExamPaper
        isOpen={printModalOpen}
        onClose={() => setPrintModalOpen(false)}
        questions={printableQuestions}
        examTitle={title.trim() || `${resolvedSubject} — ${category} (${semester})`}
        subject={resolvedSubject}
        examTarget={category}
        grade={semester}
        durationMinutes={duration}
        defaultMode={printMode}
        instituteName={instituteName || departmentName}
      />

      {/* Full LeetCode-Style Coding Challenge Studio Modal */}
      {showCodingModal && (
        <CodingStudioModal
          initial={
            editingCodingIndex !== null && questions[editingCodingIndex]?.type === "coding"
              ? toStudioCodingQuestion(questions[editingCodingIndex], editingCodingIndex)
              : undefined
          }
          onClose={() => {
            setShowCodingModal(false)
            setEditingCodingIndex(null)
          }}
          onSave={(savedCodingQ) => {
            const converted = fromStudioCodingQuestion(savedCodingQ)
            if (editingCodingIndex !== null && editingCodingIndex >= 0) {
              setQuestions((prev) => {
                const next = [...prev]
                next[editingCodingIndex] = converted
                return next
              })
              toast.success("Coding challenge updated!")
            } else {
              setQuestions((prev) => [...prev, converted])
              if (!title.trim()) {
                setTitle(`${resolvedSubject} — ${category} (${semester})`)
              }
              toast.success("Coding challenge added!")
            }
            setShowCodingModal(false)
            setEditingCodingIndex(null)
          }}
        />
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
