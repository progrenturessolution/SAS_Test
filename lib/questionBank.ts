import zlib from "node:zlib"
import { CHAPTERS_DATABASE, EXAM_TARGETS, type ExamTarget } from "@/lib/curriculumData"
import {
  normalizeFormatInput,
  formatToDbType,
  type CanonicalDbType,
  type CanonicalDifficulty,
  type CanonicalFormat,
} from "@/lib/ai/canonicalSchema"
import { computeDifficultyCounts } from "@/lib/ai/promptBuilder"
import { callGeminiJson } from "@/lib/ai/geminiClient"
import { generateContentWithKeyRotation, getGeminiApiKeys } from "@/lib/gemini"
import { robustJsonParse } from "@/lib/jsonRepair"
import { normalizePyqYears, PYQ_YEAR_OPTIONS } from "@/lib/pyqYears"
import {
  normalizeExamTargetValue,
  normalizeExamTargetsList,
  getExamAllowedSubjects,
  inferExplicitExamFromPaperText,
  doesShiftReferenceBelongToExam,
  detectSubjectHeadingFromLine,
  detectBankSubjectFromText,
  normalizeBankSubject,
  normalizeBankStemHash,
  extractPyqYearFromText,
  mapOptionLetterToIndex,
  extractPaperMetaFromText,
  parseAnswerKeyDetailsFromText,
  parseAnswerKeyMapFromText,
  mergeExtractedBankQuestions,
  sanitizeExtractedOptionText,
  sanitizeExtractedQuestionText,
} from "@/lib/questionBankClientUtils"

export {
  normalizeExamTargetValue,
  normalizeExamTargetsList,
  getExamAllowedSubjects,
  inferExplicitExamFromPaperText,
  doesShiftReferenceBelongToExam,
  detectSubjectHeadingFromLine,
  detectBankSubjectFromText,
  normalizeBankSubject,
  normalizeBankStemHash,
  extractPyqYearFromText,
  mapOptionLetterToIndex,
  extractPaperMetaFromText,
  parseAnswerKeyDetailsFromText,
  parseAnswerKeyMapFromText,
  mergeExtractedBankQuestions,
}

export interface BankImportDefaults {
  examTargets: string[]
  subject: string
  classLevel?: string
  chapter?: string
  lockChapter?: boolean
  topic?: string
  isPYQ?: boolean
  pyqYear?: number | null
  pyqReference?: string
  difficulty?: CanonicalDifficulty
  sourceFile?: string
  preferItemMetadata?: boolean
}

export interface NormalizedBankQuestionInput {
  questionNumber?: number
  examTargets: string[]
  subject: string
  classLevel: string
  chapter: string
  topic?: string
  isPYQ: boolean
  pyqYear: number | null
  pyqReference: string
  questionFormat: CanonicalFormat
  type: CanonicalDbType
  difficulty: CanonicalDifficulty
  questionText: string
  questionImage?: string
  diagramPageIndex?: number
  diagramBox?: [number, number, number, number]
  options: string[]
  optionImages?: string[]
  optionDiagramPageIndex?: number
  optionDiagramBoxes?: Array<[number, number, number, number] | null>
  correctAnswer: string | string[]
  assertionText?: string
  reasonText?: string
  blanks?: { id: number; label?: string; answer: string; alsoAccept: string[]; caseInsensitive: boolean }[]
  caseInsensitive?: boolean
  modelAnswer?: string
  rubric?: string[]
  wordLimit?: number
  explanation: string
  marks: number
  negativeMark: number
  stemHash: string
  sourceFile?: string
  answerNeedsReview?: boolean
  alreadyExists?: boolean
}

export interface BankPoolCandidate {
  _id?: unknown
  questionNumber?: number
  examTargets?: string[]
  subject: string
  classLevel?: string
  chapter: string
  topic?: string
  isPYQ?: boolean
  pyqYear?: number | null
  pyqReference?: string
  questionFormat?: string
  type: string
  difficulty?: string
  questionText: string
  questionImage?: string
  options?: string[]
  optionImages?: string[]
  correctAnswer: string | string[]
  assertionText?: string
  reasonText?: string
  blanks?: { id: number; label?: string; answer: string; alsoAccept?: string[]; caseInsensitive?: boolean }[]
  caseInsensitive?: boolean
  modelAnswer?: string
  rubric?: string[]
  wordLimit?: number
  explanation?: string
  marks?: number
  negativeMark?: number
  stemHash: string
}

export interface BankPlannedSlot {
  subject: string
  grade: string
  formatId: string
  formatLabel?: string
  count: number
  marks: number
  negativeMark: number
  chapters: string[]
}

export type BankFilterMode = "all" | "pyq_only" | "practice_only"

export interface BankSelectionResult {
  questions: Array<{
    id: string
    type: CanonicalDbType
    questionFormat: CanonicalFormat
    questionText: string
    questionImage?: string
    subject: string
    grade: string
    chapter: string
    topic?: string
    difficulty: CanonicalDifficulty
    marks: number
    negativeMark: number
    options: string[]
    optionImages?: string[]
    correctAnswer: string | string[]
    blanks?: { id: number; label?: string; answer: string; alsoAccept: string[]; caseInsensitive: boolean }[]
    caseInsensitive?: boolean
    modelAnswer?: string
    rubric?: string[]
    wordLimit?: number
    explanation: string
    pyqReference?: string
    stemHash: string
    fromQuestionBank: true
  }>
  shortfalls: Array<{
    subject: string
    grade: string
    formatId: string
    formatLabel: string
    requested: number
    fulfilled: number
    missing: number
    chapters: string[]
    marks: number
    negativeMark: number
  }>
  totalRequested: number
  totalFulfilled: number
  usedFreshCount: number
  reusedFallbackCount: number
}

const CHAPTER_ALIAS_MAP: Record<string, string> = {
  // Subject-specific disambiguations first
  "thermodynamics::physics": "Thermodynamics",
  "heat and thermodynamics::physics": "Thermodynamics",
  "thermodynamics::chemistry": "Chemical Thermodynamics",
  "biomolecules::chemistry": "Biomolecules (Chemistry)",
  "biomolecules::biology": "Biomolecules (Biology)",
  "vector algebra::physics": "Mathematical Methods",
  "vector algebra::mathematics": "Vectors",
  "electrostatics::physics": "Electrostatics (Class 12)",
  "capacitor::physics": "Electrostatics (Class 12)",
  "capacitance::physics": "Electrostatics (Class 12)",
  // Physics
  "alternating current": "AC Circuits",
  "ac circuits": "AC Circuits",
  "rotational motion": "Rotational Dynamics",
  "center of mass": "Rotational Dynamics",
  "circular motion": "Rotational Dynamics",
  "geometrical optics": "Optics",
  "ray optics": "Optics",
  "thermal physics": "Thermal Properties of Matter",
  "thermal properties of matter": "Thermal Properties of Matter",
  "properties of matter": "Mechanical Properties of Fluids",
  "kinetic theory of gases": "Kinetic Theory of Gases and Radiation",
  "waves": "Superposition of Waves",
  "simple harmonic motion": "Oscillations",
  "shm": "Oscillations",
  "magnetics": "Magnetic Fields due to Electric Current",
  "moving charges and magnetism": "Magnetic Fields due to Electric Current",
  "magnetic properties of matter": "Magnetic Materials",
  "atoms and nuclei": "Structure of Atoms and Nuclei",
  "dual nature of radiation": "Dual Nature of Radiation and Matter",
  "electronic devices": "Semiconductor Devices",
  "semiconductors": "Semiconductors",
  "communication systems": "Electromagnetic Waves and Communication System",
  "electromagnetic waves": "Electromagnetic Waves and Communication System",
  "work power and energy": "Laws of Motion",
  "work energy and power": "Laws of Motion",
  "motion in a straight line": "Motion in a Plane",
  // Chemistry
  "chemical bonding and molecular structure": "Chemical Bonding",
  "redox reactions": "Redox Reaction",
  "periodic table and periodicity": "Modern Periodic Table",
  "classification of elements and periodicity": "Modern Periodic Table",
  "s block elements": "Elements of Group 1 and 2",
  "elements of groups 1 and 2": "Elements of Group 1 and 2",
  "hydrogen": "Elements of Group 1 and 2",
  "p block elements": "Elements of Groups 16, 17 and 18",
  "d and f block elements": "Transition and Inner Transition Elements",
  "isolation of elements": "Transition and Inner Transition Elements",
  "gaseous state": "States of Matter",
  "surface chemistry": "Adsorption and Colloids",
  "chemical kinetics and nuclear chemistry": "Chemical Kinetics",
  "practical organic chemistry": "Basic Analytical Techniques",
  "basics of organic chemistry": "Basic Principles of Organic Chemistry",
  "general organic chemistry": "Basic Principles of Organic Chemistry",
  "ionic equilibrium": "Ionic Equilibria",
  "haloalkanes and haloarenes": "Halogen Derivatives",
  "compounds containing nitrogen": "Amines",
  "polymers": "Introduction to Polymer Chemistry",
  "environmental chemistry": "Green Chemistry and Nanochemistry",
  // Mathematics
  "3d geometry": "Line and Plane",
  "three dimensional geometry": "Line and Plane",
  "matrices and determinants": "Matrices",
  "definite integration": "Definite Integration",
  "indefinite integrals": "Indefinite Integration",
  "indefinite integration": "Indefinite Integration",
  "area under the curves": "Application of Definite Integration",
  "application of derivatives": "Applications of Derivatives",
  "limits continuity and differentiability": "Limits",
  "continuity and differentiability": "Continuity",
  "differentiation": "Differentiation (Class 12)",
  "vectors": "Vectors",
  "straight lines and pair of straight lines": "Straight Line",
  "parabola": "Conic Sections",
  "ellipse": "Conic Sections",
  "hyperbola": "Conic Sections",
  "complex numbers": "Complex Numbers",
  "quadratic equation and inequalities": "Complex Numbers",
  "permutations and combinations": "Permutations and Combination",
  "relations and functions": "Functions",
  "binomial theorem": "Methods of Induction and Binomial Theorem",
  "mathematical induction": "Methods of Induction and Binomial Theorem",
  "mathematical reasoning": "Mathematical Logic",
  "statistics": "Measures of Dispersion",
  "trigonometric ratio and identites": "Trigonometry - I",
  "height and distance": "Trigonometry - II",
  "trigonometric functions and equations": "Trigonometric Functions",
  "inverse trigonometric functions": "Trigonometric Functions",
}

