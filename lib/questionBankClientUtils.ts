import { CHAPTERS_DATABASE, EXAM_TARGETS } from "@/lib/curriculumData"

const VALID_EXAM_TARGETS = new Set(["NEET", "JEE_MAIN", "JEE_ADVANCED", "MHT_CET", "MHT_CET_PCB", "CBSE_BOARD"])

export function normalizeExamTargetValue(raw: string): string {
  const upper = String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[\s\-()]+/g, "_")
  if (!upper) return "NEET"
  if (upper.includes("NEET")) return "NEET"
  if (upper.includes("JEE_ADV") || upper.includes("IIT")) return "JEE_ADVANCED"
  if (upper.includes("JEE")) return "JEE_MAIN"
  if (upper.includes("MHT") || upper.includes("CET")) {
    return upper.includes("PCB") ? "MHT_CET_PCB" : "MHT_CET"
  }
  if (upper.includes("CBSE") || upper.includes("BOARD") || upper.includes("NCERT")) return "CBSE_BOARD"
  return VALID_EXAM_TARGETS.has(upper) ? upper : "NEET"
}

export function normalizeExamTargetsList(input: unknown, fallbackExam = "NEET"): string[] {
  const rawList = Array.isArray(input)
    ? input
    : typeof input === "string"
      ? input.split(/[,;|]+/)
      : [fallbackExam]
  const normalized = Array.from(
    new Set(
      rawList
        .map((item) => normalizeExamTargetValue(String(item || "")))
        .filter((val) => VALID_EXAM_TARGETS.has(val))
    )
  )
  return normalized.length > 0 ? normalized : [normalizeExamTargetValue(fallbackExam)]
}

export function getExamAllowedSubjects(examTargets: string[]): string[] {
  const allowed = new Set<string>()
  for (const ex of examTargets) {
    const norm = normalizeExamTargetValue(ex)
    const meta = EXAM_TARGETS.find((m) => m.id === norm)
    if (meta) {
      meta.subjects.forEach((s) => allowed.add(s))
    }
  }
  if (allowed.size === 0) {
    return ["Physics", "Chemistry", "Mathematics", "Biology"]
  }
  return Array.from(allowed)
}

