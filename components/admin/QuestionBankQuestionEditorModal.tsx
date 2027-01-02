"use client"

import React, { useMemo } from "react"
import {
  ArrowLeftRight,
  Check,
  Eraser,
  ImagePlus,
  Trash2,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { CHAPTERS_DATABASE, EXAM_TARGETS, type CompetitiveSubject } from "@/lib/curriculumData"
import { PYQ_YEAR_OPTIONS } from "@/lib/pyqYears"
import {
  isBankOptionMarkedCorrect,
  sanitizeExtractedQuestionText,
} from "@/lib/questionBankClientUtils"
import { cleanDiagramPixelsAndGetTrim } from "@/lib/pdfDiagramUtils"
import { MathRenderer } from "@/components/exam/MathRenderer"
import { QuestionDiagram } from "@/components/exam/QuestionDiagram"

export interface BankQuestionRow {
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

export const SUBJECT_OPTIONS: CompetitiveSubject[] = [
  "Physics",
  "Chemistry",
  "Mathematics",
  "Biology",
]

export const FORMAT_OPTIONS = [
  { value: "mcq_single", label: "MCQ (Single Correct)" },
  { value: "mcq_multi", label: "MCQ (Multiple Correct)" },
  { value: "assertion", label: "Assertion & Reason" },
  { value: "diagram", label: "Diagram / Visual" },
  { value: "true_false", label: "True / False" },
  { value: "fib", label: "Fill in the Blanks" },
  { value: "descriptive", label: "Descriptive" },
]

export const OPTION_LETTERS = ["A", "B", "C", "D"] as const

export function getOptionAnswerValue(options: string[] | undefined, oi: number): string {
  const txt = String(options?.[oi] || "").trim()
  return txt || `Option ${OPTION_LETTERS[oi] || oi + 1}`
}

export function getSelectedOptionIndices(
  q: Pick<BankQuestionRow, "options" | "correctAnswer" | "questionFormat">
): number[] {
  const len = Math.max(4, Array.isArray(q.options) ? q.options.length : 0)
  const selected: number[] = []
  for (let oi = 0; oi < len; oi++) {
    if (isBankOptionMarkedCorrect(q, q.options?.[oi] || "", oi)) {
      selected.push(oi)
    }
  }
  return selected
}

export function buildCorrectAnswerFromIndices(
  options: string[] | undefined,
  indices: number[]
): string | string[] {
  const uniqueSorted = Array.from(new Set(indices)).sort((a, b) => a - b)
  if (uniqueSorted.length === 0) return ""
  if (uniqueSorted.length === 1) return getOptionAnswerValue(options, uniqueSorted[0])
  return uniqueSorted.map((oi) => getOptionAnswerValue(options, oi))
}

export function syncFormatForOptionAnswerCount(
  prev: BankQuestionRow,
  selectedCount: number
): Pick<BankQuestionRow, "questionFormat" | "type"> {
  if (
    selectedCount >= 2 &&
    (prev.questionFormat === "mcq_single" ||
      prev.questionFormat === "diagram" ||
      prev.questionFormat === "assertion")
  ) {
    return { questionFormat: "mcq_multi", type: "mcq_multi" }
  }
  if (selectedCount <= 1 && prev.questionFormat === "mcq_multi") {
    const hasImg = Boolean(prev.questionImage?.trim() || prev.optionImages?.some(Boolean))
    return { questionFormat: hasImg ? "diagram" : "mcq_single", type: hasImg ? "diagram" : "mcq" }
  }
  return { questionFormat: prev.questionFormat, type: prev.type }
}

export async function readImageFileAsCleanDataUrl(file: File): Promise<string> {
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

export function normalizeQuestionBeforeSave(
  question: BankQuestionRow
): { ok: true; question: BankQuestionRow } | { ok: false; error: string } {
  const hasAnswer = Array.isArray(question.correctAnswer)
    ? question.correctAnswer.some((a) => String(a ?? "").trim().length > 0)
    : Boolean(String(question.correctAnswer ?? "").trim())
  if (!hasAnswer) {
    return {
      ok: false,
      error:
        question.questionFormat === "fib" || question.questionFormat === "descriptive"
          ? "Please enter a correct answer before saving."
          : "Please tick at least one correct option before saving.",
    }
  }

  const cleanedAnswer = Array.isArray(question.correctAnswer)
    ? question.correctAnswer.map((a) => String(a ?? "").trim()).filter(Boolean)
    : String(question.correctAnswer).trim()
  const normalizedAnswer = Array.isArray(cleanedAnswer)
    ? cleanedAnswer.length === 1
      ? cleanedAnswer[0]
      : cleanedAnswer
    : cleanedAnswer
  const formatSync = syncFormatForOptionAnswerCount(
    question,
    Array.isArray(normalizedAnswer) ? normalizedAnswer.length : normalizedAnswer ? 1 : 0
  )
  return {
    ok: true,
    question: {
      ...question,
      ...formatSync,
      correctAnswer: normalizedAnswer,
    },
  }
}

interface QuestionBankQuestionEditorModalProps {
  question: BankQuestionRow | null
  mode: "add" | "edit" | "preview"
  variant?: "bank" | "other"
  topicSuggestions?: string[]
  saving?: boolean
  onClose: () => void
  onChange: React.Dispatch<React.SetStateAction<BankQuestionRow | null>>
  onSubmit: (e: React.FormEvent) => void
}

export function QuestionBankQuestionEditorModal({
  question,
  mode,
  variant = "bank",
  topicSuggestions = [],
  saving = false,
  onClose,
  onChange,
  onSubmit,
}: QuestionBankQuestionEditorModalProps) {
  const isOther = variant === "other"
  const modalChaptersList = useMemo(() => {
    if (!question || isOther) return []
    return CHAPTERS_DATABASE.filter((ch) => ch.subject === question.subject)
  }, [question, isOther])

  if (!question) return null

  const handleImageUploadOrPaste = async (
    target: { kind: "stem" } | { kind: "option"; index: number },
    file: File
  ) => {
    try {
      const dataUrl = await readImageFileAsCleanDataUrl(file)
      onChange((prev) => {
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
          nextOpts.push(`Option ${OPTION_LETTERS[nextOpts.length]}`)
        }
        if (!nextOpts[target.index]?.trim()) {
          nextOpts[target.index] = `Option ${OPTION_LETTERS[target.index] || target.index + 1}`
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
          : `Updated Option ${OPTION_LETTERS[target.index]} image`
      )
    } catch (err: any) {
      toast.error(err?.message || "Could not load image")
    }
  }

  const handleSwapOption = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx) return
    onChange((prev) => {
      if (!prev) return prev
      const nextOpts = [...(prev.options || ["", "", "", ""])]
      while (nextOpts.length < 4) nextOpts.push(`Option ${OPTION_LETTERS[nextOpts.length]}`)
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

      // Keep ticked correctAnswer aligned with whichever slot moved (single or multi)
      let nextAns = prev.correctAnswer
      const prevSelected = getSelectedOptionIndices(prev)
      if (prevSelected.length > 0) {
        const remapped = prevSelected.map((idx) =>
          idx === fromIdx ? toIdx : idx === toIdx ? fromIdx : idx
        )
        nextAns = buildCorrectAnswerFromIndices(nextOpts, remapped)
      }

      return { ...prev, options: nextOpts, optionImages: nextImgs, correctAnswer: nextAns }
    })
    toast.success(`Swapped Option ${OPTION_LETTERS[fromIdx]} and Option ${OPTION_LETTERS[toIdx]}`)
  }

  const handleClipboardPaste = (
    e: React.ClipboardEvent,
    target: { kind: "stem" } | { kind: "option"; index: number }
  ) => {
    const items = Array.from(e.clipboardData?.items || [])
    const imgItem = items.find((it) => it.type.startsWith("image/"))
    if (!imgItem) return
    e.preventDefault()
    const file = imgItem.getAsFile()
    if (file) void handleImageUploadOrPaste(target, file)
  }

  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <form
        onSubmit={onSubmit}
        className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">
            {isOther
              ? "Edit Question"
              : mode === "edit"
                ? "Edit Bank Question"
                : mode === "preview"
                  ? "Edit Extracted Preview Question"
                  : "Add Question to Bank"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4 flex-1 text-xs">
          {!isOther && (
            <div>
              <label className="font-semibold text-slate-700 block mb-1.5">Applicable Exams</label>
              <div className="flex flex-wrap gap-2">
                {EXAM_TARGETS.map((ex) => {
                  const active = question.examTargets.includes(ex.id)
                  return (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => {
                        onChange((prev) => {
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
          )}

          {isOther ? (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="font-semibold text-slate-700 block mb-1">Topic / Chapter</label>
                <input
                  type="text"
                  list="other-exam-editor-topics"
                  value={question.chapter || ""}
                  onChange={(e) =>
                    onChange((prev) =>
                      prev ? { ...prev, chapter: e.target.value, topic: e.target.value } : prev
                    )
                  }
                  placeholder="Enter topic or chapter"
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                />
                {topicSuggestions.length > 0 && (
                  <datalist id="other-exam-editor-topics">
                    {topicSuggestions.map((t) => (
                      <option key={t} value={t} />
                    ))}
                  </datalist>
                )}
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Format</label>
                <select
                  value={question.questionFormat}
                  onChange={(e) =>
                    onChange((prev) => (prev ? { ...prev, questionFormat: e.target.value } : prev))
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
                  value={question.difficulty}
                  onChange={(e) =>
                    onChange((prev) =>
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
                <label className="font-semibold text-slate-700 block mb-1">Marks</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  step="any"
                  value={question.marks}
                  onChange={(e) =>
                    onChange((prev) =>
                      prev ? { ...prev, marks: Math.max(1, Number(e.target.value) || 1) } : prev
                    )
                  }
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white tabular-nums"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Negative Mark</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step="any"
                  value={question.negativeMark}
                  onChange={(e) =>
                    onChange((prev) =>
                      prev ? { ...prev, negativeMark: Math.max(0, Number(e.target.value) || 0) } : prev
                    )
                  }
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white tabular-nums"
                />
              </div>

              {(question.isPYQ || question.pyqReference) && (
                <div className="sm:col-span-2">
                  <label className="font-semibold text-slate-700 block mb-1">Reference Tag</label>
                  <input
                    type="text"
                    value={question.pyqReference || ""}
                    onChange={(e) =>
                      onChange((prev) => (prev ? { ...prev, pyqReference: e.target.value } : prev))
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Subject</label>
              <select
                value={question.subject}
                onChange={(e) => {
                  const nextSub = e.target.value
                  const firstCh = CHAPTERS_DATABASE.find((c) => c.subject === nextSub)
                  onChange((prev) =>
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
                value={question.chapter}
                onChange={(e) => {
                  const matched = CHAPTERS_DATABASE.find((c) => c.name === e.target.value)
                  onChange((prev) =>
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
                value={question.classLevel}
                onChange={(e) => onChange((prev) => (prev ? { ...prev, classLevel: e.target.value } : prev))}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
              >
                <option value="11">Class 11</option>
                <option value="12">Class 12</option>
              </select>
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">Format</label>
              <select
                value={question.questionFormat}
                onChange={(e) =>
                  onChange((prev) => (prev ? { ...prev, questionFormat: e.target.value } : prev))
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
                value={question.difficulty}
                onChange={(e) =>
                  onChange((prev) =>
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
                value={question.isPYQ ? String(question.pyqYear || "") : "practice"}
                onChange={(e) => {
                  if (e.target.value === "practice") {
                    onChange((prev) => (prev ? { ...prev, isPYQ: false, pyqYear: null, pyqReference: "" } : prev))
                  } else {
                    const yr = e.target.value ? Number(e.target.value) : null
                    onChange((prev) =>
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

            {question.isPYQ && (
              <div className="sm:col-span-3">
                <label className="font-semibold text-slate-700 block mb-1">Paper / Shift Reference</label>
                <input
                  type="text"
                  value={question.pyqReference || ""}
                  onChange={(e) =>
                    onChange((prev) => (prev ? { ...prev, pyqReference: e.target.value } : prev))
                  }
                  placeholder="e.g. MHT CET PCM 2025 (19 Apr Shift 1)"
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white"
                />
              </div>
            )}
          </div>
          )}

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="font-semibold text-slate-700">Question Text (supports $...$ LaTeX)</label>
              {(question.questionImage ||
                /\\begin\{(?:matrix|minipage)\}|\\includegraphics|diagram_placeholder/i.test(
                  question.questionText
                )) && (
                <button
                  type="button"
                  onClick={() =>
                    onChange((prev) =>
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
              value={question.questionText}
              onChange={(e) => onChange((prev) => (prev ? { ...prev, questionText: e.target.value } : prev))}
              className="w-full p-2.5 rounded-xl border border-slate-200"
            />
          </div>

          {/* Question Diagram Editor (Preview + Upload + Paste Screenshot + Clear) */}
          <div
            tabIndex={0}
            onPaste={(e) => handleClipboardPaste(e, { kind: "stem" })}
            className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-2.5 focus:outline-none focus:ring-2 focus:ring-[#2D3A4A]/20"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="font-semibold text-slate-700">
                Question Diagram / Figure (Upload image or click here &amp; Ctrl+V screenshot)
              </label>
              <div className="flex items-center gap-2">
                <label className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer">
                  <ImagePlus size={12} /> {question.questionImage ? "Replace Image" : "Upload Image"}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) void handleImageUploadOrPaste({ kind: "stem" }, f)
                      e.target.value = ""
                    }}
                  />
                </label>
                {question.questionImage && (
                  <button
                    type="button"
                    onClick={() =>
                      onChange((prev) => (prev ? { ...prev, questionImage: "" } : prev))
                    }
                    className="px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 size={11} /> Clear
                  </button>
                )}
              </div>
            </div>

            {question.questionImage && (
              <div className="max-w-sm rounded-xl border border-slate-200 bg-white p-2">
                <QuestionDiagram src={question.questionImage} alt="Question Diagram Preview" />
              </div>
            )}

            <input
              type="text"
              value={question.questionImage || ""}
              onChange={(e) =>
                onChange((prev) => (prev ? { ...prev, questionImage: e.target.value } : prev))
              }
              placeholder="Optional: paste data URI, <svg ...>...</svg>, or image URL"
              className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-[11px]"
            />
          </div>

          {/* Options A-D Editor (Text + Option Images + Swap + Multi-Tick Correct) */}
          {question.questionFormat !== "fib" &&
            question.questionFormat !== "descriptive" &&
            (!isOther || question.questionFormat !== "true_false") && (() => {
            const selectedModalIndices = getSelectedOptionIndices(question)
            const selectedModalLabels = selectedModalIndices
              .map((i) => OPTION_LETTERS[i] || String(i + 1))
              .join(", ")
            return (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="font-semibold text-slate-700">
                    Options A–D (Tick one or more correct answers, upload/paste image, or swap mismatched options)
                  </label>
                  {selectedModalIndices.length >= 2 ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                      {selectedModalIndices.length} Correct Selected ({selectedModalLabels})
                    </span>
                  ) : selectedModalIndices.length === 0 ? (
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold">
                      No option ticked
                    </span>
                  ) : null}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[0, 1, 2, 3].map((oi) => {
                    const label = OPTION_LETTERS[oi]
                    const optVal = question.options[oi] || ""
                    const optImg = question.optionImages?.[oi] || ""
                    const isChecked = isBankOptionMarkedCorrect(question, optVal, oi)
                    return (
                      <div
                        key={oi}
                        tabIndex={0}
                        onPaste={(e) => handleClipboardPaste(e, { kind: "option", index: oi })}
                        className={`p-2.5 rounded-xl border space-y-2 transition-colors focus:outline-none focus:ring-2 focus:ring-[#2D3A4A]/20 ${
                          isChecked ? "bg-emerald-50/50 border-emerald-300" : "bg-slate-50/60 border-slate-200"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <button
                            type="button"
                            title={
                              isChecked
                                ? "Click to untick this option"
                                : "Click to mark as correct (multiple options allowed)"
                            }
                            onClick={() =>
                              onChange((prev) => {
                                if (!prev) return prev
                                const currentIndices = getSelectedOptionIndices(prev)
                                const nextIndices = currentIndices.includes(oi)
                                  ? currentIndices.filter((idx) => idx !== oi)
                                  : [...currentIndices, oi]
                                const nextAns = buildCorrectAnswerFromIndices(prev.options, nextIndices)
                                const formatSync = syncFormatForOptionAnswerCount(prev, nextIndices.length)
                                return {
                                  ...prev,
                                  ...formatSync,
                                  correctAnswer: nextAns,
                                }
                              })
                            }
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer border ${
                              isChecked
                                ? "bg-emerald-600 text-white border-emerald-600"
                                : "bg-white text-slate-600 border-slate-200 hover:border-emerald-300"
                            }`}
                          >
                            {isChecked ? <Check size={10} /> : null}
                            Option {label}{" "}
                            {isChecked
                              ? "· Correct"
                              : selectedModalIndices.length >= 1
                                ? "· + Add Correct"
                                : "· Set Correct"}
                          </button>

                          <div className="flex items-center gap-1">
                            <div className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] text-slate-600">
                              <ArrowLeftRight size={10} />
                              <select
                                value=""
                                onChange={(e) => {
                                  if (e.target.value !== "") {
                                    handleSwapOption(oi, Number(e.target.value))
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
                                      with {OPTION_LETTERS[ti]}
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
                                  if (f) void handleImageUploadOrPaste({ kind: "option", index: oi }, f)
                                  e.target.value = ""
                                }}
                              />
                            </label>
                            {optImg && (
                              <button
                                type="button"
                                title="Clear option image"
                                onClick={() =>
                                  onChange((prev) => {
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
                            onChange((prev) => {
                              if (!prev) return prev
                              const opts = [...(prev.options || ["", "", "", ""])]
                              while (opts.length < 4) opts.push("")
                              const prevText = opts[oi]
                              opts[oi] = e.target.value
                              const syncAns = Array.isArray(prev.correctAnswer)
                                ? prev.correctAnswer.map((ans) =>
                                    prevText && String(ans) === prevText ? e.target.value : ans
                                  )
                                : typeof prev.correctAnswer === "string" && prev.correctAnswer === prevText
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
            )
          })()}

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="font-semibold text-slate-700">
                {Array.isArray(question.correctAnswer) && question.correctAnswer.length >= 2
                  ? "Correct Answers (Multiple Selected)"
                  : "Correct Answer (Exact option text, or A/B/C/D)"}
              </label>
              {Array.isArray(question.correctAnswer) && question.correctAnswer.length >= 2 && (
                <button
                  type="button"
                  onClick={() =>
                    onChange((prev) => {
                      if (!prev) return prev
                      const formatSync = syncFormatForOptionAnswerCount(prev, 0)
                      return { ...prev, ...formatSync, correctAnswer: "" }
                    })
                  }
                  className="text-[10px] font-semibold text-rose-600 hover:underline cursor-pointer"
                >
                  Clear All
                </button>
              )}
            </div>
            {Array.isArray(question.correctAnswer) && question.correctAnswer.length >= 2 ? (
              <div className="p-2.5 rounded-lg border border-emerald-200 bg-emerald-50/50 space-y-1.5">
                <div className="flex flex-wrap gap-1.5">
                  {getSelectedOptionIndices(question).map((oi) => (
                    <span
                      key={oi}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-emerald-300 text-emerald-900 text-[11px] font-semibold"
                    >
                      <Check size={10} className="text-emerald-600 shrink-0" />
                      <span>{OPTION_LETTERS[oi] || oi + 1}:</span>
                      <MathRenderer content={getOptionAnswerValue(question.options, oi)} />
                    </span>
                  ))}
                </div>
                <p className="text-[10px] text-emerald-800/80">
                  Managed by the option ticks above (saved safely as separate choices, even when options contain commas).
                </p>
              </div>
            ) : (
              <input
                type="text"
                required
                value={
                  Array.isArray(question.correctAnswer)
                    ? question.correctAnswer.join(", ")
                    : question.correctAnswer
                }
                onChange={(e) =>
                  onChange((prev) => {
                    if (!prev) return prev
                    const formatSync = syncFormatForOptionAnswerCount(prev, e.target.value.trim() ? 1 : 0)
                    return { ...prev, ...formatSync, correctAnswer: e.target.value }
                  })
                }
                className="w-full h-9 px-3 rounded-lg border border-slate-200"
              />
            )}
          </div>

          <div>
            <label className="font-semibold text-slate-700 block mb-1">Explanation / Solution</label>
            <textarea
              rows={2}
              value={question.explanation}
              onChange={(e) =>
                onChange((prev) => (prev ? { ...prev, explanation: e.target.value } : prev))
              }
              className="w-full p-2.5 rounded-xl border border-slate-200"
            />
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-3 bg-slate-50/70">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-[#2D3A4A] hover:bg-[#1E293B] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {saving
              ? "Saving..."
              : isOther
                ? "Save Changes"
                : mode === "preview"
                  ? "Apply to Preview"
                  : "Save Question"}
          </button>
        </div>
      </form>
    </div>
  )
}