export function resolveBankChapter(
  rawChapter: string | undefined,
  subject: string,
  examTarget?: string,
  preferredClass?: string,
  opts?: { alignGradeToChapter?: boolean }
): { chapter: string; classLevel: string } {
  const normSub = normalizeBankSubject(subject)
  const subChapters = CHAPTERS_DATABASE.filter((c) => c.subject === normSub)
  const cleanRaw = String(rawChapter || "").trim()
  const pickGrade = (matchedGrade: string) =>
    opts?.alignGradeToChapter
      ? matchedGrade
      : preferredClass === "11" || preferredClass === "12"
        ? preferredClass
        : matchedGrade

  if (cleanRaw) {
    const cleanLower = cleanRaw.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim()
    // 0. Explicit Hugging Face / textbook alias match
    const aliasedName =
      CHAPTER_ALIAS_MAP[`${cleanLower}::${normSub.toLowerCase()}`] || CHAPTER_ALIAS_MAP[cleanLower]
    if (aliasedName) {
      const aliasedCh = subChapters.find((c) => c.name.toLowerCase() === aliasedName.toLowerCase())
      if (aliasedCh) {
        return {
          chapter: aliasedCh.name,
          classLevel: pickGrade(aliasedCh.grade),
        }
      }
    }
    // 1. Exact case-insensitive match
    const exact = subChapters.find((c) => c.name.toLowerCase() === cleanRaw.toLowerCase())
    if (exact) {
      return { chapter: exact.name, classLevel: pickGrade(exact.grade) }
    }
    // 2. Token inclusion match
    const partial = subChapters.find((c) => {
      const chNorm = c.name.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim()
      return chNorm.includes(cleanLower) || cleanLower.includes(chNorm)
    })
    if (partial) {
      return { chapter: partial.name, classLevel: pickGrade(partial.grade) }
    }
    // 3. Subtopic match
    const bySubtopic = subChapters.find((c) =>
      (c.subtopics || []).some((st) => st.toLowerCase().includes(cleanLower) || cleanLower.includes(st.toLowerCase()))
    )
    if (bySubtopic) {
      return { chapter: bySubtopic.name, classLevel: pickGrade(bySubtopic.grade) }
    }
    // Preserve custom chapter name cleanly if valid
    return {
      chapter: cleanRaw,
      classLevel: preferredClass === "11" || preferredClass === "12" ? preferredClass : "12",
    }
  }

  const examFilter = examTarget ? normalizeExamTargetValue(examTarget) : undefined
  const fallback =
    subChapters.find(
      (c) =>
        (!preferredClass || c.grade === preferredClass) &&
        (!examFilter || c.exams.includes(examFilter as ExamTarget))
    ) || subChapters[0]

  return {
    chapter: fallback?.name || `${normSub} Core Concepts`,
    classLevel: preferredClass === "11" || preferredClass === "12" ? preferredClass : (fallback?.grade || "12"),
  }
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec) || 32))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16) || 32))
}

/**
 * Reads a DOCX (OOXML ZIP archive) purely in Node using built-in zlib
 * and extracts readable paragraph-preserving text including Word math runs (<m:t>).
 */
export function extractTextFromDocxBuffer(buffer: Buffer): string {
  const entries = new Map<string, Buffer>()

  // 1. Read ZIP Central Directory first (always contains authoritative compressed sizes even with streaming flags)
  const eocdOffset = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  if (eocdOffset >= 0 && eocdOffset + 20 <= buffer.length) {
    const cdOffset = buffer.readUInt32LE(eocdOffset + 16)
    const totalEntries = buffer.readUInt16LE(eocdOffset + 10)
    let pos = cdOffset
    for (let i = 0; i < totalEntries && pos + 46 <= buffer.length; i++) {
      if (buffer.readUInt32LE(pos) !== 0x02014b50) break
      const compression = buffer.readUInt16LE(pos + 10)
      const compSize = buffer.readUInt32LE(pos + 20)
      const fnLen = buffer.readUInt16LE(pos + 28)
      const exLen = buffer.readUInt16LE(pos + 30)
      const cmLen = buffer.readUInt16LE(pos + 32)
      const localOffset = buffer.readUInt32LE(pos + 42)
      const fn = buffer.toString("utf8", pos + 46, pos + 46 + fnLen)
      if ((fn === "word/document.xml" || /^word\/footnotes\d*\.xml$/.test(fn)) && localOffset + 30 <= buffer.length) {
        try {
          const lFnLen = buffer.readUInt16LE(localOffset + 26)
          const lExLen = buffer.readUInt16LE(localOffset + 28)
          const dStart = localOffset + 30 + lFnLen + lExLen
          if (dStart + compSize <= buffer.length) {
            const raw = buffer.subarray(dStart, dStart + compSize)
            const xmlBuf = compression === 8 ? zlib.inflateRawSync(raw) : raw
            entries.set(fn, xmlBuf)
          }
        } catch {
          // Ignore malformed entry
        }
      }
      pos += 46 + fnLen + exLen + cmLen
    }
  }

  // 2. Local File Header scan fallback if EOCD was absent
  if (!entries.has("word/document.xml")) {
    let offset = 0
    while (offset + 30 <= buffer.length) {
      if (buffer.readUInt32LE(offset) !== 0x04034b50) break
      const flags = buffer.readUInt16LE(offset + 6)
      const compression = buffer.readUInt16LE(offset + 8)
      const compressedSize = buffer.readUInt32LE(offset + 18)
      const fileNameLength = buffer.readUInt16LE(offset + 26)
      const extraLength = buffer.readUInt16LE(offset + 28)
      const nameStart = offset + 30
      const dataStart = nameStart + fileNameLength + extraLength
      if (dataStart > buffer.length || compressedSize === 0 || dataStart + compressedSize > buffer.length) break
      const fileName = buffer.toString("utf8", nameStart, nameStart + fileNameLength)
      if (fileName === "word/document.xml" || /^word\/footnotes\d*\.xml$/.test(fileName)) {
        try {
          const slice = buffer.subarray(dataStart, dataStart + compressedSize)
          entries.set(fileName, compression === 8 ? zlib.inflateRawSync(slice) : slice)
        } catch {
          // Ignore malformed entry
        }
      }
      offset = dataStart + compressedSize
      if ((flags & 0x0008) !== 0 && offset + 16 <= buffer.length && buffer.readUInt32LE(offset) === 0x08074b50) {
        offset += 16
      }
    }
  }

  const docXml = entries.get("word/document.xml")?.toString("utf8") || ""
  const footnoteXml = Array.from(entries.entries())
    .filter(([k]) => k.startsWith("word/footnotes"))
    .map(([, v]) => v.toString("utf8"))
    .join("\n")
  const finalXml = `${docXml}\n${footnoteXml}`.trim()
  if (!finalXml) return ""

  const withBreaks = finalXml
    .replace(/<w:br\b[^>]*\/?>/gi, "\n")
    .replace(/<w:tab\b[^>]*\/?>/gi, " ")
    .replace(/<\/w:p>/gi, "\n")
    .replace(/<\/w:tr>/gi, "\n")
    .replace(/<\/w:tc>/gi, " | ")
    .replace(/<[^>]+>/g, "")

  return decodeXmlEntities(withBreaks)
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

export async function extractTextFromPdfBuffer(buffer: Buffer): Promise<string> {
  try {
    const { extractText } = await import("unpdf")
    const { text } = await extractText(new Uint8Array(buffer))
    const fullText = Array.isArray(text) ? text.join("\f") : (text || "")
    if (fullText && fullText.trim().length > 0) {
      return fullText.trim()
    }
  } catch (err) {
    console.warn("[QuestionBank][unpdf] warning:", err)
  }

  try {
    // @ts-ignore - pdf-parse lacks strict TS types
    const pdfParse = (await import("pdf-parse")).default
    const pdfBuffer = Buffer.alloc(buffer.length)
    buffer.copy(pdfBuffer)
    const parsed = await pdfParse(pdfBuffer)
    if (parsed?.text) return String(parsed.text).trim()
  } catch (err) {
    console.warn("[QuestionBank][pdf-parse] warning:", err)
  }

  return ""
}

const Q_START_RE = /^(?:Q(?:uestion)?\.?\s*)?(\d{1,4})\s*[.):-]\s+(.+)/i
const OPT_START_RE = /^(?:\(|\[)?([A-Da-d1-4])(?:\)|\]|\.)\s+(.+)$/
const ANS_LINE_RE = /^(?:correct\s*answer|correct\s*option|answer|ans|key)\s*[:=\-]\s*(.+)$/i
const EXPL_LINE_RE = /^(?:explanation|solution|sol|hint)\s*[:=\-]\s*(.+)$/i