export function inferExplicitExamFromPaperText(text?: string): string | null {
  const s = String(text || "").trim()
  if (!s) return null
  if (/\b(?:re-?\s*)?neet\b|indian-entrance-exams-benchmark/i.test(s)) return "NEET"
  if (/\bjee[\s_-]*adv(?:anced)?\b|\biit[\s_-]*jee\b|propar2750\/jee-advanced|jeebench/i.test(s)) {
    return "JEE_ADVANCED"
  }
  if (/\bjee[\s_-]*mains?\b|2025-jee-mains-question|grafite-jee-mains|jee-main-2025|soughed\/jee-main/i.test(s)) {
    return "JEE_MAIN"
  }
  if (/\bmht[\s_-]*cet[\s_-]*(?:\(|–|-|\s)*pcb\b/i.test(s)) return "MHT_CET_PCB"
  if (/\bmht[\s_-]*cet\b/i.test(s)) return "MHT_CET"
  if (/\b(?:cbse|ncert|board)\b/i.test(s)) return "CBSE_BOARD"
  return null
}

export function doesShiftReferenceBelongToExam(
  examTarget: string,
  pyqReference?: string,
  sourceFile?: string
): boolean {
  const normTarget = normalizeExamTargetValue(examTarget)
  const explicit =
    inferExplicitExamFromPaperText(pyqReference) ||
    inferExplicitExamFromPaperText(sourceFile)
  if (explicit && explicit !== normTarget) {
    return false
  }
  return true
}

export function detectSubjectHeadingFromLine(line: string): string | null {
  const trimmed = String(line || "").trim()
  if (!trimmed || trimmed.length > 65 || trimmed.endsWith("?")) return null
  if (/^\d{1,3}\s*[.):]/.test(trimmed)) return null

  const cleaned = trimmed
    .toUpperCase()
    .replace(/^(?:PART|SECTION|SUBJECT|PAPER)\s*[-–:]?\s*(?:[A-D]|[IVX]+|\d+)\s*[-–:.]?\s*/i, "")
    .replace(/[^A-Z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()

  if (!cleaned || cleaned.split(" ").length > 4) return null
  if (/\b(?:PHYSICS|PHYSICAL SCIENCE)\b/.test(cleaned)) return "Physics"
  if (/\b(?:CHEMISTRY|ORGANIC CHEMISTRY|INORGANIC CHEMISTRY|PHYSICAL CHEMISTRY)\b/.test(cleaned)) return "Chemistry"
  if (/\b(?:BIOLOGY|BOTANY|ZOOLOGY|LIFE SCIENCE)\b/.test(cleaned)) return "Biology"
  if (/\b(?:MATHEMATICS|MATHS|MATH)\b/.test(cleaned)) return "Mathematics"
  return null
}

export function detectBankSubjectFromText(
  text: string,
  allowedSubjects: string[] = ["Physics", "Chemistry", "Mathematics", "Biology"]
): string {
  const allowedSet = new Set(allowedSubjects)
  const lower = String(text || "").toLowerCase()

  const scores: Record<string, number> = {
    Physics: 0,
    Chemistry: 0,
    Biology: 0,
    Mathematics: 0,
  }

  if (/\b(?:botany|zoology|biology)\b/i.test(lower)) scores.Biology += 6
  if (
    /\b(?:chemistry|iupac|molarity|molality|enthalpy|hybridization|electronegativity|carboxylic|aldehyde|ketone|alkane|alkene|alkyne|benzene|ester|oxidising|reducing agent|periodic table)\b/i.test(lower) ||
    /\\ce\{/.test(text)
  ) {
    scores.Chemistry += 5
  }
  if (
    /\b(?:mitochondria|chloroplast|photosynthesis|dna|rna|ribosome|enzyme|hormone|chromosome|meiosis|mitosis|taxonomy|nephron|neuron|ecosystem|angiosperm|bryophyte|embryo|ovule|alleles|heredity|plasmid|transcription|translation)\b/i.test(
      lower
    )
  ) {
    scores.Biology += 5
  }
  if (
    /\b(?:integral|integration|derivative|differentiable|differential equation|matrix|matrices|determinant|polynomial|quadratic|trigonometric|hyperbola|parabola|ellipse|binomial theorem|probability|logarithm|complex number|vector algebra|eigen|g\.p\.|a\.p\.|h\.p\.|tangent|continuous|discontinuous|real roots|domain|range of f)\b/i.test(
      lower
    ) ||
    /\\(?:int|iint|sum|prod|lim|sin|cos|tan|cot|sec|csc|log|ln)(?:[^a-zA-Z]|$)|\bf\([xty]\)|\bd[xty]\b/.test(
      text
    )
  ) {
    scores.Mathematics += 5
  }
  if (
    /\b(?:velocity|acceleration|momentum|kinetic energy|potential energy|capacitor|capacitance|resistor|resistance|inductor|magnetic field|electric field|electrostatic|projectile|pendulum|wavelength|diffraction|refraction|focal length|lens|mirror|thermodynamics|carnot|ohm|ampere|tesla|newton)\b/i.test(
      lower
    )
  ) {
    scores.Physics += 4
  }

  let bestSub = allowedSubjects[0] || "Physics"
  let bestScore = -1
  for (const sub of ["Chemistry", "Biology", "Mathematics", "Physics"]) {
    if (!allowedSet.has(sub)) continue
    if (scores[sub] > bestScore) {
      bestScore = scores[sub]
      bestSub = sub
    }
  }
  return bestSub
}

export function normalizeBankSubject(
  raw: string,
  fallbackText?: string,
  allowedSubjects?: string[]
): string {
  const lower = String(raw || "").trim().toLowerCase()
  if (!lower || lower === "auto" || lower === "all" || lower === "full_set") {
    if (fallbackText) {
      return detectBankSubjectFromText(fallbackText, allowedSubjects)
    }
    return allowedSubjects?.[0] || "Physics"
  }
  if (lower.includes("chem") || lower.includes("organic")) return "Chemistry"
  if (lower.includes("math")) return "Mathematics"
  if (lower.includes("bio") || lower.includes("botany") || lower.includes("zoology")) return "Biology"
  return "Physics"
}

export function normalizeBankStemHash(questionText: string): string {
  const raw = String(questionText || "").trim().toLowerCase()
  const ascii = raw.replace(/[^a-z0-9]/g, "")
  if (ascii.length >= 6) return ascii.slice(0, 180)
  return raw.replace(/\s+/g, " ").slice(0, 180)
}

function stripMarkdownStarsSimple(text: string): string {
  if (!text || !text.includes("**")) return text
  return text.replace(/\*\*([^*\n]+?)\*\*/g, "$1").replace(/\*\*/g, "")
}

/**
 * Strips hallucinated LaTeX minipage/includegraphics placeholders and (when a clean
 * cropped diagram image is attached) removes bogus chemical/circuit ring ASCII matrix drawings.
 */
export function sanitizeExtractedQuestionText(text: string, hasDiagramFigure: boolean): string {
  let cleaned = stripMarkdownStarsSimple(String(text || "").trim())
  if (!cleaned) return ""

  // Always strip LaTeX minipage/includegraphics placeholder directives
  cleaned = cleaned
    .replace(/\\begin\{minipage\}(?:\[[^\]]*\])?(?:\{[^}]*\})?/gi, "")
    .replace(/\\end\{minipage\}/gi, "")
    .replace(/\\centering\b/gi, "")
    .replace(/\\includegraphics(?:\[[^\]]*\])?\{[^}]*\}/gi, "")
    .replace(/\{?diagram_placeholder\}?/gi, "")

  if (hasDiagramFigure) {
    // Remove $$...$$ or bare \begin{matrix|array}...\end{matrix|array} blocks used as ASCII art for figures/reactions
    const stripFakeMatrix = (src: string): string =>
      src.replace(
        /(?:\$\$[ \t]*)?\\begin\{(matrix|array)\}[\s\S]*?\\end\{\1\}(?:[ \t]*(?:\\xrightarrow|\\xleftarrow|\\rightleftharpoons)[^\n$]*)?(?:[ \t]*(?:\\text|\\ce)\{[^}\n$]*\})*(?:[ \t]*\$\$)?/gi,
        (match) => {
          const looksLikeDrawing = /\\ce\{|\\Vert|\\vert|\\xrightarrow|\\xleftarrow|\\rightleftharpoons|\\quad[ \t]*\\quad|\\\\/.test(
            match
          )
          return looksLikeDrawing ? "" : match
        }
      )

    cleaned = stripFakeMatrix(cleaned)
    // Remove standalone single-line reaction-arrow equations when paired with a diagram reaction image.
    // Uses a flat character-class test (zero alternation overlap) to prevent exponential backtracking (ReDoS).
    cleaned = cleaned
      .split("\n")
      .filter((line) => {
        const trimmedLine = line.trim()
        if (!trimmedLine) return true
        const unwrapped = trimmedLine.replace(/^\$\$?/, "").replace(/\$\$?$/, "")
        const hasReactionArrow = /\\xrightarrow|\\xleftarrow|\\rightleftharpoons/.test(unwrapped)
        const onlyReactionLine =
          hasReactionArrow &&
          /^[A-Za-z0-9_^{}[\]\\/+\-.,()\s]+$/.test(unwrapped)
        return !onlyReactionLine
      })
      .join("\n")
  }

  cleaned = cleaned
    .split("\n")
    .map((l) => l.replace(/\s{2,}/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()

  if (!cleaned && hasDiagramFigure) {
    return "Refer to the diagram below and choose the correct answer :"
  }
  return cleaned
}

/**
 * Strips hallucinated LaTeX image placeholders inside extracted options and restores clean "Option A..D" labels
 * when graphic options exist.
 */
export function sanitizeExtractedOptionText(
  optText: string,
  index: number,
  hasOptionGraphic: boolean
): string {
  const fallbackLabel = `Option ${["A", "B", "C", "D"][index] || index + 1}`
  let cleaned = stripMarkdownStarsSimple(String(optText || "").trim())
  const hadPlaceholder = /\\begin\{minipage\}|\\includegraphics|diagram_placeholder/i.test(cleaned)

  cleaned = cleaned
    .replace(/\\begin\{minipage\}(?:\[[^\]]*\])?(?:\{[^}]*\})?/gi, "")
    .replace(/\\end\{minipage\}/gi, "")
    .replace(/\\centering\b/gi, "")
    .replace(/\\includegraphics(?:\[[^\]]*\])?\{[^}]*\}/gi, "")
    .replace(/\{?diagram_placeholder\}?/gi, "")
    .replace(/\s+/g, " ")
    .trim()

  if (hasOptionGraphic && (hadPlaceholder || !cleaned || /^\[?(?:image|diagram|figure)\]?$/i.test(cleaned))) {
    return fallbackLabel
  }
  return cleaned
}

/**
 * Determines consistently whether option index `oi` is ticked as the correct answer
 * without false multi-highlights on duplicate strings.
 */
