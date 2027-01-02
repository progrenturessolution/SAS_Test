"use client"

import React, { useState, useEffect } from "react"
import { createPortal } from "react-dom"
import { Printer, FileDown, Loader2, X, CheckCircle2, BookOpen, Clock, Award, FileText, Check, HelpCircle } from "lucide-react"
import { toast } from "sonner"
import { MathRenderer } from "@/components/exam/MathRenderer"
import { QuestionDiagram } from "@/components/exam/QuestionDiagram"
import {
  normalizeFormatInput,
  resolveMultiOptionAnswers,
  resolveSingleOptionAnswer,
  normalizeCompareText,
} from "@/lib/ai/canonicalSchema"
import {
  groupQuestionsForPaper,
  type PaperLayoutMode,
} from "@/lib/otherExamTopics"

export interface GeneratedCompetitiveQuestion {
  id: string
  type: "mcq" | "mcq_multi" | "diagram" | "assertion" | "truefalse" | "fillblanks" | "descriptive" | string
  questionFormat?: string
  questionText: string
  questionImage?: string
  codeSnippet?: string
  codeLanguage?: string
  difficulty: "easy" | "medium" | "hard"
  marks: number
  negativeMark: number
  options?: string[]
  optionImages?: string[]
  correctAnswer: string | string[]
  blanks?: Array<{ id?: number; label?: string; answer: string; alsoAccept?: string[] }>
  modelAnswer?: string
  rubric?: string[]
  wordLimit?: number
  explanation: string
  chapter: string
  sectionName?: string
  customFormatLabel?: string
  pyqReference?: string
  constraints?: string[]
  languages?: string[]
  testCases?: Array<{ input: string; expectedOutput: string; hidden?: boolean }>
}

interface PrintableExamPaperProps {
  isOpen: boolean
  onClose: () => void
  questions: GeneratedCompetitiveQuestion[]
  examTitle: string
  subject: string
  examTarget: string
  grade: string
  durationMinutes?: number
  defaultMode?: "student" | "teacher"
  studentOnly?: boolean
  instituteName?: string
  paperLayoutMode?: PaperLayoutMode
  formatOrder?: string[]
  topicOrder?: string[]
  customSectionOrder?: string[]
  customRowOrder?: string[]
}