function stripMarkdownBoldStars(text: string): string {
  if (!text || !text.includes("**")) return text
  return text.replace(/\*\*([^*\n]+?)\*\*/g, "$1").replace(/\*\*/g, "")
}

export function normalizeImportedBankItem(
  raw: Record<string, unknown>,
  defaults: BankImportDefaults,
  answerKeyMap?: Record<string, string>
): NormalizedBankQuestionInput | null {
  const rawImg = String(raw.questionImage ?? raw.diagramSvg ?? "").trim()
  const rawDiagramBox = Array.isArray(raw.diagramBox) ? raw.diagramBox.map(Number) : null
  const validDiagramBox =
    rawDiagramBox &&
    rawDiagramBox.length === 4 &&
    rawDiagramBox.every((n) => Number.isFinite(n) && n >= 0 && n <= 1000) &&
    rawDiagramBox[2] - rawDiagramBox[0] >= 25 &&
    rawDiagramBox[3] - rawDiagramBox[1] >= 25
      ? (rawDiagramBox as [number, number, number, number])
      : undefined
  const hasStemDiagram = Boolean(rawImg || validDiagramBox)

  const questionText = sanitizeExtractedQuestionText(
    String(raw.questionText ?? raw.question ?? raw.prompt ?? "").trim(),
    hasStemDiagram
  )
  if (questionText.length < 5) return null

  const rawQNum = Number(raw.questionNumber ?? raw.qNo ?? 0)
  const questionNumber = Number.isFinite(rawQNum) && rawQNum >= 1 && rawQNum <= 500 ? Math.round(rawQNum) : undefined

  const examTargets = normalizeExamTargetsList(
    raw.examTargets ?? raw.exams ?? raw.examTarget ?? defaults.examTargets,
    defaults.examTargets[0] || "NEET"
  )
  const allowedSubjects = getExamAllowedSubjects(examTargets)
  const defaultSubRaw = String(defaults.subject || "").trim()
  const isFullSetAuto = defaultSubRaw.toUpperCase() === "AUTO" || defaultSubRaw.toUpperCase() === "FULL_SET"
  const rawSubHint = String(raw.subject ?? (isFullSetAuto ? "" : defaultSubRaw)).trim()
  const subject = normalizeBankSubject(
    rawSubHint,
    `${questionText} ${String(raw.chapter || "")} ${String(raw.explanation || "")}`,
    allowedSubjects
  )
  const rawClass = String(
    defaults.lockChapter && (defaults.classLevel === "11" || defaults.classLevel === "12")
      ? defaults.classLevel
      : (raw.classLevel ?? raw.grade ?? defaults.classLevel ?? "")
  ).replace(/[^\d]/g, "")
  const resolvedChapterInput =
    defaults.lockChapter && defaults.chapter
      ? String(defaults.chapter)
      : String(raw.chapter ?? defaults.chapter ?? "")
  const { chapter, classLevel } = resolveBankChapter(
    resolvedChapterInput,
    subject,
    examTargets[0],
    rawClass === "11" || rawClass === "12" ? rawClass : defaults.classLevel,
    defaults.preferItemMetadata && !defaults.lockChapter ? { alignGradeToChapter: true } : undefined
  )

  const lockAsPractice = defaults.isPYQ === false && raw.isPYQ !== true
  const inferredYear = lockAsPractice
    ? null
    : extractPyqYearFromText(`${questionText} ${String(raw.pyqReference || defaults.pyqReference || "")}`)
  const rawYearVal = lockAsPractice ? 0 : Number(raw.pyqYear ?? raw.year ?? inferredYear ?? defaults.pyqYear ?? 0)
  const validYear =
    !lockAsPractice && Number.isFinite(rawYearVal) && rawYearVal >= 1999 && rawYearVal <= 2026
      ? Math.round(rawYearVal)
      : null
  const isPYQ = lockAsPractice
    ? false
    : raw.isPYQ !== undefined
      ? Boolean(raw.isPYQ)
      : validYear !== null || Boolean(defaults.isPYQ)
  const rawRefTrimmed = String(raw.pyqReference || "").trim()
  const pyqReference = String(
    defaults.preferItemMetadata && isPYQ && rawRefTrimmed
      ? rawRefTrimmed
      : defaults.pyqReference ||
        (isPYQ
          ? rawRefTrimmed ||
            (validYear ? `${examTargets[0].replace("_", " ")} ${validYear}` : `${examTargets[0].replace("_", " ")} PYQ`)
          : "")
  ).trim()

  const rawDifficulty = String(raw.difficulty ?? defaults.difficulty ?? "medium").toLowerCase().trim()
  const difficulty: CanonicalDifficulty =
    rawDifficulty === "easy" ? "easy" : rawDifficulty === "hard" ? "hard" : "medium"

  const rawOptBoxesRaw = Array.isArray(raw.optionDiagramBoxes) ? raw.optionDiagramBoxes : null
  const validOptionDiagramBoxes =
    rawOptBoxesRaw && rawOptBoxesRaw.length > 0
      ? rawOptBoxesRaw.slice(0, 4).map((box: unknown) => {
          if (!Array.isArray(box) || box.length !== 4) return null
          const nums = box.map(Number)
          if (nums.every((n) => Number.isFinite(n) && n >= 0 && n <= 1000) && nums[2] - nums[0] >= 20 && nums[3] - nums[1] >= 20) {
            return nums as [number, number, number, number]
          }
          return null
        })
      : undefined
  const hasOptionDiagramBoxes = Boolean(validOptionDiagramBoxes?.some(Boolean))
  const rawOptPageIdx = Number(raw.optionDiagramPageIndex ?? raw.diagramPageIndex)
  const optionDiagramPageIndex =
    hasOptionDiagramBoxes && Number.isFinite(rawOptPageIdx) && rawOptPageIdx >= 0
      ? Math.round(rawOptPageIdx)
      : undefined

  const rawOptImages = Array.isArray(raw.optionImages)
    ? raw.optionImages.map((u) => (typeof u === "string" ? u.trim() : ""))
    : []
  const hasRawOptImages = rawOptImages.some(Boolean)

  const rawFormatStr = String(raw.questionFormat ?? raw.type ?? "").trim().toLowerCase()
  const isNumericalHint =
    rawFormatStr.includes("numerical") || rawFormatStr.includes("integer") || rawFormatStr.includes("numeric")
  const rawFormatHint = isNumericalHint
    ? "fib"
    : String(raw.questionFormat ?? raw.type ?? (rawImg || hasOptionDiagramBoxes || hasRawOptImages ? "diagram" : "mcq_single"))
  let questionFormat = normalizeFormatInput(rawFormatHint)
  if ((rawImg || hasOptionDiagramBoxes || hasRawOptImages) && rawFormatHint === "mcq_single") {
    questionFormat = "diagram"
  }

  let options: string[] = Array.isArray(raw.options)
    ? raw.options
        .map((o, idx) =>
          sanitizeExtractedOptionText(
            String(o ?? ""),
            idx,
            Boolean(validOptionDiagramBoxes?.[idx] || rawOptImages[idx])
          )
        )
        .filter(Boolean)
    : []
  if (options.length === 0) {
    const optCandidates = [raw.optionA, raw.optionB, raw.optionC, raw.optionD]
      .map((o, idx) =>
        sanitizeExtractedOptionText(
          String(o ?? ""),
          idx,
          Boolean(validOptionDiagramBoxes?.[idx] || rawOptImages[idx])
        )
      )
      .filter(Boolean)
    if (optCandidates.length > 0) options = optCandidates
  }
  if (hasOptionDiagramBoxes || hasRawOptImages) {
    const expectedLen = Math.max(
      4,
      validOptionDiagramBoxes?.length || 0,
      rawOptImages.length,
      options.length
    )
    const padded = options.map((o, idx) =>
      sanitizeExtractedOptionText(o, idx, true)
    )
    while (padded.length < Math.min(4, expectedLen)) {
      padded.push(`Option ${["A", "B", "C", "D"][padded.length] || padded.length + 1}`)
    }
    options = padded
  }

  if (options.length === 0 && questionFormat === "mcq_single" && (isNumericalHint || /____|nearest integer/i.test(questionText))) {
    questionFormat = "fib"
  }

  if (questionFormat === "assertion" && options.length === 0) {
    options = [
      "Both Assertion (A) and Reason (R) are true, and Reason (R) is the correct explanation of Assertion (A).",
      "Both Assertion (A) and Reason (R) are true, but Reason (R) is NOT the correct explanation of Assertion (A).",
      "Assertion (A) is true, but Reason (R) is false.",
      "Assertion (A) is false, but Reason (R) is true.",
    ]
  }
  if (questionFormat === "true_false") {
    options = ["True", "False"]
  }

  let correctAnswer: string | string[] = ""
  const keyedAnswer = questionNumber && answerKeyMap ? String(answerKeyMap[String(questionNumber)] || "").trim() : ""
  const skipOptionLetterLookup = !keyedAnswer && Boolean(raw.answerResolvedToOptionText)
  if (keyedAnswer) {
    const optIdx = options.length > 0 ? mapOptionLetterToIndex(keyedAnswer) : -1
    if (optIdx >= 0 && options[optIdx]) {
      correctAnswer = options[optIdx]
    } else if (questionFormat === "true_false") {
      correctAnswer = keyedAnswer.toLowerCase().includes("false")
        ? "False"
        : keyedAnswer.toLowerCase().includes("true")
          ? "True"
          : ""
    } else {
      correctAnswer = keyedAnswer
    }
  } else if (Array.isArray(raw.correctAnswer) && raw.correctAnswer.length > 0) {
    correctAnswer = raw.correctAnswer.map((a) => String(a ?? "").trim()).filter(Boolean)
  } else {
    const ansStr = String(raw.correctAnswer || raw.answer || "").trim()
    const optIdx = !skipOptionLetterLookup && options.length > 0 ? mapOptionLetterToIndex(ansStr) : -1
    if (optIdx >= 0 && options[optIdx]) {
      correctAnswer = options[optIdx]
    } else if (questionFormat === "true_false") {
      correctAnswer = ansStr.toLowerCase().includes("false") ? "False" : ansStr.toLowerCase().includes("true") ? "True" : ""
    } else {
      correctAnswer = ansStr
    }
  }

  const answerMissing = Array.isArray(correctAnswer)
    ? correctAnswer.length === 0
    : !String(correctAnswer || "").trim()

  if (
    Array.isArray(correctAnswer) &&
    correctAnswer.length >= 2 &&
    (questionFormat === "mcq_single" || questionFormat === "diagram" || questionFormat === "assertion")
  ) {
    questionFormat = "mcq_multi"
  }

  const marks = Math.max(1, Number(raw.marks) || 4)
  const negativeMark = questionFormat === "descriptive" ? 0 : Math.max(0, Number(raw.negativeMark ?? 1) || 0)
  const explanation = stripMarkdownBoldStars(String(raw.explanation ?? raw.solution ?? "").trim())
  const dbType = formatToDbType(questionFormat)

  const resolvedText =
    questionFormat === "fib" && !questionText.includes("___")
      ? `${questionText} ___`
      : questionText

  const fibBlanks =
    questionFormat === "fib"
      ? [
          {
            id: 1,
            label: "Numerical Answer",
            answer: Array.isArray(correctAnswer) ? String(correctAnswer[0] || "") : String(correctAnswer || ""),
            alsoAccept: [],
            caseInsensitive: true,
          },
        ]
      : undefined

  const rawDiagPageIdx = Number(raw.diagramPageIndex)
  const diagramPageIndex =
    validDiagramBox && Number.isFinite(rawDiagPageIdx) && rawDiagPageIdx >= 0
      ? Math.round(rawDiagPageIdx)
      : undefined

  const optionImages = Array.isArray(raw.optionImages)
    ? raw.optionImages.map((u) => (typeof u === "string" ? u.trim() : ""))
    : []
  const hasOptionImages = optionImages.some(Boolean)

  const hasImgKey = rawImg || optionImages.find(Boolean) || ""
  const needsDistinctFingerprint = Boolean(
    hasImgKey ||
      (isPYQ && questionNumber !== undefined && pyqReference) ||
      (options.length >= 2 && resolvedText.length < 110)
  )
  const baseStemHash = normalizeBankStemHash(
    needsDistinctFingerprint ? resolvedText.slice(0, 155) : resolvedText
  )
  let resolvedStemHash = baseStemHash
  if (needsDistinctFingerprint) {
    const fingerprintSource = `${pyqReference}::${questionNumber ?? ""}::${resolvedText}::${options.join("|")}::${hasImgKey}`
    let h1 = 0x811c9dc5
    let h2 = 0x9e3779b9
    for (let i = 0; i < fingerprintSource.length; i++) {
      const ch = fingerprintSource.charCodeAt(i)
      h1 = Math.imul(h1 ^ ch, 0x01000193)
      h2 = Math.imul(h2 ^ ch, 0x85ebca6b)
    }
    const suffix = `${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`
    resolvedStemHash = `${baseStemHash.slice(0, 162)}_${suffix}`
  }

  return {
    ...(questionNumber !== undefined ? { questionNumber } : {}),
    examTargets,
    subject,
    classLevel,
    chapter,
    topic: raw.topic ? String(raw.topic).trim() : defaults.topic,
    isPYQ,
    pyqYear: validYear,
    pyqReference,
    questionFormat,
    type: dbType,
    difficulty,
    questionText: resolvedText,
    ...(rawImg ? { questionImage: rawImg } : {}),
    ...(validDiagramBox ? { diagramBox: validDiagramBox, diagramPageIndex } : {}),
    options,
    ...(hasOptionImages ? { optionImages } : {}),
    ...(hasOptionDiagramBoxes ? { optionDiagramBoxes: validOptionDiagramBoxes, optionDiagramPageIndex } : {}),
    correctAnswer: answerMissing ? "Pending Review" : correctAnswer,
    ...(fibBlanks ? { blanks: fibBlanks, caseInsensitive: true } : {}),
    explanation: explanation || (isPYQ && validYear ? `Standard ${pyqReference} solution.` : "Concept verified solution."),
    marks,
    negativeMark,
    stemHash: resolvedStemHash,
    sourceFile: defaults.sourceFile,
    answerNeedsReview: Boolean(raw.answerNeedsReview) || answerMissing,
  }
}