export function isBankOptionMarkedCorrect(
  q: { options?: string[]; correctAnswer?: string | string[]; questionFormat?: string },
  opt: string,
  oi: number
): boolean {
  const label = ["A", "B", "C", "D"][oi] || String(oi + 1)
  const labelUpper = label.toUpperCase()
  const optionLabelText = `OPTION ${labelUpper}`
  const optsList = Array.isArray(q.options) ? q.options : []
  const optTrim = String(opt || "").trim()

  if (Array.isArray(q.correctAnswer)) {
    return q.correctAnswer.some((entry) => {
      const eTrim = String(entry ?? "").trim()
      if (!eTrim) return false
      const eUp = eTrim.toUpperCase()
      if (eUp === labelUpper || eUp === optionLabelText || eUp === `(${labelUpper})`) return true
      return Boolean(optTrim) && eTrim === optTrim
    })
  }

  const ans = String(q.correctAnswer ?? "").trim()
  if (!ans) return false
  const ansUpper = ans.toUpperCase()

  if (ansUpper === labelUpper || ansUpper === optionLabelText || ansUpper === `(${labelUpper})`) {
    return true
  }

  if (!optTrim) return false
  const matchingIndices = optsList
    .map((o, idx) => (String(o || "").trim() === optTrim && optTrim === ans ? idx : -1))
    .filter((idx) => idx >= 0)

  if (matchingIndices.length === 1) return matchingIndices[0] === oi
  if (matchingIndices.length > 1) return matchingIndices[0] === oi
  return false
}

export function extractPyqYearFromText(text: string): number | null {
  const match =
    text.match(/(?:NEET|AIPMT|JEE(?:\s*(?:Main|Adv(?:anced)?))?|IIT|MHT[\s-]*CET|CBSE|AIIMS|EAMCET|KCET)[^0-9]{0,16}((?:199\d|20[0-2]\d))/i) ||
    text.match(/\[(?:199\d|20[0-2]\d)[^\]]*\]/) ||
    text.match(/\((199\d|20[0-2]\d)\)/)
  if (!match) return null
  const numMatch = (match[1] || match[0]).match(/(199\d|20[0-2]\d)/)
  if (!numMatch) return null
  const yr = Number(numMatch[1])
  return yr >= 1999 && yr <= 2026 ? yr : null
}

export function mapOptionLetterToIndex(rawAns: string): number {
  const cleaned = String(rawAns || "").trim().toUpperCase()
  const letter = cleaned.match(/^[(\[]?([A-D1-4])[)\].]?$/)
  if (!letter) return -1
  const ch = letter[1]
  if (ch === "A" || ch === "1") return 0
  if (ch === "B" || ch === "2") return 1
  if (ch === "C" || ch === "3") return 2
  if (ch === "D" || ch === "4") return 3
  return -1
}

