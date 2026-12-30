"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import {
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  FileSpreadsheet,
  Loader2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { CHAPTERS_DATABASE, EXAM_TARGETS, type CompetitiveSubject } from "@/lib/curriculumData"
import { PYQ_YEAR_OPTIONS } from "@/lib/pyqYears"
import {
  extractPaperMetaFromText,
  isBankOptionMarkedCorrect,
  suggestPaperReferenceFromFilename,
} from "@/lib/questionBankClientUtils"
import { extractQuestionsFromPdfInBrowser } from "@/lib/pdfClientExtractor"
import { MathRenderer } from "@/components/exam/MathRenderer"
import { QuestionDiagram } from "@/components/exam/QuestionDiagram"
import {
  type BankQuestionRow,
  OPTION_LETTERS,
  QuestionBankQuestionEditorModal,
  SUBJECT_OPTIONS,
  normalizeQuestionBeforeSave,
} from "@/components/admin/QuestionBankQuestionEditorModal"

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

export interface UploadModalSavedMeta {
  isPyq: boolean
  paperRef: string
  paperYear: number | null
  insertedCount: number
  skippedDuplicates: number
}

interface QuestionBankUploadModalProps {
  isOpen: boolean
  onClose: () => void
  onSaved: (meta: UploadModalSavedMeta) => void
  initialExamTargets?: string[]
  initialScope?: "full_set" | "subject_wise"
  initialSubject?: CompetitiveSubject
  initialClassLevel?: "" | "11" | "12"
  initialChapter?: string
  initialIsPYQ?: boolean
  defaultYear?: string
  chapterChangeHref?: string
}

