"use client"

import { useState, useMemo, useRef, useEffect, useCallback, memo, KeyboardEvent, Suspense } from "react"
import dynamic from "next/dynamic"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import {
  GraduationCap,
  BookOpen,
  Layers,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Plus,
  Trash2,
  Edit3,
  Sliders,
  Check,
  Zap,
  Target,
  ShieldCheck,
  Tag,
  Upload,
  FileText,
  FileCheck2,
  RefreshCw,
  ChevronUp,
  ChevronDown,
  ArrowRight,
  ArrowLeft,
  Search,
  Sparkles,
  Clock,
  Calendar,
  Award,
  X,
  FileQuestion,
  Filter,
  Info,
  ChevronRight,
  BarChart2,
  Printer,
  Lock,
  AlertTriangle,
  Calculator,
} from "lucide-react"
import { computeDifficultyCounts } from "@/lib/ai/promptBuilder"
import { partitionDifficultyAcrossBatches, resolveClassDistribution } from "@/lib/ai/examBlueprint"
import {
  buildAutoSubjectTypes,
  buildEntranceGenerationBatches,
  resolveAutoChaptersForSubjects,
  type SubjectConfig,
  type SubjectTypeRow,
} from "@/lib/ai/entranceAutoGenerator"
import { normalizeFormatInput, normalizeStoredQuestion, toExamQuestionPayload, formatToDbType } from "@/lib/ai/canonicalSchema"
import { QuestionDeduplicator } from "@/lib/ai/deduplication"
import { detectExclusiveSubjectConflict, normalizeScienceSubject } from "@/lib/ai/mathAndScienceValidator"
import {
  EXAM_TARGETS,
  ExamTarget,
  GradeLevel,
  CompetitiveSubject,
  getChapters,
  CHAPTERS_DATABASE,
} from "@/lib/curriculumData"
import { MathRenderer } from "@/components/exam/MathRenderer"
import { QuestionDiagram } from "@/components/exam/QuestionDiagram"
const PrintableExamPaper = dynamic(
  () => import("@/components/admin/PrintableExamPaper").then((m) => m.PrintableExamPaper),
  { ssr: false }
)
import { ExamAboutField } from "@/components/exam/ExamAboutField"
import { FlowStepper } from "@/components/ui/FlowStepper"
import { PYQ_YEAR_OPTIONS, normalizePyqYears } from "@/lib/pyqYears"
import { distributeCombinedSubjectCountsAcrossPapers } from "@/lib/questionBankClientUtils"
import { getInstituteAccessCached } from "@/lib/clientAccessCache"
import {
  normalizeExamTimingMode,
  reconcileTimingGroups,
  type ExamTimingMode,
  type TimingGroupConfig,
} from "@/lib/examTiming"
import { getCleanExamDescription } from "@/lib/attemptHelpers"
import {
  formatScheduleDateTime,
  getExamEndDateTime,
  getExamEndScheduleInputFromDuration,
  getExamStartDateTime,
} from "@/lib/examSchedule"
import { toast } from "sonner"

export interface GeneratedCompetitiveQuestion {
  id: string
  type: "mcq" | "descriptive"
  questionFormat?: "mcq" | "diagram" | "assertion" | "fib" | "true_false" | "descriptive" | "mcq_multi" | string
  questionText: string
  questionImage?: string
  difficulty: "easy" | "medium" | "hard"
  marks: number
  negativeMark: number
  options: string[]
  optionImages?: string[]
  correctAnswer: string | string[]
  explanation: string
  chapter: string
  subject?: string
  grade?: string
  pyqReference?: string
  wordLimit?: number
}

function parseAssertionReason(text: string) {
  if (!text) return null
  const match = text.match(
    /(?:Assertion|Statement\s*1)\s*(?:\([Aa1]\))?\s*:\s*([\s\S]*?)(?:Reason|Statement\s*2)\s*(?:\([Rr2]\))?\s*:\s*([\s\S]*)$/i
  )
  if (match && match[1]?.trim() && match[2]?.trim()) {
    return {
      assertion: match[1].trim(),
      reason: match[2].trim(),
    }
  }
  return null
}

function getQuestionFormat(q: GeneratedCompetitiveQuestion): string {
  const rawFmt = String(q.questionFormat || q.type || "").toLowerCase().trim()
  const rawType = String(q.type || "").toLowerCase().trim()
  if (rawFmt === "true_false" || rawFmt === "truefalse" || rawType === "truefalse") {
    return "true_false"
  }
  if (
    rawFmt === "fib" ||
    rawFmt === "fillblanks" ||
    rawType === "fillblanks" ||
    (Array.isArray((q as any).blanks) && (q as any).blanks.length > 0)
  ) {
    return "fib"
  }
  if (
    rawFmt === "assertion" ||
    rawFmt === "assertion_reason" ||
    rawType === "assertion" ||
    Boolean(parseAssertionReason(q.questionText || ""))
  ) {
    return "assertion"
  }
  if (
    rawFmt === "mcq_multi" ||
    rawFmt === "mcq_multiple" ||
    rawType === "mcq_multi" ||
    (Array.isArray(q.correctAnswer) && q.correctAnswer.length > 1)
  ) {
    return "mcq_multi"
  }
  if (
    rawFmt === "diagram" ||
    rawType === "diagram" ||
    Boolean(q.questionImage && String(q.questionImage).includes("<svg"))
  ) {
    return "diagram"
  }
  if (rawType === "descriptive" || rawFmt === "descriptive") {
    return "descriptive"
  }
  if (!q.options || q.options.length === 0) {
    if (["true", "false"].includes(String(q.correctAnswer || "").trim().toLowerCase())) return "true_false"
    if (q.questionText?.includes("___")) return "fib"
    return "descriptive"
  }
  return "mcq"
}

interface GeneratedQuestionReviewCardProps {
  q: GeneratedCompetitiveQuestion
  idx: number
  isSelected: boolean
  isExpanded: boolean
  onToggleSelect: (id: string) => void
  onEdit: (q: GeneratedCompetitiveQuestion) => void
  onDelete: (id: string) => void
  onToggleSolution: (id: string) => void
}