export function extractPaperMetaFromText(text: string): {
  examTarget?: string
  pyqYear?: number | null
  isMultiSubject: boolean
  detectedSubjects: string[]
} {
  const sample = String(text || "").slice(0, 4000)
  const lower = sample.toLowerCase()
  let examTarget: string | undefined
  if (lower.includes("jee advanced") || lower.includes("jee (adv")) examTarget = "JEE_ADVANCED"
  else if (lower.includes("jee main")) examTarget = "JEE_MAIN"
  else if (lower.includes("neet")) examTarget = "NEET"
  else if (/\bmht[\s_-]*cet[\s_-]*(?:\(|–|-|\s)*pcb\b/i.test(sample)) examTarget = "MHT_CET_PCB"
  else if (lower.includes("mht-cet") || lower.includes("mht cet")) examTarget = "MHT_CET"

  const pyqYear = extractPyqYearFromText(sample)
  const detectedSubjects: string[] = []
  if (/\bphysics\b/i.test(sample)) detectedSubjects.push("Physics")
  if (/\bchemistry\b/i.test(sample)) detectedSubjects.push("Chemistry")
  if (/\bmathematics\b|\bmaths\b/i.test(sample)) detectedSubjects.push("Mathematics")
  if (/\bbiology\b|\bbotany\b|\bzoology\b/i.test(sample)) detectedSubjects.push("Biology")

  return {
    examTarget,
    pyqYear,
    isMultiSubject: detectedSubjects.length >= 2,
    detectedSubjects,
  }
}

export function suggestPaperReferenceFromFilename(
  fileName: string,
  examTargets?: string[],
  pyqYear?: number | null
): string {
  const base = String(fileName || "")
    .replace(/\.(?:pdf|docx?|xlsx?|csv|json|txt)$/i, "")
    .replace(/[_]+/g, " ")
    .replace(/\b(?:question\s*paper(?:\s*with\s*answer\s*key)?|with\s*answer\s*key|answer\s*key|solutions?|pyq)\b/gi, "")
    .replace(/\s+/g, " ")
    .replace(/[\-\s]+$/g, "")
    .trim()

  if (base.length >= 4) return base.slice(0, 120)
  const primary = (examTargets?.[0] || "PYQ").replace(/_/g, " ")
  return pyqYear ? `${primary} ${pyqYear}` : primary
}

export interface JsonPayloadMetadata {
  questions: Array<Record<string, unknown>>
  subjects: string[]
  examTargets: string[]
  isPYQ: boolean | null
  pyqYear: number | null
  pyqReference: string
  hasEmbeddedReference: boolean
  needsReview: number
}

function parseValidPyqYear(val: unknown): number | null {
  const yr = Number(val)
  return Number.isFinite(yr) && yr >= 1999 && yr <= 2026 ? Math.round(yr) : null
}

function buildWrappedPaperTitle(top: Record<string, unknown>, resolvedYear: number | null): string {
  const exam = typeof top.exam === "string" ? top.exam.trim() : ""
  const modeRaw = typeof top.mode === "string" ? top.mode.trim() : ""
  const date = typeof top.date === "string" ? top.date.trim() : ""
  const shift = typeof top.shift === "string" ? top.shift.trim() : ""
  if (!exam && !date && !shift) return ""

  const parts: string[] = []
  if (exam) parts.push(exam)
  if (resolvedYear && !parts.join(" ").includes(String(resolvedYear))) {
    parts.push(String(resolvedYear))
  }
  if (modeRaw) {
    const modeClean = modeRaw.replace(/^[(\s]+|[)\s]+$/g, "")
    if (modeClean && !parts.join(" ").toLowerCase().includes(modeClean.toLowerCase())) {
      parts.push(`(${modeClean})`)
    }
  }
  if (date && !shift.toLowerCase().includes(date.toLowerCase()) && !parts.join(" ").toLowerCase().includes(date.toLowerCase())) {
    parts.push(date)
  }
  if (shift && !parts.join(" ").toLowerCase().includes(shift.toLowerCase())) {
    parts.push(shift)
  }
  return parts.join(" ").replace(/\s+/g, " ").trim().slice(0, 120)
}

/**
 * Extracts normalized question array and paper metadata from both top-level JSON arrays
 * and wrapped objects (e.g. { exam, year, mode, date, shift, sourcePdf, questions: [...] }).
 */
export function extractMetadataFromJsonPayload(
  parsed: unknown,
  fileName = ""
): JsonPayloadMetadata {
  const top =
    parsed && !Array.isArray(parsed) && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : null
  const rawArr = Array.isArray(parsed)
    ? parsed
    : top && Array.isArray(top.questions)
      ? top.questions
      : []
  const questions = rawArr.filter(
    (item): item is Record<string, unknown> => Boolean(item && typeof item === "object" && !Array.isArray(item))
  )
  const first = questions[0] || {}

  const subjects = Array.from(
    new Set(questions.map((q) => (typeof q.subject === "string" ? q.subject.trim() : "")).filter(Boolean))
  )

  const validExamIds = new Set<string>(EXAM_TARGETS.map((t) => t.id))
  const collectExamIds = (input: unknown): string[] => {
    if (!input) return []
    const list = Array.isArray(input) ? input : typeof input === "string" ? input.split(/[,;|]+/) : []
    return Array.from(
      new Set(
        list
          .map((e) => normalizeExamTargetValue(String(e || "")))
          .filter((id) => validExamIds.has(id))
      )
    )
  }

  let examTargets = Array.from(
    new Set(
      questions.flatMap((q) => collectExamIds(q.examTargets ?? q.exams ?? q.examTarget))
    )
  )
  if (examTargets.length === 0 && top) {
    examTargets = collectExamIds(top.examTargets ?? top.exams ?? top.examTarget)
  }
  if (examTargets.length === 0) {
    const hints = [
      typeof top?.exam === "string" ? top.exam : "",
      typeof top?.pyqReference === "string" ? top.pyqReference : "",
      typeof top?.paperTitle === "string" ? top.paperTitle : "",
      typeof top?.sourcePdf === "string" ? top.sourcePdf : "",
      typeof first.pyqReference === "string" ? first.pyqReference : "",
      typeof first.source === "string" ? first.source : "",
      fileName,
    ]
    for (const h of hints) {
      const inferred = inferExplicitExamFromPaperText(h)
      if (inferred && validExamIds.has(inferred)) {
        examTargets = [inferred]
        break
      }
    }
  }

  const firstExplicitRef = typeof first.pyqReference === "string" ? first.pyqReference.trim() : ""
  const topExplicitRef =
    typeof top?.pyqReference === "string"
      ? top.pyqReference.trim()
      : typeof top?.paperTitle === "string"
        ? top.paperTitle.trim()
        : ""
  const firstSourceRef = typeof first.source === "string" ? first.source.trim() : ""
  const topSourcePdf = typeof top?.sourcePdf === "string" ? top.sourcePdf.trim() : ""

  let pyqYear =
    parseValidPyqYear(top?.pyqYear ?? top?.year) ??
    parseValidPyqYear(first.pyqYear ?? first.year)
  if (pyqYear === null) {
    pyqYear = extractPyqYearFromText(
      [topExplicitRef, topSourcePdf, firstExplicitRef, firstSourceRef, fileName]
        .filter(Boolean)
        .join(" ")
    )
  }

  const assembledTitle = top ? buildWrappedPaperTitle(top, pyqYear) : ""
  const embeddedRef =
    firstExplicitRef ||
    topExplicitRef ||
    (assembledTitle.length >= 4 ? assembledTitle : "") ||
    (firstSourceRef.length >= 4 ? firstSourceRef : "")
  const pyqReference =
    embeddedRef ||
    (fileName ? suggestPaperReferenceFromFilename(fileName, examTargets, pyqYear) : "")

  const hasExplicitItemPyq = questions.some((q) => q.isPYQ === true)
  const hasExplicitTopPyq = top?.isPYQ === true
  const hasExplicitFalse = top?.isPYQ === false && !hasExplicitItemPyq
  const isPYQ: boolean | null = hasExplicitFalse
    ? false
    : hasExplicitItemPyq || hasExplicitTopPyq || pyqYear !== null
      ? true
      : questions.some((q) => q.isPYQ === false)
        ? false
        : null

  const needsReview = questions.filter((q) => {
    if (q.answerNeedsReview) return true
    if (Array.isArray(q.correctAnswer)) return q.correctAnswer.length === 0
    return !String(q.correctAnswer ?? "").trim()
  }).length

  return {
    questions,
    subjects,
    examTargets,
    isPYQ,
    pyqYear,
    pyqReference,
    hasEmbeddedReference: Boolean(embeddedRef),
    needsReview,
  }
}

export function parseAnswerKeyDetailsFromText(text: string): {
  answerKeyMap: Record<string, string>
  subjectByQuestion: Record<string, string>
} {
  const headerAnswerKeyMap: Record<string, string> = {}
  const headerSubjectByQuestion: Record<string, string> = {}
  const fallbackAnswerKeyMap: Record<string, string> = {}
  const fallbackSubjectByQuestion: Record<string, string> = {}
  const chunks = String(text || "").split(/\f|\n-{3,}\n/)

  let inOfficialAnswerKeySection = false
  let activeHeaderSubject: string | null = null
  let inFallbackKeySection = false
  let activeFallbackSubject: string | null = null

  for (const chunk of chunks) {
    const lines = chunk.split("\n").map((l) => l.trim()).filter(Boolean)
    const isMcqQuestionChunk =
      /(?:^|\s)\([A-Da-d]\)\s+\S/m.test(chunk) ||
      /\bMCQ\s*\((?:Single|Multiple)/i.test(chunk) ||
      (chunk.match(/^\s*Q\d{1,3}\./gm) || []).length >= 2

    // Never parse question-body pages (even if they contain "choose the correct answer") as Answer Keys
    if (isMcqQuestionChunk) {
      inOfficialAnswerKeySection = false
      activeHeaderSubject = null
      inFallbackKeySection = false
      activeFallbackSubject = null
      continue
    }

    const headerIndex = lines.findIndex(
      (l) =>
        l.length <= 60 &&
        !/\b(?:choose|select|from\s+the\s+options)\b/i.test(l) &&
        /\b(?:answer\s*key|correct\s*answers?)\b/i.test(l)
    )
    const hasAnswerKeyHeader = headerIndex >= 0
    const isOfficialContinuation = !hasAnswerKeyHeader && inOfficialAnswerKeySection
    const isFallbackContinuation = !hasAnswerKeyHeader && !inOfficialAnswerKeySection && inFallbackKeySection

    let currentSubject: string | null = isOfficialContinuation
      ? activeHeaderSubject
      : isFallbackContinuation
        ? activeFallbackSubject
        : null
    let collecting = hasAnswerKeyHeader ? false : true
    const candidatePairs: Array<{ qNum: string; ans: string; subject: string | null }> = []
    let validKeyLines = 0

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]

      if (hasAnswerKeyHeader && !collecting) {
        if (i >= headerIndex) {
          collecting = true
          // If the header line itself has no pairs after removing header words, skip to next line
          const strippedHdr = line.replace(/\b(?:answer\s*key|correct\s*answers?)\b/gi, "").trim()
          if (!/\d{1,3}\s*[.):|\-\s]/.test(strippedHdr)) continue
        } else {
          continue
        }
      }

      if (
        collecting &&
        (hasAnswerKeyHeader || isOfficialContinuation) &&
        /keep\s*practising|for\s+numerical\s+answers\s+given\s+as\s+a\s+range/i.test(line)
      ) {
        // Stop at footer promo/note once pairs on this page have been read (ignore if promo text appeared at top)
        if (candidatePairs.length > 0) break
        continue
      }

      const subHeading = detectSubjectHeadingFromLine(line)
      if (subHeading) {
        currentSubject = subHeading
        continue
      }

      if (line.length > 150 && !hasAnswerKeyHeader && !isOfficialContinuation) continue

      const pairRegex =
        /\b(\d{1,3})\s*(?:[.):|\-]\s*|\s+(?=[(\[]?[A-Ea-e][)\]]?(?:\s|$|,|;|\|)))[(\[]?([A-Ea-e]|-?\d+(?:\.\d+)?)[)\]]?(?=\s|$|,|;|\|)/g
      const matchedSpans: Array<{ start: number; end: number; qNum: string; ans: string }> = []
      let m: RegExpExecArray | null
      while ((m = pairRegex.exec(line)) !== null) {
        const qNum = Number(m[1])
        const ansVal = m[2].trim()
        if (qNum >= 1 && qNum <= 300) {
          matchedSpans.push({
            start: m.index,
            end: m.index + m[0].length,
            qNum: String(qNum),
            ans: /^[a-e]$/i.test(ansVal) ? ansVal.toUpperCase() : ansVal,
          })
        }
      }

      if (matchedSpans.length === 0) continue

      // Strip matched pairs and trivial separators to ensure this is a clean key row, not question prose like "1. 2000 nm is..."
      let residual = line
      for (let k = matchedSpans.length - 1; k >= 0; k--) {
        residual = residual.slice(0, matchedSpans[k].start) + " " + residual.slice(matchedSpans[k].end)
      }
      const leftoverLetters = residual
        .replace(/\b(?:answer\s*key|ans(?:wer)?|key|scan\s*qr|bonus|dropped|cancelled|canceled|grace|n\/?a|nil)\b/gi, "")
        .replace(/[^a-zA-Z]/g, "")
      if (leftoverLetters.length > 6) continue

      validKeyLines += 1
      for (const p of matchedSpans) {
        candidatePairs.push({ qNum: p.qNum, ans: p.ans, subject: currentSubject })
      }
    }

    if (hasAnswerKeyHeader) {
      if (candidatePairs.length >= 2) {
        inOfficialAnswerKeySection = true
        activeHeaderSubject = currentSubject
        for (const p of candidatePairs) {
          headerAnswerKeyMap[p.qNum] = p.ans
          if (p.subject) headerSubjectByQuestion[p.qNum] = p.subject
        }
      } else {
        // Answer Key heading might appear just before key rows wrap or on an image-only header
        inOfficialAnswerKeySection = true
        activeHeaderSubject = currentSubject
      }
    } else if (isOfficialContinuation) {
      if (candidatePairs.length >= 1) {
        activeHeaderSubject = currentSubject
        for (const p of candidatePairs) {
          headerAnswerKeyMap[p.qNum] = p.ans
          if (p.subject) headerSubjectByQuestion[p.qNum] = p.subject
        }
      } else {
        inOfficialAnswerKeySection = false
        activeHeaderSubject = null
      }
    } else if ((isFallbackContinuation && candidatePairs.length >= 1) || (validKeyLines >= 2 && candidatePairs.length >= 6)) {
      inFallbackKeySection = true
      activeFallbackSubject = currentSubject
      for (const p of candidatePairs) {
        fallbackAnswerKeyMap[p.qNum] = p.ans
        if (p.subject) fallbackSubjectByQuestion[p.qNum] = p.subject
      }
    } else if (isFallbackContinuation) {
      inFallbackKeySection = false
      activeFallbackSubject = null
    }
  }

  // Official Answer Key section (including continuation pages past Q135) takes precedence over stray matches
  if (Object.keys(headerAnswerKeyMap).length >= 2) {
    return {
      answerKeyMap: headerAnswerKeyMap,
      subjectByQuestion: headerSubjectByQuestion,
    }
  }

  return {
    answerKeyMap: fallbackAnswerKeyMap,
    subjectByQuestion: fallbackSubjectByQuestion,
  }
}

