"use client"

import { useState, useMemo, useRef, useEffect, KeyboardEvent, Suspense } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { getInstituteAccessCached } from "@/lib/clientAccessCache"
import {
  Search,
  ArrowRight,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Check,
  CheckCircle2,
  Sparkles,
  Layers,
  X,
  Zap,
  ChevronDown,
  ChevronUp,
  Plus,
  Edit2,
  Edit3,
  Trash2,
  Sliders,
  HelpCircle,
  FileText,
  AlertCircle,
  Clock,
  Award,
  Upload,
  FileCheck2,
  Target,
  ShieldCheck,
  Tag,
  Loader2,
  Filter,
  Printer,
  Calendar,
  Lock,
  RefreshCw,
  Info,
  Calculator,
} from "lucide-react"
import { MathRenderer } from "@/components/exam/MathRenderer"
import { QuestionDiagram } from "@/components/exam/QuestionDiagram"
const PrintableExamPaper = dynamic(
  () => import("@/components/admin/PrintableExamPaper").then((m) => m.PrintableExamPaper),
  { ssr: false }
)
import {
  QuestionBankQuestionEditorModal,
  normalizeQuestionBeforeSave,
  type BankQuestionRow,
} from "@/components/admin/QuestionBankQuestionEditorModal"
import { ExamAboutField } from "@/components/exam/ExamAboutField"
import { FlowStepper } from "@/components/ui/FlowStepper"
import { getCleanExamDescription } from "@/lib/attemptHelpers"
import {
  formatScheduleDateTime,
  getExamEndDateTime,
  getExamEndScheduleInputFromDuration,
  getExamStartDateTime,
} from "@/lib/examSchedule"
import { toast } from "sonner"
import { computeDifficultyCounts } from "@/lib/ai/promptBuilder"
import { partitionDifficultyAcrossBatches } from "@/lib/ai/examBlueprint"
import { normalizeFormatInput, normalizeStoredQuestion, toExamQuestionPayload } from "@/lib/ai/canonicalSchema"
import { QuestionDeduplicator } from "@/lib/ai/deduplication"
import {
  CUSTOM_SECTION_FORMAT_OPTIONS,
  computeTopicFormatMatrix,
  distributeTopicCountsEvenly,
  getFormatSectionTitle,
  groupQuestionsForPaper,
  orderQuestionsForPaper,
  pickNextDeficitCustomSectionCell,
  pickNextDeficitTopicFormat,
  planCustomSectionBatches,
  planTopicFormatBatches,
  resolveCustomFormatOption,
  resolveEffectiveTopicCounts,
  resolveQuestionTopicLabel,
  scaleDifficultyCountsToTotal,
  sliceDifficultyDeficit,
  sortQuestionsByTopics,
  type CustomSectionFormatOption,
  type CustomSectionPlan,
  type PaperLayoutMode,
} from "@/lib/otherExamTopics"

export interface ExamCategory {
  id: string
  number: string
  title: string
}

export const EXAM_CATEGORIES: ExamCategory[] = [
  { id: "engineering_tech", number: "01", title: "Engineering Entrance Exams" },
  { id: "medical_health", number: "02", title: "Medical & Health Entrance Exams" },
  { id: "mba_management", number: "03", title: "Management Entrance Exams" },
  { id: "law_entrance", number: "04", title: "Law Entrance Exams" },
  { id: "defence_uniformed", number: "05", title: "Defence Exams" },
  { id: "banking_finance", number: "06", title: "Banking & Financial Exams" },
  { id: "upsc", number: "07", title: "UPSC & Civil Services Exams" },
  { id: "mpsc_state_psc", number: "08", title: "MPSC & State PSC Exams" },
  { id: "ssc_railways", number: "09", title: "SSC & Central Govt. Exams" },
  { id: "teaching_eligibility", number: "10", title: "Teaching & Eligibility Exams" },
  { id: "scholarship", number: "11", title: "Scholarship Exams" },
  { id: "other_exams", number: "12", title: "Other Exams (All Competitive Exams)" },
]

// Exact Mapped Exams from Pages 1 to 7 of PDF
export const CATEGORY_EXAMS: Record<string, string[]> = {
  other_exams: [
    "NMMS (National Means-cum-Merit Scholarship)",
    "Maharashtra Scholarship Exam – Class 5",
    "Maharashtra Scholarship Exam – Class 8",
    "SOF IMO (International Mathematics Olympiad)",
    "SOF NSO (National Science Olympiad)",
    "Homi Bhabha Balvaidnyanik Competition",
    "SOF Olympiads – IEO / IGKO / NCO / ISSO",
    "SilverZone Olympiads",
    "NTSE (National Talent Search Examination)",
    "Unified Cyber Olympiad",
    "CUET UG",
    "CUET PG",
    "GATE",
    "IIT JAM",
    "All India Sainik School Entrance (AISSEE)",
    "Jawahar Navodaya Vidyalaya Selection Test (JNVST)",
    "State Level Talent Search Examination",
    "Other Competitive / Entrance Examinations",
  ],
  scholarship: [
    "NMMS (National Means-cum-Merit Scholarship)",
    "Maharashtra Scholarship Exam – Class 5",
    "Maharashtra Scholarship Exam – Class 8",
    "SOF IMO (International Mathematics Olympiad)",
    "SOF NSO (National Science Olympiad)",
    "Homi Bhabha Balvaidnyanik Competition",
    "SOF Olympiads – IMO / NSO / IEO / IGKO / NCO / ISSO",
    "SilverZone Olympiads",
    "Unified Cyber Olympiad",
    "NTSE (National Talent Search Examination)",
  ],
  upsc: [
    "Civil Services Examination – Prelims",
    "Civil Services Examination – Mains",
    "Indian Forest Service (IFoS)",
    "CDS (Combined Defence Services)",
    "NDA & NA (National Defence Academy)",
    "CAPF Assistant Commandant",
    "Engineering Services Examination (ESE)",
    "Combined Medical Services (CMS)",
    "Indian Economic Service / Indian Statistical Service",
    "Combined Geo-Scientist",
    "EPFO recruitment examinations",
  ],
  mpsc_state_psc: [
    "MPSC Rajyaseva – Prelims",
    "MPSC Rajyaseva – Mains",
    "MPSC Group B – PSI / STI / ASO",
    "MPSC Group C",
    "MPSC Forest Services",
    "MPSC Engineering Services",
    "MPSC Agriculture Services",
    "Maharashtra Civil Judge / JMFC",
    "Talathi recruitment",
    "Maharashtra Police Bharti",
    "Zilla Parishad recruitment",
    "Other State PSCs – UPPSC / BPSC / MPPSC / RPSC / GPSC / KPSC / TNPSC / OPSC / JPSC",
  ],
  banking_finance: [
    "IBPS PO",
    "IBPS Clerk / Customer Service Associate",
    "IBPS Specialist Officer",
    "IBPS RRB Officer Scale I",
    "IBPS RRB Office Assistant",
    "IBPS RRB Officer Scale II & III",
    "SBI PO",
    "SBI Clerk",
    "SBI Specialist Officer",
    "RBI Grade B",
    "RBI Assistant",
    "NABARD Grade A / B",
    "SEBI Grade A",
    "SIDBI Grade A / B",
    "ECGC PO",
    "LIC AAO / ADO",
    "NIACL Administrative Officer",
  ],
  ssc_railways: [
    "SSC CGL",
    "SSC CHSL",
    "SSC MTS",
    "SSC GD Constable",
    "SSC CPO",
    "SSC JE",
    "SSC Stenographer",
    "SSC Selection Post",
    "SSC JHT",
    "SSC ASO / departmental posts",
    "Delhi Police recruitment",
    "RRB NTPC",
    "RRB Group D",
    "RRB ALP",
    "RRB JE",
    "RRB Technician",
    "RPF recruitment",
  ],
  mba_management: [
    "CAT",
    "XAT",
    "SNAP",
    "NMAT",
    "CMAT",
    "MAT",
    "ATMA",
    "MAH MBA / MMS CET",
    "GMAT",
    "MICAT",
    "IBSAT",
    "JIPMAT",
    "IPMAT",
  ],
  medical_health: [
    "NEET PG",
    "INI-CET",
    "NEET MDS",
    "AIIMS B.Sc. Nursing",
    "AIIMS Paramedical",
    "AIAPGET",
    "Nursing CET",
    "Maharashtra B.Sc. Nursing CET",
    "FMGE",
    "NIPER JEE",
  ],
  engineering_tech: [
    "JEE Main – Paper 1 (B.E. / B.Tech)",
    "JEE Main – Paper 2A (B.Arch)",
    "JEE Main – Paper 2B (B.Planning)",
    "JEE Advanced",
    "BITSAT",
    "VITEEE",
    "SRMJEEE",
    "MET",
    "COMEDK UGET",
    "WBJEE",
    "KCET",
    "GUJCET",
    "AP EAPCET",
    "TS EAPCET",
    "NATA",
    "MHT-CET – PCM",
    "MHT-CET – PCB",
  ],
  law_entrance: [
    "CLAT – UG",
    "CLAT – PG",
    "AILET – UG",
    "AILET – PG",
    "MH CET Law – 5-Year LLB",
    "MH CET Law – 3-Year LLB",
    "SLAT",
    "LSAT-style practice tests",
  ],
  design_creative: [
    "NIFT Entrance Examination",
    "NID DAT",
    "UCEED",
    "CEED",
    "FDDI AIST",
    "AIEED",
    "MITID DAT",
  ],
  defence_uniformed: [
    "NDA & NA",
    "CDS",
    "AFCAT",
    "CAPF Assistant Commandant",
    "Indian Navy recruitment / INET-style practice",
    "Army Agniveer",
    "Navy Agniveer",
    "Air Force Agniveervayu",
    "Indian Coast Guard Navik",
    "Military Nursing Service",
  ],
  teaching_eligibility: [
    "CTET – Paper I",
    "CTET – Paper II",
    "MAHA TET",
    "UPTET",
    "REET",
    "HTET",
    "UGC NET",
    "CSIR NET",
    "MH SET",
    "KVS recruitment",
    "NVS recruitment",
  ],
  university_professional: [
    "CUET UG",
    "CUET PG",
    "ICAR-related entrance examinations",
    "GPAT",
    "GATE",
    "IIT JAM",
    "ISI Admission Test",
    "CMI Entrance Examination",
    "NCHM JEE",
    "NCET",
    "Other university-specific / professional entrance examinations",
  ],
}

// 12 Standard Question Formats from Page 8 of PDF
export interface BlueprintFormatRow {
  id: string
  name: string
  checked: boolean
  count: number
  marks: number
}

const DEFAULT_BLUEPRINT_FORMATS: BlueprintFormatRow[] = [
  { id: "mcq", name: "MCQ – Single Correct", checked: true, count: 20, marks: 4 },
  { id: "mcq_multi", name: "MCQ – Multiple Correct", checked: false, count: 5, marks: 4 },
  { id: "assertion", name: "Assertion & Reason", checked: true, count: 5, marks: 4 },
  { id: "diagram", name: "Image-based / Diagram / Visual", checked: false, count: 5, marks: 4 },
  { id: "true_false", name: "True / False", checked: false, count: 5, marks: 2 },
  { id: "fib", name: "Fill in the Blanks", checked: false, count: 5, marks: 2 },
  { id: "descriptive", name: "Long Answer / Descriptive", checked: false, count: 2, marks: 5 },
]

export interface GeneratedQuestionItem {
  id: string
  type: "mcq" | "mcq_multi" | "assertion" | "truefalse" | "descriptive" | "fillblanks" | "diagram"
  questionFormat?: string
  questionText: string
  questionImage?: string
  difficulty: "easy" | "medium" | "hard"
  marks: number
  negativeMark: number
  options: string[]
  optionImages?: string[]
  blanks?: Array<{
    id: number
    label?: string
    answer: string
    alsoAccept?: string[]
    caseInsensitive?: boolean
  }>
  correctAnswer: string | string[]
  explanation: string
  chapter: string
  topic?: string
  subject?: string
  grade?: string
  sectionId?: string
  sectionName?: string
  customFormatKey?: string
  customFormatLabel?: string
  isPYQ?: boolean
  pyqYear?: number | null
  pyqReference?: string
}

function parseAssertionReason(text: string): { assertion: string; reason: string } | null {
  if (!text) return null
  const match = text.match(/(?:Assertion\s*\(?A\)?\s*[:\-–]\s*)([\s\S]+?)(?=(?:Reason\s*\(?R\)?\s*[:\-–]\s*)|$)/i)
  const matchR = text.match(/(?:Reason\s*\(?R\)?\s*[:\-–]\s*)([\s\S]+)$/i)
  if (match && matchR) {
    return {
      assertion: match[1].trim(),
      reason: matchR[1].trim(),
    }
  }
  return null
}

function OtherExamsContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const editExamId = searchParams.get("edit")
  const [editingExamId, setEditingExamId] = useState<string | null>(editExamId)
  const [hasRegeneratedQuestions, setHasRegeneratedQuestions] = useState(false)
  const activeEditRegenBatchRef = useRef<string | null>(null)
  const [isLoadingExistingExam, setIsLoadingExistingExam] = useState(false)
  const [hasOtherExamsAccess, setHasOtherExamsAccess] = useState<boolean | null>(null)
  const [isExamQuotaReached, setIsExamQuotaReached] = useState(false)
  const [maxExams, setMaxExams] = useState(20)
  const [examCount, setExamCount] = useState(0)
  const [coachingName, setCoachingName] = useState("")
  const [currentStep, setCurrentStep] = useState(1)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    getInstituteAccessCached()
      .then((data) => {
        if (!data) return
        if (data.hasOtherExamsAccess !== undefined) {
          setHasOtherExamsAccess(data.hasOtherExamsAccess !== false)
        } else {
          setHasOtherExamsAccess(true)
        }
        setIsExamQuotaReached(Boolean(data.isExamQuotaReached))
        if (data.maxExams !== undefined) setMaxExams(Number(data.maxExams))
        if (data.examCount !== undefined) setExamCount(Number(data.examCount))
        if (typeof data.instituteName === "string" && data.instituteName.trim()) {
          setCoachingName(data.instituteName.trim())
        }
      })
      .catch(() => {
        setHasOtherExamsAccess(true)
        setIsExamQuotaReached(false)
      })
  }, [])

  // Step 1: Category
  const [selectedCategory, setSelectedCategory] = useState<string>("other_exams")
  const [searchQuery, setSearchQuery] = useState("")

  // Step 2: Exam & Stage
  const [selectedExam, setSelectedExam] = useState<string>("")
  const [examDropdownOpen, setExamDropdownOpen] = useState(false)
  const [examSearchQuery, setExamSearchQuery] = useState("")
  const [isCustomExam, setIsCustomExam] = useState(false)
  const [customExamInput, setCustomExamInput] = useState("")
  const [selectedStage, setSelectedStage] = useState<string>("Prelims / Stage 1")
  const dropdownRef = useRef<HTMLDivElement>(null)

  // Step 3: Content & Blueprint (Page 8 of PDF)
  const [selectedTopics, setSelectedTopics] = useState<string[]>([])
  const [topicCounts, setTopicCounts] = useState<Record<string, number>>({})
  const [topicCountDrafts, setTopicCountDrafts] = useState<Record<string, string>>({})
  const [hasCustomTopicCounts, setHasCustomTopicCounts] = useState(false)
  const [manualTopicInput, setManualTopicInput] = useState("")
  const [uploadedSyllabusText, setUploadedSyllabusText] = useState("")
  const [uploadedPdf, setUploadedPdf] = useState<{ name: string; size: number } | null>(null)
  const [isUploadingPdf, setIsUploadingPdf] = useState(false)
  const pdfInputRef = useRef<HTMLInputElement>(null)

  const [blueprintFormats, setBlueprintFormats] = useState<BlueprintFormatRow[]>(DEFAULT_BLUEPRINT_FORMATS)
  const [blueprintMode, setBlueprintMode] = useState<"standard" | "custom_sections">("standard")
  const [customSections, setCustomSections] = useState<CustomSectionPlan[]>([
    { id: "sec_1", name: "Section A", rows: [] },
  ])
  const [paperLayoutMode, setPaperLayoutMode] = useState<PaperLayoutMode>("by_format")
  const [negativeMarkingEnabled, setNegativeMarkingEnabled] = useState(false)
  const [negativeMarkPenalty, setNegativeMarkPenalty] = useState(1)
  const [difficultyRatio, setDifficultyRatio] = useState<"mixed" | "easy" | "medium" | "hard" | "custom">("mixed")
  const [customDifficultyCounts, setCustomDifficultyCounts] = useState<{ easy: number; medium: number; hard: number }>(
    () => computeDifficultyCounts(25, "mixed")
  )
  const [difficultyDrafts, setDifficultyDrafts] = useState<Partial<Record<"easy" | "medium" | "hard", string>>>({})
  const [examDuration, setExamDuration] = useState<number>(60)

  // Step 4: Questions & Generation States
  const [isGenerating, setIsGenerating] = useState(false)
  const [generationStep, setGenerationStep] = useState(0)
  const [generatedQuestions, setGeneratedQuestions] = useState<GeneratedQuestionItem[]>([])
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<Set<string>>(new Set())
  const [expandedSolutions, setExpandedSolutions] = useState<Set<string>>(new Set())
  const [formatFilter, setFormatFilter] = useState<string>("all")
  const [topicFilter, setTopicFilter] = useState<string>("all")
  const [editingQuestion, setEditingQuestion] = useState<BankQuestionRow | null>(null)
  const [isGeneratingMissing, setIsGeneratingMissing] = useState(false)

  // Print Preview
  const [printDropdownOpen, setPrintDropdownOpen] = useState(false)
  const [printMode, setPrintMode] = useState<"student" | "teacher">("student")
  const [showPrintModal, setShowPrintModal] = useState(false)

  // Step 5: Exam Details
  const [examTitle, setExamTitle] = useState("")
  const [examAbout, setExamAbout] = useState("")
  const [passMarks, setPassMarks] = useState<number>(0)
  const [examTotalMarks, setExamTotalMarks] = useState<number>(0)
  const [questionsPerMinute, setQuestionsPerMinute] = useState("")
  const [instructionsList, setInstructionsList] = useState<string[]>([
    "Read all questions carefully before answering.",
    "Do not switch tabs or exit the exam screen during the test.",
    "Ensure you have completed all required questions before finishing the exam.",
  ])

  // Step 6: Settings & Proctoring
  const [startDate, setStartDate] = useState<string>(() => {
    const d = new Date()
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, "0")
    const day = String(d.getDate()).padStart(2, "0")
    return `${y}-${m}-${day}`
  })
  const [startHour, setStartHour] = useState<string>(() => {
    const d = new Date()
    let h = d.getHours() % 12
    if (h === 0) h = 12
    return String(h).padStart(2, "0")
  })
  const [startMinute, setStartMinute] = useState<string>(() => {
    const d = new Date()
    const min = Math.floor(d.getMinutes() / 5) * 5
    return String(min).padStart(2, "0")
  })
  const [startPeriod, setStartPeriod] = useState<"AM" | "PM">(() => {
    return new Date().getHours() >= 12 ? "PM" : "AM"
  })
  const [endDate, setEndDate] = useState<string>(() => {
    const d = new Date()
    d.setDate(d.getDate() + 7)
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, "0")
    const day = String(d.getDate()).padStart(2, "0")
    return `${y}-${m}-${day}`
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

  // Evaluation Options
  const [evalSettings, setEvalSettings] = useState({
    randomizeQuestions: true,
    showResultsImmediately: false,
    allowReview: false,
    enableNegativeMarking: false,
    allowCalculator: false,
  })

  // Proctoring Security
  const [proctoringSettings, setProctoringSettings] = useState({
    faceDetection: false,
    tabSwitchPrevention: true,
    enforceFullscreen: false,
    aiStatusAnalysis: false,
    maxWarnings: 3,
  })

  const formatDateDisplay = (dateStr: string) => {
    try {
      const [y, m, d] = dateStr.split("-").map(Number)
      if (!y || !m || !d) return dateStr
      const date = new Date(y, m - 1, d)
      return date.toLocaleDateString("en-US", {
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
    if (isNaN(h)) h = 10
    if (period === "PM" && h < 12) h += 12
    if (period === "AM" && h === 12) h = 0
    const m = minStr ? minStr.padStart(2, "0") : "00"
    return `${String(h).padStart(2, "0")}:${m}`
  }

  const startTime = to24HourTime(startHour, startMinute, startPeriod)

  useEffect(() => {
    const endSchedule = getExamEndScheduleInputFromDuration(
      { startDate, startTime },
      examDuration,
    )
    if (!endSchedule) return

    setEndDate(endSchedule.endDate)
    const [hour, minute] = endSchedule.endTime.split(":").map(Number)
    setEndHour(String(hour % 12 || 12).padStart(2, "0"))
    setEndMinute(String(minute).padStart(2, "0"))
    setEndPeriod(hour >= 12 ? "PM" : "AM")
  }, [startDate, startTime, examDuration])

  const syncEndSchedule = (date: string, time: string, duration: number) => {
    const endSchedule = getExamEndScheduleInputFromDuration(
      { startDate: date, startTime: time },
      duration,
    )
    if (!endSchedule) return

    setEndDate(endSchedule.endDate)
    const [hour, minute] = endSchedule.endTime.split(":").map(Number)
    setEndHour(String(hour % 12 || 12).padStart(2, "0"))
    setEndMinute(String(minute).padStart(2, "0"))
    setEndPeriod(hour >= 12 ? "PM" : "AM")
  }

  const getMinuteOptions = (currentMinute: string) => {
    const options = ["00", "05", "10", "15", "20", "25", "30", "35", "40", "45", "50", "55"]
    return options.includes(currentMinute) ? options : [...options, currentMinute].sort()
  }

  // Step 7: Publishing State
  const [isPublishing, setIsPublishing] = useState(false)

  // 7-Step Navigation (Matches Competitive Test Studio Exactly)
  const STEPS = [
    { step: 1, label: "Category" },
    { step: 2, label: "Select Exam" },
    { step: 3, label: "Blueprint" },
    { step: 4, label: "Questions" },
    { step: 5, label: "Exam Details" },
    { step: 6, label: "Settings" },
    { step: 7, label: "Publish" },
  ]

  // Close dropdown when clicked outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setExamDropdownOpen(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])

  // Load existing exam for editing if ?edit=<id> is present
  useEffect(() => {
    if (!editExamId) return
    setHasRegeneratedQuestions(false)
    activeEditRegenBatchRef.current = null
    setIsLoadingExistingExam(true)
    fetch(`/api/exams/${editExamId}`, { credentials: "include" })
      .then((res) => res.json())
      .then((data) => {
        if (!data?.exam) {
          toast.error("Exam not found")
          setIsLoadingExistingExam(false)
          return
        }
        const exam = data.exam
        setEditingExamId(exam._id)
        if (exam.title) setExamTitle(exam.title)

        // Find matching category
        if (exam.subject) {
          const matched = EXAM_CATEGORIES.find((c) => c.title.toLowerCase() === exam.subject.toLowerCase())
          if (matched) setSelectedCategory(matched.id)
        }

        const secName = exam.sections?.[0]?.name || ""
        const cleanName = secName.replace(/\s*\([^)]*\)\s*$/, "").trim()
        if (cleanName) {
          setSelectedExam(cleanName)
        } else if (exam.title) {
          setSelectedExam(exam.title)
        }

        if (exam.class) setSelectedStage(exam.class)
        if (exam.duration) setExamDuration(exam.duration)
        if (exam.totalMarks) setExamTotalMarks(exam.totalMarks)
        if (exam.passMarks) setPassMarks(exam.passMarks)
        if (exam.questionsPerMin) setQuestionsPerMinute(String(exam.questionsPerMin))
        if (Array.isArray(exam.instructions)) {
          setInstructionsList(exam.instructions)
        } else if (typeof exam.instructions === "string") {
          setInstructionsList(exam.instructions.split("\n").filter(Boolean))
        }
        const cleanedDesc = getCleanExamDescription(exam.description, exam.instructions)
        setExamAbout(cleanedDesc || "")

        // Schedule
        if (exam.schedule?.startDate || exam.settings?.startDate) {
          const raw = exam.schedule?.startDate || exam.settings?.startDate
          const d = new Date(raw)
          if (!isNaN(d.getTime())) {
            const y = d.getFullYear()
            const m = String(d.getMonth() + 1).padStart(2, "0")
            const day = String(d.getDate()).padStart(2, "0")
            setStartDate(`${y}-${m}-${day}`)

            const timeStr = exam.schedule?.startTime || exam.settings?.startTime
            if (timeStr && timeStr.includes(":")) {
              const [th, tm] = timeStr.split(":").map(Number)
              if (!isNaN(th) && !isNaN(tm)) {
                const p = th >= 12 ? "PM" : "AM"
                let h12 = th % 12
                if (h12 === 0) h12 = 12
                setStartHour(String(h12).padStart(2, "0"))
                setStartMinute(String(tm).padStart(2, "0"))
                setStartPeriod(p)
              }
            } else {
              let h12 = d.getHours() % 12
              if (h12 === 0) h12 = 12
              setStartHour(String(h12).padStart(2, "0"))
              setStartMinute(String(d.getMinutes()).padStart(2, "0"))
              setStartPeriod(d.getHours() >= 12 ? "PM" : "AM")
            }
          }
        }
        if (exam.schedule?.endDate || exam.settings?.endDate) {
          const raw = exam.schedule?.endDate || exam.settings?.endDate
          const d = new Date(raw)
          if (!isNaN(d.getTime())) {
            const y = d.getFullYear()
            const m = String(d.getMonth() + 1).padStart(2, "0")
            const day = String(d.getDate()).padStart(2, "0")
            setEndDate(`${y}-${m}-${day}`)

            const timeStr = exam.schedule?.endTime || exam.settings?.endTime
            if (timeStr && timeStr.includes(":")) {
              const [th, tm] = timeStr.split(":").map(Number)
              if (!isNaN(th) && !isNaN(tm)) {
                const p = th >= 12 ? "PM" : "AM"
                let h12 = th % 12
                if (h12 === 0) h12 = 12
                setEndHour(String(h12).padStart(2, "0"))
                setEndMinute(String(tm).padStart(2, "0"))
                setEndPeriod(p)
              }
            } else {
              let h12 = d.getHours() % 12
              if (h12 === 0) h12 = 12
              setEndHour(String(h12).padStart(2, "0"))
              setEndMinute(String(d.getMinutes()).padStart(2, "0"))
              setEndPeriod(d.getHours() >= 12 ? "PM" : "AM")
            }
          }
        }

        // Settings
        if (exam.settings) {
          setEvalSettings((prev) => ({
            ...prev,
            randomizeQuestions: exam.settings.randomize ?? prev.randomizeQuestions,
            showResultsImmediately: exam.settings.showResults ?? prev.showResultsImmediately,
            allowReview: exam.settings.allowReview ?? prev.allowReview,
            enableNegativeMarking: exam.settings.negativeMarking ?? prev.enableNegativeMarking,
            allowCalculator: exam.settings.allowCalculator ?? exam.settings.enableCalculator ?? (exam as any).allowCalculator ?? prev.allowCalculator,
          }))
          if (exam.settings.negativeMarking !== undefined) {
            setNegativeMarkingEnabled(Boolean(exam.settings.negativeMarking))
          }
          if (exam.settings.proctoring || (exam as any).proctoring) {
            const savedMaxWarnings = Number(
              exam.settings?.proctoring?.maxWarnings ?? (exam as any).proctoring?.maxWarnings
            )
            setProctoringSettings((prev) => ({
              ...prev,
              faceDetection: exam.settings?.proctoring?.faceDetection ?? prev.faceDetection,
              tabSwitchPrevention: exam.settings?.proctoring?.tabSwitch ?? exam.settings?.proctoring?.tabSwitchPrevention ?? prev.tabSwitchPrevention,
              enforceFullscreen: exam.settings?.proctoring?.fullscreen ?? exam.settings?.proctoring?.enforceFullscreen ?? prev.enforceFullscreen,
              aiStatusAnalysis: exam.settings?.proctoring?.aiProctoring ?? exam.settings?.proctoring?.aiStatusAnalysis ?? prev.aiStatusAnalysis,
              maxWarnings:
                Number.isFinite(savedMaxWarnings) && savedMaxWarnings >= 1
                  ? Math.min(50, Math.round(savedMaxWarnings))
                  : prev.maxWarnings,
            }))
          }
        }

        // Map questions
        const loadedQuestions: GeneratedQuestionItem[] = (exam.sections || []).flatMap((sec: any) =>
          (sec.questions || []).map((q: any, idx: number) => ({
            id: q.id || `loaded_${idx}_${Math.random().toString(36).slice(2, 7)}`,
            type: q.type || "mcq",
            questionFormat: q.questionFormat || q.type || "mcq",
            questionText: q.questionText || "",
            questionImage: q.questionImage,
            marks: q.marks || 4,
            negativeMark: q.negativeMark || (exam.settings?.negativeMarking ? 1 : 0),
            options: Array.isArray(q.options) ? q.options : [],
            optionImages: Array.isArray(q.optionImages) ? q.optionImages : undefined,
            blanks: Array.isArray(q.blanks) ? q.blanks : undefined,
            correctAnswer: q.correctAnswer || "",
            explanation: q.explanation || "",
            difficulty: q.difficulty || "medium",
            chapter: q.chapter || cleanName || exam.title || "General",
            topic: q.topic || q.chapter || "",
            subject: q.subject || exam.subject || "",
            grade: q.grade || "",
            isPYQ: Boolean(q.isPYQ || q.pyqReference),
            pyqYear: q.pyqYear ?? null,
            pyqReference: q.pyqReference,
          }))
        )

        if (loadedQuestions.length > 0) {
          setGeneratedQuestions(loadedQuestions)
          setSelectedQuestionIds(new Set(loadedQuestions.map((q) => q.id)))

          // Extract topics from loaded questions
          const existingTopics = Array.from(
            new Set(loadedQuestions.map((q) => q.chapter).filter((c) => Boolean(c) && c !== "General"))
          )
          if (existingTopics.length > 0) {
            setSelectedTopics(existingTopics)
          }

          // Pre-populate blueprint format counts from loaded questions
          const formatCounts: Record<string, { count: number; marks: number }> = {}
          loadedQuestions.forEach((q) => {
            const norm = normalizeFormatInput(q.questionFormat || q.type || "mcq", q as any)
            const fmt = norm === "mcq_single" ? "mcq" : norm
            if (!formatCounts[fmt]) formatCounts[fmt] = { count: 0, marks: 0 }
            formatCounts[fmt].count += 1
            formatCounts[fmt].marks = q.marks || 4
          })
          if (Object.keys(formatCounts).length > 0) {
            setBlueprintFormats((prev) =>
              prev.map((f) => {
                const found = formatCounts[f.id]
                if (found) {
                  return { ...f, count: found.count, marks: found.marks }
                }
                return f
              })
            )
          }

          setDifficultyRatio("custom")
          setCustomDifficultyCounts({
            easy: loadedQuestions.filter((q) => q.difficulty === "easy").length,
            medium: loadedQuestions.filter((q) => q.difficulty === "medium").length,
            hard: loadedQuestions.filter((q) => q.difficulty === "hard").length,
          })
          setDifficultyDrafts({})

          setCurrentStep(4) // Directly land on Questions workspace!
        }
        setIsLoadingExistingExam(false)
        toast.success(`Loaded "${exam.title}" for editing`)
      })
      .catch((err) => {
        console.error("Failed to load existing exam in other-exams:", err)
        toast.error("Failed to load exam")
        setIsLoadingExistingExam(false)
      })
  }, [editExamId])

  // Filter categories by search (Step 1)
  const filteredCategories = useMemo(() => {
    const q = searchQuery.toLowerCase().trim()
    if (!q) return EXAM_CATEGORIES
    return EXAM_CATEGORIES.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.number.includes(q)
    )
  }, [searchQuery])

  // Current category's exams list (Step 2)
  const currentCategoryExams = useMemo(() => {
    const list = CATEGORY_EXAMS[selectedCategory] || CATEGORY_EXAMS.scholarship || []
    const q = examSearchQuery.toLowerCase().trim()
    if (!q) return list
    return list.filter((e) => e.toLowerCase().includes(q))
  }, [selectedCategory, examSearchQuery])

  const selectedCategoryObj = useMemo(() => {
    return EXAM_CATEGORIES.find((c) => c.id === selectedCategory) || EXAM_CATEGORIES[0]
  }, [selectedCategory])

  const activeExamName = useMemo(() => {
    if (isCustomExam) {
      return customExamInput.trim() || "Custom Exam (Manual)"
    }
    return selectedExam || ""
  }, [isCustomExam, customExamInput, selectedExam])

  // Detected Stages for Selected Exam
  const availableStages = useMemo(() => {
    const examLower = activeExamName.toLowerCase()
    if (examLower.includes("prelims") || examLower.includes("mains") || examLower.includes("civil services")) {
      return ["Prelims", "Mains"]
    }
    if (examLower.includes("paper 1") || examLower.includes("paper 2") || examLower.includes("paper i") || examLower.includes("paper ii") || examLower.includes("ctet")) {
      return ["Paper I", "Paper II", "Paper I & II Combined"]
    }
    if (examLower.includes("tier") || examLower.includes("cgl") || examLower.includes("chsl")) {
      return ["Tier 1", "Tier 2"]
    }
    if (examLower.includes("group b") || examLower.includes("group c")) {
      return ["Combined Prelims", "Mains", "Skill Test"]
    }
    return ["Full Paper / Stage 1", "Paper I", "Paper II"]
  }, [activeExamName])

  // Auto-set first stage
  useEffect(() => {
    if (availableStages.length > 0 && !availableStages.includes(selectedStage)) {
      setSelectedStage(availableStages[0])
    }
  }, [availableStages, selectedStage])

  // Blueprint Calculations (Page 8 Summary + Custom Section Mode)
  const customSectionPlan = useMemo(
    () => planCustomSectionBatches(customSections),
    [customSections]
  )

  const customSectionOrder = useMemo(
    () => customSections.map((s) => s.name.trim()).filter(Boolean),
    [customSections]
  )

  const customRowOrder = useMemo(
    () =>
      customSections.flatMap((sec, secIdx) => {
        const secName = sec.name.trim() || `Section ${String.fromCharCode(65 + (secIdx % 26))}`
        return sec.rows
          .filter((r) => r.topic.trim())
          .map((r) => {
            const shortLabel = resolveCustomFormatOption(r.formatOption).shortLabel
            return `${secName}::${r.topic.trim()} — ${shortLabel}`
          })
      }),
    [customSections]
  )

  const hasCustomSectionQuestions = useMemo(
    () => generatedQuestions.some((q) => Boolean(q.sectionName?.trim())),
    [generatedQuestions]
  )

  const customSectionTopicSummary = useMemo(() => {
    const map = new Map<string, { total: number; parts: string[] }>()
    for (const sec of customSections) {
      for (const row of sec.rows) {
        const t = row.topic.trim()
        const c = Math.max(0, Math.round(Number(row.count) || 0))
        if (!t || c <= 0) continue
        const entry = map.get(t) || { total: 0, parts: [] }
        const shortLabel = resolveCustomFormatOption(row.formatOption).shortLabel
        entry.total += c
        entry.parts.push(`${shortLabel} ${c}`)
        map.set(t, entry)
      }
    }
    return Array.from(map.entries()).map(([topic, data]) => ({ topic, ...data }))
  }, [customSections])

  const totalQuestions = useMemo(() => {
    if (blueprintMode === "custom_sections") return customSectionPlan.totalQuestions
    return blueprintFormats.reduce((acc, f) => acc + (f.checked ? Number(f.count) || 0 : 0), 0)
  }, [blueprintMode, customSectionPlan.totalQuestions, blueprintFormats])

  const totalCalculatedMarks = useMemo(() => {
    if (blueprintMode === "custom_sections") return customSectionPlan.totalMarks
    return blueprintFormats.reduce((acc, f) => {
      const c = f.checked ? Number(f.count) || 0 : 0
      const m = Number(f.marks) || 1
      return acc + (c * m)
    }, 0)
  }, [blueprintMode, customSectionPlan.totalMarks, blueprintFormats])

  // Auto-calculate total marks from active selected questions so it stays exact and cannot drift
  useEffect(() => {
    if (generatedQuestions.length > 0) {
      const activeQs =
        selectedQuestionIds.size > 0
          ? generatedQuestions.filter((q) => selectedQuestionIds.has(q.id))
          : generatedQuestions
      const calculatedTotal = activeQs.reduce((sum, q) => sum + (q.marks || 1), 0)
      if (calculatedTotal > 0 && calculatedTotal !== examTotalMarks) {
        setExamTotalMarks(calculatedTotal)
      }
    } else if (totalCalculatedMarks > 0 && totalCalculatedMarks !== examTotalMarks) {
      setExamTotalMarks(totalCalculatedMarks)
    }
  }, [generatedQuestions, selectedQuestionIds, totalCalculatedMarks, examTotalMarks])

  const updateFormatRow = (id: string, updates: Partial<BlueprintFormatRow>) => {
    setBlueprintFormats((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ...updates } : row))
    )
  }

  const moveFormatRow = (index: number, delta: -1 | 1) => {
    setBlueprintFormats((prev) => {
      const targetIdx = index + delta
      if (targetIdx < 0 || targetIdx >= prev.length) return prev
      const next = [...prev]
      const [moved] = next.splice(index, 1)
      next.splice(targetIdx, 0, moved)
      return next
    })
  }

  const moveTopicRow = (index: number, delta: -1 | 1) => {
    setSelectedTopics((prev) => {
      const targetIdx = index + delta
      if (targetIdx < 0 || targetIdx >= prev.length) return prev
      const next = [...prev]
      const [moved] = next.splice(index, 1)
      next.splice(targetIdx, 0, moved)
      return next
    })
  }

  const makeRowId = () => `r_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`

  const switchBlueprintMode = (mode: "standard" | "custom_sections") => {
    setBlueprintMode(mode)
    if (mode === "custom_sections") {
      setPaperLayoutMode("by_custom_section")
      setCustomSections((prev) => {
        const hasAnyRow = prev.some((s) => s.rows.length > 0)
        if (hasAnyRow) return prev
        const firstSec = prev[0] || { id: "sec_1", name: "Section A", rows: [] }
        return [
          {
            ...firstSec,
            rows: [
              {
                id: makeRowId(),
                topic: selectedTopics[0] || "",
                formatOption: "mcq_single",
                count: 5,
                marks: 1,
              },
            ],
          },
          ...prev.slice(1),
        ]
      })
    } else if (paperLayoutMode === "by_custom_section") {
      setPaperLayoutMode("by_format")
    }
  }

  const addCustomSection = () => {
    setCustomSections((prev) => {
      const letter = String.fromCharCode(65 + (prev.length % 26))
      return [
        ...prev,
        {
          id: `sec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: `Section ${letter}`,
          rows: [
            {
              id: makeRowId(),
              topic: selectedTopics[0] || "",
              formatOption: "mcq_single",
              count: 5,
              marks: 1,
            },
          ],
        },
      ]
    })
  }

  const removeCustomSection = (secId: string) => {
    setCustomSections((prev) => prev.filter((s) => s.id !== secId))
  }

  const renameCustomSection = (secId: string, name: string) => {
    setCustomSections((prev) => prev.map((s) => (s.id === secId ? { ...s, name } : s)))
  }

  const moveCustomSection = (index: number, delta: -1 | 1) => {
    setCustomSections((prev) => {
      const targetIdx = index + delta
      if (targetIdx < 0 || targetIdx >= prev.length) return prev
      const next = [...prev]
      const [moved] = next.splice(index, 1)
      next.splice(targetIdx, 0, moved)
      return next
    })
  }

  const addCustomSectionRow = (secId: string) => {
    setCustomSections((prev) =>
      prev.map((s) =>
        s.id === secId
          ? {
              ...s,
              rows: [
                ...s.rows,
                {
                  id: makeRowId(),
                  topic: selectedTopics[0] || "",
                  formatOption: "mcq_single",
                  count: 5,
                  marks: 1,
                },
              ],
            }
          : s
      )
    )
  }

  const updateCustomSectionRow = (
    secId: string,
    rowId: string,
    updates: Partial<{ topic: string; formatOption: CustomSectionFormatOption; count: number; marks: number }>
  ) => {
    setCustomSections((prev) =>
      prev.map((s) =>
        s.id === secId
          ? {
              ...s,
              rows: s.rows.map((r) => (r.id === rowId ? { ...r, ...updates } : r)),
            }
          : s
      )
    )
  }

  const removeCustomSectionRow = (secId: string, rowId: string) => {
    setCustomSections((prev) =>
      prev.map((s) =>
        s.id === secId ? { ...s, rows: s.rows.filter((r) => r.id !== rowId) } : s
      )
    )
  }

  const moveCustomSectionRow = (secId: string, rowIndex: number, delta: -1 | 1) => {
    setCustomSections((prev) =>
      prev.map((s) => {
        if (s.id !== secId) return s
        const targetIdx = rowIndex + delta
        if (targetIdx < 0 || targetIdx >= s.rows.length) return s
        const nextRows = [...s.rows]
        const [moved] = nextRows.splice(rowIndex, 1)
        nextRows.splice(targetIdx, 0, moved)
        return { ...s, rows: nextRows }
      })
    )
  }

  const movePaperSectionInStep4 = (secKey: string, delta: -1 | 1) => {
    if (paperLayoutMode === "by_custom_section") {
      setCustomSections((prev) => {
        const idx = prev.findIndex((s) => (s.name.trim() || "") === secKey)
        const targetIdx = idx + delta
        if (idx < 0 || targetIdx < 0 || targetIdx >= prev.length) return prev
        const next = [...prev]
        const [moved] = next.splice(idx, 1)
        next.splice(targetIdx, 0, moved)
        return next
      })
      return
    }
    if (paperLayoutMode === "by_format") {
      setBlueprintFormats((prev) => {
        const idx = prev.findIndex((f) => normalizeFormatInput(f.id) === secKey)
        const targetIdx = idx + delta
        if (idx < 0 || targetIdx < 0 || targetIdx >= prev.length) return prev
        const next = [...prev]
        const [moved] = next.splice(idx, 1)
        next.splice(targetIdx, 0, moved)
        return next
      })
      return
    }
    setSelectedTopics((prev) => {
      const idx = prev.findIndex((t) => t.toLowerCase() === secKey.toLowerCase())
      const targetIdx = idx + delta
      if (idx < 0 || targetIdx < 0 || targetIdx >= prev.length) return prev
      const next = [...prev]
      const [moved] = next.splice(idx, 1)
      next.splice(targetIdx, 0, moved)
      return next
    })
  }

  const moveSubsectionInStep4 = (secKey: string, subKey: string, delta: -1 | 1) => {
    if (paperLayoutMode === "by_custom_section") {
      setCustomSections((prev) =>
        prev.map((sec) => {
          if ((sec.name.trim() || "") !== secKey) return sec
          const idx = sec.rows.findIndex((r) => {
            const label = `${r.topic.trim()} — ${resolveCustomFormatOption(r.formatOption).shortLabel}`
            return label.toLowerCase() === subKey.toLowerCase()
          })
          const targetIdx = idx + delta
          if (idx < 0 || targetIdx < 0 || targetIdx >= sec.rows.length) return sec
          const nextRows = [...sec.rows]
          const [moved] = nextRows.splice(idx, 1)
          nextRows.splice(targetIdx, 0, moved)
          return { ...sec, rows: nextRows }
        })
      )
      return
    }
    if (paperLayoutMode === "by_format") {
      setSelectedTopics((prev) => {
        const idx = prev.findIndex((t) => t.toLowerCase() === subKey.toLowerCase())
        const targetIdx = idx + delta
        if (idx < 0 || targetIdx < 0 || targetIdx >= prev.length) return prev
        const next = [...prev]
        const [moved] = next.splice(idx, 1)
        next.splice(targetIdx, 0, moved)
        return next
      })
      return
    }
    setBlueprintFormats((prev) => {
      const idx = prev.findIndex((f) => normalizeFormatInput(f.id) === subKey)
      const targetIdx = idx + delta
      if (idx < 0 || targetIdx < 0 || targetIdx >= prev.length) return prev
      const next = [...prev]
      const [moved] = next.splice(idx, 1)
      next.splice(targetIdx, 0, moved)
      return next
    })
  }

  const swapGeneratedQuestions = (idA: string, idB: string) => {
    if (!idA || !idB || idA === idB) return
    setGeneratedQuestions((prev) => {
      const idxA = prev.findIndex((q) => q.id === idA)
      const idxB = prev.findIndex((q) => q.id === idB)
      if (idxA < 0 || idxB < 0) return prev
      const next = [...prev]
      const temp = next[idxA]
      next[idxA] = next[idxB]
      next[idxB] = temp
      return next
    })
  }

  const formatOrder = useMemo(
    () => blueprintFormats.map((f) => normalizeFormatInput(f.id)),
    [blueprintFormats]
  )

  const layoutPreviewText = useMemo(() => {
    const activeFmtNames = blueprintFormats
      .filter((f) => f.checked && Number(f.count) > 0)
      .map((f) => getFormatSectionTitle(normalizeFormatInput(f.id)).replace(/\s+Section$/i, ""))
    const topicList = selectedTopics.filter(Boolean)
    if (activeFmtNames.length === 0) return ""
    if (paperLayoutMode === "by_format") {
      const inner = topicList.length > 0 ? ` (${topicList.join(" → ")})` : ""
      return `${activeFmtNames.join(" → ")}${inner}`
    }
    if (topicList.length === 0) return activeFmtNames.join(" → ")
    return `${topicList.join(" → ")} (${activeFmtNames.join(" → ")})`
  }, [blueprintFormats, selectedTopics, paperLayoutMode])

  // Per-topic effective allocation (auto-split evenly until user customizes counts)
  const effectiveTopicCounts = useMemo(
    () =>
      resolveEffectiveTopicCounts(
        selectedTopics,
        hasCustomTopicCounts ? topicCounts : {},
        totalQuestions
      ),
    [selectedTopics, topicCounts, hasCustomTopicCounts, totalQuestions]
  )

  const totalTopicAllocated = useMemo(
    () => selectedTopics.reduce((sum, topic) => sum + (effectiveTopicCounts[topic] || 0), 0),
    [selectedTopics, effectiveTopicCounts]
  )

  const hasTopicCountMismatch =
    blueprintMode === "standard" &&
    selectedTopics.length > 0 &&
    totalQuestions > 0 &&
    totalTopicAllocated !== totalQuestions

  // Difficulty counts (exact Easy / Medium / Hard counts synced across Step 2 & Step 3)
  const effectiveDifficultyCounts = useMemo(
    () =>
      difficultyRatio === "custom"
        ? customDifficultyCounts
        : computeDifficultyCounts(totalQuestions, difficultyRatio),
    [difficultyRatio, customDifficultyCounts, totalQuestions]
  )

  const totalDifficultyAllocated =
    effectiveDifficultyCounts.easy +
    effectiveDifficultyCounts.medium +
    effectiveDifficultyCounts.hard

  const hasDifficultyCountMismatch =
    difficultyRatio === "custom" && totalQuestions > 0 && totalDifficultyAllocated !== totalQuestions

  const actualDifficultyCounts = useMemo(
    () => ({
      easy: generatedQuestions.filter((q) => q.difficulty === "easy").length,
      medium: generatedQuestions.filter((q) => q.difficulty === "medium").length,
      hard: generatedQuestions.filter((q) => q.difficulty === "hard").length,
    }),
    [generatedQuestions]
  )

  const handleDifficultyModeChange = (mode: "mixed" | "easy" | "medium" | "hard" | "custom") => {
    setDifficultyDrafts({})
    if (mode === "custom") {
      setCustomDifficultyCounts(effectiveDifficultyCounts)
      setDifficultyRatio("custom")
      return
    }
    setDifficultyRatio(mode)
    setCustomDifficultyCounts(computeDifficultyCounts(totalQuestions, mode))
  }

  const handleDifficultyInputChange = (key: "easy" | "medium" | "hard", raw: string) => {
    const seed = difficultyRatio === "custom" ? customDifficultyCounts : effectiveDifficultyCounts
    setDifficultyRatio("custom")
    setDifficultyDrafts((prev) => ({ ...prev, [key]: raw }))
    const parsed = Math.round(Number(raw))
    if (raw.trim() !== "" && Number.isFinite(parsed) && parsed >= 0) {
      setCustomDifficultyCounts({
        ...seed,
        [key]: Math.min(200, parsed),
      })
    }
  }

  const handleDifficultyInputBlur = (key: "easy" | "medium" | "hard") => {
    const seed = difficultyRatio === "custom" ? customDifficultyCounts : effectiveDifficultyCounts
    const fallbackVal = seed[key]
    const rawVal = difficultyDrafts[key]
    const resolved = Math.min(
      200,
      Math.max(0, Math.round(Number(rawVal !== undefined ? rawVal : fallbackVal) || 0))
    )
    setCustomDifficultyCounts({
      ...seed,
      [key]: resolved,
    })
    setDifficultyDrafts((prev) => {
      const next = { ...prev }
      delete next[key]
      return next
    })
  }

  const handleAutoFitDifficulty = () => {
    setDifficultyDrafts({})
    setCustomDifficultyCounts(scaleDifficultyCountsToTotal(effectiveDifficultyCounts, totalQuestions))
    setDifficultyRatio("custom")
  }

  const renderDifficultyDistributionCard = () => {
    const difficultyLevels: Array<{ key: "easy" | "medium" | "hard"; label: string }> = [
      { key: "easy", label: "Easy" },
      { key: "medium", label: "Medium" },
      { key: "hard", label: "Hard" },
    ]
    const modes: Array<{ id: "mixed" | "easy" | "medium" | "hard" | "custom"; label: string }> = [
      { id: "mixed", label: "Balanced" },
      { id: "easy", label: "Easy" },
      { id: "medium", label: "Medium" },
      { id: "hard", label: "Hard" },
      { id: "custom", label: "Custom" },
    ]

    return (
      <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-800 shrink-0">
              Difficulty Distribution
            </span>
            <div className="flex flex-wrap items-center gap-1">
              {modes.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => handleDifficultyModeChange(mode.id)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                    difficultyRatio === mode.id
                      ? "bg-[#1E293B] text-white"
                      : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>

          <span
            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold tabular-nums shrink-0 ${
              hasDifficultyCountMismatch
                ? "bg-rose-50 border-rose-200 text-rose-700"
                : "bg-[#eaf0f8] border-[#324158]/20 text-[#324158]"
            }`}
          >
            {totalDifficultyAllocated} / {totalQuestions} Q
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {difficultyLevels.map((lvl) => {
            const val = effectiveDifficultyCounts[lvl.key]
            const draft =
              difficultyDrafts[lvl.key] !== undefined ? difficultyDrafts[lvl.key] : String(val)
            const pct = totalQuestions > 0 ? Math.round((val / totalQuestions) * 100) : 0
            return (
              <div
                key={lvl.key}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 h-9"
              >
                <div className="flex items-baseline gap-1 min-w-0">
                  <label
                    htmlFor={`step3-diff-${lvl.key}`}
                    className="text-xs font-semibold text-slate-700"
                  >
                    {lvl.label}
                  </label>
                  <span className="text-[10px] font-medium text-slate-400 tabular-nums">
                    {pct}%
                  </span>
                </div>
                <input
                  id={`step3-diff-${lvl.key}`}
                  type="number"
                  min={0}
                  max={200}
                  value={draft}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => handleDifficultyInputChange(lvl.key, e.target.value)}
                  onBlur={() => handleDifficultyInputBlur(lvl.key)}
                  aria-label={`${lvl.label} questions count`}
                  className="w-14 h-7 px-1.5 text-center rounded-md border border-slate-200 bg-slate-50/70 text-xs font-bold text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#324158]/15 focus:border-[#324158] focus:bg-white shrink-0"
                />
              </div>
            )
          })}
        </div>

        {hasDifficultyCountMismatch && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-rose-700">
            <span>
              Total ({totalDifficultyAllocated} Q) must equal Blueprint Total ({totalQuestions} Q).
            </span>
            <button
              type="button"
              onClick={handleAutoFitDifficulty}
              className="px-2 py-0.5 rounded bg-white border border-rose-200 font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer text-[11px]"
            >
              Auto-fit to {totalQuestions} Q
            </button>
          </div>
        )}
      </div>
    )
  }

  const applyAddedTopics = (incoming: string[]) => {
    const cleanIncoming = incoming.map((s) => s.trim()).filter(Boolean)
    if (cleanIncoming.length === 0) return
    const nextTopics = Array.from(new Set([...selectedTopics, ...cleanIncoming]))
    if (nextTopics.length === selectedTopics.length) return
    setSelectedTopics(nextTopics)
    if (hasCustomTopicCounts) {
      const currentSum = selectedTopics.reduce((sum, t) => sum + (effectiveTopicCounts[t] || 0), 0)
      let rem = Math.max(0, totalQuestions - currentSum)
      setTopicCounts((prev) => {
        const next = { ...prev }
        for (const t of nextTopics) {
          if (next[t] === undefined) {
            next[t] = rem > 0 ? rem : 0
            rem = 0
          }
        }
        return next
      })
    } else {
      setTopicCounts(distributeTopicCountsEvenly(nextTopics, totalQuestions))
    }
  }

  // Topic chips handling
  const handleAddTopic = () => {
    if (!manualTopicInput.trim()) return
    const splitted = manualTopicInput.split(/[,]+/).map((s) => s.trim()).filter(Boolean)
    if (splitted.length > 0) {
      applyAddedTopics(splitted)
      setManualTopicInput("")
    }
  }

  const handleRemoveTopic = (topic: string) => {
    const nextTopics = selectedTopics.filter((t) => t !== topic)
    setSelectedTopics(nextTopics)
    setTopicCountDrafts((prev) => {
      const next = { ...prev }
      delete next[topic]
      return next
    })
    if (nextTopics.length === 0) {
      setTopicCounts({})
      setHasCustomTopicCounts(false)
    } else if (!hasCustomTopicCounts) {
      setTopicCounts(distributeTopicCountsEvenly(nextTopics, totalQuestions))
    } else {
      setTopicCounts((prev) => {
        const next = { ...prev }
        delete next[topic]
        return next
      })
    }
  }

  const handleSplitTopicCountsEvenly = () => {
    setHasCustomTopicCounts(false)
    setTopicCountDrafts({})
    setTopicCounts(distributeTopicCountsEvenly(selectedTopics, totalQuestions))
  }

  // Syllabus PDF upload
  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setErrorMsg("Please upload a valid PDF file.")
      return
    }

    setIsUploadingPdf(true)
    setErrorMsg(null)

    try {
      const formData = new FormData()
      formData.append("file", file)

      const res = await fetch("/api/admin/parse-syllabus-pdf", {
        method: "POST",
        credentials: "include",
        body: formData,
      })

      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to parse syllabus from PDF")
      }

      setUploadedPdf({ name: data.fileName, size: data.fileSize })
      setUploadedSyllabusText(data.extractedText || "")
      if (Array.isArray(data.detectedTopics) && data.detectedTopics.length > 0) {
        setSelectedTopics((prev) => Array.from(new Set([...prev, ...data.detectedTopics])))
      }
      toast.success("Syllabus PDF extracted successfully!")
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to read PDF file.")
    } finally {
      setIsUploadingPdf(false)
      if (pdfInputRef.current) pdfInputRef.current.value = ""
    }
  }

  // ─── AI QUESTION GENERATION (Parallel Concurrent Chunking) ───
  const handleGenerateQuestions = async () => {
    const isCustomSectionMode = blueprintMode === "custom_sections"

    if (isCustomSectionMode) {
      const rowMissingTopic = customSections.some((s) =>
        s.rows.some((r) => Number(r.count) > 0 && !r.topic.trim())
      )
      if (rowMissingTopic) {
        const msg = "Please enter or select a topic name for every row with question count > 0."
        setErrorMsg(msg)
        toast.error(msg)
        return
      }
    }

    if (totalQuestions === 0) {
      setErrorMsg(
        isCustomSectionMode
          ? "Please add at least one section row with a topic and question count > 0."
          : "Please specify at least one question format with count > 0 in the blueprint."
      )
      return
    }

    if (!isCustomSectionMode && selectedTopics.length > 0 && totalTopicAllocated !== totalQuestions) {
      const msg = `Allocated topic questions (${totalTopicAllocated}) must equal Total Questions (${totalQuestions}). Adjust the topic counts or click "Split Evenly".`
      setErrorMsg(msg)
      toast.error(msg)
      return
    }

    if (difficultyRatio === "custom" && totalDifficultyAllocated !== totalQuestions) {
      const msg = `Easy + Medium + Hard (${totalDifficultyAllocated}) must equal Total Questions (${totalQuestions}). Adjust the counts or click "Auto-fit to ${totalQuestions} Q".`
      setErrorMsg(msg)
      toast.error(msg)
      return
    }

    const prevBackup = generatedQuestions
    const prevSelectedBackup = selectedQuestionIds
    if (editingExamId) {
      activeEditRegenBatchRef.current =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `regen_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    }

    setErrorMsg(null)
    setIsGenerating(true)
    setGenerationStep(1)
    setGeneratedQuestions([])
    setSelectedQuestionIds(new Set())
    setFormatFilter("all")
    setTopicFilter("all")

    const timer1 = setTimeout(() => setGenerationStep(2), 1500)
    const timer2 = setTimeout(() => setGenerationStep(3), 3500)

    const defaultTitle = `${activeExamName} (${selectedStage}) - Mock Test Paper`

    const showQuestions = (questions: GeneratedQuestionItem[]) => {
      const sorted =
        selectedTopics.length > 0 ? sortQuestionsByTopics(questions, selectedTopics) : questions
      setGeneratedQuestions(sorted)
      setSelectedQuestionIds(new Set(sorted.map((q) => q.id)))
      setExamTitle((prev) => prev.trim() || defaultTitle)
      const calculatedTotal = sorted.reduce((sum, q) => sum + (q.marks || 4), 0) || totalCalculatedMarks || 100
      setExamTotalMarks(calculatedTotal)
      setPassMarks(Math.round(calculatedTotal * 0.4))
      setCurrentStep(4)
    }

    try {
      // Keep requests small enough for Vercel while honoring both format counts and per-topic counts.
      interface BatchItem {
        id: string
        formatId: string
        formatLabel: string
        formatOption?: CustomSectionFormatOption
        count: number
        marks: number
        targetTopic: string | null
        topicIndex: number
        sectionId?: string
        sectionName?: string
        customInstructions?: string
        difficultyCounts?: { easy: number; medium: number; hard: number }
      }

      const activeFormats = blueprintFormats.filter((f) => f.checked && Number(f.count) > 0)
      const formatAllocations = activeFormats.map((fmt) => ({
        formatId: normalizeFormatInput(fmt.id),
        formatLabel: fmt.name,
        count: Number(fmt.count) || 0,
        marks: Number(fmt.marks) || 4,
      }))
      const topicTargets = selectedTopics.map((topic) => ({
        topic,
        count: effectiveTopicCounts[topic] || 0,
      }))
      const plannedMatrix = isCustomSectionMode
        ? []
        : computeTopicFormatMatrix(formatAllocations, topicTargets)
      const batches: BatchItem[] = isCustomSectionMode
        ? customSectionPlan.batches.map((b) => ({ ...b }))
        : planTopicFormatBatches(formatAllocations, topicTargets).map((b) => ({ ...b }))

      if (isCustomSectionMode) {
        setPaperLayoutMode("by_custom_section")
      }

      const totalScheduled = batches.reduce((s, b) => s + b.count, 0)
      const globalDiffPlan =
        totalScheduled === totalQuestions && difficultyRatio === "custom"
          ? effectiveDifficultyCounts
          : scaleDifficultyCountsToTotal(effectiveDifficultyCounts, totalScheduled)
      const batchDiffTargets = partitionDifficultyAcrossBatches(
        globalDiffPlan,
        batches.map((b) => b.count)
      )
      batches.forEach((b, idx) => {
        b.difficultyCounts = batchDiffTargets[idx]
      })

      const queue = [...batches]
      let allGenerated: GeneratedQuestionItem[] = []
      const clientDedup = new QuestionDeduplicator()
      let openedReview = false
      const batchErrors: string[] = []
      let batchSeq = 0

      // Helper to compute exact remaining (topic, format) cell deficit so every topic keeps balanced formats
      const pickNextDeficitCell = (currentItems: GeneratedQuestionItem[]) => {
        const byTopicFormat = new Map<string, number>()
        const byFormat = new Map<string, number>()
        const byTopic = new Map<string, number>()
        for (const q of currentItems) {
          const norm = normalizeFormatInput(q.questionFormat || q.type || "mcq", q as any)
          const tLabel = resolveQuestionTopicLabel(q, selectedTopics, activeExamName || "General")
          byFormat.set(norm, (byFormat.get(norm) || 0) + 1)
          byTopic.set(tLabel, (byTopic.get(tLabel) || 0) + 1)
          byTopicFormat.set(`${tLabel}::${norm}`, (byTopicFormat.get(`${tLabel}::${norm}`) || 0) + 1)
        }
        return pickNextDeficitTopicFormat(
          plannedMatrix,
          formatAllocations,
          topicTargets,
          byTopicFormat,
          byFormat,
          byTopic,
          Math.max(0, totalQuestions - currentItems.length)
        )
      }

      const appendUniqueClamped = (incoming: any[], batchMeta: BatchItem): number => {
        const remainingRoom = totalQuestions - allGenerated.length
        if (remainingRoom <= 0) return 0
        const uniqueNew: GeneratedQuestionItem[] = []
        for (const q of incoming) {
          if (uniqueNew.length >= remainingRoom) break
          const candidate: GeneratedQuestionItem = {
            ...q,
            type: q.type || "mcq",
            chapter: batchMeta.targetTopic || q.chapter || activeExamName,
            ...(batchMeta.sectionId
              ? {
                  sectionId: batchMeta.sectionId,
                  sectionName: batchMeta.sectionName,
                  customFormatKey: batchMeta.formatOption,
                  customFormatLabel: batchMeta.formatOption
                    ? resolveCustomFormatOption(batchMeta.formatOption).shortLabel
                    : undefined,
                }
              : {}),
          }
          if (!clientDedup.check(candidate as any).isDuplicate) {
            clientDedup.add(candidate as any)
            uniqueNew.push(candidate)
          }
        }
        if (uniqueNew.length > 0) {
          if (editingExamId) setHasRegeneratedQuestions(true)
          allGenerated = [...allGenerated, ...uniqueNew]
          showQuestions(allGenerated)
          if (!openedReview) {
            openedReview = true
            window.scrollTo({ top: 0, behavior: "auto" })
          }
        }
        return uniqueNew.length
      }

      const runSingleBatch = async (batch: BatchItem, allowServerRetry: boolean) => {
        const seq = batchSeq++
        const existingTexts = allGenerated
          .map((q) => (q.questionText || "").trim().slice(0, 220))
          .filter(Boolean)
          .slice(-80)

        const res = await fetch("/api/admin/generate-competitive-questions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            exam: activeExamName,
            grade: selectedStage || "Comprehensive",
            subject: selectedCategoryObj.title,
            chapters: batch.targetTopic
              ? [batch.targetTopic]
              : selectedTopics.length > 0
                ? selectedTopics
                : [activeExamName],
            topics: batch.targetTopic ? [batch.targetTopic] : selectedTopics,
            syllabusText: uploadedSyllabusText,
            difficulty: difficultyRatio === "custom" ? "mixed" : difficultyRatio,
            difficultyRatio: effectiveDifficultyCounts,
            difficultyCounts: batch.difficultyCounts,
            questionCount: batch.count,
            questionPattern: "mixed",
            batchIndex: seq,
            customInstructions: batch.customInstructions || undefined,
            blueprintFormats: [
              {
                id: batch.formatId,
                label: batch.formatLabel,
                count: batch.count,
                marks: batch.marks,
                checked: true,
              },
            ],
            marksPerQuestion: batch.marks || 4,
            negativeMarks: negativeMarkingEnabled ? negativeMarkPenalty : 0,
            focusPYQ: true,
            isEditSession: Boolean(editingExamId),
            ...(editingExamId
              ? { editExamId, editRegenBatchId: activeEditRegenBatchRef.current || undefined }
              : {}),
            existingQuestions: existingTexts,
            fastPartialReturn: !allowServerRetry,
            stream: false,
          }),
        })

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}))
          throw new Error(errData.error || `Server error ${res.status}`)
        }

        const data = await res.json()
        if (data.success && Array.isArray(data.questions) && data.questions.length > 0) {
          appendUniqueClamped(data.questions, batch)
          return
        }
        throw new Error("No questions in batch")
      }

      // Moderate concurrency reduces duplicate stems generated simultaneously for the same topic
      const CONCURRENCY = 3

      const runWorker = async () => {
        while (queue.length > 0 && allGenerated.length < totalQuestions) {
          const batch = queue.shift()
          if (!batch) break

          let retries = 1
          let batchSuccess = false

          while (retries >= 0 && !batchSuccess && allGenerated.length < totalQuestions) {
            try {
              await runSingleBatch(batch, batch.formatId === "diagram")
              batchSuccess = true
            } catch (bErr: any) {
              retries--
              if (retries < 0) {
                console.warn("[OtherExams] Batch permanently failed:", batch.formatId, bErr.message)
                batchErrors.push(bErr.message)
              }
            }
          }
        }
      }

      const activeWorkers = Array.from(
        { length: Math.min(CONCURRENCY, queue.length) },
        () => runWorker()
      )

      await Promise.all(activeWorkers)

      // Automatic deficit top-up (up to 3 sequential passes with full dedup list) so papers finish cleanly at exact target
      for (let topUpPass = 0; topUpPass < 3 && allGenerated.length < totalQuestions; topUpPass++) {
        const deficit = totalQuestions - allGenerated.length
        if (isCustomSectionMode) {
          const customDef = pickNextDeficitCustomSectionCell(customSectionPlan.cells, allGenerated)
          if (!customDef) break
          const chunkLimit = customDef.formatId === "diagram" ? 2 : 5
          const take = Math.min(deficit, Math.max(1, customDef.needed), chunkLimit)
          if (take <= 0) break
          try {
            await runSingleBatch(
              {
                ...customDef,
                id: `topup_csec_${topUpPass}_${customDef.sectionId}_${customDef.formatOption}`,
                count: take,
                difficultyCounts: sliceDifficultyDeficit(effectiveDifficultyCounts, allGenerated, take),
              },
              true
            )
          } catch (tErr: any) {
            console.warn("[OtherExams] Custom section top-up pass failed:", tErr?.message)
          }
          continue
        }

        const cellDef = pickNextDeficitCell(allGenerated)
        const chunkLimit = cellDef.formatId === "diagram" ? 2 : 5
        const take = Math.min(deficit, Math.max(1, cellDef.needed), chunkLimit)
        if (take <= 0) break

        try {
          await runSingleBatch(
            {
              id: `topup_${topUpPass}_${cellDef.formatId}`,
              formatId: cellDef.formatId,
              formatLabel: cellDef.formatLabel,
              count: take,
              marks: cellDef.marks,
              targetTopic: cellDef.targetTopic,
              topicIndex: cellDef.topicIndex,
              difficultyCounts: sliceDifficultyDeficit(effectiveDifficultyCounts, allGenerated, take),
            },
            true
          )
        } catch (tErr: any) {
          console.warn("[OtherExams] Auto top-up pass failed:", tErr?.message)
        }
      }

      if (allGenerated.length === 0) {
        throw new Error(batchErrors[0] || "No questions were created. Please verify your connection and try again.")
      }

      if (editingExamId && typeof window !== "undefined") {
        window.dispatchEvent(new Event("institute-settings-updated"))
      }
      if (allGenerated.length === totalQuestions) {
        toast.success(`Generated all ${allGenerated.length} unique questions successfully!`)
      } else {
        toast.success(`Generated ${allGenerated.length} of ${totalQuestions} unique questions.`)
      }
    } catch (err: any) {
      if (prevBackup.length > 0) {
        setGeneratedQuestions(prevBackup)
        setSelectedQuestionIds(prevSelectedBackup)
      }
      const message = err.message || "An unexpected error occurred while generating."
      setErrorMsg(message)
      toast.error(message)
      window.scrollTo({ top: 0, behavior: "auto" })
    } finally {
      clearTimeout(timer1)
      clearTimeout(timer2)
      setIsGenerating(false)
      setGenerationStep(0)
    }
  }

  // Generate missing questions — strictly respects exact deficit format, topic, dedup, and totalQuestions cap
  const handleGenerateMissing = async () => {
    const initialMissing = Math.max(0, totalQuestions - generatedQuestions.length)
    if (initialMissing <= 0 || isGeneratingMissing) return

    if (editingExamId && !activeEditRegenBatchRef.current) {
      activeEditRegenBatchRef.current =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `regen_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    }
    setIsGeneratingMissing(true)
    setErrorMsg(null)

    const dedup = new QuestionDeduplicator(
      generatedQuestions.map((q) => ({
        id: q.id,
        questionText: q.questionText,
        options: q.options,
        questionImage: q.questionImage,
      }))
    )
    let working = [...generatedQuestions]
    let addedTotal = 0
    const activeFormats = blueprintFormats.filter((f) => f.checked && Number(f.count) > 0)
    const formatAllocations = activeFormats.map((fmt) => ({
      formatId: normalizeFormatInput(fmt.id),
      formatLabel: fmt.name,
      count: Number(fmt.count) || 0,
      marks: Number(fmt.marks) || 4,
    }))
    const topicTargets = selectedTopics.map((topic) => ({
      topic,
      count: effectiveTopicCounts[topic] || 0,
    }))
    const plannedMatrix = computeTopicFormatMatrix(formatAllocations, topicTargets)

    try {
      const isCustomSectionMode = blueprintMode === "custom_sections"
      for (let pass = 0; pass < 3 && working.length < totalQuestions; pass++) {
        const missingCount = totalQuestions - working.length
        if (missingCount <= 0) break

        let canonicalFmt = "mcq_single"
        let requestCount = Math.min(missingCount, 5)
        let deficitTopic: string | null = null
        let targetFmtLabel = "MCQ"
        let targetMarks = 4
        let customInstr: string | undefined
        let metaSectionId: string | undefined
        let metaSectionName: string | undefined
        let metaFormatOption: CustomSectionFormatOption | undefined

        if (isCustomSectionMode) {
          const customDef = pickNextDeficitCustomSectionCell(customSectionPlan.cells, working)
          if (!customDef) break
          canonicalFmt = customDef.formatId
          const chunkCap = canonicalFmt === "diagram" ? 2 : 5
          requestCount = Math.min(missingCount, Math.max(1, customDef.needed), chunkCap)
          deficitTopic = customDef.targetTopic
          targetFmtLabel = customDef.formatLabel
          targetMarks = customDef.marks
          customInstr = customDef.customInstructions
          metaSectionId = customDef.sectionId
          metaSectionName = customDef.sectionName
          metaFormatOption = customDef.formatOption
        } else {
          // Pick the exact (topic, format) cell with largest remaining deficit so formats stay balanced per topic
          const byTopicFormat = new Map<string, number>()
          const byFormat = new Map<string, number>()
          const byTopic = new Map<string, number>()
          for (const q of working) {
            const norm = normalizeFormatInput(q.questionFormat || q.type || "mcq", q as any)
            const tLabel = resolveQuestionTopicLabel(q, selectedTopics, activeExamName || "General")
            byFormat.set(norm, (byFormat.get(norm) || 0) + 1)
            byTopic.set(tLabel, (byTopic.get(tLabel) || 0) + 1)
            byTopicFormat.set(`${tLabel}::${norm}`, (byTopicFormat.get(`${tLabel}::${norm}`) || 0) + 1)
          }
          const cellDef = pickNextDeficitTopicFormat(
            plannedMatrix,
            formatAllocations,
            topicTargets,
            byTopicFormat,
            byFormat,
            byTopic,
            missingCount
          )
          canonicalFmt = cellDef.formatId
          const chunkCap = canonicalFmt === "diagram" ? 2 : 5
          requestCount = Math.min(missingCount, Math.max(1, cellDef.needed), chunkCap)
          deficitTopic = cellDef.targetTopic
          const targetFmt = activeFormats.find((f) => normalizeFormatInput(f.id) === canonicalFmt) || activeFormats[0]
          targetFmtLabel = targetFmt?.name || canonicalFmt
          targetMarks = Number(targetFmt?.marks) || 4
        }

        const existingTexts = working
          .map((q) => (q.questionText || "").trim().slice(0, 220))
          .filter(Boolean)
          .slice(-80)

        const res = await fetch("/api/admin/generate-competitive-questions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            exam: activeExamName,
            grade: selectedStage || "Comprehensive",
            subject: selectedCategoryObj.title,
            chapters: deficitTopic
              ? [deficitTopic]
              : selectedTopics.length > 0
                ? selectedTopics
                : [activeExamName],
            topics: deficitTopic ? [deficitTopic] : selectedTopics,
            syllabusText: uploadedSyllabusText,
            difficulty: difficultyRatio === "custom" ? "mixed" : difficultyRatio,
            difficultyRatio: effectiveDifficultyCounts,
            difficultyCounts: sliceDifficultyDeficit(effectiveDifficultyCounts, working, requestCount),
            questionCount: requestCount,
            questionPattern: canonicalFmt,
            batchIndex: pass + working.length,
            customInstructions: customInstr || undefined,
            blueprintFormats: [
              {
                id: canonicalFmt,
                label: targetFmtLabel,
                count: requestCount,
                marks: targetMarks,
                checked: true,
              },
            ],
            marksPerQuestion: targetMarks,
            negativeMarks: negativeMarkingEnabled ? negativeMarkPenalty : 0,
            focusPYQ: true,
            isEditSession: Boolean(editingExamId),
            ...(editingExamId
              ? { editExamId, editRegenBatchId: activeEditRegenBatchRef.current || undefined }
              : {}),
            existingQuestions: existingTexts,
            isDeficitTopUp: true,
            fastPartialReturn: false,
            stream: false,
          }),
        })

        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data.success || !Array.isArray(data.questions) || data.questions.length === 0) {
          break
        }

        const remainingRoom = totalQuestions - working.length
        const uniqueNew: GeneratedQuestionItem[] = []
        for (const q of data.questions) {
          if (uniqueNew.length >= remainingRoom) break
          const candidate: GeneratedQuestionItem = {
            ...q,
            type: q.type || "mcq",
            chapter: deficitTopic || q.chapter || activeExamName,
            ...(metaSectionId
              ? {
                  sectionId: metaSectionId,
                  sectionName: metaSectionName,
                  customFormatKey: metaFormatOption,
                  customFormatLabel: metaFormatOption
                    ? resolveCustomFormatOption(metaFormatOption).shortLabel
                    : undefined,
                }
              : {}),
          }
          if (!dedup.check(candidate as any).isDuplicate) {
            dedup.add(candidate as any)
            uniqueNew.push(candidate)
          }
        }

        if (uniqueNew.length === 0) {
          break
        }

        addedTotal += uniqueNew.length
        const combined = [...working, ...uniqueNew]
        working =
          selectedTopics.length > 0 ? sortQuestionsByTopics(combined, selectedTopics) : combined
        setGeneratedQuestions(working)
        setSelectedQuestionIds(new Set(working.map((q) => q.id)))
      }

      if (addedTotal > 0) {
        if (editingExamId) {
          setHasRegeneratedQuestions(true)
          if (typeof window !== "undefined") {
            window.dispatchEvent(new Event("institute-settings-updated"))
          }
        }
        toast.success(`Generated ${addedTotal} unique question(s)! Total: ${working.length}/${totalQuestions}`)
      } else {
        toast.error("Could not generate unique remaining questions. Please try again.")
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to generate missing questions.")
    } finally {
      setIsGeneratingMissing(false)
    }
  }

  // Toggle selection
  const toggleQuestionSelection = (id: string) => {
    setSelectedQuestionIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleDeleteQuestion = (id: string) => {
    setGeneratedQuestions((prev) => prev.filter((q) => q.id !== id))
    setSelectedQuestionIds((prev) => {
      const next = new Set(prev)
      next.delete(id)
      return next
    })
  }

  const openEditQuestion = (q: GeneratedQuestionItem) => {
    const normFmt = normalizeFormatInput(q.questionFormat || q.type || "mcq", q as any)
    const isChoiceFormat = normFmt !== "fib" && normFmt !== "descriptive" && normFmt !== "true_false"
    const normalizedOptions = isChoiceFormat
      ? (() => {
          const opts = Array.isArray(q.options) ? [...q.options] : ["", "", "", ""]
          while (opts.length < 4) opts.push("")
          return opts
        })()
      : Array.isArray(q.options)
        ? [...q.options]
        : []
    const normalizedOptImgs = Array.isArray(q.optionImages) ? [...q.optionImages] : ["", "", "", ""]
    while (normalizedOptImgs.length < 4) normalizedOptImgs.push("")

    setEditingQuestion({
      _id: q.id,
      examTargets: [],
      subject: q.subject || selectedCategoryObj.title,
      classLevel: q.grade || selectedStage || "12",
      chapter: q.chapter || activeExamName || "General",
      topic: q.topic || q.chapter || "",
      isPYQ: Boolean(q.isPYQ || q.pyqReference),
      pyqYear: q.pyqYear ?? null,
      pyqReference: q.pyqReference || "",
      questionFormat: normFmt,
      type: q.type || "mcq",
      difficulty: q.difficulty || "medium",
      questionText: q.questionText || "",
      questionImage: q.questionImage || "",
      options: normalizedOptions,
      optionImages: normalizedOptImgs,
      correctAnswer: Array.isArray(q.correctAnswer)
        ? [...q.correctAnswer]
        : String(q.correctAnswer ?? ""),
      blanks: Array.isArray(q.blanks) ? q.blanks : undefined,
      explanation: q.explanation || "",
      marks: q.marks || 4,
      negativeMark: q.negativeMark ?? (negativeMarkingEnabled ? negativeMarkPenalty : 0),
    })
  }

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingQuestion) return
    const check = normalizeQuestionBeforeSave(editingQuestion)
    if (!check.ok) {
      toast.error(check.error)
      return
    }
    const q = check.question
    const id = q._id || ""
    const hasOptImgs =
      Array.isArray(q.optionImages) && q.optionImages.some((u) => Boolean(u && u.trim()))
    const cleanType: GeneratedQuestionItem["type"] =
      q.questionFormat === "mcq_multi"
        ? "mcq_multi"
        : q.questionFormat === "assertion"
          ? "assertion"
          : q.questionFormat === "diagram"
            ? "diagram"
            : q.questionFormat === "true_false"
              ? "truefalse"
              : q.questionFormat === "fib"
                ? "fillblanks"
                : q.questionFormat === "descriptive"
                  ? "descriptive"
                  : "mcq"

    setGeneratedQuestions((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              type: cleanType,
              questionFormat: q.questionFormat,
              questionText: q.questionText,
              questionImage: q.questionImage?.trim() || undefined,
              options: q.options,
              optionImages: hasOptImgs ? q.optionImages : undefined,
              blanks: q.blanks,
              correctAnswer: q.correctAnswer,
              explanation: q.explanation,
              difficulty: q.difficulty,
              chapter: q.chapter,
              topic: q.topic || q.chapter,
              subject: q.subject,
              grade: q.classLevel,
              marks: Number(q.marks) || item.marks || 4,
              negativeMark: Math.max(0, Number(q.negativeMark) || 0),
              pyqReference: q.pyqReference || undefined,
            }
          : item
      )
    )
    setEditingQuestion(null)
    toast.success("Question updated successfully")
  }

  // Topic groups for Step 4 filter pills (matches Entrance Exam subject tabs)
  const topicGroups = useMemo(() => {
    const counts = new Map<string, number>()
    for (const q of generatedQuestions) {
      const label = resolveQuestionTopicLabel(q, selectedTopics, activeExamName || "General")
      counts.set(label, (counts.get(label) || 0) + 1)
    }
    const ordered: Array<{ name: string; count: number }> = []
    const added = new Set<string>()
    for (const t of selectedTopics) {
      const cnt = counts.get(t) || 0
      if (cnt > 0) {
        ordered.push({ name: t, count: cnt })
        added.add(t)
      }
    }
    for (const [name, count] of counts.entries()) {
      if (!added.has(name)) ordered.push({ name, count })
    }
    return ordered
  }, [generatedQuestions, selectedTopics, activeExamName])

  // Format counts for filter pills in Step 4 (scoped to active topicFilter)
  const topicScopedQuestions = useMemo(() => {
    if (topicFilter === "all") return generatedQuestions
    return generatedQuestions.filter(
      (q) => resolveQuestionTopicLabel(q, selectedTopics, activeExamName || "General") === topicFilter
    )
  }, [generatedQuestions, topicFilter, selectedTopics, activeExamName])

  const formatCounts = useMemo(() => {
    const counts: Record<string, number> = { all: topicScopedQuestions.length }
    for (const q of topicScopedQuestions) {
      const norm = normalizeFormatInput(q.questionFormat || q.type || "mcq", q as any)
      const f = norm === "mcq_single" ? "mcq" : norm
      counts[f] = (counts[f] || 0) + 1
    }
    return counts
  }, [topicScopedQuestions])

  // Filter questions by both topic and format in Step 4
  const filteredQuestions = useMemo(() => {
    if (formatFilter === "all") return topicScopedQuestions
    return topicScopedQuestions.filter((q) => {
      const norm = normalizeFormatInput(q.questionFormat || q.type || "mcq", q as any)
      const f = norm === "mcq_single" ? "mcq" : norm
      return f === formatFilter || (q.questionFormat || q.type) === formatFilter
    })
  }, [topicScopedQuestions, formatFilter])

  const orderedPaperSections = useMemo(
    () =>
      groupQuestionsForPaper(filteredQuestions, {
        layoutMode: paperLayoutMode,
        formatOrder,
        topicOrder: selectedTopics,
        customSectionOrder,
        customRowOrder,
        normalizeFormat: (q) => normalizeFormatInput(q.questionFormat || q.type || "mcq", q as any),
        fallbackTopic: activeExamName || "General",
      }),
    [filteredQuestions, paperLayoutMode, formatOrder, selectedTopics, customSectionOrder, customRowOrder, activeExamName]
  )

  const orderedQuestionNumberMap = useMemo(() => {
    const orderedAll = orderQuestionsForPaper(generatedQuestions, {
      layoutMode: paperLayoutMode,
      formatOrder,
      topicOrder: selectedTopics,
      customSectionOrder,
      customRowOrder,
      normalizeFormat: (q) => normalizeFormatInput(q.questionFormat || q.type || "mcq", q as any),
      fallbackTopic: activeExamName || "General",
    })
    const map = new Map<string, number>()
    orderedAll.forEach((q, idx) => map.set(q.id, idx + 1))
    return map
  }, [generatedQuestions, paperLayoutMode, formatOrder, selectedTopics, customSectionOrder, customRowOrder, activeExamName])

  // Step 7: Final Publish Exam
  const handlePublishExam = async () => {
    if (isExamQuotaReached && !editingExamId) {
      const msg = `Exam Limit Reached: Your organization has reached the limit of ${maxExams} exams (${examCount}/${maxExams} used). Contact administrator to increase your exam quota.`
      setErrorMsg(msg)
      toast.error(msg)
      return
    }

    if (!examTitle.trim()) {
      setErrorMsg("Please enter an exam title.")
      setCurrentStep(5)
      return
    }

    const selectedQuestions = generatedQuestions.filter((q) => selectedQuestionIds.has(q.id))
    if (selectedQuestions.length === 0) {
      setErrorMsg("Please select at least one question to include in the exam.")
      setCurrentStep(4)
      return
    }

    setIsPublishing(true)
    setErrorMsg(null)

    try {
      const formattedStartTime = to24HourTime(startHour, startMinute, startPeriod)
      const formattedEndTime = to24HourTime(endHour, endMinute, endPeriod)
      const startDateTime = new Date(`${startDate}T${formattedStartTime}:00`)
      const endDateTime = new Date(`${endDate}T${formattedEndTime}:00`)

      const isNegativeEnabled = negativeMarkingEnabled

      // Format questions canonically & split cleanly into sections by question type when mixed
      const normalizedQuestions = selectedQuestions.map((q, idx) => {
        const canonical = normalizeStoredQuestion(q, idx)
        const payload = toExamQuestionPayload({
          ...canonical,
          marks: q.marks || 4,
          negativeMark: canonical.questionFormat === "descriptive" ? 0 : (isNegativeEnabled ? negativeMarkPenalty : 0),
          subject: q.subject || selectedCategoryObj.title,
          chapter: q.chapter || activeExamName,
        })
        return {
          ...payload,
          grade: q.grade || selectedStage,
          ...(q.sectionName ? { sectionName: q.sectionName } : {}),
          ...(q.customFormatLabel ? { customFormatLabel: q.customFormatLabel } : {}),
        } as any
      })

      const groupedSections = groupQuestionsForPaper(normalizedQuestions, {
        layoutMode: paperLayoutMode,
        formatOrder,
        topicOrder: selectedTopics,
        customSectionOrder,
        customRowOrder,
        normalizeFormat: (q) => normalizeFormatInput(q.questionFormat || q.type || "mcq", q as any),
        fallbackTopic: activeExamName || "General",
      })

      let runningCount = 1
      const sections =
        groupedSections.length > 0
          ? groupedSections.map((group) => {
              const qs = group.subsections.flatMap((sub) => sub.questions)
              const startNum = runningCount
              const endNum = runningCount + qs.length - 1
              runningCount = endNum + 1
              const allDescriptive = qs.every((q) => q.type === "descriptive")
              const dominantType = qs[0]?.type || "mcq"
              return {
                name:
                  groupedSections.length === 1 && paperLayoutMode === "by_format"
                    ? `${activeExamName} (${selectedStage})`
                    : group.title,
                ...(paperLayoutMode === "by_topic" ? { subject: group.title } : {}),
                type: dominantType,
                questionRange: `${startNum}-${endNum}`,
                negativeMarking: allDescriptive ? false : isNegativeEnabled,
                sectionNegativeMark: allDescriptive
                  ? 0
                  : isNegativeEnabled
                    ? negativeMarkPenalty
                    : 0,
                questions: qs,
              }
            })
          : [
              {
                name: `${activeExamName} (${selectedStage})`,
                type: normalizedQuestions[0]?.type || "mcq",
                questionRange: `1-${normalizedQuestions.length}`,
                negativeMarking: isNegativeEnabled,
                sectionNegativeMark: isNegativeEnabled ? negativeMarkPenalty : 0,
                questions: normalizedQuestions,
              },
            ]

      const endpoint = editingExamId ? `/api/exams/${editingExamId}` : "/api/exams"
      const method = editingExamId ? "PUT" : "POST"

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          ...(editingExamId
            ? {
                regeneratedQuestions: hasRegeneratedQuestions,
                editRegenBatchId: activeEditRegenBatchRef.current || undefined,
              }
            : {}),
          title: examTitle.trim(),
          examType: "OTHER",
          subject: selectedCategoryObj.title,
          class: selectedStage,
          duration: examDuration,
          questionsPerMin: questionsPerMinute ? Number(questionsPerMinute) : undefined,
          totalMarks: examTotalMarks || totalCalculatedMarks,
          passMarks: passMarks || Math.round((examTotalMarks || totalCalculatedMarks) * 0.4),
          description: examAbout.trim(),
          instructions: (instructionsList && instructionsList.length > 0 ? instructionsList : [
            "Read all questions carefully before answering.",
            "Do not switch tabs or exit the exam screen during the test.",
            "Ensure you have completed all required questions before finishing the exam.",
          ]).flatMap((line) => String(line || "").split(/\r?\n+/)).map((s) => s.trim()).filter(Boolean),
          sections,
          proctoring: {
            enabled: proctoringSettings.faceDetection || proctoringSettings.tabSwitchPrevention || proctoringSettings.enforceFullscreen || proctoringSettings.aiStatusAnalysis,
            faceDetection: proctoringSettings.faceDetection,
            tabSwitch: proctoringSettings.tabSwitchPrevention,
            fullscreenExit: proctoringSettings.enforceFullscreen,
            maxWarnings: Math.min(50, Math.max(1, Math.round(Number(proctoringSettings.maxWarnings) || 3))),
          },
          schedule: {
            startDate: startDateTime.toISOString(),
            endDate: endDateTime.toISOString(),
            startTime: formattedStartTime,
            endTime: formattedEndTime,
            isScheduled: true,
          },
          settings: {
            randomize: evalSettings.randomizeQuestions,
            showResults: evalSettings.showResultsImmediately,
            allowReview: evalSettings.allowReview,
            negativeMarking: isNegativeEnabled,
            allowCalculator: evalSettings.allowCalculator,
            enableCalculator: evalSettings.allowCalculator,
            startDate: startDateTime.toISOString(),
            startTime: formattedStartTime,
            endDate: endDateTime.toISOString(),
            endTime: formattedEndTime,
            shuffleQuestions: evalSettings.randomizeQuestions,
            shuffleOptions: evalSettings.randomizeQuestions,
            proctoring: {
              faceDetection: proctoringSettings.faceDetection,
              tabSwitch: proctoringSettings.tabSwitchPrevention,
              tabSwitchPrevention: proctoringSettings.tabSwitchPrevention,
              fullscreen: proctoringSettings.enforceFullscreen,
              enforceFullscreen: proctoringSettings.enforceFullscreen,
              aiProctoring: proctoringSettings.aiStatusAnalysis,
              aiStatusAnalysis: proctoringSettings.aiStatusAnalysis,
              maxWarnings: Math.min(50, Math.max(1, Math.round(Number(proctoringSettings.maxWarnings) || 3))),
            },
          },
          status: "active",
        }),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to publish exam")

      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("institute-settings-updated"))
      }
      toast.success(editingExamId ? "Exam paper updated successfully!" : "Exam paper published successfully!")
      router.push("/admin/exams")
    } catch (err: any) {
      toast.error(err.message || "Failed to publish exam")
      setErrorMsg("Error publishing exam: " + err.message)
    } finally {
      setIsPublishing(false)
    }
  }

  const handleNextStep = () => {
    if (currentStep === 1 && !selectedCategory) return
    if (currentStep === 2 && !activeExamName.trim()) return
    if (currentStep === 3) {
      if (generatedQuestions.length > 0) {
        setCurrentStep(4)
        window.scrollTo({ top: 0, behavior: "smooth" })
        return
      }
      handleGenerateQuestions()
      return
    }
    if (currentStep === 4 && selectedQuestionIds.size === 0) {
      setErrorMsg("Please select at least one question to proceed.")
      return
    }

    setCurrentStep((prev) => Math.min(prev + 1, STEPS.length))
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  const handleBack = () => {
    if (currentStep > 1) {
      setCurrentStep((p) => p - 1)
      window.scrollTo({ top: 0, behavior: "smooth" })
    } else {
      router.push("/admin")
    }
  }

  const handleSelectExamItem = (examName: string) => {
    setSelectedExam(examName)
    setIsCustomExam(false)
    setExamDropdownOpen(false)
    setExamSearchQuery("")
  }

  const handleSelectCustomManual = () => {
    setIsCustomExam(true)
    setSelectedExam("")
    setExamDropdownOpen(false)
  }

  if (isExamQuotaReached && !editingExamId) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-8 text-center bg-[#F8FAFC]">
        <div className="w-16 h-16 rounded-2xl bg-[#eaf0f8] text-[#324158] flex items-center justify-center mb-4 border border-[#324158]/20 shadow-sm">
          <Lock className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-[#324158] mb-2">Exam Quota Reached</h2>
        <p className="text-gray-500 max-w-md text-sm mb-6 leading-relaxed">
          Your coaching institute has reached its maximum exam creation limit ({examCount}/{maxExams} exams created). New exam creation is disabled. Please contact your platform administrator to increase your exam quota.
        </p>
        <Link
          href="/admin/exams"
          className="px-6 py-2.5 bg-[#2D3A4A] hover:bg-[#1e2a38] text-white rounded-xl text-sm font-medium transition-colors shadow-sm"
        >
          Return to Exams
        </Link>
      </div>
    )
  }

  if (hasOtherExamsAccess === false) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-8 text-center">
        <div className="w-16 h-16 rounded-2xl bg-[#eaf0f8] text-[#324158] flex items-center justify-center mb-4 border border-[#324158]/20 shadow-sm">
          <Lock className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-[#324158] mb-2">Access Restricted</h2>
        <p className="text-gray-500 max-w-md text-sm mb-6 leading-relaxed">
          Your coaching institute does not have permission to access the Other Exam Section. Please contact your administrator to enable this module.
        </p>
        <Link
          href="/admin"
          className="px-6 py-2.5 bg-[#2D3A4A] hover:bg-[#1e2a38] text-white rounded-xl text-sm font-medium transition-colors shadow-sm"
        >
          Return to Dashboard
        </Link>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-12 pt-6 sm:pt-8">
      <div className="mx-auto max-w-[1400px] px-3 sm:px-8 lg:px-10">
        {/* ─── Breadcrumbs ─── */}
        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 mb-2">
          <Link href="/admin/exams" className="hover:text-slate-900 transition-colors">
            Exams
          </Link>
          <span>/</span>
          <span className="text-slate-900 font-semibold">Other Exam</span>
        </div>

        {/* ─── Studio Title & Badges Header ─── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-5">
          <div>
            <h1 className="text-lg sm:text-xl font-medium tracking-tight text-slate-900">
              Other Exam Section
            </h1>
            <p className="sm:hidden text-xs text-slate-500 mt-0.5">
              Step {currentStep} of {STEPS.length}: {STEPS.find((s) => s.step === currentStep)?.label}
            </p>
          </div>
        </div>

        {editingExamId && (
          <div className="mb-3 px-3.5 py-2 rounded-xl bg-[#eaf0f8] border border-[#324158]/20 text-[#324158] text-xs flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#324158] animate-pulse" />
              <span>
                <strong>Editing Mode:</strong> Updating existing exam <strong>&quot;{examTitle || activeExamName}&quot;</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingExamId(null)
                router.push("/admin/other-exams")
              }}
              className="text-[#324158] hover:text-[#1E293B] font-semibold underline cursor-pointer text-xs"
            >
              Cancel Edit
            </button>
          </div>
        )}

        {/* Error Notification */}
        {errorMsg && (
          <div className="mb-3.5 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm flex items-center justify-between shadow-xs">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span className="font-medium">{errorMsg}</span>
            </div>
            <button
              onClick={() => setErrorMsg(null)}
              className="text-red-500 hover:text-red-800 font-medium p-1 cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {/* ─── 7-Step Flow Stepper ─── */}
        <FlowStepper
          steps={STEPS}
          currentStep={currentStep}
          canClickStep={() => !isGenerating}
          onStepClick={(step) => {
            setCurrentStep(step)
            window.scrollTo({ top: 0, behavior: "smooth" })
          }}
        />

        {/* ─── STEP 1: SELECT CATEGORY (13 PDF Sectors) ─── */}
        {currentStep === 1 && (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 pb-6 shadow-xs relative z-20 space-y-4 sm:space-y-5 animate-in fade-in duration-200">
            {/* Header with STEP 1 and Search Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">
                  Select Category
                </h2>
              </div>

              {/* Search Bar */}
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search category"
                  className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-slate-800 focus:ring-1 focus:ring-slate-800 transition-all shadow-2xs"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Grid of 13 Categories (3 Columns) */}
            {filteredCategories.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-xs sm:text-sm">
                No categories found matching &quot;{searchQuery}&quot;
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
                {filteredCategories.map((cat) => {
                  const isSelected = selectedCategory === cat.id
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setSelectedCategory(cat.id)
                        setSelectedExam("")
                        setIsCustomExam(false)
                      }}
                      className={`group relative text-center flex items-center justify-center min-h-[52px] sm:min-h-[56px] px-3.5 py-2.5 rounded-xl transition-all duration-150 cursor-pointer ${
                        isSelected
                          ? "bg-slate-50/90 border-2 border-slate-900 shadow-xs"
                          : "bg-white border border-slate-200/90 hover:border-slate-300 hover:bg-slate-50/50 shadow-2xs hover:shadow-xs"
                      }`}
                    >
                      {cat.id === "other_exams" ? (
                        <div className="text-center leading-tight py-0.5">
                          <div className={`text-[11.5px] sm:text-xs tracking-tight ${isSelected ? "text-slate-950 font-bold" : "text-slate-800 font-medium group-hover:text-slate-950"}`}>
                            Other Exams
                          </div>
                          <div className={`text-[10px] mt-0.5 ${isSelected ? "text-slate-700 font-medium" : "text-slate-500 font-normal"}`}>
                            (All Competitive Exams)
                          </div>
                        </div>
                      ) : (
                        <span
                          className={`text-[11.5px] sm:text-xs transition-colors text-center leading-snug tracking-tight ${
                            isSelected ? "text-slate-950 font-bold" : "text-slate-800 font-medium group-hover:text-slate-950"
                          }`}
                        >
                          {cat.title}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            )}

            {/* Bottom Action Bar */}
            <div className="pt-4 sm:pt-5 border-t border-slate-100 flex items-center justify-between">
              <button
                type="button"
                onClick={handleBack}
                className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold shadow-2xs transition-all cursor-pointer"
              >
                Back
              </button>

              <div className="flex items-center gap-2.5">
                {generatedQuestions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentStep(4)
                      window.scrollTo({ top: 0, behavior: "smooth" })
                    }}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-medium text-xs sm:text-sm flex items-center gap-2 shadow-2xs transition-all cursor-pointer"
                  >
                    <span>Skip to Questions ({generatedQuestions.length})</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleNextStep}
                  disabled={!selectedCategory}
                  className="px-6 py-2.5 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-white text-xs sm:text-sm font-semibold shadow-sm flex items-center gap-2 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:shadow-md"
                >
                  <span>Next Step</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ─── STEP 2: SELECT EXAM (Searchable Dropdown + Stages) ─── */}
        {currentStep === 2 && (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 pb-6 shadow-xs relative z-20 space-y-4 sm:space-y-5 animate-in fade-in duration-200">
            {/* Header: Title & Selected Category Pill Badge */}
            <div>
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">
                Select Exam
              </h2>

              {/* Selected Category Pill */}
              <div className="flex items-center gap-2 mt-1.5">
                <span className="text-xs font-medium text-slate-500">Selected Category:</span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-800 text-xs font-semibold border border-slate-200">
                  <span>{selectedCategoryObj.title.replace("\n", " ")}</span>
                  <button
                    type="button"
                    onClick={() => setCurrentStep(1)}
                    className="text-slate-400 hover:text-slate-800 ml-0.5 cursor-pointer"
                    title="Change category"
                  >
                    <Edit2 className="w-3 h-3" />
                  </button>
                </span>
              </div>
            </div>

            {/* Choose Exam Section */}
            <div className="max-w-3xl space-y-3.5 pt-0.5">
              <div className="space-y-1.5" ref={dropdownRef}>
                <label className="text-xs sm:text-sm font-semibold text-slate-900 block">
                  Choose Exam <span className="text-red-500">*</span>
                </label>

                {/* Custom Searchable Dropdown */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setExamDropdownOpen((p) => !p)}
                    className={`w-full px-4 py-2.5 sm:py-3 rounded-xl border text-left flex items-center justify-between text-xs sm:text-sm transition-all cursor-pointer bg-white ${
                      examDropdownOpen
                        ? "border-slate-900 ring-1 ring-slate-900"
                        : "border-slate-300 hover:border-slate-400"
                    }`}
                  >
                    <span className={activeExamName ? "text-slate-900 font-semibold" : "text-slate-500"}>
                      {activeExamName || "Select an exam"}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-500 transition-transform duration-150 ${
                        examDropdownOpen ? "rotate-180 text-slate-900" : ""
                      }`}
                    />
                  </button>

                  {/* Dropdown Menu Panel (In-flow expansion so it NEVER gets cut off or hidden at the bottom) */}
                  {examDropdownOpen && (
                    <div className="mt-2 relative w-full bg-white border border-slate-200 rounded-xl shadow-lg z-30 overflow-hidden animate-in fade-in duration-150">
                      {/* Sticky Search inside dropdown */}
                      <div className="sticky top-0 p-2.5 border-b border-slate-100 bg-white z-10">
                        <div className="relative">
                          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                          <input
                            type="text"
                            value={examSearchQuery}
                            onChange={(e) => setExamSearchQuery(e.target.value)}
                            placeholder="Search exam..."
                            autoFocus
                            className="w-full pl-8 pr-7 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-slate-800"
                          />
                          {examSearchQuery && (
                            <button
                              type="button"
                              onClick={() => setExamSearchQuery("")}
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Scrollable Exams List with comfortable height */}
                      <div className="max-h-[220px] sm:max-h-[240px] overflow-y-auto divide-y divide-slate-50 [scrollbar-width:thin]">
                        {currentCategoryExams.length === 0 ? (
                          <div className="px-4 py-8 text-center text-xs text-slate-400">
                            No exams found matching &quot;{examSearchQuery}&quot;
                          </div>
                        ) : (
                          currentCategoryExams.map((examName) => {
                            const isItemSelected = !isCustomExam && selectedExam === examName
                            return (
                              <button
                                key={examName}
                                type="button"
                                onClick={() => handleSelectExamItem(examName)}
                                className={`w-full px-4 py-2.5 text-left text-xs sm:text-sm flex items-center justify-between transition-colors cursor-pointer ${
                                  isItemSelected
                                    ? "bg-slate-50 font-bold text-slate-950"
                                    : "text-slate-700 hover:bg-slate-50/80 hover:text-slate-900 font-medium"
                                }`}
                              >
                                <span>{examName}</span>
                                {isItemSelected && <Check className="w-4 h-4 text-slate-900 stroke-[2.5]" />}
                              </button>
                            )
                          })
                        )}
                      </div>

                      {/* Sticky Bottom Row: Type Exam Manually (Clean & NEVER cut off) */}
                      <div
                        onClick={handleSelectCustomManual}
                        className="sticky bottom-0 px-4 py-3 pb-3.5 bg-slate-50 border-t border-slate-200 hover:bg-slate-100 transition-colors cursor-pointer flex items-center justify-between z-10"
                      >
                        <div className="text-left leading-normal">
                          <div className="text-xs sm:text-sm font-semibold text-slate-900">
                            Type Exam Manually
                          </div>
                          <div className="text-[11px] text-slate-500 font-normal">
                            Can&apos;t find your exam in the list? Enter custom name
                          </div>
                        </div>
                        <span className="text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 px-2.5 py-1 rounded-full shadow-2xs shrink-0 hidden sm:inline-block">
                          Custom Exam
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* If "Other (Type Exam Manually)" selected */}
                {isCustomExam && (
                  <div className="p-4 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-2 mt-3 animate-in fade-in duration-150">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-800">
                        Enter Custom Examination Name:
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsCustomExam(false)
                          setCustomExamInput("")
                        }}
                        className="text-xs text-slate-500 hover:text-slate-800 underline cursor-pointer"
                      >
                        Choose from standard list
                      </button>
                    </div>
                    <input
                      type="text"
                      value={customExamInput}
                      onChange={(e) => setCustomExamInput(e.target.value)}
                      placeholder="e.g. KV Scholarship Test 2026, State Talent Search..."
                      autoFocus
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-800 focus:ring-1 focus:ring-slate-800 shadow-2xs"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Action Bar */}
            <div className="pt-4 sm:pt-5 border-t border-slate-100 flex items-center justify-between">
              <button
                type="button"
                onClick={handleBack}
                className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold shadow-2xs transition-all cursor-pointer"
              >
                Back
              </button>

              <div className="flex items-center gap-2.5">
                {generatedQuestions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentStep(4)
                      window.scrollTo({ top: 0, behavior: "smooth" })
                    }}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-medium text-xs sm:text-sm flex items-center gap-2 shadow-2xs transition-all cursor-pointer"
                  >
                    <span>Skip to Questions ({generatedQuestions.length})</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleNextStep}
                  disabled={!activeExamName.trim()}
                  className="px-6 py-2.5 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-white text-xs sm:text-sm font-semibold shadow-sm flex items-center gap-2 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:shadow-md"
                >
                  <span>Configure Blueprint</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ─── STEP 3: CONFIGURE QUESTION BLUEPRINT & SYLLABUS (Page 8 of PDF) ─── */}
        {currentStep === 3 && (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-7 pb-24 shadow-xs relative z-20 space-y-6 animate-in fade-in duration-200">
            {/* Header: Exam Summary & Blueprint Title */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-900">
                  Configure Syllabus Material & Question Distribution
                </h2>
                <div className="flex flex-wrap items-center gap-2 mt-1.5">
                  <span className="text-xs text-slate-500">Target:</span>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-800 text-xs font-semibold">
                    {activeExamName}
                  </span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#eaf0f8] text-[#324158] border border-[#324158]/20 text-[11px] font-medium">
                    {selectedStage}
                  </span>
                </div>
              </div>

              {/* Live Metric Badges */}
              <div className="flex items-center gap-3">
                <div className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-center">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Total Questions</span>
                  <span className="text-base font-bold text-slate-900">{totalQuestions}</span>
                </div>
                <div className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-center">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Total Marks</span>
                  <span className="text-base font-bold text-slate-900">{totalCalculatedMarks}</span>
                </div>
              </div>
            </div>

            {/* Syllabus Topics & PDF Upload Section */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50/60 border border-slate-200/80">
              {/* Left: Custom Topics */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-900 block">
                  Specific Topics / Chapters / Notes:
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={manualTopicInput}
                    onChange={(e) => setManualTopicInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === ",") {
                        e.preventDefault()
                        handleAddTopic()
                      }
                    }}
                    placeholder="Type topic & press Enter (e.g. Reasoning, Quantitative, General Science)..."
                    className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-slate-800"
                  />
                  <button
                    type="button"
                    onClick={handleAddTopic}
                    className="px-3 py-2 rounded-lg bg-slate-800 text-white text-xs font-medium hover:bg-slate-900 cursor-pointer"
                  >
                    Add
                  </button>
                </div>

                {/* Topic Badges */}
                {selectedTopics.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {selectedTopics.map((topic) => (
                      <span
                        key={topic}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-800 text-xs font-medium shadow-2xs"
                      >
                        <span>{topic}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveTopic(topic)}
                          className="text-slate-400 hover:text-red-500"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {/* Quick One-Click Topic Suggestions */}
                <div className="pt-2 border-t border-slate-200/60">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block mb-1.5">
                    Quick Suggestions (Click to add):
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      "Mental Ability Test (MAT)",
                      "Scholastic Aptitude (SAT)",
                      "General Science",
                      "Mathematics & Algebra",
                      "Reasoning & Logic",
                      "Quantitative Aptitude",
                      "General Awareness & GK",
                      "Indian Polity & Governance",
                      "Modern History & Geography",
                      "English Comprehension",
                    ].map((sug) => {
                      const isAdded = selectedTopics.includes(sug)
                      return (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => {
                            if (isAdded) {
                              handleRemoveTopic(sug)
                            } else {
                              applyAddedTopics([sug])
                            }
                          }}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-medium transition-all cursor-pointer ${
                            isAdded
                              ? "bg-slate-900 text-white font-semibold"
                              : "bg-white border border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50"
                          }`}
                        >
                          {isAdded ? "✓ " : "+ "}
                          {sug}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>

              {/* Right: Upload Syllabus PDF */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-900 block">
                  Optional: Upload Official Syllabus PDF:
                </label>
                <input
                  ref={pdfInputRef}
                  type="file"
                  accept=".pdf"
                  onChange={handlePdfUpload}
                  className="hidden"
                  id="syllabus-pdf-upload"
                />

                {uploadedPdf ? (
                  <div className="p-3 rounded-lg bg-white border border-[#324158]/20 flex items-center justify-between shadow-2xs">
                    <div className="flex items-center gap-2">
                      <FileCheck2 className="w-4 h-4 text-[#324158]" />
                      <div className="overflow-hidden">
                        <span className="text-xs font-semibold text-slate-900 block truncate max-w-[200px]">
                          {uploadedPdf.name}
                        </span>
                        <span className="text-[10px] text-[#324158]">Syllabus PDF Active</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setUploadedPdf(null)
                        setUploadedSyllabusText("")
                      }}
                      className="text-slate-400 hover:text-red-600 p-1"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <label
                    htmlFor="syllabus-pdf-upload"
                    className="p-3 rounded-lg border-2 border-dashed border-slate-200 hover:border-slate-400 bg-white flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    {isUploadingPdf ? (
                      <Loader2 className="w-4 h-4 animate-spin text-slate-600" />
                    ) : (
                      <Upload className="w-4 h-4 text-slate-500" />
                    )}
                    <span className="text-xs text-slate-600 font-medium">
                      {isUploadingPdf ? "Parsing syllabus PDF..." : "Upload Official Syllabus or Notification PDF"}
                    </span>
                  </label>
                )}
              </div>
            </div>

            {/* Blueprint Mode Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200">
                <button
                  type="button"
                  onClick={() => switchBlueprintMode("standard")}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    blueprintMode === "standard"
                      ? "bg-[#1E293B] text-white shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Standard Blueprint
                </button>
                <button
                  type="button"
                  onClick={() => switchBlueprintMode("custom_sections")}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    blueprintMode === "custom_sections"
                      ? "bg-[#1E293B] text-white shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Custom Sections (Per Topic)
                </button>
              </div>
              {blueprintMode === "custom_sections" && (
                <span className="text-[11px] font-medium text-[#324158]">
                  Assign exact question types (incl. Diagram &amp; Numerical) and counts per topic &amp; section.
                </span>
              )}
            </div>

            {/* Custom Section-Wise Per-Topic Builder */}
            {blueprintMode === "custom_sections" && (
              <div className="space-y-4">
                {customSections.map((sec, secIdx) => {
                  const secQTotal = sec.rows.reduce(
                    (sum, r) => sum + (r.topic.trim() ? Math.max(0, Math.round(Number(r.count) || 0)) : 0),
                    0
                  )
                  const secMarksTotal = sec.rows.reduce(
                    (sum, r) =>
                      sum +
                      (r.topic.trim()
                        ? Math.max(0, Math.round(Number(r.count) || 0)) * Math.max(1, Number(r.marks) || 1)
                        : 0),
                    0
                  )
                  return (
                    <div
                      key={sec.id}
                      className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs"
                    >
                      <div className="px-4 py-2.5 bg-[#eaf0f8] border-b border-[#324158]/20 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                          <span className="w-6 h-6 rounded-full bg-[#324158] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                            {secIdx + 1}
                          </span>
                          <input
                            type="text"
                            value={sec.name}
                            onChange={(e) => renameCustomSection(sec.id, e.target.value)}
                            placeholder={`Section ${String.fromCharCode(65 + (secIdx % 26))}`}
                            className="h-8 px-2.5 rounded-lg border border-[#324158]/25 bg-white text-xs sm:text-sm font-bold text-[#324158] focus:outline-none focus:ring-2 focus:ring-[#324158]/20 w-48 sm:w-64"
                          />
                          <span className="px-2 py-0.5 rounded-md bg-white border border-[#324158]/20 text-[11px] font-bold text-[#324158] tabular-nums shrink-0">
                            {secQTotal} Q · {secMarksTotal} Marks
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={secIdx === 0}
                            onClick={() => moveCustomSection(secIdx, -1)}
                            title="Move section up"
                            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={secIdx === customSections.length - 1}
                            onClick={() => moveCustomSection(secIdx, 1)}
                            title="Move section down"
                            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          {customSections.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeCustomSection(sec.id)}
                              title="Delete section"
                              className="p-1.5 rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="p-3 sm:p-4 space-y-2.5">
                        {sec.rows.length > 0 && (
                          <div className="hidden md:grid grid-cols-12 gap-2.5 px-2 text-[11px] font-bold text-slate-600">
                            <span className="col-span-1 text-center">Order</span>
                            <span className="col-span-3">Topic</span>
                            <span className="col-span-3">Question Type</span>
                            <span className="col-span-2 text-center">Questions</span>
                            <span className="col-span-1 text-center">Marks/Q</span>
                            <span className="col-span-1 text-right">Total</span>
                            <span className="col-span-1 text-right">Del</span>
                          </div>
                        )}

                        {sec.rows.map((row, rowIdx) => {
                          const rowSub =
                            Math.max(0, Math.round(Number(row.count) || 0)) *
                            Math.max(1, Number(row.marks) || 1)
                          const inTopicList =
                            selectedTopics.length > 0 &&
                            (!row.topic || selectedTopics.includes(row.topic))

                          return (
                            <div
                              key={row.id}
                              className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center p-2 rounded-lg bg-slate-50/70 border border-slate-200/80"
                            >
                              <div className="md:col-span-1 flex items-center justify-start md:justify-center gap-0.5">
                                <button
                                  type="button"
                                  disabled={rowIdx === 0}
                                  onClick={() => moveCustomSectionRow(sec.id, rowIdx, -1)}
                                  title="Move row up"
                                  aria-label="Move row up"
                                  className="p-1 rounded border border-slate-200 bg-white text-slate-500 hover:text-slate-900 hover:bg-slate-50 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={rowIdx === sec.rows.length - 1}
                                  onClick={() => moveCustomSectionRow(sec.id, rowIdx, 1)}
                                  title="Move row down"
                                  aria-label="Move row down"
                                  className="p-1 rounded border border-slate-200 bg-white text-slate-500 hover:text-slate-900 hover:bg-slate-50 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                              </div>

                              <div className="md:col-span-3">
                                {inTopicList ? (
                                  <select
                                    value={row.topic}
                                    onChange={(e) =>
                                      updateCustomSectionRow(sec.id, row.id, { topic: e.target.value })
                                    }
                                    aria-label="Topic"
                                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:border-[#324158]"
                                  >
                                    <option value="">Select topic...</option>
                                    {selectedTopics.map((t) => (
                                      <option key={t} value={t}>
                                        {t}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <input
                                    type="text"
                                    value={row.topic}
                                    onChange={(e) =>
                                      updateCustomSectionRow(sec.id, row.id, { topic: e.target.value })
                                    }
                                    placeholder="e.g. Math, Bio, Physics"
                                    aria-label="Topic"
                                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:border-[#324158]"
                                  />
                                )}
                              </div>

                              <div className="md:col-span-3">
                                <select
                                  value={row.formatOption}
                                  onChange={(e) =>
                                    updateCustomSectionRow(sec.id, row.id, {
                                      formatOption: e.target.value as CustomSectionFormatOption,
                                    })
                                  }
                                  aria-label="Question type"
                                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#324158]"
                                >
                                  {CUSTOM_SECTION_FORMAT_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div className="md:col-span-2 flex items-center justify-between md:justify-center gap-1.5">
                                <span className="md:hidden text-[11px] font-semibold text-slate-500">
                                  Questions:
                                </span>
                                <input
                                  type="number"
                                  min={0}
                                  max={200}
                                  value={row.count}
                                  onFocus={(e) => e.target.select()}
                                  onChange={(e) =>
                                    updateCustomSectionRow(sec.id, row.id, {
                                      count: Math.min(200, Math.max(0, parseInt(e.target.value) || 0)),
                                    })
                                  }
                                  aria-label="Question count"
                                  className="w-20 h-9 px-2 text-center rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-bold text-slate-900 tabular-nums focus:outline-none focus:border-[#324158]"
                                />
                              </div>

                              <div className="md:col-span-1 flex items-center justify-between md:justify-center gap-1.5">
                                <span className="md:hidden text-[11px] font-semibold text-slate-500">
                                  Marks/Q:
                                </span>
                                <input
                                  type="number"
                                  min={1}
                                  max={50}
                                  value={row.marks}
                                  onFocus={(e) => e.target.select()}
                                  onChange={(e) =>
                                    updateCustomSectionRow(sec.id, row.id, {
                                      marks: Math.min(50, Math.max(1, parseInt(e.target.value) || 1)),
                                    })
                                  }
                                  aria-label="Marks per question"
                                  className="w-16 h-9 px-1.5 text-center rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-bold text-slate-900 tabular-nums focus:outline-none focus:border-[#324158]"
                                />
                              </div>

                              <div className="md:col-span-1 flex items-center justify-between md:justify-end text-xs font-bold text-slate-800 tabular-nums">
                                <span className="md:hidden text-[11px] font-semibold text-slate-500">
                                  Total Marks:
                                </span>
                                <span>{rowSub}</span>
                              </div>

                              <div className="md:col-span-1 flex justify-end">
                                <button
                                  type="button"
                                  onClick={() => removeCustomSectionRow(sec.id, row.id)}
                                  title="Remove row"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          )
                        })}

                        <button
                          type="button"
                          onClick={() => addCustomSectionRow(sec.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-[#324158]/35 bg-[#eaf0f8]/50 hover:bg-[#eaf0f8] text-xs font-semibold text-[#324158] cursor-pointer transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Topic / Type Row</span>
                        </button>
                      </div>
                    </div>
                  )
                })}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={addCustomSection}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#324158]/30 bg-white hover:bg-[#eaf0f8] text-xs sm:text-sm font-semibold text-[#324158] cursor-pointer shadow-2xs transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add New Section</span>
                  </button>

                  {customSectionTopicSummary.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {customSectionTopicSummary.map((item) => (
                        <span
                          key={item.topic}
                          className="px-2.5 py-1 rounded-lg bg-[#eaf0f8] border border-[#324158]/20 text-[11px] font-semibold text-[#324158]"
                        >
                          {item.topic}: {item.total} Q ({item.parts.join(", ")})
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Per-Topic Question Count Allocation & Order (Standard Blueprint mode) */}
            {blueprintMode === "standard" && selectedTopics.length > 0 && (
              <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                    Set How Many Questions per Topic
                  </h4>

                  <div className="flex flex-wrap items-center gap-2">
                    {selectedTopics.length > 1 && (
                      <button
                        type="button"
                        onClick={handleSplitTopicCountsEvenly}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-[#324158] cursor-pointer"
                      >
                        Split Evenly
                      </button>
                    )}
                    <span
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold tabular-nums ${
                        hasTopicCountMismatch
                          ? "bg-rose-50 border-rose-200 text-rose-700"
                          : "bg-[#eaf0f8] border-[#324158]/20 text-[#324158]"
                      }`}
                    >
                      Allocated: {totalTopicAllocated} / {totalQuestions} Q
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200/80 overflow-hidden bg-white">
                  <div className="hidden sm:grid grid-cols-12 gap-3 px-4 py-2.5 bg-slate-50 border-b border-slate-200/80 text-[11px] font-bold text-slate-700">
                    <span className="col-span-2">Order</span>
                    <span className="col-span-6">Topic</span>
                    <span className="col-span-3 text-center">Questions Count</span>
                    <span className="col-span-1 text-right">Remove</span>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {selectedTopics.map((topic, idx) => {
                      const val = effectiveTopicCounts[topic] ?? 0
                      const draftVal =
                        topicCountDrafts[topic] !== undefined
                          ? topicCountDrafts[topic]
                          : String(val)
                      return (
                        <div
                          key={topic}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 px-4 py-2.5 items-center"
                        >
                          <div className="sm:col-span-2 flex items-center gap-1.5">
                            <span className="w-6 h-6 rounded-full bg-[#324158] text-white text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                              {idx + 1}
                            </span>
                            {selectedTopics.length > 1 && (
                              <div className="flex items-center gap-0.5">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => moveTopicRow(idx, -1)}
                                  title="Move topic up"
                                  aria-label={`Move ${topic} up`}
                                  className="p-1 rounded border border-slate-200 bg-white text-slate-500 hover:text-slate-900 hover:bg-slate-50 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === selectedTopics.length - 1}
                                  onClick={() => moveTopicRow(idx, 1)}
                                  title="Move topic down"
                                  aria-label={`Move ${topic} down`}
                                  className="p-1 rounded border border-slate-200 bg-white text-slate-500 hover:text-slate-900 hover:bg-slate-50 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>

                          <div className="sm:col-span-6 min-w-0">
                            <span className="text-xs sm:text-sm font-semibold text-slate-800 break-words">
                              {topic}
                            </span>
                          </div>

                          <div className="sm:col-span-3 flex items-center justify-between sm:justify-center gap-2">
                            <span className="sm:hidden text-[11px] font-semibold text-slate-500">
                              Questions:
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={200}
                              value={draftVal}
                              onFocus={(e) => e.target.select()}
                              aria-label={`${topic} questions count`}
                              onChange={(e) => {
                                const raw = e.target.value
                                setHasCustomTopicCounts(true)
                                setTopicCountDrafts((prev) => ({
                                  ...prev,
                                  [topic]: raw,
                                }))
                                const parsed = Math.round(Number(raw))
                                if (raw.trim() !== "" && Number.isFinite(parsed) && parsed >= 0) {
                                  setTopicCounts((prev) => ({
                                    ...resolveEffectiveTopicCounts(
                                      selectedTopics,
                                      hasCustomTopicCounts ? prev : {},
                                      totalQuestions
                                    ),
                                    [topic]: Math.min(200, parsed),
                                  }))
                                }
                              }}
                              onBlur={() => {
                                const resolved = Math.min(
                                  200,
                                  Math.max(0, Math.round(Number(topicCountDrafts[topic] ?? val) || 0))
                                )
                                setTopicCounts((prev) => ({
                                  ...resolveEffectiveTopicCounts(
                                    selectedTopics,
                                    hasCustomTopicCounts ? prev : {},
                                    totalQuestions
                                  ),
                                  [topic]: resolved,
                                }))
                                setTopicCountDrafts((prev) => {
                                  const next = { ...prev }
                                  delete next[topic]
                                  return next
                                })
                              }}
                              className="w-24 h-9 px-2 text-center rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-bold text-slate-800 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#324158]/15 focus:border-[#324158]"
                            />
                          </div>

                          <div className="sm:col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => handleRemoveTopic(topic)}
                              title="Remove topic"
                              className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Editable Question Formats Table (Standard Blueprint mode) */}
            {blueprintMode === "standard" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <span className="text-xs sm:text-sm font-semibold text-slate-900">
                  Question Format Breakdown (Page 8 Blueprint)
                </span>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-500">Paper / PDF Order:</span>
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setPaperLayoutMode("by_format")}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                        paperLayoutMode === "by_format"
                          ? "bg-[#1E293B] text-white shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      By Format (Section-wise)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaperLayoutMode("by_topic")}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                        paperLayoutMode === "by_topic"
                          ? "bg-[#1E293B] text-white shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      By Topic (Subject-wise)
                    </button>
                  </div>
                </div>
              </div>

              {layoutPreviewText && (
                <div className="px-3 py-1.5 rounded-lg bg-[#eaf0f8] border border-[#324158]/20 text-[11px] text-[#324158] font-medium flex flex-wrap items-center gap-1.5">
                  <span className="font-bold">PDF Order:</span>
                  <span>{layoutPreviewText}</span>
                </div>
              )}

              <div className="border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <th className="py-2.5 px-3.5 w-10 text-center">
                        <Check className="w-3.5 h-3.5 mx-auto text-slate-400" />
                      </th>
                      <th className="py-2.5 px-2 w-20 text-center">ORDER</th>
                      <th className="py-2.5 px-3">QUESTION FORMAT</th>
                      <th className="py-2.5 px-3 w-36 text-center">QUANTITY</th>
                      <th className="py-2.5 px-3 w-36 text-center">MARKS / QUES</th>
                      <th className="py-2.5 px-3.5 w-24 text-right">TOTAL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {blueprintFormats.map((row, rowIdx) => {
                      const isRowActive = row.checked
                      const subtotal = isRowActive ? (Number(row.count) || 0) * (Number(row.marks) || 0) : 0

                      return (
                        <tr
                          key={row.id}
                          className={`transition-colors ${
                            isRowActive ? "bg-white" : "bg-slate-50/50 opacity-60"
                          } hover:bg-slate-50/80`}
                        >
                          <td className="py-2.5 px-3.5 text-center">
                            <input
                              type="checkbox"
                              checked={isRowActive}
                              onChange={(e) => updateFormatRow(row.id, { checked: e.target.checked })}
                              className="w-4 h-4 rounded text-slate-900 focus:ring-slate-900 cursor-pointer"
                            />
                          </td>
                          <td className="py-2.5 px-2">
                            <div className="flex items-center justify-center gap-0.5">
                              <button
                                type="button"
                                disabled={rowIdx === 0}
                                onClick={() => moveFormatRow(rowIdx, -1)}
                                title="Move format up"
                                aria-label={`Move ${row.name} up`}
                                className="p-1 rounded border border-slate-200 bg-white text-slate-500 hover:text-slate-900 hover:bg-slate-50 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={rowIdx === blueprintFormats.length - 1}
                                onClick={() => moveFormatRow(rowIdx, 1)}
                                title="Move format down"
                                aria-label={`Move ${row.name} down`}
                                className="p-1 rounded border border-slate-200 bg-white text-slate-500 hover:text-slate-900 hover:bg-slate-50 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-medium text-slate-800">
                            <span>{row.name}</span>
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <input
                              type="number"
                              min={0}
                              max={200}
                              disabled={!isRowActive}
                              value={row.count}
                              onChange={(e) =>
                                updateFormatRow(row.id, {
                                  count: Math.max(0, parseInt(e.target.value) || 0),
                                })
                              }
                              className="w-24 text-center py-1 px-2 rounded-lg border border-slate-200 bg-white font-semibold text-slate-900 text-xs sm:text-sm focus:outline-none focus:border-slate-800 disabled:bg-slate-100 disabled:cursor-not-allowed"
                            />
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <input
                              type="number"
                              min={1}
                              max={50}
                              disabled={!isRowActive}
                              value={row.marks}
                              onChange={(e) =>
                                updateFormatRow(row.id, {
                                  marks: Math.max(1, parseInt(e.target.value) || 1),
                                })
                              }
                              className="w-24 text-center py-1 px-2 rounded-lg border border-slate-200 bg-white font-semibold text-slate-900 text-xs sm:text-sm focus:outline-none focus:border-slate-800 disabled:bg-slate-100 disabled:cursor-not-allowed"
                            />
                          </td>
                          <td className="py-2.5 px-3.5 text-right font-bold text-slate-800">
                            {subtotal}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            )}

            {hasTopicCountMismatch && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-700">
                <span>
                  Topic total ({totalTopicAllocated} Q) does not match blueprint total ({totalQuestions} Q).
                </span>
                <button
                  type="button"
                  onClick={handleSplitTopicCountsEvenly}
                  className="px-2.5 py-1 rounded-md bg-white border border-rose-200 font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer text-[11px]"
                >
                  Split Evenly ({totalQuestions} Q)
                </button>
              </div>
            )}

            {/* Additional Settings (Page 8 of PDF) */}
            <div className="pt-2 border-t border-slate-100 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Negative Marking */}
              <div className="lg:col-span-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">Negative Marking</span>
                  <input
                    type="checkbox"
                    checked={negativeMarkingEnabled}
                    onChange={(e) => {
                      setNegativeMarkingEnabled(e.target.checked)
                      setEvalSettings((prev) => ({ ...prev, enableNegativeMarking: e.target.checked }))
                    }}
                    className="w-4 h-4 rounded text-slate-900 focus:ring-slate-900 cursor-pointer"
                  />
                </div>
                {negativeMarkingEnabled ? (
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-slate-600 font-medium">Penalty:</span>
                    <select
                      value={[0.25, 0.33, 0.5, 1, 2].includes(negativeMarkPenalty) ? negativeMarkPenalty : "custom"}
                      onChange={(e) => {
                        if (e.target.value === "custom") {
                          setNegativeMarkPenalty(1.5)
                        } else {
                          setNegativeMarkPenalty(parseFloat(e.target.value))
                        }
                      }}
                      className="h-9 flex-1 min-w-[120px] px-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-slate-800"
                    >
                      <option value={0.25}>-0.25 (1/4th penalty)</option>
                      <option value={0.33}>-0.33 (1/3rd penalty)</option>
                      <option value={0.5}>-0.50 (1/2 penalty)</option>
                      <option value={1}>-1.00 (Standard)</option>
                      <option value={2}>-2.00</option>
                      <option value="custom">Custom penalty...</option>
                    </select>
                    {![0.25, 0.33, 0.5, 1, 2].includes(negativeMarkPenalty) && (
                      <div className="flex items-center gap-1">
                        <span className="text-xs font-bold text-slate-700">-</span>
                        <input
                          type="number"
                          step="0.05"
                          min="0.05"
                          max="10"
                          value={negativeMarkPenalty}
                          onChange={(e) => setNegativeMarkPenalty(Math.max(0, parseFloat(e.target.value) || 0))}
                          className="w-16 h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 text-center focus:outline-none focus:border-slate-800"
                        />
                        <span className="text-[11px] text-slate-500">marks</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="h-9 flex items-center px-2.5 rounded-lg border border-dashed border-slate-200 bg-white/70 text-[11px] font-medium text-slate-500">
                    Disabled — no penalty
                  </div>
                )}
              </div>

              {/* Difficulty Distribution */}
              <div className="lg:col-span-6">
                {renderDifficultyDistributionCard()}
              </div>

              {/* Blueprint Summary */}
              <div className="lg:col-span-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2.5">
                <span className="text-xs font-bold text-slate-800 block">Paper Blueprint Summary</span>
                <div className="h-9 flex items-center gap-4 px-3 rounded-lg border border-slate-200 bg-white">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-[10px] uppercase font-bold text-slate-400">Questions</span>
                    <span className="text-sm font-bold text-slate-900 tabular-nums">{totalQuestions}</span>
                  </div>
                  <div className="h-4 w-px bg-slate-200" />
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-[10px] uppercase font-bold text-slate-400">Marks</span>
                    <span className="text-sm font-bold text-slate-900 tabular-nums">{totalCalculatedMarks}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Fixed Bottom Action Bar: Generate / Next Button */}
            <div className="no-print fixed bottom-0 left-0 lg:left-[272px] right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_25px_rgba(0,0,0,0.08)] py-3 px-4 sm:px-8 transition-all">
              <div className="mx-auto max-w-[1400px] flex items-center justify-between gap-2 sm:gap-3 w-full">
                <button
                  type="button"
                  onClick={handleBack}
                  disabled={isGenerating}
                  className="px-4 sm:px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-medium shadow-2xs transition-all cursor-pointer disabled:opacity-40"
                >
                  Back
                </button>

                {generatedQuestions.length > 0 ? (
                  <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm("Are you sure you want to regenerate questions? This will replace your current questions.")) {
                          handleGenerateQuestions()
                        }
                      }}
                      disabled={isGenerating || totalQuestions === 0}
                      className="px-3 sm:px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-medium shadow-2xs flex items-center gap-2 transition-all cursor-pointer disabled:opacity-40 hover:shadow-xs active:scale-[0.99]"
                      title="Re-run AI question generation with new blueprint"
                    >
                      {isGenerating ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-[#324158]" />
                          <span>Generating ({totalQuestions})...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4 text-[#324158]" />
                          <span className="hidden sm:inline">Regenerate Questions ({totalQuestions})</span>
                          <span className="sm:hidden">Regenerate</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setCurrentStep(4)
                        window.scrollTo({ top: 0, behavior: "smooth" })
                      }}
                      className="px-4 sm:px-7 py-2.5 rounded-xl bg-[#0B192C] hover:bg-[#1E293B] text-white font-medium text-xs sm:text-sm flex items-center gap-2 shadow-md transition-all cursor-pointer hover:shadow-lg active:scale-[0.99]"
                    >
                      <span>Next: View Questions ({generatedQuestions.length})</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleGenerateQuestions}
                    disabled={isGenerating || totalQuestions === 0}
                    className="px-5 sm:px-6 py-2.5 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-white text-xs sm:text-sm font-medium shadow-sm flex items-center gap-2 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:shadow-md"
                  >
                    {isGenerating ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-white" />
                        <span>
                          {generationStep === 1
                            ? `Analyzing ${activeExamName} syllabus...`
                            : generationStep === 2
                            ? "Generating Parallel Batches (Fast AI)..."
                            : "Validating Questions & LaTeX solutions..."}
                        </span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4 text-white" />
                        <span>Create Questions ({totalQuestions})</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ─── STEP 4: QUESTIONS REVIEW & CUSTOMIZE ─── */}
        {currentStep === 4 && (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-7 pb-24 shadow-xs relative z-20 space-y-6 animate-in fade-in duration-200">
            {/* Top Header & Exam Title */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-900">
                    {generatedQuestions.length} Questions Generated for {activeExamName}
                  </h2>
                  {generatedQuestions.length > 0 && (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-[#eaf0f8] border border-[#324158]/20 text-[#324158] text-[11px] font-semibold tabular-nums">
                      Easy: {actualDifficultyCounts.easy} · Medium: {actualDifficultyCounts.medium} · Hard: {actualDifficultyCounts.hard}
                    </span>
                  )}
                  {isGenerating && <Loader2 className="w-4 h-4 animate-spin text-[#324158]" />}
                </div>
              </div>

              {/* Exam Title Input */}
              <div className="flex items-center gap-2 max-w-md w-full lg:w-auto">
                <span className="text-xs font-semibold text-slate-600 shrink-0">Exam Title:</span>
                <input
                  type="text"
                  value={examTitle}
                  onChange={(e) => setExamTitle(e.target.value)}
                  placeholder="Enter exam paper title..."
                  className="w-full lg:w-80 px-3 py-1.5 text-xs rounded-xl border border-slate-200 bg-slate-50/80 text-slate-900 font-medium focus:outline-none focus:border-slate-800 focus:bg-white transition-all shadow-2xs"
                />
              </div>
            </div>

            {/* Action Bar (Toolbar) */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                {/* Select All / Deselect All Button */}
                <button
                  type="button"
                  onClick={() => {
                    if (selectedQuestionIds.size === generatedQuestions.length) {
                      setSelectedQuestionIds(new Set())
                    } else {
                      setSelectedQuestionIds(new Set(generatedQuestions.map((q) => q.id)))
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                >
                  <Check className="w-3.5 h-3.5 text-slate-500" />
                  <span>
                    {selectedQuestionIds.size === generatedQuestions.length ? "Deselect All" : "Select All"}
                  </span>
                </button>

                {/* Tweak Blueprint Button */}
                <button
                  type="button"
                  onClick={() => {
                    setCurrentStep(3)
                    window.scrollTo({ top: 0, behavior: "smooth" })
                  }}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                >
                  <Sliders className="w-3.5 h-3.5 text-slate-500" />
                  <span>Tweak Blueprint</span>
                </button>

                {/* Print for Students */}
                <button
                  type="button"
                  onClick={() => {
                    setPrintMode("student")
                    setShowPrintModal(true)
                  }}
                  className="px-3.5 py-2 rounded-xl border border-[#324158]/20 bg-[#eaf0f8] hover:bg-[#dce6f5] text-[#324158] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                  title="Print clean question paper for aspirants"
                >
                  <Printer className="w-3.5 h-3.5 text-[#324158]" />
                  <span>Print for Aspirants</span>
                </button>

                {/* Print Teacher Solutions */}
                <button
                  type="button"
                  onClick={() => {
                    setPrintMode("teacher")
                    setShowPrintModal(true)
                  }}
                  className="px-3.5 py-2 rounded-xl border border-[#324158]/20 bg-[#eaf0f8] hover:bg-[#dce6f5] text-[#324158] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                  title="Print full answer key and step-by-step solutions"
                >
                  <FileText className="w-3.5 h-3.5 text-[#324158]" />
                  <span>Print Teacher Solutions</span>
                </button>

                {/* Paper / PDF Layout Order Switch */}
                <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 border border-slate-200">
                  {(blueprintMode === "custom_sections" || hasCustomSectionQuestions) && (
                    <button
                      type="button"
                      onClick={() => setPaperLayoutMode("by_custom_section")}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-all ${
                        paperLayoutMode === "by_custom_section"
                          ? "bg-[#324158] text-white shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Custom Sections
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPaperLayoutMode("by_format")}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-all ${
                      paperLayoutMode === "by_format"
                        ? "bg-[#324158] text-white shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    By Format
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaperLayoutMode("by_topic")}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-all ${
                      paperLayoutMode === "by_topic"
                        ? "bg-[#324158] text-white shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    By Topic
                  </button>
                </div>
              </div>

              {/* Right Side: Proceed Button */}
              <button
                type="button"
                onClick={() => {
                  setCurrentStep(5)
                  window.scrollTo({ top: 0, behavior: "smooth" })
                }}
                disabled={isGenerating || selectedQuestionIds.size === 0}
                className="px-5 py-2.5 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-white text-xs sm:text-sm font-semibold shadow-sm flex items-center gap-2 disabled:opacity-40 cursor-pointer hover:shadow-md transition-all"
              >
                <span>Proceed to Exam Details ({selectedQuestionIds.size})</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {/* Topic Filter Tabs (matches PYQ/Entrance Exam subject tabs) */}
            {topicGroups.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full [scrollbar-width:none] [&::-webkit-scrollbar]:hidden flex-wrap pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setTopicFilter("all")
                    setFormatFilter("all")
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all shrink-0 cursor-pointer border ${
                    topicFilter === "all"
                      ? "bg-[#324158] border-[#324158] text-white shadow-xs"
                      : "bg-white border-slate-200 text-slate-600 hover:bg-[#eaf0f8] hover:border-[#324158]/30"
                  }`}
                >
                  All Topics ({generatedQuestions.length})
                </button>
                {topicGroups.map((tg) => (
                  <button
                    key={tg.name}
                    type="button"
                    onClick={() => {
                      setTopicFilter(tg.name)
                      setFormatFilter("all")
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all shrink-0 cursor-pointer border ${
                      topicFilter === tg.name
                        ? "bg-[#324158] border-[#324158] text-white shadow-xs"
                        : "bg-white border-slate-200 text-slate-600 hover:bg-[#eaf0f8] hover:border-[#324158]/30"
                    }`}
                  >
                    {tg.name} ({tg.count})
                  </button>
                ))}
              </div>
            )}

            {/* Format Filter Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full [scrollbar-width:none] [&::-webkit-scrollbar]:hidden flex-wrap pt-1">
              <button
                type="button"
                onClick={() => setFormatFilter("all")}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all shrink-0 cursor-pointer border ${
                  formatFilter === "all"
                    ? "bg-primary border-primary text-white shadow-xs"
                    : "bg-white border-slate-200 text-slate-600 hover:bg-primary/5 hover:border-primary/30"
                }`}
              >
                All ({topicScopedQuestions.length})
              </button>
              {Object.entries(formatCounts)
                .filter(([k]) => k !== "all")
                .map(([fmtKey, count]) => (
                  <button
                    key={fmtKey}
                    type="button"
                    onClick={() => setFormatFilter(fmtKey)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all shrink-0 cursor-pointer border ${
                      formatFilter === fmtKey
                        ? "bg-primary border-primary text-white shadow-xs"
                        : "bg-white border-slate-200 text-slate-600 hover:bg-primary/5 hover:border-primary/30"
                    }`}
                  >
                    {fmtKey.replace("_", " ").toUpperCase()} ({count})
                  </button>
                ))}
            </div>

            {/* Live Parallel AI Generation Progress Banner */}
            {isGenerating && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[#324158]/25 bg-[#eaf0f8] p-4 text-xs font-medium text-[#324158] shadow-xs animate-in fade-in duration-200">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-[#324158] text-white flex items-center justify-center shrink-0 shadow-xs">
                    <Loader2 className="h-4 w-4 animate-spin text-white" />
                  </div>
                  <div>
                    <p className="font-bold text-[#324158] text-xs sm:text-sm">
                      Creating Questions in Progress ({generatedQuestions.length} of {totalQuestions} completed)...
                    </p>
                    <p className="text-[11px] text-[#324158]/80 font-normal mt-0.5">
                      Fast AI worker pool generating questions across API keys in parallel. Incoming questions appear below in real time.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                  <div className="w-28 sm:w-36 h-2 bg-[#324158]/20 rounded-full overflow-hidden">
                    <div
                      className="bg-[#324158] h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.min(100, Math.round((generatedQuestions.length / Math.max(1, totalQuestions)) * 100))}%`,
                      }}
                    />
                  </div>
                  <span className="text-[11px] font-bold text-[#324158] tabular-nums">
                    {Math.min(100, Math.round((generatedQuestions.length / Math.max(1, totalQuestions)) * 100))}%
                  </span>
                </div>
              </div>
            )}

            {/* Top-Up Missing Questions Banner */}
            {!isGenerating && generatedQuestions.length > 0 && generatedQuestions.length < totalQuestions && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[#324158]/20 bg-[#eaf0f8] p-4 text-xs font-medium text-slate-700 shadow-xs">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-[#1E293B] text-white flex items-center justify-center shrink-0 shadow-xs">
                    <Sparkles className="h-4 w-4 text-white" />
                  </div>
                  <div>
                    <p className="font-bold text-slate-900 text-xs sm:text-sm">
                      {generatedQuestions.length} of {totalQuestions} Questions Ready
                    </p>
                    <p className="text-[11px] text-slate-600 font-normal mt-0.5">
                      {totalQuestions - generatedQuestions.length} questions remaining to reach your target blueprint. Click below to generate the rest!
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateMissing}
                  disabled={isGeneratingMissing}
                  className="self-end sm:self-auto inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-white text-xs font-semibold shadow-xs transition-all disabled:opacity-50 cursor-pointer"
                >
                  {isGeneratingMissing ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                      <span>Generating {totalQuestions - generatedQuestions.length} Remaining...</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5 text-white" />
                      <span>Generate Remaining {totalQuestions - generatedQuestions.length} Questions</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Questions List (Grouped by Format or Topic matching PDF & Published Exam) */}
            <div className="space-y-6">
              {filteredQuestions.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-sm">
                  No questions match the current filter.
                </div>
              ) : (
                orderedPaperSections.map((sec, secIdx) => {
                  const secLetter = String.fromCharCode(65 + (secIdx % 26))
                  const showSectionHeader =
                    orderedPaperSections.length > 1 || sec.subsections.length > 1
                  return (
                    <div key={sec.key} className="space-y-4">
                      {showSectionHeader && (
                        <div className="rounded-xl border border-[#324158]/25 bg-[#eaf0f8] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wide text-[#324158]">
                            {/^(?:section|part)\b/i.test(sec.title.trim())
                              ? sec.title
                              : `Section ${secLetter} — ${sec.title}`}
                          </h3>
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-semibold text-[#324158] tabular-nums">
                              {sec.count} Question{sec.count === 1 ? "" : "s"} · {sec.marks} Marks
                            </span>
                            {orderedPaperSections.length > 1 && (
                              <div className="flex items-center gap-0.5">
                                <button
                                  type="button"
                                  disabled={secIdx === 0}
                                  onClick={() => movePaperSectionInStep4(sec.key, -1)}
                                  title="Move section up"
                                  aria-label={`Move ${sec.title} up`}
                                  className="p-1 rounded-md border border-[#324158]/20 bg-white text-[#324158] hover:bg-slate-50 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={secIdx === orderedPaperSections.length - 1}
                                  onClick={() => movePaperSectionInStep4(sec.key, 1)}
                                  title="Move section down"
                                  aria-label={`Move ${sec.title} down`}
                                  className="p-1 rounded-md border border-[#324158]/20 bg-white text-[#324158] hover:bg-slate-50 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {sec.subsections.map((sub, subIdx) => {
                        const showSubHeader =
                          sec.subsections.length > 1 || (showSectionHeader && selectedTopics.length > 1)
                        return (
                          <div key={`${sec.key}::${sub.key}`} className="space-y-3">
                            {showSubHeader && (
                              <div className="flex items-center justify-between border-b border-slate-200 pb-1.5 px-1">
                                <span className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                                  {sub.title}
                                </span>
                                <div className="flex items-center gap-2">
                                  <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                                    {sub.count} Q
                                  </span>
                                  {sec.subsections.length > 1 && (
                                    <div className="flex items-center gap-0.5">
                                      <button
                                        type="button"
                                        disabled={subIdx === 0}
                                        onClick={() => moveSubsectionInStep4(sec.key, sub.key, -1)}
                                        title="Move group up"
                                        aria-label={`Move ${sub.title} up`}
                                        className="p-0.5 rounded border border-slate-200 bg-white text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                                      >
                                        <ArrowUp className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={subIdx === sec.subsections.length - 1}
                                        onClick={() => moveSubsectionInStep4(sec.key, sub.key, 1)}
                                        title="Move group down"
                                        aria-label={`Move ${sub.title} down`}
                                        className="p-0.5 rounded border border-slate-200 bg-white text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                                      >
                                        <ArrowDown className="w-3 h-3" />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}

                            <div className="space-y-4">
                              {sub.questions.map((q, qSubIdx) => {
                                const displayQNum = orderedQuestionNumberMap.get(q.id) || 1
                                const isSelected = selectedQuestionIds.has(q.id)
                                const isExpanded = expandedSolutions.has(q.id)
                                const parsedAR = parseAssertionReason(q.questionText)
                                const qFormat = q.questionFormat || q.type || "mcq"

                                return (
                                  <div
                                    key={q.id}
                                    className={`p-5 rounded-2xl border transition-all ${
                                      isSelected
                                        ? "bg-white border-slate-300 shadow-xs"
                                        : "bg-slate-50/60 border-slate-200 opacity-60"
                                    }`}
                                  >
                                    {/* Top Header of Question Card */}
                                    <div className="flex items-start justify-between gap-3 mb-3">
                                      <div className="flex items-center gap-2.5 flex-wrap">
                                        <input
                                          type="checkbox"
                                          checked={isSelected}
                                          onChange={() => toggleQuestionSelection(q.id)}
                                          className="w-4 h-4 rounded text-slate-900 focus:ring-slate-900 cursor-pointer"
                                        />
                                        <span className="font-bold text-xs sm:text-sm text-slate-900">
                                          Q{displayQNum}
                                        </span>
                          <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold uppercase border ${
                            qFormat === "assertion"
                              ? "bg-[#eaf0f8] text-[#324158] border-[#324158]/20"
                              : qFormat === "diagram"
                              ? "bg-[#eaf0f8] text-[#324158] border-[#324158]/20"
                              : qFormat === "fib"
                              ? "bg-[#eaf0f8] text-[#324158] border-[#324158]/20"
                              : qFormat === "true_false"
                              ? "bg-[#eaf0f8] text-[#324158] border-[#324158]/20"
                              : "bg-slate-100 text-slate-700 border-slate-200"
                          }`}>
                            {qFormat.replace("_", " ")}
                          </span>
                          <span className="text-xs text-slate-500 font-medium">
                            +{q.marks || 4} marks {negativeMarkingEnabled ? `| -${negativeMarkPenalty}` : ""}
                          </span>
                          {q.pyqReference && (
                            <span className="px-2 py-0.5 rounded-md bg-[#eaf0f8] text-[#324158] border border-[#324158]/20 text-[10px] font-medium flex items-center gap-1">
                              <Target className="w-3 h-3 text-[#324158]" />
                              <span>{q.pyqReference}</span>
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium uppercase text-[10px] tracking-wider">
                            {q.difficulty}
                          </span>
                        </div>

                        {/* Reorder, Edit & Delete Action Buttons */}
                        <div className="flex items-center gap-1">
                          {sub.questions.length > 1 && (
                            <>
                              <button
                                type="button"
                                disabled={qSubIdx === 0}
                                onClick={() =>
                                  swapGeneratedQuestions(q.id, sub.questions[qSubIdx - 1]?.id)
                                }
                                className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-slate-900 hover:bg-slate-50 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                                title="Move Question Up"
                                aria-label="Move Question Up"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={qSubIdx === sub.questions.length - 1}
                                onClick={() =>
                                  swapGeneratedQuestions(q.id, sub.questions[qSubIdx + 1]?.id)
                                }
                                className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-slate-900 hover:bg-slate-50 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                                title="Move Question Down"
                                aria-label="Move Question Down"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditQuestion(q)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                            title="Edit Question"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteQuestion(q.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                            title="Delete Question"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Question Text with LaTeX rendering & Assertion-Reason handling */}
                      {parsedAR ? (
                        <div className="space-y-2.5 pl-0 sm:pl-6 mb-4">
                          <div className="p-3 sm:p-4 rounded-xl bg-[#eaf0f8] border border-[#324158]/20 text-slate-900 shadow-2xs">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#324158] bg-[#eaf0f8] border border-[#324158]/20 px-2 py-0.5 rounded shadow-2xs">
                                Assertion (A)
                              </span>
                            </div>
                            <div className="text-xs sm:text-sm font-normal leading-relaxed text-slate-800">
                              <MathRenderer content={parsedAR.assertion} />
                            </div>
                          </div>

                          <div className="p-3 sm:p-4 rounded-xl bg-[#eaf0f8] border border-[#324158]/20 text-slate-900 shadow-2xs">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#324158] bg-[#eaf0f8] border border-[#324158]/20 px-2 py-0.5 rounded shadow-2xs">
                                Reason (R)
                              </span>
                            </div>
                            <div className="text-xs sm:text-sm font-normal leading-relaxed text-slate-800">
                              <MathRenderer content={parsedAR.reason} />
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="text-xs sm:text-sm text-slate-900 leading-relaxed mb-4 pl-0 sm:pl-6">
                          <MathRenderer content={q.questionText} />
                        </div>
                      )}

                      {/* Diagram Figure if exists */}
                      {q.questionImage && (
                        <div className="pl-0 sm:pl-6 mb-4 max-w-lg">
                          <QuestionDiagram src={q.questionImage} />
                        </div>
                      )}

                      {/* Options Grid */}
                      {Array.isArray(q.options) && q.options.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-0 sm:pl-6 mb-3">
                          {q.options.map((opt, oi) => {
                            const optLetter = ["A", "B", "C", "D"][oi] || `${oi + 1}`
                            const answers = Array.isArray(q.correctAnswer) ? q.correctAnswer : [q.correctAnswer]
                            const isCorrect = answers.some((answer) => {
                              const normalizedAnswer = String(answer || "").trim()
                              if (/^[A-D]$/i.test(normalizedAnswer)) return normalizedAnswer.toUpperCase() === optLetter
                              return normalizedAnswer.toLowerCase() === opt.toLowerCase()
                            })

                            return (
                              <div
                                key={oi}
                                className={`p-3 rounded-xl border text-xs sm:text-sm flex items-start justify-between gap-2.5 transition-all ${
                                  isCorrect
                                    ? "bg-[#eaf0f8] border-[#324158]/20 text-[#324158] font-semibold"
                                    : "bg-slate-50/60 border-slate-200 text-slate-700"
                                }`}
                              >
                                <div className="flex items-start gap-2.5 flex-1">
                                  <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] shrink-0 font-bold ${
                                    isCorrect ? "bg-[#324158] text-white" : "bg-slate-200 text-slate-700"
                                  }`}>
                                    {optLetter}
                                  </span>
                                  <div className="flex-1 leading-snug space-y-1.5">
                                    {q.optionImages?.[oi] && (
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img
                                        src={q.optionImages[oi]}
                                        alt={`Option ${optLetter}`}
                                        className="max-h-28 max-w-full rounded-lg border border-slate-200 bg-white object-contain p-1"
                                      />
                                    )}
                                    <MathRenderer content={opt} />
                                  </div>
                                </div>
                                {isCorrect && <CheckCircle2 className="w-4 h-4 text-[#324158] shrink-0 mt-0.5" />}
                              </div>
                            )
                          })}
                        </div>
                      )}

                      {/* Expandable Explanation Drawer */}
                      <div className="pl-0 sm:pl-6 pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setExpandedSolutions((prev) => {
                              const next = new Set(prev)
                              if (next.has(q.id)) next.delete(q.id)
                              else next.add(q.id)
                              return next
                            })
                          }}
                          className="text-slate-600 hover:text-slate-900 font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <span>{isExpanded ? "Hide Solution" : "View Step-by-Step Solution"}</span>
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="mt-3 ml-0 sm:ml-6 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 leading-relaxed space-y-1">
                          <p className="font-bold text-slate-900">Explanation & Derivation:</p>
                          <MathRenderer content={q.explanation || "No explanation provided."} />
                        </div>
                      )}
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )
                })
              )}
            </div>

            {/* Fixed Bottom Action Bar (Always reachable without scrolling through all created questions) */}
            <div className="no-print fixed bottom-0 left-0 lg:left-[272px] right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_25px_rgba(0,0,0,0.08)] py-3 px-4 sm:px-8 transition-all">
              <div className="mx-auto max-w-[1400px] flex items-center justify-between gap-2 sm:gap-3 w-full">
                <button
                  type="button"
                  onClick={handleBack}
                  className="px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-medium shadow-2xs transition-all cursor-pointer shrink-0 flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span className="hidden sm:inline">Back to Blueprint</span>
                  <span className="sm:hidden">Back</span>
                </button>

                <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap justify-end">
                  {generatedQuestions.length > 0 && (
                    <span className="hidden xl:inline-flex text-xs font-semibold text-slate-500 bg-slate-100/90 px-3 py-1.5 rounded-full border border-slate-200/80 mr-1">
                      {selectedQuestionIds.size} of {generatedQuestions.length} Selected
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setPrintMode("student")
                      setShowPrintModal(true)
                    }}
                    disabled={isGenerating || generatedQuestions.length === 0}
                    className="hidden sm:inline-flex px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-medium text-xs sm:text-sm items-center gap-1.5 sm:gap-2 shadow-xs transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    title="Print clean question paper for aspirants (Without Solutions)"
                  >
                    <Printer className="w-4 h-4 text-[#324158] shrink-0" />
                    <span>Print Aspirant Copy</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPrintMode("teacher")
                      setShowPrintModal(true)
                    }}
                    disabled={isGenerating || generatedQuestions.length === 0}
                    className="hidden sm:inline-flex px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-medium text-xs sm:text-sm items-center gap-1.5 sm:gap-2 shadow-xs transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    title="Print full answer key and step-by-step solutions for teachers"
                  >
                    <FileText className="w-4 h-4 text-[#324158] shrink-0" />
                    <span>Print Teacher Copy</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (isGenerating) return
                      setCurrentStep(5)
                      window.scrollTo({ top: 0, behavior: "smooth" })
                    }}
                    disabled={isGenerating || selectedQuestionIds.size === 0}
                    className="px-4 sm:px-7 py-2 sm:py-2.5 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-white font-medium text-xs sm:text-sm flex items-center gap-2 shadow-md transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:shadow-lg active:scale-[0.99]"
                  >
                    {isGenerating ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-white" />
                        <span>Generating ({generatedQuestions.length}/{totalQuestions})...</span>
                      </>
                    ) : (
                      <>
                        <span>Next: Exam Details ({selectedQuestionIds.size})</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ─── STEP 5: EXAM DETAILS & OVERVIEW (MATCHES COMPETITIVE STEP 4 100%) ─── */}
        {currentStep === 5 && (
          <div className="space-y-6 animate-in fade-in duration-200">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
              {/* Left Card: Exam Details */}
              <div className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-8 shadow-xs flex flex-col justify-between">
                <div>
                  <div className="mb-5">
                    <h2 className="text-base sm:text-lg font-medium tracking-tight text-slate-900">
                      Exam Details
                    </h2>
                  </div>

                  <div className="space-y-5">
                    {/* Exam Title */}
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1.5">
                        Exam Title <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={examTitle}
                        onChange={(e) => setExamTitle(e.target.value)}
                        placeholder="e.g. NMMS (National Means-cum-Merit Scholarship) - Mock Paper 1"
                        className="w-full px-3.5 py-2 text-xs font-normal rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-all placeholder:text-slate-400"
                      />
                    </div>

                    {/* Row 1: Duration, Total Marks, Pass Marks */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1.5 truncate">
                          Duration (minutes) <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="number"
                          min={5}
                          value={examDuration}
                          onChange={(e) => {
                            const duration = Number(e.target.value) || 0
                            setExamDuration(duration)
                            syncEndSchedule(startDate, startTime, duration)
                          }}
                          className="w-full px-3.5 py-2 text-xs font-normal rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-all"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1.5 truncate flex items-center justify-between">
                          <span>Total Marks</span>
                          <span className="text-[10px] text-slate-400 font-normal flex items-center gap-1">
                            <Lock size={10} className="text-slate-400" /> Auto-calculated
                          </span>
                        </label>
                        <input
                          type="number"
                          readOnly
                          disabled
                          value={examTotalMarks}
                          title="Total marks are calculated automatically from the question paper and cannot be changed manually."
                          className="w-full px-3.5 py-2 text-xs font-bold rounded-xl border border-slate-200 bg-slate-100/80 text-slate-700 cursor-not-allowed select-none shadow-2xs focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1.5 truncate">
                          Pass Marks <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={passMarks}
                          onChange={(e) => setPassMarks(Number(e.target.value) || 0)}
                          className="w-full px-3.5 py-2 text-xs font-normal rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-all"
                        />
                      </div>
                    </div>

                    {/* Row 2: Questions Per Minute */}
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1.5">
                        Questions Per Minute <span className="text-slate-400 font-normal">(Optional)</span>
                      </label>
                      <input
                        type="text"
                        value={questionsPerMinute}
                        onChange={(e) => setQuestionsPerMinute(e.target.value)}
                        placeholder="e.g., 1.5"
                        className="w-full px-3.5 py-2 text-xs font-normal rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-all placeholder:text-slate-400"
                      />
                    </div>

                    {/* About Exam Section */}
                    <ExamAboutField value={examAbout} onChange={setExamAbout} showHelperText={false} />

                    {/* Instructions Section */}
                    <div className="pt-2">
                      <h3 className="text-sm font-semibold text-slate-800 mb-2.5">
                        Instructions
                      </h3>

                      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 space-y-2">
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
                                className="text-slate-300 hover:text-red-500 p-0.5 transition-colors opacity-0 group-hover:opacity-100 cursor-pointer"
                                title="Remove guideline"
                              >
                                <X size={14} />
                              </button>
                            )}
                          </div>
                        ))}

                        <button
                          type="button"
                          onClick={() => setInstructionsList((prev) => [...prev, "New guideline for learners."])}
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

              {/* Right Card: Exam Overview */}
              <div className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-8 shadow-xs flex flex-col justify-between">
                <div>
                  <div className="mb-5">
                    <h2 className="text-base sm:text-lg font-medium tracking-tight text-slate-900">
                      Exam Overview
                    </h2>
                  </div>

                  {/* Configuration Key-Value Rows */}
                  <div className="space-y-2.5 sm:space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 sm:gap-4 py-1.5 border-b border-slate-100/80">
                      <span className="text-xs font-normal text-slate-500 w-auto sm:w-36 shrink-0">
                        Exam
                      </span>
                      <span className="text-xs font-medium text-slate-800 text-left sm:text-right break-words">
                        {activeExamName}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 sm:gap-4 py-1.5 border-b border-slate-100/80">
                      <span className="text-xs font-normal text-slate-500 w-auto sm:w-36 shrink-0">
                        Category
                      </span>
                      <span className="text-xs font-medium text-slate-800 text-left sm:text-right break-words">
                        {selectedCategoryObj.title.replace("\n", " ")}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 sm:gap-4 py-1.5 border-b border-slate-100/80">
                      <span className="text-xs font-normal text-slate-500 w-auto sm:w-36 shrink-0">
                        Stage / Paper
                      </span>
                      <span className="text-xs font-medium text-slate-800 text-left sm:text-right break-words">
                        {selectedStage}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 sm:gap-4 py-1.5 border-b border-slate-100/80">
                      <span className="text-xs font-normal text-slate-500 w-auto sm:w-36 shrink-0">
                        Topics / Syllabus
                      </span>
                      <span className="text-xs font-medium text-slate-800 text-left sm:text-right break-words">
                        {selectedTopics.length > 0 ? selectedTopics.join(", ") : "Comprehensive Syllabus"}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 sm:gap-4 py-1.5 border-b border-slate-100/80">
                      <span className="text-xs font-normal text-slate-500 w-auto sm:w-36 shrink-0">
                        Question Format
                      </span>
                      <span className="text-xs font-medium text-slate-800 text-left sm:text-right break-words">
                        {blueprintFormats.filter((f) => f.checked && Number(f.count) > 0).map((f) => `${f.name} (${f.count})`).join(", ") || "Standard MCQ"}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 sm:gap-4 py-1.5">
                      <span className="text-xs font-normal text-slate-500 w-auto sm:w-36 shrink-0">
                        Difficulty Level
                      </span>
                      <span className="text-xs font-medium text-slate-800 text-left sm:text-right break-words">
                        {difficultyRatio === "mixed" ? "BALANCED" : difficultyRatio.toUpperCase()} (Easy: {effectiveDifficultyCounts.easy}, Medium: {effectiveDifficultyCounts.medium}, Hard: {effectiveDifficultyCounts.hard})
                      </span>
                    </div>
                  </div>
                </div>

                {/* Bottom Summary Stats Strip */}
                <div className="mt-8 rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 sm:p-5 grid grid-cols-3 divide-x divide-slate-200">
                  <div className="text-center px-1 sm:px-2">
                    <p className="text-[10px] sm:text-[11px] font-normal text-slate-500 mb-0.5">Duration</p>
                    <p className="text-sm sm:text-base font-medium text-slate-800">
                      {examDuration} <span className="text-[10px] sm:text-xs font-normal text-slate-500">min</span>
                    </p>
                  </div>

                  <div className="text-center px-1 sm:px-2">
                    <p className="text-[10px] sm:text-[11px] font-normal text-slate-500 mb-0.5">Total Questions</p>
                    <p className="text-sm sm:text-base font-medium text-slate-800">
                      {selectedQuestionIds.size > 0 ? selectedQuestionIds.size : totalQuestions}
                    </p>
                  </div>

                  <div className="text-center px-1 sm:px-2">
                    <p className="text-[10px] sm:text-[11px] font-normal text-slate-500 mb-0.5">Total Marks</p>
                    <p className="text-sm sm:text-base font-medium text-slate-800">
                      {examTotalMarks}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Action Bar */}
            <div className="pt-2 flex items-center justify-between">
              <button
                type="button"
                onClick={handleBack}
                className="px-4 sm:px-6 py-2.5 sm:py-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer shadow-2xs hover:shadow-xs"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Questions</span>
              </button>

              <button
                type="button"
                onClick={handleNextStep}
                disabled={!examTitle.trim()}
                className="px-4 sm:px-7 py-2.5 sm:py-3 rounded-xl bg-[#0B192C] hover:bg-[#1E293B] text-white font-medium text-xs sm:text-sm flex items-center gap-2 shadow-md transition-all cursor-pointer hover:shadow-lg active:scale-[0.99] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <span>Next: Settings</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* ─── STEP 6: SETTINGS (SCHEDULE & EVALUATION & PROCTORING) ─── */}
        {currentStep === 6 && (() => {
          const startDt = startDate ? getExamStartDateTime({ startDate, startTime: to24HourTime(startHour, startMinute, startPeriod) }) : null
          const endDt = endDate ? getExamEndDateTime({ endDate, endTime: to24HourTime(endHour, endMinute, endPeriod) }) : null
          const isInvalidWindow = Boolean(startDt && endDt && endDt.getTime() <= startDt.getTime())

          return (
          <div className="space-y-6 animate-in fade-in duration-200">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
              {/* Left Card: Exam Schedule */}
              <div className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-8 shadow-xs relative overflow-hidden flex flex-col justify-between">
                {/* Subtle decorative background wave in top right */}
                <div className="absolute top-0 right-0 w-48 h-32 bg-gradient-to-bl from-[#eaf0f8]/70 to-transparent rounded-bl-full pointer-events-none" />

                <div>
                  <div className="mb-5 relative z-10">
                    <h2 className="text-base sm:text-lg font-medium tracking-tight text-slate-900">
                      Exam Schedule
                    </h2>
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
                              syncEndSchedule(date, startTime, examDuration)
                            }}
                            className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                          />
                        </div>

                        {/* Time Controls Group */}
                        <div className="flex items-center gap-2 w-full sm:w-auto">
                          {/* Hour Dropdown */}
                          <div className="relative flex-1 sm:w-20 sm:flex-none">
                            <select
                              value={startHour}
                              onChange={(e) => {
                                const hour = e.target.value
                                setStartHour(hour)
                                syncEndSchedule(startDate, to24HourTime(hour, startMinute, startPeriod), examDuration)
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

                          {/* Minute Dropdown */}
                          <div className="relative flex-1 sm:w-20 sm:flex-none">
                            <select
                              value={startMinute}
                              onChange={(e) => {
                                const minute = e.target.value
                                setStartMinute(minute)
                                syncEndSchedule(startDate, to24HourTime(startHour, minute, startPeriod), examDuration)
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

                          {/* AM / PM Segmented Toggle */}
                          <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50/70 p-1 shadow-2xs shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setStartPeriod("AM")
                                syncEndSchedule(startDate, to24HourTime(startHour, startMinute, "AM"), examDuration)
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
                                syncEndSchedule(startDate, to24HourTime(startHour, startMinute, "PM"), examDuration)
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
                          {/* Hour Dropdown */}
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

                          {/* Minute Dropdown */}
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

                          {/* AM / PM Segmented Toggle */}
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
                      <div className="flex items-center justify-between py-2.5">
                        <span className="text-xs font-normal text-slate-700">
                          Randomize Questions
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setEvalSettings((prev) => ({
                              ...prev,
                              randomizeQuestions: !prev.randomizeQuestions,
                            }))
                          }
                          className={`w-11 h-6 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                            evalSettings.randomizeQuestions ? "bg-[#1E293B]" : "bg-slate-200"
                          }`}
                        >
                          <div
                            className={`bg-white w-5 h-5 rounded-full shadow-sm transform transition-transform ${
                              evalSettings.randomizeQuestions ? "translate-x-5" : "translate-x-0"
                            }`}
                          />
                        </button>
                      </div>

                      <div className="flex items-center justify-between py-2.5">
                        <span className="text-xs font-normal text-slate-700">
                          Show Results Immediately
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setEvalSettings((prev) => ({
                              ...prev,
                              showResultsImmediately: !prev.showResultsImmediately,
                            }))
                          }
                          className={`w-11 h-6 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                            evalSettings.showResultsImmediately ? "bg-[#1E293B]" : "bg-slate-200"
                          }`}
                        >
                          <div
                            className={`bg-white w-5 h-5 rounded-full shadow-sm transform transition-transform ${
                              evalSettings.showResultsImmediately ? "translate-x-5" : "translate-x-0"
                            }`}
                          />
                        </button>
                      </div>

                      <div className="flex items-center justify-between py-2.5">
                        <span className="text-xs font-normal text-slate-700">
                          Allow Review
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setEvalSettings((prev) => ({
                              ...prev,
                              allowReview: !prev.allowReview,
                            }))
                          }
                          className={`w-11 h-6 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                            evalSettings.allowReview ? "bg-[#1E293B]" : "bg-slate-200"
                          }`}
                        >
                          <div
                            className={`bg-white w-5 h-5 rounded-full shadow-sm transform transition-transform ${
                              evalSettings.allowReview ? "translate-x-5" : "translate-x-0"
                            }`}
                          />
                        </button>
                      </div>

                      <div className="flex items-center justify-between py-2.5">
                        <span className="text-xs font-normal text-slate-700">
                          Allow on-screen scientific calculator during exam
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setEvalSettings((prev) => ({
                              ...prev,
                              allowCalculator: !prev.allowCalculator,
                            }))
                          }
                          className={`w-11 h-6 flex items-center rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                            evalSettings.allowCalculator ? "bg-[#1E293B]" : "bg-slate-200"
                          }`}
                        >
                          <div
                            className={`bg-white w-5 h-5 rounded-full shadow-sm transform transition-transform ${
                              evalSettings.allowCalculator ? "translate-x-5" : "translate-x-0"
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
                      <div className="flex items-center justify-between py-2.5">
                        <span className="text-xs font-normal text-slate-700">
                          Face Detection
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setProctoringSettings((prev) => ({
                              ...prev,
                              faceDetection: !prev.faceDetection,
                            }))
                          }
                          className={`w-11 h-6 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                            proctoringSettings.faceDetection ? "bg-[#1E293B]" : "bg-slate-200"
                          }`}
                        >
                          <div
                            className={`bg-white w-5 h-5 rounded-full shadow-sm transform transition-transform ${
                              proctoringSettings.faceDetection ? "translate-x-5" : "translate-x-0"
                            }`}
                          />
                        </button>
                      </div>

                      <div className="flex items-center justify-between py-2.5">
                        <span className="text-xs font-normal text-slate-700">
                          Tab-Switch Prevention
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setProctoringSettings((prev) => ({
                              ...prev,
                              tabSwitchPrevention: !prev.tabSwitchPrevention,
                            }))
                          }
                          className={`w-11 h-6 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                            proctoringSettings.tabSwitchPrevention ? "bg-[#1E293B]" : "bg-slate-200"
                          }`}
                        >
                          <div
                            className={`bg-white w-5 h-5 rounded-full shadow-sm transform transition-transform ${
                              proctoringSettings.tabSwitchPrevention ? "translate-x-5" : "translate-x-0"
                            }`}
                          />
                        </button>
                      </div>

                      <div className="flex items-center justify-between py-2.5">
                        <span className="text-xs font-normal text-slate-700">
                          Enforce Fullscreen
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setProctoringSettings((prev) => ({
                              ...prev,
                              enforceFullscreen: !prev.enforceFullscreen,
                            }))
                          }
                          className={`w-11 h-6 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                            proctoringSettings.enforceFullscreen ? "bg-[#1E293B]" : "bg-slate-200"
                          }`}
                        >
                          <div
                            className={`bg-white w-5 h-5 rounded-full shadow-sm transform transition-transform ${
                              proctoringSettings.enforceFullscreen ? "translate-x-5" : "translate-x-0"
                            }`}
                          />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-3 py-2.5">
                        <span className="text-xs font-normal text-slate-700">
                          Allowed Warning Count
                        </span>
                        <select
                          aria-label="Allowed Warning Count"
                          value={proctoringSettings.maxWarnings}
                          onChange={(e) => {
                            const nextVal = Math.min(50, Math.max(1, Math.round(Number(e.target.value) || 3)))
                            setProctoringSettings((prev) => ({
                              ...prev,
                              maxWarnings: nextVal,
                            }))
                          }}
                          className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#324158] focus:outline-none focus:ring-2 focus:ring-[#324158]/20 focus:border-[#324158] cursor-pointer"
                        >
                          {[1, 2, 3, 4, 5, 7, 10].map((cnt) => (
                            <option key={cnt} value={cnt}>
                              {cnt} {cnt === 1 ? "Warning" : "Warnings"}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Pro-Tip Note Callout */}
                <div className="mt-6 rounded-2xl bg-[#eaf0f8] border border-[#324158]/25 p-3.5 sm:p-4 flex items-center gap-2.5 text-xs text-[#324158]">
                  <Info className="w-4 h-4 text-[#324158] shrink-0" />
                  <span className="leading-relaxed">
                    <strong className="font-medium text-[#324158]">Pro-Tip:</strong> Face Detection requires aspirants to have a working webcam. Exam auto-submits once the allowed warning count is reached.
                  </span>
                </div>
              </div>
            </div>

            {/* Bottom Action Bar */}
            <div className="pt-2 flex items-center justify-between">
              <button
                type="button"
                onClick={handleBack}
                className="px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-medium shadow-2xs transition-all cursor-pointer"
              >
                Back to Details
              </button>

              <button
                type="button"
                onClick={handleNextStep}
                className="px-4 sm:px-7 py-2.5 sm:py-3 rounded-xl bg-[#0B192C] hover:bg-[#1E293B] text-white font-medium text-xs sm:text-sm flex items-center gap-2 shadow-md transition-all cursor-pointer hover:shadow-lg active:scale-[0.99]"
              >
                <span>Next: Publish</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
          )
        })()}

        {/* ─── STEP 7: FINAL REVIEW & PUBLISH ─── */}
        {currentStep === 7 && (
          <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/90 p-6 sm:p-10 shadow-xs relative z-20 space-y-6 animate-in fade-in duration-200">
            <div className="mb-5">
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">
                Ready to Publish Exam Paper
              </h2>
            </div>

            {/* Summary Card Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              <div className="p-4 rounded-2xl border border-slate-200/90 bg-white">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block mb-1.5">
                  PAPER DETAILS
                </span>
                <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                  {examTitle}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5 font-normal">
                  {activeExamName} • {selectedStage}
                </p>
              </div>

              <div className="p-4 rounded-2xl border border-slate-200/90 bg-white">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block mb-1.5">
                  QUESTIONS &amp; MARKS
                </span>
                <p className="text-xs sm:text-sm font-bold text-slate-900">
                  {selectedQuestionIds.size} Questions
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5 font-normal">
                  {examTotalMarks} Marks • {examDuration} min
                </p>
              </div>

              <div className="p-4 rounded-2xl border border-slate-200/90 bg-white">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block mb-1.5">
                  SCHEDULED WINDOW
                </span>
                <p className="text-xs sm:text-sm font-bold text-slate-900">
                  {formatDateDisplay(startDate)}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5 font-normal">
                  {startHour}:{startMinute} {startPeriod} – {endHour}:{endMinute} {endPeriod}
                </p>
              </div>
            </div>

            {errorMsg && (
              <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-600 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Right-aligned Actions at Bottom Right */}
            <div className="mt-7 flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleBack}
                disabled={isPublishing}
                className="px-5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-xs shadow-2xs transition-all cursor-pointer disabled:opacity-40"
              >
                Back
              </button>

              <button
                type="button"
                onClick={handlePublishExam}
                disabled={isPublishing || selectedQuestionIds.size === 0}
                className="px-5 py-2 rounded-xl bg-[#0B192C] hover:bg-[#1E293B] text-white font-semibold text-xs shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:shadow-md active:scale-[0.99]"
              >
                {isPublishing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-white" />
                    <span>{editingExamId ? "Updating..." : "Publishing..."}</span>
                  </>
                ) : (
                  <span>{editingExamId ? "Update Exam Paper" : "Publish Exam"}</span>
                )}
              </button>
            </div>
          </div>
        )}

        {/* ─── QUESTION EDITOR MODAL (Same editor as Admin PYQ Question Bank) ─── */}
        <QuestionBankQuestionEditorModal
          question={editingQuestion}
          mode="edit"
          variant="other"
          topicSuggestions={selectedTopics}
          onClose={() => setEditingQuestion(null)}
          onChange={setEditingQuestion}
          onSubmit={handleSaveEdit}
        />

        {/* ─── PRINTABLE EXAM PAPER MODAL ─── */}
        {showPrintModal && (
          <PrintableExamPaper
            isOpen={showPrintModal}
            onClose={() => setShowPrintModal(false)}
            questions={(
              selectedQuestionIds.size > 0 && selectedQuestionIds.size < generatedQuestions.length
                ? generatedQuestions.filter((q) => selectedQuestionIds.has(q.id))
                : generatedQuestions
            ).map((q) => ({
              ...q,
              type: q.type || "mcq",
              chapter: q.chapter || activeExamName,
            }))}
            examTitle={examTitle || activeExamName}
            subject={selectedCategoryObj.title.replace(/\n/g, " ")}
            examTarget={activeExamName as any}
            grade={selectedStage as any}
            durationMinutes={examDuration}
            defaultMode={printMode}
            instituteName={coachingName}
            paperLayoutMode={paperLayoutMode}
            formatOrder={formatOrder}
            topicOrder={selectedTopics}
            customSectionOrder={customSectionOrder}
            customRowOrder={customRowOrder}
          />
        )}
      </div>
    </div>
  )
}

export default function OtherExamsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F5F6FA] flex items-center justify-center">
          <div className="flex items-center gap-3 text-gray-500">
            <Loader2 className="animate-spin text-slate-700" size={24} />
            <span className="text-sm font-medium">Loading Other Exam Section...</span>
          </div>
        </div>
      }
    >
      <OtherExamsContent />
    </Suspense>
  )
}
