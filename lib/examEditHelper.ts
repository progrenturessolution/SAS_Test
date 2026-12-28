export type ExamSectionSource = "exam" | "entrance" | "other" | "departmental"

const ENTRANCE_EXAM_TYPES = new Set([
  "NEET",
  "JEE_MAIN",
  "JEE_ADVANCED",
  "MHT_CET",
  "MHT_CET_PCB",
  "CBSE_BOARD",
  "COMPETITIVE",
  "CUET",
  "NDA",
  "BITSAT",
])

export function getExamSectionSource(exam: { examType?: string } | null | undefined): ExamSectionSource {
  const type = String(exam?.examType || "").trim().toUpperCase()
  if (type === "DEPARTMENTAL" || type.startsWith("DEPARTMENTAL_")) {
    return "departmental"
  }
  if (type === "OTHER" || type === "OTHER_EXAMS") {
    return "other"
  }
  if (ENTRANCE_EXAM_TYPES.has(type)) {
    return "entrance"
  }
  return "exam"
}

export function getExamSectionLabel(exam: { examType?: string } | null | undefined): string {
  const source = getExamSectionSource(exam)
  if (source === "departmental") return "Departmental Exam"
  if (source === "entrance") return "Entrance Exam"
  if (source === "other") return "Other Exam"
  return "Exam Section"
}

export function getExamEditUrl(exam: { _id: string; examType?: string; subject?: string } | null | undefined): string {
  if (!exam?._id) return "/admin/exams"
  const source = getExamSectionSource(exam)
  if (source === "departmental") {
    return `/admin/departmental-exams?edit=${exam._id}`
  }
  if (source === "other") {
    return `/admin/other-exams?edit=${exam._id}`
  }
  if (source === "entrance") {
    return `/admin/ai-generator?edit=${exam._id}`
  }
  return `/admin/exams/${exam._id}/edit`
}

/**
 * Resolves valid totalMarks and required passMarks from explicit values,
 * passingPercentage, and/or nested section question marks so Mongoose ExamSchema
 * persistence never fails when percentage-based flows omit passMarks.
 */
export function resolveExamMarksMetadata(input: {
  totalMarks?: unknown
  passMarks?: unknown
  passingPercentage?: unknown
  sections?: Array<{ questions?: Array<{ marks?: unknown }> }>
}): { totalMarks: number; passMarks: number; passingPercentage: number } {
  const sectionMarksSum = Array.isArray(input.sections)
    ? input.sections.reduce(
        (secAcc, sec) =>
          secAcc +
          (Array.isArray(sec?.questions)
            ? sec.questions.reduce((qAcc, q) => qAcc + Math.max(0, Number(q?.marks) || 0), 0)
            : 0),
        0
      )
    : 0

  const parsedTotal = Number(input.totalMarks)
  const totalMarks =
    Number.isFinite(parsedTotal) && parsedTotal > 0
      ? Math.round(parsedTotal)
      : Math.max(1, Math.round(sectionMarksSum))

  const parsedPct = Number(input.passingPercentage)
  const passingPercentage =
    Number.isFinite(parsedPct) && parsedPct > 0
      ? Math.min(100, Math.max(1, Math.round(parsedPct)))
      : 40

  const hasExplicitPassMarks =
    input.passMarks !== undefined &&
    input.passMarks !== null &&
    String(input.passMarks).trim() !== "" &&
    Number.isFinite(Number(input.passMarks))

  const passMarks = hasExplicitPassMarks
    ? Math.min(totalMarks, Math.max(0, Math.round(Number(input.passMarks))))
    : Math.min(totalMarks, Math.max(1, Math.round((totalMarks * passingPercentage) / 100)))

  return { totalMarks, passMarks, passingPercentage }
}