export function parseAnswerKeyMapFromText(text: string): Record<string, string> {
  return parseAnswerKeyDetailsFromText(text).answerKeyMap
}

export interface MergeableBankQuestion {
  questionNumber?: number
  subject: string
  classLevel: string
  chapter: string
  questionFormat: string
  questionText: string
  questionImage?: string
  options: string[]
  optionImages?: string[]
  optionDiagramPageIndex?: number
  optionDiagramBoxes?: Array<[number, number, number, number] | null>
  correctAnswer: string | string[]
  blanks?: Array<{
    id: number
    label?: string
    answer: string
    alsoAccept?: string[]
    caseInsensitive?: boolean
  }>
  answerNeedsReview?: boolean
  stemHash?: string
}

function normalizeForSimilarity(text: string): string {
  return String(text || "")
    .toLowerCase()
    .replace(/\\(?:text|mathrm|ce|frac|dfrac|tfrac|sqrt|left|right|quad|qquad|begin|end)\b/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function tokenJaccardSimilarity(a: string, b: string): number {
  const toksA = new Set(a.split(" ").filter((t) => t.length >= 2 || /\d/.test(t)))
  const toksB = new Set(b.split(" ").filter((t) => t.length >= 2 || /\d/.test(t)))
  if (toksA.size === 0 || toksB.size === 0) return 0
  let inter = 0
  for (const t of toksA) {
    if (toksB.has(t)) inter += 1
  }
  const union = toksA.size + toksB.size - inter
  return union > 0 ? inter / union : 0
}

function isGenericDiagramStem(compact: string): boolean {
  return (
    compact.length < 36 ||
    compact.startsWith("refertothediagrambelow") ||
    compact.startsWith("considerthereaction") ||
    compact.startsWith("considerthefollowingreaction") ||
    compact.startsWith("themajorproduct") ||
    compact.startsWith("identifytheproduct")
  )
}

function areOptionsPlaceholderOnly(opts: string[]): boolean {
  return opts.length === 0 || opts.every((o) => /^option\s+[a-d]$/i.test(String(o || "").trim()))
}

export function areLikelySameQuestion(a: MergeableBankQuestion, b: MergeableBankQuestion): boolean {
  const compactA = normalizeBankStemHash(a.questionText)
  const compactB = normalizeBankStemHash(b.questionText)
  if (!compactA || !compactB) return false

  const sameNum =
    typeof a.questionNumber === "number" &&
    typeof b.questionNumber === "number" &&
    a.questionNumber === b.questionNumber
  const diffNum =
    typeof a.questionNumber === "number" &&
    typeof b.questionNumber === "number" &&
    a.questionNumber !== b.questionNumber
  const sameSubject = normalizeBankSubject(a.subject) === normalizeBankSubject(b.subject)

  const normA = normalizeForSimilarity(a.questionText)
  const normB = normalizeForSimilarity(b.questionText)
  const exactStem = compactA === compactB
  const sim = exactStem ? 1 : tokenJaccardSimilarity(normA, normB)

  const optsA = (a.options || []).map((o) => normalizeForSimilarity(o)).filter(Boolean)
  const optsB = (b.options || []).map((o) => normalizeForSimilarity(o)).filter(Boolean)
  const hasRealOptions =
    optsA.length >= 3 &&
    optsB.length >= 3 &&
    !areOptionsPlaceholderOnly(a.options || []) &&
    !areOptionsPlaceholderOnly(b.options || [])
  const optSim = hasRealOptions ? tokenJaccardSimilarity(optsA.join(" "), optsB.join(" ")) : 0

  if (isGenericDiagramStem(compactA) || isGenericDiagramStem(compactB)) {
    if (diffNum) return false
    if (a.questionImage && b.questionImage && a.questionImage === b.questionImage) return true
    if (sameNum && sameSubject && sim >= 0.7) {
      if (areOptionsPlaceholderOnly(a.options) && areOptionsPlaceholderOnly(b.options)) return true
      const rawOptSim = tokenJaccardSimilarity(
        normalizeForSimilarity((a.options || []).join(" ")),
        normalizeForSimilarity((b.options || []).join(" "))
      )
      return rawOptSim >= 0.55 || (a.options?.length || 0) < 4 || (b.options?.length || 0) < 4
    }
    return false
  }

  if (exactStem) return true
  if (sameNum && sim >= 0.65) return true
  // Overlap Math/LaTeX stems can vary slightly in phrasing while all MCQ options stay identical
  if (!diffNum && sameSubject && hasRealOptions && optSim >= 0.75 && sim >= 0.35) return true
  if (!diffNum && sim >= 0.82) return true

  // Prefix containment catches partial split-page fragments matched against their complete overlap copy
  if (sameNum && Math.min(compactA.length, compactB.length) >= 28) {
    const shorter = compactA.length <= compactB.length ? compactA : compactB
    const longer = compactA.length <= compactB.length ? compactB : compactA
    if (longer.startsWith(shorter.slice(0, Math.min(60, shorter.length)))) {
      return true
    }
  }

  return false
}

export function mergeExtractedBankQuestions<T extends MergeableBankQuestion>(
  items: T[],
  answerKeyMap?: Record<string, string>,
  subjectByQuestion?: Record<string, string>
): T[] {
  const bucketsByNumber = new Map<number, T[]>()
  const unnumbered: T[] = []

  const scoreCompleteness = (q: T) =>
    (q.questionFormat === "fib" ? 40 : (q.options?.length || 0) * 15) +
    Math.min(500, q.questionText.length) +
    (q.questionImage ? 50 : 0) +
    (q.optionImages?.filter(Boolean).length || 0) * 15 +
    (!q.answerNeedsReview ? 20 : 0)

  const pickMerged = (existing: T, incoming: T): T => {
    const best = scoreCompleteness(incoming) > scoreCompleteness(existing) ? incoming : existing
    const other = best === incoming ? existing : incoming
    return {
      ...best,
      ...(best.questionNumber === undefined && other.questionNumber !== undefined
        ? { questionNumber: other.questionNumber }
        : {}),
      ...(!best.questionImage && other.questionImage ? { questionImage: other.questionImage } : {}),
      ...((!best.optionImages || !best.optionImages.some(Boolean)) &&
      other.optionImages &&
      other.optionImages.some(Boolean)
        ? { optionImages: other.optionImages }
        : {}),
    }
  }

  const sanitizeItem = (rawItem: T): T => {
    if (Array.isArray(rawItem.optionImages) && rawItem.optionImages.some(Boolean)) {
      const cleanedOpts = (rawItem.options || []).map((opt, idx) =>
        sanitizeExtractedOptionText(opt, idx, Boolean(rawItem.optionImages?.[idx]))
      )
      while (cleanedOpts.length < Math.min(4, rawItem.optionImages.length)) {
        cleanedOpts.push(`Option ${["A", "B", "C", "D"][cleanedOpts.length] || cleanedOpts.length + 1}`)
      }
      const nextAns =
        typeof rawItem.correctAnswer === "string" &&
        /\\begin\{minipage\}|\\includegraphics|diagram_placeholder/i.test(rawItem.correctAnswer)
          ? cleanedOpts[0] || "Option A"
          : rawItem.correctAnswer
      return {
        ...rawItem,
        options: cleanedOpts,
        correctAnswer: nextAns,
        questionText: sanitizeExtractedQuestionText(rawItem.questionText, Boolean(rawItem.questionImage)),
      }
    }
    if (rawItem.questionImage) {
      return {
        ...rawItem,
        questionText: sanitizeExtractedQuestionText(rawItem.questionText, true),
      }
    }
    return rawItem
  }

  const keyNums = answerKeyMap
    ? Object.keys(answerKeyMap)
        .map(Number)
        .filter((n) => Number.isFinite(n) && n >= 1 && n <= 300)
    : []
  const maxKeyNum = keyNums.length > 0 ? Math.max(...keyNums) : 0
  // Contiguous Answer Key (e.g. 1..150, 1..180, 1..75) proves question numbers are unique per official paper
  const isSequentialKeyedPaper =
    keyNums.length >= 10 && maxKeyNum > 0 && keyNums.length / maxKeyNum >= 0.85

  // Pass 1: group numbered items into buckets, merging overlap duplicates while keeping
  // distinct questions that reuse the same questionNumber across subjects or chapters.
  for (const rawItem of items) {
    const item = sanitizeItem(rawItem)
    if (item.questionNumber) {
      const bucket = bucketsByNumber.get(item.questionNumber)
      if (!bucket) {
        bucketsByNumber.set(item.questionNumber, [item])
      } else {
        const isUniqueSlotInPaper =
          isSequentialKeyedPaper && item.questionNumber >= 1 && item.questionNumber <= maxKeyNum
        const matchIdx = bucket.findIndex(
          (existing) =>
            areLikelySameQuestion(existing, item) ||
            (isUniqueSlotInPaper &&
              (normalizeBankSubject(existing.subject) === normalizeBankSubject(item.subject) ||
                Boolean(subjectByQuestion?.[String(item.questionNumber)])))
        )
        if (matchIdx >= 0) {
          bucket[matchIdx] = pickMerged(bucket[matchIdx], item)
        } else {
          bucket.push(item)
        }
      }
    } else {
      unnumbered.push(item)
    }
  }

  // Pass 2: deduplicate unnumbered overlap copies against numbered items and each other.
  const dedupedUnnumbered: T[] = []
  for (const item of unnumbered) {
    let matched = false
    for (const bucket of bucketsByNumber.values()) {
      const matchIdx = bucket.findIndex((existing) => areLikelySameQuestion(existing, item))
      if (matchIdx >= 0) {
        bucket[matchIdx] = pickMerged(bucket[matchIdx], item)
        matched = true
        break
      }
    }
    if (matched) continue

    const unIdx = dedupedUnnumbered.findIndex((existing) => areLikelySameQuestion(existing, item))
    if (unIdx >= 0) {
      dedupedUnnumbered[unIdx] = pickMerged(dedupedUnnumbered[unIdx], item)
    } else {
      dedupedUnnumbered.push(item)
    }
  }

  // Pass 3: apply sequential Answer Key & subject overrides only when questionNumber is unique
  // (avoids corrupting Physics Q1 with Maths Q1's key in multi-subject/chapter-restarted PDFs).
  const applyKeyOverrides = (q: T, hasCollision: boolean): T => {
    const qKey = q.questionNumber ? String(q.questionNumber) : ""
    if (!qKey || hasCollision) return q
    let updated = q

    if (subjectByQuestion?.[qKey]) {
      const targetSubject = normalizeBankSubject(subjectByQuestion[qKey])
      if (updated.subject !== targetSubject) {
        const subChapters = CHAPTERS_DATABASE.filter((c) => c.subject === targetSubject)
        const matchingChap =
          subChapters.find((c) => c.name.toLowerCase() === updated.chapter.toLowerCase()) ||
          subChapters.find((c) => c.grade === updated.classLevel) ||
          subChapters[0]
        updated = {
          ...updated,
          subject: targetSubject,
          ...(matchingChap ? { chapter: matchingChap.name } : {}),
        }
      }
    }

    if (answerKeyMap?.[qKey]) {
      const mapped = answerKeyMap[qKey]
      const optIdx = updated.options.length > 0 ? mapOptionLetterToIndex(mapped) : -1
      const finalAns = optIdx >= 0 && updated.options[optIdx] ? updated.options[optIdx] : mapped
      updated = {
        ...updated,
        correctAnswer: finalAns,
        answerNeedsReview: false,
        ...(updated.questionFormat === "fib"
          ? {
              blanks: [
                {
                  id: 1,
                  label: "Numerical Answer",
                  answer: String(finalAns),
                  alsoAccept: [],
                  caseInsensitive: true,
                },
              ],
            }
          : {}),
      }
    }

    return updated
  }

  const numberedSorted: T[] = []
  const sortedNums = Array.from(bucketsByNumber.keys()).sort((a, b) => a - b)
  for (const num of sortedNums) {
    const bucket = bucketsByNumber.get(num) || []
    const hasCollision = bucket.length > 1
    for (const q of bucket) {
      numberedSorted.push(applyKeyOverrides(q, hasCollision))
    }
  }

  const finalList: T[] = []
  for (const q of [...numberedSorted, ...dedupedUnnumbered]) {
    const hash = q.stemHash || normalizeBankStemHash(q.questionText)
    if (!hash) continue
    finalList.push(q.stemHash ? q : { ...q, stemHash: hash })
  }
  return finalList
}

const BALANCED_SUBJECT_PRIORITY = ["Physics", "Chemistry", "Mathematics", "Biology"]

function compareBalancedSubjectOrder<T extends { subject?: string; questionNumber?: number }>(
  a: T,
  b: T
): number {
  const sa = String(a.subject || "").trim()
  const sb = String(b.subject || "").trim()
  const ia = BALANCED_SUBJECT_PRIORITY.indexOf(sa)
  const ib = BALANCED_SUBJECT_PRIORITY.indexOf(sb)
  if (ia !== ib) {
    if (ia === -1) return 1
    if (ib === -1) return -1
    return ia - ib
  }
  const na = typeof a.questionNumber === "number" && a.questionNumber > 0 ? a.questionNumber : 999999
  const nb = typeof b.questionNumber === "number" && b.questionNumber > 0 ? b.questionNumber : 999999
  return na - nb
}

/**
 * Picks `requestedCount` questions from a single paper while preserving proportional
 * subject balance (largest-remainder allocation) and skipping excluded duplicate keys.
 */
export function selectBalancedQuestionsFromList<
  T extends { subject?: string; questionNumber?: number },
>(
  items: T[],
  requestedCount: number,
  options?: {
    shuffle?: boolean
    excludeKeys?: Set<string>
    keyFn?: (item: T) => string
  }
): T[] {
  const target = Math.floor(Number(requestedCount) || 0)
  if (target <= 0 || !Array.isArray(items) || items.length === 0) return []

  const excludeKeys = options?.excludeKeys
  const keyFn = options?.keyFn
  const available = items.filter((item) => {
    if (!excludeKeys || !keyFn) return true
    const key = keyFn(item)
    return !key || !excludeKeys.has(key)
  })
  if (available.length === 0) return []

  if (target >= available.length) {
    return [...available].sort(compareBalancedSubjectOrder)
  }

  // Group available items by subject
  const groups = new Map<string, T[]>()
  for (const item of available) {
    const sub = String(item.subject || "Other").trim() || "Other"
    const arr = groups.get(sub) || []
    arr.push(item)
    groups.set(sub, arr)
  }

  const groupKeys = Array.from(groups.keys()).sort((a, b) => {
    const ia = BALANCED_SUBJECT_PRIORITY.indexOf(a)
    const ib = BALANCED_SUBJECT_PRIORITY.indexOf(b)
    if (ia === -1 && ib === -1) return a.localeCompare(b)
    if (ia === -1) return 1
    if (ib === -1) return -1
    return ia - ib
  })

  // Largest-remainder proportional allocation across subjects
  const allocations = groupKeys.map((sub) => {
    const len = groups.get(sub)!.length
    const exact = (len / available.length) * target
    const base = Math.floor(exact)
    return { sub, len, count: base, remainder: exact - base }
  })

  let remaining = target - allocations.reduce((sum, a) => sum + a.count, 0)
  const byRemainder = [...allocations].sort((a, b) => b.remainder - a.remainder)
  while (remaining > 0) {
    let progressed = false
    for (const slot of byRemainder) {
      if (remaining <= 0) break
      if (slot.count < slot.len) {
        slot.count += 1
        remaining -= 1
        progressed = true
      }
    }
    if (!progressed) break
  }

  const shouldShuffle = options?.shuffle !== false
  const picked: T[] = []
  for (const slot of allocations) {
    if (slot.count <= 0) continue
    const list = [...(groups.get(slot.sub) || [])]
    if (shouldShuffle) {
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        const tmp = list[i]
        list[i] = list[j]
        list[j] = tmp
      }
      picked.push(...list.slice(0, slot.count))
    } else if (slot.count === list.length) {
      picked.push(...list)
    } else {
      // Deterministic evenly-spaced pick
      const step = list.length / slot.count
      for (let i = 0; i < slot.count; i++) {
        picked.push(list[Math.min(list.length - 1, Math.floor(i * step))])
      }
    }
  }

  return picked.sort(compareBalancedSubjectOrder)
}

/**
 * Picks exact per-subject counts from a single paper (e.g. { Physics: 15, Chemistry: 10, Mathematics: 25 })
 * while skipping excluded duplicate keys across combined papers.
 */
export function selectSubjectCountQuestionsFromList<
  T extends { subject?: string; questionNumber?: number },
>(
  items: T[],
  subjectCounts: Record<string, number>,
  options?: {
    shuffle?: boolean
    excludeKeys?: Set<string>
    keyFn?: (item: T) => string
  }
): T[] {
  if (!Array.isArray(items) || items.length === 0 || !subjectCounts) return []

  const excludeKeys = options?.excludeKeys
  const keyFn = options?.keyFn
  const shouldShuffle = options?.shuffle !== false

  const groups = new Map<string, T[]>()
  for (const item of items) {
    if (excludeKeys && keyFn) {
      const key = keyFn(item)
      if (key && excludeKeys.has(key)) continue
    }
    const sub = String(item.subject || "Other").trim() || "Other"
    const arr = groups.get(sub) || []
    arr.push(item)
    groups.set(sub, arr)
  }

  const normalizedWanted = new Map<string, number>()
  for (const [k, v] of Object.entries(subjectCounts)) {
    const clean = Math.max(0, Math.floor(Number(v) || 0))
    normalizedWanted.set(k.trim().toLowerCase(), clean)
  }

  const picked: T[] = []
  for (const [sub, list] of groups.entries()) {
    const wanted = normalizedWanted.get(sub.toLowerCase()) ?? 0
    if (wanted <= 0) continue
    if (wanted >= list.length) {
      picked.push(...list)
      continue
    }
    const copy = [...list]
    if (shouldShuffle) {
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        const tmp = copy[i]
        copy[i] = copy[j]
        copy[j] = tmp
      }
      picked.push(...copy.slice(0, wanted))
    } else {
      const step = copy.length / wanted
      for (let i = 0; i < wanted; i++) {
        picked.push(copy[Math.min(copy.length - 1, Math.floor(i * step))])
      }
    }
  }

  return picked.sort(compareBalancedSubjectOrder)
}

