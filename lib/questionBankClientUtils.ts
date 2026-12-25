import { CHAPTERS_DATABASE, EXAM_TARGETS } from "@/lib/curriculumData"

const VALID_EXAM_TARGETS = new Set(["NEET", "JEE_MAIN", "JEE_ADVANCED", "MHT_CET", "CBSE_BOARD"])

export function normalizeExamTargetValue(raw: string): string {
  const upper = String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[\s\-()]+/g, "_")
  if (!upper) return "NEET"
  if (upper.includes("NEET")) return "NEET"
  if (upper.includes("JEE_ADV") || upper.includes("IIT")) return "JEE_ADVANCED"
  if (upper.includes("JEE")) return "JEE_MAIN"
  if (upper.includes("MHT") || upper.includes("CET")) return "MHT_CET"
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
        /(?:\$\$\s*)?\\begin\{(matrix|array)\}[\s\S]*?\\end\{\1\}(?:\s*(?:\\xrightarrow|\\xleftarrow|\\rightleftharpoons)[^\n$]*)?(?:\s*(?:\\text|\\ce)\{[^}]*\})*(?:\s*\$\$)?/gi,
        (match) => {
          const looksLikeDrawing = /\\ce\{|\\Vert|\\vert|\\xrightarrow|\\xleftarrow|\\rightleftharpoons|\\quad\s*\\quad|\\\\/.test(
            match
          )
          return looksLikeDrawing ? "" : match
        }
      )

    cleaned = stripFakeMatrix(cleaned)
    // Remove standalone single-line reaction-arrow equations when paired with a diagram reaction image
    cleaned = cleaned
      .split("\n")
      .filter((line) => {
        const trimmedLine = line.trim()
        if (!trimmedLine) return true
        const hasReactionArrow = /\\xrightarrow|\\xleftarrow|\\rightleftharpoons/.test(trimmedLine)
        const onlyReactionLine =
          hasReactionArrow &&
          /^(?:\$\$?)?(?:\\ce\{|\\text\{|\\xrightarrow|\\Vert|\\quad|\s|\(|\)|[A-Z0-9_^{}[\]\\\/+\-.,])+(?:\$\$?)?$/i.test(
            trimmedLine
          )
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
      const leftoverLetters = residual.replace(/\b(?:answer\s*key|ans(?:wer)?|key)\b/gi, "").replace(/[^a-zA-Z]/g, "")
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

export function mergeExtractedBankQuestions<T extends MergeableBankQuestion>(
  items: T[],
  answerKeyMap?: Record<string, string>,
  subjectByQuestion?: Record<string, string>
): T[] {
  const byNumber = new Map<number, T>()
  const unnumbered: T[] = []
  const seenHashes = new Set<string>()

  const scoreCompleteness = (q: T) =>
    (q.questionFormat === "fib" ? 40 : (q.options?.length || 0) * 15) +
    Math.min(500, q.questionText.length) +
    (q.questionImage ? 50 : 0) +
    ((q.optionImages?.filter(Boolean).length || 0) * 15) +
    (!q.answerNeedsReview ? 20 : 0)

  for (const rawItem of items) {
    let item = rawItem
    const qKey = item.questionNumber ? String(item.questionNumber) : ""

    if (Array.isArray(item.optionImages) && item.optionImages.some(Boolean)) {
      const cleanedOpts = (item.options || []).map((opt, idx) =>
        sanitizeExtractedOptionText(opt, idx, Boolean(item.optionImages?.[idx]))
      )
      while (cleanedOpts.length < Math.min(4, item.optionImages.length)) {
        cleanedOpts.push(`Option ${["A", "B", "C", "D"][cleanedOpts.length] || cleanedOpts.length + 1}`)
      }
      const nextAns =
        typeof item.correctAnswer === "string" && /\\begin\{minipage\}|\\includegraphics|diagram_placeholder/i.test(item.correctAnswer)
          ? cleanedOpts[0] || "Option A"
          : item.correctAnswer
      item = {
        ...item,
        options: cleanedOpts,
        correctAnswer: nextAns,
        questionText: sanitizeExtractedQuestionText(item.questionText, Boolean(item.questionImage)),
      }
    } else if (item.questionImage) {
      item = {
        ...item,
        questionText: sanitizeExtractedQuestionText(item.questionText, true),
      }
    }

    if (qKey && subjectByQuestion?.[qKey]) {
      const targetSubject = normalizeBankSubject(subjectByQuestion[qKey])
      if (item.subject !== targetSubject) {
        const subChapters = CHAPTERS_DATABASE.filter((c) => c.subject === targetSubject)
        const matchingChap =
          subChapters.find((c) => c.name.toLowerCase() === item.chapter.toLowerCase()) ||
          subChapters.find((c) => c.grade === item.classLevel) ||
          subChapters[0]
        item = {
          ...item,
          subject: targetSubject,
          ...(matchingChap ? { chapter: matchingChap.name } : {}),
        }
      }
    }

    if (qKey && answerKeyMap?.[qKey]) {
      const mapped = answerKeyMap[qKey]
      const optIdx = item.options.length > 0 ? mapOptionLetterToIndex(mapped) : -1
      const finalAns = optIdx >= 0 && item.options[optIdx] ? item.options[optIdx] : mapped
      item = {
        ...item,
        correctAnswer: finalAns,
        answerNeedsReview: false,
        ...(item.questionFormat === "fib"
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

    if (item.questionNumber) {
      const existing = byNumber.get(item.questionNumber)
      if (!existing || scoreCompleteness(item) > scoreCompleteness(existing)) {
        byNumber.set(item.questionNumber, item)
      }
    } else {
      const hash = item.stemHash || normalizeBankStemHash(item.questionText)
      if (hash && !seenHashes.has(hash)) {
        seenHashes.add(hash)
        unnumbered.push({ ...item, stemHash: hash })
      }
    }
  }

  const numberedSorted = Array.from(byNumber.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, val]) => val)

  const finalList: T[] = []
  const finalHashes = new Set<string>()
  for (const q of [...numberedSorted, ...unnumbered]) {
    const hash = q.stemHash || normalizeBankStemHash(q.questionText)
    if (!hash || finalHashes.has(hash)) continue
    finalHashes.add(hash)
    finalList.push(q)
  }
  return finalList
}