export function QuestionBankUploadModal({
  isOpen,
  onClose,
  onSaved,
  initialExamTargets = ["MHT_CET"],
  initialScope = "full_set",
  initialSubject = "Physics",
  initialClassLevel = "",
  initialChapter = "",
  initialIsPYQ = true,
  defaultYear = "2025",
  chapterChangeHref = "/admin/chapter-wise",
}: QuestionBankUploadModalProps) {
  const importFileRef = useRef<HTMLInputElement>(null)
  const importScrollRef = useRef<HTMLDivElement>(null)
  const wasOpenRef = useRef(false)

  const [importFile, setImportFile] = useState<File | null>(null)
  const [importRawText, setImportRawText] = useState("")
  const [importExamTargets, setImportExamTargets] = useState<string[]>(initialExamTargets)
  const [uploadScope, setUploadScope] = useState<"subject_wise" | "full_set">(initialScope)
  const [importSubject, setImportSubject] = useState<CompetitiveSubject>(initialSubject)
  const [importClassLevel, setImportClassLevel] = useState<"" | "11" | "12">(initialClassLevel)
  const [importChapter, setImportChapter] = useState(initialChapter)
  const [importIsPYQ, setImportIsPYQ] = useState(initialIsPYQ)
  const [importPyqYear, setImportPyqYear] = useState<string>(defaultYear)
  const [importPyqReference, setImportPyqReference] = useState<string>("")
  const [importDifficulty] = useState<"easy" | "medium" | "hard">("medium")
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

  // Preview question Edit / Fix modal state
  const [editingPreviewIndex, setEditingPreviewIndex] = useState<number | null>(null)
  const [editingQuestion, setEditingQuestion] = useState<BankQuestionRow | null>(null)

  useEffect(() => {
    const justOpened = isOpen && !wasOpenRef.current
    wasOpenRef.current = isOpen
    if (justOpened && previewItems.length === 0) {
      setImportExamTargets(initialExamTargets.length > 0 ? [...initialExamTargets] : ["MHT_CET"])
      setUploadScope(initialScope)
      setImportSubject(initialSubject)
      setImportClassLevel(initialClassLevel)
      setImportChapter(initialChapter)
      setImportIsPYQ(initialIsPYQ)
      setImportPyqYear(defaultYear)
      setImportPyqReference("")
      setImportFile(null)
      setImportRawText("")
      setJsonMetaSummary(null)
      setPreviewFromJson(false)
      setParseMethodLabel("")
      setPendingAnswerTick(null)
      if (importFileRef.current) importFileRef.current.value = ""
    }
  }, [
    isOpen,
    previewItems.length,
    initialExamTargets,
    initialScope,
    initialSubject,
    initialClassLevel,
    initialChapter,
    initialIsPYQ,
    defaultYear,
  ])

  const importChaptersList = useMemo(() => {
    return CHAPTERS_DATABASE.filter((ch) => {
      if (ch.subject !== importSubject) return false
      if (importClassLevel && ch.grade !== importClassLevel) return false
      return true
    })
  }, [importSubject, importClassLevel])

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

  if (!isOpen) return null

  const toggleImportExamTarget = (id: string) => {
    setImportExamTargets((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((x) => x !== id)
          : prev
        : [...prev, id]
    )
  }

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
    setEditingPreviewIndex(null)
    setEditingQuestion(null)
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
        } else if (
          subjectsFound.length === 1 &&
          SUBJECT_OPTIONS.includes(subjectsFound[0] as CompetitiveSubject)
        ) {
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
            setPreviewFromJson(false)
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
    const letter = OPTION_LETTERS[optIdx] || String(optIdx + 1)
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
      toast.success(
        `Q${targetQ.questionNumber || previewIdx + 1} set to Option ${letter} · All flagged answers reviewed!`
      )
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

  const handleSaveEditedPreviewQuestion = (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingQuestion || editingPreviewIndex === null) return
    const check = normalizeQuestionBeforeSave(editingQuestion)
    if (!check.ok) {
      toast.error(check.error)
      return
    }
    setPreviewItems((prev) =>
      prev.map((it, i) => (i === editingPreviewIndex ? { ...check.question, answerNeedsReview: false } : it))
    )
    setEditingPreviewIndex(null)
    setEditingQuestion(null)
    toast.success("Updated extracted question preview")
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
      onClose()
      resetImportModal()
      onSaved({
        isPyq: effectiveIsPyq,
        paperRef: targetPaperRef,
        paperYear: targetPaperYear,
        insertedCount: Number(data.insertedCount || 0),
        skippedDuplicates: Number(data.skippedDuplicates || 0),
      })
    } catch (err: any) {
      toast.error(err?.message || "Failed to save imported questions")
    } finally {
      setSavingImport(false)
    }
  }

  return (
    <>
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
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>

          <div ref={importScrollRef} className="p-6 overflow-y-auto space-y-5 flex-1">
            {previewItems.length === 0 ? (
              <>
                {/* Upload Scope Selector */}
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
                            uploadScope === "subject_wise"
                              ? "bg-[#2D3A4A] border-[#2D3A4A] text-white"
                              : "border-slate-300"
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
                            uploadScope === "full_set"
                              ? "bg-[#2D3A4A] border-[#2D3A4A] text-white"
                              : "border-slate-300"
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
                            href={chapterChangeHref}
                            onClick={onClose}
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
                              {Array.isArray(q.correctAnswer) && q.correctAnswer.length >= 2 && (
                                <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                  {q.correctAnswer.length} Correct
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
                                  setEditingQuestion({ ...q })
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
                                  const label = OPTION_LETTERS[oi] || String(oi + 1)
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
                                      Option {OPTION_LETTERS[pendingAnswerTick.optIdx] || pendingAnswerTick.optIdx + 1}
                                    </strong>{" "}
                                    as the correct answer for{" "}
                                    <strong>{q.questionNumber ? `Q${q.questionNumber}` : `#${idx + 1}`}</strong>?
                                    {Array.isArray(q.correctAnswer) && q.correctAnswer.length >= 2 && (
                                      <span className="ml-1 text-amber-800">
                                        (Replaces current multiple answers — use Edit / Fix to keep multiple ticks.)
                                      </span>
                                    )}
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
                                  Click an option and confirm to change the correct answer, or use Edit / Fix to tick multiple correct options, update images, swap options, or clean text.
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
              onClick={onClose}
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

      <QuestionBankQuestionEditorModal
        question={editingQuestion}
        mode="preview"
        onClose={() => {
          setEditingQuestion(null)
          setEditingPreviewIndex(null)
        }}
        onChange={setEditingQuestion}
        onSubmit={handleSaveEditedPreviewQuestion}
      />
    </>
  )
}

