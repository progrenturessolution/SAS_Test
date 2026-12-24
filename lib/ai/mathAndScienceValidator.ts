import type { CanonicalQuestion } from "./canonicalSchema"

export interface AcademicValidationIssue {
  severity: "error" | "warning"
  code: string
  message: string
}

const CORRUPT_CONTROL_CHAR_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/

export type CoreScienceSubject = "Physics" | "Chemistry" | "Mathematics" | "Biology"

export function normalizeScienceSubject(raw?: string): CoreScienceSubject | null {
  const s = String(raw || "").trim().toLowerCase()
  if (!s) return null
  if (s === "physics" || s.includes("physics")) return "Physics"
  if (s === "chemistry" || s.includes("chem")) return "Chemistry"
  if (s === "mathematics" || s === "maths" || s === "math" || s.includes("mathematics")) return "Mathematics"
  if (s === "biology" || s.includes("biology") || s.includes("botany") || s.includes("zoology")) return "Biology"
  return null
}

// Strictly exclusive markers per subject (deliberately excludes shared cross-subject concepts
// such as Thermodynamics, Bohr atom, Vectors, Calculus in Physics, or Biomolecules in Chemistry).
const EXCLUSIVE_SUBJECT_PATTERNS: Record<CoreScienceSubject, RegExp[]> = {
  Biology: [
    /\bmitochondri(?:a|on)\b/i,
    /\bchloroplast\b/i,
    /\bphotosynthesis\b/i,
    /\bchlorophyll\b/i,
    /\bstomata\b/i,
    /\btranspiration\b/i,
    /\bxylem\b/i,
    /\bphloem\b/i,
    /\bbryophyte/i,
    /\bpteridophyte/i,
    /\bgymnosperm/i,
    /\bangiosperm/i,
    /\bbinomial nomenclature\b/i,
    /\barthropoda\b/i,
    /\bmollusca\b/i,
    /\bchordata\b/i,
    /\bechinodermata\b/i,
    /\bnephron\b/i,
    /\bglomerulus\b/i,
    /\balveoli\b/i,
    /\b(?:haemoglobin|hemoglobin)\b/i,
    /\bsinoatrial\b/i,
    /\bspermatogenesis\b/i,
    /\boogenesis\b/i,
    /\bovulation\b/i,
    /\bmenstrual\b/i,
    /\bplacenta\b/i,
    /\btrophoblast\b/i,
    /\b(?:meiosis|mitosis)\b/i,
    /\b(?:prophase|metaphase|anaphase|telophase)\b/i,
    /\b(?:mendel|monohybrid|dihybrid|pedigree)\b/i,
    /\b(?:homozygous|heterozygous|allele)\b/i,
    /\blac\s*operon\b/i,
    /\b(?:mrna|trna|rrna|codon|anticodon)\b/i,
    /\bdna\s+replication\b/i,
    /\brestriction\s+endonuclease\b/i,
    /\bpbr322\b/i,
    /\becological\s+pyramid\b/i,
    /\btrophic\s+level\b/i,
    /\bbiodiversity\b/i,
    /\b(?:insulin|glucagon|pituitary|thyroid)\b/i,
    /\b(?:synapse|neurotransmitter|reflex\s+arc|cerebellum|medulla\s+oblongata)\b/i,
    /\b(?:plasmodium|typhoid|amoebiasis|filariasis)\b/i,
    /\b(?:mycorrhiza|viroid|archaebacteria)\b/i,
  ],
  Mathematics: [
    /\bintegrating\s+factor\b/i,
    /\bhomogeneous\s+differential\s+equation\b/i,
    /\b(?:argand\s+plane|de\s+moivre|cube\s+root\s+of\s+unity)\b/i,
    /\bbinomial\s+theorem\b/i,
    /\barithmetic\s+progression\b/i,
    /\bgeometric\s+progression\b/i,
    /\bharmonic\s+progression\b/i,
    /\b(?:cofactor|adjoint\s+of\s+(?:a\s+)?matrix|inverse\s+of\s+(?:a\s+)?matrix|cramer'?s\s+rule)\b/i,
    /\bskew[\s-]symmetric\s+matrix\b/i,
    /\bskew\s+lines\b/i,
    /\bshortest\s+distance\s+between\s+(?:two\s+)?lines\b/i,
    /\b(?:direction\s+cosines|direction\s+ratios)\b/i,
    /\b(?:scalar\s+triple\s+product|vector\s+triple\s+product)\b/i,
    /\b(?:directrix|latus\s+rectum|conic\s+section|chord\s+of\s+contact)\b/i,
    /\b(?:rolle'?s\s+theorem|lagrange'?s\s+mean\s+value)\b/i,
    /\b(?:indefinite\s+integral|definite\s+integral|area\s+bounded\s+by)\b/i,
    /\bbayes'?\s+theorem\b/i,
    /\bconditional\s+probability\b/i,
    /\bbernoulli\s+trials\b/i,
    /\b(?:injective|surjective|bijective|equivalence\s+relation)\b/i,
    /\bprincipal\s+value\s+branch\b/i,
    /\blinear\s+programming\b/i,
  ],
  Physics: [
    /\b(?:kirchhoff'?s|wheatstone\s+bridge|meter\s+bridge|potentiometer)\b/i,
    /\b(?:biot[\s-]savart|ampere'?s\s+circuital|lorentz\s+force)\b/i,
    /\b(?:moving\s+coil\s+galvanometer|cyclotron|toroid)\b/i,
    /\bfaraday'?s\s+law\s+of\s+electromagnetic\s+induction\b/i,
    /\b(?:self[\s-]inductance|mutual\s+inductance|eddy\s+current|wattless\s+current)\b/i,
    /\b(?:lcr\s+series\s+circuit|power\s+factor|displacement\s+current)\b/i,
    /\b(?:snell'?s\s+law|total\s+internal\s+reflection|lens\s+maker'?s\s+formula)\b/i,
    /\b(?:concave\s+mirror|convex\s+mirror|concave\s+lens|convex\s+lens)\b/i,
    /\b(?:young'?s\s+double[\s-]slit|fringe\s+width|diffraction\s+grating|brewster'?s\s+law|malus'?\s+law)\b/i,
    /\b(?:photoelectric\s+work\s+function|stopping\s+potential|davisson[\s-]germer)\b/i,
    /\b(?:p[\s-]n\s+junction|depletion\s+layer|zener\s+diode|logic\s+gate|nand\s+gate|nor\s+gate)\b/i,
    /\b(?:projectile\s+motion|coefficient\s+of\s+friction|banking\s+of\s+roads)\b/i,
    /\b(?:moment\s+of\s+inertia|parallel\s+axes\s+theorem|radius\s+of\s+gyration)\b/i,
    /\b(?:kepler'?s\s+law|geostationary\s+satellite|escape\s+velocity)\b/i,
    /\b(?:young'?s\s+modulus|poisson'?s\s+ratio|bernoulli'?s\s+theorem|stokes'?\s+law)\b/i,
    /\b(?:carnot\s+engine|doppler\s+effect|simple\s+harmonic\s+motion|vernier\s+calliper|screw\s+gauge)\b/i,
  ],
  Chemistry: [
    /\biupac\s+name\b/i,
    /\b(?:vsepr|molecular\s+orbital\s+theory|crystal\s+field\s+splitting|spectrochemical\s+series)\b/i,
    /\b(?:hyperconjugation|electromeric\s+effect)\b/i,
    /\b(?:sn1|sn2|e1|e2)\s+(?:reaction|mechanism|elimination|substitution)\b/i,
    /\b(?:markovnikov|anti[\s-]markovnikov|aldol\s+condensation|cannizzaro|reimer[\s-]tiemann)\b/i,
    /\b(?:kolbe'?s\s+reaction|williamson\s+synthesis|friedel[\s-]crafts|sandmeyer)\b/i,
    /\b(?:hoffmann\s+bromamide|gabriel\s+phthalimide|carbylamine|wurtz\s+reaction|ozonolysis)\b/i,
    /\b(?:lucas\s+reagent|tollens'?\s+reagent|fehling'?s\s+solution|iodoform\s+test|grignard\s+reagent)\b/i,
    /\b(?:haloalkane|haloarene|diazonium\s+salt|saponification)\b/i,
    /\b(?:raoult'?s\s+law|henry'?s\s+law|van'?t\s+hoff\s+factor|nernst\s+equation|kohlrausch'?s\s+law)\b/i,
    /\b(?:hardy[\s-]schulze|freundlich\s+adsorption|lanthanoid\s+contraction)\b/i,
  ],
}

export function detectExclusiveSubjectConflict(
  text: string,
  expectedSubject?: string
): { conflictingSubject: CoreScienceSubject; matchedTerms: string[] } | null {
  const normTarget = normalizeScienceSubject(expectedSubject)
  if (!normTarget) return null
  const inspect = String(text || "")
  if (!inspect.trim()) return null

  const scores: Record<CoreScienceSubject, string[]> = {
    Physics: [],
    Chemistry: [],
    Mathematics: [],
    Biology: [],
  }

  for (const sub of Object.keys(EXCLUSIVE_SUBJECT_PATTERNS) as CoreScienceSubject[]) {
    for (const re of EXCLUSIVE_SUBJECT_PATTERNS[sub]) {
      const m = inspect.match(re)
      if (m) scores[sub].push(m[0])
    }
  }

  const targetHits = scores[normTarget].length
  if (targetHits > 0) return null

  let bestSub: CoreScienceSubject | null = null
  let bestMatches: string[] = []
  for (const sub of Object.keys(scores) as CoreScienceSubject[]) {
    if (sub === normTarget) continue
    if (scores[sub].length > bestMatches.length) {
      bestSub = sub
      bestMatches = scores[sub]
    }
  }

  if (!bestSub || bestMatches.length === 0) return null

  const isHardDisjointBioConflict =
    (normTarget === "Physics" || normTarget === "Mathematics") && bestSub === "Biology"
  const isHardDisjointBioTarget =
    normTarget === "Biology" && bestSub === "Physics"

  if (bestMatches.length >= 2 || isHardDisjointBioConflict || isHardDisjointBioTarget) {
    return {
      conflictingSubject: bestSub,
      matchedTerms: bestMatches.slice(0, 4),
    }
  }
  return null
}

/**
 * Checks LaTeX, chemical notation (\ce), and control-character cleanliness.
 */
export function checkMathNotation(text: string): AcademicValidationIssue[] {
  const issues: AcademicValidationIssue[] = []
  if (!text) return issues

  if (CORRUPT_CONTROL_CHAR_RE.test(text)) {
    issues.push({
      severity: "error",
      code: "LATEX_CONTROL_CHAR_CORRUPTION",
      message: "Text contains escaped ASCII control characters (likely corrupted LaTeX backslash)",
    })
  }

  // Strip $$...$$ before counting inline $...$
  const withoutDisplay = text.replace(/\$\$[\s\S]*?\$\$/g, " ")
  const displayDelims = (text.match(/\$\$/g) || []).length
  if (displayDelims % 2 !== 0) {
    issues.push({
      severity: "error",
      code: "UNBALANCED_DISPLAY_MATH",
      message: "Unbalanced display math $$ delimiter",
    })
  }

  // Count non-escaped $ signs outside currency values ($ followed by digit can be currency like $50 unless paired)
  const unescapedDollars = withoutDisplay.replace(/\\\$/g, "").match(/\$/g) || []
  if (unescapedDollars.length % 2 !== 0) {
    // Allow literal single currency usage like "costs $100" when there is no backslash command nearby
    const hasTeXCommand = /\\[a-zA-Z]+/.test(withoutDisplay)
    const looksLikeCurrency = /\$\d+(?:\.\d+)?/.test(withoutDisplay) && unescapedDollars.length === 1 && !hasTeXCommand
    if (!looksLikeCurrency) {
      issues.push({
        severity: "error",
        code: "UNBALANCED_INLINE_MATH",
        message: "Unbalanced inline math $ delimiter",
      })
    }
  }

  // Check brace balance inside $...$ math expressions
  const mathBlocks = [
    ...(text.match(/\$\$[\s\S]*?\$\$/g) || []),
    ...(withoutDisplay.match(/\$[^$\n]+\$/g) || []),
  ]
  for (const block of mathBlocks) {
    let depth = 0
    for (let i = 0; i < block.length; i++) {
      if (block[i] === "\\") {
        i++
        continue
      }
      if (block[i] === "{") depth++
      else if (block[i] === "}") depth--
      if (depth < 0) break
    }
    if (depth !== 0) {
      issues.push({
        severity: "error",
        code: "UNBALANCED_MATH_BRACES",
        message: `Unbalanced curly braces inside math expression: ${block.slice(0, 60)}`,
      })
      break
    }

    const leftCount = (block.match(/\\left\b/g) || []).length
    const rightCount = (block.match(/\\right\b/g) || []).length
    if (leftCount !== rightCount) {
      issues.push({
        severity: "warning",
        code: "UNBALANCED_LEFT_RIGHT",
        message: "Mismatched \\left and \\right delimiters in LaTeX",
      })
    }
  }

  return issues
}

/**
 * Checks whether the explanation explicitly declares a different option letter than the recorded correctAnswer.
 */
export function checkExplanationOptionConsistency(q: CanonicalQuestion): AcademicValidationIssue[] {
  const issues: AcademicValidationIssue[] = []
  if (
    !q.explanation ||
    !Array.isArray(q.options) ||
    q.options.length !== 4 ||
    (q.questionFormat !== "mcq_single" &&
      q.questionFormat !== "coding_mcq" &&
      q.questionFormat !== "diagram" &&
      q.questionFormat !== "assertion")
  ) {
    return issues
  }

  const answerStr = typeof q.correctAnswer === "string" ? q.correctAnswer : ""
  const correctIdx = q.options.findIndex((o) => o.trim() === answerStr.trim())
  if (correctIdx === -1) return issues

  const expectedLetter = String.fromCharCode(65 + correctIdx)

  // Look for explicit conclusion phrases like "Hence option (B) is correct" or "Correct answer is Option C"
  const explicitPatterns = [
    /\b(?:hence|therefore|thus|so),?\s*(?:the\s+)?(?:correct\s+(?:answer|option)\s+(?:is|:)\s*)?(?:option\s*)?\(?([A-D])\)?\s+is\s+(?:the\s+)?correct\b/gi,
    /\bcorrect\s+(?:answer|option)\s*(?:is|:)\s*(?:option\s*)?\(?([A-D])\)?\b/gi,
    /\boption\s*\(?([A-D])\)?\s+is\s+(?:the\s+)?(?:only\s+)?correct\s+(?:answer|option|statement)?\b/gi,
  ]

  const foundLetters = new Set<string>()
  for (const re of explicitPatterns) {
    let m: RegExpExecArray | null
    while ((m = re.exec(q.explanation)) !== null) {
      foundLetters.add(m[1].toUpperCase())
    }
  }

  if (foundLetters.size === 1) {
    const [declaredLetter] = Array.from(foundLetters)
    if (declaredLetter !== expectedLetter) {
      issues.push({
        severity: "error",
        code: "EXPLANATION_ANSWER_MISMATCH",
        message: `Explanation concludes Option (${declaredLetter}) is correct, but correctAnswer is mapped to Option (${expectedLetter})`,
      })
    }
  }

  // Additional Assertion & Reason logical alignment check
  if (q.questionFormat === "assertion") {
    const exp = q.explanation.toLowerCase()
    const correctLower = answerStr.toLowerCase()

    const claimsBothTrue =
      /\bboth\s*(?:\(?a\)?|assertion)\s*and\s*(?:\(?r\)?|reason)\s*are\s*true/i.test(correctLower)
    const claimsAFalseRTrue =
      /(?:\(?a\)?|assertion)\s*is\s*false\b/i.test(correctLower) &&
      /(?:\(?r\)?|reason)\s*is\s*true\b/i.test(correctLower)
    const claimsATrueRFalse =
      /(?:\(?a\)?|assertion)\s*is\s*true\b/i.test(correctLower) &&
      /(?:\(?r\)?|reason)\s*is\s*false\b/i.test(correctLower)

    if (claimsBothTrue && /\b(?:assertion\s*(?:\(a\))?\s*is\s*false|reason\s*(?:\(r\))?\s*is\s*false)\b/i.test(exp)) {
      issues.push({
        severity: "error",
        code: "ASSERTION_LOGIC_CONTRADICTION",
        message: "Explanation states Assertion or Reason is false while correctAnswer selects both true",
      })
    }
    if (claimsAFalseRTrue && /\bassertion\s*(?:\(a\))?\s*is\s*true\b/i.test(exp)) {
      issues.push({
        severity: "error",
        code: "ASSERTION_LOGIC_CONTRADICTION",
        message: "Explanation states Assertion is true while correctAnswer marks Assertion false",
      })
    }
    if (claimsATrueRFalse && /\breason\s*(?:\(r\))?\s*is\s*true\b/i.test(exp)) {
      issues.push({
        severity: "error",
        code: "ASSERTION_LOGIC_CONTRADICTION",
        message: "Explanation states Reason is true while correctAnswer marks Reason false",
      })
    }
  }

  return issues
}

/**
 * Checks whether final computed numeric value in explanation directly contradicts numeric option chosen as correctAnswer.
 */
export function checkNumericFinalAnswerConsistency(q: CanonicalQuestion): AcademicValidationIssue[] {
  const issues: AcademicValidationIssue[] = []
  if (
    !q.explanation ||
    (q.questionFormat !== "mcq_single" && q.questionFormat !== "diagram" && q.questionFormat !== "fib")
  ) {
    return issues
  }

  const answerText =
    typeof q.correctAnswer === "string"
      ? q.correctAnswer
      : q.blanks?.[0]?.answer || ""

  // Extract pure scalar + optional unit like "12.5 m/s", "-4", "25 J" from answer
  const cleanAns = answerText.replace(/\$|,/g, "").trim()
  const ansNumMatch = cleanAns.match(/^([+-]?\d+(?:\.\d+)?)\s*(?:[a-zA-Z°/%Ωμ]+)?$/)
  if (!ansNumMatch) return issues

  const ansVal = Number(ansNumMatch[1])
  if (!Number.isFinite(ansVal)) return issues

  // If explanation explicitly ends with a clear final result "= <num> <unit>" inside the last sentence
  const sentences = q.explanation.split(/(?<=[.!?])\s+|\n+/).filter((s) => s.trim().length > 0)
  const tail = sentences.slice(-2).join(" ")
  const finalEqMatches = Array.from(
    tail.replace(/\$/g, "").matchAll(/(?:=|≈|is|gives|equals)\s*([+-]?\d+(?:\.\d+)?)\s*(?:m\/s\^?2|m\/s|kg|N|J|W|V|A|Ω|Hz|mol|g|cm|m|km|s|K|°C|%|Pa|atm)?(?=\s|$|\.|,)/gi)
  )

  if (finalEqMatches.length > 0 && Array.isArray(q.options) && q.options.length === 4) {
    // Only flag if the FINAL printed number matches one of the OTHER 3 options strictly and differs significantly from correctAnswer!
    const lastComputed = Number(finalEqMatches[finalEqMatches.length - 1][1])
    if (Number.isFinite(lastComputed) && Math.abs(lastComputed - ansVal) > 1e-4 * Math.max(1, Math.abs(ansVal))) {
      const optionNums = q.options.map((opt) => {
        const m = opt.replace(/\$|,/g, "").trim().match(/^([+-]?\d+(?:\.\d+)?)/)
        return m ? Number(m[1]) : NaN
      })
      const matchesAnotherOption = optionNums.some(
        (num, idx) =>
          Number.isFinite(num) &&
          q.options![idx].trim() !== answerText.trim() &&
          Math.abs(num - lastComputed) <= 1e-4 * Math.max(1, Math.abs(lastComputed))
      )
      if (matchesAnotherOption) {
        issues.push({
          severity: "error",
          code: "EXPLANATION_NUMERIC_KEY_CONFLICT",
          message: `Explanation finishes with value ${lastComputed}, which matches a distractor instead of correctAnswer (${ansVal})`,
        })
      }
    }
  }

  return issues
}

const AMBIGUOUS_META_PATTERNS: RegExp[] = [
  /\bboth\s*\(?[a-d]\)?\s*and\s*\(?[a-d]\)?\s*are\s*correct\b/i,
  /\ball\s+options?\s+are\s+correct\b/i,
  /\b(?:none|two)\s+of\s+the\s+above\s+options?\s+can\s+be\s+determined\b/i,
  /\bas\s+(?:given|shown)\s+in\s+(?:my|above)\s+prompt\b/i,
  /\bTBD\b|\bTODO\b|\bplaceholder\b/i,
  /\[insert\s+[^\]]+\]/i,
]

function checkChemistryEquationSyntax(text: string): AcademicValidationIssue[] {
  const issues: AcademicValidationIssue[] = []
  const ceMatches = text.match(/\\ce\{([^}]*)\}/g) || []
  for (const ce of ceMatches) {
    if (/\\ce\{\s*\}/.test(ce)) {
      issues.push({
        severity: "error",
        code: "EMPTY_CHEMICAL_FORMULA",
        message: "Found empty \\ce{} chemical formula block",
      })
    }
  }
  return issues
}

function checkPyqClaims(q: CanonicalQuestion): AcademicValidationIssue[] {
  const issues: AcademicValidationIssue[] = []
  const combined = `${q.pyqReference || ""} ${q.questionText}`
  // Block fabricated claims like "[Official JEE Main 2024]" unless clearly labelled PYQ-inspired/Practice
  if (
    /\bofficial\s+(?:neet|jee|mht-cet|cbse|board)\s*(?:19|20)\d{2}\b/i.test(combined) &&
    !/inspired|pattern|model|based on/i.test(combined)
  ) {
    issues.push({
      severity: "error",
      code: "UNVERIFIED_OFFICIAL_PYQ_CLAIM",
      message: "Question claims to be an official historical PYQ without verification; must be PYQ-inspired only",
    })
  }
  return issues
}

/**
 * Runs deterministic subject-aware, mathematical, chemical, notation, and explanation consistency checks.
 */
export function runDeterministicAcademicChecks(q: CanonicalQuestion): AcademicValidationIssue[] {
  const issues: AcademicValidationIssue[] = []

  // 1. LaTeX & control character checks across all user-facing text fields
  const fieldsToInspect = [
    q.questionText,
    q.explanation,
    q.modelAnswer || "",
    ...(q.options || []),
    ...(q.blanks?.map((b) => b.answer) || []),
  ]
  if (q.questionFormat !== "coding_mcq") {
    for (const field of fieldsToInspect) {
      issues.push(...checkMathNotation(field))
      issues.push(...checkChemistryEquationSyntax(field))
    }
  } else {
    for (const field of fieldsToInspect) {
      if (CORRUPT_CONTROL_CHAR_RE.test(field)) {
        issues.push({
          severity: "error",
          code: "LATEX_CONTROL_CHAR_CORRUPTION",
          message: "Text contains invalid ASCII control characters",
        })
      }
    }
  }

  // 2. Ambiguous / placeholder phrasing checks
  const fullStemAndOpts = `${q.questionText} ${(q.options || []).join(" ")} ${q.explanation}`
  for (const re of AMBIGUOUS_META_PATTERNS) {
    if (re.test(fullStemAndOpts)) {
      if (q.questionFormat === "mcq_single" && /both\s*\(?[a-d]\)?\s*and\s*\(?[a-d]\)?/i.test(fullStemAndOpts)) {
        issues.push({
          severity: "warning",
          code: "POSSIBLE_MULTI_ANSWER_AMBIGUITY",
          message: "Single-correct question wording suggests multiple options might be correct",
        })
      } else {
        issues.push({
          severity: "error",
          code: "PLACEHOLDER_OR_META_TEXT",
          message: "Question contains placeholder or invalid meta-reference text",
        })
      }
    }
  }

  // 3. Explanation vs answer alignment
  issues.push(...checkExplanationOptionConsistency(q))
  issues.push(...checkNumericFinalAnswerConsistency(q))

  // 4. PYQ authenticity check
  issues.push(...checkPyqClaims(q))

  // 5. Cross-subject content contamination check (e.g. Biology inside Physics, Physics inside Mathematics)
  if (q.questionFormat !== "coding_mcq" && q.subject) {
    const combinedText = `${q.questionText} ${(q.options || []).join(" ")} ${q.chapter || ""} ${q.topic || ""}`
    const conflict = detectExclusiveSubjectConflict(combinedText, q.subject)
    if (conflict) {
      issues.push({
        severity: "error",
        code: "CROSS_SUBJECT_MISMATCH",
        message: `Question content clearly belongs to ${conflict.conflictingSubject} (${conflict.matchedTerms.join(", ")}) instead of ${q.subject}`,
      })
    }
  }

  return issues
}