/**
 * Distributes combined per-subject question counts (e.g. { Physics: 40, Chemistry: 30 })
 * proportionally across multiple selected papers using largest-remainder allocation,
 * respecting each paper's exact per-subject capacity.
 */
export function distributeCombinedSubjectCountsAcrossPapers(
  papers: Array<{ id: string; subjectMax: Record<string, number> }>,
  combinedCounts: Record<string, number>
): Record<string, Record<string, number>> {
  const result: Record<string, Record<string, number>> = {}
  for (const p of papers) {
    result[p.id] = {}
  }
  if (papers.length === 0) return result

  const allSubjects = Array.from(
    new Set(papers.flatMap((p) => Object.keys(p.subjectMax || {})))
  )

  for (const sub of allSubjects) {
    const capacities = papers.map((p) => Math.max(0, Math.floor(Number(p.subjectMax?.[sub]) || 0)))
    const totalCap = capacities.reduce((sum, c) => sum + c, 0)
    const wanted = Math.min(totalCap, Math.max(0, Math.floor(Number(combinedCounts?.[sub]) || 0)))
    if (wanted <= 0 || totalCap <= 0) {
      papers.forEach((p) => {
        result[p.id][sub] = 0
      })
      continue
    }
    if (wanted >= totalCap) {
      papers.forEach((p, idx) => {
        result[p.id][sub] = capacities[idx]
      })
      continue
    }

    const allocations = papers.map((p, idx) => {
      const cap = capacities[idx]
      const exact = (cap / totalCap) * wanted
      const base = Math.floor(exact)
      return { id: p.id, cap, count: base, remainder: exact - base }
    })

    let remaining = wanted - allocations.reduce((sum, a) => sum + a.count, 0)
    const byRemainder = [...allocations].sort((a, b) => b.remainder - a.remainder)
    while (remaining > 0) {
      let progressed = false
      for (const slot of byRemainder) {
        if (remaining <= 0) break
        if (slot.count < slot.cap) {
          slot.count += 1
          remaining -= 1
          progressed = true
        }
      }
      if (!progressed) break
    }

    for (const a of allocations) {
      result[a.id][sub] = a.count
    }
  }

  return result
}