export function PrintableExamPaper({
  isOpen,
  onClose,
  questions,
  examTitle,
  subject,
  examTarget,
  grade,
  durationMinutes = 60,
  defaultMode = "student",
  studentOnly = false,
  instituteName: initialInstitute = "",
  paperLayoutMode,
  formatOrder,
  topicOrder,
  customSectionOrder,
  customRowOrder,
}: PrintableExamPaperProps) {
  const [printMode, setPrintMode] = useState<"student" | "teacher">(
    studentOnly ? "student" : defaultMode
  )
  const [activeLayoutMode, setActiveLayoutMode] = useState<PaperLayoutMode | "default">(
    paperLayoutMode || "default"
  )
  const effectivePrintMode: "student" | "teacher" = studentOnly ? "student" : printMode
  const [scope, setScope] = useState<"all" | "selected">("all")
  
  const cleanInitialName =
    initialInstitute && !initialInstitute.toLowerCase().includes("progrentures")
      ? initialInstitute.trim()
      : "COACHING INSTITUTE"

  const [customInstitute, setCustomInstitute] = useState(cleanInitialName)
  const [customSubject, setCustomSubject] = useState(subject || "Physics")
  const [showAnswerKeyGrid, setShowAnswerKeyGrid] = useState(true)
  const [isExportingDocx, setIsExportingDocx] = useState(false)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (isOpen) {
      setPrintMode(studentOnly ? "student" : defaultMode)
      setActiveLayoutMode(paperLayoutMode || "default")
    }
  }, [defaultMode, studentOnly, isOpen, paperLayoutMode])

  useEffect(() => {
    if (!isOpen || typeof document === "undefined") return
    document.body.classList.add("printing-exam-paper")
    return () => {
      document.body.classList.remove("printing-exam-paper")
    }
  }, [isOpen])

  useEffect(() => {
    if (initialInstitute && !initialInstitute.toLowerCase().includes("progrentures")) {
      setCustomInstitute(initialInstitute.trim())
    }
  }, [initialInstitute])

  useEffect(() => {
    if (subject) {
      setCustomSubject(subject)
    }
  }, [subject])

  if (!isOpen || !mounted) return null

  // Calculate total marks
  const totalMarks = questions.reduce((sum, q) => sum + (q.marks || 4), 0)

  const parseAssertionReason = (text: string) => {
    if (!text) return null
    const cleanClause = (raw: string, labelRe: RegExp) => {
      const lines = raw
        .split(/\r?\n+/)
        .map((line) => line.replace(labelRe, "").trim())
        .filter(Boolean)
      const unique: string[] = []
      const seen = new Set<string>()
      for (const line of lines) {
        const key = line.toLowerCase().replace(/\s+/g, " ")
        if (!seen.has(key)) {
          seen.add(key)
          unique.push(line)
        }
      }
      return unique.join(" ")
    }
    const match = text.match(
      /(?:Assertion|Statement\s*1)\s*(?:\([Aa1]\))?\s*:\s*([\s\S]*?)(?:Reason|Statement\s*2)\s*(?:\([Rr2]\))?\s*:\s*([\s\S]*)$/i
    )
    if (match && match[1]?.trim() && match[2]?.trim()) {
      const assertion = cleanClause(
        match[1],
        /^(?:Assertion|Statement\s*1)\s*(?:\([Aa1]\))?\s*:\s*/i
      )
      const reason = cleanClause(
        match[2],
        /^(?:Reason|Statement\s*2)\s*(?:\([Rr2]\))?\s*:\s*/i
      )
      if (assertion && reason) {
        return { assertion, reason }
      }
    }
    return null
  }

  const getQuestionFormat = (q: GeneratedCompetitiveQuestion): string => {
    const canonical = normalizeFormatInput(q.questionFormat || q.type, q as any)
    if (canonical === "mcq_single") return "mcq"
    return canonical
  }

  const checkIsCorrect = (
    opt: string,
    index: number,
    correctAnswer: string | string[],
    isTF: boolean,
    allOptions?: string[]
  ): boolean => {
    if (!correctAnswer) return false
    const opts = allOptions && allOptions.length > 0 ? allOptions : [opt]
    if (isTF) {
      const isFalse =
        String(correctAnswer).toLowerCase().includes("false") || correctAnswer === "Option B"
      const target = isFalse ? "False" : "True"
      return opt.trim().toLowerCase() === target.toLowerCase()
    }
    if (Array.isArray(correctAnswer)) {
      const resolved = resolveMultiOptionAnswers(correctAnswer, opts) || []
      const normOpt = normalizeCompareText(opt)
      if (resolved.some((r) => normalizeCompareText(r) === normOpt)) return true
      const letter = ["A", "B", "C", "D"][index]
      return Boolean(letter && correctAnswer.some((c) => String(c).trim().toUpperCase() === letter))
    }
    const resolvedSingle = resolveSingleOptionAnswer(correctAnswer, opts)
    if (resolvedSingle && normalizeCompareText(resolvedSingle) === normalizeCompareText(opt)) {
      return true
    }
    if (normalizeCompareText(opt) === normalizeCompareText(String(correctAnswer))) return true
    const letter = ["A", "B", "C", "D"][index]
    if (String(correctAnswer).trim().toUpperCase() === letter) return true
    if (String(correctAnswer).trim().toLowerCase() === `option ${letter.toLowerCase()}`) return true
    return false
  }

  const getCorrectAnswerLabel = (q: GeneratedCompetitiveQuestion): string => {
    const qFormat = getQuestionFormat(q)
    if (qFormat === "coding") {
      return "Test Cases"
    }
    if (qFormat === "descriptive") {
      return "Refer Model Answer & Rubric below"
    }
    if (qFormat === "fib") {
      if (Array.isArray(q.blanks) && q.blanks.length > 0) {
        return q.blanks
          .map((b, i) => (q.blanks!.length > 1 ? `(${i + 1}) ${b.answer}` : b.answer))
          .join(", ")
      }
      return Array.isArray(q.correctAnswer) ? q.correctAnswer.join(", ") : String(q.correctAnswer || "-")
    }
    if (Array.isArray(q.correctAnswer)) {
      const opts = q.options || []
      return q.correctAnswer
        .map((c) => {
          const idx = opts.findIndex((o) => o.trim().toLowerCase() === String(c).trim().toLowerCase())
          return idx !== -1 ? `(${["A", "B", "C", "D"][idx]})` : `(${String(c).trim().toUpperCase()})`
        })
        .join(", ")
    }
    const isTF = qFormat === "true_false"
    if (isTF) {
      const isFalse =
        String(q.correctAnswer).toLowerCase().includes("false") || q.correctAnswer === "Option B"
      return isFalse ? "False" : "True"
    }
    const opts = q.options || []
    for (let i = 0; i < opts.length; i++) {
      if (checkIsCorrect(opts[i], i, q.correctAnswer, false, opts)) {
        return ["(A)", "(B)", "(C)", "(D)"][i] || `(${i + 1})`
      }
    }
    const trimmed = String(q.correctAnswer || "").trim().toUpperCase()
    if (["A", "B", "C", "D"].includes(trimmed)) return `(${trimmed})`
    if (trimmed.startsWith("OPTION ")) return `(${trimmed.replace("OPTION ", "")})`
    return q.correctAnswer ? `(${q.correctAnswer})` : "-"
  }

  const normalizeQuestionText = (text: string) =>
    text.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase()

  const getStructuralIssues = (q: GeneratedCompetitiveQuestion): string[] => {
    const issues: string[] = []
    const questionText = typeof q.questionText === "string" ? q.questionText.trim() : ""
    const answer = q.correctAnswer
    const options = Array.isArray(q.options)
      ? q.options.filter((option): option is string => typeof option === "string" && option.trim().length > 0)
      : []
    const qFmt = getQuestionFormat(q)
    const isDescriptive = qFmt === "descriptive"
    const isFib = qFmt === "fib"
    const isTrueFalse = qFmt === "true_false"
    const isCoding = qFmt === "coding"
    const isDiagram = qFmt === "diagram" || Boolean(q.questionImage)
    const isMultiAnswer = qFmt === "mcq_multi" || Array.isArray(answer)

    if (!questionText) issues.push("question text is missing")

    if (isCoding) {
      return issues
    } else if (isDescriptive) {
      if (options.length > 0) issues.push("descriptive format has unexpected options")
      const ansStr = typeof q.modelAnswer === "string" && q.modelAnswer.trim()
        ? q.modelAnswer.trim()
        : (typeof answer === "string" ? answer.trim() : "")
      if (!ansStr) {
        issues.push("descriptive model answer is missing")
      }
    } else if (isFib) {
      const hasBlankMarker = /_{2,}/.test(questionText)
      if (!hasBlankMarker) issues.push("fill-in-the-blanks question is missing ___ marker")
      const hasBlanksKey = Array.isArray(q.blanks) && q.blanks.some((b) => String(b.answer || "").trim())
      const hasOptionKey = options.length === 4 && typeof answer === "string" && Boolean(answer.trim())
      if (!hasBlanksKey && !hasOptionKey) {
        issues.push("fill-in-the-blanks answer key is missing")
      }
    } else if (isTrueFalse) {
      if (options.length > 0 && !(options.length === 2 && options.some((o) => o.toLowerCase() === "true") && options.some((o) => o.toLowerCase() === "false"))) {
        issues.push("true/false options must only be True and False")
      }
      const answerValues = Array.isArray(answer) ? answer : [answer]
      const normalizedAnswers = answerValues.map(value => String(value ?? "").trim().toLowerCase())
      const validAnswer =
        normalizedAnswers.length === 1 &&
        ["true", "false", "option a", "option b", "a", "b"].includes(normalizedAnswers[0])
      if (!validAnswer) issues.push("true/false answer key must identify exactly one of True or False")
    } else {
      if (options.length < 2) issues.push("at least two non-empty options are required")
      const normalizedOptions = options.map(option => option.trim().toLowerCase())
      if (new Set(normalizedOptions).size !== normalizedOptions.length) {
        issues.push("options contain duplicate text")
      }

      const answers = Array.isArray(answer) ? answer : [answer]
      const nonEmptyAnswers = answers.filter(
        (value): value is string => typeof value === "string" && value.trim().length > 0
      )
      if (nonEmptyAnswers.length === 0) {
        issues.push(isMultiAnswer ? "multi-answer answer key is missing" : "single-answer key is missing")
      } else {
        if (isMultiAnswer && nonEmptyAnswers.length < 2) {
          issues.push("multi-answer key must contain at least two answers")
        }
        if (!isMultiAnswer && nonEmptyAnswers.length !== 1) {
          issues.push("single-answer key must contain exactly one answer")
        }
        const validAnswers = nonEmptyAnswers.every(value => {
          const normalized = value.trim().toLowerCase().replace(/^\(|\)$/g, "")
          const optionLetter = normalized.match(/^(?:option\s+)?([a-z])$/)?.[1]
          if (optionLetter) {
            const optionIndex = optionLetter.charCodeAt(0) - 97
            return optionIndex >= 0 && optionIndex < options.length
          }
          return options.some(option => option.trim().toLowerCase() === normalized)
        })
        if (!validAnswers) issues.push("answer key does not match an available option")
        if (new Set(nonEmptyAnswers.map(value => value.trim().toLowerCase())).size !== nonEmptyAnswers.length) {
          issues.push("answer key contains duplicate entries")
        }
      }
    }

    if (isDiagram && !(typeof q.questionImage === "string" && q.questionImage.trim())) {
      issues.push("diagram format is missing its image")
    }
    if (!isDescriptive && (typeof q.explanation !== "string" || !q.explanation.trim())) {
      issues.push("explanation is missing")
    }
    return issues
  }

  const sectionGroups =
    activeLayoutMode === "by_format" ||
    activeLayoutMode === "by_topic" ||
    activeLayoutMode === "by_custom_section"
      ? groupQuestionsForPaper(questions, {
          layoutMode: activeLayoutMode,
          formatOrder,
          topicOrder,
          customSectionOrder,
          customRowOrder,
          normalizeFormat: (q) => getQuestionFormat(q),
          fallbackTopic: subject || examTarget || "General",
        })
      : null

  const displayQuestions = sectionGroups
    ? sectionGroups.flatMap((sec) => sec.subsections.flatMap((sub) => sub.questions))
    : questions

  const hasMultipleSectionHeaders =
    Boolean(sectionGroups) &&
    ((sectionGroups?.length || 0) > 1 ||
      (sectionGroups?.[0]?.subsections.length || 0) > 1)

  const structuralChecks = displayQuestions.map((question, index) => ({
    questionNumber: index + 1,
    issues: getStructuralIssues(question),
    normalizedText: typeof question.questionText === "string" ? normalizeQuestionText(question.questionText) : "",
  }))
  const textGroups = new Map<string, number[]>()
  structuralChecks.forEach(({ questionNumber, normalizedText }) => {
    if (!normalizedText) return
    const group = textGroups.get(normalizedText) || []
    group.push(questionNumber)
    textGroups.set(normalizedText, group)
  })
  const duplicateGroups = Array.from(textGroups.values()).filter(group => group.length > 1)
  const unresolvedCount =
    structuralChecks.reduce((count, check) => count + check.issues.length, 0) + duplicateGroups.length
  const questionsWithUnresolvedItems = new Set([
    ...structuralChecks.filter(check => check.issues.length > 0).map(check => check.questionNumber),
    ...duplicateGroups.flat(),
  ]).size

  const handlePrint = () => {
    window.print()
  }

  const handleDownloadWord = async () => {
    if (isExportingDocx) return
    setIsExportingDocx(true)
    try {
      const effectiveSubject = customSubject || subject
      const resolvedTitle = examTitle
        ? subject && examTitle.includes(subject)
          ? examTitle.replaceAll(subject, effectiveSubject)
          : examTitle
        : `${examTarget.replace(/_/g, " ")} ${effectiveSubject} Mock Examination`
      const { downloadExamDocx } = await import("@/lib/exportExamDocx")
      const filename = await downloadExamDocx({
        questions,
        examTitle: resolvedTitle,
        instituteName: customInstitute,
        subject: effectiveSubject,
        examTarget,
        grade,
        durationMinutes,
        printMode: effectivePrintMode,
        showAnswerKeyGrid,
        paperLayoutMode:
          activeLayoutMode === "by_format" ||
          activeLayoutMode === "by_topic" ||
          activeLayoutMode === "by_custom_section"
            ? activeLayoutMode
            : undefined,
        formatOrder,
        topicOrder,
        customSectionOrder,
        customRowOrder,
      })
      toast.success(`Downloaded editable Word file: ${filename}`)
    } catch (err: any) {
      console.error("[DocxExport] Failed:", err)
      toast.error(err?.message || "Failed to generate Word document")
    } finally {
      setIsExportingDocx(false)
    }
  }

  const gradeText = String(grade || "").trim()
  const gradeLabel = /^(1[0-2]|[1-9])(th)?$/i.test(gradeText) || gradeText.toLowerCase() === "both" ? "Grade / Class" : "Stage / Level"
  const gradeValue =
    gradeText.toLowerCase() === "both"
      ? "Class 11 & 12"
      : /^(1[0-2]|[1-9])(th)?$/i.test(gradeText)
        ? `Class ${gradeText}`
        : gradeText || "General"

  return createPortal(
    <div
      id="printable-exam-portal-root"
      className="printable-exam-portal-root fixed inset-0 z-50 overflow-y-auto bg-slate-900/70 backdrop-blur-xs flex flex-col items-center p-0 sm:p-4 md:p-6 print:static print:inset-auto print:z-auto print:bg-white print:p-0 print:m-0 print:overflow-visible print:block"
    >
      {/* ─── Control Bar (Screen Only, Hidden on Print) ─── */}
      <div className="no-print w-full max-w-5xl bg-white border border-slate-200 rounded-b-2xl sm:rounded-2xl shadow-xl p-3 sm:p-4 mb-4 sticky top-0 sm:top-2 z-10 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shadow-xs">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-slate-900">
                Print Question Paper &amp; Solutions
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500">
                Official high-resolution A4 printable layout for coaching institutes &amp; aspirants
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-end sm:self-auto">
            <button
              type="button"
              onClick={handleDownloadWord}
              disabled={isExportingDocx}
              className="px-4 py-2 rounded-xl border border-[#324158]/25 bg-[#eaf0f8] hover:bg-[#dce6f5] text-[#324158] font-semibold text-xs sm:text-sm flex items-center gap-2 shadow-2xs transition-all cursor-pointer disabled:opacity-60 disabled:cursor-wait"
            >
              {isExportingDocx ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#324158]" />
              ) : (
                <FileDown className="w-4 h-4 text-[#324158]" />
              )}
              <span>{isExportingDocx ? "Preparing Word..." : "Download Word (.docx)"}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-white font-medium text-xs sm:text-sm flex items-center gap-2 shadow-sm transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              title="Close Preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Toolbar: Mode switcher & Settings */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          {/* Mode Tabs */}
          <div className="flex items-center bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setPrintMode("student")}
              className={`px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer flex items-center gap-1.5 ${
                effectivePrintMode === "student"
                  ? "bg-white text-slate-900 shadow-xs font-semibold"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 text-[#324158]" />
              <span>Aspirant Copy (Without Solutions)</span>
            </button>

            {!studentOnly && (
              <button
                type="button"
                onClick={() => setPrintMode("teacher")}
                className={`px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer flex items-center gap-1.5 ${
                  effectivePrintMode === "teacher"
                    ? "bg-white text-slate-900 shadow-xs font-semibold"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <FileText className="w-3.5 h-3.5 text-emerald-600" />
                <span>Teacher Copy (With Solutions &amp; Key)</span>
              </button>
            )}
          </div>

          {/* Quick Configs */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <label className="text-slate-500 font-medium">Coaching Name:</label>
              <input
                type="text"
                value={customInstitute}
                onChange={(e) => setCustomInstitute(e.target.value)}
                placeholder="Enter coaching institute name..."
                className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 bg-white text-slate-800 w-44 sm:w-56 focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <label className="text-slate-500 font-medium">Subject Name:</label>
              <input
                type="text"
                value={customSubject}
                onChange={(e) => setCustomSubject(e.target.value)}
                placeholder="Enter subject name..."
                className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 bg-white text-slate-800 w-36 sm:w-48 focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
            </div>

            {effectivePrintMode === "teacher" && (
              <label className="flex items-center gap-1.5 text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showAnswerKeyGrid}
                  onChange={(e) => setShowAnswerKeyGrid(e.target.checked)}
                  className="rounded text-slate-900 focus:ring-slate-900 w-3.5 h-3.5"
                />
                <span>Show Master Answer Grid</span>
              </label>
            )}

            {(paperLayoutMode || (formatOrder && formatOrder.length > 0) || (topicOrder && topicOrder.length > 1) || (customSectionOrder && customSectionOrder.length > 0)) && (
              <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                {customSectionOrder && customSectionOrder.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveLayoutMode("by_custom_section")}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                      activeLayoutMode === "by_custom_section"
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Custom Sections
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveLayoutMode("by_format")}
                  className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                    activeLayoutMode === "by_format"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  By Format
                </button>
                <button
                  type="button"
                  onClick={() => setActiveLayoutMode("by_topic")}
                  className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                    activeLayoutMode === "by_topic"
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  By Topic
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ─── Printable Document (Visible on screen preview and on Print) ─── */}
      <div
        id="printable-exam-paper"
        className="w-full max-w-4xl bg-white text-slate-900 shadow-2xl rounded-none sm:rounded-xl p-6 sm:p-10 md:p-12 mb-10 border border-slate-200 print:border-none print:shadow-none print:p-0 print:m-0 print:max-w-none print:w-full"
      >
        <table className="w-full table-fixed border-collapse">
          <thead className="hidden print:table-header-group">
            <tr>
              <td className="h-[10mm] p-0 border-0" />
            </tr>
          </thead>
          <tfoot className="hidden print:table-footer-group">
            <tr>
              <td className="h-[12mm] p-0 border-0" />
            </tr>
          </tfoot>
          <tbody>
            <tr>
              <td className="p-0 border-0 align-top print:px-[12mm]">
        {/* ─── Exam Header ─── */}
        <header className="border-b-2 border-slate-900 pb-4 mb-6">
          <div className="text-center space-y-1">
            <h1 className="text-xl sm:text-2xl font-bold uppercase tracking-wider text-slate-950">
              {customInstitute}
            </h1>
            <div className="text-xs sm:text-sm font-semibold tracking-wide text-slate-700 uppercase">
              {examTarget.replace(/_/g, " ").trim()}{" "}EXAMINATION PREPARATION &amp; ASSESSMENT
            </div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 pt-1">
              {examTitle ? (subject && examTitle.includes(subject) ? examTitle.replaceAll(subject, customSubject) : examTitle) : `${examTarget.replace(/_/g, " ")} ${customSubject} Mock Examination`}
            </h2>
          </div>

          {/* Teacher Mode Alert Banner */}
          {effectivePrintMode === "teacher" && (
            <div className="mt-3 py-1.5 px-3 bg-emerald-50 border border-emerald-300 rounded text-center text-xs font-bold text-emerald-800 uppercase tracking-widest">
              ★ OFFICIAL TEACHER &amp; COACHING COPY — ANSWER KEY &amp; COMPLETE STEP-BY-STEP SOLUTIONS ★
            </div>
          )}

          {/* Exam Meta Bar */}
          <div className="mt-4 pt-3 border-t border-slate-300 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-medium text-slate-800">
            <div>
              <span className="text-slate-500">Subject:</span> <strong className="font-semibold">{customSubject}</strong>
            </div>
            <div>
              <span className="text-slate-500">{gradeLabel}:</span> <strong className="font-semibold">{gradeValue}</strong>
            </div>
            <div>
              <span className="text-slate-500">Total Questions:</span> <strong className="font-semibold">{questions.length}</strong>
            </div>
            <div>
              <span className="text-slate-500">Total Marks:</span> <strong className="font-semibold">{totalMarks}</strong>
            </div>
          </div>

          {/* Student Fill-in Box (Student Mode Only) */}
          {effectivePrintMode === "student" && (
            <div className="mt-4 p-3 border border-slate-300 rounded bg-slate-50/50 text-xs space-y-2 print-avoid-break">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex items-center gap-2">
                  <span className="font-semibold shrink-0">Aspirant Name:</span>
                  <div className="flex-1 border-b border-dotted border-slate-400 h-4"></div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold shrink-0">Roll No / ID:</span>
                  <div className="flex-1 border-b border-dotted border-slate-400 h-4"></div>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="flex items-center gap-2">
                  <span className="font-semibold shrink-0">Batch:</span>
                  <div className="flex-1 border-b border-dotted border-slate-400 h-4"></div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold shrink-0">Date:</span>
                  <div className="flex-1 border-b border-dotted border-slate-400 h-4"></div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold shrink-0">Invigilator Sign:</span>
                  <div className="flex-1 border-b border-dotted border-slate-400 h-4"></div>
                </div>
              </div>
            </div>
          )}

          {/* General Instructions */}
          <div className="mt-3 p-2.5 bg-slate-50 border border-slate-200 rounded text-[11px] leading-relaxed text-slate-700 print-avoid-break">
            <strong className="block font-semibold text-slate-900 mb-0.5">GENERAL INSTRUCTIONS:</strong>
            <ol className="list-decimal pl-4 space-y-0.5">
              <li>This question paper contains <strong>{questions.length} questions</strong>. All questions are compulsory.</li>
              <li>Each question carries marks as indicated. Wrong answers carry negative marking where applicable.</li>
              {effectivePrintMode === "student" ? (
                <>
                  <li>Darken or mark only one response for each question clearly.</li>
                  <li>Use the blank space in margins for rough work. No separate rough sheet will be provided.</li>
                </>
              ) : (
                <li>This reference guide contains the provided answer key and detailed derivations for faculty discussion.</li>
              )}
            </ol>
          </div>
        </header>

        {/* ─── Teacher Mode: Master Quick Answer Key Grid ─── */}
        {effectivePrintMode === "teacher" && showAnswerKeyGrid && (
          <section className="mb-6 p-4 border-2 border-emerald-600 rounded-lg bg-emerald-50/30 print-avoid-break">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                <span>Quick Master Answer Key (At-a-Glance)</span>
              </h3>
              <span className="text-[10px] text-emerald-700 font-semibold">Total: {questions.length} Questions</span>
            </div>
            <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5 text-xs">
              {displayQuestions.map((q, idx) => {
                const answerLabel = getCorrectAnswerLabel(q)
                return (
                  <div
                    key={q.id || idx}
                    className="p-1 border border-emerald-200 rounded bg-white text-center flex flex-col justify-center shadow-2xs"
                  >
                    <span className="text-[10px] text-slate-500 font-medium leading-none">Q.{idx + 1}</span>
                    <span className="font-bold text-emerald-800 text-xs mt-0.5 leading-none">{answerLabel}</span>
                  </div>
                )
              })}
            </div>
          </section>
        )}

        {/* ─── Screen-only QA Check Summary (Hidden on Paper) ─── */}
        {effectivePrintMode === "teacher" && (unresolvedCount > 0 || duplicateGroups.length > 0) && (
          <section className="no-print mb-6 p-4 border border-amber-400 rounded-lg bg-amber-50/50 text-xs text-slate-800">
            <h3 className="font-bold uppercase tracking-wider text-amber-950">
              Structural Quality Checks
            </h3>
            <p className="mt-1 text-[11px] leading-relaxed">
              These checks cover structure only; they are not proof of factual answer correctness.
              Answers have not been verified by this summary.
            </p>
            <p className="mt-2 font-semibold">
              {questions.length} questions checked · {questionsWithUnresolvedItems} with unresolved items ·{" "}
              {unresolvedCount} unresolved items · {duplicateGroups.length} duplicate-text groups
            </p>
            {unresolvedCount === 0 ? (
              <p className="mt-1">No structural issues or exact normalized duplicate question text were detected.</p>
            ) : (
              <ul className="mt-2 list-disc pl-5 space-y-0.5">
                {structuralChecks.flatMap(check =>
                  check.issues.map((issue, issueIndex) => (
                    <li key={`issue-${check.questionNumber}-${issueIndex}`}>
                      Q{check.questionNumber}: {issue}
                    </li>
                  ))
                )}
                {duplicateGroups.map((group, groupIndex) => (
                  <li key={`duplicate-${groupIndex}`}>
                    Duplicate normalized question text: Q{group.join(", Q")}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <main className="space-y-6">
          {(() => {
            const renderQuestionArticle = (q: GeneratedCompetitiveQuestion, idx: number) => {
            const qFormat = getQuestionFormat(q)
            const isTF = qFormat === "true_false"
            const isMulti = qFormat === "mcq_multi"
            const isDescriptive = qFormat === "descriptive"
            const isCodingProblem = qFormat === "coding"
            const parsedAR = parseAssertionReason(q.questionText)
            const isAR = qFormat === "assertion" || Boolean(parsedAR)
            const isCodingMcq = qFormat === "coding_mcq" || Boolean(q.codeSnippet)
            const isDiagram = qFormat === "diagram" || Boolean(q.questionImage)
            const displayOptions = isTF ? ["True", "False"] : q.options || []

            const formatBadge =
              isTF ? "True / False" :
              isAR ? "Assertion & Reason" :
              isCodingProblem ? "Coding Challenge" :
              isCodingMcq ? (q.codeLanguage ? `Coding Output (${q.codeLanguage.toUpperCase()})` : "Coding Output") :
              isMulti ? "Multiple Correct MCQ" :
              isDescriptive ? "Descriptive" :
              isDiagram ? "Diagram / Visual" :
              qFormat === "fib" ? "Fill in the Blank" : "MCQ"

            return (
              <article
                key={q.id || idx}
                className="print-avoid-break pb-5 border-b border-slate-200 last:border-b-0 space-y-2.5"
              >
                {/* Question Metadata Header */}
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-700">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center justify-center w-6 h-6 rounded bg-slate-900 text-white font-bold text-xs">
                      {idx + 1}
                    </span>
                    <span className="text-slate-900 font-bold">Question {idx + 1}</span>
                    {q.chapter && (
                      <span className="text-[11px] text-slate-500 font-normal">
                        ({q.chapter})
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 font-medium">
                      {formatBadge}
                    </span>
                    <span className="font-semibold text-slate-800">
                      [+{q.marks || 4}{q.negativeMark ? `, -${q.negativeMark}` : ""}]
                    </span>
                    {effectivePrintMode === "teacher" && q.pyqReference && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-medium text-[10px]">
                        {q.pyqReference}
                      </span>
                    )}
                  </div>
                </div>

                {/* Question Statement */}
                {parsedAR ? (
                  <div className="space-y-2 pl-2 border-l-2 border-slate-300 my-2">
                    <div className="text-xs sm:text-sm text-slate-900">
                      <strong className="text-slate-950 font-bold block mb-0.5">Assertion (A):</strong>
                      <MathRenderer content={parsedAR.assertion} />
                    </div>
                    <div className="text-xs sm:text-sm text-slate-900 pt-1">
                      <strong className="text-slate-950 font-bold block mb-0.5">Reason (R):</strong>
                      <MathRenderer content={parsedAR.reason} />
                    </div>
                  </div>
                ) : (
                  <div className="text-xs sm:text-sm leading-relaxed text-slate-900 font-normal pl-1">
                    <MathRenderer content={q.questionText} />
                  </div>
                )}

                {/* Diagram / Visual Figure */}
                {q.questionImage && (
                  <div className="my-2.5 max-w-lg mx-auto print:max-w-md flex flex-col items-center justify-center print-avoid-break">
                    <QuestionDiagram
                      src={q.questionImage}
                      className="w-full print:my-1 print:p-2 print:border print:border-slate-300 print:shadow-none"
                    />
                  </div>
                )}

                {q.codeSnippet && (
                  <pre className="my-2 overflow-x-auto rounded-lg border border-slate-300 bg-slate-900 px-3.5 py-2.5 text-[11px] font-mono text-slate-100 leading-relaxed print:bg-slate-50 print:text-slate-900">
                    {q.codeSnippet}
                  </pre>
                )}

                {/* Options / Answer Space / Teacher Solutions */}
                {isCodingProblem ? (
                  <div className="pl-1 pt-1 space-y-2 text-xs">
                    {Array.isArray(q.languages) && q.languages.length > 0 && (
                      <div className="text-[11px] text-slate-600">
                        <strong className="text-slate-800">Allowed Languages:</strong> {q.languages.join(", ")}
                      </div>
                    )}
                    {Array.isArray(q.constraints) && q.constraints.length > 0 && (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 space-y-1">
                        <p className="font-semibold text-slate-800 text-[11px]">Constraints:</p>
                        <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-700 font-mono">
                          {q.constraints.map((c, ci) => (
                            <li key={ci}>{c}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {Array.isArray(q.testCases) && q.testCases.length > 0 && (
                      <div className="space-y-1.5">
                        {q.testCases
                          .filter((tc) => effectivePrintMode === "teacher" || !tc.hidden)
                          .map((tc, tci) => (
                            <div key={tci} className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-[11px] grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <div>
                                <span className="font-semibold text-slate-700">
                                  Sample {tci + 1}{tc.hidden ? " (Hidden)" : ""} Input:{" "}
                                </span>
                                <span className="text-slate-900 whitespace-pre-wrap">{tc.input || "(empty)"}</span>
                              </div>
                              <div>
                                <span className="font-semibold text-slate-700">Expected Output: </span>
                                <span className="text-slate-900 whitespace-pre-wrap">{tc.expectedOutput}</span>
                              </div>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                ) : isDescriptive ? (
                  <div className="pl-1 pt-1.5 space-y-2">
                    {effectivePrintMode === "student" ? (
                      <div className="space-y-3 pt-1">
                        {q.wordLimit && (
                          <p className="text-[11px] text-slate-500 italic">Recommended length: ~{q.wordLimit} words</p>
                        )}
                        <div className="border-b border-dashed border-slate-300 h-6" />
                        <div className="border-b border-dashed border-slate-300 h-6" />
                        <div className="border-b border-dashed border-slate-300 h-6" />
                      </div>
                    ) : (
                      <div className="p-3 rounded-lg bg-emerald-50/40 border border-emerald-200 space-y-2 text-xs">
                        <p className="font-bold text-emerald-900">Model Answer:</p>
                        <div className="text-slate-800 leading-relaxed">
                          <MathRenderer content={q.modelAnswer || (Array.isArray(q.correctAnswer) ? q.correctAnswer.join(", ") : q.correctAnswer) || q.explanation || ""} />
                        </div>
                        {Array.isArray(q.rubric) && q.rubric.length > 0 && (
                          <div className="pt-1.5 border-t border-emerald-200">
                            <p className="font-bold text-emerald-900 mb-1">Marking Rubric:</p>
                            <ul className="list-disc pl-4 space-y-0.5 text-slate-700">
                              {q.rubric.map((r, ri) => (
                                <li key={ri}><MathRenderer content={r} /></li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : qFormat === "fib" && (!q.options || q.options.length === 0) ? (
                  <div className="pl-1 pt-1">
                    {effectivePrintMode === "student" ? (
                      <div className="text-xs font-medium text-slate-600 flex items-center gap-2">
                        <span>Answer:</span>
                        <div className="flex-1 max-w-xs border-b-2 border-slate-400 h-5"></div>
                      </div>
                    ) : (
                      <div className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2.5 py-1.5 inline-block">
                        Key: {getCorrectAnswerLabel(q)}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {isMulti && (
                      <p className="text-[11px] font-medium text-indigo-700 pl-1">
                        Select all correct options.
                      </p>
                    )}
                    <div className={`grid gap-2 pl-1 pt-1 ${isTF ? "grid-cols-2" : "grid-cols-1 sm:grid-cols-2"}`}>
                      {displayOptions.map((opt, oi) => {
                        const letter = isTF ? (opt === "True" ? "T" : "F") : ["(A)", "(B)", "(C)", "(D)"][oi] || `(${oi + 1})`
                        const isCorrect =
                          effectivePrintMode === "teacher" &&
                          checkIsCorrect(opt, oi, q.correctAnswer, isTF, displayOptions)

                        return (
                          <div
                            key={oi}
                            className={`p-2 rounded border text-xs flex items-start gap-2 ${
                              isCorrect
                                ? "bg-emerald-50/80 border-emerald-500 font-medium text-emerald-950"
                                : "border-slate-200 bg-white text-slate-800"
                            }`}
                          >
                            <span
                              className={`w-5 h-5 ${isMulti ? "rounded" : "rounded-full"} flex items-center justify-center font-bold text-[11px] shrink-0 mt-0.5 ${
                                isCorrect
                                  ? "bg-emerald-600 text-white"
                                  : "bg-slate-100 text-slate-700 border border-slate-300"
                              }`}
                            >
                              {isCorrect ? "✓" : letter}
                            </span>

                            <div className="flex-1 leading-snug pt-0.5 space-y-1">
                              <MathRenderer content={opt} />
                              {q.optionImages?.[oi] && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={q.optionImages[oi]}
                                  alt={`Option ${letter}`}
                                  className="max-h-24 max-w-full rounded border border-slate-200 bg-white p-0.5 object-contain"
                                />
                              )}
                            </div>

                            {isCorrect && (
                              <span className="text-[10px] uppercase font-bold text-emerald-700 bg-emerald-100 px-1 py-0.5 rounded self-start shrink-0">
                                Correct
                              </span>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* Teacher Mode: Complete Step-by-Step Solution Box */}
                {effectivePrintMode === "teacher" && !isDescriptive && !isCodingProblem && (
                  <div className="mt-3 p-3 rounded-lg bg-slate-50 border border-slate-300 text-xs text-slate-800 space-y-1.5 print-avoid-break">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900 uppercase tracking-wide text-[11px] flex items-center gap-1 text-emerald-800">
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Step-by-Step Conceptual Solution:</span>
                      </span>
                      <span className="font-semibold text-emerald-700 text-[11px]">
                        Correct Answer: {getCorrectAnswerLabel(q)}
                      </span>
                    </div>
                    <div className="leading-relaxed text-slate-700 pl-1 border-l-2 border-emerald-500">
                      <MathRenderer content={q.explanation || "No explanation provided for this question."} />
                    </div>
                  </div>
                )}
              </article>
            )
            }

            if (sectionGroups && hasMultipleSectionHeaders) {
              let runningNumber = 0
              return sectionGroups.map((sec, secIdx) => {
                const secLetter = String.fromCharCode(65 + (secIdx % 26))
                return (
                  <section key={sec.key} className="space-y-4">
                    <div className="print-avoid-break rounded-md border border-slate-900 bg-slate-100 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-950">
                        {/^(?:section|part)\b/i.test(sec.title.trim())
                          ? sec.title
                          : `Section ${secLetter} — ${sec.title}`}
                      </h3>
                      <span className="text-[11px] font-semibold text-slate-700 tabular-nums">
                        {sec.count} Question{sec.count === 1 ? "" : "s"} · {sec.marks} Marks
                      </span>
                    </div>

                    {sec.subsections.map((sub) => {
                      const showSubHeader =
                        sec.subsections.length > 1 || (topicOrder && topicOrder.length > 1)
                      return (
                        <div key={`${sec.key}::${sub.key}`} className="space-y-4">
                          {showSubHeader && (
                            <div className="print-avoid-break border-b border-slate-300 pb-1 flex items-center justify-between">
                              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                                {sub.title}
                              </h4>
                              <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                                {sub.count} Q
                              </span>
                            </div>
                          )}
                          <div className="space-y-5">
                            {sub.questions.map((q) => {
                              const currentIdx = runningNumber
                              runningNumber += 1
                              return renderQuestionArticle(q, currentIdx)
                            })}
                          </div>
                        </div>
                      )
                    })}
                  </section>
                )
              })
            }

            return displayQuestions.map((q, idx) => renderQuestionArticle(q, idx))
          })()}
        </main>

        {/* ─── Footer of Document ─── */}
        <footer className="mt-8 pt-4 border-t border-slate-300 text-center text-xs text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-2 print-avoid-break">
          <span>{examTitle ? (subject && examTitle.includes(subject) ? examTitle.replaceAll(subject, customSubject) : examTitle) : `${examTarget.replace(/_/g, " ")} ${customSubject}`} · {effectivePrintMode === "student" ? "Aspirant Examination Booklet" : "Teacher Solution Key"}</span>
          <span className="font-medium text-slate-700">*** END OF QUESTION PAPER ***</span>
          <span>{customInstitute}</span>
        </footer>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>,
    document.body
  )
}