export function parsePatternQuestionsFromText(
  rawText: string,
  defaults: BankImportDefaults
): NormalizedBankQuestionInput[] {
  const lines = String(rawText || "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => Boolean(l) && !/^[=\-_]{4,}$/.test(l))

  const isAutoSubject = String(defaults.subject || "").trim().toUpperCase() === "AUTO"
  const blocks: Array<{ lines: string[]; sectionSubject: string | null }> = []
  let cur: string[] = []
  let activeSectionSubject: string | null = null
  let curSectionSubject: string | null = null

  for (const line of lines) {
    const headingSub = detectSubjectHeadingFromLine(line)
    if (headingSub) {
      if (cur.length > 0) {
        blocks.push({ lines: cur, sectionSubject: curSectionSubject })
        cur = []
      }
      activeSectionSubject = headingSub
      continue
    }
    if (Q_START_RE.test(line)) {
      if (cur.length > 0) blocks.push({ lines: cur, sectionSubject: curSectionSubject })
      const m = line.match(Q_START_RE)
      cur = [m ? m[2] : line]
      curSectionSubject = activeSectionSubject
    } else if (cur.length > 0) {
      cur.push(line)
    }
  }
  if (cur.length > 0) blocks.push({ lines: cur, sectionSubject: curSectionSubject })

  const parsed: NormalizedBankQuestionInput[] = []
  for (const { lines: block, sectionSubject } of blocks) {
    const qLines: string[] = []
    const options: string[] = []
    let rawAnswer = ""
    const explLines: string[] = []
    let mode: "question" | "options" | "explanation" = "question"

    for (const line of block) {
      const expM = line.match(EXPL_LINE_RE)
      if (expM) {
        mode = "explanation"
        explLines.push(expM[1].trim())
        continue
      }
      const ansM = line.match(ANS_LINE_RE)
      if (ansM) {
        rawAnswer = ansM[1].trim()
        continue
      }
      const optM = line.match(OPT_START_RE)
      if (optM && options.length < 4) {
        mode = "options"
        const hasMarker = /\*$|\(correct\)|\[correct\]|✓/i.test(optM[2])
        const cleanOpt = optM[2]
          .replace(/\s*\*\s*$/, "")
          .replace(/\s*\((?:correct|ans)\)\s*$/i, "")
          .replace(/\s*\[correct\]\s*$/i, "")
          .replace(/\s*✓\s*$/g, "")
          .trim()
        options.push(cleanOpt)
        if (hasMarker && !rawAnswer) {
          rawAnswer = optM[1].toUpperCase()
        }
        continue
      }

      if (mode === "explanation") {
        explLines.push(line)
      } else if (mode === "options" && options.length > 0) {
        options[options.length - 1] = `${options[options.length - 1]} ${line}`.trim()
      } else {
        qLines.push(line)
      }
    }

    const questionText = qLines.join("\n").trim()
    if (questionText.length < 5) continue

    const isAssertion =
      /Assertion\s*\(?A\)?[\s\S]*Reason\s*\(?R\)?/i.test(questionText)
    const isFib = /_{3,}/.test(questionText) && options.length === 0

    const item = normalizeImportedBankItem(
      {
        ...(sectionSubject ? { subject: sectionSubject } : isAutoSubject ? {} : { subject: defaults.subject }),
        questionText,
        options,
        correctAnswer: rawAnswer,
        explanation: explLines.join(" ").trim(),
        questionFormat: isAssertion ? "assertion" : isFib ? "fib" : "mcq_single",
      },
      defaults
    )
    if (item) parsed.push(item)
  }

  return parsed
}

export async function extractAnswerKeyFromImagesWithAI(
  pages: Array<{ pageNumber: number; imageBase64: string; mimeType: string }>
): Promise<Record<string, string>> {
  const keys = getGeminiApiKeys()
  if (keys.length === 0 || pages.length === 0) return {}

  const prompt = [
    "Extract EVERY question number -> answer mapping from these Answer Key page image(s).",
    "MCQ answers are option letters A/B/C/D; Numerical/Integer answers are numbers (e.g. 6, 16, 1126, 395).",
    `Return ONLY a JSON object mapping string question numbers to answers, like: { "1": "C", "2": "A", "21": "6" }`,
  ].join("\n")

  const res = await generateContentWithKeyRotation({
    payload: {
      contents: [
        {
          role: "user",
          parts: [
            { text: prompt },
            ...pages.map((p) => ({
              inlineData: {
                mimeType: p.mimeType || "image/jpeg",
                data: p.imageBase64,
              },
            })),
          ],
        },
      ],
      generationConfig: {
        temperature: 0.05,
        maxOutputTokens: 8192,
        responseMimeType: "application/json",
      },
    },
    timeoutMs: 25_000,
  })

  const parsed = robustJsonParse<Record<string, unknown>>(res.text)
  const out: Record<string, string> = {}
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    for (const [k, v] of Object.entries(parsed)) {
      const qn = String(k).replace(/[^\d]/g, "")
      const ans = String(v ?? "").trim()
      if (qn && ans) out[qn] = /^[a-e]$/i.test(ans) ? ans.toUpperCase() : ans
    }
  }
  return out
}