const GeneratedQuestionReviewCard = memo(function GeneratedQuestionReviewCard({
  q,
  idx,
  isSelected,
  isExpanded,
  onToggleSelect,
  onEdit,
  onDelete,
  onToggleSolution,
}: GeneratedQuestionReviewCardProps) {
  const qFormat = getQuestionFormat(q)
  const isDescriptive = qFormat === "descriptive" || q.type === "descriptive"
  const isTF = qFormat === "true_false"
  const parsedAR = parseAssertionReason(q.questionText)
  const isAR = qFormat === "assertion" || Boolean(parsedAR)

  const displayOptions = isTF ? ["True", "False"] : (q.options || [])
  const displayCorrectAnswer = isTF
    ? (String(q.correctAnswer).toLowerCase().includes("false") || q.correctAnswer === "Option B" ? "False" : "True")
    : q.correctAnswer

  const isMulti = qFormat === "mcq_multi"

  const formatLabel =
    isDescriptive ? "Descriptive" :
    isTF ? "True / False" :
    isAR ? "Assertion & Reason" :
    qFormat === "diagram" ? "Diagram Based" :
    qFormat === "fib" ? "Fill in the Blanks" :
    isMulti ? "MCQ (Multiple Correct)" : "MCQ"

  return (
    <div
      className={`bg-white rounded-2xl border transition-all p-3.5 sm:p-5 shadow-xs ${
        isSelected
          ? "border-slate-300 ring-2 ring-slate-900/5 shadow-2xs"
          : "border-slate-200 opacity-60 bg-slate-50/40"
      }`}
    >
      {/* Question Card Header: Single clean row */}
      <div className="flex items-start sm:items-center justify-between gap-2 mb-3.5 pb-2.5 border-b border-slate-100">
        {/* Checkbox + Number + Subject + Class + Chapter + Format + PYQ Ref + Difficulty */}
        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap xl:flex-nowrap min-w-0 flex-1">
          <input
            type="checkbox"
            checked={isSelected}
            onChange={() => onToggleSelect(q.id)}
            className="w-4 h-4 rounded text-[#324158] focus:ring-[#1E293B] cursor-pointer accent-[#1E293B] shrink-0"
          />
          <span className="w-6 h-6 rounded-lg bg-[#1E293B] text-white text-xs font-medium flex items-center justify-center shadow-2xs shrink-0">
            {idx + 1}
          </span>
          {q.subject && (
            <span className="text-[10px] font-bold text-[#324158] bg-[#eaf0f8] border border-[#324158]/20 px-2 py-0.5 rounded-md shrink-0 whitespace-nowrap">
              {q.subject}
            </span>
          )}
          {q.grade && (
            <span className="text-[10px] font-semibold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded-md shrink-0 whitespace-nowrap">
              Class {q.grade}th
            </span>
          )}
          <span className="text-xs font-medium text-slate-800 truncate min-w-0" title={q.chapter}>
            {q.chapter}
          </span>

          <span className="px-2 py-0.5 rounded-md border text-[11px] font-normal shrink-0 whitespace-nowrap bg-[#eaf0f8] text-[#324158] border-[#324158]/20">
            {formatLabel}
          </span>

          {q.pyqReference && (
            <span
              className="px-2 py-0.5 rounded-md bg-[#eaf0f8] text-[#324158] border border-[#324158]/20 inline-flex items-center gap-1 text-[11px] font-normal shrink-0 max-w-full sm:max-w-[300px] whitespace-nowrap"
              title={q.pyqReference}
            >
              <Target className="w-3 h-3 text-[#324158] shrink-0" />
              <span className="truncate">{q.pyqReference}</span>
            </span>
          )}

          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium uppercase text-[10px] tracking-wider shrink-0 whitespace-nowrap">
            {q.difficulty}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[11px] sm:text-xs font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md whitespace-nowrap">
            +{q.marks}m{q.negativeMark > 0 ? ` / -${q.negativeMark}m` : ""}
          </span>
          <button
            type="button"
            onClick={() => onEdit(q)}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            title="Edit Question"
          >
            <Edit3 size={15} />
          </button>
          <button
            type="button"
            onClick={() => onDelete(q.id)}
            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
            title="Delete Question"
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      {/* Question Statement with LaTeX Math & Matrices */}
      {parsedAR ? (
        <div className="space-y-2.5 pl-0 sm:pl-8 mb-4">
          <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-[#eaf0f8] border border-[#324158]/20 text-slate-900 shadow-2xs">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-[#324158] bg-[#eaf0f8] border border-[#324158]/20 px-2 py-0.5 rounded shadow-2xs">
                Assertion (A)
              </span>
            </div>
            <div className="text-xs sm:text-sm font-normal leading-relaxed text-slate-800 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
              <MathRenderer content={parsedAR.assertion} />
            </div>
          </div>

          <div className="p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-[#eaf0f8] border border-[#324158]/20 text-slate-900 shadow-2xs">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-[#324158] bg-[#eaf0f8] border border-[#324158]/20 px-2 py-0.5 rounded shadow-2xs">
                Reason (R)
              </span>
            </div>
            <div className="text-xs sm:text-sm font-normal leading-relaxed text-slate-800 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
              <MathRenderer content={parsedAR.reason} />
            </div>
          </div>
        </div>
      ) : (
        <div className="text-xs sm:text-sm font-normal text-slate-800 pl-0 sm:pl-8 mb-4 leading-relaxed overflow-x-auto overflow-y-hidden [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          <MathRenderer content={q.questionText} />
        </div>
      )}

      {/* Diagram / Figure reference */}
      {q.questionImage && (
        <div className="pl-0 sm:pl-8 mb-4 max-w-xl">
          <QuestionDiagram src={q.questionImage} />
        </div>
      )}

      {/* Descriptive Model Answer & Rubric OR MCQ Options Grid */}
      {isDescriptive ? (
        <div className="space-y-3 pl-0 sm:pl-8 mb-4">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-700">
                Model / Reference Answer
              </span>
              {q.wordLimit && (
                <span className="text-[11px] text-slate-500 font-medium bg-white border border-slate-200 px-2 py-0.5 rounded">
                  Word Limit: ~{q.wordLimit} words
                </span>
              )}
            </div>
            <div className="text-xs sm:text-sm font-normal text-slate-800 leading-relaxed overflow-x-auto">
              <MathRenderer content={Array.isArray(q.correctAnswer) ? q.correctAnswer.join(", ") : (q.correctAnswer || "Model answer / key concepts to be evaluated by AI.")} />
            </div>
          </div>
          {q.explanation && (
            <div className="p-3 rounded-xl bg-[#eaf0f8]/70 border border-[#324158]/20">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#324158] block mb-1">
                Scoring Rubric &amp; Key Evaluation Points
              </span>
              <div className="text-xs sm:text-sm font-normal text-[#26354B] leading-relaxed overflow-x-auto">
                <MathRenderer content={q.explanation} />
              </div>
            </div>
          )}
        </div>
      ) : (
      <div className={`grid gap-2.5 sm:gap-3 pl-0 sm:pl-8 mb-4 ${isTF ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-2"}`}>
        {displayOptions.map((opt, oi) => {
          const label = isTF ? (opt === "True" ? "T" : "F") : ["A", "B", "C", "D"][oi]
          const isCorrect = isTF
            ? opt === displayCorrectAnswer
            : Array.isArray(q.correctAnswer)
            ? (q.correctAnswer.includes(label) || q.correctAnswer.some(a => String(a).trim().toLowerCase() === opt.trim().toLowerCase()))
            : (opt === displayCorrectAnswer || q.correctAnswer === label || String(q.correctAnswer).trim().toLowerCase() === opt.trim().toLowerCase())

          return (
            <div
              key={oi}
              className={`p-3 sm:p-3.5 rounded-xl border flex items-start gap-2.5 sm:gap-3 transition-all ${
                isCorrect
                  ? "bg-[#eaf0f8]/70 border-[#324158]/60 text-[#1E293B] font-normal shadow-2xs"
                  : "bg-slate-50/60 border-slate-200 text-slate-700 hover:bg-white"
              }`}
            >
              <span
                className={`w-6 h-6 sm:w-7 sm:h-7 rounded-lg text-xs font-medium flex items-center justify-center shrink-0 mt-0.5 ${
                  isCorrect
                    ? "bg-[#324158] text-white shadow-2xs"
                    : isTF
                    ? "bg-slate-200 text-slate-700"
                    : "bg-white border border-slate-200 text-slate-700"
                }`}
              >
                {isCorrect ? "✓" : label}
              </span>

              <div className="flex-1 text-xs sm:text-sm font-normal pt-0.5 leading-relaxed overflow-x-auto overflow-y-hidden [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden space-y-1.5">
                <MathRenderer content={opt} />
                {q.optionImages?.[oi] && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={q.optionImages[oi]}
                    alt={`Option ${label}`}
                    loading="lazy"
                    className="max-h-36 max-w-full rounded-lg border border-slate-200/80 bg-white p-1 object-contain"
                  />
                )}
              </div>

              {isCorrect && (
                <span className="text-[10px] font-medium text-[#324158] bg-[#eaf0f8] border border-[#324158]/20 px-1.5 py-0.5 rounded shrink-0 self-start mt-0.5">
                  Correct
                </span>
              )}
            </div>
          )
        })}
      </div>
      )}

      {/* Solution Accordion */}
      <div className="pl-0 sm:pl-8 pt-1">
        <button
          type="button"
          onClick={() => onToggleSolution(q.id)}
          className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline flex items-center gap-1.5 cursor-pointer"
        >
          {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          <span>{isExpanded ? "Hide Solution" : "View Step-by-Step Solution"}</span>
        </button>

        {isExpanded && (
          <div className="mt-2.5 p-3 sm:p-4 rounded-xl sm:rounded-2xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 leading-relaxed space-y-2 overflow-x-auto">
            <span className="font-medium text-slate-600 block text-xs uppercase tracking-wider">
              Concept &amp; Detailed Solution:
            </span>
            <MathRenderer content={q.explanation} />
          </div>
        )}
      </div>
    </div>
  )
})

const QUESTION_FORMAT_LABELS: Record<string, string> = {
  mcq: "MCQ – Single Correct",
  mcq_multi: "MCQ – Multiple Correct",
  assertion: "Assertion & Reason",
  true_false: "True / False",
  fib: "Fill in the Blanks",
  descriptive: "Descriptive / Long Answer",
  diagram: "Diagram / Visual",
}

const QUESTION_FORMAT_ALIASES: Record<string, string> = {
  mcq_single: "mcq",
  mcq_multiple: "mcq_multi",
  assertion_reason: "assertion",
  truefalse: "true_false",
  fill_in_the_blanks: "fib",
  fillblanks: "fib",
  diagram_based: "diagram",
  short_answer: "descriptive",
  long_descriptive: "descriptive",
}

export const getSynchronizedConfigs = (exam: ExamTarget, subjects: CompetitiveSubject[]) => {
  const dist: Record<string, SubjectConfig> = {}
  const typeDist: Record<string, SubjectTypeRow[]> = {}

  const defaultFormats = [
    { id: "mcq", label: "MCQ – Single Correct", checked: true, count: 0, marks: exam === "NEET" || exam === "JEE_MAIN" || exam === "JEE_ADVANCED" ? 4 : 1 },
    { id: "mcq_multi", label: "MCQ – Multiple Correct", checked: false, count: 0, marks: exam === "JEE_ADVANCED" ? 4 : 1 },
    { id: "assertion", label: "Assertion & Reason", checked: false, count: 0, marks: exam === "NEET" || exam === "JEE_MAIN" || exam === "JEE_ADVANCED" ? 4 : 1 },
    { id: "diagram", label: "Diagram / Visual", checked: false, count: 0, marks: exam === "NEET" || exam === "JEE_MAIN" || exam === "JEE_ADVANCED" ? 4 : 1 },
    { id: "true_false", label: "True / False", checked: false, count: 0, marks: 1 },
    { id: "fib", label: "Fill in the Blanks", checked: false, count: 0, marks: 1 },
    { id: "descriptive", label: "Descriptive / Long Answer", checked: false, count: 0, marks: 2 },
  ]

  let c11Weight = 20
  let c12Weight = 80

  if (exam === "MHT_CET" || exam === "MHT_CET_PCB") {
    c11Weight = 20
    c12Weight = 80
    subjects.forEach((sub) => {
      const qCount = sub === "Biology" && !subjects.includes("Mathematics") ? 100 : 50
      const mpq = sub === "Mathematics" ? 2 : 1
      dist[sub] = { questions: qCount, marksPerQuestion: mpq, marks: qCount * mpq }
      typeDist[sub] = [{ rowId: `${sub}_mcq`, formatId: "mcq", count: qCount, marks: mpq }]
    })
  } else if (exam === "NEET") {
    c11Weight = 50
    c12Weight = 50
    subjects.forEach((sub) => {
      const qCount = sub === "Biology" ? 90 : 45
      const mpq = 4
      dist[sub] = { questions: qCount, marksPerQuestion: mpq, marks: qCount * mpq }
      typeDist[sub] = [{ rowId: `${sub}_mcq`, formatId: "mcq", count: qCount, marks: mpq }]
    })
  } else if (exam === "JEE_MAIN") {
    c11Weight = 45
    c12Weight = 55
    subjects.forEach((sub) => {
      const qCount = 25
      const mpq = 4
      dist[sub] = { questions: qCount, marksPerQuestion: mpq, marks: qCount * mpq }
      typeDist[sub] = [{ rowId: `${sub}_mcq`, formatId: "mcq", count: qCount, marks: mpq }]
    })
  } else if (exam === "JEE_ADVANCED") {
    c11Weight = 50
    c12Weight = 50
    subjects.forEach((sub) => {
      const qCount = 18
      const mpq = 4
      dist[sub] = { questions: qCount, marksPerQuestion: mpq, marks: qCount * mpq }
      typeDist[sub] = [{ rowId: `${sub}_mcq`, formatId: "mcq", count: qCount, marks: mpq }]
    })
  } else {
    c11Weight = 50
    c12Weight = 50
    subjects.forEach((sub) => {
      const qCount = 20
      const mpq = 2
      dist[sub] = { questions: qCount, marksPerQuestion: mpq, marks: qCount * mpq }
      typeDist[sub] = [{ rowId: `${sub}_mcq`, formatId: "mcq", count: qCount, marks: mpq }]
    })
  }

  return { dist, formats: defaultFormats, typeDist, c11Weight, c12Weight }
}

const initialSynchronizedSetup = getSynchronizedConfigs("MHT_CET", ["Physics", "Chemistry", "Mathematics"])

export interface EntranceExamStudioProps {
  mode?: "admin" | "student"
  onStudentExamCreated?: (exam: any, quota: any) => void
  onStudentQuotaLoaded?: (quota: any) => void
}

export function EntranceExamStudio({
  mode = "admin",
  onStudentExamCreated,
  onStudentQuotaLoaded,
}: EntranceExamStudioProps) {
  const isStudent = mode === "student"
  const router = useRouter()
  const searchParams = useSearchParams()
  const editExamId = searchParams.get("edit")
  const [editingExamId, setEditingExamId] = useState<string | null>(editExamId)
  const [hasRegeneratedQuestions, setHasRegeneratedQuestions] = useState(false)
  const activeEditRegenBatchRef = useRef<string | null>(null)
  const [isLoadingExistingExam, setIsLoadingExistingExam] = useState(false)

  // ─── Filter & Selection States ───
  const [selectedExam, setSelectedExam] = useState<ExamTarget>("MHT_CET")
  const [selectedGrade, setSelectedGrade] = useState<GradeLevel | "both">("both")
  const [selectedSubject, setSelectedSubject] = useState<CompetitiveSubject>("Physics")
  const [selectedSubjects, setSelectedSubjects] = useState<CompetitiveSubject[]>(["Physics", "Chemistry", "Mathematics"])
  const [examDropdownOpen, setExamDropdownOpen] = useState(false)
  const [subjectDropdownOpen, setSubjectDropdownOpen] = useState(false)
  const [currentStep, setCurrentStep] = useState(1)

  const STEPS = [
    { step: 1, label: "Exam" },
    { step: 2, label: "Content & Blueprint" },
    { step: 3, label: "Questions" },
    { step: 4, label: "Exam Details" },
    { step: 5, label: "Settings" },
    { step: 6, label: "Publish" },
  ]

  // Step 2: Content & Blueprint States
  const [activeSubjectTab, setActiveSubjectTab] = useState<CompetitiveSubject>("Physics")
  const [classFilter, setClassFilter] = useState<"all" | "11" | "12">("all")
  const [expandedClasses, setExpandedClasses] = useState<{ "11": boolean; "12": boolean }>({
    "11": true,
    "12": false,
  })

  // Blueprint Format Matrix & Per-Subject Distribution
  const [generationMode, setGenerationMode] = useState<"manual" | "auto" | "bank">("bank")
  const [bankFilterMode, setBankFilterMode] = useState<"all" | "pyq_only" | "practice_only">("all")
  const [bankFillShortfallWithAi, setBankFillShortfallWithAi] = useState<boolean>(false)
  const [bankSubMode, setBankSubMode] = useState<"shift_paper" | "chapter_wise">("shift_paper")
  const [selectedBankShiftYear, setSelectedBankShiftYear] = useState<string>("")
  const [selectedBankShiftIds, setSelectedBankShiftIds] = useState<string[]>([])
  const [combinedShiftSubjectCounts, setCombinedShiftSubjectCounts] = useState<Record<string, number>>({})
  const [combinedShiftSubjectDrafts, setCombinedShiftSubjectDrafts] = useState<Record<string, string>>({})
  const [shiftMarksPerSubDrafts, setShiftMarksPerSubDrafts] = useState<Record<string, string>>({})
  const [loadedShiftIds, setLoadedShiftIds] = useState<string[]>([])
  const [hasReviewedShiftSubjectCounts, setHasReviewedShiftSubjectCounts] = useState(false)
  const [subjectMarksDraft, setSubjectMarksDraft] = useState<Record<string, string>>({})
  const [bankAvailability, setBankAvailability] = useState<{
    totalAvailable: number
    bySubject: Record<string, number>
    byChapter: Record<string, number>
    yearDetails: Array<{ year: number; total: number; bySubject: Record<string, number> }>
    shiftOptions: Array<{
      id: string
      year: number
      label: string
      source: "bank"
      cachedCount: number
      approxQuestions: number
      subjects: string[]
      subjectCounts?: Record<string, number>
    }>
    examShiftCounts: Record<string, number>
    practiceAvailable: number
    loading: boolean
  }>({
    totalAvailable: 0,
    bySubject: {},
    byChapter: {},
    yearDetails: [],
    shiftOptions: [],
    examShiftCounts: {},
    practiceAvailable: 0,
    loading: false,
  })
  const [blueprintFormats, setBlueprintFormats] = useState(initialSynchronizedSetup.formats)

  // Subject-wise Marks & Syllabus Weightage States
  const [subjectDist, setSubjectDist] = useState<Record<string, SubjectConfig>>(initialSynchronizedSetup.dist)
  const [subjectTypeDist, setSubjectTypeDist] = useState<Record<string, SubjectTypeRow[]>>(initialSynchronizedSetup.typeDist)
  const [class11Weightage, setClass11Weightage] = useState<number>(initialSynchronizedSetup.c11Weight)
  const [class12Weightage, setClass12Weightage] = useState<number>(initialSynchronizedSetup.c12Weight)

  // Chapter Selection
  const [selectedChapters, setSelectedChapters] = useState<string[]>([])
  const [chapterSearch, setChapterSearch] = useState("")
  const [expandedChapterInfo, setExpandedChapterInfo] = useState<string | null>(null)

  // Custom Topics & Accordion
  const [showAdvancedInputs, setShowAdvancedInputs] = useState(false)
  const [selectedTopics, setSelectedTopics] = useState<string[]>([])
  const [manualTopicInput, setManualTopicInput] = useState("")

  // PDF Syllabus Upload
  const [uploadedPdf, setUploadedPdf] = useState<{
    name: string
    size: number
    wordCount: number
  } | null>(null)
  const [uploadedSyllabusText, setUploadedSyllabusText] = useState("")
  const [isUploadingPdf, setIsUploadingPdf] = useState(false)
  const [pdfError, setPdfError] = useState<string | null>(null)
  const pdfInputRef = useRef<HTMLInputElement>(null)

  // Blueprint Settings
  const [questionCount, setQuestionCount] = useState<number>(0)
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "balanced" | "hard">("balanced")
  const [pattern, setPattern] = useState<"mcq_single" | "assertion_reason" | "mixed">("mixed")
  const [focusPYQ, setFocusPYQ] = useState(false)
  const [selectedPyqYears, setSelectedPyqYears] = useState<string[]>([])

  // Step 2: Negative Marking States (Customizable in Blueprint Step)
  const [negativeMarkingEnabled, setNegativeMarkingEnabled] = useState<boolean>(false)
  const [negativeMarkPenalty, setNegativeMarkPenalty] = useState<number>(() => {
    const meta = EXAM_TARGETS.find((e) => e.id === "MHT_CET")
    return meta?.defaultNegativeMarks && meta.defaultNegativeMarks > 0 ? meta.defaultNegativeMarks : 1
  })

  const syncNegativeMarkingInstruction = (enabled: boolean, penalty: number) => {
    setInstructions((prev) => {
      const base =
        prev && prev.length > 0
          ? prev
          : [
              "Read all questions carefully before answering.",
              "Do not switch tabs or exit the exam screen during the test.",
              "Ensure you have completed all required questions before finishing the exam.",
            ]
      if (enabled) {
        const negText = `Negative marking: -${penalty} marks will be deducted for each incorrect response.`
        const hasNeg = base.some((i) => i.toLowerCase().includes("negative marking"))
        if (!hasNeg) return [...base, negText]
        return base.map((i) => (i.toLowerCase().includes("negative marking") ? negText : i))
      }
      return base.filter((i) => !i.toLowerCase().includes("negative marking"))
    })
  }

  const handleToggleNegativeMarking = (enabled: boolean) => {
    const cleanPenalty = Math.max(0, Number(negativeMarkPenalty) || 1)
    setNegativeMarkingEnabled(enabled)
    setEvalSettings((prev) => ({ ...prev, enableNegativeMarking: enabled }))
    syncNegativeMarkingInstruction(enabled, cleanPenalty)
    if (generatedQuestions.length > 0) {
      setGeneratedQuestions((prev) =>
        prev.map((q) => {
          const isDesc = q.type === "descriptive" || q.questionFormat === "descriptive"
          return isDesc ? q : { ...q, negativeMark: enabled ? cleanPenalty : 0 }
        })
      )
    }
  }

  const handleNegativePenaltyChange = (penalty: number) => {
    const cleanPenalty = Number.isFinite(penalty) && penalty >= 0 ? Math.min(10, Math.round(penalty * 100) / 100) : 0
    setNegativeMarkPenalty(cleanPenalty)
    if (negativeMarkingEnabled) {
      syncNegativeMarkingInstruction(true, cleanPenalty)
      if (generatedQuestions.length > 0) {
        setGeneratedQuestions((prev) =>
          prev.map((q) => {
            const isDesc = q.type === "descriptive" || q.questionFormat === "descriptive"
            return isDesc ? q : { ...q, negativeMark: cleanPenalty }
          })
        )
      }
    }
  }

  // Generation & Status
  const [isGenerating, setIsGenerating] = useState(false)
  const [generationStep, setGenerationStep] = useState(0)
  const [isGeneratingMissing, setIsGeneratingMissing] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // Questions Review & Publishing
  const [generatedQuestions, setGeneratedQuestions] = useState<GeneratedCompetitiveQuestion[]>([])
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<Set<string>>(new Set())
  const [expandedSolutions, setExpandedSolutions] = useState<Set<string>>(new Set())
  const [examTitle, setExamTitle] = useState("")
  const [examAbout, setExamAbout] = useState("")
  const [creatingExam, setCreatingExam] = useState(false)
  const [editingQuestion, setEditingQuestion] = useState<GeneratedCompetitiveQuestion | null>(null)
  const [formatFilter, setFormatFilter] = useState<string>("all")
  const [subjectFilter, setSubjectFilter] = useState<string>("all")
  const [autoConfirmModalOpen, setAutoConfirmModalOpen] = useState(false)
  const [autoDraftTitle, setAutoDraftTitle] = useState("")
  const [autoDraftDuration, setAutoDraftDuration] = useState<number>(60)
  const [autoDraftPassMarks, setAutoDraftPassMarks] = useState<number>(80)
  const [autoDurTouched, setAutoDurTouched] = useState(false)
  const [autoPassTouched, setAutoPassTouched] = useState(false)
  const [printModalOpen, setPrintModalOpen] = useState(false)
  const [printMode, setPrintMode] = useState<"student" | "teacher">("student")
  const [printDropdownOpen, setPrintDropdownOpen] = useState(false)
  const [coachingName, setCoachingName] = useState<string>("")
  const [hasCompetitiveAccess, setHasCompetitiveAccess] = useState<boolean | null>(null)
  const [allowedCompetitiveSubjects, setAllowedCompetitiveSubjects] = useState<CompetitiveSubject[] | null>(null)
  const [isExamQuotaReached, setIsExamQuotaReached] = useState(false)
  const [maxExams, setMaxExams] = useState(20)
  const [examCount, setExamCount] = useState(0)

  const refreshQuotaState = useCallback((emitUpdateEvent = false) => {
    if (isStudent) {
      fetch("/api/student/exams", { credentials: "include" })
        .then((res) => {
          if (res.status === 401) {
            router.push("/student/login")
            return null
          }
          return res.json()
        })
        .then((data) => {
          if (!data) return
          setHasCompetitiveAccess(data.canUseEntranceGenerator !== false)
          setAllowedCompetitiveSubjects([])
          if (data.quota) {
            const maxAllowed = Number(data.quota.maxPracticeExams ?? 5)
            const used = Number(data.quota.practiceExamsUsed ?? 0)
            const rem = Number(data.quota.remainingPracticeExams ?? Math.max(0, maxAllowed - used))
            const orgFull = Boolean(data.quota.orgQuotaReached)
            setMaxExams(maxAllowed)
            setExamCount(used)
            setIsExamQuotaReached(rem <= 0 || orgFull)
            onStudentQuotaLoaded?.(data.quota)
          }
          if (emitUpdateEvent && typeof window !== "undefined") {
            window.dispatchEvent(new Event("student-quota-updated"))
          }
        })
        .catch(() => {
          setHasCompetitiveAccess(true)
          setAllowedCompetitiveSubjects([])
        })
      return
    }

    getInstituteAccessCached()
      .then((data) => {
        if (!data) throw new Error("Failed")
        setHasCompetitiveAccess(data.hasCompetitiveAccess !== false)
        const rawAllowed = Array.isArray(data.allowedCompetitiveSubjects)
          ? (data.allowedCompetitiveSubjects.filter((s: unknown): s is CompetitiveSubject =>
              ["Physics", "Chemistry", "Mathematics", "Biology"].includes(String(s))
            ))
          : []
        setAllowedCompetitiveSubjects(rawAllowed)
        setIsExamQuotaReached(Boolean(data.isExamQuotaReached))
        if (data.maxExams !== undefined) setMaxExams(Number(data.maxExams))
        if (data.examCount !== undefined) setExamCount(Number(data.examCount))
      })
      .catch(() => {
        setHasCompetitiveAccess(true)
        setAllowedCompetitiveSubjects([])
        setIsExamQuotaReached(false)
      })
  }, [isStudent, router, onStudentQuotaLoaded])

  useEffect(() => {
    refreshQuotaState(false)
  }, [refreshQuotaState])

  // Load existing exam for editing if ?edit=<id> is present
  useEffect(() => {
    if (!editExamId) return
    setHasRegeneratedQuestions(false)
    activeEditRegenBatchRef.current = null
    setIsLoadingExistingExam(true)
    const fetchUrl = isStudent ? `/api/student/exams/${editExamId}` : `/api/exams/${editExamId}`
    fetch(fetchUrl, { credentials: "include" })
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
        if (exam.examType && ["NEET", "JEE_MAIN", "JEE_ADVANCED", "MHT_CET", "MHT_CET_PCB"].includes(exam.examType)) {
          setSelectedExam(exam.examType as ExamTarget)
        }
        if (exam.subject) {
          setSelectedSubject(exam.subject as CompetitiveSubject)
          setSelectedSubjects([exam.subject as CompetitiveSubject])
          setActiveSubjectTab(exam.subject as CompetitiveSubject)
        }
        if (exam.class) {
          if (exam.class.includes("11") && exam.class.includes("12")) {
            setSelectedGrade("both")
          } else if (exam.class.includes("11")) {
            setSelectedGrade("11")
          } else if (exam.class.includes("12")) {
            setSelectedGrade("12")
          }
        }
        if (exam.duration) setDuration(exam.duration)
        setTimingMode(normalizeExamTimingMode(exam.settings?.timingMode))
        if (Array.isArray(exam.settings?.timingGroups) && exam.settings.timingGroups.length > 0) {
          setTimingGroups(exam.settings.timingGroups)
        }
        if (Array.isArray(exam.sections)) {
          const loadedSecDurs: Record<string, number> = {}
          exam.sections.forEach((sec: any) => {
            const secKey = String(sec.subject || sec.name || "").trim()
            if (secKey && typeof sec.duration === "number" && sec.duration > 0) {
              loadedSecDurs[secKey] = sec.duration
            }
          })
          if (Object.keys(loadedSecDurs).length > 0) {
            setSectionDurations(loadedSecDurs)
          }
        }
        if (exam.totalMarks) setExamTotalMarks(exam.totalMarks)
        if (exam.passMarks) setPassMarks(exam.passMarks)
        if (exam.questionsPerMin) setQuestionsPerMinute(String(exam.questionsPerMin))
        if (Array.isArray(exam.instructions)) {
          setInstructions(exam.instructions)
        } else if (typeof exam.instructions === "string") {
          setInstructions(exam.instructions.split("\n").filter(Boolean))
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

        // Eval & proctoring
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
        if (exam.sections?.[0]?.negativeMarking !== undefined) {
          setNegativeMarkingEnabled(Boolean(exam.sections[0].negativeMarking))
        }
        const loadedNegMark = exam.sections?.[0]?.sectionNegativeMark || exam.sections?.[0]?.questions?.[0]?.negativeMark
        if (loadedNegMark !== undefined && loadedNegMark > 0) {
          setNegativeMarkPenalty(loadedNegMark)
        }

        // Questions mapping
        const loadedQuestions: GeneratedCompetitiveQuestion[] = (exam.sections || []).flatMap((sec: any) =>
          (sec.questions || []).map((q: any, idx: number) => ({
            id: q.id || `loaded_${idx}_${Math.random().toString(36).slice(2, 7)}`,
            type: q.type === "descriptive" || q.questionFormat === "descriptive" ? ("descriptive" as const) : ("mcq" as const),
            questionFormat: q.questionFormat || q.type || "mcq",
            questionText: q.questionText || "",
            questionImage: q.questionImage,
            difficulty: q.difficulty || "medium",
            marks: q.marks || (q.type === "descriptive" ? 5 : 4),
            negativeMark: q.type === "descriptive" ? 0 : (q.negativeMark !== undefined ? q.negativeMark : (exam.settings?.negativeMarking ? (loadedNegMark || 1) : 0)),
            options: Array.isArray(q.options) ? q.options : [],
            optionImages: Array.isArray(q.optionImages) ? q.optionImages : undefined,
            correctAnswer: q.correctAnswer || "",
            explanation: q.explanation || "",
            chapter: q.chapter || exam.subject || "General",
            subject: q.subject || exam.subject || "",
            grade: q.grade || "",
            pyqReference: q.pyqReference,
            wordLimit: q.wordLimit,
          }))
        )

        if (loadedQuestions.length > 0) {
          setGeneratedQuestions(loadedQuestions)
          setSelectedQuestionIds(new Set(loadedQuestions.map((q) => q.id)))

          // Pre-populate chapters from loaded questions
          const existingChapters = Array.from(
            new Set(loadedQuestions.map((q) => q.chapter).filter((c) => Boolean(c) && c !== "General"))
          )
          if (existingChapters.length > 0) {
            setSelectedChapters(existingChapters)
          }

          // Pre-populate subjects if sections contain distinct subjects
          const sectionSubjects = (exam.sections || [])
            .map((s: any) => s.name || s.subject)
            .filter((s: string) => ["Physics", "Chemistry", "Mathematics", "Biology"].includes(s)) as CompetitiveSubject[]
          if (sectionSubjects.length > 0) {
            const uniqueSubs = Array.from(new Set(sectionSubjects))
            setSelectedSubjects(uniqueSubs)
          }

          // Pre-populate format counts in blueprint
          const formatCounts: Record<string, { count: number; marks: number }> = {}
          loadedQuestions.forEach((q) => {
            const fmt = q.questionFormat || q.type || "mcq"
            if (!formatCounts[fmt]) formatCounts[fmt] = { count: 0, marks: 0 }
            formatCounts[fmt].count += 1
            formatCounts[fmt].marks = q.marks || 4
          })
          if (Object.keys(formatCounts).length > 0) {
            setBlueprintFormats((prev) =>
              prev.map((f) => {
                const found = formatCounts[f.id]
                if (found) {
                  return { ...f, checked: true, count: found.count, marks: found.marks }
                }
                return f
              })
            )
          }

          // Pre-populate subject & per-subject question-type distribution
          const subCounts: Record<string, { count: number; marks: number }> = {}
          const subTypeCounts: Record<string, Record<string, { count: number; marks: number }>> = {}
          loadedQuestions.forEach((q) => {
            const sec = (exam.sections || []).find((s: any) =>
              (s.questions || []).some((sq: any) => sq.id === q.id || sq._id === q.id)
            )
            const sub = sec?.name || exam.subject || "Physics"
            if (!subCounts[sub]) subCounts[sub] = { count: 0, marks: 0 }
            subCounts[sub].count += 1
            const qMarks = q.marks || 4
            subCounts[sub].marks += qMarks

            const rawFmt = String(q.questionFormat || q.type || "mcq")
            const canonicalFmt = QUESTION_FORMAT_ALIASES[rawFmt] || (QUESTION_FORMAT_LABELS[rawFmt] ? rawFmt : "mcq")
            if (!subTypeCounts[sub]) subTypeCounts[sub] = {}
            if (!subTypeCounts[sub][canonicalFmt]) subTypeCounts[sub][canonicalFmt] = { count: 0, marks: qMarks }
            subTypeCounts[sub][canonicalFmt].count += 1
            subTypeCounts[sub][canonicalFmt].marks = qMarks
          })
          if (Object.keys(subCounts).length > 0) {
            setSubjectDist((prev) => {
              const updated = { ...prev }
              for (const [subName, info] of Object.entries(subCounts)) {
                updated[subName] = {
                  questions: info.count,
                  marks: info.marks,
                  marksPerQuestion: Math.max(1, Math.round(info.marks / Math.max(1, info.count))),
                }
              }
              return updated
            })
            setSubjectTypeDist((prev) => {
              const updated = { ...prev }
              for (const [subName, fmtMap] of Object.entries(subTypeCounts)) {
                updated[subName] = Object.entries(fmtMap).map(([fmtId, info], idx) => ({
                  rowId: `${subName}_${fmtId}_loaded_${idx}`,
                  formatId: fmtId,
                  count: info.count,
                  marks: Math.max(1, info.marks),
                }))
              }
              return updated
            })
          }

          setCurrentStep(3) // Jump directly to Questions step so user can edit right away!
        }

        const savedGeneratorSetup = exam.settings?.competitiveGenerator
        if (savedGeneratorSetup && typeof savedGeneratorSetup === "object") {
          if (Array.isArray(savedGeneratorSetup.selectedSubjects)) {
            setSelectedSubjects(savedGeneratorSetup.selectedSubjects)
          }
          if (savedGeneratorSetup.selectedExam) setSelectedExam(savedGeneratorSetup.selectedExam)
          if (savedGeneratorSetup.selectedGrade) setSelectedGrade(savedGeneratorSetup.selectedGrade)
          if (savedGeneratorSetup.selectedSubject) setSelectedSubject(savedGeneratorSetup.selectedSubject)
          if (savedGeneratorSetup.activeSubjectTab) setActiveSubjectTab(savedGeneratorSetup.activeSubjectTab)
          if (Array.isArray(savedGeneratorSetup.selectedChapters)) {
            setSelectedChapters(savedGeneratorSetup.selectedChapters)
          }
          if (Array.isArray(savedGeneratorSetup.selectedTopics)) {
            setSelectedTopics(savedGeneratorSetup.selectedTopics)
          }
          if (typeof savedGeneratorSetup.uploadedSyllabusText === "string") {
            setUploadedSyllabusText(savedGeneratorSetup.uploadedSyllabusText)
          }
          if (savedGeneratorSetup.uploadedPdf) setUploadedPdf(savedGeneratorSetup.uploadedPdf)
          if (Array.isArray(savedGeneratorSetup.blueprintFormats)) {
            setBlueprintFormats(savedGeneratorSetup.blueprintFormats.map((format: any) => {
              const rawId = String(format.id || "mcq")
              const id = QUESTION_FORMAT_ALIASES[rawId] || rawId
              return {
                ...format,
                id,
                label: QUESTION_FORMAT_LABELS[id] || format.label || id,
                count: Math.max(0, Math.min(200, Number(format.count) || 0)),
                marks: Math.max(1, Math.min(100, Number(format.marks) || 1)),
              }
            }))
          }
          if (savedGeneratorSetup.subjectDist && typeof savedGeneratorSetup.subjectDist === "object") {
            setSubjectDist(savedGeneratorSetup.subjectDist)
          }
          if (savedGeneratorSetup.subjectTypeDist && typeof savedGeneratorSetup.subjectTypeDist === "object") {
            setSubjectTypeDist(savedGeneratorSetup.subjectTypeDist)
          }
          if (
            savedGeneratorSetup.generationMode === "manual" ||
            savedGeneratorSetup.generationMode === "bank"
          ) {
            setGenerationMode(savedGeneratorSetup.generationMode)
          } else if (savedGeneratorSetup.generationMode === "auto") {
            setGenerationMode("manual")
          }
          if (
            savedGeneratorSetup.bankFilterMode === "all" ||
            savedGeneratorSetup.bankFilterMode === "pyq_only" ||
            savedGeneratorSetup.bankFilterMode === "practice_only"
          ) {
            setBankFilterMode(savedGeneratorSetup.bankFilterMode)
          }
          if (typeof savedGeneratorSetup.class11Weightage === "number") {
            const class11 = Math.max(0, Math.min(100, savedGeneratorSetup.class11Weightage))
            setClass11Weightage(class11)
            setClass12Weightage(100 - class11)
          } else if (typeof savedGeneratorSetup.class12Weightage === "number") {
            const class12 = Math.max(0, Math.min(100, savedGeneratorSetup.class12Weightage))
            setClass12Weightage(class12)
            setClass11Weightage(100 - class12)
          }
          if (typeof savedGeneratorSetup.questionCount === "number") {
            setQuestionCount(savedGeneratorSetup.questionCount)
          }
          if (["easy", "medium", "balanced", "hard"].includes(savedGeneratorSetup.difficulty)) {
            setDifficulty(savedGeneratorSetup.difficulty)
          }
          if (["mcq_single", "assertion_reason", "mixed"].includes(savedGeneratorSetup.pattern)) {
            setPattern(savedGeneratorSetup.pattern)
          }
          if (typeof savedGeneratorSetup.focusPYQ === "boolean") {
            setFocusPYQ(savedGeneratorSetup.focusPYQ)
          }
          if (Array.isArray(savedGeneratorSetup.pyqYears)) {
            setSelectedPyqYears(
              normalizePyqYears(savedGeneratorSetup.pyqYears).filter((y) => Number(y) >= 2015)
            )
          }
          if (
            savedGeneratorSetup.timingMode === "section_wise" ||
            savedGeneratorSetup.timingMode === "combined" ||
            savedGeneratorSetup.timingMode === "grouped"
          ) {
            setTimingMode(savedGeneratorSetup.timingMode)
          }
          if (Array.isArray(savedGeneratorSetup.timingGroups) && savedGeneratorSetup.timingGroups.length > 0) {
            setTimingGroups(savedGeneratorSetup.timingGroups)
          }
          if (
            savedGeneratorSetup.sectionDurations &&
            typeof savedGeneratorSetup.sectionDurations === "object"
          ) {
            setSectionDurations((prev) => ({
              ...(savedGeneratorSetup.sectionDurations || {}),
              ...prev,
            }))
          }
        }

        setIsLoadingExistingExam(false)
        toast.success(`Loaded "${exam.title}" for editing`)
      })
      .catch((err) => {
        console.error("Failed to load existing exam:", err)
        toast.error("Failed to load exam")
        setIsLoadingExistingExam(false)
      })
  }, [editExamId])

  // Step 4 & 5: Duration, Section-Wise & Grouped Timing States
  const [duration, setDuration] = useState<number>(30)
  const [timingMode, setTimingMode] = useState<ExamTimingMode>("combined")
  const [sectionDurations, setSectionDurations] = useState<Record<string, number>>({})
  const [timingGroups, setTimingGroups] = useState<TimingGroupConfig[]>([])
  const [examTotalMarks, setExamTotalMarks] = useState<number>(200)
  const [passMarks, setPassMarks] = useState<number>(80)
  const [questionsPerMinute, setQuestionsPerMinute] = useState<string>("")
  const [instructions, setInstructions] = useState<string[]>([
    "Read all questions carefully before answering.",
    "Do not switch tabs or exit the exam screen during the test.",
    "Ensure you have completed all required questions before finishing the exam.",
  ])

  // Step 5: Schedule & Settings States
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
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, "0")
    const day = String(d.getDate()).padStart(2, "0")
    return `${y}-${m}-${day}`
  })
  const [endHour, setEndHour] = useState<string>(() => {
    const d = new Date()
    d.setHours(d.getHours() + 2)
    let h = d.getHours() % 12
    if (h === 0) h = 12
    return String(h).padStart(2, "0")
  })
  const [endMinute, setEndMinute] = useState<string>(() => {
    const d = new Date()
    const min = Math.floor(d.getMinutes() / 5) * 5
    return String(min).padStart(2, "0")
  })
  const [endPeriod, setEndPeriod] = useState<"AM" | "PM">(() => {
    const d = new Date()
    d.setHours(d.getHours() + 2)
    return d.getHours() >= 12 ? "PM" : "AM"
  })
  const startDateInputRef = useRef<HTMLInputElement>(null)
  const endDateInputRef = useRef<HTMLInputElement>(null)

  const to24hTime = (hour12: string, minStr: string, period: "AM" | "PM") => {
    let h = parseInt(hour12, 10)
    if (isNaN(h)) h = 10
    if (period === "PM" && h < 12) h += 12
    if (period === "AM" && h === 12) h = 0
    const m = (minStr || "00").padStart(2, "0").slice(0, 2)
    return `${String(h).padStart(2, "0")}:${m}`
  }

  const startTime24 = to24hTime(startHour, startMinute, startPeriod)
  const endTime24 = to24hTime(endHour, endMinute, endPeriod)

  useEffect(() => {
    const endSchedule = getExamEndScheduleInputFromDuration(
      { startDate, startTime: startTime24 },
      duration,
    )
    if (!endSchedule) return

    setEndDate(endSchedule.endDate)
    const [hour, minute] = endSchedule.endTime.split(":").map(Number)
    setEndHour(String(hour % 12 || 12).padStart(2, "0"))
    setEndMinute(String(minute).padStart(2, "0"))
    setEndPeriod(hour >= 12 ? "PM" : "AM")
  }, [startDate, startTime24, duration])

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

  const activeSectionSubjects = useMemo(() => {
    const SUBJECT_SORT_ORDER = ["Physics", "Chemistry", "Mathematics", "Biology"]
    const selectedPool = generatedQuestions.filter((q) => selectedQuestionIds.has(q.id))
    const rawSubjects =
      selectedPool.length > 0
        ? Array.from(
            new Set(
              selectedPool.map((q) =>
                String(q.subject || activeSubjectTab || selectedSubject || "Physics")
              )
            )
          )
        : selectedSubjects.length > 0
          ? [...selectedSubjects]
          : [activeSubjectTab || selectedSubject || "Physics"]

    return rawSubjects.sort((a, b) => {
      const ia = SUBJECT_SORT_ORDER.indexOf(a)
      const ib = SUBJECT_SORT_ORDER.indexOf(b)
      if (ia !== -1 && ib !== -1) return ia - ib
      if (ia !== -1) return -1
      if (ib !== -1) return 1
      return a.localeCompare(b)
    })
  }, [generatedQuestions, selectedQuestionIds, selectedSubjects, activeSubjectTab, selectedSubject])

  const buildProportionalSectionDurations = useCallback(
    (subjectsList: string[], totalMins: number) => {
      const cleanTotal = Math.max(subjectsList.length * 5, Math.round(Number(totalMins) || 60))
      const selectedPool = generatedQuestions.filter((q) => selectedQuestionIds.has(q.id))
      const map: Record<string, number> = {}
      let allocated = 0
      subjectsList.forEach((sub, idx) => {
        const subQCount =
          selectedPool.length > 0
            ? selectedPool.filter(
                (q) =>
                  String(q.subject || activeSubjectTab || selectedSubject || "Physics") === sub
              ).length
            : Number(subjectDist[sub]?.questions || 0)
        const totalQCount =
          selectedPool.length > 0
            ? selectedPool.length
            : subjectsList.reduce(
                (sum, s) => sum + Math.max(0, Number(subjectDist[s]?.questions) || 0),
                0
              )
        const isLast = idx === subjectsList.length - 1
        const mins = isLast
          ? Math.max(5, cleanTotal - allocated)
          : totalQCount > 0
            ? Math.max(5, Math.round((subQCount / totalQCount) * cleanTotal))
            : Math.max(5, Math.round(cleanTotal / subjectsList.length))
        map[sub] = mins
        allocated += mins
      })
      return map
    },
    [generatedQuestions, selectedQuestionIds, subjectDist, activeSubjectTab, selectedSubject]
  )

  useEffect(() => {
    if (activeSectionSubjects.length === 0) return
    setSectionDurations((prev) => {
      let changed = false
      const next = { ...prev }
      const seeded = buildProportionalSectionDurations(
        activeSectionSubjects,
        duration || Math.max(30, activeSectionSubjects.length * 20)
      )
      for (const sub of activeSectionSubjects) {
        if (!next[sub] || next[sub] <= 0) {
          next[sub] = seeded[sub] || 15
          changed = true
        }
      }
      return changed ? next : prev
    })
  }, [activeSectionSubjects, buildProportionalSectionDurations, duration])

  const sectionTotalDuration = useMemo(
    () =>
      activeSectionSubjects.reduce(
        (sum, sub) => sum + Math.max(1, Math.round(Number(sectionDurations[sub]) || 15)),
        0
      ),
    [activeSectionSubjects, sectionDurations]
  )

  useEffect(() => {
    if (timingMode === "section_wise" && sectionTotalDuration > 0 && sectionTotalDuration !== duration) {
      setDuration(sectionTotalDuration)
    }
  }, [timingMode, sectionTotalDuration, duration])

  const reconciledTimingGroups = useMemo(
    () => reconcileTimingGroups(activeSectionSubjects, timingGroups, duration || 60),
    [activeSectionSubjects, timingGroups, duration]
  )

  const groupedTotalDuration = useMemo(
    () =>
      reconciledTimingGroups.reduce(
        (sum, grp) => sum + Math.max(1, Math.round(Number(grp.duration) || 15)),
        0
      ),
    [reconciledTimingGroups]
  )

  useEffect(() => {
    if (timingMode === "grouped" && groupedTotalDuration > 0 && groupedTotalDuration !== duration) {
      setDuration(groupedTotalDuration)
    }
  }, [timingMode, groupedTotalDuration, duration])

  const commitTimingGroups = (nextGroupsRaw: TimingGroupConfig[]) => {
    const cleanGroups = reconcileTimingGroups(activeSectionSubjects, nextGroupsRaw, duration || 60)
    setTimingGroups(cleanGroups)
    const sum = cleanGroups.reduce(
      (acc, grp) => acc + Math.max(1, Math.round(Number(grp.duration) || 15)),
      0
    )
    setDuration(sum)
    syncEndSchedule(startDate, startTime24, sum)
  }

  const handleMoveSubjectToGroup = (subName: string, targetGroupId: string) => {
    const updated = reconciledTimingGroups
      .map((grp) => {
        const filtered = grp.subjects.filter((s) => s !== subName)
        if (grp.id === targetGroupId) {
          const nextSubs = [...filtered, subName]
          return { ...grp, subjects: nextSubs, label: nextSubs.join(" + ") }
        }
        return { ...grp, subjects: filtered, label: filtered.join(" + ") }
      })
      .filter((grp) => grp.subjects.length > 0)
    commitTimingGroups(updated)
  }

  const handleSplitSubjectToNewGroup = (subName: string) => {
    const hostGroup = reconciledTimingGroups.find((g) => g.subjects.includes(subName))
    if (!hostGroup || hostGroup.subjects.length <= 1) return
    const nextGroups = reconciledTimingGroups.map((grp) => {
      if (grp.id !== hostGroup.id) return grp
      const rem = grp.subjects.filter((s) => s !== subName)
      return { ...grp, subjects: rem, label: rem.join(" + ") }
    })
    const usedIds = new Set(nextGroups.map((g) => g.id))
    let idx = nextGroups.length + 1
    while (usedIds.has(`grp_${idx}`)) idx++
    nextGroups.push({
      id: `grp_${idx}`,
      label: subName,
      subjects: [subName],
      duration: Math.max(5, Math.min(30, Math.round(hostGroup.duration / 2) || 10)),
    })
    commitTimingGroups(nextGroups)
  }

  const handleGroupDurationChange = (groupId: string, rawMinutes: number) => {
    const cleanMins = Math.max(1, Math.min(360, Math.round(rawMinutes || 1)))
    const next = reconciledTimingGroups.map((grp) =>
      grp.id === groupId ? { ...grp, duration: cleanMins } : grp
    )
    commitTimingGroups(next)
  }

  const applyTimingGroupPreset = (subjectBuckets: string[][]) => {
    const validBuckets = subjectBuckets.filter((b) => b.length > 0)
    if (validBuckets.length === 0) return
    const totalBudget = Math.max(activeSectionSubjects.length * 10, duration || 60)
    const totalSubs = Math.max(1, activeSectionSubjects.length)
    let used = 0
    const nextGroups: TimingGroupConfig[] = validBuckets.map((subs, idx) => {
      const isLast = idx === validBuckets.length - 1
      const dur = isLast
        ? Math.max(5, totalBudget - used)
        : Math.max(5, Math.round((subs.length / totalSubs) * totalBudget))
      used += dur
      return {
        id: `grp_${idx + 1}`,
        label: subs.join(" + "),
        subjects: subs,
        duration: dur,
      }
    })
    commitTimingGroups(nextGroups)
  }

  const handleTimingModeChange = (nextMode: ExamTimingMode) => {
    setTimingMode(nextMode)
    if (nextMode === "section_wise") {
      const hasAllSubjects = activeSectionSubjects.every(
        (s) => Number(sectionDurations[s]) > 0
      )
      const nextMap = hasAllSubjects
        ? sectionDurations
        : buildProportionalSectionDurations(activeSectionSubjects, duration || 60)
      if (!hasAllSubjects) setSectionDurations((prev) => ({ ...prev, ...nextMap }))
      const total = activeSectionSubjects.reduce(
        (sum, sub) => sum + Math.max(1, Math.round(Number(nextMap[sub]) || 15)),
        0
      )
      setDuration(total)
      syncEndSchedule(startDate, startTime24, total)
    } else if (nextMode === "grouped") {
      const cleanGroups = reconcileTimingGroups(activeSectionSubjects, timingGroups, duration || 60)
      setTimingGroups(cleanGroups)
      const total = cleanGroups.reduce(
        (sum, grp) => sum + Math.max(1, Math.round(Number(grp.duration) || 15)),
        0
      )
      setDuration(total)
      syncEndSchedule(startDate, startTime24, total)
    }
  }

  const handleSectionDurationChange = (sub: string, rawMinutes: number) => {
    const cleanMins = Math.max(1, Math.min(360, Math.round(rawMinutes || 1)))
    const nextMap = { ...sectionDurations, [sub]: cleanMins }
    setSectionDurations(nextMap)
    const total = activeSectionSubjects.reduce(
      (sum, s) => sum + Math.max(1, Math.round(Number(nextMap[s]) || 15)),
      0
    )
    setDuration(total)
    syncEndSchedule(startDate, startTime24, total)
  }

  const handleDistributeSectionDurationsEvenly = () => {
    if (activeSectionSubjects.length === 0) return
    const targetTotal = Math.max(activeSectionSubjects.length * 5, duration || 60)
    const evenBase = Math.max(5, Math.floor(targetTotal / activeSectionSubjects.length))
    const remainder = Math.max(0, targetTotal - evenBase * activeSectionSubjects.length)
    const nextMap: Record<string, number> = { ...sectionDurations }
    activeSectionSubjects.forEach((sub, idx) => {
      nextMap[sub] = evenBase + (idx < remainder ? 1 : 0)
    })
    setSectionDurations(nextMap)
    const sum = activeSectionSubjects.reduce((acc, sub) => acc + nextMap[sub], 0)
    setDuration(sum)
    syncEndSchedule(startDate, startTime24, sum)
  }

  // Evaluation Options
  const [evalSettings, setEvalSettings] = useState({
    randomizeQuestions: true,
    showResultsImmediately: isStudent,
    allowReview: isStudent,
    enableNegativeMarking: false,
    allowCalculator: false,
  })

  // Proctoring Security
  const [proctoringSettings, setProctoringSettings] = useState({
    faceDetection: false,
    tabSwitchPrevention: !isStudent,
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

  const openDatePicker = (input: HTMLInputElement | null) => {
    if (!input) return
    try {
      input.showPicker?.()
    } catch {
      input.focus()
    }
  }

  const getMinuteOptions = (currentMinute: string) => {
    const options = ["00", "05", "10", "15", "20", "25", "30", "35", "40", "45", "50", "55"]
    return options.includes(currentMinute) ? options : [...options, currentMinute].sort()
  }

  const filteredGeneratedQuestions = useMemo(() => {
    return generatedQuestions.filter((q) => {
      if (subjectFilter !== "all" && (q.subject || "") !== subjectFilter) return false
      if (formatFilter !== "all" && getQuestionFormat(q) !== formatFilter) return false
      return true
    })
  }, [generatedQuestions, formatFilter, subjectFilter])

  const subjectCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    generatedQuestions.forEach((q) => {
      const sub = q.subject || selectedSubject
      counts[sub] = (counts[sub] || 0) + 1
    })
    return counts
  }, [generatedQuestions, selectedSubject])


  const formatCounts = useMemo(() => {
    const counts: Record<string, number> = { all: generatedQuestions.length, mcq: 0, mcq_multi: 0, diagram: 0, assertion: 0, fib: 0, true_false: 0, descriptive: 0 }
    generatedQuestions.forEach((q) => {
      const fmt = getQuestionFormat(q)
      if (counts[fmt] !== undefined) counts[fmt]++
      else counts.mcq++
    })
    return counts
  }, [generatedQuestions])

  const getDefaultExamTitle = () => {
    const examCode = selectedExam.replace("-", "_")
    const subjectName = activeSubjectTab || selectedSubject || "Mathematics"
    let chapterPart = ""
    if (selectedChapters.length === 1) {
      chapterPart = ` - ${selectedChapters[0]}`
    } else if (selectedChapters.length > 1) {
      chapterPart = ` - ${selectedChapters[0]} & ${selectedChapters.length - 1} more`
    } else {
      chapterPart = " - Mock Exam"
    }
    return `${examCode} ${subjectName}${chapterPart}`
  }

  // Step 4: Overview Computations
  const { class11SelectedCount, class12SelectedCount } = useMemo(() => {
    const all11Names = new Set(getChapters(selectedExam, "11").map((c) => c.name))
    const all12Names = new Set(getChapters(selectedExam, "12").map((c) => c.name))
    let c11 = 0
    let c12 = 0
    selectedChapters.forEach((chName) => {
      if (all11Names.has(chName)) c11++
      else if (all12Names.has(chName)) c12++
    })
    return { class11SelectedCount: c11, class12SelectedCount: c12 }
  }, [selectedExam, selectedChapters])

  const chaptersOverviewText = useMemo(() => {
    if (selectedChapters.length === 0) {
      return `${generatedQuestions.length > 0 ? generatedQuestions.length : 0} Questions (${selectedGrade === "both" ? "Class 11 + 12" : `Class ${selectedGrade}th`})`
    }
    if (class11SelectedCount > 0 && class12SelectedCount > 0) {
      return `${selectedChapters.length} (Class 11: ${class11SelectedCount} | Class 12: ${class12SelectedCount})`
    }
    if (class11SelectedCount > 0) {
      return `${selectedChapters.length} (Class 11: ${class11SelectedCount})`
    }
    if (class12SelectedCount > 0) {
      return `${selectedChapters.length} (Class 12: ${class12SelectedCount})`
    }
    return `${selectedChapters.length} Chapters`
  }, [selectedChapters, class11SelectedCount, class12SelectedCount, generatedQuestions.length, selectedGrade])

  const difficultyOverview = useMemo(() => {
    switch (difficulty) {
      case "easy":
        return "Easy (Concept & Formula Foundations)"
      case "medium":
        return "Medium (Application & Numerical Reasoning)"
      case "hard":
        return "Hard (Advanced Problem Solving)"
      case "balanced":
        return "Balanced (Standard Exam Mix)"
      default:
        return "Easy (Concept & Formula Foundations)"
    }
  }, [difficulty])

  const examOverviewName = useMemo(() => {
    switch (selectedExam) {
      case "MHT_CET":
        return "MHT CET PCM"
      case "MHT_CET_PCB":
        return "MHT CET PCB"
      case "JEE_MAIN":
        return "JEE Main"
      case "JEE_ADVANCED":
        return "JEE Advanced"
      case "NEET":
        return "NEET (UG)"
      case "CBSE_BOARD":
        return "CBSE 12th Board"
      default:
        return String(selectedExam).replace("_", "-")
    }
  }, [selectedExam])

  const classOverviewText = useMemo(() => {
    if (selectedGrade === "both") return "11th + 12th"
    return `${selectedGrade}th`
  }, [selectedGrade])

  const subjectsOverviewText = useMemo(() => {
    if (selectedSubjects.length === 0) return "Physics"
    if (selectedSubjects.length <= 3) return selectedSubjects.join(", ")
    return `${selectedSubjects.slice(0, 3).join(", ")} +${selectedSubjects.length - 3} more`
  }, [selectedSubjects])

  const availableExamTargets = useMemo(() => {
    const entranceOnly = EXAM_TARGETS.filter((exam) => exam.id !== "CBSE_BOARD")
    if (!allowedCompetitiveSubjects || allowedCompetitiveSubjects.length === 0) {
      return entranceOnly
    }
    const allowedSet = new Set(allowedCompetitiveSubjects)
    const filtered = entranceOnly.filter((exam) => exam.subjects.some((s) => allowedSet.has(s)))
    return filtered.length > 0 ? filtered : entranceOnly
  }, [allowedCompetitiveSubjects])

  // Current Exam Metadata
  const currentExamMeta = useMemo(() => {
    return availableExamTargets.find((e) => e.id === selectedExam) || availableExamTargets[0] || EXAM_TARGETS[0]
  }, [availableExamTargets, selectedExam])

  // Available subjects for selected exam
  const availableSubjects = useMemo(() => {
    if (!allowedCompetitiveSubjects || allowedCompetitiveSubjects.length === 0) {
      return currentExamMeta.subjects
    }
    const allowedSet = new Set(allowedCompetitiveSubjects)
    return currentExamMeta.subjects.filter((s) => allowedSet.has(s))
  }, [currentExamMeta, allowedCompetitiveSubjects])

  useEffect(() => {
    if (!allowedCompetitiveSubjects || allowedCompetitiveSubjects.length === 0) return
    const allowedSet = new Set(allowedCompetitiveSubjects)
    const targetMeta = availableExamTargets.find((e) => e.id === selectedExam) || availableExamTargets[0]
    if (targetMeta && targetMeta.id !== selectedExam) {
      handleExamChange(targetMeta.id)
      return
    }
    const permittedForExam = (targetMeta?.subjects || []).filter((s) => allowedSet.has(s))
    if (permittedForExam.length === 0) return
    const filteredSelected = selectedSubjects.filter((s) => allowedSet.has(s) && permittedForExam.includes(s))
    if (filteredSelected.length === 0 || filteredSelected.length !== selectedSubjects.length) {
      applySubjectSelectionChange(filteredSelected.length > 0 ? filteredSelected : permittedForExam)
    }
  }, [allowedCompetitiveSubjects, availableExamTargets, selectedExam, selectedSubjects])

  // Available official chapters from database
  const availableChapters = useMemo(() => {
    return getChapters(selectedExam, selectedGrade, selectedSubject)
  }, [selectedExam, selectedGrade, selectedSubject])

  // Filtered chapters based on search text
  const filteredChapters = useMemo(() => {
    if (!chapterSearch.trim()) return availableChapters
    const q = chapterSearch.toLowerCase().trim()
    return availableChapters.filter(
      (ch) =>
        ch.name.toLowerCase().includes(q) ||
        ch.part?.toLowerCase().includes(q) ||
        ch.subtopics?.some((sub) => sub.toLowerCase().includes(q))
    )
  }, [availableChapters, chapterSearch])

  // Automatically switch subject if not available in selected exam
  const handleExamChange = (exam: ExamTarget) => {
    setSelectedExam(exam)
    const targetMeta = EXAM_TARGETS.find((e) => e.id === exam)
    if (targetMeta) {
      const allowedSet =
        allowedCompetitiveSubjects && allowedCompetitiveSubjects.length > 0
          ? new Set(allowedCompetitiveSubjects)
          : null
      const nextSubjects = allowedSet
        ? targetMeta.subjects.filter((s) => allowedSet.has(s))
        : targetMeta.subjects
      const resolvedSubjects = nextSubjects.length > 0 ? nextSubjects : targetMeta.subjects
      setSelectedSubjects(resolvedSubjects)
      setSelectedSubject(resolvedSubjects[0] || "Physics")
      setActiveSubjectTab(resolvedSubjects[0] || "Physics")
      const sync = getSynchronizedConfigs(exam, resolvedSubjects)
      setSubjectDist(sync.dist)
      setBlueprintFormats(sync.formats)
      setSubjectTypeDist(sync.typeDist)
      setClass11Weightage(sync.c11Weight)
      setClass12Weightage(sync.c12Weight)
      // Negative marking disabled by default
      setNegativeMarkingEnabled(false)
      setNegativeMarkPenalty(targetMeta.defaultNegativeMarks > 0 ? targetMeta.defaultNegativeMarks : 1)
      setEvalSettings((prev) => ({ ...prev, enableNegativeMarking: false }))
    }
    // Reset selected chapters and active shift filter when exam changes
    setSelectedChapters([])
    setChapterSearch("")
    setSelectedBankShiftYear("")
    setSelectedBankShiftIds([])
    setCombinedShiftSubjectCounts({})
    setCombinedShiftSubjectDrafts({})
    setShiftMarksPerSubDrafts({})
    setLoadedShiftIds([])
    setHasReviewedShiftSubjectCounts(false)
    setSubjectMarksDraft({})
    setBankAvailability((prev) => ({
      ...prev,
      shiftOptions: [],
      loading: generationMode === "bank",
    }))
    if (!editingExamId && generationMode === "bank") {
      setGeneratedQuestions([])
      setSelectedQuestionIds(new Set())
    }
    setExamDropdownOpen(false)
  }

  const applySubjectSelectionChange = (next: CompetitiveSubject[]) => {
    const allowedSet =
      allowedCompetitiveSubjects && allowedCompetitiveSubjects.length > 0
        ? new Set(allowedCompetitiveSubjects)
        : null
    const sanitized = allowedSet ? next.filter((s) => allowedSet.has(s)) : next
    const finalSubjects =
      sanitized.length > 0
        ? sanitized
        : availableSubjects.length > 0
          ? [availableSubjects[0]]
          : next
    setSelectedSubjects(finalSubjects)
    if (!finalSubjects.includes(selectedSubject)) setSelectedSubject(finalSubjects[0])
    if (!finalSubjects.includes(activeSubjectTab)) setActiveSubjectTab(finalSubjects[0])

    const activeSubjectSet = new Set(finalSubjects)
    setSelectedChapters((prev) =>
      prev.filter((chName) => {
        const matchesCatalog = CHAPTERS_DATABASE.filter((c) => c.name === chName)
        if (matchesCatalog.length === 0) return true
        return matchesCatalog.some((c) => activeSubjectSet.has(c.subject))
      })
    )

    const sync = getSynchronizedConfigs(selectedExam, finalSubjects)
    setBlueprintFormats(sync.formats)
    setSubjectDist((prev) => {
      const merged: Record<string, SubjectConfig> = {}
      finalSubjects.forEach((s) => {
        merged[s] = prev[s] || sync.dist[s] || { questions: 20, marksPerQuestion: 1, marks: 20 }
      })
      return merged
    })
    setSubjectTypeDist((prev) => {
      const merged: Record<string, SubjectTypeRow[]> = {}
      finalSubjects.forEach((s) => {
        const existing = prev[s]
        merged[s] = existing && existing.length > 0 ? existing : (sync.typeDist[s] || [])
      })
      return merged
    })
  }

  // Handle multi-select toggle of subjects in Step 1
  const handleToggleSubject = (sub: CompetitiveSubject) => {
    if (selectedSubjects.includes(sub)) {
      if (selectedSubjects.length <= 1) return
      applySubjectSelectionChange(selectedSubjects.filter((s) => s !== sub))
    } else {
      applySubjectSelectionChange([...selectedSubjects, sub])
    }
  }

  const handleRemoveSubject = (e: React.MouseEvent, sub: CompetitiveSubject) => {
    e.stopPropagation()
    if (selectedSubjects.length > 1) {
      applySubjectSelectionChange(selectedSubjects.filter((s) => s !== sub))
    }
  }

  // Handle grade change
  const handleGradeChange = (grade: GradeLevel | "both") => {
    setSelectedGrade(grade)
    setSelectedChapters([])
    setChapterSearch("")
  }

  // Handle subject change
  const handleSubjectChange = (subject: CompetitiveSubject) => {
    setSelectedSubject(subject)
    setActiveSubjectTab(subject)
    if (!selectedSubjects.includes(subject)) {
      const next = [subject]
      setSelectedSubjects(next)
      const sync = getSynchronizedConfigs(selectedExam, next)
      setSubjectDist(sync.dist)
      setBlueprintFormats(sync.formats)
      setSubjectTypeDist(sync.typeDist)
    }
    setSelectedChapters([])
    setChapterSearch("")
  }

  // Step 2: Subject-wise & Question Type Distribution calculations
  const totalQuestions = useMemo(() => {
    return selectedSubjects.reduce((acc, sub) => {
      const q = Number(subjectDist[sub]?.questions) || 0
      return acc + Math.max(0, q)
    }, 0)
  }, [selectedSubjects, subjectDist])

  const totalMarks = useMemo(() => {
    return selectedSubjects.reduce((acc, sub) => {
      const m = Number(subjectDist[sub]?.marks) || 0
      return acc + Math.max(0, m)
    }, 0)
  }, [selectedSubjects, subjectDist])

  const getSubjectTypeRows = (sub: string): SubjectTypeRow[] => {
    const subCfg = subjectDist[sub] || { questions: 0, marksPerQuestion: 1, marks: 0 }
    if (generationMode === "auto") {
      return buildAutoSubjectTypes(sub, subCfg.questions, subCfg.marks, subCfg.marksPerQuestion)
    }
    const existing = subjectTypeDist[sub]
    if (existing && existing.length > 0) return existing
    return [
      {
        rowId: `${sub}_mcq`,
        formatId: "mcq",
        count: Math.max(0, subCfg.questions),
        marks: Math.max(1, subCfg.marksPerQuestion || 1),
      },
    ]
  }

  const getSubjectProgress = (sub: string) => {
    const subCfg = subjectDist[sub] || { questions: 0, marksPerQuestion: 1, marks: 0 }
    const targetQ = Math.max(0, Number(subCfg.questions) || 0)
    const targetM = Math.max(0, Number(subCfg.marks) || 0)
    const rows = getSubjectTypeRows(sub)
    const allocatedQ = rows.reduce((sum, r) => sum + (Number(r.count) || 0), 0)
    const allocatedM = rows.reduce((sum, r) => sum + (Number(r.count) || 0) * (Number(r.marks) || 0), 0)
    const isQuestionsMatched = allocatedQ === targetQ
    const isMarksMatched = allocatedM === targetM
    return {
      targetQ,
      targetM,
      allocatedQ,
      allocatedM,
      isQuestionsMatched,
      isMarksMatched,
      isMatched: isQuestionsMatched && isMarksMatched,
    }
  }

  const effectiveBlueprintFormats = useMemo(() => {
    const order = ["mcq", "mcq_multi", "assertion", "diagram", "true_false", "fib", "descriptive"]
    const map: Record<string, { count: number; marks: number }> = {}
    order.forEach((id) => {
      map[id] = { count: 0, marks: id === "descriptive" ? 2 : currentExamMeta.defaultMarksPerQuestion }
    })

    for (const sub of selectedSubjects) {
      const subCfg = subjectDist[sub] || { questions: 0, marksPerQuestion: 1, marks: 0 }
      const rows =
        generationMode === "auto"
          ? buildAutoSubjectTypes(sub, subCfg.questions, subCfg.marks, subCfg.marksPerQuestion)
          : subjectTypeDist[sub] || []
      for (const r of rows) {
        if (r.count > 0) {
          if (!map[r.formatId]) map[r.formatId] = { count: 0, marks: r.marks }
          map[r.formatId].count += r.count
          map[r.formatId].marks = r.marks
        }
      }
    }

    return order.map((id) => ({
      id,
      label: QUESTION_FORMAT_LABELS[id] || id,
      checked: (map[id]?.count || 0) > 0,
      count: map[id]?.count || 0,
      marks: map[id]?.marks || 1,
    }))
  }, [selectedSubjects, subjectDist, subjectTypeDist, generationMode, currentExamMeta.defaultMarksPerQuestion])

  const questionFormatOverview = useMemo(() => {
    const parts: string[] = []
    if (formatCounts.mcq > 0) parts.push(`MCQ: ${formatCounts.mcq}`)
    if (formatCounts.mcq_multi > 0) parts.push(`Multi-Correct: ${formatCounts.mcq_multi}`)
    if (formatCounts.diagram > 0) parts.push(`Diagram: ${formatCounts.diagram}`)
    if (formatCounts.assertion > 0) parts.push(`Assertion: ${formatCounts.assertion}`)
    if (formatCounts.fib > 0) parts.push(`Fill in the Blanks: ${formatCounts.fib}`)
    if (formatCounts.true_false > 0) parts.push(`True / False: ${formatCounts.true_false}`)
    if (formatCounts.descriptive > 0) parts.push(`Descriptive: ${formatCounts.descriptive}`)

    if (parts.length > 0) return parts.join(" | ")

    const blueprintParts = effectiveBlueprintFormats
      .filter((f) => f.checked && f.count > 0)
      .map((f) => `${f.label}: ${f.count}`)

    if (blueprintParts.length > 0) return blueprintParts.join(" | ")
    return "MCQ – Single Correct"
  }, [formatCounts, effectiveBlueprintFormats])

  const updateSubjectTotalQuestions = (sub: string, rawVal: any) => {
    const parsed = typeof rawVal === "number" ? rawVal : parseInt(String(rawVal), 10)
    const safeQ = isNaN(parsed) ? 0 : Math.max(0, Math.min(200, Math.round(parsed)))
    const prevCfg = subjectDist[sub] || { questions: 0, marksPerQuestion: 1, marks: 0 }
    const mpq =
      prevCfg.marksPerQuestion > 0
        ? prevCfg.marksPerQuestion
        : prevCfg.questions > 0 && prevCfg.marks > 0
        ? Math.max(1, Math.round(prevCfg.marks / prevCfg.questions))
        : 1
    const nextM = safeQ * mpq

    setSubjectDist((prev) => ({
      ...prev,
      [sub]: {
        questions: safeQ,
        marksPerQuestion: mpq,
        marks: nextM,
      },
    }))

    // By default, keep single-row MCQ distribution automatically synchronized with subject limits
    setSubjectTypeDist((prev) => {
      const existing = prev[sub] || []
      if (existing.length <= 1) {
        const firstFormat = existing[0]?.formatId || "mcq"
        return {
          ...prev,
          [sub]: [
            {
              rowId: existing[0]?.rowId || `${sub}_mcq`,
              formatId: firstFormat,
              count: safeQ,
              marks: mpq,
            },
          ],
        }
      }
      return prev
    })
  }

  const updateSubjectTotalMarks = (sub: string, rawVal: any) => {
    const parsed = typeof rawVal === "number" ? rawVal : parseInt(String(rawVal), 10)
    const safeM = isNaN(parsed) ? 0 : Math.max(0, Math.min(2000, Math.round(parsed)))
    const prevCfg = subjectDist[sub] || { questions: 0, marksPerQuestion: 1, marks: 0 }
    const q = Math.max(0, prevCfg.questions)
    const derivedMpq = q > 0 && safeM >= q ? Math.max(1, Math.round(safeM / q)) : Math.max(1, prevCfg.marksPerQuestion || 1)

    setSubjectDist((prev) => ({
      ...prev,
      [sub]: {
        questions: q,
        marksPerQuestion: derivedMpq,
        marks: safeM,
      },
    }))

    // When only one question type exists and marks divide cleanly by question count, sync row marks automatically
    setSubjectTypeDist((prev) => {
      const existing = prev[sub] || []
      if (existing.length === 1 && q > 0 && safeM > 0 && safeM % q === 0) {
        return {
          ...prev,
          [sub]: [
            {
              ...existing[0],
              count: q,
              marks: Math.max(1, safeM / q),
            },
          ],
        }
      }
      return prev
    })
  }

  const updateSubjectMarksPerQuestion = (sub: string, rawVal: any) => {
    const parsed = typeof rawVal === "number" ? rawVal : parseInt(String(rawVal), 10)
    const safeMpq = isNaN(parsed) ? 1 : Math.max(1, Math.min(100, Math.round(parsed)))
    const prevCfg = subjectDist[sub] || { questions: 0, marksPerQuestion: 4, marks: 0 }
    const q = Math.max(0, prevCfg.questions)
    const nextM = q * safeMpq

    setSubjectDist((prev) => ({
      ...prev,
      [sub]: {
        questions: q,
        marksPerQuestion: safeMpq,
        marks: nextM,
      },
    }))

    setSubjectTypeDist((prev) => {
      const existing = prev[sub] || []
      if (existing.length <= 1) {
        return {
          ...prev,
          [sub]: [
            {
              rowId: existing[0]?.rowId || `${sub}_mcq`,
              formatId: existing[0]?.formatId || "mcq",
              count: q,
              marks: safeMpq,
            },
          ],
        }
      }
      return prev
    })
  }

  const addSubjectTypeRow = (sub: string) => {
    const currentRows = getSubjectTypeRows(sub)
    const usedFormats = new Set(currentRows.map((r) => r.formatId))
    const preferredOrder = ["diagram", "assertion", "mcq_multi", "true_false", "fib", "descriptive", "mcq"]
    const nextFormat = preferredOrder.find((fmt) => !usedFormats.has(fmt))
    if (!nextFormat) return

    const subCfg = subjectDist[sub] || { questions: 0, marksPerQuestion: 1, marks: 0 }
    const allocQ = currentRows.reduce((sum, r) => sum + (Number(r.count) || 0), 0)
    const allocM = currentRows.reduce((sum, r) => sum + (Number(r.count) || 0) * (Number(r.marks) || 0), 0)
    const remQ = Math.max(0, subCfg.questions - allocQ)
    const remM = Math.max(0, subCfg.marks - allocM)
    const suggestedMarks =
      remQ > 0 && remM >= remQ
        ? Math.max(1, Math.min(100, Math.round(remM / remQ)))
        : Math.max(1, subCfg.marksPerQuestion || currentExamMeta.defaultMarksPerQuestion || 1)

    setSubjectTypeDist((prev) => ({
      ...prev,
      [sub]: [
        ...(prev[sub] && prev[sub].length > 0 ? prev[sub] : currentRows),
        {
          rowId: `${sub}_${nextFormat}_${Date.now()}`,
          formatId: nextFormat,
          count: remQ,
          marks: suggestedMarks,
        },
      ],
    }))
  }

  const updateSubjectTypeRow = (
    sub: string,
    rowId: string,
    patch: Partial<{ formatId: string; count: number; marks: number }>
  ) => {
    setSubjectTypeDist((prev) => {
      const currentRows = prev[sub] && prev[sub].length > 0 ? prev[sub] : getSubjectTypeRows(sub)
      const nextRows = currentRows.map((r) => {
        if (r.rowId !== rowId) return r
        const nextCount =
          patch.count !== undefined
            ? Math.max(0, Math.min(200, Math.round(Number(patch.count) || 0)))
            : r.count
        const nextMarks =
          patch.marks !== undefined
            ? Math.max(1, Math.min(100, Math.round(Number(patch.marks) || 1)))
            : r.marks
        return {
          ...r,
          formatId: patch.formatId ?? r.formatId,
          count: nextCount,
          marks: nextMarks,
        }
      })
      return { ...prev, [sub]: nextRows }
    })
  }

  const removeSubjectTypeRow = (sub: string, rowId: string) => {
    setSubjectTypeDist((prev) => {
      const currentRows = prev[sub] && prev[sub].length > 0 ? prev[sub] : getSubjectTypeRows(sub)
      if (currentRows.length <= 1) return prev
      return {
        ...prev,
        [sub]: currentRows.filter((r) => r.rowId !== rowId),
      }
    })
  }

  const balanceSubjectTypeRows = (sub: string) => {
    const subCfg = subjectDist[sub] || { questions: 0, marksPerQuestion: 1, marks: 0 }
    const targetQ = Math.max(0, subCfg.questions)
    const targetM = Math.max(0, subCfg.marks)
    const mpq = targetQ > 0 && targetM >= targetQ ? Math.max(1, Math.round(targetM / targetQ)) : Math.max(1, subCfg.marksPerQuestion || 1)
    setSubjectTypeDist((prev) => {
      const rows = prev[sub] && prev[sub].length > 0 ? [...prev[sub]] : [{ rowId: `${sub}_mcq`, formatId: "mcq", count: targetQ, marks: mpq }]
      if (rows.length === 1) {
        if (targetQ > 0 && targetM % targetQ !== 0 && targetQ >= 2) {
          // Split cleanly across 2 rows if target marks aren't divisible evenly
          const lowM = Math.max(1, Math.floor(targetM / targetQ))
          const rem = targetM - lowM * targetQ
          return {
            ...prev,
            [sub]: [
              { ...rows[0], count: targetQ - rem, marks: lowM },
              { rowId: `${sub}_diagram_bal`, formatId: rows[0].formatId === "diagram" ? "mcq" : "diagram", count: rem, marks: lowM + 1 },
            ],
          }
        }
        return {
          ...prev,
          [sub]: [{ ...rows[0], count: targetQ, marks: mpq }],
        }
      }
      const otherCount = rows.slice(1).reduce((s, r) => s + (Number(r.count) || 0), 0)
      const firstCount = Math.max(0, targetQ - otherCount)
      const otherMarks = rows.slice(1).reduce((s, r) => s + (Number(r.count) || 0) * (Number(r.marks) || 0), 0)
      const remMarks = Math.max(0, targetM - otherMarks)
      const firstMarks = firstCount > 0 && remMarks >= firstCount && remMarks % firstCount === 0
        ? remMarks / firstCount
        : rows[0].marks
      rows[0] = { ...rows[0], count: firstCount, marks: Math.max(1, firstMarks) }
      return { ...prev, [sub]: rows }
    })
  }

  const apportionFormats = (count: number, defaultMarks: number) => {
    if (count <= 0) return []
    const activeFormats = effectiveBlueprintFormats.filter((format) => format.count > 0)
    if (activeFormats.length === 0) {
      return [{ formatId: "mcq", formatLabel: "MCQ – Single Correct", count, marks: defaultMarks }]
    }

    const sumFormatCounts = activeFormats.reduce((sum, format) => sum + (Number(format.count) || 0), 0) || 1
    const allocations = activeFormats.map((format, index) => {
      const exactCount = count * ((Number(format.count) || 0) / sumFormatCounts)
      return { format, index, count: Math.floor(exactCount), fraction: exactCount % 1 }
    })
    const remaining = count - allocations.reduce((sum, allocation) => sum + allocation.count, 0)
    const remainderOrder = [...allocations].sort((a, b) => b.fraction - a.fraction || a.index - b.index)
    for (let index = 0; index < remaining; index++) {
      remainderOrder[index % remainderOrder.length].count += 1
    }

    return allocations
      .filter((allocation) => allocation.count > 0)
      .map(({ format, count: formatCount }) => ({
        formatId: format.id,
        formatLabel: QUESTION_FORMAT_LABELS[format.id] || format.label || format.id,
        count: formatCount,
        marks: Number(format.marks) || defaultMarks,
      }))
  }

  const applyExamRecommendedPreset = () => {
    const ratioMap: Record<ExamTarget, { id: string; weight: number }[]> = {
      MHT_CET: [
        { id: "mcq", weight: 0.84 },
        { id: "diagram", weight: 0.16 },
      ],
      MHT_CET_PCB: [
        { id: "mcq", weight: 0.84 },
        { id: "diagram", weight: 0.16 },
      ],
      JEE_MAIN: [
        { id: "mcq", weight: 0.68 },
        { id: "assertion", weight: 0.16 },
        { id: "diagram", weight: 0.16 },
      ],
      JEE_ADVANCED: [
        { id: "mcq", weight: 0.44 },
        { id: "mcq_multi", weight: 0.24 },
        { id: "assertion", weight: 0.16 },
        { id: "diagram", weight: 0.16 },
      ],
      NEET: [
        { id: "mcq", weight: 0.64 },
        { id: "assertion", weight: 0.22 },
        { id: "diagram", weight: 0.14 },
      ],
      CBSE_BOARD: [
        { id: "mcq", weight: 0.45 },
        { id: "assertion", weight: 0.15 },
        { id: "fib", weight: 0.15 },
        { id: "true_false", weight: 0.1 },
        { id: "descriptive", weight: 0.15 },
      ],
    }

    const template = ratioMap[selectedExam] || ratioMap.JEE_MAIN
    setGenerationMode("manual")
    setSubjectTypeDist((prev) => {
      const next = { ...prev }
      for (const sub of selectedSubjects) {
        const subCfg = subjectDist[sub] || { questions: 20, marksPerQuestion: 1, marks: 20 }
        const q = Math.max(0, subCfg.questions)
        if (q === 0) continue
        const mpq =
          q > 0 && subCfg.marks >= q && subCfg.marks % q === 0
            ? subCfg.marks / q
            : Math.max(1, subCfg.marksPerQuestion || 1)

        const raw = template.map((t, idx) => ({
          id: t.id,
          idx,
          count: Math.floor(q * t.weight),
          frac: (q * t.weight) % 1,
        }))
        let rem = q - raw.reduce((s, r) => s + r.count, 0)
        const order = [...raw].sort((a, b) => b.frac - a.frac || a.idx - b.idx)
        for (let i = 0; i < rem; i++) order[i % order.length].count += 1

        next[sub] = raw
          .filter((r) => r.count > 0)
          .map((r) => ({
            rowId: `${sub}_${r.id}_preset`,
            formatId: r.id,
            count: r.count,
            marks: mpq,
          }))
      }
      return next
    })
    setDifficulty("balanced")
    if (selectedExam === "MHT_CET" || selectedExam === "MHT_CET_PCB") {
      setNegativeMarkingEnabled(false)
    }
    toast.success(`Applied recommended ${currentExamMeta.title} practice pattern`)
  }

  const targetTotalQuestions = totalQuestions
  const targetTotalMarks = totalMarks

  // Keep examTotalMarks in Step 4 automatically synchronized with selected questions / blueprint
  useEffect(() => {
    if (generatedQuestions.length > 0) {
      const activeQs = generatedQuestions.filter((q) => selectedQuestionIds.has(q.id))
      const calculatedTotal = activeQs.reduce((sum, q) => sum + (q.marks || 1), 0)
      if (calculatedTotal > 0 && calculatedTotal !== examTotalMarks) {
        setExamTotalMarks(calculatedTotal)
      }
    } else if (targetTotalMarks > 0 && targetTotalMarks !== examTotalMarks) {
      setExamTotalMarks(targetTotalMarks)
    }
  }, [generatedQuestions, selectedQuestionIds, targetTotalMarks, examTotalMarks])

  const handleClass11WeightageChange = (val: number) => {
    const clamped = isNaN(val) ? 0 : Math.max(0, Math.min(100, Math.round(val)))
    setClass11Weightage(clamped)
    setClass12Weightage(100 - clamped)
  }

  const handleClass12WeightageChange = (val: number) => {
    const clamped = isNaN(val) ? 0 : Math.max(0, Math.min(100, Math.round(val)))
    setClass12Weightage(clamped)
    setClass11Weightage(100 - clamped)
  }

  // Step 2 Comprehensive Validation
  const validationErrors = useMemo(() => {
    const errors: string[] = []

    if (selectedSubjects.length === 0) {
      errors.push("Select at least one subject in Step 1.")
    }

    if (generationMode === "bank" && bankSubMode === "shift_paper") {
      return errors
    }

    if (totalQuestions <= 0) {
      errors.push("Enter at least 1 question across your selected subjects.")
    }
    if (totalQuestions > 200) {
      errors.push("This generator supports up to 200 questions per paper.")
    }

    if (generationMode === "bank" && bankSubMode === "chapter_wise") {
      return errors
    }

    if (generationMode === "manual") {
      for (const sub of selectedSubjects) {
        const subCfg = subjectDist[sub] || { questions: 0, marksPerQuestion: 1, marks: 0 }
        const rows = subjectTypeDist[sub] || []
        const allocQ = rows.reduce((sum, r) => sum + (Number(r.count) || 0), 0)
        const allocM = rows.reduce((sum, r) => sum + (Number(r.count) || 0) * (Number(r.marks) || 0), 0)
        if (allocQ !== subCfg.questions || allocM !== subCfg.marks) {
          errors.push(
            `${sub}: Question Type totals (${allocQ} Q / ${allocM} Marks) must match Subject Configuration (${subCfg.questions} Q / ${subCfg.marks} Marks).`
          )
        }
        if (rows.some((r) => r.count > 0 && r.marks < 1)) {
          errors.push(`${sub}: Each active question type must have at least 1 mark per question.`)
        }
      }
    }

    if (selectedGrade === "both") {
      const totalWeightage = (Number(class11Weightage) || 0) + (Number(class12Weightage) || 0)
      if (totalWeightage !== 100) {
        errors.push("Class 11 and Class 12 weightage must add up to 100%.")
      }
    }

    const hasContent = selectedChapters.length > 0 || selectedTopics.length > 0 || Boolean(uploadedSyllabusText)
    if (!hasContent && generationMode !== "auto") {
      errors.push("Please select at least one chapter, add custom topics, or upload a syllabus PDF.")
    }

    return errors
  }, [
    selectedSubjects,
    totalQuestions,
    generationMode,
    bankSubMode,
    subjectDist,
    subjectTypeDist,
    selectedGrade,
    class11Weightage,
    class12Weightage,
    selectedChapters.length,
    selectedTopics.length,
    uploadedSyllabusText,
  ])

  const isStep2Valid = validationErrors.length === 0

  // Step 2: Chapters by subject & grade
  const currentSubjectChapters = useMemo(() => {
    return getChapters(selectedExam, selectedGrade, activeSubjectTab)
  }, [selectedExam, selectedGrade, activeSubjectTab])

  const class11Chapters = useMemo(() => {
    return currentSubjectChapters.filter((c) => c.grade === "11")
  }, [currentSubjectChapters])

  const class12Chapters = useMemo(() => {
    return currentSubjectChapters.filter((c) => c.grade === "12")
  }, [currentSubjectChapters])

  const filteredClass11Chapters = useMemo(() => {
    if (!chapterSearch.trim()) return class11Chapters
    const q = chapterSearch.toLowerCase().trim()
    return class11Chapters.filter(
      (ch) =>
        ch.name.toLowerCase().includes(q) ||
        ch.part?.toLowerCase().includes(q) ||
        ch.subtopics?.some((s) => s.toLowerCase().includes(q))
    )
  }, [class11Chapters, chapterSearch])

  const filteredClass12Chapters = useMemo(() => {
    if (!chapterSearch.trim()) return class12Chapters
    const q = chapterSearch.toLowerCase().trim()
    return class12Chapters.filter(
      (ch) =>
        ch.name.toLowerCase().includes(q) ||
        ch.part?.toLowerCase().includes(q) ||
        ch.subtopics?.some((s) => s.toLowerCase().includes(q))
    )
  }, [class12Chapters, chapterSearch])

  const subjectChapterCounts = useMemo(() => {
    const selectedSet = new Set(selectedChapters)
    return selectedSubjects.reduce<Record<string, { selected: number; total: number }>>((acc, sub) => {
      const chs = getChapters(selectedExam, selectedGrade, sub)
      acc[sub] = {
        selected: chs.filter((c) => selectedSet.has(c.name)).length,
        total: chs.length,
      }
      return acc
    }, {})
  }, [selectedSubjects, selectedExam, selectedGrade, selectedChapters])

  const toggleAllClass = (grade: "11" | "12") => {
    const targetChapters = grade === "11" ? class11Chapters : class12Chapters
    const targetNames = targetChapters.map((c) => c.name)
    const allSelected =
      targetNames.length > 0 &&
      targetNames.every((name) => selectedChapters.includes(name))

    if (allSelected) {
      setSelectedChapters((prev) => prev.filter((name) => !targetNames.includes(name)))
    } else {
      setSelectedChapters((prev) => Array.from(new Set([...prev, ...targetNames])))
    }
  }

  const canContinueFromStep = (step: number) => {
    if (step === 1) {
      return selectedSubjects.length > 0
    }
    if (step === 2) {
      return generatedQuestions.length > 0 || isStep2Valid
    }
    return true
  }

  // Toggle chapter selection
  const toggleChapter = (chapterName: string) => {
    setSelectedChapters((prev) => {
      if (prev.includes(chapterName)) {
        return prev.filter((c) => c !== chapterName)
      } else {
        return [...prev, chapterName]
      }
    })
  }

  // Select all visible chapters in active subject tab (respecting classFilter & search)
  const handleSelectAllChapters = () => {
    const pool =
      classFilter === "11"
        ? filteredClass11Chapters
        : classFilter === "12"
        ? filteredClass12Chapters
        : [...filteredClass11Chapters, ...filteredClass12Chapters]
    const allNames = pool.map((ch) => ch.name)
    setSelectedChapters((prev) => Array.from(new Set([...prev, ...allNames])))
  }

  // Clear chapters in active subject tab (or all if requested)
  const handleDeselectSubjectChapters = () => {
    const pool =
      classFilter === "11"
        ? class11Chapters
        : classFilter === "12"
        ? class12Chapters
        : currentSubjectChapters
    const removeSet = new Set(pool.map((ch) => ch.name))
    setSelectedChapters((prev) => prev.filter((name) => !removeSet.has(name)))
  }

  const handleDeselectAllChapters = () => {
    setSelectedChapters([])
  }

  // Add custom topic
  const handleAddManualTopic = () => {
    if (!manualTopicInput.trim()) return
    const splitted = manualTopicInput
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean)

    if (splitted.length === 0) return
    setSelectedTopics((prev) => Array.from(new Set([...prev, ...splitted])))
    setManualTopicInput("")
  }

  const handleManualTopicKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault()
      handleAddManualTopic()
    }
  }

  const handleRemoveTopic = (topicToRemove: string) => {
    setSelectedTopics((prev) => prev.filter((t) => t !== topicToRemove))
  }

  // Syllabus PDF upload
  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setPdfError("Please upload a valid PDF file.")
      return
    }

    setIsUploadingPdf(true)
    setPdfError(null)

    try {
      const formData = new FormData()
      formData.append("file", file)

      const pdfEndpoint = isStudent ? "/api/student/parse-syllabus-pdf" : "/api/admin/parse-syllabus-pdf"
      const res = await fetch(pdfEndpoint, {
        method: "POST",
        credentials: "include",
        body: formData,
      })

      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to extract syllabus from PDF")
      }

      setUploadedPdf({
        name: data.fileName,
        size: data.fileSize,
        wordCount: data.wordCount,
      })
      setUploadedSyllabusText(data.extractedText || "")

      if (Array.isArray(data.detectedChapters) && data.detectedChapters.length > 0) {
        setSelectedChapters((prev) => Array.from(new Set([...prev, ...data.detectedChapters])))
      }
      if (Array.isArray(data.detectedTopics) && data.detectedTopics.length > 0) {
        setSelectedTopics((prev) => Array.from(new Set([...prev, ...data.detectedTopics])))
      }
    } catch (err: any) {
      setPdfError(err?.message || "Failed to read PDF file.")
    } finally {
      setIsUploadingPdf(false)
      if (pdfInputRef.current) pdfInputRef.current.value = ""
    }
  }

  const handleRemovePdf = () => {
    setUploadedPdf(null)
    setUploadedSyllabusText("")
    setPdfError(null)
  }

  const requestQuestionBatch = async (params: {
    subject: string
    grade: string
    chapters: string[]
    focusSubtopics?: string[]
    batchIndex?: number
    formatId: string
    formatLabel: string
    count: number
    marks: number
    negativeMark: number
    difficultyCounts?: { easy: number; medium: number; hard: number }
    existingQuestions: string[]
    isDeficitTopUp?: boolean
    fastPartialReturn?: boolean
  }): Promise<GeneratedCompetitiveQuestion[]> => {
    const genEndpoint = isStudent
      ? "/api/student/generate-competitive-questions"
      : "/api/admin/generate-competitive-questions"
    const res = await fetch(genEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        exam: selectedExam,
        grade: params.grade,
        subject: params.subject,
        chapters: params.chapters,
        focusSubtopics: params.focusSubtopics,
        batchIndex: params.batchIndex,
        topics: selectedTopics,
        syllabusText: uploadedSyllabusText,
        difficulty,
        difficultyCounts: params.difficultyCounts,
        questionCount: params.count,
        questionPattern: pattern,
        blueprintFormats: [
          {
            id: params.formatId,
            label: params.formatLabel,
            count: params.count,
            marks: params.marks,
            checked: true,
          },
        ],
        marksPerQuestion: params.marks,
        negativeMarks: params.negativeMark,
        focusPYQ,
        pyqYears: focusPYQ ? selectedPyqYears : [],
        isEditSession: Boolean(editingExamId),
        ...(editingExamId ? { editExamId, editRegenBatchId: activeEditRegenBatchRef.current || undefined } : {}),
        existingQuestions: params.existingQuestions,
        isDeficitTopUp: Boolean(params.isDeficitTopUp),
        fastPartialReturn: Boolean(params.fastPartialReturn),
        stream: false,
      }),
    })

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}))
      throw new Error(errData.error || `Server error ${res.status}`)
    }

    const data = await res.json()
    if (!data.success || !Array.isArray(data.questions) || data.questions.length === 0) {
      throw new Error(data.error || "No questions in batch response")
    }

    if (editingExamId) {
      setHasRegeneratedQuestions(true)
    }

    const expectedSciSub = normalizeScienceSubject(params.subject)
    const onSubjectQuestions = data.questions.filter((q: any) => {
      if (q?.subject && String(q.subject).trim()) {
        const qSciSub = normalizeScienceSubject(String(q.subject))
        if (expectedSciSub && qSciSub && qSciSub !== expectedSciSub) {
          return false
        }
      }
      const combined = `${q?.questionText || ""} ${(Array.isArray(q?.options) ? q.options : []).join(" ")} ${q?.chapter || ""} ${q?.topic || ""}`
      if (detectExclusiveSubjectConflict(combined, params.subject)) {
        return false
      }
      return true
    })

    if (onSubjectQuestions.length === 0) {
      throw new Error(`Batch returned off-subject items instead of ${params.subject}; retrying cleanly`)
    }

    return onSubjectQuestions.map((q: any) => ({
      ...q,
      subject: params.subject,
      grade: params.grade,
      marks: params.marks,
      negativeMark: params.negativeMark,
      chapter: q.chapter && q.chapter !== "General" ? q.chapter : (params.chapters[0] || params.subject),
    }))
  }

  // Live Question Bank availability check when Step 2 uses Question Bank mode
  useEffect(() => {
    if (currentStep !== 2 || generationMode !== "bank" || selectedSubjects.length === 0) return
    let cancelled = false
    const timer = setTimeout(async () => {
      setBankAvailability((prev) => ({ ...prev, loading: true }))
      try {
        const endpoint = isStudent ? "/api/student/question-bank/pick" : "/api/admin/question-bank/pick"
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            action: "availability",
            exam: selectedExam,
            subjects: selectedSubjects,
            chapters: selectedChapters,
            pyqYears: focusPYQ ? selectedPyqYears : [],
            bankFilterMode,
          }),
        })
        const data = await res.json()
        if (!cancelled && res.ok && data.success) {
          const nextShiftOptions = Array.isArray(data.shiftOptions) ? data.shiftOptions : []
          setBankAvailability({
            totalAvailable: Number(data.totalAvailable || 0),
            bySubject: data.bySubject || {},
            byChapter: data.byChapter || {},
            yearDetails: Array.isArray(data.yearDetails) ? data.yearDetails : [],
            shiftOptions: nextShiftOptions,
            examShiftCounts: data.examShiftCounts || {},
            practiceAvailable: Number(data.practiceAvailable || 0),
            loading: false,
          })
          if (nextShiftOptions.length > 0) {
            const availYears: string[] = Array.from(
              new Set<string>(nextShiftOptions.map((s: any) => String(s.year)))
            ).sort((a, b) => Number(b) - Number(a))
            setSelectedBankShiftYear((prevYr) =>
              prevYr && availYears.includes(prevYr) ? prevYr : availYears[0] || "2026"
            )
          } else {
            setSelectedBankShiftYear((prevYr) => prevYr || "2026")
            setSelectedBankShiftIds([])
            setCombinedShiftSubjectCounts({})
            setCombinedShiftSubjectDrafts({})
            setHasReviewedShiftSubjectCounts(false)
          }
        } else if (!cancelled) {
          setBankAvailability((prev) => ({ ...prev, loading: false }))
        }
      } catch {
        if (!cancelled) setBankAvailability((prev) => ({ ...prev, loading: false }))
      }
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [currentStep, generationMode, isStudent, selectedExam, selectedSubjects, selectedChapters, focusPYQ, selectedPyqYears, bankFilterMode])

  const shiftYearChoices = useMemo(() => {
    const set = new Set<string>(PYQ_YEAR_OPTIONS.filter((y) => Number(y) >= 2015))
    for (const s of bankAvailability.shiftOptions) {
      if (s.year) set.add(String(s.year))
    }
    return Array.from(set).sort((a, b) => Number(b) - Number(a))
  }, [bankAvailability.shiftOptions])

  const filteredShiftChoices = useMemo(() => {
    if (!selectedBankShiftYear) return bankAvailability.shiftOptions
    return bankAvailability.shiftOptions.filter((s) => String(s.year) === selectedBankShiftYear)
  }, [bankAvailability.shiftOptions, selectedBankShiftYear])

  const selectedShiftObjects = useMemo(() => {
    const byId = new Map(bankAvailability.shiftOptions.map((s) => [s.id, s]))
    return selectedBankShiftIds
      .map((id) => byId.get(id))
      .filter((s): s is NonNullable<typeof s> => Boolean(s))
  }, [bankAvailability.shiftOptions, selectedBankShiftIds])

  const activeShiftOption = selectedShiftObjects[0] || null

  const getShiftMaxCount = useCallback(
    (sh: { cachedCount: number; approxQuestions: number }) =>
      Math.max(1, Math.max(sh.cachedCount || 0, sh.approxQuestions || 0)),
    []
  )

  const getShiftSubjectMaxCounts = useCallback(
    (sh: {
      cachedCount: number
      approxQuestions: number
      subjects: string[]
      subjectCounts?: Record<string, number>
    }): Array<{ subject: string; max: number }> => {
      const ORDER = ["Physics", "Chemistry", "Mathematics", "Biology"]
      const sortSubs = (list: Array<{ subject: string; max: number }>) =>
        list.sort((a, b) => {
          const ia = ORDER.indexOf(a.subject)
          const ib = ORDER.indexOf(b.subject)
          if (ia !== -1 && ib !== -1) return ia - ib
          if (ia !== -1) return -1
          if (ib !== -1) return 1
          return a.subject.localeCompare(b.subject)
        })
      const scEntries = Object.entries(sh.subjectCounts || {}).filter(
        ([sub, cnt]) => Boolean(sub) && Number(cnt) > 0
      )
      if (scEntries.length > 0) {
        return sortSubs(scEntries.map(([subject, cnt]) => ({ subject, max: Math.round(Number(cnt)) })))
      }
      const fallbackSubs = sh.subjects.length > 0 ? sh.subjects : ["Physics"]
      const total = getShiftMaxCount(sh)
      const base = Math.floor(total / fallbackSubs.length)
      let rem = total - base * fallbackSubs.length
      return sortSubs(
        fallbackSubs.map((subject) => {
          const add = rem > 0 ? 1 : 0
          if (rem > 0) rem -= 1
          return { subject, max: base + add }
        })
      )
    },
    [getShiftMaxCount]
  )

  const combinedShiftSubjectMaxRows = useMemo(() => {
    const ORDER = ["Physics", "Chemistry", "Mathematics", "Biology"]
    const totals = new Map<string, number>()
    for (const sh of selectedShiftObjects) {
      for (const { subject, max } of getShiftSubjectMaxCounts(sh)) {
        totals.set(subject, (totals.get(subject) || 0) + max)
      }
    }
    return Array.from(totals.entries())
      .map(([subject, max]) => ({ subject, max }))
      .sort((a, b) => {
        const ia = ORDER.indexOf(a.subject)
        const ib = ORDER.indexOf(b.subject)
        if (ia !== -1 && ib !== -1) return ia - ib
        if (ia !== -1) return -1
        if (ib !== -1) return 1
        return a.subject.localeCompare(b.subject)
      })
  }, [selectedShiftObjects, getShiftSubjectMaxCounts])

  const getEffectiveCombinedSubjectCount = useCallback(
    (sub: string, maxForSub: number) => {
      const draft = combinedShiftSubjectDrafts[sub]
      if (draft !== undefined && draft.trim() !== "") {
        const parsed = Math.round(Number(draft))
        if (Number.isFinite(parsed) && parsed >= 0) return Math.min(maxForSub, parsed)
      }
      const saved = combinedShiftSubjectCounts[sub]
      if (saved !== undefined && Number.isFinite(saved) && saved >= 0) {
        return Math.min(maxForSub, Math.round(saved))
      }
      return maxForSub
    },
    [combinedShiftSubjectDrafts, combinedShiftSubjectCounts]
  )

  const getShiftSubMarksPerQ = useCallback(
    (sub: string) => {
      const draft = shiftMarksPerSubDrafts[sub]
      if (draft !== undefined && draft.trim() !== "") {
        const parsed = Number(draft)
        if (Number.isFinite(parsed) && parsed > 0) return parsed
      }
      const existing = Number(subjectDist[sub]?.marksPerQuestion || 0)
      if (existing > 0) return existing
      const synced = Number(getSynchronizedConfigs(selectedExam, [sub as CompetitiveSubject]).dist[sub]?.marksPerQuestion || 0)
      if (synced > 0) return synced
      return currentExamMeta.defaultMarksPerQuestion || 4
    },
    [shiftMarksPerSubDrafts, subjectDist, selectedExam, currentExamMeta.defaultMarksPerQuestion]
  )

  const totalPlannedShiftQuestions = useMemo(
    () =>
      combinedShiftSubjectMaxRows.reduce(
        (sum, { subject, max }) => sum + getEffectiveCombinedSubjectCount(subject, max),
        0
      ),
    [combinedShiftSubjectMaxRows, getEffectiveCombinedSubjectCount]
  )

  const totalPlannedShiftMarks = useMemo(
    () =>
      Math.round(
        combinedShiftSubjectMaxRows.reduce(
          (sum, { subject, max }) =>
            sum + getEffectiveCombinedSubjectCount(subject, max) * getShiftSubMarksPerQ(subject),
          0
        ) * 100
      ) / 100,
    [combinedShiftSubjectMaxRows, getEffectiveCombinedSubjectCount, getShiftSubMarksPerQ]
  )

  const toggleSelectShiftPaper = (shift: (typeof bankAvailability.shiftOptions)[number]) => {
    setHasReviewedShiftSubjectCounts(false)
    setSelectedBankShiftIds((prev) => {
      if (prev.includes(shift.id)) {
        const nextIds = prev.filter((id) => id !== shift.id)
        if (nextIds.length === 0) {
          setCombinedShiftSubjectCounts({})
          setCombinedShiftSubjectDrafts({})
        }
        return nextIds
      }
      return [...prev, shift.id]
    })
  }

  const handleToggleSelectAllYearShifts = () => {
    if (filteredShiftChoices.length === 0) return
    setHasReviewedShiftSubjectCounts(false)
    const yearIds = filteredShiftChoices.map((s) => s.id)
    const allSelected = yearIds.every((id) => selectedBankShiftIds.includes(id))
    if (allSelected) {
      setSelectedBankShiftIds((prev) => {
        const nextIds = prev.filter((id) => !yearIds.includes(id))
        if (nextIds.length === 0) {
          setCombinedShiftSubjectCounts({})
          setCombinedShiftSubjectDrafts({})
        }
        return nextIds
      })
    } else {
      setSelectedBankShiftIds((prev) => {
        const set = new Set(prev)
        for (const id of yearIds) set.add(id)
        return Array.from(set)
      })
    }
  }

  const handleClearSelectedShifts = () => {
    setHasReviewedShiftSubjectCounts(false)
    setSelectedBankShiftIds([])
    setCombinedShiftSubjectCounts({})
    setCombinedShiftSubjectDrafts({})
  }

  const handleLoadShiftPaper = async (shiftsOverride?: typeof selectedShiftObjects) => {
    const targetShifts = shiftsOverride && shiftsOverride.length > 0 ? shiftsOverride : selectedShiftObjects
    if (targetShifts.length === 0) {
      toast.error("Please select at least one uploaded paper first.")
      return
    }
    if (editingExamId && activeEditRegenBatchRef.current === null) {
      activeEditRegenBatchRef.current = `edit_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    }

    const previousQuestionsBackup = generatedQuestions
    const previousSelectedBackup = selectedQuestionIds
    setErrorMsg("")
    setIsGenerating(true)
    setGenerationStep(1)

    try {
      const fullPaperSubjects =
        EXAM_TARGETS.find((e) => e.id === selectedExam)?.subjects || selectedSubjects
      const endpoint = isStudent ? "/api/student/question-bank/pick" : "/api/admin/question-bank/pick"
      const combinedWanted: Record<string, number> = {}
      const combinedMax: Record<string, number> = {}
      for (const { subject, max } of combinedShiftSubjectMaxRows) {
        combinedWanted[subject] = getEffectiveCombinedSubjectCount(subject, max)
        combinedMax[subject] = max
      }
      const papersForDist = targetShifts.map((sh) => {
        const subjectMax: Record<string, number> = {}
        for (const { subject, max } of getShiftSubjectMaxCounts(sh)) {
          subjectMax[subject] = max
        }
        return { id: sh.id, subjectMax }
      })
      const distributedByPaper = distributeCombinedSubjectCountsAcrossPapers(
        papersForDist,
        combinedWanted
      )
      const requestShifts = targetShifts.map((sh) => {
        const subjectCounts = distributedByPaper[sh.id] || {}
        const count = Object.values(subjectCounts).reduce((sum, v) => sum + v, 0)
        return {
          year: sh.year,
          shiftLabel: sh.label,
          count,
          subjectCounts,
        }
      })
      const nonEmptyShifts = requestShifts.filter((r) => r.count > 0)
      if (nonEmptyShifts.length === 0) {
        throw new Error("Please select at least 1 question from any subject before loading.")
      }
      const isSingleFull =
        targetShifts.length === 1 &&
        Object.entries(combinedMax).every(([sub, max]) => (combinedWanted[sub] || 0) >= max)

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action: "pick_shifts",
          exam: selectedExam,
          shifts: nonEmptyShifts,
          subjects: fullPaperSubjects,
          marksPerQuestion: currentExamMeta.defaultMarksPerQuestion || 4,
          negativeMarks: negativeMarkingEnabled ? negativeMarkPenalty : 0,
          isEditSession: Boolean(editingExamId),
          ...(editingExamId ? { editExamId, editRegenBatchId: activeEditRegenBatchRef.current || undefined } : {}),
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || `Failed to load selected paper(s) (${res.status})`)
      }

      const loaded: GeneratedCompetitiveQuestion[] = Array.isArray(data.questions) ? data.questions : []
      if (loaded.length === 0) {
        throw new Error("No questions returned for the selected paper(s).")
      }

      if (editingExamId) setHasRegeneratedQuestions(true)

      // Synchronize subjects, Step 2 counts, marks & official duration to exact loaded questions
      const SUBJECT_PRIORITY = ["Physics", "Chemistry", "Mathematics", "Biology"]
      const loadedSubjectSet = new Set(
        loaded.map((q) => String(q.subject || "").trim()).filter(Boolean)
      )
      const paperSubjects = fullPaperSubjects.filter((s) => loadedSubjectSet.has(s))
      const effectiveSubs = (paperSubjects.length > 0 ? paperSubjects : fullPaperSubjects).sort(
        (a, b) => SUBJECT_PRIORITY.indexOf(a) - SUBJECT_PRIORITY.indexOf(b)
      ) as CompetitiveSubject[]
      setSelectedSubjects(effectiveSubs)
      if (!effectiveSubs.includes(activeSubjectTab)) {
        setActiveSubjectTab(effectiveSubs[0] || "Physics")
      }

      const defaultExamMpq = currentExamMeta.defaultMarksPerQuestion || 4
      const perSubMpq: Record<string, number> = {}
      const allPaperSubs = Array.from(
        new Set([...effectiveSubs, ...Array.from(loadedSubjectSet)])
      )
      for (const sub of allPaperSubs) {
        perSubMpq[sub] = getShiftSubMarksPerQ(sub) || defaultExamMpq
      }

      const loadedWithMarks: GeneratedCompetitiveQuestion[] = loaded.map((q) => {
        const subName = String(q.subject || "").trim() || effectiveSubs[0] || "Physics"
        const subMpq = perSubMpq[subName] ?? defaultExamMpq
        return {
          ...q,
          marks: subMpq,
        }
      })

      const nextDist: Record<string, SubjectConfig> = { ...subjectDist }
      for (const sub of effectiveSubs) {
        const subQs = loadedWithMarks.filter((q) => q.subject === sub)
        const mpq = perSubMpq[sub] ?? defaultExamMpq
        const marksSum = Math.round(subQs.reduce((s, q) => s + (Number(q.marks) || mpq), 0) * 100) / 100
        nextDist[sub] = {
          questions: subQs.length,
          marksPerQuestion: mpq,
          marks: marksSum,
        }
      }
      setSubjectDist(nextDist)
      setSubjectMarksDraft({})
      setGeneratedQuestions(loadedWithMarks)
      setSelectedQuestionIds(new Set(loadedWithMarks.map((q) => q.id)))
      setLoadedShiftIds(targetShifts.map((s) => s.id))
      const examDisplayTitle =
        EXAM_TARGETS.find((e) => e.id === selectedExam)?.title || selectedExam.replace(/_/g, " ")
      const resolvedTitle =
        targetShifts.length === 1
          ? targetShifts[0].label
          : `${examDisplayTitle} Combined PYQ (${targetShifts.length} Papers)`
      setExamTitle(resolvedTitle)
      const totalM =
        Math.round(loadedWithMarks.reduce((s, q) => s + (Number(q.marks) || defaultExamMpq), 0) * 100) / 100
      setExamTotalMarks(totalM)
      setPassMarks(Math.round(totalM * 0.4))
      const dur = isSingleFull
        ? selectedExam === "NEET"
          ? Math.max(180, loadedWithMarks.length)
          : selectedExam === "JEE_MAIN"
            ? 180
            : Math.max(30, Math.round(loadedWithMarks.length * 1.5))
        : selectedExam === "JEE_MAIN"
          ? Math.max(20, Math.round(loadedWithMarks.length * 2.4))
          : Math.max(20, Math.round(loadedWithMarks.length * 1.2))
      setDuration(dur)

      toast.success(
        targetShifts.length === 1
          ? isSingleFull
            ? `Loaded exact paper: ${loadedWithMarks.length} real questions (${totalM} Marks) from "${targetShifts[0].label}"!`
            : `Loaded ${loadedWithMarks.length} balanced questions (${totalM} Marks) from "${targetShifts[0].label}"!`
          : `Loaded ${loadedWithMarks.length} balanced questions (${totalM} Marks) from ${targetShifts.length} selected papers!`
      )
      setCurrentStep(3)
      window.scrollTo({ top: 0, behavior: "smooth" })
    } catch (err: any) {
      if (previousQuestionsBackup.length > 0) {
        setGeneratedQuestions(previousQuestionsBackup)
        setSelectedQuestionIds(previousSelectedBackup)
      }
      const message = err?.message || "Could not load selected paper(s)"
      setErrorMsg(message)
      toast.error(message)
    } finally {
      setIsGenerating(false)
      setGenerationStep(0)
    }
  }

  // Clean 3-step Chapter-Wise Question Bank Loader (Zero AI)
  const handleLoadChapterWiseQuestions = async () => {
    if (selectedSubjects.length === 0) {
      toast.error("Select at least one subject first.")
      return
    }
    const activeSubs = selectedSubjects.filter((s) => Math.max(0, Number(subjectDist[s]?.questions) || 0) > 0)
    if (activeSubs.length === 0) {
      toast.error("Enter at least 1 question for any subject below.")
      return
    }
    if (totalQuestions > 200) {
      toast.error("Please keep total questions within 200 per test.")
      return
    }

    if (editingExamId && activeEditRegenBatchRef.current === null) {
      activeEditRegenBatchRef.current = `edit_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    }

    const previousQuestionsBackup = generatedQuestions
    const previousSelectedBackup = selectedQuestionIds
    setLoadedShiftIds([])
    setErrorMsg(null)
    setIsGenerating(true)
    setGenerationStep(1)

    try {
      const selectedSet = new Set(selectedChapters)
      const slots = activeSubs.map((sub) => {
        const subCfg = subjectDist[sub] || { questions: 0, marksPerQuestion: currentExamMeta.defaultMarksPerQuestion || 4, marks: 0 }
        const subQ = Math.max(1, Number(subCfg.questions) || 0)
        const mpq =
          subCfg.marksPerQuestion > 0
            ? subCfg.marksPerQuestion
            : subQ > 0 && subCfg.marks > 0
              ? Math.max(1, Math.round(subCfg.marks / subQ))
              : currentExamMeta.defaultMarksPerQuestion || 4
        const subChapterNames = getChapters(selectedExam, "both", sub).map((c) => c.name)
        const subSelected = subChapterNames.filter((name) => selectedSet.has(name))

        return {
          subject: sub,
          grade: selectedGrade === "both" ? "both" : selectedGrade,
          formatId: "any",
          formatLabel: "Pure Text (MCQ / Numerical)",
          count: subQ,
          marks: mpq,
          negativeMark: negativeMarkingEnabled ? negativeMarkPenalty : 0,
          chapters: subSelected,
        }
      })

      const endpoint = isStudent ? "/api/student/question-bank/pick" : "/api/admin/question-bank/pick"
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action: "pick",
          exam: selectedExam,
          subjects: activeSubs,
          chapters: slots.flatMap((s) => s.chapters),
          difficulty,
          pyqYears: [],
          bankFilterMode,
          slots,
          isEditSession: Boolean(editingExamId),
          ...(editingExamId ? { editExamId, editRegenBatchId: activeEditRegenBatchRef.current || undefined } : {}),
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || `Failed loading chapter-wise questions (${res.status})`)
      }

      const loaded: GeneratedCompetitiveQuestion[] = Array.isArray(data.questions) ? data.questions : []
      if (loaded.length === 0) {
        throw new Error(
          "No matching questions found in the Question Bank for those chapters yet. Try selecting additional chapters or ask Super Admin to upload questions for this subject."
        )
      }

      if (editingExamId) setHasRegeneratedQuestions(true)

      setSubjectMarksDraft({})
      setGeneratedQuestions(loaded)
      setSelectedQuestionIds(new Set(loaded.map((q) => q.id)))
      const examLabel = EXAM_TARGETS.find((e) => e.id === selectedExam)?.title || selectedExam
      const chSummary =
        selectedChapters.length === 1
          ? selectedChapters[0]
          : selectedChapters.length > 1
            ? `${selectedChapters.length} Chapters`
            : "Chapter-Wise Practice"
      setExamTitle(`${examLabel} — ${chSummary} (${activeSubs.join(", ")})`)

      const totalM = loaded.reduce((s, q) => s + (Number(q.marks) || 4), 0)
      setExamTotalMarks(totalM)
      setPassMarks(Math.round(totalM * 0.4))
      const dur = Math.max(30, Math.round(loaded.length * 1.5))
      setDuration(dur)

      const nextSecDurs: Record<string, number> = {}
      let allocated = 0
      activeSubs.forEach((subName, idx) => {
        const subQCount = loaded.filter((q) => q.subject === subName).length
        const isLast = idx === activeSubs.length - 1
        const mins = isLast
          ? Math.max(5, dur - allocated)
          : Math.max(5, Math.round((subQCount / Math.max(1, loaded.length)) * dur))
        nextSecDurs[subName] = mins
        allocated += mins
      })
      setSectionDurations(nextSecDurs)

      toast.success(`Loaded ${loaded.length} verified chapter questions from Question Bank (Zero AI)!`)
      if (Array.isArray(data.shortfalls) && data.shortfalls.length > 0) {
        const missingMsg = data.shortfalls
          .map((sf: any) => `${sf.subject}: got ${sf.fulfilled}/${sf.requested}`)
          .join(", ")
        toast.info(`Partial chapter pool (${missingMsg}). You can select additional chapters or continue with ${loaded.length} questions.`)
      }
      setCurrentStep(3)
      window.scrollTo({ top: 0, behavior: "smooth" })
    } catch (err: any) {
      if (previousQuestionsBackup.length > 0) {
        setGeneratedQuestions(previousQuestionsBackup)
        setSelectedQuestionIds(previousSelectedBackup)
      }
      const message = err?.message || "Failed to fetch chapter questions"
      setErrorMsg(message)
      toast.error(message)
    } finally {
      setIsGenerating(false)
      setGenerationStep(0)
    }
  }

  // Generate Questions via API or Instant Question Bank
  const handleGenerate = async (overrides?: {
    mode?: "manual" | "auto" | "bank"
    chapters?: string[]
    subjectDistOverride?: Record<string, SubjectConfig>
    customTitle?: string
    customDuration?: number
    customPassMarks?: number
  }) => {
    const effectiveMode = overrides?.mode ?? generationMode
    const effectiveDist = overrides?.subjectDistOverride ?? subjectDist
    const effectiveTotalQ = selectedSubjects.reduce(
      (acc, sub) => acc + Math.max(0, Number(effectiveDist[sub]?.questions) || 0),
      0
    )
    const effectiveTotalM = selectedSubjects.reduce(
      (acc, sub) => acc + Math.max(0, Number(effectiveDist[sub]?.marks) || 0),
      0
    )
    const hasTopicsOrPdf = selectedTopics.length > 0 || Boolean(uploadedSyllabusText.trim())

    let effectiveChapters = overrides?.chapters ?? selectedChapters
    if ((effectiveMode === "auto" || (effectiveMode === "bank" && effectiveChapters.length === 0)) && !hasTopicsOrPdf) {
      const autoRes = resolveAutoChaptersForSubjects({
        exam: selectedExam,
        grade: selectedGrade,
        subjects: selectedSubjects,
        existingSelectedChapters: effectiveChapters,
      })
      if (autoRes.selectedChapters.length > effectiveChapters.length) {
        effectiveChapters = autoRes.selectedChapters
        if (effectiveMode === "auto") {
          setSelectedChapters(effectiveChapters)
        }
      }
    }

    const errors: string[] = []
    if (selectedSubjects.length === 0) {
      errors.push("Select at least one subject in Step 1.")
    }
    if (effectiveTotalQ <= 0) {
      errors.push("Enter at least 1 question in Subject-wise Configuration.")
    }
    if (effectiveTotalQ > 200) {
      errors.push("This generator supports up to 200 questions per paper.")
    }
    if (effectiveMode === "manual" || effectiveMode === "bank") {
      for (const sub of selectedSubjects) {
        const subCfg = effectiveDist[sub] || { questions: 0, marksPerQuestion: 1, marks: 0 }
        const rows = subjectTypeDist[sub] || []
        const allocQ = rows.reduce((sum, r) => sum + (Number(r.count) || 0), 0)
        const allocM = rows.reduce((sum, r) => sum + (Number(r.count) || 0) * (Number(r.marks) || 0), 0)
        if (allocQ !== subCfg.questions || allocM !== subCfg.marks) {
          errors.push(
            `${sub}: Question Type totals (${allocQ} Q / ${allocM} Marks) must match Subject Configuration (${subCfg.questions} Q / ${subCfg.marks} Marks).`
          )
        }
        if (rows.some((r) => r.count > 0 && r.marks < 1)) {
          errors.push(`${sub}: Each active question type must have at least 1 mark per question.`)
        }
      }
    }
    if (selectedGrade === "both") {
      const totalWeightage = (Number(class11Weightage) || 0) + (Number(class12Weightage) || 0)
      if (totalWeightage !== 100) {
        errors.push("Class 11 and Class 12 weightage must add up to 100%.")
      }
    }
    if (focusPYQ && selectedPyqYears.length === 0) {
      errors.push("Please select at least one PYQ year (or uncheck PYQ-Style Rigor).")
    }
    if (effectiveMode === "manual" && effectiveChapters.length === 0 && !hasTopicsOrPdf) {
      errors.push("Please select at least one chapter, add custom topics, or upload a syllabus PDF.")
    }

    if (errors.length > 0) {
      setErrorMsg(errors.join(" "))
      return
    }

    const previousQuestionsBackup = generatedQuestions
    const previousSelectedBackup = selectedQuestionIds
    if (editingExamId) {
      activeEditRegenBatchRef.current =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `regen_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    }

    setErrorMsg(null)
    setGeneratedQuestions([])
    setSelectedQuestionIds(new Set())
    setIsGenerating(true)
    setGenerationStep(1)
    setFormatFilter("all")
    setSubjectFilter("all")
    setCurrentStep(3)
    window.scrollTo({ top: 0, behavior: "smooth" })

    const timer1 = setTimeout(() => setGenerationStep(2), 1500)
    const timer2 = setTimeout(() => setGenerationStep(3), 3500)

    const chapterTitle =
      effectiveChapters.length === 1
        ? effectiveChapters[0]
        : effectiveChapters.length > 1 && effectiveMode !== "auto"
        ? `${effectiveChapters[0]} & ${effectiveChapters.length - 1} more`
        : ""
    const targetSubject = activeSubjectTab || selectedSubject
    const examCode = selectedExam.replace("-", "_")
    const defaultGeneratedTitle = `${examCode} ${selectedSubjects.length > 1 ? selectedSubjects.join(" + ") : targetSubject}${chapterTitle ? ` - ${chapterTitle}` : " - Full Syllabus"}`
    const nextTitle = overrides?.customTitle?.trim() || defaultGeneratedTitle

    const countToGenerate = Math.max(1, effectiveTotalQ)
    setExamTitle(nextTitle)

    const showQuestions = (
      questions: GeneratedCompetitiveQuestion[],
      opts?: { syncMetadata?: boolean }
    ) => {
      const safeQuestions = questions.slice(0, countToGenerate)
      setGeneratedQuestions(safeQuestions)
      setSelectedQuestionIds(new Set(safeQuestions.map((q) => q.id)))
      if (!opts?.syncMetadata) return
      const calculatedTotal = safeQuestions.reduce((sum, q) => sum + (q.marks || 1), 0) || effectiveTotalM || 200
      setExamTotalMarks(calculatedTotal)
      setPassMarks(
        overrides?.customPassMarks !== undefined
          ? Math.min(calculatedTotal, Math.max(0, Math.round(overrides.customPassMarks)))
          : Math.round(calculatedTotal * 0.4)
      )
      setDuration(
        overrides?.customDuration && overrides.customDuration > 0
          ? Math.round(overrides.customDuration)
          : Math.max(30, Math.round(safeQuestions.length * 1.2))
      )
      const targetDur =
        overrides?.customDuration && overrides.customDuration > 0
          ? Math.round(overrides.customDuration)
          : Math.max(30, Math.round(safeQuestions.length * 1.2))
      const distinctGenSubjects = Array.from(
        new Set(safeQuestions.map((q) => String(q.subject || activeSubjectTab || selectedSubject || "Physics")))
      )
      if (distinctGenSubjects.length > 0) {
        const nextSecDurs: Record<string, number> = {}
        let allocated = 0
        distinctGenSubjects.forEach((subName, idx) => {
          const subQCount = safeQuestions.filter(
            (q) => String(q.subject || activeSubjectTab || selectedSubject || "Physics") === subName
          ).length
          const isLast = idx === distinctGenSubjects.length - 1
          const mins = isLast
            ? Math.max(5, targetDur - allocated)
            : Math.max(5, Math.round((subQCount / Math.max(1, safeQuestions.length)) * targetDur))
          nextSecDurs[subName] = mins
          allocated += mins
        })
        setSectionDurations(nextSecDurs)
      }
    }

    try {
      const batches = buildEntranceGenerationBatches({
        exam: selectedExam,
        grade: selectedGrade,
        subjects: selectedSubjects,
        subjectDist: effectiveDist,
        subjectTypeDist,
        generationMode: effectiveMode === "auto" ? "auto" : "manual",
        selectedChapters: effectiveChapters,
        hasTopicsOrPdf,
        class11Weightage,
        negativeMarkingEnabled,
        negativeMarkPenalty,
        difficulty,
        defaultMarksPerQuestion: currentExamMeta.defaultMarksPerQuestion,
        resolveClassDistributionFn: resolveClassDistribution,
      })

      let queue = batches.map((b) => ({ ...b }))
      let allGenerated: GeneratedCompetitiveQuestion[] = []
      const batchDeduplicator = new QuestionDeduplicator()
      const batchErrors: string[] = []
      let loadedFromBankCount = 0

      if (effectiveMode === "bank") {
        // Aggregate batches into Subject::Grade::Format slots for instant MongoDB Question Bank fetch
        const slotMap = new Map<
          string,
          {
            subject: string
            grade: string
            formatId: string
            formatLabel: string
            count: number
            marks: number
            negativeMark: number
            chapters: string[]
          }
        >()
        for (const b of batches) {
          const key = `${b.subject}::${b.grade}::${b.formatId}`
          const cur = slotMap.get(key)
          if (cur) {
            cur.count += b.count
            cur.chapters = Array.from(new Set([...cur.chapters, ...b.chapters]))
          } else {
            slotMap.set(key, {
              subject: b.subject,
              grade: b.grade,
              formatId: b.formatId,
              formatLabel: b.formatLabel,
              count: b.count,
              marks: b.marks,
              negativeMark: b.negativeMark,
              chapters: [...b.chapters],
            })
          }
        }

        const bankEndpoint = isStudent ? "/api/student/question-bank/pick" : "/api/admin/question-bank/pick"
        const bankRes = await fetch(bankEndpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            action: "pick",
            exam: selectedExam,
            subjects: selectedSubjects,
            difficulty,
            pyqYears: focusPYQ ? selectedPyqYears : [],
            bankFilterMode,
            slots: Array.from(slotMap.values()),
            isEditSession: Boolean(editingExamId),
            ...(editingExamId ? { editExamId, editRegenBatchId: activeEditRegenBatchRef.current || undefined } : {}),
          }),
        })
        const bankData = await bankRes.json()
        if (!bankRes.ok) {
          throw new Error(bankData.error || `Question Bank error (${bankRes.status})`)
        }

        const bankQs: GeneratedCompetitiveQuestion[] = Array.isArray(bankData.questions) ? bankData.questions : []
        for (const q of bankQs) {
          if (allGenerated.length >= countToGenerate) break
          const dedupItem = {
            id: q.id || `bank_${allGenerated.length}`,
            questionText: q.questionText || "",
            options: q.options,
            questionImage: q.questionImage,
            codeSnippet: (q as any).codeSnippet,
            learningObjective: (q as any).learningObjective,
          }
          if (dedupItem.questionText && !batchDeduplicator.check(dedupItem).isDuplicate) {
            batchDeduplicator.add(dedupItem)
            allGenerated.push(q)
          }
        }
        loadedFromBankCount = allGenerated.length
        if (allGenerated.length > 0) {
          if (editingExamId) setHasRegeneratedQuestions(true)
          showQuestions(allGenerated)
        }

        if (allGenerated.length === 0) {
          throw new Error(
            "No matching questions found in the Question Bank for your selected chapters/years. Try selecting another year/chapter or switching to Auto Generate Test."
          )
        }

        // Strict Zero-AI policy in PYQ & Question Bank mode: never call Gemini AI inside Bank tab
        queue = []
      }

      const CONCURRENCY = 6

      const runWorker = async () => {
        while (queue.length > 0) {
          if (allGenerated.length >= countToGenerate) {
            queue.length = 0
            break
          }

          const batch = queue.shift()
          if (!batch) break

          let retries = 1
          let remainingForBatch = batch.count

          while (retries >= 0 && remainingForBatch > 0) {
            if (allGenerated.length >= countToGenerate) {
              queue.length = 0
              break
            }

            try {
              const subjectExistingTexts = allGenerated
                .filter((q) => q.subject === batch.subject)
                .map((q) => (q.questionText || "").slice(0, 180))
                .slice(-60)

              const received = await requestQuestionBatch({
                ...batch,
                count: remainingForBatch,
                difficultyCounts:
                  remainingForBatch === batch.count
                    ? batch.difficultyCounts
                    : computeDifficultyCounts(remainingForBatch, difficulty),
                existingQuestions: subjectExistingTexts,
                fastPartialReturn: true,
              })

              const uniqueNew: GeneratedCompetitiveQuestion[] = []
              for (const q of received) {
                const dedupItem = {
                  id: q.id || `gen_${allGenerated.length}_${uniqueNew.length}`,
                  questionText: q.questionText || "",
                  options: q.options,
                  questionImage: q.questionImage,
                  codeSnippet: (q as any).codeSnippet,
                  learningObjective: (q as any).learningObjective,
                }
                if (dedupItem.questionText && !batchDeduplicator.check(dedupItem).isDuplicate) {
                  batchDeduplicator.add(dedupItem)
                  uniqueNew.push(q)
                }
              }

              if (uniqueNew.length > 0) {
                const remainingSlots = countToGenerate - allGenerated.length
                if (remainingSlots > 0) {
                  const toAdd = uniqueNew.slice(0, remainingSlots)
                  allGenerated = [...allGenerated, ...toAdd]
                  showQuestions(allGenerated)
                }
                // Let the consolidated final top-up handle small partial deficits instead of stalling this worker
                break
              } else {
                throw new Error("No unique questions in batch response")
              }
            } catch (bErr: any) {
              retries--
              if (retries < 0) {
                console.warn("[CompetitiveAI] Batch permanently failed:", batch.subject, batch.formatId, bErr.message)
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
      if (activeWorkers.length > 0) {
        await Promise.all(activeWorkers)
      }

      allGenerated = allGenerated.slice(0, countToGenerate)

      if (allGenerated.length === 0) {
        throw new Error(
          batchErrors[0] || "No questions were created. Please verify your connection and try again."
        )
      }

      // Subject & format-aware fast parallel top-up (never runs in PYQ & Question Bank mode — Zero AI)
      const shouldRunAiTopUp = effectiveMode !== "bank"
      for (let topUpPass = 0; topUpPass < 2 && shouldRunAiTopUp && allGenerated.length < countToGenerate; topUpPass++) {
        const slotTargets = new Map<
          string,
          { subject: string; grade: string; formatId: string; formatLabel: string; marks: number; negativeMark: number; chapters: string[]; target: number; actual: number }
        >()
        for (const b of batches) {
          const key = `${b.subject}::${b.grade}::${b.formatId}`
          const existingSlot = slotTargets.get(key)
          if (existingSlot) {
            existingSlot.target += b.count
            const merged = new Set([...existingSlot.chapters, ...b.chapters])
            existingSlot.chapters = Array.from(merged)
          } else {
            slotTargets.set(key, {
              subject: b.subject,
              grade: b.grade,
              formatId: b.formatId,
              formatLabel: b.formatLabel,
              marks: b.marks,
              negativeMark: b.negativeMark,
              chapters: [...b.chapters],
              target: b.count,
              actual: 0,
            })
          }
        }
        for (const q of allGenerated) {
          const key = `${q.subject || targetSubject}::${q.grade || (selectedGrade === "both" ? "12" : selectedGrade)}::${getQuestionFormat(q)}`
          const slot = slotTargets.get(key)
          if (slot) slot.actual += 1
        }

        let deficitQueue = Array.from(slotTargets.values())
          .filter((s) => s.actual < s.target)
          .sort((a, b) => (b.target - b.actual) - (a.target - a.actual))
          .slice(0, 8)

        if (deficitQueue.length === 0 && allGenerated.length < countToGenerate) {
          const remainingOverall = countToGenerate - allGenerated.length
          const subShortfalls = selectedSubjects
            .map((sub) => {
              const targetSubQ = Math.max(0, Number(effectiveDist[sub]?.questions) || 0)
              const actualSubQ = allGenerated.filter((q) => (q.subject || targetSubject) === sub).length
              const fallbackBatch = batches.find((b) => b.subject === sub)
              return {
                sub,
                gap: targetSubQ - actualSubQ,
                batch: fallbackBatch,
              }
            })
            .filter((entry): entry is { sub: CompetitiveSubject; gap: number; batch: NonNullable<typeof entry.batch> } => entry.gap > 0 && Boolean(entry.batch))

          if (subShortfalls.length > 0) {
            deficitQueue = subShortfalls.map((entry) => ({
              subject: entry.sub,
              grade: entry.batch.grade,
              formatId: entry.batch.formatId,
              formatLabel: entry.batch.formatLabel,
              marks: entry.batch.marks,
              negativeMark: entry.batch.negativeMark,
              chapters: [...entry.batch.chapters],
              target: entry.gap,
              actual: 0,
            }))
          } else if (batches[0] && selectedSubjects.length === 1) {
            deficitQueue = [
              {
                subject: batches[0].subject,
                grade: batches[0].grade,
                formatId: batches[0].formatId,
                formatLabel: batches[0].formatLabel,
                marks: batches[0].marks,
                negativeMark: batches[0].negativeMark,
                chapters: [...batches[0].chapters],
                target: remainingOverall,
                actual: 0,
              },
            ]
          }
        }

        if (deficitQueue.length === 0) break

        const runDeficitWorker = async () => {
          while (deficitQueue.length > 0 && allGenerated.length < countToGenerate) {
            const slot = deficitQueue.shift()
            if (!slot) break
            const slotShortfall = Math.min(8, Math.max(1, slot.target - slot.actual), countToGenerate - allGenerated.length)
            if (slotShortfall <= 0) continue
            const requestCount = slotShortfall <= 4 ? Math.min(6, slotShortfall + 1) : Math.min(10, slotShortfall)
            const rotatedChapters =
              topUpPass === 1 && slot.chapters.length > 1
                ? [...slot.chapters.slice(1), slot.chapters[0]]
                : slot.chapters
            try {
              const received = await requestQuestionBatch({
                subject: slot.subject,
                grade: slot.grade,
                chapters: rotatedChapters,
                formatId: slot.formatId,
                formatLabel: slot.formatLabel,
                count: requestCount,
                marks: slot.marks,
                negativeMark: slot.negativeMark,
                existingQuestions: allGenerated
                  .filter((q) => q.subject === slot.subject)
                  .map((q) => (q.questionText || "").slice(0, 180))
                  .slice(-60),
                batchIndex: topUpPass + 5,
                isDeficitTopUp: true,
                fastPartialReturn: true,
              })
              let addedForSlot = 0
              for (const q of received) {
                if (allGenerated.length >= countToGenerate || addedForSlot >= slotShortfall) break
                const dedupItem = {
                  id: q.id || `topup_${allGenerated.length}_${addedForSlot}`,
                  questionText: q.questionText || "",
                  options: q.options,
                  questionImage: q.questionImage,
                  codeSnippet: (q as any).codeSnippet,
                  learningObjective: (q as any).learningObjective,
                }
                if (dedupItem.questionText && !batchDeduplicator.check(dedupItem).isDuplicate) {
                  batchDeduplicator.add(dedupItem)
                  allGenerated.push(q)
                  addedForSlot++
                }
              }
              if (addedForSlot > 0) {
                allGenerated = allGenerated.slice(0, countToGenerate)
                showQuestions(allGenerated)
              }
            } catch (gapErr) {
              console.warn("[CompetitiveAI] Final gap top-up non-blocking warning:", gapErr)
            }
          }
        }

        await Promise.all(
          Array.from({ length: Math.min(5, deficitQueue.length) }, () => runDeficitWorker())
        )
      }

      allGenerated = allGenerated.slice(0, countToGenerate)
      showQuestions(allGenerated, { syncMetadata: true })
      if (editingExamId) {
        refreshQuotaState(true)
      }
      if (effectiveMode === "bank") {
        const aiAdded = Math.max(0, allGenerated.length - loadedFromBankCount)
        toast.success(
          aiAdded > 0
            ? `Loaded ${loadedFromBankCount} from Question Bank + ${aiAdded} via AI (${allGenerated.length} total)!`
            : `Loaded ${allGenerated.length} questions instantly from Question Bank!`
        )
      } else {
        toast.success(`Generated ${allGenerated.length} questions across ${selectedSubjects.join(", ")}!`)
      }
    } catch (err: any) {
      if (previousQuestionsBackup.length > 0) {
        setGeneratedQuestions(previousQuestionsBackup)
        setSelectedQuestionIds(previousSelectedBackup)
      }
      const message = err?.message || "An unexpected error occurred while generating."
      setErrorMsg(message)
      toast.error(message)
      setCurrentStep(2)
      window.scrollTo({ top: 0, behavior: "auto" })
    } finally {
      clearTimeout(timer1)
      clearTimeout(timer2)
      setIsGenerating(false)
      setGenerationStep(0)
    }
  }

  const openAutoGenerateConfirm = (overrideDist?: Record<string, SubjectConfig>) => {
    const activeDist =
      overrideDist ||
      (totalQuestions > 0 ? subjectDist : getSynchronizedConfigs(selectedExam, selectedSubjects).dist)
    if (!overrideDist && totalQuestions <= 0) {
      setSubjectDist(activeDist)
      toast.info(`Applied default question distribution for ${selectedSubjects.join(", ")}`)
    }

    const hasTopicsOrPdf = selectedTopics.length > 0 || Boolean(uploadedSyllabusText.trim())
    let resolvedChapters = selectedChapters
    if (!hasTopicsOrPdf) {
      const autoRes = resolveAutoChaptersForSubjects({
        exam: selectedExam,
        grade: selectedGrade,
        subjects: selectedSubjects,
        existingSelectedChapters: selectedChapters,
      })
      resolvedChapters = autoRes.selectedChapters
      setSelectedChapters(resolvedChapters)
    }

    const estQ = selectedSubjects.reduce(
      (acc, sub) => acc + Math.max(0, Number(activeDist[sub]?.questions) || 0),
      0
    )
    const estM = selectedSubjects.reduce(
      (acc, sub) => acc + Math.max(0, Number(activeDist[sub]?.marks) || 0),
      0
    )
    const examCode = selectedExam.replace("-", "_")
    const subSummary =
      selectedSubjects.length > 1
        ? selectedSubjects.join(" + ")
        : (selectedSubjects[0] || selectedSubject)
    const chSuffix =
      resolvedChapters.length === 1
        ? ` - ${resolvedChapters[0]}`
        : hasTopicsOrPdf && selectedTopics.length > 0
        ? ` - ${selectedTopics[0]}`
        : " - Full Syllabus"

    setAutoDraftTitle(examTitle.trim() || `${examCode} ${subSummary}${chSuffix}`)
    setAutoDraftDuration(estQ > 0 ? Math.max(30, Math.round(estQ * 1.2)) : duration || 60)
    setAutoDraftPassMarks(estM > 0 ? Math.round(estM * 0.4) : passMarks || 80)
    setAutoDurTouched(false)
    setAutoPassTouched(false)
    setAutoConfirmModalOpen(true)
  }

  useEffect(() => {
    if (!autoConfirmModalOpen) return
    if (!autoDurTouched) {
      setAutoDraftDuration(totalQuestions > 0 ? Math.max(30, Math.round(totalQuestions * 1.2)) : 60)
    }
    if (!autoPassTouched) {
      setAutoDraftPassMarks(totalMarks > 0 ? Math.round(totalMarks * 0.4) : 0)
    }
  }, [autoConfirmModalOpen, totalQuestions, totalMarks, autoDurTouched, autoPassTouched])

  const handleModeSwitch = (mode: "manual" | "auto" | "bank") => {
    setGenerationMode(mode)
    if (mode !== "auto") return
    openAutoGenerateConfirm()
  }

  const handleConfirmAutoGenerate = () => {
    if (
      totalQuestions <= 0 ||
      totalQuestions > 200 ||
      (focusPYQ && selectedPyqYears.length === 0) ||
      (selectedGrade === "both" && (Number(class11Weightage) || 0) + (Number(class12Weightage) || 0) !== 100)
    ) {
      return
    }
    const cleanTitle = autoDraftTitle.trim()
    const cleanDuration = Math.max(5, Math.round(Number(autoDraftDuration) || 60))
    const cleanPassMarks = Math.max(0, Math.min(totalMarks, Math.round(Number(autoDraftPassMarks) || 0)))

    setAutoConfirmModalOpen(false)
    void handleGenerate({
      mode: "auto",
      chapters: selectedChapters,
      subjectDistOverride: subjectDist,
      customTitle: cleanTitle,
      customDuration: cleanDuration,
      customPassMarks: cleanPassMarks,
    })
  }

  // Generate ALL missing questions to reach Step 2 subject/format blueprint target
  const handleGenerateMissing = async () => {
    const missingTotal = Math.max(0, targetTotalQuestions - generatedQuestions.length)
    if (missingTotal <= 0 || isGeneratingMissing) return

    if (editingExamId && !activeEditRegenBatchRef.current) {
      activeEditRegenBatchRef.current =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `regen_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    }
    setIsGeneratingMissing(true)
    setErrorMsg(null)

    try {
      const hasTopicsOrPdf = selectedTopics.length > 0 || Boolean(uploadedSyllabusText.trim())
      const fullBatches = buildEntranceGenerationBatches({
        exam: selectedExam,
        grade: selectedGrade,
        subjects: selectedSubjects,
        subjectDist,
        subjectTypeDist,
        generationMode: generationMode === "auto" ? "auto" : "manual",
        selectedChapters,
        hasTopicsOrPdf,
        class11Weightage,
        negativeMarkingEnabled,
        negativeMarkPenalty,
        difficulty,
        defaultMarksPerQuestion: currentExamMeta.defaultMarksPerQuestion,
        resolveClassDistributionFn: resolveClassDistribution,
      })

      // Compute remaining per-(subject, formatId) shortfall
      const remainingQueue: typeof fullBatches = []
      const existingCounts = new Map<string, number>()
      generatedQuestions.forEach((q) => {
        const key = `${q.subject || selectedSubject}::${getQuestionFormat(q)}`
        existingCounts.set(key, (existingCounts.get(key) || 0) + 1)
      })
      const allocatedCounts = new Map<string, number>()

      for (const batch of fullBatches) {
        const key = `${batch.subject}::${batch.formatId}`
        const alreadyHave = existingCounts.get(key) || 0
        const alreadyAllocated = allocatedCounts.get(key) || 0
        const coveredBefore = Math.max(0, alreadyHave - alreadyAllocated)
        allocatedCounts.set(key, alreadyAllocated + batch.count)
        if (coveredBefore < batch.count) {
          remainingQueue.push({
            ...batch,
            count: batch.count - coveredBefore,
          })
        }
      }

      let currentQuestions = [...generatedQuestions]
      const missingDeduplicator = new QuestionDeduplicator(
        currentQuestions.map((q, idx) => ({
          id: q.id || `cur_${idx}`,
          questionText: q.questionText || "",
          options: q.options,
          questionImage: q.questionImage,
          codeSnippet: (q as any).codeSnippet,
          learningObjective: (q as any).learningObjective,
        }))
      )
      let addedCount = 0

      const missingWorker = async () => {
        while (remainingQueue.length > 0 && currentQuestions.length < targetTotalQuestions) {
          const batch = remainingQueue.shift()
          if (!batch) break
          const need = Math.min(batch.count, targetTotalQuestions - currentQuestions.length)
          if (need <= 0) continue

          try {
            const received = await requestQuestionBatch({
              ...batch,
              count: need <= 4 ? need + 1 : need,
              difficultyCounts: computeDifficultyCounts(need <= 4 ? need + 1 : need, difficulty),
              existingQuestions: currentQuestions
                .filter((q) => q.subject === batch.subject)
                .map((q) => (q.questionText || "").slice(0, 180))
                .slice(-60),
              isDeficitTopUp: true,
              fastPartialReturn: true,
            })

            const newlyAdded: GeneratedCompetitiveQuestion[] = []
            for (const q of received) {
              if (currentQuestions.length + newlyAdded.length >= targetTotalQuestions) break
              const dedupItem = {
                id: q.id || `miss_${currentQuestions.length}_${newlyAdded.length}`,
                questionText: q.questionText || "",
                options: q.options,
                questionImage: q.questionImage,
                codeSnippet: (q as any).codeSnippet,
                learningObjective: (q as any).learningObjective,
              }
              if (dedupItem.questionText && !missingDeduplicator.check(dedupItem).isDuplicate) {
                missingDeduplicator.add(dedupItem)
                newlyAdded.push(q)
              }
            }
            if (newlyAdded.length > 0) {
              currentQuestions = [...currentQuestions, ...newlyAdded].slice(0, targetTotalQuestions)
              addedCount += newlyAdded.length
              setGeneratedQuestions(currentQuestions)
              setSelectedQuestionIds(new Set(currentQuestions.map((q) => q.id)))
              const calculatedTotal = currentQuestions.reduce((sum, q) => sum + (q.marks || 1), 0)
              setExamTotalMarks(calculatedTotal)
              setPassMarks(Math.round(calculatedTotal * 0.4))
            }
          } catch (err) {
            console.warn("[CompetitiveAI] Missing question batch failed:", batch.subject, err)
          }
        }
      }

      await Promise.all(
        Array.from({ length: Math.min(5, Math.max(1, remainingQueue.length)) }, () => missingWorker())
      )

      if (addedCount > 0) {
        if (editingExamId) refreshQuotaState(true)
        toast.success(`Generated ${addedCount} remaining question(s)! Total: ${currentQuestions.length}/${targetTotalQuestions}`)
      } else {
        toast.error("Could not generate remaining questions. Please try again.")
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to generate missing questions.")
    } finally {
      setIsGeneratingMissing(false)
    }
  }


  // Toggle question selection in review
  const toggleQuestionSelection = useCallback((id: string) => {
    setSelectedQuestionIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  // Delete question
  const handleDeleteQuestion = useCallback((id: string) => {
    setGeneratedQuestions((prev) => prev.filter((q) => q.id !== id))
    setSelectedQuestionIds((prev) => {
      const next = new Set(prev)
      next.delete(id)
      return next
    })
  }, [])

  // Toggle solution
  const toggleSolution = useCallback((id: string) => {
    setExpandedSolutions((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  // Save inline edit
  const handleSaveEdit = (updated: GeneratedCompetitiveQuestion) => {
    setGeneratedQuestions((prev) => prev.map((q) => (q.id === updated.id ? updated : q)))
    setEditingQuestion(null)
  }

  // Publish as Exam to DB
  const handleSaveAsExam = async () => {
    if (isExamQuotaReached && !editingExamId) {
      const msg = isStudent
        ? `Practice Quota Reached: You have used all ${examCount}/${maxExams} self-practice Entrance Exams allowed by your coaching organization.`
        : `Exam Limit Reached: Your organization has reached the limit of ${maxExams} exams (${examCount}/${maxExams} used). Contact administrator to increase your exam quota.`
      setErrorMsg(msg)
      toast.error(msg)
      return
    }

    const toSave = generatedQuestions.filter((q) => selectedQuestionIds.has(q.id))
    if (toSave.length === 0) {
      setErrorMsg("Please select at least one question to include in the exam paper.")
      return
    }

    setCreatingExam(true)

    try {
      const totalMarks = toSave.reduce(
        (sum, q) => sum + (q.marks || currentExamMeta.defaultMarksPerQuestion),
        0
      )

      // Convert 12-hour AM/PM to 24-hour "HH:mm"
      const to24HourTime = (hourStr: string, minStr: string, period: "AM" | "PM") => {
        let h = parseInt(hourStr, 10)
        if (isNaN(h)) h = 10
        if (period === "PM" && h < 12) h += 12
        if (period === "AM" && h === 12) h = 0
        const m = minStr ? minStr.padStart(2, "0") : "00"
        return `${String(h).padStart(2, "0")}:${m}`
      }

      const formattedStartTime = to24HourTime(startHour, startMinute, startPeriod)
      const formattedEndTime = to24HourTime(endHour, endMinute, endPeriod)

      // Construct accurate Date objects in the user's browser timezone
      const [sy, sm, sd] = startDate.split("-").map(Number)
      const [sh, smin] = formattedStartTime.split(":").map(Number)
      const startDateTime = new Date(sy, sm - 1, sd, sh || 0, smin || 0, 0, 0)

      const [ey, em, ed] = endDate.split("-").map(Number)
      const [eh, emin] = formattedEndTime.split(":").map(Number)
      const endDateTime = new Date(ey, em - 1, ed, eh ?? 23, emin ?? 59, 59, 999)

      const finalInstructions = instructions && instructions.length > 0 ? instructions : [
        "Read all questions carefully before answering.",
        "Do not switch tabs or exit the exam screen during the test.",
        "Ensure you have completed all required questions before finishing the exam.",
      ]

      const isNegativeEnabled = negativeMarkingEnabled
      const defaultNegMark = isNegativeEnabled ? negativeMarkPenalty : 0

      const typeTitles: Record<string, string> = {
        mcq: "Multiple Choice Questions",
        mcq_multi: "Multiple-Correct Questions",
        diagram: "Diagram & Visual Questions",
        assertion: "Assertion & Reason",
        truefalse: "True / False Questions",
        fillblanks: "Fill in the Blanks",
        descriptive: "Descriptive Questions",
      }

      const mappedQuestions = toSave.map((q, qIdx) => {
        const canonical = normalizeStoredQuestion(q, qIdx)
        const canonicalFormat = canonical.questionFormat
        const dbType = formatToDbType(canonicalFormat)
        const payload = toExamQuestionPayload({
          ...canonical,
          marks: q.marks || (canonicalFormat === "descriptive" ? 5 : currentExamMeta.defaultMarksPerQuestion),
          negativeMark:
            canonicalFormat === "descriptive"
              ? 0
              : negativeMarkingEnabled
                ? q.negativeMark !== undefined && q.negativeMark > 0
                  ? q.negativeMark
                  : defaultNegMark
                : 0,
        })

        return {
          ...payload,
          type: dbType,
          grade: q.grade,
        } as any
      })

      const SUBJECT_ORDER = ["Physics", "Chemistry", "Mathematics", "Biology"]
      const orderedSubjects = Array.from(
        new Set(
          mappedQuestions.map((q) =>
            String(q.subject || activeSubjectTab || selectedSubject || "Physics")
          )
        )
      ).sort((a, b) => {
        const ia = SUBJECT_ORDER.indexOf(a)
        const ib = SUBJECT_ORDER.indexOf(b)
        if (ia !== -1 && ib !== -1) return ia - ib
        if (ia !== -1) return -1
        if (ib !== -1) return 1
        return a.localeCompare(b)
      })

      let runningCount = 1
      const sections = orderedSubjects.map((subName) => {
        const qs = mappedQuestions.filter(
          (q) => String(q.subject || activeSubjectTab || selectedSubject || "Physics") === subName
        )
        const startNum = runningCount
        const endNum = runningCount + qs.length - 1
        runningCount = endNum + 1
        const secDuration =
          timingMode === "section_wise"
            ? Math.max(1, Math.round(Number(sectionDurations[subName]) || 15))
            : undefined
        return {
          name: subName,
          subject: subName,
          title: `${subName} Section`,
          ...(secDuration ? { duration: secDuration } : {}),
          type: qs[0]?.type || "mcq",
          negativeMarking: isNegativeEnabled,
          sectionNegativeMark: defaultNegMark,
          questionRange: `${startNum}-${endNum}`,
          questions: qs,
        }
      })

      const finalExamDuration =
        timingMode === "section_wise"
          ? Math.max(
              1,
              sections.reduce((sum, s: any) => sum + (Number(s.duration) || 15), 0)
            )
          : timingMode === "grouped"
            ? Math.max(1, groupedTotalDuration)
            : duration || Math.max(toSave.length * 2, 30)

      const endpoint = isStudent
        ? editingExamId
          ? `/api/student/exams/${editingExamId}`
          : "/api/student/exams"
        : editingExamId
        ? `/api/exams/${editingExamId}`
        : "/api/exams"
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
          title: examTitle.trim() || getDefaultExamTitle(),
          examType: selectedExam,
          subject: selectedSubjects.includes(activeSubjectTab)
            ? activeSubjectTab
            : (selectedSubjects[0] || selectedSubject),
          class: selectedGrade === "both" ? "11th + 12th" : `${selectedGrade}th`,
          duration: finalExamDuration,
          totalMarks: examTotalMarks || totalMarks,
          passMarks: passMarks || Math.floor((examTotalMarks || totalMarks) * 0.4),
          questionsPerMin: questionsPerMinute ? Number(questionsPerMinute) : undefined,
          description: examAbout.trim(),
          instructions: finalInstructions.flatMap((line) => String(line || "").split(/\r?\n+/)).map((s) => s.trim()).filter(Boolean),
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
            startTime: formattedStartTime,
            endDate: endDateTime.toISOString(),
            endTime: formattedEndTime,
            isScheduled: true,
          },
          settings: {
            randomize: evalSettings.randomizeQuestions,
            showResults: evalSettings.showResultsImmediately,
            allowReview: evalSettings.allowReview,
            negativeMarking: isNegativeEnabled,
            timingMode,
            ...(timingMode === "grouped" ? { timingGroups: reconciledTimingGroups } : { timingGroups: [] }),
            allowCalculator: evalSettings.allowCalculator,
            enableCalculator: evalSettings.allowCalculator,
            startDate: startDateTime.toISOString(),
            startTime: formattedStartTime,
            endDate: endDateTime.toISOString(),
            endTime: formattedEndTime,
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
            competitiveGenerator: {
              selectedExam,
              selectedGrade,
              selectedSubjects,
              selectedSubject,
              activeSubjectTab,
              selectedChapters,
              selectedTopics,
              uploadedSyllabusText: uploadedSyllabusText.slice(0, 4000),
              uploadedPdf,
              blueprintFormats: effectiveBlueprintFormats,
              subjectDist,
              subjectTypeDist,
              generationMode,
              bankFilterMode,
              class11Weightage,
              class12Weightage,
              questionCount,
              difficulty,
              pattern,
              focusPYQ,
              pyqYears: selectedPyqYears,
              timingMode,
              timingGroups: reconciledTimingGroups,
              sectionDurations,
            },
          },
          status: "active",
        }),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to publish exam")

      if (isStudent) {
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("student-quota-updated"))
        }
        toast.success(editingExamId ? "Practice Entrance Exam updated!" : "Practice Entrance Exam created!")
        if (onStudentExamCreated) {
          onStudentExamCreated(data.exam, data.quota)
        } else {
          router.push("/student")
        }
      } else {
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("institute-settings-updated"))
        }
        toast.success(editingExamId ? "Exam paper updated successfully!" : "Exam paper published successfully!")
        router.push("/admin/exams")
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to publish exam")
      setErrorMsg("Error publishing exam: " + err.message)
    } finally {
      setCreatingExam(false)
    }
  }

  if (isExamQuotaReached && !editExamId) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-8 text-center bg-[#F8FAFC]">
        <div className="w-16 h-16 rounded-2xl bg-[#eaf0f8] text-[#324158] flex items-center justify-center mb-4 border border-[#324158]/20 shadow-sm">
          <Lock className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-[#324158] mb-2">
          {isStudent ? "Practice Exam Quota Reached" : "Exam Quota Reached"}
        </h2>
        <p className="text-gray-500 max-w-md text-sm mb-6 leading-relaxed">
          {isStudent
            ? maxExams === 0
              ? "Self-practice Entrance Exam creation is currently disabled for your account (0 allowed). You can still attend all upcoming exams created by your coaching organization."
              : `You have created all ${examCount}/${maxExams} self-practice Entrance Exams allowed by your coaching administrator. Ask your coaching administrator to increase your practice quota.`
            : `Your coaching institute has reached its maximum exam creation limit (${examCount}/${maxExams} exams created). New exam creation is disabled. Please contact your platform administrator to increase your exam quota.`}
        </p>
        <Link
          href={isStudent ? "/student" : "/admin/exams"}
          className="px-6 py-2.5 bg-[#2D3A4A] hover:bg-[#1e2a38] text-white rounded-xl text-sm font-medium transition-colors shadow-sm"
        >
          {isStudent ? "Return to Dashboard" : "Return to Exams"}
        </Link>
      </div>
    )
  }

  if (hasCompetitiveAccess === false) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-8 text-center">
        <div className="w-16 h-16 rounded-2xl bg-[#eaf0f8] text-[#324158] flex items-center justify-center mb-4 border border-[#324158]/20 shadow-sm">
          <Lock className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-[#324158] mb-2">Access Restricted</h2>
        <p className="text-gray-500 max-w-md text-sm mb-6 leading-relaxed">
          Your coaching institute does not have permission to access the Entrance Exam Section. Please contact your administrator to enable this module.
        </p>
        <Link
          href={isStudent ? "/student" : "/admin"}
          className="px-6 py-2.5 bg-[#2D3A4A] hover:bg-[#1e2a38] text-white rounded-xl text-sm font-medium transition-colors shadow-sm"
        >
          Return to Dashboard
        </Link>
      </div>
    )
  }

  const handleLoadedPaperSubjectMarksChange = (subjectName: string, rawVal: string) => {
    setSubjectMarksDraft((prev) => ({ ...prev, [subjectName]: rawVal }))
    if (!rawVal.trim()) return

    const parsed = Number(rawVal)
    if (!Number.isFinite(parsed) || parsed <= 0) return

    const nextMpq = Math.min(100, Math.round(parsed * 100) / 100)
    const nextQuestions = generatedQuestions.map((q) => {
      const qSub = String(q.subject || "").trim() || "Other"
      return qSub === subjectName ? { ...q, marks: nextMpq } : q
    })
    const subCount = nextQuestions.filter(
      (q) => (String(q.subject || "").trim() || "Other") === subjectName
    ).length
    const nextSubTotal = Math.round(subCount * nextMpq * 100) / 100

    setGeneratedQuestions(nextQuestions)
    setSubjectDist((prev) => ({
      ...prev,
      [subjectName]: {
        questions: subCount,
        marksPerQuestion: nextMpq,
        marks: nextSubTotal,
      },
    }))

    const activeTotal =
      selectedQuestionIds.size > 0
        ? nextQuestions
            .filter((q) => selectedQuestionIds.has(q.id))
            .reduce((sum, q) => sum + (Number(q.marks) || 0), 0)
        : nextQuestions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0)
    const roundedTotal = Math.round(activeTotal * 100) / 100
    setExamTotalMarks(roundedTotal)
    setPassMarks(Math.round(roundedTotal * 0.4))
  }

  const handleLoadedPaperSubjectMarksBlur = (subjectName: string) => {
    setSubjectMarksDraft((prev) => {
      if (!(subjectName in prev)) return prev
      const next = { ...prev }
      delete next[subjectName]
      return next
    })
  }

  const renderInlineLoadedPaperPreview = (subtitle: string) => {
    if (isGenerating || generatedQuestions.length === 0) return null
    const SUBJECT_PRIORITY = ["Physics", "Chemistry", "Mathematics", "Biology"]
    const loadedSubjectsPresent = Array.from(
      new Set(generatedQuestions.map((q) => String(q.subject || "").trim() || "Other"))
    ).sort((a, b) => {
      const ia = SUBJECT_PRIORITY.indexOf(a)
      const ib = SUBJECT_PRIORITY.indexOf(b)
      if (ia !== -1 && ib !== -1) return ia - ib
      if (ia !== -1) return -1
      if (ib !== -1) return 1
      return a.localeCompare(b)
    })
    const totalLoadedMarks =
      Math.round(generatedQuestions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0) * 100) / 100

    return (
      <div
        id="inline-loaded-paper"
        className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden"
      >
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h4 className="text-xs sm:text-sm font-bold text-[#324158]">
              Question Paper Ready: {examTitle || activeShiftOption?.label} ({generatedQuestions.length} Questions · {totalLoadedMarks} Marks)
            </h4>
            {subtitle && <p className="text-[11px] text-slate-500">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={() => {
              setCurrentStep(3)
              window.scrollTo({ top: 0, behavior: "smooth" })
            }}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#26354B] hover:bg-[#1a2637] text-white text-xs font-semibold cursor-pointer shrink-0"
          >
            <span>Use This Paper &amp; Continue</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-4 space-y-3 max-h-[480px] overflow-y-auto">
          {generatedQuestions.map((q, qIdx) => (
            <div
              key={q.id}
              className="rounded-xl border border-slate-200/80 p-3.5 bg-slate-50/40 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                  <span className="px-2 py-0.5 rounded bg-[#26354B] text-white">
                    Q{qIdx + 1}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#eaf0f8] text-[#324158]">
                    {q.subject}
                  </span>
                  {q.chapter && (
                    <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                      {q.chapter}
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-semibold text-slate-500">
                  +{q.marks} / -{q.negativeMark || 0}
                </span>
              </div>

              <div className="text-xs text-slate-800">
                <MathRenderer content={q.questionText} />
              </div>

              {q.questionImage && (
                <div className="max-w-xs">
                  <QuestionDiagram src={q.questionImage} alt={`Q${qIdx + 1} Diagram`} />
                </div>
              )}

              {Array.isArray(q.options) && q.options.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                  {q.options.map((opt, oi) => {
                    const isAns = Array.isArray(q.correctAnswer)
                      ? q.correctAnswer.includes(opt)
                      : q.correctAnswer === opt
                    return (
                      <div
                        key={oi}
                        className={`px-2.5 py-1.5 rounded-lg border space-y-1.5 ${
                          isAns
                            ? "bg-[#eaf0f8] border-[#26354B]/40 text-[#26354B] font-semibold"
                            : "bg-white border-slate-200 text-slate-700"
                        }`}
                      >
                        <MathRenderer content={opt} />
                        {q.optionImages?.[oi] && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={q.optionImages[oi]}
                            alt={`Option ${oi + 1}`}
                            loading="lazy"
                            className="max-h-28 max-w-full rounded border border-slate-200 bg-white p-1 object-contain"
                          />
                        )}
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="text-[11px] font-bold text-[#26354B] bg-[#eaf0f8] border border-slate-300 rounded-lg px-2.5 py-1 inline-block">
                  Numerical Answer:{" "}
                  {Array.isArray(q.correctAnswer) ? q.correctAnswer.join(", ") : q.correctAnswer}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] pt-6 sm:pt-8 pb-28 sm:pb-32">
      <div className="mx-auto max-w-[1400px] px-3 sm:px-8 lg:px-10">
        {/* ─── Breadcrumbs ─── */}
        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 mb-2">
          <Link href={isStudent ? "/student" : "/admin/exams"} className="hover:text-slate-900 transition-colors">
            {isStudent ? "Dashboard" : "Exams"}
          </Link>
          <span>/</span>
          <span className="text-slate-900 font-semibold">Entrance Exam</span>
        </div>

        {/* ─── Studio Title & Badges Header ─── */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-5">
          <div>
            <h1 className="text-lg sm:text-xl font-medium tracking-tight text-slate-900">
              Entrance Exam Section
            </h1>
            <p className="sm:hidden text-xs text-slate-500 mt-0.5">
              Step {currentStep} of {STEPS.length}: {STEPS.find((s) => s.step === currentStep)?.label}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isStudent && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 sm:py-1.5 rounded-full bg-[#324158] text-white text-[11px] sm:text-xs font-semibold shadow-2xs">
                <Sparkles className="w-3.5 h-3.5 text-white" />
                <span>
                  Practice Quota: {Math.max(0, maxExams - examCount)}/{maxExams} remaining
                </span>
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[11px] sm:text-xs font-medium">
              <Layers className="w-3.5 h-3.5 text-slate-600" />
              <span>Zero Repetition</span>
            </span>
          </div>
        </div>

        {editingExamId && (
          <div className="mb-4 px-4 py-2.5 rounded-xl bg-[#eaf0f8] border border-[#324158]/20 text-[#324158] text-xs flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#324158] animate-pulse" />
              <span>
                <strong>Editing Mode:</strong> Updating existing exam <strong>&quot;{examTitle}&quot;</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingExamId(null)
                setHasRegeneratedQuestions(false)
                activeEditRegenBatchRef.current = null
                router.push(isStudent ? "/student/entrance-exam" : "/admin/ai-generator")
              }}
              className="text-[#324158] hover:text-[#1E293B] font-semibold underline cursor-pointer text-xs"
            >
              Cancel Edit
            </button>
          </div>
        )}

        <div className="space-y-6">
        {/* Error Notification */}
        {errorMsg && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm flex items-center justify-between shadow-xs">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
              <span className="font-medium">{errorMsg}</span>
            </div>
            <button
              onClick={() => setErrorMsg(null)}
              className="text-red-500 hover:text-red-800 font-medium p-1 cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* ─── 6-Step Flow Stepper ─── */}
        <FlowStepper
          steps={STEPS}
          currentStep={currentStep}
          canClickStep={(step) =>
            !isGenerating && (step <= currentStep || (generatedQuestions.length > 0 && step <= 6))
          }
          onStepClick={(step) => {
            setCurrentStep(step)
            window.scrollTo({ top: 0, behavior: "smooth" })
          }}
        />

          {/* ─── STEP 1: EXAM DETAILS ─── */}
          {currentStep === 1 && (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-7 pb-8 shadow-xs relative z-20">
              <div className="mb-6">
                <h2 className="text-base sm:text-lg font-medium tracking-tight text-slate-900">
                  Choose Exam, Class and Subjects
                </h2>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
                {/* Column 1: Exam */}
                <div className={`lg:col-span-3 lg:pr-6 relative ${examDropdownOpen ? "z-50" : "z-20"}`}>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1.5">
                    Exam
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setExamDropdownOpen(!examDropdownOpen)
                      setSubjectDropdownOpen(false)
                    }}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-white hover:border-slate-300 flex items-center justify-between text-xs font-normal text-slate-800 transition-colors shadow-2xs focus:outline-none focus:ring-2 focus:ring-slate-900/10 cursor-pointer"
                  >
                    <span>{currentExamMeta.title}</span>
                    <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform duration-200 ${examDropdownOpen ? "rotate-180" : ""}`} />
                  </button>

                  {examDropdownOpen && (
                    <>
                      <div className="fixed inset-0 z-40 bg-transparent" onClick={() => setExamDropdownOpen(false)} />
                      <div className="absolute top-[calc(100%+6px)] left-0 right-0 z-50 bg-white rounded-xl border border-slate-200 shadow-xl p-1.5 animate-in fade-in-50 zoom-in-95">
                        {availableExamTargets.map((exam) => (
                          <button
                            key={exam.id}
                            type="button"
                            onClick={() => handleExamChange(exam.id)}
                            className={`w-full px-3 py-2 rounded-lg text-left text-xs sm:text-sm font-normal flex items-center justify-between transition-colors cursor-pointer ${
                              selectedExam === exam.id
                                ? "bg-slate-100 text-[#324158] font-medium"
                                : "text-slate-700 hover:bg-slate-50"
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <span>{exam.title}</span>
                              <span className="text-[10px] text-slate-400 font-normal px-1.5 py-0.5 bg-slate-50 rounded border border-slate-100">
                                {exam.badge}
                              </span>
                            </div>
                            {selectedExam === exam.id && <Check className="w-3.5 h-3.5 text-[#324158] shrink-0" />}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                {/* Column 2: Class / Standard */}
                <div className="lg:col-span-4 lg:px-6 pt-5 lg:pt-0 relative z-10">
                  <label className="block text-[11px] font-medium text-slate-500 mb-1.5">
                    Class / Standard
                  </label>
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    {[
                      { id: "11", label: "Class 11th" },
                      { id: "12", label: "Class 12th" },
                      { id: "both", label: "11th + 12th" },
                    ].map((cls) => {
                      const isSelected = selectedGrade === cls.id
                      return (
                        <button
                          key={cls.id}
                          type="button"
                          onClick={() => handleGradeChange(cls.id as any)}
                          className={`flex-1 h-11 px-2 sm:px-3 rounded-xl text-[11px] sm:text-xs font-medium transition-all duration-150 cursor-pointer ${
                            isSelected
                              ? "border-2 border-slate-900 bg-white text-slate-900 shadow-xs"
                              : "border border-slate-200 bg-slate-50/60 hover:bg-slate-100/80 text-slate-600"
                          }`}
                        >
                          {cls.label}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Column 3: Subjects */}
                <div className={`lg:col-span-5 lg:pl-6 pt-5 lg:pt-0 relative ${subjectDropdownOpen ? "z-50" : "z-20"}`}>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1.5">
                    Subjects
                  </label>
                  <div
                    onClick={() => {
                      setSubjectDropdownOpen(!subjectDropdownOpen)
                      setExamDropdownOpen(false)
                    }}
                    className="w-full min-h-[48px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-slate-300 flex items-center justify-between gap-2 transition-colors cursor-pointer shadow-2xs"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      {selectedSubjects.map((sub) => (
                        <span
                          key={sub}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#eaf0f8] text-[#324158] text-xs font-normal border border-[#324158]/20"
                        >
                          <span>{sub}</span>
                          <span
                            onClick={(e) => handleRemoveSubject(e, sub)}
                            className="hover:bg-[#dce6f5] rounded-sm p-0.5 text-[#324158] cursor-pointer transition-colors"
                          >
                            <X className="w-3 h-3" />
                          </span>
                        </span>
                      ))}
                    </div>
                    <ChevronDown className={`w-4 h-4 text-slate-400 shrink-0 ml-auto transition-transform duration-200 ${subjectDropdownOpen ? "rotate-180" : ""}`} />
                  </div>

                  {subjectDropdownOpen && (
                    <>
                      <div className="fixed inset-0 z-40 bg-transparent" onClick={() => setSubjectDropdownOpen(false)} />
                      <div className="absolute top-[calc(100%+6px)] left-0 right-0 z-50 bg-white rounded-xl border border-slate-200 shadow-xl p-1.5 animate-in fade-in-50 zoom-in-95">
                        <p className="px-3 py-1 text-[10px] font-medium text-slate-400 uppercase tracking-wider">
                          Select subjects
                        </p>
                        {availableSubjects.map((sub) => {
                          const isChecked = selectedSubjects.includes(sub)
                          return (
                            <button
                              key={sub}
                              type="button"
                              onClick={() => handleToggleSubject(sub)}
                              className="w-full px-3 py-1.5 text-left text-xs font-normal text-slate-700 hover:bg-slate-50 rounded-lg flex items-center justify-between transition-colors cursor-pointer"
                            >
                              <span>{sub}</span>
                              <span className={`w-3.5 h-3.5 rounded border flex items-center justify-center ${
                                isChecked ? "bg-[#1E293B] border-[#1E293B] text-white" : "border-slate-300 bg-white"
                              }`}>
                                {isChecked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ─── STEP 2: CONTENT & BLUEPRINT (MATCHING SCREENSHOT + CHAPTERS) ─── */}
          {currentStep === 2 && (
            <div className="space-y-5">
              {/* Top Context Bar + Recommended Pattern Action */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200/80 px-4 py-3.5 sm:px-5 shadow-2xs">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <span className="px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200/80 font-semibold text-slate-800">
                    {currentExamMeta.title}
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-slate-50 border border-slate-200/80">
                    Class:{" "}
                    <b className="text-slate-800">
                      {selectedGrade === "both" ? "11th + 12th" : selectedGrade === "11" ? "Class 11th" : "Class 12th"}
                    </b>
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-slate-50 border border-slate-200/80">
                    Subjects: <b className="text-slate-800">{selectedSubjects.join(", ")}</b>
                  </span>
                  <button
                    type="button"
                    onClick={() => setCurrentStep(1)}
                    title="Edit Exam, Class or Subjects"
                    className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={applyExamRecommendedPreset}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 transition-colors cursor-pointer shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#324158]" />
                  <span>Use Recommended {currentExamMeta.title} Pattern</span>
                </button>
              </div>

              {/* ─── Top Mode Toggle Cards (2 Modes: PYQ & Question Bank, Create with AI) ─── */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {(
                  [
                    {
                      id: "bank",
                      title: "PYQ & Question Bank",
                      icon:
                        isGenerating && generationMode === "bank" ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <BookOpen className="w-3.5 h-3.5" />
                        ),
                      disabled: isGenerating,
                    },
                    {
                      id: "manual",
                      title: "Create with AI",
                      icon: <Edit3 className="w-3.5 h-3.5" />,
                      disabled: false,
                    },
                  ] as const
                ).map((modeCard) => {
                  const isActive = generationMode === modeCard.id
                  return (
                    <button
                      key={modeCard.id}
                      type="button"
                      disabled={modeCard.disabled}
                      onClick={() => handleModeSwitch(modeCard.id)}
                      className={`w-full text-left px-3.5 py-2.5 rounded-xl border transition-all flex items-center justify-between gap-2.5 cursor-pointer disabled:opacity-75 disabled:cursor-wait ${
                        isActive
                          ? "bg-white border-[#26354B] ring-1 ring-[#26354B] shadow-2xs"
                          : "bg-slate-50/70 border-slate-200/90 hover:bg-white hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                            isActive
                              ? "bg-[#26354B] text-white"
                              : "bg-white border border-slate-200/80 text-slate-500"
                          }`}
                        >
                          {modeCard.icon}
                        </div>
                        <div
                          className={`text-xs sm:text-[13px] font-semibold leading-tight truncate ${
                            isActive ? "text-slate-900" : "text-slate-700"
                          }`}
                        >
                          {modeCard.title}
                        </div>
                      </div>

                      <span
                        className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                          isActive
                            ? "bg-[#26354B] text-white"
                            : "border border-slate-300 bg-white"
                        }`}
                      >
                        {isActive && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                      </span>
                    </button>
                  )
                })}
              </div>

              {generationMode === "bank" && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-slate-200/80">
                    <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-white border border-slate-200 p-1 shadow-2xs">
                      <button
                        type="button"
                        onClick={() => setBankSubMode("shift_paper")}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                          bankSubMode === "shift_paper"
                            ? "bg-[#26354B] text-white shadow-2xs"
                            : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                        }`}
                      >
                        Full Question Paper
                      </button>
                      <button
                        type="button"
                        onClick={() => setBankSubMode("chapter_wise")}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                          bankSubMode === "chapter_wise"
                            ? "bg-[#26354B] text-white shadow-2xs"
                            : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                        }`}
                      >
                        Chapter-Wise Bank
                      </button>
                    </div>

                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-600">
                      <BookOpen className="w-3.5 h-3.5 text-[#26354B]" />
                      <span>Official Question Bank · Zero AI</span>
                    </span>
                  </div>

                  {bankSubMode === "shift_paper" ? (
                    <div className="space-y-4">
                      {/* Steps 1 & 2: Exam & PYQ Year Selection */}
                      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-4 shadow-2xs">
                        {/* 1. Select Exam */}
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="w-5 h-5 rounded-full bg-[#26354B] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                                1
                              </span>
                              <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                                Select Exam
                              </h4>
                            </div>
                            <span className="text-[11px] text-slate-500 font-medium">
                              {EXAM_TARGETS.find((e) => e.id === selectedExam)?.title || selectedExam}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                            {availableExamTargets.map((ex) => {
                              const active = selectedExam === ex.id
                              const cnt = bankAvailability.examShiftCounts[ex.id] || 0
                              return (
                                <button
                                  key={ex.id}
                                  type="button"
                                  disabled={isGenerating}
                                  onClick={() => handleExamChange(ex.id)}
                                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-60 ${
                                    active
                                      ? "bg-[#26354B] text-white border-[#26354B] shadow-xs"
                                      : "bg-slate-50/70 text-slate-800 border-slate-200 hover:bg-white hover:border-[#26354B]/60"
                                  }`}
                                >
                                  <span className="text-xs font-semibold truncate">{ex.title}</span>
                                  <span
                                    className={`text-[11px] font-semibold tabular-nums shrink-0 ${
                                      active
                                        ? "text-slate-200"
                                        : cnt > 0
                                          ? "text-[#26354B]"
                                          : "text-slate-400"
                                    }`}
                                  >
                                    {cnt}
                                  </span>
                                </button>
                              )
                            })}
                          </div>
                        </div>

                        {/* 2. Select PYQ Year (2015–2026) — Auto-loads directly when 1 official paper exists */}
                        <div className="pt-3.5 border-t border-slate-100 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="w-5 h-5 rounded-full bg-[#26354B] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                                2
                              </span>
                              <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                                Select Year
                              </h4>
                            </div>
                            <span className="text-[11px] text-slate-500 font-medium tabular-nums">
                              2015–2026 · {filteredShiftChoices.length}{" "}
                              {filteredShiftChoices.length === 1 ? "paper" : "papers"} in{" "}
                              {selectedBankShiftYear}
                            </span>
                          </div>

                          <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-1.5">
                            {shiftYearChoices.map((yr) => {
                              const active = selectedBankShiftYear === yr
                              const yearPapers = bankAvailability.shiftOptions.filter(
                                (s) => String(s.year) === yr
                              )
                              const papersInYr = yearPapers.length
                              const selectedInYr = yearPapers.filter((s) =>
                                selectedBankShiftIds.includes(s.id)
                              ).length
                              return (
                                <button
                                  key={yr}
                                  type="button"
                                  disabled={isGenerating}
                                  onClick={() => setSelectedBankShiftYear(yr)}
                                  title={
                                    selectedInYr > 0
                                      ? `${selectedInYr} paper(s) selected in ${yr}`
                                      : `${papersInYr} paper(s) available in ${yr}`
                                  }
                                  className={`relative h-9 px-2 rounded-lg border text-xs transition-all cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5 tabular-nums ${
                                    active
                                      ? "bg-[#26354B] text-white border-[#26354B] font-bold shadow-2xs"
                                      : selectedInYr > 0
                                        ? "bg-[#eaf0f8] text-[#26354B] border-[#26354B] font-bold"
                                        : papersInYr > 0
                                          ? "bg-white text-slate-800 border-slate-200 font-semibold hover:border-[#26354B]"
                                          : "bg-slate-50/60 text-slate-400 border-slate-200/70 font-medium hover:text-slate-600 hover:border-slate-300"
                                  }`}
                                >
                                  <span>{yr}</span>
                                  {papersInYr > 0 && (
                                    <span
                                      className={`text-[10px] font-semibold px-1.5 py-0.2 rounded ${
                                        active
                                          ? "bg-white/20 text-white"
                                          : selectedInYr > 0
                                            ? "bg-[#26354B] text-white"
                                            : "bg-[#eaf0f8] text-[#26354B]"
                                      }`}
                                    >
                                      {selectedInYr > 0 ? `${selectedInYr}/${papersInYr}` : papersInYr}
                                    </span>
                                  )}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      </div>

                      {/* Step 3: Official Paper / Shift Cards ({selectedBankShiftYear}) — Multi-Select */}
                      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3 shadow-2xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="w-5 h-5 rounded-full bg-[#26354B] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                              3
                            </span>
                            <div>
                              <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                                Official Paper &amp; Shift ({selectedBankShiftYear})
                              </h4>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {filteredShiftChoices.length > 0 && (
                              <span className="px-2.5 py-1 rounded-lg bg-[#eaf0f8] border border-slate-200 text-[11px] font-semibold text-[#26354B] tabular-nums">
                                {filteredShiftChoices.length}{" "}
                                {filteredShiftChoices.length === 1 ? "Paper" : "Papers"} Available
                              </span>
                            )}
                            {filteredShiftChoices.length > 1 && (
                              <button
                                type="button"
                                disabled={isGenerating}
                                onClick={handleToggleSelectAllYearShifts}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-[#26354B] cursor-pointer disabled:opacity-50"
                              >
                                {filteredShiftChoices.every((s) => selectedBankShiftIds.includes(s.id))
                                  ? `Unselect ${selectedBankShiftYear}`
                                  : `Select All (${selectedBankShiftYear})`}
                              </button>
                            )}
                            {selectedShiftObjects.length > 0 && (
                              <button
                                type="button"
                                disabled={isGenerating}
                                onClick={handleClearSelectedShifts}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-500 hover:text-[#26354B] cursor-pointer disabled:opacity-50"
                              >
                                Clear ({selectedShiftObjects.length})
                              </button>
                            )}
                          </div>
                        </div>

                        {filteredShiftChoices.length > 0 ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                            {filteredShiftChoices.map((sh) => {
                              const isSelected = selectedBankShiftIds.includes(sh.id)
                              const isLoadedHere =
                                loadedShiftIds.includes(sh.id) && generatedQuestions.length > 0
                              const maxCount = getShiftMaxCount(sh)
                              return (
                                <button
                                  key={sh.id}
                                  type="button"
                                  disabled={isGenerating}
                                  onClick={() => toggleSelectShiftPaper(sh)}
                                  className={`group text-left rounded-xl border p-3.5 transition-all cursor-pointer disabled:opacity-60 flex flex-col justify-between gap-2 ${
                                    isSelected
                                      ? "bg-[#26354B] text-white border-[#26354B] ring-2 ring-[#26354B]/20 shadow-sm"
                                      : "bg-white border-slate-200 hover:border-[#26354B] hover:shadow-2xs"
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-start gap-2.5 min-w-0">
                                      <span
                                        className={`mt-0.5 w-5 h-5 rounded-md border-[1.5px] flex items-center justify-center shrink-0 transition-colors ${
                                          isSelected
                                            ? "bg-white border-white shadow-2xs"
                                            : "bg-white border-slate-300 group-hover:border-[#26354B]"
                                        }`}
                                        style={isSelected ? { color: "#26354B" } : undefined}
                                      >
                                        {isSelected && (
                                          <Check
                                            className="w-3.5 h-3.5"
                                            strokeWidth={3}
                                            color="#26354B"
                                            style={{ color: "#26354B", stroke: "#26354B" }}
                                          />
                                        )}
                                      </span>
                                      <span className="text-xs font-bold leading-snug line-clamp-2">
                                        {sh.label}
                                      </span>
                                    </div>
                                    <span
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 tabular-nums ${
                                        isSelected
                                          ? "bg-white/20 text-white"
                                          : "bg-[#eaf0f8] text-[#26354B]"
                                      }`}
                                    >
                                      {maxCount} Q
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-2 text-[11px] pl-7">
                                    <span
                                      className={`truncate ${
                                        isSelected ? "text-slate-200" : "text-slate-500"
                                      }`}
                                    >
                                      {sh.subjects.join(" · ")}
                                    </span>
                                    <span
                                      className={`shrink-0 font-semibold ${
                                        isSelected
                                          ? "text-white bg-white/15 px-2 py-0.5 rounded-full inline-flex items-center gap-1 text-[10px]"
                                          : "text-[#26354B] opacity-0 group-hover:opacity-100 transition-opacity"
                                      }`}
                                    >
                                      {isLoadedHere ? (
                                        <>
                                          <Check className="w-3 h-3 stroke-[3]" /> Loaded
                                        </>
                                      ) : isSelected ? (
                                        <>
                                          <Check className="w-3 h-3 stroke-[3]" /> Selected
                                        </>
                                      ) : (
                                        "Select"
                                      )}
                                    </span>
                                  </div>
                                </button>
                              )
                            })}
                          </div>
                        ) : bankAvailability.loading ? (
                          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 flex items-center gap-2.5 text-xs font-medium text-slate-600">
                            <Loader2 className="w-4 h-4 animate-spin text-[#26354B]" />
                            <span>
                              Checking uploaded papers for{" "}
                              {EXAM_TARGETS.find((e) => e.id === selectedExam)?.title ||
                                selectedExam}
                              ...
                            </span>
                          </div>
                        ) : (
                          <div className="rounded-xl border border-[#324158]/20 bg-[#eaf0f8] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <p className="text-xs text-[#324158] leading-relaxed">
                              No PYQ paper uploaded yet for{" "}
                              <span className="font-bold">
                                {EXAM_TARGETS.find((e) => e.id === selectedExam)?.title ||
                                  selectedExam}{" "}
                                {selectedBankShiftYear}
                              </span>
                              . Try another year or switch to Chapter-Wise Bank.
                            </p>
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => setBankSubMode("chapter_wise")}
                                className="px-3 py-1.5 rounded-lg bg-[#26354B] hover:bg-[#1a2637] text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Chapter-Wise Bank
                              </button>
                              <button
                                type="button"
                                onClick={() => setGenerationMode("manual")}
                                className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-[#26354B] border border-slate-300 text-[11px] font-semibold cursor-pointer"
                              >
                                Create with AI
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Step 4: Single Unified Subject Table Across All Selected Papers */}
                      {selectedShiftObjects.length > 0 && (
                        <div
                          id="shift-subject-counts-panel"
                          className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 space-y-3.5 shadow-2xs scroll-mt-6 scroll-mb-28"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2">
                              <span className="w-6 h-6 rounded-full bg-[#26354B] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                                4
                              </span>
                              <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                                Set How Many Questions per Subject
                              </h4>
                            </div>

                            <span className="px-2.5 py-1 rounded-lg bg-[#eaf0f8] border border-slate-200 text-[11px] font-bold text-[#26354B] tabular-nums">
                              Total: {totalPlannedShiftQuestions} Q · {totalPlannedShiftMarks} Marks
                            </span>
                          </div>

                          {/* Compact Selected Paper Chips */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            {selectedShiftObjects.map((sh) => (
                              <span
                                key={sh.id}
                                className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg bg-[#eaf0f8] border border-[#324158]/20 text-[11px] font-semibold text-[#324158]"
                              >
                                <span className="tabular-nums font-bold">{sh.year}</span>
                                <span className="text-slate-400">·</span>
                                <span className="max-w-[240px] truncate">{sh.label}</span>
                                <button
                                  type="button"
                                  disabled={isGenerating}
                                  onClick={() => toggleSelectShiftPaper(sh)}
                                  title="Remove paper"
                                  className="p-0.5 rounded hover:bg-white text-slate-500 hover:text-rose-600 cursor-pointer disabled:opacity-50"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>

                          {/* Single Combined Table (matches Chapter-Wise Bank UI) */}
                          <div className="rounded-xl border border-slate-200/80 overflow-hidden bg-white">
                            <div className="hidden sm:grid grid-cols-12 gap-3 px-4 py-2.5 bg-slate-50 border-b border-slate-200/80 text-[11px] font-bold text-slate-700">
                              <span className="col-span-5">Subject</span>
                              <span className="col-span-3 text-center">Questions Count</span>
                              <span className="col-span-2 text-center">Marks / Q</span>
                              <span className="col-span-2 text-center">Total Marks</span>
                            </div>

                            <div className="divide-y divide-slate-100 bg-white">
                              {combinedShiftSubjectMaxRows.map(({ subject, max }) => {
                                const chosenCount = getEffectiveCombinedSubjectCount(subject, max)
                                const countVal =
                                  combinedShiftSubjectDrafts[subject] !== undefined
                                    ? combinedShiftSubjectDrafts[subject]
                                    : String(chosenCount)
                                const mpq = getShiftSubMarksPerQ(subject)
                                const mpqVal =
                                  shiftMarksPerSubDrafts[subject] !== undefined
                                    ? shiftMarksPerSubDrafts[subject]
                                    : String(mpq)
                                const rowMarks = Math.round(chosenCount * mpq * 100) / 100

                                return (
                                  <div
                                    key={subject}
                                    className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 px-4 py-2.5 items-center"
                                  >
                                    <div className="sm:col-span-5 flex flex-wrap items-center gap-2">
                                      <span className="text-xs sm:text-sm font-bold text-slate-800">
                                        {subject}
                                      </span>
                                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-50 text-slate-600 border border-slate-200 tabular-nums">
                                        {selectedShiftObjects.length > 1
                                          ? `Max ${max} Q (${selectedShiftObjects.length} papers)`
                                          : `Max ${max} Q`}
                                      </span>
                                    </div>

                                    <div className="sm:col-span-3 flex items-center justify-between sm:justify-center gap-2">
                                      <span className="sm:hidden text-[11px] font-semibold text-slate-500">
                                        Questions:
                                      </span>
                                      <input
                                        type="number"
                                        min={0}
                                        max={max}
                                        value={countVal}
                                        disabled={isGenerating}
                                        onFocus={(e) => e.target.select()}
                                        aria-label={`${subject} questions count`}
                                        onChange={(e) => {
                                          setHasReviewedShiftSubjectCounts(true)
                                          const raw = e.target.value
                                          setCombinedShiftSubjectDrafts((prev) => ({
                                            ...prev,
                                            [subject]: raw,
                                          }))
                                          const parsed = Math.round(Number(raw))
                                          if (
                                            raw.trim() !== "" &&
                                            Number.isFinite(parsed) &&
                                            parsed >= 0
                                          ) {
                                            setCombinedShiftSubjectCounts((prev) => ({
                                              ...prev,
                                              [subject]: Math.min(max, parsed),
                                            }))
                                          }
                                        }}
                                        onBlur={() => {
                                          const resolved = getEffectiveCombinedSubjectCount(
                                            subject,
                                            max
                                          )
                                          setCombinedShiftSubjectCounts((prev) => ({
                                            ...prev,
                                            [subject]: resolved,
                                          }))
                                          setCombinedShiftSubjectDrafts((prev) => {
                                            const next = { ...prev }
                                            delete next[subject]
                                            return next
                                          })
                                        }}
                                        className="w-24 h-9 px-2 text-center rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-bold text-slate-800 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#26354B]/15 focus:border-[#26354B]"
                                      />
                                    </div>

                                    <div className="sm:col-span-2 flex items-center justify-between sm:justify-center gap-2">
                                      <span className="sm:hidden text-[11px] font-semibold text-slate-500">
                                        Marks/Q:
                                      </span>
                                      <input
                                        type="number"
                                        min={0.5}
                                        max={100}
                                        step="any"
                                        value={mpqVal}
                                        disabled={isGenerating}
                                        onFocus={(e) => e.target.select()}
                                        aria-label={`${subject} marks per question`}
                                        onChange={(e) => {
                                          setHasReviewedShiftSubjectCounts(true)
                                          const raw = e.target.value
                                          setShiftMarksPerSubDrafts((prev) => ({
                                            ...prev,
                                            [subject]: raw,
                                          }))
                                          const parsed = Number(raw)
                                          if (
                                            raw.trim() !== "" &&
                                            Number.isFinite(parsed) &&
                                            parsed > 0
                                          ) {
                                            setSubjectDist((prev) => {
                                              const curr = prev[subject] || {
                                                questions: 0,
                                                marksPerQuestion: parsed,
                                                marks: 0,
                                              }
                                              return {
                                                ...prev,
                                                [subject]: {
                                                  ...curr,
                                                  marksPerQuestion: parsed,
                                                  marks:
                                                    Math.round(curr.questions * parsed * 100) / 100,
                                                },
                                              }
                                            })
                                          }
                                        }}
                                        onBlur={() => {
                                          setShiftMarksPerSubDrafts((prev) => {
                                            const next = { ...prev }
                                            delete next[subject]
                                            return next
                                          })
                                        }}
                                        className="w-20 h-9 px-2 text-center rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-800 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#26354B]/15 focus:border-[#26354B]"
                                      />
                                    </div>

                                    <div className="sm:col-span-2 flex items-center justify-between sm:justify-center gap-2">
                                      <span className="sm:hidden text-[11px] font-semibold text-slate-500">
                                        Total Marks:
                                      </span>
                                      <span className="px-3 py-1 rounded-lg bg-slate-100 text-xs sm:text-sm font-bold text-slate-800 tabular-nums">
                                        {rowMarks}
                                      </span>
                                    </div>
                                  </div>
                                )
                              })}
                            </div>
                          </div>

                          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2.5">
                            <div className="text-xs text-slate-600">
                              Total selected:{" "}
                              <span className="font-bold text-[#26354B] tabular-nums">
                                {totalPlannedShiftQuestions} Q
                              </span>{" "}
                              ·{" "}
                              <span className="font-bold text-[#26354B] tabular-nums">
                                {totalPlannedShiftMarks} Marks
                              </span>{" "}
                              from{" "}
                              <span className="font-bold text-[#26354B] tabular-nums">
                                {selectedShiftObjects.length}
                              </span>{" "}
                              {selectedShiftObjects.length === 1 ? "paper" : "papers"}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Loading state indicator when fetching paper(s) */}
                      {isGenerating && (
                        <div className="rounded-xl border border-slate-300 bg-white p-4 flex items-center gap-3 text-xs font-semibold text-[#26354B]">
                          <Loader2 className="w-4 h-4 animate-spin text-[#26354B] shrink-0" />
                          <span>
                            Loading {totalPlannedShiftQuestions} question(s) from{" "}
                            {selectedShiftObjects.length}{" "}
                            {selectedShiftObjects.length === 1 ? "paper" : "papers"} directly from
                            Question Bank (Zero AI)...
                          </span>
                        </div>
                      )}
                    </div>
                  ) : (
                    /* Sub-Mode 2: Simple 3-Step Chapter-Wise Questions (From Super Admin Question Bank, Zero AI) */
                    <div className="space-y-4">
                      {/* STEP 1: Select Chapters for Each Subject */}
                      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="w-6 h-6 rounded-full bg-[#26354B] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                              1
                            </span>
                            <div>
                              <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                                Select Chapters for Each Subject
                              </h4>
                            </div>
                          </div>
                          <span className="px-2.5 py-1 rounded-lg bg-[#eaf0f8] border border-slate-300 text-[11px] font-bold text-[#26354B]">
                            {selectedChapters.length > 0
                              ? `${selectedChapters.length} Chapter(s) Selected`
                              : "All Chapters Mode"}
                          </span>
                        </div>

                        {/* Subject Switcher Tabs */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          {selectedSubjects.map((sub) => {
                            const counts = subjectChapterCounts[sub] || { selected: 0, total: 0 }
                            const isActive = activeSubjectTab === sub
                            return (
                              <button
                                key={sub}
                                type="button"
                                onClick={() => {
                                  setActiveSubjectTab(sub)
                                  setSelectedSubject(sub)
                                }}
                                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-all ${
                                  isActive
                                    ? "bg-[#26354B] text-white border-[#26354B] shadow-2xs"
                                    : "bg-slate-50 text-slate-700 border-slate-200 hover:border-[#26354B]"
                                }`}
                              >
                                <span>{sub}</span>
                                <span
                                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                                    isActive
                                      ? "bg-white/20 text-white"
                                      : counts.selected > 0
                                        ? "bg-[#eaf0f8] text-[#26354B]"
                                        : "bg-slate-200/80 text-slate-600"
                                  }`}
                                >
                                  {counts.selected}/{counts.total}
                                </span>
                              </button>
                            )
                          })}
                        </div>

                        {/* Grade Chips + Chapter Search + Bulk Select */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {[
                              { id: "all", label: `All (${currentSubjectChapters.length})` },
                              { id: "11", label: `Class 11 (${class11Chapters.length})` },
                              { id: "12", label: `Class 12 (${class12Chapters.length})` },
                            ].map((cf) => (
                              <button
                                key={cf.id}
                                type="button"
                                onClick={() => setClassFilter(cf.id as any)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                                  classFilter === cf.id
                                    ? "bg-[#eaf0f8] text-[#324158] border border-[#324158]/20 font-bold"
                                    : "bg-white border border-slate-200 text-slate-600 hover:border-slate-300"
                                }`}
                              >
                                {cf.label}
                              </button>
                            ))}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <div className="relative flex-1 sm:w-52">
                              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                type="text"
                                value={chapterSearch}
                                onChange={(e) => setChapterSearch(e.target.value)}
                                placeholder={`Search ${activeSubjectTab} chapters...`}
                                className="w-full h-8 pl-8 pr-7 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#26354B]/15"
                              />
                              {chapterSearch && (
                                <button
                                  type="button"
                                  onClick={() => setChapterSearch("")}
                                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={handleSelectAllChapters}
                              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer shrink-0"
                            >
                              Select All
                            </button>
                            <button
                              type="button"
                              onClick={handleDeselectSubjectChapters}
                              className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-500 hover:text-slate-700 cursor-pointer shrink-0"
                            >
                              Clear
                            </button>
                          </div>
                        </div>

                        {/* Class 11 & Class 12 Clean Chapter Checkboxes */}
                        <div className="space-y-2.5">
                          {(classFilter === "all" || classFilter === "11") && filteredClass11Chapters.length > 0 && (
                            <div className="rounded-xl border border-slate-200/80 overflow-hidden">
                              <div className="px-3.5 py-2.5 bg-slate-50/80 flex items-center justify-between">
                                <div className="flex items-center gap-2.5">
                                  <button
                                    type="button"
                                    onClick={() => setExpandedClasses((prev) => ({ ...prev, "11": !prev["11"] }))}
                                    className="text-slate-500 hover:text-slate-800 cursor-pointer"
                                  >
                                    <ChevronDown
                                      className={`w-4 h-4 transition-transform ${
                                        expandedClasses["11"] || chapterSearch.trim() ? "rotate-180" : ""
                                      }`}
                                    />
                                  </button>
                                  <label className="flex items-center gap-2 cursor-pointer select-none">
                                    <input
                                      type="checkbox"
                                      checked={
                                        class11Chapters.length > 0 &&
                                        class11Chapters.every((c) => selectedChapters.includes(c.name))
                                      }
                                      onChange={() => toggleAllClass("11")}
                                      className="w-4 h-4 rounded text-[#26354B] border-slate-300 cursor-pointer"
                                    />
                                    <span className="font-bold text-slate-800 text-xs">
                                      Class 11 ({filteredClass11Chapters.length} chapters)
                                    </span>
                                  </label>
                                </div>
                              </div>
                              {(expandedClasses["11"] || Boolean(chapterSearch.trim())) && (
                                <div className="px-3.5 py-2.5 bg-white border-t border-slate-100 max-h-56 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-1.5">
                                  {filteredClass11Chapters.map((ch, idx) => {
                                    const isChecked = selectedChapters.includes(ch.name)
                                    const bankChCount = bankAvailability.byChapter[ch.name] || 0
                                    return (
                                      <label
                                        key={ch.id || ch.name}
                                        className={`flex items-center gap-2 text-xs p-2 rounded-lg cursor-pointer transition-colors ${
                                          isChecked ? "bg-slate-100/90 text-slate-900 font-semibold" : "text-slate-700 hover:bg-slate-50"
                                        }`}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={isChecked}
                                          onChange={() => toggleChapter(ch.name)}
                                          className="w-4 h-4 rounded text-[#26354B] border-slate-300 cursor-pointer shrink-0"
                                        />
                                        <span className="truncate">
                                          <span className="text-slate-400 mr-1">{idx + 1}.</span>
                                          {ch.name}
                                        </span>
                                        {bankChCount > 0 && (
                                          <span className="ml-auto px-1.5 py-0.2 rounded bg-[#eaf0f8] border border-slate-200 text-[10px] font-bold text-[#26354B] shrink-0">
                                            {bankChCount} Q
                                          </span>
                                        )}
                                      </label>
                                    )
                                  })}
                                </div>
                              )}
                            </div>
                          )}

                          {(classFilter === "all" || classFilter === "12") && filteredClass12Chapters.length > 0 && (
                            <div className="rounded-xl border border-slate-200/80 overflow-hidden">
                              <div className="px-3.5 py-2.5 bg-slate-50/80 flex items-center justify-between">
                                <div className="flex items-center gap-2.5">
                                  <button
                                    type="button"
                                    onClick={() => setExpandedClasses((prev) => ({ ...prev, "12": !prev["12"] }))}
                                    className="text-slate-500 hover:text-slate-800 cursor-pointer"
                                  >
                                    <ChevronDown
                                      className={`w-4 h-4 transition-transform ${
                                        expandedClasses["12"] || chapterSearch.trim() ? "rotate-180" : ""
                                      }`}
                                    />
                                  </button>
                                  <label className="flex items-center gap-2 cursor-pointer select-none">
                                    <input
                                      type="checkbox"
                                      checked={
                                        class12Chapters.length > 0 &&
                                        class12Chapters.every((c) => selectedChapters.includes(c.name))
                                      }
                                      onChange={() => toggleAllClass("12")}
                                      className="w-4 h-4 rounded text-[#26354B] border-slate-300 cursor-pointer"
                                    />
                                    <span className="font-bold text-slate-800 text-xs">
                                      Class 12 ({filteredClass12Chapters.length} chapters)
                                    </span>
                                  </label>
                                </div>
                              </div>
                              {(expandedClasses["12"] || Boolean(chapterSearch.trim())) && (
                                <div className="px-3.5 py-2.5 bg-white border-t border-slate-100 max-h-56 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-1.5">
                                  {filteredClass12Chapters.map((ch, idx) => {
                                    const isChecked = selectedChapters.includes(ch.name)
                                    const bankChCount = bankAvailability.byChapter[ch.name] || 0
                                    return (
                                      <label
                                        key={ch.id || ch.name}
                                        className={`flex items-center gap-2 text-xs p-2 rounded-lg cursor-pointer transition-colors ${
                                          isChecked ? "bg-slate-100/90 text-slate-900 font-semibold" : "text-slate-700 hover:bg-slate-50"
                                        }`}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={isChecked}
                                          onChange={() => toggleChapter(ch.name)}
                                          className="w-4 h-4 rounded text-[#26354B] border-slate-300 cursor-pointer shrink-0"
                                        />
                                        <span className="truncate">
                                          <span className="text-slate-400 mr-1">{idx + 1}.</span>
                                          {ch.name}
                                        </span>
                                        {bankChCount > 0 && (
                                          <span className="ml-auto px-1.5 py-0.2 rounded bg-[#eaf0f8] border border-slate-200 text-[10px] font-bold text-[#26354B] shrink-0">
                                            {bankChCount} Q
                                          </span>
                                        )}
                                      </label>
                                    )
                                  })}
                                </div>
                              )}
                            </div>
                          )}

                          {filteredClass11Chapters.length === 0 && filteredClass12Chapters.length === 0 && (
                            <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                              No chapters matched &ldquo;{chapterSearch}&rdquo; in {activeSubjectTab}.
                            </div>
                          )}
                        </div>
                      </div>

                      {/* STEP 2: Questions Count & Marks per Subject */}
                      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="w-6 h-6 rounded-full bg-[#26354B] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                              2
                            </span>
                            <div>
                              <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                                Set How Many Questions per Subject
                              </h4>
                            </div>
                          </div>
                          <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-xs font-bold text-slate-800">
                            Total: {totalQuestions} Q · {totalMarks} Marks
                          </span>
                        </div>

                        <div className="rounded-xl border border-slate-200/80 overflow-hidden">
                          <div className="hidden sm:grid grid-cols-12 gap-3 px-4 py-2.5 bg-slate-50 border-b border-slate-200/80 text-[11px] font-bold text-slate-700">
                            <span className="col-span-5">Subject &amp; Chapters</span>
                            <span className="col-span-3 text-center">Questions Count</span>
                            <span className="col-span-2 text-center">Marks / Q</span>
                            <span className="col-span-2 text-center">Total Marks</span>
                          </div>
                          <div className="divide-y divide-slate-100 bg-white">
                            {selectedSubjects.map((sub) => {
                              const subCfg = subjectDist[sub] || {
                                questions: 0,
                                marksPerQuestion: currentExamMeta.defaultMarksPerQuestion || 4,
                                marks: 0,
                              }
                              const counts = subjectChapterCounts[sub] || { selected: 0, total: 0 }
                              const mpq =
                                subCfg.marksPerQuestion > 0
                                  ? subCfg.marksPerQuestion
                                  : subCfg.questions > 0 && subCfg.marks > 0
                                    ? Math.max(1, Math.round(subCfg.marks / subCfg.questions))
                                    : currentExamMeta.defaultMarksPerQuestion || 4
                              return (
                                <div
                                  key={sub}
                                  className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 px-4 py-2.5 items-center"
                                >
                                  <div className="sm:col-span-5 flex flex-wrap items-center gap-2">
                                    <span className="text-xs sm:text-sm font-bold text-slate-800">{sub}</span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveSubjectTab(sub)
                                        setSelectedSubject(sub)
                                      }}
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border cursor-pointer transition-colors ${
                                        counts.selected > 0
                                          ? "bg-[#eaf0f8] text-[#26354B] border-slate-300"
                                          : "bg-slate-50 text-slate-600 border-slate-200 hover:border-[#26354B]"
                                      }`}
                                    >
                                      {counts.selected > 0 ? `${counts.selected} chapter(s)` : "All chapters"}
                                    </button>
                                  </div>

                                  <div className="sm:col-span-3 flex items-center justify-between sm:justify-center gap-2">
                                    <span className="sm:hidden text-[11px] font-semibold text-slate-500">Questions:</span>
                                    <input
                                      type="number"
                                      min={0}
                                      max={200}
                                      value={subCfg.questions}
                                      onFocus={(e) => e.target.select()}
                                      onChange={(e) => updateSubjectTotalQuestions(sub, e.target.value)}
                                      aria-label={`${sub} questions count`}
                                      className="w-24 h-9 px-2 text-center rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#26354B]/15"
                                    />
                                  </div>

                                  <div className="sm:col-span-2 flex items-center justify-between sm:justify-center gap-2">
                                    <span className="sm:hidden text-[11px] font-semibold text-slate-500">Marks/Q:</span>
                                    <input
                                      type="number"
                                      min={1}
                                      max={100}
                                      value={mpq}
                                      onFocus={(e) => e.target.select()}
                                      onChange={(e) => updateSubjectMarksPerQuestion(sub, e.target.value)}
                                      aria-label={`${sub} marks per question`}
                                      className="w-20 h-9 px-2 text-center rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#26354B]/15"
                                    />
                                  </div>

                                  <div className="sm:col-span-2 flex items-center justify-between sm:justify-center gap-2">
                                    <span className="sm:hidden text-[11px] font-semibold text-slate-500">Total Marks:</span>
                                    <span className="px-3 py-1 rounded-lg bg-slate-100 text-xs sm:text-sm font-bold text-slate-800">
                                      {subCfg.marks}
                                    </span>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        </div>

                        {/* Compact Difficulty, Negative Marking & Source Strip */}
                        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {(
                              [
                                { id: "all", label: "All (PYQ + Practice)" },
                                { id: "pyq_only", label: "PYQs Only" },
                                { id: "practice_only", label: "Practice Only" },
                              ] as const
                            ).map((tab) => (
                              <button
                                key={tab.id}
                                type="button"
                                onClick={() => setBankFilterMode(tab.id)}
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                                  bankFilterMode === tab.id
                                    ? "bg-[#26354B] text-white border-[#26354B]"
                                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                                }`}
                              >
                                {tab.label}
                              </button>
                            ))}
                          </div>

                          <div className="flex flex-wrap items-center gap-3">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-semibold text-slate-600">Difficulty:</span>
                              <select
                                value={difficulty}
                                onChange={(e) => setDifficulty(e.target.value as any)}
                                className="h-8 pl-2.5 pr-6 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-800 cursor-pointer"
                              >
                                <option value="balanced">Balanced</option>
                                <option value="easy">Easy</option>
                                <option value="medium">Medium</option>
                                <option value="hard">Hard</option>
                              </select>
                            </div>

                            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={negativeMarkingEnabled}
                                onChange={(e) => handleToggleNegativeMarking(e.target.checked)}
                                className="w-3.5 h-3.5 rounded text-[#26354B] cursor-pointer"
                              />
                              <span>Negative</span>
                            </label>
                            {negativeMarkingEnabled && (
                              <select
                                value={[0.25, 0.33, 0.5, 1, 2].includes(negativeMarkPenalty) ? negativeMarkPenalty : "custom"}
                                onChange={(e) => {
                                  if (e.target.value === "custom") {
                                    handleNegativePenaltyChange(1.5)
                                  } else {
                                    handleNegativePenaltyChange(parseFloat(e.target.value))
                                  }
                                }}
                                className="h-8 px-2 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-800 cursor-pointer"
                              >
                                <option value={0.25}>-0.25</option>
                                <option value={0.33}>-0.33</option>
                                <option value={0.5}>-0.50</option>
                                <option value={1}>-1.00</option>
                                <option value={2}>-2.00</option>
                                <option value="custom">Custom...</option>
                              </select>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* STEP 3: Load Questions from Super Admin Question Bank */}
                      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-6 h-6 rounded-full bg-[#26354B] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                              3
                            </span>
                            <div className="min-w-0">
                              <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                                Load Chapter Questions from Question Bank (Zero AI)
                              </h4>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={isGenerating || totalQuestions <= 0 || totalQuestions > 200}
                            onClick={() => void handleLoadChapterWiseQuestions()}
                            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#26354B] hover:bg-[#1a2637] text-white text-xs font-semibold shadow-xs transition-all cursor-pointer disabled:opacity-50 shrink-0"
                          >
                            {isGenerating ? (
                              <>
                                <Loader2 className="w-4 h-4 animate-spin text-slate-200" />
                                <span>Loading from Bank...</span>
                              </>
                            ) : (
                              <>
                                <Zap className="w-4 h-4 text-slate-200" />
                                <span>
                                  {generatedQuestions.length > 0
                                    ? `Reload Chapter Questions (${totalQuestions} Q)`
                                    : `Load Chapter Questions (${totalQuestions} Q)`}
                                </span>
                              </>
                            )}
                          </button>
                        </div>

                        {isGenerating && (
                          <div className="rounded-xl border border-slate-200 bg-[#eaf0f8]/70 p-3.5 flex items-center gap-3 text-xs font-semibold text-[#26354B]">
                            <Loader2 className="w-4 h-4 animate-spin text-[#26354B] shrink-0" />
                            <span>
                              Loading questions for your selected chapters directly from Super Admin Question Bank (Zero AI)...
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {generationMode === "auto" && (
                <div className="rounded-2xl border border-[#324158]/20 bg-[#eaf0f8] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                      <Sparkles className="w-4 h-4 text-[#324158] shrink-0" />
                      <span>
                        Auto Generate Test Ready ({selectedSubjects.map((s) => `${s}: ${subjectDist[s]?.questions || 0} Q`).join(" • ")})
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      {selectedChapters.length > 0
                        ? `Covering ${selectedChapters.length} chapter(s) automatically across your selected subjects.`
                        : "Covers the complete syllabus across your selected subjects automatically."}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {generatedQuestions.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setCurrentStep(3)
                          window.scrollTo({ top: 0, behavior: "smooth" })
                        }}
                        className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                      >
                        View Questions ({generatedQuestions.length})
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isGenerating}
                      onClick={() => openAutoGenerateConfirm()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#26354B] hover:bg-[#1a2637] text-white text-xs font-semibold shadow-xs transition-all cursor-pointer disabled:opacity-50"
                    >
                      {isGenerating ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                          <span>Generating...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5 text-white" />
                          <span>
                            {generatedQuestions.length > 0
                              ? `Review & Regenerate (${totalQuestions} Q)`
                              : `Review & Generate (${totalQuestions} Q)`}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {generationMode !== "bank" && (
                <>
                  {/* ─── CARD 1: SUBJECT-WISE CONFIGURATION + CLASS-WISE WEIGHTAGE ─── */}
                  <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
                  <div className="flex items-start gap-3">
                    <span className="w-7 h-7 rounded-full bg-[#26354B] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                      1
                    </span>
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-slate-900">
                        Subject-wise Configuration
                      </h3>
                    </div>
                  </div>

                  {totalQuestions > 0 &&
                  totalQuestions <= 200 &&
                  (selectedGrade !== "both" || (Number(class11Weightage) || 0) + (Number(class12Weightage) || 0) === 100) ? (
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#eaf0f8] border border-[#324158]/20 text-[#324158] text-xs font-bold">
                      Configured <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#eaf0f8] border border-[#324158]/20 text-[#324158] text-xs font-bold">
                      Check Limits
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                  {/* Left: Subject-wise Totals Table */}
                  <div className="lg:col-span-7 xl:col-span-8 rounded-xl border border-slate-200/80 bg-slate-50/50 overflow-hidden flex flex-col justify-between">
                    <div>
                      <div className="grid grid-cols-12 gap-3 px-4 py-3 text-xs font-bold text-slate-700 border-b border-slate-200/70 bg-slate-50/90">
                        <span className="col-span-4">Subject</span>
                        <span className="col-span-4 text-center">
                          Total Questions <span className="text-red-500">*</span>
                        </span>
                        <span className="col-span-4 text-center">
                          Total Marks <span className="text-red-500">*</span>
                        </span>
                      </div>

                      <div className="divide-y divide-slate-100 bg-white/80">
                        {selectedSubjects.map((sub) => {
                          const subCfg = subjectDist[sub] || { questions: 0, marksPerQuestion: 1, marks: 0 }
                          return (
                            <div key={sub} className="grid grid-cols-12 gap-3 px-4 py-2.5 items-center">
                              <span className="col-span-4 text-xs sm:text-sm font-medium text-slate-800">
                                {sub}
                              </span>
                              <div className="col-span-4 flex justify-center">
                                <input
                                  type="number"
                                  min={0}
                                  max={200}
                                  value={subCfg.questions}
                                  onFocus={(e) => e.target.select()}
                                  onChange={(e) => updateSubjectTotalQuestions(sub, e.target.value)}
                                  aria-label={`${sub} total questions`}
                                  className="w-24 sm:w-28 h-9 px-2 text-center rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-800 shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#26354B]/15"
                                />
                              </div>
                              <div className="col-span-4 flex justify-center">
                                <input
                                  type="number"
                                  min={0}
                                  max={2000}
                                  value={subCfg.marks}
                                  onFocus={(e) => e.target.select()}
                                  onChange={(e) => updateSubjectTotalMarks(sub, e.target.value)}
                                  aria-label={`${sub} total marks`}
                                  className="w-24 sm:w-28 h-9 px-2 text-center rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-800 shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#26354B]/15"
                                />
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>

                    {/* Table Footer Row */}
                    <div className="grid grid-cols-12 gap-3 px-4 py-3 bg-slate-50/90 border-t border-slate-200/70 items-center">
                      <span className="col-span-4 text-xs sm:text-sm font-bold text-slate-900">Total</span>
                      <span className="col-span-4 text-center text-sm font-bold text-slate-900">
                        {totalQuestions}
                      </span>
                      <span className="col-span-4 text-center text-sm font-bold text-slate-900">
                        {totalMarks}
                      </span>
                    </div>
                  </div>

                  {/* Right: Class-wise Weightage Card */}
                  <div className="lg:col-span-5 xl:col-span-4 rounded-xl border border-slate-200/90 bg-slate-50/40 p-4 flex flex-col justify-between">
                    <div>
                      <h4 className="text-xs sm:text-sm font-bold text-slate-800">
                        Class-wise Weightage <span className="text-red-500">*</span>
                      </h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {selectedGrade === "both"
                          ? "Set syllabus weightage for each class."
                          : `Fixed to 100% for Class ${selectedGrade}th selection.`}
                      </p>

                      <div className="space-y-3 mt-4">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-xs sm:text-sm font-medium text-slate-800">Class 11</span>
                          {selectedGrade === "both" ? (
                            <div className="relative w-28">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={class11Weightage}
                                onFocus={(e) => e.target.select()}
                                onChange={(e) => handleClass11WeightageChange(Number(e.target.value))}
                                aria-label="Class 11 weightage percentage"
                                className="w-full h-9 pl-3 pr-7 text-center rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-800 shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#26354B]/15"
                              />
                              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                                %
                              </span>
                            </div>
                          ) : (
                            <div className="w-28 h-9 px-3 rounded-lg border border-slate-200 bg-slate-100/80 flex items-center justify-center text-xs sm:text-sm font-semibold text-slate-700">
                              {selectedGrade === "11" ? "100%" : "0%"}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <span className="text-xs sm:text-sm font-medium text-slate-800">Class 12</span>
                          {selectedGrade === "both" ? (
                            <div className="relative w-28">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={class12Weightage}
                                onFocus={(e) => e.target.select()}
                                onChange={(e) => handleClass12WeightageChange(Number(e.target.value))}
                                aria-label="Class 12 weightage percentage"
                                className="w-full h-9 pl-3 pr-7 text-center rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-800 shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#26354B]/15"
                              />
                              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 pointer-events-none">
                                %
                              </span>
                            </div>
                          ) : (
                            <div className="w-28 h-9 px-3 rounded-lg border border-slate-200 bg-slate-100/80 flex items-center justify-center text-xs sm:text-sm font-semibold text-slate-700">
                              {selectedGrade === "12" ? "100%" : "0%"}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-200/70 flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-bold text-slate-900">Total Weightage</span>
                      {selectedGrade !== "both" ||
                      (Number(class11Weightage) || 0) + (Number(class12Weightage) || 0) === 100 ? (
                        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#eaf0f8] border border-[#324158]/20 text-[#324158] text-xs font-bold">
                          100% <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-3 py-1 rounded-lg bg-[#eaf0f8] border border-[#324158]/20 text-[#324158] text-xs font-bold">
                          {(Number(class11Weightage) || 0) + (Number(class12Weightage) || 0)}%
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* ─── CARD 2: QUESTION TYPE DISTRIBUTION ─── */}
              <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                  <div className="flex items-start gap-3">
                    <span className="w-7 h-7 rounded-full bg-[#26354B] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                      2
                    </span>
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-slate-900">
                        Question Type Distribution
                      </h3>
                      {generationMode === "auto" && (
                        <p className="text-xs text-slate-500 mt-0.5">
                          Auto Generate Test distributes questions automatically between MCQ (Single Correct) and Diagram/Visual.
                        </p>
                      )}
                    </div>
                  </div>

                  {(() => {
                    const activeSub = selectedSubjects.includes(activeSubjectTab)
                      ? activeSubjectTab
                      : selectedSubjects[0] || "Physics"
                    const activeProg = getSubjectProgress(activeSub)
                    return !activeProg.isMatched && generationMode === "manual" ? (
                      <button
                        type="button"
                        onClick={() => balanceSubjectTypeRows(activeSub)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#324158]/20 bg-[#eaf0f8] hover:bg-[#dce6f5] text-xs font-semibold text-[#324158] transition-colors cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Auto-balance {activeSub}</span>
                      </button>
                    ) : null
                  })()}
                </div>

                {/* Subject Segmented Tabs */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {selectedSubjects.map((sub) => {
                    const prog = getSubjectProgress(sub)
                    const isActive = activeSubjectTab === sub
                    return (
                      <button
                        key={sub}
                        type="button"
                        onClick={() => {
                          setActiveSubjectTab(sub)
                          setSelectedSubject(sub)
                        }}
                        className={`flex-1 min-w-[175px] h-10 px-3 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                          isActive
                            ? "bg-[#26354B] text-white shadow-xs"
                            : "bg-white border border-slate-200 text-slate-700 hover:border-slate-300"
                        }`}
                      >
                        <span>
                          {sub} ({prog.targetQ} Q / {prog.targetM} Marks)
                        </span>
                        {!prog.isMatched && (
                          <span
                            className={`w-2 h-2 rounded-full ${isActive ? "bg-white" : "bg-[#324158]"}`}
                            title="Question type total does not match subject target"
                          />
                        )}
                      </button>
                    )
                  })}
                </div>

                {/* Split Row: Question Type Table (Left) + Subject Progress (Right) */}
                {(() => {
                  const activeSub = selectedSubjects.includes(activeSubjectTab)
                    ? activeSubjectTab
                    : selectedSubjects[0] || "Physics"
                  const currentRows = getSubjectTypeRows(activeSub)
                  const activeProg = getSubjectProgress(activeSub)
                  const usedFormats = new Set(currentRows.map((r) => r.formatId))

                  return (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start mt-4">
                      {/* Left: Question Types Table */}
                      <div className="lg:col-span-8 rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 sm:p-4 space-y-3">
                        <div className="hidden sm:grid grid-cols-12 gap-2.5 px-1 text-xs font-bold text-slate-700">
                          <span className="col-span-5">Question Type</span>
                          <span className="col-span-2 text-center">Questions</span>
                          <span className="col-span-3 text-center">Marks per Question</span>
                          <span className="col-span-2 text-center">Total Marks</span>
                        </div>

                        <div className="space-y-2.5">
                          {currentRows.map((row) => (
                            <div
                              key={row.rowId}
                              className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center bg-white/70 sm:bg-transparent p-2.5 sm:p-0 rounded-xl border sm:border-0 border-slate-200/70"
                            >
                              {/* Question Type Select */}
                              <div className="sm:col-span-5">
                                <label className="block sm:hidden text-[11px] font-semibold text-slate-500 mb-1">
                                  Question Type
                                </label>
                                {generationMode === "auto" ? (
                                  <div className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-slate-100/80 flex items-center text-xs font-medium text-slate-700">
                                    {QUESTION_FORMAT_LABELS[row.formatId] || row.formatId}
                                  </div>
                                ) : (
                                  <div className="relative">
                                    <select
                                      value={row.formatId}
                                      onChange={(e) =>
                                        updateSubjectTypeRow(activeSub, row.rowId, { formatId: e.target.value })
                                      }
                                      className="w-full h-10 pl-3 pr-8 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 shadow-2xs appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#26354B]/15"
                                    >
                                      {Object.entries(QUESTION_FORMAT_LABELS).map(([fmtKey, fmtLabel]) => {
                                        const isUsedElsewhere = usedFormats.has(fmtKey) && fmtKey !== row.formatId
                                        return (
                                          <option key={fmtKey} value={fmtKey} disabled={isUsedElsewhere}>
                                            {fmtLabel}
                                          </option>
                                        )
                                      })}
                                    </select>
                                    <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                                  </div>
                                )}
                              </div>

                              {/* Questions Input */}
                              <div className="sm:col-span-2">
                                <label className="block sm:hidden text-[11px] font-semibold text-slate-500 mb-1">
                                  Questions
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  max={200}
                                  disabled={generationMode === "auto"}
                                  value={row.count}
                                  onFocus={(e) => e.target.select()}
                                  onChange={(e) =>
                                    updateSubjectTypeRow(activeSub, row.rowId, {
                                      count: e.target.value === "" ? 0 : Number(e.target.value),
                                    })
                                  }
                                  className="w-full h-10 px-2 text-center rounded-lg border border-slate-200 bg-slate-100/75 focus:bg-white text-xs sm:text-sm font-semibold text-slate-800 shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#26354B]/15 disabled:opacity-75 disabled:cursor-not-allowed"
                                />
                              </div>

                              {/* Marks per Question Input */}
                              <div className="sm:col-span-3">
                                <label className="block sm:hidden text-[11px] font-semibold text-slate-500 mb-1">
                                  Marks per Question
                                </label>
                                <input
                                  type="number"
                                  min={1}
                                  max={100}
                                  disabled={generationMode === "auto"}
                                  value={row.marks}
                                  onFocus={(e) => e.target.select()}
                                  onChange={(e) =>
                                    updateSubjectTypeRow(activeSub, row.rowId, {
                                      marks: e.target.value === "" ? 1 : Number(e.target.value),
                                    })
                                  }
                                  className="w-full h-10 px-2 text-center rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-800 shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#26354B]/15 disabled:bg-slate-100/80 disabled:opacity-75 disabled:cursor-not-allowed"
                                />
                              </div>

                              {/* Total Marks Read-only + Optional Remove */}
                              <div className="sm:col-span-2 flex items-center gap-1.5">
                                <div
                                  className="flex-1 h-10 px-2 rounded-lg border border-slate-200 bg-slate-100/85 flex items-center justify-center text-xs sm:text-sm font-bold text-slate-800 select-none"
                                  title="Questions × Marks per Question"
                                >
                                  {(Number(row.count) || 0) * (Number(row.marks) || 0)}
                                </div>
                                {generationMode === "manual" && currentRows.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => removeSubjectTypeRow(activeSub, row.rowId)}
                                    title="Remove question type"
                                    className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>

                        {generationMode === "manual" && (
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => addSubjectTypeRow(activeSub)}
                              disabled={currentRows.length >= Object.keys(QUESTION_FORMAT_LABELS).length}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 shadow-2xs transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add Question Type</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Right: {Subject} Progress Card */}
                      <div className="lg:col-span-4 rounded-xl border border-slate-200/90 bg-slate-50/40 p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70">
                          <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                            {activeSub} Progress
                          </h4>
                          {activeProg.isMatched ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#eaf0f8] border border-[#324158]/20 text-[#324158] text-xs font-bold">
                              <Check className="w-3.5 h-3.5 stroke-[2.5]" /> Matched
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#eaf0f8] border border-[#324158]/20 text-[#324158] text-xs font-bold">
                              Mismatch
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between text-xs sm:text-sm">
                          <span className="text-slate-600 font-medium">Questions</span>
                          <span
                            className={`font-bold ${
                              activeProg.isQuestionsMatched ? "text-[#324158]" : "text-[#324158]"
                            }`}
                          >
                            {activeProg.allocatedQ} / {activeProg.targetQ}
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-xs sm:text-sm">
                          <span className="text-slate-600 font-medium">Marks</span>
                          <span
                            className={`font-bold ${
                              activeProg.isMarksMatched ? "text-[#324158]" : "text-[#324158]"
                            }`}
                          >
                            {activeProg.allocatedM} / {activeProg.targetM}
                          </span>
                        </div>

                        {!activeProg.isMatched && generationMode === "manual" && (
                          <button
                            type="button"
                            onClick={() => balanceSubjectTypeRows(activeSub)}
                            className="w-full mt-1 py-1.5 px-3 rounded-lg bg-[#eaf0f8] hover:bg-[#dce6f5] text-[#324158] text-[11px] font-semibold transition-colors cursor-pointer"
                          >
                            Match Subject Limits Automatically
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })()}

                {/* Blue Note Callout Banner */}
                <div className="mt-4 rounded-xl border border-[#324158]/20 bg-[#eaf0f8] px-4 py-3 flex items-start gap-2.5 text-xs text-slate-700">
                  <Info className="w-4 h-4 text-[#324158] shrink-0 mt-0.5" />
                  <p className="leading-relaxed whitespace-nowrap overflow-x-auto">
                    <b className="text-slate-900">Note:</b> By default, all questions are added as &ldquo;MCQ – Single Correct&rdquo;. You can add more question types if required.
                  </p>
                </div>

                {/* Compact Difficulty, PYQ Focus & Negative Marking Bar */}
                <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                  <div className="md:col-span-5 flex flex-col sm:flex-row sm:items-center gap-2">
                    <span className="text-xs font-bold text-slate-700 shrink-0 flex items-center gap-1.5">
                      <Sliders className="w-3.5 h-3.5 text-slate-500" /> Difficulty:
                    </span>
                    <div className="relative flex-1">
                      <select
                        value={difficulty}
                        onChange={(e) => setDifficulty(e.target.value as any)}
                        className="w-full h-9 pl-3 pr-8 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#26354B]/15"
                      >
                        <option value="balanced">Balanced (Standard Exam Mix)</option>
                        <option value="easy">Easy (Concept Foundations)</option>
                        <option value="medium">Medium (Application & Numerical)</option>
                        <option value="hard">Hard (Advanced Multi-Concept)</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>

                  <div className="md:col-span-3 flex items-center gap-2">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={focusPYQ}
                        onChange={(e) => setFocusPYQ(e.target.checked)}
                        className="w-4 h-4 rounded text-[#26354B] focus:ring-[#26354B] cursor-pointer"
                      />
                      <span>PYQ-Style Rigor</span>
                    </label>
                  </div>

                  <div className="md:col-span-4 flex flex-wrap items-center justify-start md:justify-end gap-2.5">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={negativeMarkingEnabled}
                        onChange={(e) => handleToggleNegativeMarking(e.target.checked)}
                        className="w-4 h-4 rounded text-[#26354B] focus:ring-[#26354B] cursor-pointer"
                      />
                      <span>Negative Marking</span>
                    </label>
                    {negativeMarkingEnabled && (
                      <div className="flex items-center gap-1.5">
                        <div className="relative">
                          <select
                            value={[0.25, 0.33, 0.5, 1, 2].includes(negativeMarkPenalty) ? negativeMarkPenalty : "custom"}
                            onChange={(e) => {
                              if (e.target.value === "custom") {
                                handleNegativePenaltyChange(1.5)
                              } else {
                                handleNegativePenaltyChange(parseFloat(e.target.value))
                              }
                            }}
                            className="h-8 pl-2.5 pr-7 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 cursor-pointer appearance-none focus:outline-none focus:border-slate-800"
                          >
                            <option value={0.25}>-0.25</option>
                            <option value={0.33}>-0.33</option>
                            <option value={0.5}>-0.50</option>
                            <option value={1}>-1.00</option>
                            <option value={2}>-2.00</option>
                            <option value="custom">Custom</option>
                          </select>
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                        </div>
                        {![0.25, 0.33, 0.5, 1, 2].includes(negativeMarkPenalty) && (
                          <input
                            type="number"
                            step="0.05"
                            min="0.05"
                            max="10"
                            value={negativeMarkPenalty}
                            onChange={(e) => handleNegativePenaltyChange(Math.max(0, parseFloat(e.target.value) || 0))}
                            className="w-14 h-8 px-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 text-center"
                          />
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* PYQ Year-Wise Multi-Select Filter */}
                {(() => {
                  const filterYearOptions = PYQ_YEAR_OPTIONS.filter((y) => Number(y) >= 2015)
                  return (
                <div className="mt-4 pt-4 border-t border-slate-100 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Calendar className="w-3.5 h-3.5 text-[#26354B]" />
                      <span className="text-xs font-bold text-slate-800">
                        PYQ Year Filter (Multi-Select)
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                          !focusPYQ
                            ? "bg-slate-100 text-slate-500 border-slate-200"
                            : selectedPyqYears.length > 0
                              ? "bg-[#eaf0f8] text-[#324158] border-[#324158]/20"
                              : "bg-[#eaf0f8] text-[#324158] border-[#324158]/20"
                        }`}
                      >
                        {!focusPYQ
                          ? "PYQ Filter Off"
                          : selectedPyqYears.length === filterYearOptions.length
                            ? `All ${filterYearOptions.length} Years (2015–2026)`
                            : selectedPyqYears.length > 0
                              ? `${selectedPyqYears.length} Selected`
                              : "0 Selected"}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setFocusPYQ(true)
                          setSelectedPyqYears([...filterYearOptions])
                        }}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer transition-colors"
                      >
                        All (2015–2026)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFocusPYQ(true)
                          setSelectedPyqYears([...filterYearOptions.slice(0, 10)])
                        }}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer transition-colors"
                      >
                        Last 10 Yrs
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFocusPYQ(true)
                          setSelectedPyqYears([...filterYearOptions.slice(0, 5)])
                        }}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer transition-colors"
                      >
                        Last 5 Yrs
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFocusPYQ(true)
                          setSelectedPyqYears([...filterYearOptions.slice(0, 3)])
                        }}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer transition-colors"
                      >
                        Last 3 Yrs
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFocusPYQ(false)
                          setSelectedPyqYears([])
                        }}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-[11px] font-semibold text-slate-500 cursor-pointer transition-colors"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div className="max-h-36 overflow-y-auto pr-1 flex flex-wrap gap-1.5">
                    {filterYearOptions.map((yr) => {
                      const isSelected = focusPYQ && selectedPyqYears.includes(yr)
                      return (
                        <button
                          key={yr}
                          type="button"
                          onClick={() => {
                            if (!focusPYQ) {
                              setFocusPYQ(true)
                              setSelectedPyqYears([yr])
                              return
                            }
                            setSelectedPyqYears((prev) =>
                              prev.includes(yr)
                                ? prev.filter((item) => item !== yr)
                                : normalizePyqYears([...prev, yr])
                            )
                          }}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                            isSelected
                              ? "bg-[#26354B] text-white border-[#26354B] shadow-2xs"
                              : "bg-slate-50/70 text-slate-600 border-slate-200 hover:bg-white hover:border-slate-300"
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3 stroke-[2.5]" />}
                          <span>{yr}</span>
                        </button>
                      )
                    })}
                  </div>

                  {!focusPYQ ? null : selectedPyqYears.length === 0 ? (
                    <p className="text-[11px] font-medium text-[#324158]">
                      Please select at least one PYQ year above so questions match those year patterns, or uncheck PYQ-Style Rigor.
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-500">
                      AI will align question difficulty, traps, and framing with <strong className="text-slate-700">{selectedPyqYears.join(", ")}</strong> PYQ patterns.
                    </p>
                  )}
                </div>
                  )
                })()}
              </div>

              {/* ─── CARD 3: CHAPTER & SYLLABUS SELECTION ─── */}
              <div className="bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-6 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
                  <div className="flex items-start gap-3">
                    <span className="w-7 h-7 rounded-full bg-[#26354B] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                      3
                    </span>
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-slate-900">
                        Chapter &amp; Syllabus Selection
                      </h3>
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold border ${
                      selectedChapters.length > 0 || selectedTopics.length > 0 || Boolean(uploadedSyllabusText) || generationMode !== "manual"
                        ? "bg-[#eaf0f8] border-[#324158]/20 text-[#324158]"
                        : "bg-[#eaf0f8] border-[#324158]/20 text-[#324158]"
                    }`}
                  >
                    {(selectedChapters.length > 0 || generationMode !== "manual") && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                    <span>
                      {selectedChapters.length > 0
                        ? `Selected: ${selectedChapters.length} ${selectedChapters.length === 1 ? "Chapter" : "Chapters"}`
                        : generationMode === "auto"
                        ? "Auto: All Subject Chapters"
                        : "Selected: 0 Chapters"}
                    </span>
                  </span>
                </div>

                {/* Subject Filter Tabs for Chapters */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1 mb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {selectedSubjects.map((sub) => {
                    const counts = subjectChapterCounts[sub] || { selected: 0, total: 0 }
                    const isActive = activeSubjectTab === sub
                    return (
                      <button
                        key={sub}
                        type="button"
                        onClick={() => {
                          setActiveSubjectTab(sub)
                          setSelectedSubject(sub)
                        }}
                        className={`px-4 py-1.5 rounded-full text-xs transition-all shrink-0 cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                          isActive
                            ? "bg-[#26354B] text-white font-bold shadow-xs"
                            : "bg-slate-50 border border-slate-200 text-slate-700 hover:border-slate-300 font-semibold"
                        }`}
                      >
                        <span>{sub}</span>
                        <span
                          className={`text-[11px] px-1.5 py-0.5 rounded-full ${
                            isActive
                              ? "bg-white/15 text-white"
                              : counts.selected > 0
                              ? "bg-[#eaf0f8] text-[#324158]"
                              : "bg-slate-200/70 text-slate-600"
                          }`}
                        >
                          {counts.selected}/{counts.total}
                        </span>
                      </button>
                    )
                  })}
                </div>

                {/* Class Filter Chips + Chapter Search & Bulk Actions */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                  <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {[
                      { id: "all", label: `All (${currentSubjectChapters.length})` },
                      { id: "11", label: `Class 11 (${class11Chapters.length})` },
                      { id: "12", label: `Class 12 (${class12Chapters.length})` },
                    ].map((cf) => (
                      <button
                        key={cf.id}
                        type="button"
                        onClick={() => setClassFilter(cf.id as any)}
                        className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors shrink-0 cursor-pointer whitespace-nowrap ${
                          classFilter === cf.id
                            ? "bg-[#eaf0f8] text-[#324158] border border-[#324158]/20 font-bold"
                            : "bg-white border border-slate-200 text-slate-600 hover:border-slate-300 font-medium"
                        }`}
                      >
                        {cf.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="relative flex-1 sm:w-52">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={chapterSearch}
                        onChange={(e) => setChapterSearch(e.target.value)}
                        placeholder={`Search ${activeSubjectTab} chapters...`}
                        className="w-full h-8 pl-8 pr-7 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#26354B]/15"
                      />
                      {chapterSearch && (
                        <button
                          type="button"
                          onClick={() => setChapterSearch("")}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleSelectAllChapters}
                      className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer shrink-0"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={handleDeselectSubjectChapters}
                      className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-500 hover:text-slate-700 cursor-pointer shrink-0"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                {/* Accordions for Class 11 & Class 12 */}
                <div className="space-y-3">
                  {(classFilter === "all" || classFilter === "11") && filteredClass11Chapters.length > 0 && (
                    <div className="rounded-xl border border-slate-200/90 bg-white overflow-hidden shadow-2xs">
                      <div className="p-3.5 flex items-center justify-between hover:bg-slate-50/70 transition-colors">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setExpandedClasses((prev) => ({ ...prev, "11": !prev["11"] }))}
                            className="text-slate-400 hover:text-slate-700 cursor-pointer p-0.5"
                          >
                            <ChevronDown
                              className={`w-4 h-4 transition-transform duration-200 ${
                                expandedClasses["11"] || chapterSearch.trim() ? "rotate-180" : ""
                              }`}
                            />
                          </button>
                          <label className="flex items-center gap-2.5 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={
                                class11Chapters.length > 0 &&
                                class11Chapters.every((c) => selectedChapters.includes(c.name))
                              }
                              onChange={() => toggleAllClass("11")}
                              className="w-4 h-4 rounded text-[#26354B] focus:ring-slate-900 border-slate-300 cursor-pointer"
                            />
                            <span className="font-bold text-slate-800 text-xs sm:text-sm">
                              Class 11 ({filteredClass11Chapters.length}
                              {chapterSearch.trim() ? ` of ${class11Chapters.length}` : ""} chapters)
                            </span>
                          </label>
                        </div>
                        <ChevronRight
                          onClick={() => setExpandedClasses((prev) => ({ ...prev, "11": !prev["11"] }))}
                          className={`w-4 h-4 text-slate-400 cursor-pointer transition-transform ${
                            expandedClasses["11"] || chapterSearch.trim() ? "rotate-90" : ""
                          }`}
                        />
                      </div>

                      {(expandedClasses["11"] || Boolean(chapterSearch.trim())) && (
                        <div className="px-4 py-3 bg-slate-50/40 border-t border-slate-100 max-h-64 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-1.5 custom-scrollbar">
                          {filteredClass11Chapters.map((ch, idx) => {
                            const isChecked = selectedChapters.includes(ch.name)
                            return (
                              <label
                                key={ch.id || ch.name}
                                className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer hover:bg-white p-2 rounded-lg transition-colors"
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => toggleChapter(ch.name)}
                                  className="w-4 h-4 rounded text-[#26354B] focus:ring-slate-900 border-slate-300 cursor-pointer shrink-0"
                                />
                                <span className="font-medium text-slate-800">
                                  <span className="text-slate-400 mr-1.5">{idx + 1}.</span>
                                  {ch.name}
                                  {ch.part && (
                                    <span className="ml-1.5 inline-flex items-center rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                      {ch.part}
                                    </span>
                                  )}
                                </span>
                              </label>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {(classFilter === "all" || classFilter === "12") && filteredClass12Chapters.length > 0 && (
                    <div className="rounded-xl border border-slate-200/90 bg-white overflow-hidden shadow-2xs">
                      <div className="p-3.5 flex items-center justify-between hover:bg-slate-50/70 transition-colors">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setExpandedClasses((prev) => ({ ...prev, "12": !prev["12"] }))}
                            className="text-slate-400 hover:text-slate-700 cursor-pointer p-0.5"
                          >
                            <ChevronDown
                              className={`w-4 h-4 transition-transform duration-200 ${
                                expandedClasses["12"] || chapterSearch.trim() ? "rotate-180" : ""
                              }`}
                            />
                          </button>
                          <label className="flex items-center gap-2.5 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={
                                class12Chapters.length > 0 &&
                                class12Chapters.every((c) => selectedChapters.includes(c.name))
                              }
                              onChange={() => toggleAllClass("12")}
                              className="w-4 h-4 rounded text-[#26354B] focus:ring-slate-900 border-slate-300 cursor-pointer"
                            />
                            <span className="font-bold text-slate-800 text-xs sm:text-sm">
                              Class 12 ({filteredClass12Chapters.length}
                              {chapterSearch.trim() ? ` of ${class12Chapters.length}` : ""} chapters)
                            </span>
                          </label>
                        </div>
                        <ChevronRight
                          onClick={() => setExpandedClasses((prev) => ({ ...prev, "12": !prev["12"] }))}
                          className={`w-4 h-4 text-slate-400 cursor-pointer transition-transform ${
                            expandedClasses["12"] || chapterSearch.trim() ? "rotate-90" : ""
                          }`}
                        />
                      </div>

                      {(expandedClasses["12"] || Boolean(chapterSearch.trim())) && (
                        <div className="px-4 py-3 bg-slate-50/40 border-t border-slate-100 max-h-64 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-1.5 custom-scrollbar">
                          {filteredClass12Chapters.map((ch, idx) => {
                            const isChecked = selectedChapters.includes(ch.name)
                            return (
                              <label
                                key={ch.id || ch.name}
                                className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer hover:bg-white p-2 rounded-lg transition-colors"
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => toggleChapter(ch.name)}
                                  className="w-4 h-4 rounded text-[#26354B] focus:ring-slate-900 border-slate-300 cursor-pointer shrink-0"
                                />
                                <span className="font-medium text-slate-800">
                                  <span className="text-slate-400 mr-1.5">{idx + 1}.</span>
                                  {ch.name}
                                  {ch.part && (
                                    <span className="ml-1.5 inline-flex items-center rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                      {ch.part}
                                    </span>
                                  )}
                                </span>
                              </label>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {filteredClass11Chapters.length === 0 && filteredClass12Chapters.length === 0 && (
                    <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                      No chapters matched &ldquo;{chapterSearch}&rdquo; for {activeSubjectTab}.
                    </div>
                  )}
                </div>
              </div>

              {/* Validation Alert Banner */}
              {validationErrors.length > 0 && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-[#324158]/20 bg-[#eaf0f8] px-4 py-3 text-xs text-[#324158] shadow-2xs">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#324158]" />
                  <div className="space-y-0.5">
                    {validationErrors.map((err, idx) => (
                      <p key={idx}>{err}</p>
                    ))}
                  </div>
                </div>
              )}
                </>
              )}
            </div>
          )}

          {/* ─── STEP 3: QUESTIONS REVIEW & PUBLISHING WORKSPACE ─── */}
          {currentStep === 3 && (
            <div className="space-y-6">
              {generatedQuestions.length === 0 && !isGenerating ? (
                /* Empty state when no questions generated yet */
                <div className="bg-white rounded-3xl border border-slate-200/80 p-12 text-center shadow-xs">
                  <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-500 mx-auto flex items-center justify-center mb-4">
                    <FileQuestion className="w-7 h-7" />
                  </div>
                  <h3 className="text-lg font-semibold text-slate-800 mb-1">No Questions Generated Yet</h3>
                  <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto mb-6">
                    Configure your chapter selections and question blueprint in Step 2, then click &ldquo;Auto Generate Test&rdquo; or &ldquo;Next Step&rdquo; to generate exam questions.
                  </p>
                  <button
                    type="button"
                    onClick={() => setCurrentStep(2)}
                    className="px-6 py-2.5 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-white font-medium text-sm transition-colors cursor-pointer inline-flex items-center gap-2"
                  >
                    <span>Go to Step 2 (Content &amp; Blueprint)</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <>
                  {/* Action Bar Header Card */}
                  <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 p-3.5 sm:p-6 shadow-xs space-y-3.5 sm:space-y-4">
                    {/* Top Row: Created summary, stats & Exam Title in one line */}
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2 flex-wrap xl:flex-nowrap min-w-0 flex-1">
                        <span className="px-2.5 py-1 rounded-full bg-[#eaf0f8] text-[#324158] border border-[#324158]/20 text-[11px] font-medium uppercase tracking-wider flex items-center gap-1.5 whitespace-nowrap shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#324158] shrink-0" />
                          <span>{generatedQuestions.length} Questions Created</span>
                        </span>
                        <span className="text-[11px] sm:text-xs text-slate-500 font-normal whitespace-nowrap shrink-0">
                          {selectedQuestionIds.size} of {generatedQuestions.length} selected
                        </span>
                        <span className="text-[11px] sm:text-xs font-normal px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 whitespace-nowrap shrink-0">
                          Total Marks: {generatedQuestions.filter((q) => selectedQuestionIds.has(q.id)).reduce((acc, q) => acc + (q.marks || 4), 0)}
                        </span>
                        <div className="flex items-center gap-1.5 min-w-0 w-full sm:w-auto sm:flex-1 sm:max-w-md xl:ml-1">
                          <label className="text-xs font-medium text-slate-600 shrink-0 whitespace-nowrap">Exam Title:</label>
                          <input
                            type="text"
                            value={examTitle}
                            onChange={(e) => setExamTitle(e.target.value)}
                            placeholder="Enter exam paper title..."
                            className="px-3 py-1.5 text-xs font-normal rounded-xl border border-slate-200 bg-slate-50 text-slate-900 w-full min-w-0 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 focus:bg-white"
                          />
                        </div>
                      </div>

                      {/* Top Right Actions */}
                      <div className="flex items-center gap-2 self-end lg:self-auto shrink-0">
                        {isStudent ? (
                          <button
                            type="button"
                            onClick={() => {
                              setPrintMode("student")
                              setPrintModalOpen(true)
                            }}
                            disabled={isGenerating}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 sm:py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-medium shadow-xs transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                            title="Print Aspirant Copy (Without Solutions)"
                          >
                            <Printer className="w-4 h-4 text-[#324158]" />
                            <span>Print Aspirant Copy</span>
                          </button>
                        ) : (
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => !isGenerating && setPrintDropdownOpen((prev) => !prev)}
                            disabled={isGenerating}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 sm:py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-medium shadow-xs transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                            title="Print Question Paper"
                          >
                            <Printer className="w-4 h-4 text-slate-700" />
                            <span>Print Paper</span>
                            <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                          </button>

                          {printDropdownOpen && !isGenerating && (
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
                                <div className="w-7 h-7 rounded-lg bg-[#eaf0f8] text-[#324158] flex items-center justify-center shrink-0 mt-0.5">
                                  <BookOpen className="w-4 h-4" />
                                </div>
                                <div>
                                  <div className="font-semibold text-slate-800">Aspirant Copy</div>
                                  <div className="text-[11px] text-slate-500">Only questions &amp; options (No solutions)</div>
                                </div>
                              </button>

                              <div className="border-t border-slate-100 my-1"></div>

                              <button
                                type="button"
                                onClick={() => {
                                  setPrintMode("teacher")
                                  setPrintModalOpen(true)
                                  setPrintDropdownOpen(false)
                                }}
                                className="w-full px-3 py-2 text-left text-xs hover:bg-slate-50 flex items-start gap-2.5 transition-colors cursor-pointer"
                              >
                                <div className="w-7 h-7 rounded-lg bg-[#eaf0f8] text-[#324158] flex items-center justify-center shrink-0 mt-0.5">
                                  <FileText className="w-4 h-4" />
                                </div>
                                <div>
                                  <div className="font-semibold text-slate-800">Teacher &amp; Coaching Copy</div>
                                  <div className="text-[11px] text-slate-500">With verified answers &amp; derivations</div>
                                </div>
                              </button>
                            </div>
                          )}
                        </div>
                        )}
                      </div>
                    </div>

                    {/* Bottom Row: Action Buttons */}
                    <div className="flex items-center gap-2 pt-1 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedQuestionIds.size === generatedQuestions.length && generatedQuestions.length > 0) {
                            setSelectedQuestionIds(new Set())
                          } else {
                            setSelectedQuestionIds(new Set(generatedQuestions.map((q) => q.id)))
                          }
                        }}
                        disabled={generatedQuestions.length === 0}
                        className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Check className="w-3.5 h-3.5 text-slate-500" />
                        <span>
                          {selectedQuestionIds.size === generatedQuestions.length && generatedQuestions.length > 0 ? "Deselect All" : "Select All"}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setCurrentStep(2)}
                        className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <Sliders className="w-3.5 h-3.5 text-slate-500" />
                        <span>Tweak Blueprint</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setPrintMode("student")
                          setPrintModalOpen(true)
                        }}
                        disabled={isGenerating}
                        className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl border border-[#324158]/20 bg-[#eaf0f8] hover:bg-[#dce6f5] text-[#324158] text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        title="Print clean question paper for aspirants"
                      >
                        <Printer className="w-3.5 h-3.5 text-[#324158]" />
                        <span>Print for Aspirants</span>
                      </button>

                      {!isStudent && (
                        <button
                          type="button"
                          onClick={() => {
                            setPrintMode("teacher")
                            setPrintModalOpen(true)
                          }}
                          disabled={isGenerating}
                          className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl border border-[#324158]/20 bg-[#eaf0f8] hover:bg-[#dce6f5] text-[#324158] text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          title="Print complete solutions and answer key for teachers"
                        >
                          <FileText className="w-3.5 h-3.5 text-[#324158]" />
                          <span>Print Teacher Solutions</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Subject Filter Tabs (for Multi-Subject Tests) */}
                  {generatedQuestions.length > 0 && Object.keys(subjectCounts).length > 1 && (
                    <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                      <button
                        type="button"
                        onClick={() => setSubjectFilter("all")}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all shrink-0 cursor-pointer whitespace-nowrap border ${
                          subjectFilter === "all"
                            ? "bg-primary border-primary text-white shadow-xs"
                            : "bg-white border-slate-200 text-slate-600 hover:bg-primary/5 hover:border-primary/30"
                        }`}
                      >
                        All Subjects ({generatedQuestions.length})
                      </button>
                      {Object.entries(subjectCounts).map(([subName, cnt]) => (
                        <button
                          key={subName}
                          type="button"
                          onClick={() => setSubjectFilter(subName)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all shrink-0 cursor-pointer whitespace-nowrap border ${
                            subjectFilter === subName
                              ? "bg-primary border-primary text-white shadow-xs"
                              : "bg-white border-slate-200 text-slate-600 hover:bg-primary/5 hover:border-primary/30"
                          }`}
                        >
                          {subName} ({cnt})
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Format Filter Tabs */}
                  {generatedQuestions.length > 0 && (
                    <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
                      {[
                        { id: "all", label: "All Formats", count: formatCounts.all, alwaysShow: true },
                        { id: "mcq", label: "MCQ", count: formatCounts.mcq },
                        { id: "mcq_multi", label: "Multi-Correct", count: formatCounts.mcq_multi },
                        { id: "diagram", label: "Diagram", count: formatCounts.diagram },
                        { id: "assertion", label: "Assertion & Reason", count: formatCounts.assertion },
                        { id: "fib", label: "Fill in the Blanks", count: formatCounts.fib },
                        { id: "true_false", label: "True / False", count: formatCounts.true_false },
                        { id: "descriptive", label: "Descriptive", count: formatCounts.descriptive },
                      ]
                        .filter((item) => item.alwaysShow || item.count > 0)
                        .map((item) => {
                          const isActive = formatFilter === item.id
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setFormatFilter(item.id)}
                              className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all shrink-0 cursor-pointer whitespace-nowrap border ${
                                isActive
                                  ? "bg-primary border-primary text-white shadow-xs"
                                  : "bg-white border-slate-200 text-slate-600 hover:bg-primary/5 hover:border-primary/30"
                              }`}
                            >
                              {item.label} ({item.count})
                            </button>
                          )
                        })}
                    </div>
                  )}

                  {isGenerating && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[#324158]/25 bg-[#eaf0f8] p-4 text-xs font-medium text-[#324158] shadow-xs">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-xl bg-[#324158] text-white flex items-center justify-center shrink-0 shadow-xs">
                          <Loader2 className="h-4 w-4 animate-spin text-white" />
                        </div>
                        <div>
                          <p className="font-bold text-[#324158] text-xs sm:text-sm">
                            Creating Questions in Progress ({generatedQuestions.length} of {targetTotalQuestions} completed)...
                          </p>
                          <p className="text-[11px] text-[#324158]/80 font-normal mt-0.5">
                            Please wait while AI generates all questions. Proceeding to the next step will unlock once all {targetTotalQuestions} questions are ready.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                        <div className="w-28 sm:w-36 h-2 bg-[#324158]/20 rounded-full overflow-hidden">
                          <div
                            className="bg-[#324158] h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${Math.min(100, Math.round((generatedQuestions.length / Math.max(1, targetTotalQuestions)) * 100))}%`
                            }}
                          />
                        </div>
                        <span className="text-[11px] font-bold text-[#324158] tabular-nums">
                          {Math.min(100, Math.round((generatedQuestions.length / Math.max(1, targetTotalQuestions)) * 100))}%
                        </span>
                      </div>
                    </div>
                  )}

                  {!isGenerating && generatedQuestions.length > 0 && generatedQuestions.length < targetTotalQuestions && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[#324158]/20 bg-[#eaf0f8] p-4 text-xs font-medium text-slate-700 shadow-xs">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-xl bg-[#1E293B] text-white flex items-center justify-center shrink-0 shadow-xs">
                          <Sparkles className="h-4 w-4 text-white" />
                        </div>
                        <div>
                          <p className="font-bold text-slate-900 text-xs sm:text-sm">
                            {generatedQuestions.length} of {targetTotalQuestions} Questions Ready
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
                            <span>Generating {targetTotalQuestions - generatedQuestions.length} Remaining...</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5 text-white" />
                            <span>Generate Remaining {targetTotalQuestions - generatedQuestions.length} Questions</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {/* Generated Questions List */}
                  <div className="space-y-4">
                    {filteredGeneratedQuestions.map((q, idx) => (
                      <GeneratedQuestionReviewCard
                        key={q.id || idx}
                        q={q}
                        idx={idx}
                        isSelected={selectedQuestionIds.has(q.id)}
                        isExpanded={expandedSolutions.has(q.id)}
                        onToggleSelect={toggleQuestionSelection}
                        onEdit={setEditingQuestion}
                        onDelete={handleDeleteQuestion}
                        onToggleSolution={toggleSolution}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
          {/* ─── STEP 4: EXAM DETAILS & OVERVIEW ─── */}
          {currentStep === 4 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch lg:min-h-[540px]">
              {/* Left Card: Exam Details */}
              <div className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-7 shadow-xs flex flex-col justify-between">
                <div>
                  <div className="mb-5">
                    <h2 className="text-base sm:text-lg font-medium tracking-tight text-slate-900">
                      Exam Details
                    </h2>
                  </div>

                  <div className="space-y-4">
                    {/* Exam Title */}
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1.5">
                        Exam Title <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={examTitle || getDefaultExamTitle()}
                        onChange={(e) => setExamTitle(e.target.value)}
                        placeholder="e.g. MHT_CET Mathematics - Continuity and Differentiability & 3 more"
                        className="w-full px-3.5 py-2 text-xs font-normal rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-all placeholder:text-slate-400"
                      />
                    </div>

                    {/* Row 1: Duration, Total Marks, Pass Marks */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1.5 truncate flex items-center justify-between gap-1">
                          <span>Duration (minutes) <span className="text-red-500">*</span></span>
                          {timingMode !== "combined" && (
                            <span className="text-[10px] font-semibold text-[#324158] bg-[#eaf0f8] px-1.5 py-0.5 rounded-md">
                              {timingMode === "grouped" ? "Grouped Sum" : "Section-Wise Sum"}
                            </span>
                          )}
                        </label>
                        <input
                          type="number"
                          min={5}
                          readOnly={timingMode !== "combined"}
                          value={duration}
                          onChange={(e) => {
                            if (timingMode !== "combined") return
                            const durationMinutes = Number(e.target.value) || 0
                            setDuration(durationMinutes)
                            syncEndSchedule(startDate, startTime24, durationMinutes)
                          }}
                          className={`w-full px-3.5 py-2 text-xs font-normal rounded-xl border border-slate-200 focus:outline-none transition-all ${
                            timingMode !== "combined"
                              ? "bg-slate-100/80 text-slate-700 font-semibold cursor-not-allowed"
                              : "bg-white text-slate-800 focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400"
                          }`}
                        />
                        {timingMode !== "combined" && (
                          <p className="text-[10px] text-slate-500 mt-1">
                            Sum of section/group timers — adjust individual timers in Step 5 Settings.
                          </p>
                        )}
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
                          readOnly
                          disabled
                          value={examTotalMarks}
                          title="Total marks are calculated automatically from the question paper and cannot be changed manually."
                          className="w-full px-3.5 py-2 text-xs font-bold rounded-xl border border-slate-200 bg-slate-100/80 text-slate-700 cursor-not-allowed select-none shadow-2xs focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1.5 truncate flex items-center justify-between gap-1">
                          <span>Pass Marks <span className="text-red-500">*</span></span>
                          {examTotalMarks > 0 && (
                            <span className="text-[10px] font-semibold text-[#324158] bg-[#eaf0f8] px-1.5 py-0.5 rounded-md">
                              {Math.round((passMarks / Math.max(1, examTotalMarks)) * 100)}%
                            </span>
                          )}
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

                    {/* Negative Marking (Same as Other Exams) */}
                    <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800">Negative Marking</span>
                        <input
                          type="checkbox"
                          checked={negativeMarkingEnabled}
                          onChange={(e) => handleToggleNegativeMarking(e.target.checked)}
                          aria-label="Enable Negative Marking"
                          className="w-4 h-4 rounded text-[#26354B] focus:ring-[#26354B] cursor-pointer"
                        />
                      </div>
                      {negativeMarkingEnabled ? (
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs text-slate-600 font-medium">Penalty:</span>
                          <select
                            value={[0.25, 0.33, 0.5, 1, 2].includes(negativeMarkPenalty) ? negativeMarkPenalty : "custom"}
                            onChange={(e) => {
                              if (e.target.value === "custom") {
                                handleNegativePenaltyChange(1.5)
                              } else {
                                handleNegativePenaltyChange(parseFloat(e.target.value))
                              }
                            }}
                            className="h-9 flex-1 min-w-[150px] px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-slate-800 cursor-pointer"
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
                                onChange={(e) =>
                                  handleNegativePenaltyChange(Math.max(0, parseFloat(e.target.value) || 0))
                                }
                                aria-label="Custom negative mark penalty"
                                className="w-16 h-9 px-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 text-center focus:outline-none focus:border-slate-800 tabular-nums"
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

                    {/* About Exam Section */}
                    <ExamAboutField value={examAbout} onChange={setExamAbout} showHelperText={false} />

                    {/* Instructions Section */}
                    <div className="pt-1">
                      <h3 className="text-sm font-semibold text-slate-800 mb-2">
                        Instructions
                      </h3>

                      <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 space-y-2">
                        {instructions.map((inst, idx) => (
                          <div key={idx} className="flex items-start gap-2.5 group">
                            <span className="text-xs sm:text-sm font-normal text-slate-500 shrink-0 mt-0.5">
                              {idx + 1}.
                            </span>
                            <input
                              type="text"
                              value={inst}
                              onChange={(e) => {
                                const next = [...instructions]
                                next[idx] = e.target.value
                                setInstructions(next)
                              }}
                              className="w-full bg-transparent border-0 border-b border-transparent hover:border-slate-200 focus:border-slate-400 px-1 py-0.5 text-xs sm:text-sm font-normal text-slate-700 focus:outline-none transition-colors"
                            />
                            {instructions.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setInstructions((prev) => prev.filter((_, i) => i !== idx))}
                                className="text-slate-400 hover:text-red-500 p-0.5 transition-colors sm:opacity-0 sm:group-hover:opacity-100 cursor-pointer shrink-0"
                                title="Remove guideline"
                              >
                                <X size={14} />
                              </button>
                            )}
                          </div>
                        ))}

                        <button
                          type="button"
                          onClick={() => setInstructions((prev) => [...prev, "New guideline for learners."])}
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
              <div className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-7 shadow-xs flex flex-col justify-between">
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
                        {examOverviewName}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 sm:gap-4 py-1.5 border-b border-slate-100/80">
                      <span className="text-xs font-normal text-slate-500 w-auto sm:w-36 shrink-0">
                        Class
                      </span>
                      <span className="text-xs font-medium text-slate-800 text-left sm:text-right break-words">
                        {classOverviewText}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 sm:gap-4 py-1.5 border-b border-slate-100/80">
                      <span className="text-xs font-normal text-slate-500 w-auto sm:w-36 shrink-0">
                        Subjects
                      </span>
                      <span className="text-xs font-medium text-slate-800 text-left sm:text-right break-words">
                        {subjectsOverviewText}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 sm:gap-4 py-1.5 border-b border-slate-100/80">
                      <span className="text-xs font-normal text-slate-500 w-auto sm:w-36 shrink-0">
                        Chapters
                      </span>
                      <span className="text-xs font-medium text-slate-800 text-left sm:text-right break-words">
                        {chaptersOverviewText}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 sm:gap-4 py-1.5 border-b border-slate-100/80">
                      <span className="text-xs font-normal text-slate-500 w-auto sm:w-36 shrink-0">
                        Question Format
                      </span>
                      <span className="text-xs font-medium text-slate-800 text-left sm:text-right break-words">
                        {questionFormatOverview}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 sm:gap-4 py-1.5 border-b border-slate-100/80">
                      <span className="text-xs font-normal text-slate-500 w-auto sm:w-36 shrink-0">
                        Difficulty Level
                      </span>
                      <span className="text-xs font-medium text-slate-800 text-left sm:text-right break-words">
                        {difficultyOverview}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 sm:gap-4 py-1.5">
                      <span className="text-xs font-normal text-slate-500 w-auto sm:w-36 shrink-0">
                        Negative Marking
                      </span>
                      <span className="text-xs font-medium text-slate-800 text-left sm:text-right break-words">
                        {negativeMarkingEnabled
                          ? `-${negativeMarkPenalty} mark${negativeMarkPenalty === 1 ? "" : "s"} / wrong answer`
                          : "Disabled (No penalty)"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Bottom Summary Stats Strip */}
                <div className="mt-8 rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 sm:p-5 grid grid-cols-3 divide-x divide-slate-200">
                  <div className="text-center px-1 sm:px-2">
                    <p className="text-[10px] sm:text-[11px] font-normal text-slate-500 mb-0.5">Duration</p>
                    <p className="text-sm sm:text-base font-medium text-slate-800">
                      {duration} <span className="text-[10px] sm:text-xs font-normal text-slate-500">min</span>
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
          )}

          {/* ─── STEP 5: EXAM SETTINGS (SCHEDULE & EVALUATION & PROCTORING) ─── */}
          {currentStep === 5 && (() => {
            const startDt = startDate ? getExamStartDateTime({ startDate, startTime: startTime24 }) : null
            const endDt = endDate ? getExamEndDateTime({ endDate, endTime: endTime24 }) : null
            const isInvalidWindow = Boolean(startDt && endDt && endDt.getTime() <= startDt.getTime())

            return (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch lg:min-h-[540px]">
              {/* Left Card: Exam Schedule */}
              <div className="bg-white rounded-3xl border border-slate-200/80 p-4 sm:p-8 shadow-xs relative overflow-hidden flex flex-col justify-between">
                {/* Subtle decorative background wave in top right */}
                <div className="absolute top-0 right-0 w-48 h-32 bg-gradient-to-bl from-[#eaf0f8]/70 to-transparent rounded-bl-full pointer-events-none" />

                <div>
                  {/* ── Exam Timing Mode & Section Duration Control (Both Admin & Student) ── */}
                  <div className="relative z-10 pb-5 mb-5 border-b border-slate-100 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="w-1.5 h-4.5 bg-[#324158] rounded-full inline-block" />
                          <h2 className="text-sm sm:text-base font-semibold tracking-tight text-slate-900">
                            Exam Timing Mode
                          </h2>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#eaf0f8] text-[#324158] text-[11px] font-bold border border-[#324158]/20">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Total: {duration} min</span>
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleTimingModeChange("combined")}
                        className={`text-left p-3 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-2 ${
                          timingMode === "combined"
                            ? "bg-white border-[#324158] ring-1 ring-[#324158] shadow-2xs"
                            : "bg-slate-50/70 border-slate-200 hover:bg-white hover:border-slate-300"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900">Combined</p>
                          <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                            1 timer for all subjects
                          </p>
                        </div>
                        <span
                          className={`w-4 h-4 rounded-full shrink-0 mt-0.5 flex items-center justify-center ${
                            timingMode === "combined" ? "bg-[#324158] text-white" : "border border-slate-300 bg-white"
                          }`}
                        >
                          {timingMode === "combined" && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleTimingModeChange("section_wise")}
                        className={`text-left p-3 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-2 ${
                          timingMode === "section_wise"
                            ? "bg-white border-[#324158] ring-1 ring-[#324158] shadow-2xs"
                            : "bg-slate-50/70 border-slate-200 hover:bg-white hover:border-slate-300"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900">Section-Wise</p>
                          <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                            Separate timer per subject
                          </p>
                        </div>
                        <span
                          className={`w-4 h-4 rounded-full shrink-0 mt-0.5 flex items-center justify-center ${
                            timingMode === "section_wise" ? "bg-[#324158] text-white" : "border border-slate-300 bg-white"
                          }`}
                        >
                          {timingMode === "section_wise" && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleTimingModeChange("grouped")}
                        className={`text-left p-3 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-2 ${
                          timingMode === "grouped"
                            ? "bg-white border-[#324158] ring-1 ring-[#324158] shadow-2xs"
                            : "bg-slate-50/70 border-slate-200 hover:bg-white hover:border-slate-300"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900">Grouped / Hybrid</p>
                          <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                            Combine some, split others
                          </p>
                        </div>
                        <span
                          className={`w-4 h-4 rounded-full shrink-0 mt-0.5 flex items-center justify-center ${
                            timingMode === "grouped" ? "bg-[#324158] text-white" : "border border-slate-300 bg-white"
                          }`}
                        >
                          {timingMode === "grouped" && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                        </span>
                      </button>
                    </div>

                    {timingMode === "combined" ? (
                      <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-2.5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <label className="block text-xs font-semibold text-slate-800">
                              Combined Exam Duration (Minutes)
                            </label>
                            <p className="text-[11px] text-slate-500">
                              Applies across {activeSectionSubjects.join(", ")}. Students can switch subjects freely within this timer.
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <input
                              type="number"
                              min={5}
                              max={600}
                              value={duration}
                              onChange={(e) => {
                                const mins = Math.max(5, Number(e.target.value) || 5)
                                setDuration(mins)
                                syncEndSchedule(startDate, startTime24, mins)
                              }}
                              className="w-24 px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 bg-white text-slate-900 text-center focus:outline-none focus:ring-2 focus:ring-[#324158]/20"
                            />
                            <span className="text-xs font-medium text-slate-500">min</span>
                          </div>
                        </div>
                      </div>
                    ) : timingMode === "grouped" ? (
                      <div className="rounded-2xl border border-slate-200/90 bg-slate-50/60 p-3.5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="text-xs font-semibold text-slate-800 block">
                              Custom Timer Groups (Combine &amp; Separate Subjects)
                            </span>
                            <span className="text-[11px] text-slate-500">
                              Assign subjects into shared or individual timer pools (e.g. 2 Combined + 1 Separate).
                            </span>
                          </div>
                        </div>

                        {activeSectionSubjects.length >= 3 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                              Presets:
                            </span>
                            {activeSectionSubjects.length === 3 && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    applyTimingGroupPreset([
                                      [activeSectionSubjects[0], activeSectionSubjects[1]],
                                      [activeSectionSubjects[2]],
                                    ])
                                  }
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-[#eaf0f8] text-[11px] font-semibold text-[#324158] cursor-pointer transition-colors"
                                >
                                  2 Combined + 1 Separate
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    applyTimingGroupPreset([
                                      [activeSectionSubjects[0]],
                                      [activeSectionSubjects[1], activeSectionSubjects[2]],
                                    ])
                                  }
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-[#eaf0f8] text-[11px] font-semibold text-[#324158] cursor-pointer transition-colors"
                                >
                                  1 Separate + 2 Combined
                                </button>
                              </>
                            )}
                            {activeSectionSubjects.length >= 4 && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    applyTimingGroupPreset([
                                      [activeSectionSubjects[0], activeSectionSubjects[1]],
                                      [activeSectionSubjects[2]],
                                      activeSectionSubjects.slice(3),
                                    ])
                                  }
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-[#eaf0f8] text-[11px] font-semibold text-[#324158] cursor-pointer transition-colors"
                                >
                                  2 Combined + 2 Separate
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    applyTimingGroupPreset([
                                      activeSectionSubjects.slice(0, 3),
                                      activeSectionSubjects.slice(3),
                                    ])
                                  }
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-[#eaf0f8] text-[11px] font-semibold text-[#324158] cursor-pointer transition-colors"
                                >
                                  3 Combined + 1 Separate
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    applyTimingGroupPreset([
                                      [activeSectionSubjects[0], activeSectionSubjects[1]],
                                      activeSectionSubjects.slice(2),
                                    ])
                                  }
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-[#eaf0f8] text-[11px] font-semibold text-[#324158] cursor-pointer transition-colors"
                                >
                                  2 Combined + 2 Combined
                                </button>
                              </>
                            )}
                          </div>
                        )}

                        <div className="space-y-2.5">
                          {reconciledTimingGroups.map((grp, gIdx) => (
                            <div
                              key={grp.id}
                              className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs space-y-2.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="px-2 py-0.5 rounded-md bg-[#eaf0f8] text-[#324158] text-[10px] font-bold uppercase tracking-wider shrink-0">
                                    Timer {gIdx + 1}
                                  </span>
                                  <span className="text-xs font-semibold text-slate-900 truncate">
                                    {grp.subjects.join(" + ")}
                                  </span>
                                  <span className="text-[10px] font-medium text-slate-400">
                                    ({grp.subjects.length > 1 ? "Combined Pool" : "Dedicated Timer"})
                                  </span>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <input
                                    type="number"
                                    min={1}
                                    max={360}
                                    value={grp.duration}
                                    onChange={(e) =>
                                      handleGroupDurationChange(grp.id, Number(e.target.value) || 1)
                                    }
                                    className="w-16 px-2 py-1 text-xs font-bold rounded-lg border border-slate-200 bg-slate-50/70 text-slate-900 text-center focus:outline-none focus:ring-2 focus:ring-[#324158]/20 focus:bg-white"
                                  />
                                  <span className="text-[11px] font-medium text-slate-500">min</span>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                {activeSectionSubjects.map((sub) => {
                                  const inThisGroup = grp.subjects.includes(sub)
                                  return (
                                    <div key={sub} className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (!inThisGroup) {
                                            handleMoveSubjectToGroup(sub, grp.id)
                                          } else if (grp.subjects.length > 1) {
                                            handleSplitSubjectToNewGroup(sub)
                                          }
                                        }}
                                        title={
                                          inThisGroup
                                            ? grp.subjects.length > 1
                                              ? `Click to split ${sub} into its own separate timer`
                                              : `${sub} is in this timer`
                                            : `Click to combine ${sub} into Timer ${gIdx + 1}`
                                        }
                                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer ${
                                          inThisGroup
                                            ? "bg-[#324158] text-white border-[#324158]"
                                            : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-white hover:border-[#324158]/40"
                                        }`}
                                      >
                                        {inThisGroup ? (
                                          <Check className="w-3 h-3 shrink-0" />
                                        ) : (
                                          <Plus className="w-3 h-3 shrink-0 text-slate-400" />
                                        )}
                                        <span>{sub}</span>
                                        {inThisGroup && grp.subjects.length > 1 && (
                                          <span className="ml-0.5 text-[9px] text-white/75 underline">
                                            Split
                                          </span>
                                        )}
                                      </button>
                                    </div>
                                  )
                                })}
                              </div>
                            </div>
                          ))}
                        </div>

                        <p className="text-[11px] text-slate-600 flex items-center justify-between pt-1 border-t border-slate-200/70">
                          <span>Combined Total across {reconciledTimingGroups.length} timer group(s):</span>
                          <strong className="text-[#324158]">{groupedTotalDuration} Minutes</strong>
                        </p>
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-slate-200/90 bg-slate-50/60 p-3.5 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-800">
                            Set Minutes Per Subject Section
                          </span>
                          {activeSectionSubjects.length > 1 && (
                            <button
                              type="button"
                              onClick={handleDistributeSectionDurationsEvenly}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-[#324158] cursor-pointer transition-colors"
                            >
                              Distribute Equally
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {activeSectionSubjects.map((sub) => {
                            const selectedPool = generatedQuestions.filter((q) =>
                              selectedQuestionIds.has(q.id)
                            )
                            const subQs = selectedPool.filter(
                              (q) =>
                                String(q.subject || activeSubjectTab || selectedSubject || "Physics") === sub
                            )
                            const secMins = Math.max(1, Math.round(Number(sectionDurations[sub]) || 15))
                            return (
                              <div
                                key={sub}
                                className="flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl border border-slate-200 bg-white shadow-2xs"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-slate-800 truncate">{sub}</p>
                                  <p className="text-[10px] text-slate-500">
                                    {subQs.length > 0 ? `${subQs.length} Questions` : "Subject Section"}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <input
                                    type="number"
                                    min={1}
                                    max={360}
                                    value={secMins}
                                    onChange={(e) =>
                                      handleSectionDurationChange(sub, Number(e.target.value) || 1)
                                    }
                                    className="w-16 px-2 py-1.5 text-xs font-bold rounded-lg border border-slate-200 bg-slate-50/50 text-slate-900 text-center focus:outline-none focus:ring-2 focus:ring-[#324158]/20 focus:bg-white"
                                  />
                                  <span className="text-[11px] font-medium text-slate-500">min</span>
                                </div>
                              </div>
                            )
                          })}
                        </div>

                        <p className="text-[11px] text-slate-600 flex items-center justify-between pt-1 border-t border-slate-200/70">
                          <span>Combined Total across {activeSectionSubjects.length} section(s):</span>
                          <strong className="text-[#324158]">{sectionTotalDuration} Minutes</strong>
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="mb-5 relative z-10">
                    <h2 className="text-base sm:text-lg font-medium tracking-tight text-slate-900">
                      {isStudent ? "Self-Practice Availability" : "Exam Schedule"}
                    </h2>
                    {isStudent && (
                      <p className="text-xs text-slate-500 mt-0.5">
                        Practice exams are available to attempt immediately after saving.
                      </p>
                    )}
                  </div>

                  {isStudent ? (
                    <div className="relative z-10 space-y-4">
                      <div className="p-4 rounded-2xl bg-[#eaf0f8] border border-[#324158]/20 space-y-2">
                        <div className="flex items-center gap-2 text-sm font-semibold text-[#324158]">
                          <CheckCircle2 className="w-4 h-4 text-[#324158] shrink-0" />
                          <span>Instant Launch Mode Enabled</span>
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          Your custom Entrance Exam is private to your Student Portal and opens immediately after creation. Detailed solutions and topic analytics unlock right after you finish.
                        </p>
                      </div>
                      <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-between text-xs">
                        <span className="text-slate-600 font-medium">Practice Quota Usage</span>
                        <span className="font-bold text-[#324158]">
                          {examCount + 1} / {maxExams} after creation
                        </span>
                      </div>
                    </div>
                  ) : (
                  <div className="space-y-6 relative z-10">
                    <div>
                      <div className="flex items-center gap-2 mb-3">
                        <span className="w-1.5 h-4.5 bg-[#324158] rounded-full inline-block" />
                        <h3 className="text-sm font-semibold text-slate-800 tracking-tight">Start Date &amp; Time</h3>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                        <div
                          onClick={() => openDatePicker(startDateInputRef.current)}
                          className="relative flex-1 min-w-[140px] cursor-pointer group"
                        >
                          <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:border-[#324158]/50 group-hover:bg-slate-50/80 transition-all shadow-2xs">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Calendar className="w-4 h-4 text-[#324158] shrink-0" />
                              <span className="text-xs sm:text-sm font-medium text-slate-800 truncate">{formatDateDisplay(startDate)}</span>
                            </div>
                            <span className="text-[10px] font-medium text-[#324158] bg-[#eaf0f8] px-2 py-0.5 rounded-md border border-[#324158]/20 shrink-0">Select Date</span>
                          </div>
                          <input
                            ref={startDateInputRef}
                            type="date"
                            value={startDate}
                            onChange={(e) => {
                              const date = e.target.value
                              setStartDate(date)
                              syncEndSchedule(date, startTime24, duration)
                            }}
                            className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                          />
                        </div>

                        <div className="flex items-center gap-2 w-full sm:w-auto">
                          <div className="relative flex-1 sm:w-20 sm:flex-none">
                            <select
                              value={startHour}
                              onChange={(e) => {
                                const hour = e.target.value
                                setStartHour(hour)
                                syncEndSchedule(startDate, to24hTime(hour, startMinute, startPeriod), duration)
                              }}
                              className="w-full appearance-none px-3.5 py-2.5 text-xs sm:text-sm font-normal rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-all cursor-pointer pr-7 shadow-2xs"
                            >
                              {["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"].map((hour) => (
                                <option key={hour} value={hour}>{hour}</option>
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
                                syncEndSchedule(startDate, to24hTime(startHour, minute, startPeriod), duration)
                              }}
                              className="w-full appearance-none px-3.5 py-2.5 text-xs sm:text-sm font-normal rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-all cursor-pointer pr-7 shadow-2xs"
                            >
                              {getMinuteOptions(startMinute).map((minute) => (
                                <option key={minute} value={minute}>{minute}</option>
                              ))}
                            </select>
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          </div>
                          <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50/70 p-1 shadow-2xs shrink-0">
                            {(["AM", "PM"] as const).map((period) => (
                              <button
                                key={period}
                                type="button"
                                onClick={() => {
                                  setStartPeriod(period)
                                  syncEndSchedule(startDate, to24hTime(startHour, startMinute, period), duration)
                                }}
                                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                                  startPeriod === period ? "bg-[#324158] text-white shadow-2xs" : "text-slate-500 hover:text-slate-800"
                                }`}
                              >
                                {period}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center gap-2 mb-3">
                        <span className="w-1.5 h-4.5 bg-[#324158] rounded-full inline-block" />
                        <h3 className="text-sm font-semibold text-slate-800 tracking-tight">End Date &amp; Time</h3>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                        <div
                          onClick={() => openDatePicker(endDateInputRef.current)}
                          className="relative flex-1 min-w-[140px] cursor-pointer group"
                        >
                          <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:border-[#324158]/50 group-hover:bg-slate-50/80 transition-all shadow-2xs">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Calendar className="w-4 h-4 text-[#324158] shrink-0" />
                              <span className="text-xs sm:text-sm font-medium text-slate-800 truncate">{formatDateDisplay(endDate)}</span>
                            </div>
                            <span className="text-[10px] font-medium text-[#324158] bg-[#eaf0f8] px-2 py-0.5 rounded-md border border-[#324158]/20 shrink-0">Select Date</span>
                          </div>
                          <input
                            ref={endDateInputRef}
                            type="date"
                            value={endDate}
                            min={startDate || undefined}
                            onChange={(e) => setEndDate(e.target.value)}
                            className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                          />
                        </div>

                        <div className="flex items-center gap-2 w-full sm:w-auto">
                          <div className="relative flex-1 sm:w-20 sm:flex-none">
                            <select
                              value={endHour}
                              onChange={(e) => setEndHour(e.target.value)}
                              className="w-full appearance-none px-3.5 py-2.5 text-xs sm:text-sm font-normal rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition-all cursor-pointer pr-7 shadow-2xs"
                            >
                              {["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"].map((hour) => (
                                <option key={hour} value={hour}>{hour}</option>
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
                              {getMinuteOptions(endMinute).map((minute) => (
                                <option key={minute} value={minute}>{minute}</option>
                              ))}
                            </select>
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          </div>
                          <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50/70 p-1 shadow-2xs shrink-0">
                            {(["AM", "PM"] as const).map((period) => (
                              <button
                                key={period}
                                type="button"
                                onClick={() => setEndPeriod(period)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                                  endPeriod === period ? "bg-[#324158] text-white shadow-2xs" : "text-slate-500 hover:text-slate-800"
                                }`}
                              >
                                {period}
                              </button>
                            ))}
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
                  )}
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
            )
          })()}

          {/* ─── STEP 6: PUBLISH & CONFIRMATION ─── */}
          {currentStep === 6 && (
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
                    {examTitle || getDefaultExamTitle()}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5 font-normal">
                    {examOverviewName} • {classOverviewText}
                  </p>
                </div>

                <div className="p-4 rounded-2xl border border-slate-200/90 bg-white">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block mb-1.5">
                    QUESTIONS &amp; MARKS
                  </span>
                  <p className="text-xs sm:text-sm font-bold text-slate-900">
                    {selectedQuestionIds.size > 0 ? selectedQuestionIds.size : totalQuestions} Questions
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5 font-normal">
                    {examTotalMarks} Marks • {duration} min (
                    {timingMode === "section_wise"
                      ? "Section-Wise"
                      : timingMode === "grouped"
                        ? "Grouped Timers"
                        : "Combined"}
                    )
                  </p>
                  {timingMode === "section_wise" && activeSectionSubjects.length > 0 && (
                    <p className="text-[11px] text-[#324158] mt-1 font-medium">
                      {activeSectionSubjects
                        .map((sub) => `${sub}: ${Math.max(1, Math.round(Number(sectionDurations[sub]) || 15))}m`)
                        .join(" • ")}
                    </p>
                  )}
                  {timingMode === "grouped" && reconciledTimingGroups.length > 0 && (
                    <p className="text-[11px] text-[#324158] mt-1 font-medium">
                      {reconciledTimingGroups
                        .map((grp) => `${grp.subjects.join(" + ")}: ${grp.duration}m`)
                        .join(" • ")}
                    </p>
                  )}
                </div>

                <div className="p-4 rounded-2xl border border-slate-200/90 bg-white">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block mb-1.5">
                    {isStudent ? "AVAILABILITY" : "SCHEDULED WINDOW"}
                  </span>
                  <p className="text-xs sm:text-sm font-bold text-slate-900">
                    {isStudent ? "Immediate Access" : formatDateDisplay(startDate)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5 font-normal">
                    {isStudent
                      ? "Self-Practice Test · Instant Results"
                      : `${startHour}:${startMinute} ${startPeriod} – ${endHour}:${endMinute} ${endPeriod}`}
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
                  onClick={() => {
                    setCurrentStep(5)
                    window.scrollTo({ top: 0, behavior: "smooth" })
                  }}
                  disabled={creatingExam}
                  className="px-5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-xs shadow-2xs transition-all cursor-pointer disabled:opacity-40"
                >
                  Back
                </button>

                <button
                  type="button"
                  onClick={handleSaveAsExam}
                  disabled={creatingExam || selectedQuestionIds.size === 0}
                  className="px-5 py-2 rounded-xl bg-[#0B192C] hover:bg-[#1E293B] text-white font-semibold text-xs shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:shadow-md active:scale-[0.99]"
                >
                  {creatingExam ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>{isStudent ? "Creating..." : editingExamId ? "Updating..." : "Publishing..."}</span>
                    </>
                  ) : (
                    <span>{isStudent ? "Create Practice Exam" : editingExamId ? "Update Exam Paper" : "Publish Exam"}</span>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* ─── Bottom Navigation Actions (Steps 1 to 5) ─── */}
          {currentStep <= 5 && (
            <div className="fixed bottom-0 left-0 lg:left-[272px] right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-4px_25px_rgba(0,0,0,0.08)] py-3 px-4 sm:px-8 transition-all">
              <div className="mx-auto max-w-[1400px] flex items-center justify-between gap-2 sm:gap-3 w-full">
            <button
              type="button"
              onClick={() => {
                if (currentStep > 1) {
                  setCurrentStep((step) => step - 1)
                  window.scrollTo({ top: 0, behavior: "smooth" })
                } else {
                  router.push("/admin/exams")
                }
              }}
                  className="px-4 sm:px-6 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 font-medium text-xs sm:text-sm hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer shrink-0 flex items-center gap-1.5"
            >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back</span>
            </button>

            {currentStep === 1 && (
                  <div className="flex items-center gap-2.5">
                    {generatedQuestions.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setCurrentStep(3)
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
                onClick={() => setCurrentStep(2)}
                disabled={selectedSubjects.length === 0}
                className="px-4 sm:px-6 py-2.5 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-white font-medium text-xs sm:text-sm flex items-center gap-2 shadow-sm transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <span>Next Step</span>
                <ArrowRight className="w-4 h-4" />
              </button>
                  </div>
            )}

            {currentStep === 2 && (
              <div className="flex items-center gap-2 flex-wrap justify-end">
                {errorMsg && (
                  <span className="text-xs text-red-600 font-medium bg-red-50 border border-red-200 px-3 py-1.5 rounded-lg max-w-xs truncate">
                    {errorMsg}
                  </span>
                )}
                    {generatedQuestions.length > 0 && (
                <button
                  type="button"
                        onClick={() => {
                          if (window.confirm("Are you sure you want to re-create questions? This will replace your current questions.")) {
                            if (generationMode === "bank" && bankSubMode === "shift_paper") {
                              void handleLoadShiftPaper()
                            } else if (generationMode === "bank") {
                              void handleLoadChapterWiseQuestions()
                            } else {
                              handleGenerate()
                            }
                          }
                        }}
                        disabled={isGenerating || !isStep2Valid}
                        className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 font-semibold text-xs sm:text-sm flex items-center gap-2 shadow-2xs transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isGenerating ? "animate-spin" : ""}`} />
                        <span>Re-create Questions</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (generatedQuestions.length > 0) {
                          setCurrentStep(3)
                          window.scrollTo({ top: 0, behavior: "smooth" })
                        } else if (generationMode === "bank" && bankSubMode === "shift_paper") {
                          if (!hasReviewedShiftSubjectCounts && selectedShiftObjects.length > 0) {
                            const panel = document.getElementById("shift-subject-counts-panel")
                            if (panel) {
                              panel.scrollIntoView({ behavior: "smooth", block: "center" })
                            }
                            setHasReviewedShiftSubjectCounts(true)
                          } else {
                            void handleLoadShiftPaper()
                          }
                        } else if (generationMode === "bank") {
                          void handleLoadChapterWiseQuestions()
                        } else if (generationMode === "auto") {
                          openAutoGenerateConfirm()
                        } else {
                          handleGenerate()
                        }
                      }}
                      disabled={
                        isGenerating ||
                        (generatedQuestions.length === 0 &&
                          (generationMode === "bank" && bankSubMode === "shift_paper"
                            ? selectedShiftObjects.length === 0 ||
                              (hasReviewedShiftSubjectCounts && totalPlannedShiftQuestions <= 0)
                            : !isStep2Valid))
                      }
                      title={
                        generatedQuestions.length === 0 &&
                        generationMode === "bank" &&
                        bankSubMode === "shift_paper" &&
                        selectedShiftObjects.length === 0
                          ? "Select one or more papers above"
                          : generatedQuestions.length === 0 &&
                              generationMode === "bank" &&
                              bankSubMode === "shift_paper" &&
                              !hasReviewedShiftSubjectCounts
                            ? "Scroll down to review per-subject question counts before loading"
                          : generatedQuestions.length === 0 && !isStep2Valid
                            ? validationErrors[0] || "Please resolve configuration alignment issues before proceeding"
                            : "Proceed to next step"
                      }
                      className="px-6 py-2.5 rounded-xl bg-[#324158] hover:bg-[#253244] text-white font-semibold text-xs sm:text-sm flex items-center gap-2 shadow-md hover:shadow-lg transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.99]"
                >
                  {isGenerating ? (
                    <>
                          <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>
                        {generationMode === "bank"
                          ? "Loading Questions (Zero AI)..."
                          : generationStep === 1
                            ? "Analyzing PYQs..."
                            : generationStep === 2
                              ? "Generating Questions..."
                              : "Validating Questions..."}
                      </span>
                    </>
                  ) : (
                    <>
                          {generationMode === "auto" && generatedQuestions.length === 0 && (
                            <Sparkles className="w-4 h-4 text-white" />
                          )}
                          <span>
                            {generatedQuestions.length > 0
                              ? `Next: View Questions (${generatedQuestions.length})`
                              : generationMode === "auto"
                              ? `Auto Generate Test (${totalQuestions} Q)`
                              : generationMode === "bank" && bankSubMode === "shift_paper"
                              ? selectedShiftObjects.length === 0
                                ? "Load Selected Paper(s)"
                                : !hasReviewedShiftSubjectCounts
                                  ? `Next: Set Questions (${selectedShiftObjects.length} ${selectedShiftObjects.length === 1 ? "Paper" : "Papers"})`
                                  : selectedShiftObjects.length > 1
                                    ? `Load ${selectedShiftObjects.length} Papers (${totalPlannedShiftQuestions} Q)`
                                    : `Load Paper (${totalPlannedShiftQuestions} Q)`
                              : generationMode === "bank"
                              ? `Load Chapter Questions (${totalQuestions} Q)`
                              : "Next Step"}
                          </span>
                          <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            )}

            {currentStep === 3 && (
                  <div className="flex items-center gap-2 sm:gap-3 justify-end">
                    {generatedQuestions.length > 0 && (
                      <span className="hidden xl:inline-flex text-xs font-semibold text-slate-500 bg-slate-100/90 px-3 py-1.5 rounded-full border border-slate-200/80 mr-1">
                        {selectedQuestionIds.size} of {generatedQuestions.length} Selected
                      </span>
                    )}

              <button
                type="button"
                onClick={() => {
                        setPrintMode("student")
                        setPrintModalOpen(true)
                      }}
                      disabled={isGenerating || generatedQuestions.length === 0}
                      className="hidden lg:inline-flex px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-medium text-xs sm:text-sm items-center gap-1.5 sm:gap-2 shadow-xs transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      title="Print question paper for aspirants (Without Solutions)"
                    >
                      <Printer className="w-4 h-4 text-[#324158] shrink-0" />
                      <span>Print Aspirant Copy</span>
                    </button>

                    {!isStudent && (
                      <button
                        type="button"
                        onClick={() => {
                          setPrintMode("teacher")
                          setPrintModalOpen(true)
                        }}
                        disabled={isGenerating || generatedQuestions.length === 0}
                        className="hidden lg:inline-flex px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-medium text-xs sm:text-sm items-center gap-1.5 sm:gap-2 shadow-xs transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        title="Print question paper with complete solutions and answer key"
                      >
                        <FileText className="w-4 h-4 text-[#324158] shrink-0" />
                        <span>Print Teacher Copy</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (isGenerating) return
                        setInstructions((prev) => {
                          const base = prev && prev.length > 0 ? prev : [
                            "Read all questions carefully before answering.",
                            "Do not switch tabs or exit the exam screen during the test.",
                            "Ensure you have completed all required questions before finishing the exam.",
                          ]
                          if (negativeMarkingEnabled) {
                            const negText = `Negative marking: -${negativeMarkPenalty} marks will be deducted for each incorrect response.`
                            const hasNeg = base.some((i) => i.toLowerCase().includes("negative marking"))
                            if (!hasNeg) return [...base, negText]
                            return base.map((i) => (i.toLowerCase().includes("negative marking") ? negText : i))
                          } else {
                            return base.filter((i) => !i.toLowerCase().includes("negative marking"))
                          }
                        })
                  setCurrentStep(4)
                  window.scrollTo({ top: 0, behavior: "smooth" })
                }}
                      disabled={isGenerating || selectedQuestionIds.size === 0}
                      className="px-4 sm:px-7 py-2.5 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-white font-medium text-xs sm:text-sm flex items-center gap-2 shadow-md transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:shadow-lg active:scale-[0.99] shrink-0"
                    >
                      {isGenerating ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-white" />
                          <span>Generating ({generatedQuestions.length}/{totalQuestions})...</span>
                        </>
                      ) : (
                        <>
                <span>Next: Exam Details</span>
                <ArrowRight className="w-4 h-4" />
                        </>
                      )}
              </button>
                  </div>
            )}

            {currentStep === 4 && (
              <button
                type="button"
                onClick={() => {
                  setCurrentStep(5)
                  window.scrollTo({ top: 0, behavior: "smooth" })
                }}
                className="px-4 sm:px-7 py-2.5 sm:py-3 rounded-xl bg-[#0B192C] hover:bg-[#1E293B] text-white font-medium text-xs sm:text-sm flex items-center gap-2 shadow-md transition-all cursor-pointer hover:shadow-lg active:scale-[0.99]"
              >
                <span>Next: Settings</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            {currentStep === 5 && (
              <button
                type="button"
                onClick={() => {
                  setCurrentStep(6)
                  window.scrollTo({ top: 0, behavior: "smooth" })
                }}
                className="px-4 sm:px-7 py-2.5 sm:py-3 rounded-xl bg-[#0B192C] hover:bg-[#1E293B] text-white font-medium text-xs sm:text-sm flex items-center gap-2 shadow-md transition-all cursor-pointer hover:shadow-lg active:scale-[0.99]"
              >
                <span>Next: Publish</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

          </div>
            </div>
          )}
      </div>
    </div>

      {/* ─── Inline Edit Question Modal ─── */}
      {editingQuestion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/40 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-2xl bg-white rounded-2xl p-4 sm:p-6 shadow-2xl border border-gray-200 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <h3 className="text-sm font-semibold text-[#324158]">Edit Question Details</h3>
              <button
                onClick={() => setEditingQuestion(null)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer p-1"
              >
                <X size={18} />
              </button>
            </div>

            <div>
              <label className="text-xs font-medium text-gray-700 block mb-1">
                Question Statement (LaTeX supported with $...$):
              </label>
              <textarea
                rows={3}
                value={editingQuestion.questionText}
                onChange={(e) =>
                  setEditingQuestion({ ...editingQuestion, questionText: e.target.value })
                }
                className="w-full p-3 text-xs sm:text-sm rounded-xl border border-gray-200 bg-gray-50/50 text-[#324158] font-mono focus:outline-none focus:border-[#2D3A4A]"
              />
            </div>

            {(editingQuestion.type === "descriptive" || getQuestionFormat(editingQuestion) === "descriptive") ? (
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-medium text-gray-700 block mb-1">
                    Model / Reference Answer (Evaluated by AI Examiner):
                  </label>
                  <textarea
                    rows={4}
                    value={editingQuestion.correctAnswer || ""}
                    onChange={(e) =>
                      setEditingQuestion({ ...editingQuestion, correctAnswer: e.target.value })
                    }
                    placeholder="Provide the expected theoretical concepts, derivation steps, or key points..."
                    className="w-full p-3 text-xs sm:text-sm rounded-xl border border-gray-200 bg-gray-50/50 text-[#324158] font-mono focus:outline-none focus:border-[#2D3A4A]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-gray-700 block mb-1">
                      Marks:
                    </label>
                    <input
                      type="number"
                      value={editingQuestion.marks || 5}
                      onChange={(e) =>
                        setEditingQuestion({ ...editingQuestion, marks: Number(e.target.value) || 0 })
                      }
                      className="w-full p-2 text-xs rounded-lg border border-gray-200 bg-white text-[#324158] focus:outline-none focus:border-[#2D3A4A]"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-gray-700 block mb-1">
                      Approx. Word Limit:
                    </label>
                    <input
                      type="number"
                      value={editingQuestion.wordLimit || 150}
                      onChange={(e) =>
                        setEditingQuestion({ ...editingQuestion, wordLimit: Number(e.target.value) || 0 })
                      }
                      className="w-full p-2 text-xs rounded-lg border border-gray-200 bg-white text-[#324158] focus:outline-none focus:border-[#2D3A4A]"
                    />
                  </div>
                </div>
              </div>
            ) : (
            <div className="space-y-2.5">
              <label className="text-xs font-medium text-gray-700 block">
                Options &amp; Correct Answer:
              </label>
                {(editingQuestion.options || []).map((opt, i) => {
                  const letter = ["A", "B", "C", "D"][i]
                  const isMulti = editingQuestion.questionFormat === "mcq_multi" || editingQuestion.questionFormat === "mcq_multiple" || (Array.isArray(editingQuestion.correctAnswer) && editingQuestion.correctAnswer.length > 1)
                  const isOptSelected = Array.isArray(editingQuestion.correctAnswer)
                    ? (editingQuestion.correctAnswer.includes(letter) || editingQuestion.correctAnswer.includes(opt))
                    : (editingQuestion.correctAnswer === opt || editingQuestion.correctAnswer === letter)

                  return (
                <div key={i} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <div className="flex items-center gap-2 flex-1">
                    <span className="w-6 text-xs font-medium text-gray-500 shrink-0">
                          {letter}:
                    </span>
                    <input
                      type="text"
                      value={opt}
                      onChange={(e) => {
                            const newOpts = [...(editingQuestion.options || [])]
                        newOpts[i] = e.target.value
                        setEditingQuestion({
                          ...editingQuestion,
                          options: newOpts,
                        })
                      }}
                          className="flex-1 p-2 text-xs rounded-lg border border-gray-200 bg-white text-[#324158] font-mono focus:outline-none focus:border-[#2D3A4A]"
                    />
                  </div>
                  <button
                    type="button"
                        onClick={() => {
                          if (isMulti) {
                            const cur = Array.isArray(editingQuestion.correctAnswer)
                              ? [...editingQuestion.correctAnswer]
                              : [String(editingQuestion.correctAnswer || "A")]
                            const exists = cur.includes(letter) || cur.includes(opt)
                            const next = exists ? cur.filter(x => x !== letter && x !== opt) : [...cur, letter]
                            setEditingQuestion({ ...editingQuestion, correctAnswer: next.length > 0 ? next : [letter] })
                          } else {
                            setEditingQuestion({ ...editingQuestion, correctAnswer: letter })
                          }
                        }}
                    className={`self-end sm:self-auto px-3 py-1.5 text-xs rounded-lg font-medium transition-colors cursor-pointer shrink-0 ${
                          isOptSelected
                        ? "bg-[#324158] text-white"
                        : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                    }`}
                  >
                        {isOptSelected ? "Correct Answer" : "Set Correct"}
                  </button>
                </div>
                  )
                })}
            </div>
            )}

            <div>
              <label className="text-xs font-medium text-gray-700 block mb-1">
                Step-by-Step Solution / Explanation:
              </label>
              <textarea
                rows={3}
                value={editingQuestion.explanation}
                onChange={(e) =>
                  setEditingQuestion({ ...editingQuestion, explanation: e.target.value })
                }
                className="w-full p-3 text-xs sm:text-sm rounded-xl border border-gray-200 bg-gray-50/50 text-[#324158] font-mono focus:outline-none focus:border-[#2D3A4A]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setEditingQuestion(null)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-medium text-gray-600 hover:bg-gray-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleSaveEdit(editingQuestion)}
                className="px-5 py-2 rounded-xl bg-[#2D3A4A] text-white text-xs font-medium hover:bg-[#1e2a38] cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Auto Generate Test — Exam Details & Confirmation Modal */}
      {autoConfirmModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-2xl bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
            {/* Modal Header */}
            <div className="px-5 sm:px-6 py-4 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#26354B] text-white flex items-center justify-center shrink-0 shadow-xs">
                  <Sparkles className="w-4 h-4 text-white" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">
                    Auto Generate Test — Confirm Exam Details
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-500">
                    Review exam configuration, subjects, and syllabus coverage before generating questions.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAutoConfirmModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 sm:p-6 overflow-y-auto space-y-5">
              {/* Quick Context Badges */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 font-semibold text-slate-800">
                  {examOverviewName}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-[#eaf0f8] border border-[#324158]/20 font-medium text-[#324158]">
                  Class: {classOverviewText}
                  {selectedGrade === "both" ? ` (11th: ${class11Weightage}% | 12th: ${class12Weightage}%)` : ""}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-[#eaf0f8] border border-[#324158]/20 font-medium text-[#324158]">
                  {selectedChapters.length > 0
                    ? `${selectedChapters.length} Syllabus Chapters`
                    : selectedTopics.length > 0
                    ? `${selectedTopics.length} Custom Topics`
                    : "Uploaded Syllabus PDF"}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 font-medium text-slate-700">
                  {negativeMarkingEnabled
                    ? `Negative Marking: -${negativeMarkPenalty}`
                    : "No Negative Marking"}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-[#eaf0f8] border border-[#324158]/20 font-medium text-[#324158]">
                  {!focusPYQ
                    ? "Concept Practice (PYQ Off)"
                    : selectedPyqYears.length > 0
                      ? `PYQ Years: ${selectedPyqYears.slice(0, 4).join(", ")}${selectedPyqYears.length > 4 ? ` +${selectedPyqYears.length - 4}` : ""}`
                      : "No PYQ Year Selected"}
                </span>
              </div>

              {/* Editable Exam Details */}
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-4 space-y-3.5">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Exam Title
                  </label>
                  <input
                    type="text"
                    value={autoDraftTitle}
                    onChange={(e) => setAutoDraftTitle(e.target.value)}
                    placeholder="Enter exam title..."
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#26354B]/15"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Duration (Mins)
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={600}
                      value={autoDraftDuration}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => {
                        setAutoDurTouched(true)
                        setAutoDraftDuration(Math.max(5, Number(e.target.value) || 5))
                      }}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#26354B]/15"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Pass Marks
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={Math.max(1, totalMarks)}
                      value={autoDraftPassMarks}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => {
                        setAutoPassTouched(true)
                        setAutoDraftPassMarks(Math.max(0, Math.min(totalMarks, Number(e.target.value) || 0)))
                      }}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#26354B]/15"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Difficulty
                    </label>
                    <select
                      value={difficulty}
                      onChange={(e) => setDifficulty(e.target.value as any)}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#26354B]/15"
                    >
                      <option value="balanced">Balanced Mix</option>
                      <option value="easy">Easy</option>
                      <option value="medium">Medium</option>
                      <option value="hard">Hard</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Subject Breakdown Table */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="grid grid-cols-12 gap-2 px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  <span className="col-span-4">Subject</span>
                  <span className="col-span-3 text-center">Questions</span>
                  <span className="col-span-3 text-center">Auto Split</span>
                  <span className="col-span-2 text-right">Marks</span>
                </div>
                <div className="divide-y divide-slate-100 bg-white">
                  {selectedSubjects.map((sub) => {
                    const subCfg = subjectDist[sub] || { questions: 0, marksPerQuestion: 1, marks: 0 }
                    const autoRows = buildAutoSubjectTypes(
                      sub,
                      subCfg.questions,
                      subCfg.marks,
                      subCfg.marksPerQuestion || currentExamMeta.defaultMarksPerQuestion
                    )
                    const mcqCnt = autoRows.find((r) => r.formatId === "mcq")?.count || 0
                    const diagCnt = autoRows.find((r) => r.formatId === "diagram")?.count || 0
                    const subChapterCount = getChapters(selectedExam, selectedGrade, sub).filter((c) =>
                      selectedChapters.includes(c.name)
                    ).length

                    return (
                      <div key={sub} className="grid grid-cols-12 gap-2 px-4 py-2.5 items-center text-xs">
                        <div className="col-span-4 min-w-0">
                          <div className="font-bold text-slate-800 truncate">{sub}</div>
                          <div className="text-[10px] text-slate-500">
                            {subChapterCount > 0 ? `${subChapterCount} chapters` : "Topics / Syllabus"}
                          </div>
                        </div>
                        <div className="col-span-3 flex justify-center">
                          <input
                            type="number"
                            min={0}
                            max={200}
                            value={subCfg.questions}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => {
                              updateSubjectTotalQuestions(sub, e.target.value)
                            }}
                            aria-label={`Confirm ${sub} questions`}
                            className="w-20 h-8 px-2 text-center rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#26354B]/15"
                          />
                        </div>
                        <div className="col-span-3 text-center text-[11px] text-slate-600 font-medium">
                          {diagCnt > 0 ? `${mcqCnt} MCQ + ${diagCnt} Diag` : `${mcqCnt} MCQ`}
                        </div>
                        <div className="col-span-2 text-right font-bold text-slate-900">
                          {subCfg.marks}
                        </div>
                      </div>
                    )
                  })}
                </div>
                <div className="grid grid-cols-12 gap-2 px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-xs font-bold text-slate-900 items-center">
                  <span className="col-span-4">Total Paper Blueprint</span>
                  <span className="col-span-3 text-center">{totalQuestions} Q</span>
                  <span className="col-span-3 text-center text-[11px] font-medium text-slate-600">
                    Pass: {autoDraftPassMarks}m
                  </span>
                  <span className="col-span-2 text-right">{totalMarks} Marks</span>
                </div>
              </div>

              {(totalQuestions <= 0 ||
                totalQuestions > 200 ||
                (focusPYQ && selectedPyqYears.length === 0) ||
                (selectedGrade === "both" &&
                  (Number(class11Weightage) || 0) + (Number(class12Weightage) || 0) !== 100)) && (
                <div className="rounded-xl border border-[#324158]/20 bg-[#eaf0f8] px-3.5 py-2.5 text-xs text-[#324158] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-[#324158] shrink-0" />
                    <span>
                      {totalQuestions <= 0
                        ? "Please allocate at least 1 question across your selected subjects."
                        : totalQuestions > 200
                        ? "Auto Generate Test supports up to 200 questions per exam."
                        : focusPYQ && selectedPyqYears.length === 0
                        ? "Please select at least one PYQ year in Step 2 (or enable All 10 Years)."
                        : "Class 11 and Class 12 weightage must add up to 100%."}
                    </span>
                  </div>
                  {focusPYQ && selectedPyqYears.length === 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedPyqYears(PYQ_YEAR_OPTIONS.filter((y) => Number(y) >= 2015))
                      }
                      className="px-2.5 py-1 rounded-lg bg-[#26354B] text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                    >
                      Select All (2015–2026)
                    </button>
                  )}
                </div>
              )}

              {generatedQuestions.length > 0 && (
                <div className="rounded-xl border border-[#324158]/20 bg-[#eaf0f8] px-3.5 py-2.5 text-xs text-[#324158] flex items-center gap-2">
                  <Info className="w-4 h-4 text-[#324158] shrink-0" />
                  <span>
                    Confirming will generate a fresh paper and replace the {generatedQuestions.length} existing question(s) in Step 3.
                  </span>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 sm:px-6 py-3.5 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setAutoConfirmModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 transition-colors cursor-pointer"
              >
                Edit Blueprint
              </button>
              <button
                type="button"
                onClick={handleConfirmAutoGenerate}
                disabled={
                  isGenerating ||
                  totalQuestions <= 0 ||
                  totalQuestions > 200 ||
                  (focusPYQ && selectedPyqYears.length === 0) ||
                  (selectedGrade === "both" &&
                    (Number(class11Weightage) || 0) + (Number(class12Weightage) || 0) !== 100)
                }
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#26354B] hover:bg-[#1a2637] text-white text-xs sm:text-sm font-semibold shadow-sm transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Sparkles className="w-4 h-4 text-white" />
                <span>Confirm &amp; Generate Test ({totalQuestions} Q)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Exam Paper Preview & Print Modal */}
      {printModalOpen && (
        <PrintableExamPaper
          isOpen={printModalOpen}
          onClose={() => setPrintModalOpen(false)}
          questions={
            selectedQuestionIds.size > 0 && selectedQuestionIds.size < generatedQuestions.length
              ? generatedQuestions.filter((q) => selectedQuestionIds.has(q.id))
              : generatedQuestions
          }
          examTitle={examTitle || getDefaultExamTitle()}
          subject={activeSubjectTab || selectedSubject || "Physics"}
          examTarget={selectedExam}
          grade={selectedGrade}
          durationMinutes={duration || Math.max(generatedQuestions.length * 2, 30)}
          defaultMode={isStudent ? "student" : printMode}
          studentOnly={isStudent}
          instituteName={coachingName}
        />
      )}
    </div>
  )
}

export default function AIGeneratorPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F5F6FA] flex items-center justify-center">
          <div className="flex items-center gap-3 text-gray-500">
            <Loader2 className="animate-spin text-slate-700" size={24} />
            <span className="text-sm font-medium">Loading Entrance Exam Section...</span>
          </div>
        </div>
      }
    >
      <EntranceExamStudio mode="admin" />
    </Suspense>
  )
}