export async function parsePageImagesWithAI(params: {
  pages: Array<{ pageNumber: number; imageBase64: string; mimeType: string; pageTextHint?: string }>
  defaults: BankImportDefaults
  answerKeyMap?: Record<string, string>
  sectionSubjectHint?: string
  targetQuestionNumbers?: number[]
}): Promise<NormalizedBankQuestionInput[]> {
  const keys = getGeminiApiKeys()
  if (keys.length === 0 || params.pages.length === 0) return []

  const examTargets = normalizeExamTargetsList(params.defaults.examTargets)
  const examListStr = examTargets.join(", ")
  const isFullSetAuto = String(params.defaults.subject || "").trim().toUpperCase() === "AUTO"
  const allowedSubjects = isFullSetAuto
    ? getExamAllowedSubjects(examTargets)
    : [normalizeBankSubject(params.defaults.subject)]

  const hintedSubs = params.sectionSubjectHint
    ? params.sectionSubjectHint
        .split(",")
        .map((s) => s.trim())
        .filter((s) => allowedSubjects.includes(s))
    : []
  const catalogSubjects = hintedSubs.length > 0 ? hintedSubs : allowedSubjects

  const chapterCatalog = catalogSubjects
    .map(
      (sub) =>
        `${sub}: ${CHAPTERS_DATABASE.filter((c) => c.subject === sub)
          .map((c) => c.name)
          .join(", ")}`
    )
    .join("\n")

  const pageNumsLabel = params.pages.map((p) => p.pageNumber).join(", ")
  const textHint = params.pages
    .map((p) => (p.pageTextHint ? `--- Page ${p.pageNumber} hint ---\n${p.pageTextHint.slice(0, 480)}` : ""))
    .filter(Boolean)
    .join("\n")

  const targetNums = Array.isArray(params.targetQuestionNumbers)
    ? Array.from(new Set(params.targetQuestionNumbers.map(Number).filter((n) => Number.isFinite(n) && n >= 1 && n <= 500))).sort((a, b) => a - b)
    : []

  const visualPrompt = [
    targetNums.length > 0
      ? `CRITICAL RECOVERY PASS: From PDF Page(s) [${pageNumsLabel}] (indices 0..${params.pages.length - 1}) for ${examListStr}, extract and structure ONLY the following missing question number(s): [${targetNums.join(", ")}]. Carefully locate EVERY one of those question(s) and output their complete stem, LaTeX math, diagrams, and all options (A)-(D) or Numerical prompt as JSON.`
      : `Extract and structure each exam question shown in PDF Page(s) [${pageNumsLabel}] (indices 0..${params.pages.length - 1}) for ${examListStr} into JSON.`,
    params.sectionSubjectHint ? `Section subject context: ${params.sectionSubjectHint}.` : "",
    "RULES:",
    "1. Read ALL math/physics/chemistry expressions, fractions, powers, roots, subscripts, vectors, matrices (\\begin{bmatrix}...\\end{bmatrix}), integrals, chemical equations (\\ce{...}), and tables directly from the PAGE IMAGES into valid KaTeX LaTeX ($...$ / $$...$$). Never omit math symbols or leave blank gaps.",
    "1b. SIGN & SYMBOL FIDELITY: Double-check every '+' vs '-' sign (especially in fractions, exponents like ^{-1}/^{-4}, equations, and options), '<' vs '>' vs '\\le' vs '\\ge', '\\times' vs 'x', '\\log' vs '\\ln', vector bars/arrows/hats (\\bar{a}, \\vec{F}, \\hat{i}), Greek letters (\\alpha,\\beta,\\gamma,\\varepsilon,\\mu,\\Omega,\\Delta,\\pi,\\theta,\\lambda,\\phi,\\omega), degree/angstrom (^\\circ, \\overset{\\circ}{\\mathrm{A}}), and ion charges/subscripts (\\mathrm{SO_4^{2-}}, \\mathrm{Mn^{2+}}).",
    "2. Format Match List-I / List-II tables cleanly as Markdown tables inside questionText.",
    "3. Never use **bold** Markdown stars (write plain labels like 'Statement I :'). Ignore watermarks ('ExamGOAL'), QR codes, and promo banners.",
    "4. Output ONLY complete questions whose stem + all options (or Numerical prompt) appear clearly in the images. Always preserve exact \"questionNumber\".",
    "5. Set \"questionFormat\" cleanly: \"fib\" with \"options\": [] for Numerical/Integer; \"assertion\" for Assertion-Reason; \"mcq_multi\" when multiple answers apply; \"diagram\" when stem/options have diagrams; otherwise \"mcq_single\".",
    "6. When stem has a diagram, organic reaction scheme, chemical structure, circuit, or graph, set \"questionFormat\": \"diagram\", \"diagramPageIndex\", and \"diagramBox\": [ymin, xmin, ymax, xmax] (0-1000 bounding ONLY the graphic — ymin BELOW question prose above, ymax ABOVE options (A)-(D)). Write ONLY prose in \"questionText\" — NEVER redraw structures/reactions using \\begin{matrix}, \\Vert, \\xrightarrow, or \\ce{...} ASCII art.",
    "7. When options (A)-(D) are diagrams/structures/waveforms, set \"questionFormat\": \"diagram\", \"options\": [\"Option A\", \"Option B\", \"Option C\", \"Option D\"], \"optionDiagramPageIndex\", and \"optionDiagramBoxes\": [[ymin,xmin,ymax,xmax], ...] (tight around each graphic, excluding (A)-(D) letters). NEVER output \\begin{minipage}, \\includegraphics, or diagram_placeholder.",
    "8. Leave \"correctAnswer\": \"\" unless explicitly printed inside the question block (Answer Key page merges automatically).",
    !isFullSetAuto && params.defaults.lockChapter && params.defaults.chapter
      ? `9. Target Chapter is LOCKED to "${params.defaults.chapter}" (${allowedSubjects[0]}): set "subject": "${allowedSubjects[0]}" and "chapter": "${params.defaults.chapter}" for every question.`
      : `9. Pick exact "subject" (${catalogSubjects.join(" | ")}) and closest "chapter" from:\n${chapterCatalog}`,
    params.defaults.isPYQ === false
      ? "Category: Chapter Practice (NOT PYQ). Set \"isPYQ\": false and \"pyqYear\": null."
      : params.defaults.pyqYear
        ? `Default PYQ Year if not printed: ${params.defaults.pyqYear}`
        : "",
    `Return ONLY a JSON array:
{
  "questionNumber": 1,
  "subject": "${catalogSubjects.join(" | ")}",
  "questionText": "Full clean question with $...$ LaTeX / Markdown table",
  "questionFormat": "mcq_single | mcq_multi | assertion | fib | diagram",
  "options": ["Option A", "Option B", "Option C", "Option D"],
  "correctAnswer": "",
  "diagramPageIndex": 0,
  "diagramBox": [220, 45, 510, 740],
  "optionDiagramPageIndex": 0,
  "optionDiagramBoxes": null,
  "chapter": "${!isFullSetAuto && params.defaults.lockChapter && params.defaults.chapter ? params.defaults.chapter : "Official chapter name"}",
  "classLevel": "${!isFullSetAuto && params.defaults.classLevel ? params.defaults.classLevel : "11 or 12"}",
  "difficulty": "easy | medium | hard",
  "pyqYear": ${params.defaults.isPYQ === false ? "null" : params.defaults.pyqYear || 2026},
  "isPYQ": ${params.defaults.isPYQ !== false}
}`,
    textHint ? `\nReference text hint (ALWAYS trust image over text):\n${textHint}` : "",
  ]
    .filter(Boolean)
    .join("\n\n")

  const isSinglePage = params.pages.length === 1
  const runExtractCall = (promptText: string, temperature: number) =>
    generateContentWithKeyRotation({
      payload: {
        contents: [
          {
            role: "user",
            parts: [
              { text: promptText },
              ...params.pages.map((p) => ({
                inlineData: {
                  mimeType: p.mimeType || "image/jpeg",
                  data: p.imageBase64,
                },
              })),
            ],
          },
        ],
        generationConfig: {
          temperature,
          maxOutputTokens: isSinglePage ? 8192 : 12288,
          responseMimeType: "application/json",
        },
      },
      timeoutMs: isSinglePage ? 26_000 : 32_000,
      totalDeadlineMs: isSinglePage ? 38_000 : 48_000,
      fastThinking: true,
    })

  let res: Awaited<ReturnType<typeof generateContentWithKeyRotation>>
  try {
    res = await runExtractCall(visualPrompt, 0.2)
  } catch (err: any) {
    const errMsg = String(err?.message || "")
    // Higher temperature + structured OCR framing clears transient RECITATION triggers on standard notation
    if (/RECITATION/i.test(errMsg)) {
      const retryPrompt = `${visualPrompt}\n\nNote: Convert each visible prompt, formula, and option directly into clean KaTeX JSON objects.`
      res = await runExtractCall(retryPrompt, 0.55)
    } else {
      throw err
    }
  }

  const parsedArr = robustJsonParse<unknown>(res.text)
  const items = Array.isArray(parsedArr)
    ? parsedArr
    : parsedArr && typeof parsedArr === "object" && Array.isArray((parsedArr as any).questions)
      ? (parsedArr as any).questions
      : []

  return items
    .map((item: unknown) =>
      item && typeof item === "object"
        ? normalizeImportedBankItem(item as Record<string, unknown>, params.defaults, params.answerKeyMap)
        : null
    )
    .filter((x: NormalizedBankQuestionInput | null): x is NormalizedBankQuestionInput => x !== null)
}

export async function parseQuestionsWithAI(params: {
  text?: string
  pdfBuffer?: Buffer
  defaults: BankImportDefaults
  answerKeyMap?: Record<string, string>
}): Promise<NormalizedBankQuestionInput[]> {
  const keys = getGeminiApiKeys()
  if (keys.length === 0) {
    return params.text ? parsePatternQuestionsFromText(params.text, params.defaults) : []
  }

  const examTargets = normalizeExamTargetsList(params.defaults.examTargets)
  const examListStr = examTargets.join(", ")
  const isFullSetAuto = String(params.defaults.subject || "").trim().toUpperCase() === "AUTO"
  const allowedSubjects = isFullSetAuto
    ? getExamAllowedSubjects(examTargets)
    : [normalizeBankSubject(params.defaults.subject)]

  const chapterCatalog = isFullSetAuto
    ? allowedSubjects
        .map(
          (sub) =>
            `${sub}: ${CHAPTERS_DATABASE.filter((c) => c.subject === sub)
              .map((c) => `${c.name} (Cl.${c.grade})`)
              .join(", ")}`
        )
        .join("\n")
    : CHAPTERS_DATABASE.filter((c) => c.subject === allowedSubjects[0])
        .map((c) => `${c.name} (Class ${c.grade})`)
        .join(", ")

  const instructionPrompt = [
    isFullSetAuto
      ? `You are extracting a COMPLETE MULTI-SUBJECT PYQ / Question Set for ${examListStr} covering [${allowedSubjects.join(", ")}].`
      : `You are extracting real curated exam / PYQ questions for ${examListStr} (${allowedSubjects[0]}).`,
    "Extract EVERY complete question from the input into a valid JSON array.",
    "Preserve mathematical & chemical formulas cleanly using LaTeX ($...$ / $$...$$ / \\ce{...}).",
    isFullSetAuto
      ? `IMPORTANT: Classify EACH question's exact "subject" (${allowedSubjects.join(" | ")}) accurately based on its section header or scientific content, and match "chapter" strictly from that subject's chapter list below:\n${chapterCatalog}`
      : `Official chapters list for ${allowedSubjects[0]}: ${chapterCatalog}`,
    !isFullSetAuto && params.defaults.chapter
      ? params.defaults.lockChapter
        ? `Target Chapter is LOCKED: assign EVERY extracted question to "chapter": "${params.defaults.chapter}" (${allowedSubjects[0]}).`
        : `Default chapter if unspecified: "${params.defaults.chapter}"`
      : "",
    params.defaults.pyqYear ? `Default PYQ year if unspecified: ${params.defaults.pyqYear}` : "",
    `Return ONLY a JSON array where each object has:
{
  "subject": "${allowedSubjects.join(" | ")}",
  "questionText": "Full clear question text with $...$ LaTeX",
  "questionFormat": "mcq_single | mcq_multi | assertion | true_false | fib | descriptive | diagram",
  "options": ["Option 1", "Option 2", "Option 3", "Option 4"],
  "correctAnswer": "Exact matching option text (or array for mcq_multi, or model answer text)",
  "explanation": "Concise step-by-step solution (or empty string if missing in source)",
  "chapter": "Closest official chapter name from the list above",
  "classLevel": "11 or 12",
  "difficulty": "easy | medium | hard",
  "pyqYear": 2019 or null,
  "pyqReference": "e.g. NEET 2019 (or empty if chapter practice)",
  "isPYQ": true or false
}`,
  ]
    .filter(Boolean)
    .join("\n")

  // Direct PDF visual multimodal path whenever pdfBuffer is provided (even when partial text exists, because math/diagrams disappear from PDF text streams)
  if (params.pdfBuffer && params.pdfBuffer.length > 0 && params.pdfBuffer.length <= 12 * 1024 * 1024) {
    const mergedKeys = {
      ...(params.text ? parseAnswerKeyMapFromText(params.text) : {}),
      ...(params.answerKeyMap || {}),
    }
    const res = await generateContentWithKeyRotation({
      payload: {
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `${instructionPrompt}\n\nIMPORTANT: Transcribe ALL formulas/matrices/integrals visually from the PDF into LaTeX ($...$), merge any Answer Key table at the end of the PDF directly into each question's correctAnswer, and include "questionNumber".`,
              },
              {
                inlineData: {
                  mimeType: "application/pdf",
                  data: params.pdfBuffer.toString("base64"),
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 24576,
          responseMimeType: "application/json",
        },
      },
      timeoutMs: 45_000,
    })
    const parsedArr = robustJsonParse<unknown>(res.text)
    const items = Array.isArray(parsedArr)
      ? parsedArr
      : parsedArr && typeof parsedArr === "object" && Array.isArray((parsedArr as any).questions)
        ? (parsedArr as any).questions
        : []
    const normalized = items
      .map((item: unknown) =>
        item && typeof item === "object"
          ? normalizeImportedBankItem(item as Record<string, unknown>, params.defaults, mergedKeys)
          : null
      )
      .filter((x: NormalizedBankQuestionInput | null): x is NormalizedBankQuestionInput => x !== null)
    if (normalized.length > 0) {
      return mergeExtractedBankQuestions(normalized, mergedKeys)
    }
  }

  const fullText = String(params.text || "").trim()
  if (!fullText) return []

  // Chunk long documents cleanly (~6500 chars on paragraph boundary) and parse up to 3 chunks concurrently
  const chunks: string[] = []
  let cursor = 0
  while (cursor < fullText.length) {
    let end = Math.min(fullText.length, cursor + 6500)
    if (end < fullText.length) {
      const nl = fullText.lastIndexOf("\n", end)
      if (nl > cursor + 3500) end = nl
    }
    chunks.push(fullText.slice(cursor, end))
    cursor = end
  }

  const collected: NormalizedBankQuestionInput[] = []
  const seenHashes = new Set<string>()
  const CONCURRENCY = Math.min(Math.max(3, keys.length), chunks.length, 6)
  let nextIdx = 0

  const worker = async () => {
    while (nextIdx < chunks.length) {
      const idx = nextIdx++
      const chunk = chunks[idx]
      try {
        const { data } = await callGeminiJson<unknown>({
          systemInstruction: instructionPrompt,
          userPrompt: `DOCUMENT CHUNK ${idx + 1}/${chunks.length}:\n\n${chunk}`,
          temperature: 0.15,
          maxOutputTokens: 16384,
          timeoutMs: 25_000,
          fastThinking: true,
        })
        const rawArr = Array.isArray(data)
          ? data
          : data && typeof data === "object" && Array.isArray((data as any).questions)
            ? (data as any).questions
            : []
        for (const entry of rawArr) {
          if (!entry || typeof entry !== "object") continue
          const norm = normalizeImportedBankItem(entry as Record<string, unknown>, params.defaults)
          if (norm && !seenHashes.has(norm.stemHash)) {
            seenHashes.add(norm.stemHash)
            collected.push(norm)
          }
        }
      } catch (err) {
        console.warn(`[QuestionBank][AIParse] Chunk ${idx + 1} failed, falling back to pattern parse:`, err)
        for (const fallbackItem of parsePatternQuestionsFromText(chunk, params.defaults)) {
          if (!seenHashes.has(fallbackItem.stemHash)) {
            seenHashes.add(fallbackItem.stemHash)
            collected.push(fallbackItem)
          }
        }
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()))
  return collected
}

function shuffleWithSeed<T>(items: T[]): T[] {
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

function matchesBankFilterMode(item: BankPoolCandidate, mode: BankFilterMode): boolean {
  if (mode === "pyq_only") return Boolean(item.isPYQ || item.pyqYear)
  if (mode === "practice_only") return !item.isPYQ && !item.pyqYear
  return true
}

function matchesPyqYears(item: BankPoolCandidate, years: string[], mode: BankFilterMode): boolean {
  if (mode === "practice_only") return !item.isPYQ && !item.pyqYear
  if (years.length === 0) return true
  if (years.length === PYQ_YEAR_OPTIONS.length && mode === "all") return true
  if (!item.pyqYear) {
    // Keep non-PYQ chapter questions only when filter allows "all" AND all/broad years weren't strictly PYQ-only
    return mode === "all" && years.length === 0
  }
  return years.includes(String(item.pyqYear))
}

function matchesCanonicalFormat(itemFormatRaw: string, slotFormatId: string): boolean {
  if (String(slotFormatId || "").trim().toLowerCase() === "any") {
    const itemFmt = normalizeFormatInput(itemFormatRaw)
    return itemFmt !== "diagram" && itemFmt !== "descriptive"
  }
  const itemFmt = normalizeFormatInput(itemFormatRaw)
  const slotFmt = normalizeFormatInput(slotFormatId)
  if (itemFmt === slotFmt) return true
  // Diagram questions can fulfill standard MCQ/visual needs only as secondary, handled separately
  return false
}

/**
 * Balanced Question Bank selector: picks curated PYQ / chapter-wise items across
 * subject, class level, format, chapter rotation, and difficulty distribution while
 * prioritizing questions not yet used in recent exams of the institute/student.
 */
export function selectQuestionsFromBankPool(
  poolItems: BankPoolCandidate[],
  params: {
    examTarget: string
    slots: BankPlannedSlot[]
    difficulty: string
    pyqYears?: string[]
    bankFilterMode?: BankFilterMode
    excludeStemHashes?: Set<string>
  }
): BankSelectionResult {
  const normExam = normalizeExamTargetValue(params.examTarget)
  const pyqYears = normalizePyqYears(params.pyqYears || [])
  const bankFilterMode: BankFilterMode = params.bankFilterMode || "all"
  const excludeHashes = params.excludeStemHashes || new Set<string>()
  const pickedHashes = new Set<string>()

  const selected: BankSelectionResult["questions"] = []
  const shortfalls: BankSelectionResult["shortfalls"] = []
  let usedFreshCount = 0
  let reusedFallbackCount = 0

  // Filter pool up front for this exam & PYQ/year constraints
  const eligiblePool = poolItems.filter((item) => {
    const targets = Array.isArray(item.examTargets) && item.examTargets.length > 0
      ? item.examTargets.map(normalizeExamTargetValue)
      : ["NEET"]
    if (!targets.includes(normExam)) return false
    if (!matchesBankFilterMode(item, bankFilterMode)) return false
    return matchesPyqYears(item, pyqYears, bankFilterMode)
  })

  for (const slot of params.slots) {
    if (slot.count <= 0) continue
    const normSub = normalizeBankSubject(slot.subject)
    const chapterSet = new Set(slot.chapters.map((c) => c.trim().toLowerCase()).filter(Boolean))

    const baseCandidates = eligiblePool.filter((item) => {
      if (pickedHashes.has(item.stemHash)) return false
      if (normalizeBankSubject(item.subject) !== normSub) return false
      if (slot.grade && slot.grade !== "both" && item.classLevel && item.classLevel !== slot.grade) {
        return false
      }
      if (chapterSet.size > 0 && !chapterSet.has(String(item.chapter || "").trim().toLowerCase())) {
        return false
      }
      return true
    })

    // Exact format match first (when "any", keep standard MCQs first before numericals/fib)
    const isAnyFmt = String(slot.formatId || "").trim().toLowerCase() === "any"
    const exactFmtCandidates = baseCandidates.filter((item) =>
      isAnyFmt
        ? normalizeFormatInput(String(item.questionFormat || item.type || "mcq_single")) === "mcq_single"
        : matchesCanonicalFormat(String(item.questionFormat || item.type || "mcq_single"), slot.formatId)
    )

    const takeBalanced = (candidates: BankPoolCandidate[], needed: number): BankPoolCandidate[] => {
      if (needed <= 0 || candidates.length === 0) return []
      const diffTarget = computeDifficultyCounts(needed, params.difficulty)
      const desiredDiffs: Array<CanonicalDifficulty> = []
      for (let i = 0; i < diffTarget.easy; i++) desiredDiffs.push("easy")
      for (let i = 0; i < diffTarget.medium; i++) desiredDiffs.push("medium")
      for (let i = 0; i < diffTarget.hard; i++) desiredDiffs.push("hard")

      const freshFirst = [
        ...shuffleWithSeed(candidates.filter((c) => !excludeHashes.has(c.stemHash))),
        ...shuffleWithSeed(candidates.filter((c) => excludeHashes.has(c.stemHash))),
      ]

      const taken: BankPoolCandidate[] = []
      const chapterUsage = new Map<string, number>()

      const pickOne = (preferredDiff?: CanonicalDifficulty): BankPoolCandidate | null => {
        const available = freshFirst.filter((c) => !pickedHashes.has(c.stemHash))
        if (available.length === 0) return null

        const matchingDiff = preferredDiff
          ? available.filter((c) => (c.difficulty || "medium") === preferredDiff)
          : available

        const poolToPick = matchingDiff.length > 0 ? matchingDiff : available
        // Prefer unseen (not in excludeHashes) and least-represented chapter in this slot
        poolToPick.sort((a, b) => {
          const aExcluded = excludeHashes.has(a.stemHash) ? 1 : 0
          const bExcluded = excludeHashes.has(b.stemHash) ? 1 : 0
          if (aExcluded !== bExcluded) return aExcluded - bExcluded
          const aChCount = chapterUsage.get(a.chapter) || 0
          const bChCount = chapterUsage.get(b.chapter) || 0
          return aChCount - bChCount
        })

        const chosen = poolToPick[0]
        if (!chosen) return null
        pickedHashes.add(chosen.stemHash)
        chapterUsage.set(chosen.chapter, (chapterUsage.get(chosen.chapter) || 0) + 1)
        if (excludeHashes.has(chosen.stemHash)) reusedFallbackCount++
        else usedFreshCount++
        return chosen
      }

      for (const d of desiredDiffs) {
        if (taken.length >= needed) break
        const next = pickOne(d)
        if (next) taken.push(next)
      }
      while (taken.length < needed) {
        const next = pickOne()
        if (!next) break
        taken.push(next)
      }
      return taken
    }

    let pickedForSlot = takeBalanced(exactFmtCandidates, slot.count)

    // When flexible "any" pure-text mode is active, top up with clean numericals/multi-correct MCQs
    if (pickedForSlot.length < slot.count && isAnyFmt) {
      const altTextCandidates = baseCandidates.filter((item) => {
        const fmt = normalizeFormatInput(String(item.questionFormat || item.type || "mcq_single"))
        return fmt !== "mcq_single" && fmt !== "diagram" && fmt !== "descriptive"
      })
      pickedForSlot = [...pickedForSlot, ...takeBalanced(altTextCandidates, slot.count - pickedForSlot.length)]
    }

    // Allow 4-option diagram MCQs to supplement tight standard MCQ slots inside same subject & chapters
    if (pickedForSlot.length < slot.count && normalizeFormatInput(slot.formatId) === "mcq_single") {
      const diagramMcqCandidates = baseCandidates.filter(
        (item) =>
          normalizeFormatInput(String(item.questionFormat || item.type || "")) === "diagram" &&
          Array.isArray(item.options) &&
          item.options.length >= 2
      )
      pickedForSlot.push(...takeBalanced(diagramMcqCandidates, slot.count - pickedForSlot.length))
    }

    // Relax classLevel within same subject+chapters+format only if strict grade fell short
    if (pickedForSlot.length < slot.count && slot.grade && slot.grade !== "both") {
      const crossGradeCandidates = eligiblePool.filter((item) => {
        if (pickedHashes.has(item.stemHash)) return false
        if (normalizeBankSubject(item.subject) !== normSub) return false
        if (chapterSet.size > 0 && !chapterSet.has(String(item.chapter || "").trim().toLowerCase())) {
          return false
        }
        return matchesCanonicalFormat(String(item.questionFormat || item.type || "mcq_single"), slot.formatId)
      })
      pickedForSlot.push(...takeBalanced(crossGradeCandidates, slot.count - pickedForSlot.length))
    }

    for (const item of pickedForSlot) {
      const canonicalFmt = normalizeFormatInput(String(item.questionFormat || item.type || "mcq_single"))
      const dbType = formatToDbType(canonicalFmt)
      const diff = (item.difficulty === "easy" || item.difficulty === "hard" ? item.difficulty : "medium") as CanonicalDifficulty
      selected.push({
        id: `qbank_${String(item._id || Math.random().toString(36).slice(2, 10))}`,
        type: dbType,
        questionFormat: canonicalFmt,
        questionText: item.questionText,
        ...(item.questionImage ? { questionImage: item.questionImage } : {}),
        subject: normSub,
        grade: item.classLevel || slot.grade || "12",
        chapter: item.chapter || slot.chapters[0] || normSub,
        ...(item.topic ? { topic: item.topic } : {}),
        difficulty: diff,
        marks: slot.marks || item.marks || 4,
        negativeMark: dbType === "descriptive" ? 0 : slot.negativeMark ?? item.negativeMark ?? 0,
        options: Array.isArray(item.options) ? item.options : [],
        correctAnswer: item.correctAnswer,
        ...(Array.isArray(item.blanks) && item.blanks.length > 0
          ? {
              blanks: item.blanks.map((b, i) => ({
                id: b.id || i + 1,
                label: b.label,
                answer: b.answer,
                alsoAccept: Array.isArray(b.alsoAccept) ? b.alsoAccept : [],
                caseInsensitive: b.caseInsensitive !== false,
              })),
            }
          : {}),
        ...(item.caseInsensitive !== undefined ? { caseInsensitive: item.caseInsensitive } : {}),
        ...(item.modelAnswer ? { modelAnswer: item.modelAnswer } : {}),
        ...(Array.isArray(item.rubric) && item.rubric.length > 0 ? { rubric: item.rubric } : {}),
        ...(item.wordLimit ? { wordLimit: item.wordLimit } : {}),
        explanation: item.explanation || "",
        ...(item.pyqReference ? { pyqReference: item.pyqReference } : item.pyqYear ? { pyqReference: `${normExam.replace("_", " ")} ${item.pyqYear}` } : {}),
        stemHash: item.stemHash,
        fromQuestionBank: true,
      })
    }

    if (pickedForSlot.length < slot.count) {
      shortfalls.push({
        subject: normSub,
        grade: slot.grade,
        formatId: slot.formatId,
        formatLabel: slot.formatLabel || slot.formatId,
        requested: slot.count,
        fulfilled: pickedForSlot.length,
        missing: slot.count - pickedForSlot.length,
        chapters: slot.chapters,
        marks: slot.marks,
        negativeMark: slot.negativeMark,
      })
    }
  }

  const totalRequested = params.slots.reduce((s, slot) => s + Math.max(0, slot.count), 0)
  return {
    questions: selected,
    shortfalls,
    totalRequested,
    totalFulfilled: selected.length,
    usedFreshCount,
    reusedFallbackCount,
  }
}
