import test from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import katex from "katex"
import "katex/contrib/mhchem"

import { robustJsonParse, sanitizeJsonString, salvageJsonArrayObjects } from "../lib/jsonRepair"
import {
  normalizeFormatInput,
  normalizeStoredQuestion,
  toExamQuestionPayload,
  resolveSingleOptionAnswer,
  resolveMultiOptionAnswers,
  STANDARD_ASSERTION_OPTIONS,
} from "../lib/ai/canonicalSchema"
import { validateAndSanitizeSvg, computeSvgFingerprint } from "../lib/ai/diagramValidator"
import { checkMathNotation, runDeterministicAcademicChecks } from "../lib/ai/mathAndScienceValidator"
import { validateAndCanonicalizeQuestion } from "../lib/ai/validators"
import { QuestionDeduplicator } from "../lib/ai/deduplication"
import {
  allocateByWeights,
  partitionDifficultyAcrossBatches,
  planSubjectGenerationSlots,
  resolveClassDistribution,
} from "../lib/ai/examBlueprint"
import { buildQuestionGenerationPrompt, computeDifficultyCounts } from "../lib/ai/promptBuilder"
import { generateQuestionBatch } from "../lib/ai/orchestrator"
import { callGeminiJson, sanitizeErrorMessage, type GeminiTransportFn } from "../lib/ai/geminiClient"
import { evaluateObjectiveAnswer, formatOptionDisplay } from "../lib/ai/questionEvaluation"
import { isBareStandaloneMath, normalizeMathContent } from "../lib/mathFormat"
import { computePublicExamCapacity } from "../lib/publicExamCapacity"
import {
  applyAnswerWithAutoClearReview,
  findAnswerForQuestion,
  formatExamInstructions,
  getCleanExamDescription,
  getExamPortalUrl,
  mergeAttemptAnswers,
  resolveAnalyticsDisplayScore,
} from "../lib/attemptHelpers"
import {
  buildSupportAutoReplyMessage,
  DEFAULT_SUPPORT_OPENING_MESSAGE,
  shouldSendFollowUpAutoReply,
} from "../lib/supportAutoReply"
import {
  buildAutoSubjectTypes,
  buildEntranceGenerationBatches,
  interleaveSubjectBatches,
  resolveAutoChaptersForSubjects,
  sliceChaptersForBatch,
} from "../lib/ai/entranceAutoGenerator"
import {
  mergeExamInstituteFallback,
  readExamLaunchPayload,
  sanitizeExamForTake,
  saveExamLaunchPayload,
} from "../lib/examLaunchCache"
import {
  acquireCameraStreamWithTimeout,
  createProctoringSessionHandle,
  getFaceDetectionCdnUrl,
  isLiveVideoStream,
  releaseProctoringSession,
} from "../lib/proctoringSession"
import {
  countUnreadQueriesForViewer,
  getInstituteSupportRoom,
  resolveSupportIdentityFromSession,
  serializeSupportQueryForSocket,
  SUPPORT_ADMIN_ROOM,
  upsertSupportQueryList,
} from "../lib/supportSocketShared"
import {
  emitSupportQueryCreated,
  emitSupportQueryUpdated,
  setSupportSocketServer,
} from "../lib/supportSocketServer"
import {
  classifyCaptureShortcut,
  isMultiTouchCaptureGesture,
  shouldCountProctoringStrike,
  wipeClipboardOnCapture,
} from "../lib/antiScreenshot"
import { assembleFullCode, codingOutputsMatch, executeCodingTests } from "../lib/codingRunner"
import { CHAPTERS_DATABASE, getChapters } from "../lib/curriculumData"
import {
  cleanCodingProblemText,
  CODING_OUTPUT_LANGUAGES,
  getCodingOutputLanguageLabel,
  getTemplateForLanguage,
  normalizeCodingLangKey,
  normalizeCodingOutputLanguage,
  normalizeTemplateMap,
  parseLeetCodeProblemBlocks,
} from "../lib/codingProblem"
import {
  buildResultPdfDocumentTitle,
  computeResultExportSummary,
  filterResultsByQuery,
  sortResultsForExport,
} from "../lib/resultExportHelpers"

// ─── 1. JSON Parsing & LaTeX Backslash Preservation ───────────────────────────

test("robustJsonParse preserves unescaped LaTeX commands before JSON.parse corrupts control chars", () => {
  const geminiRaw = `\`\`\`json
[
  {
    "questionText": "Evaluate $\\frac{\\theta}{2} + \\times \\beta \\nabla \\rightarrow \\rho$ with $\\tan(\\theta) = 1$,\\nnext line ok.",
    "options": ["$\\frac{1}{2}$", "$\\theta$", "$\\beta$", "$\\rho$"],
    "correctAnswer": "$\\frac{1}{2}$",
    "explanation": "Using $\\frac{\\theta}{2}$ and $\\times$."
  },
]
\`\`\``

  // Simulate single-backslash Gemini JSON emission directly:
  const singleBackslashRaw = geminiRaw.replace(/\\\\(frac|theta|times|beta|nabla|rightarrow|rho|tan)/g, "\\$1")
  const parsed = robustJsonParse<any[]>(singleBackslashRaw)
  assert.equal(parsed.length, 1)
  assert.ok(!/[\u0008\u0009\u000c\u000d]/.test(parsed[0].questionText), "Must not contain control characters")
  assert.ok(parsed[0].questionText.includes("\\frac{\\theta}{2}"), "Must preserve \\frac and \\theta")
  assert.ok(parsed[0].questionText.includes("\\rightarrow \\rho"), "Must preserve \\rightarrow and \\rho")
  assert.ok(parsed[0].questionText.includes("\nnext line ok."), "Must preserve genuine newline escape before English word")
})

test("robustJsonParse salvages completed objects from MAX_TOKENS truncated JSON arrays", () => {
  const truncated = `[
    {"questionText": "Q1", "options": ["1","2","3","4"], "correctAnswer": "1"},
    {"questionText": "Q2", "options": ["a","b","c","d"], "correctAnswer": "a"},
    {"questionText": "Q3 truncated midway`
  const salvaged = salvageJsonArrayObjects<any>(truncated)
  assert.equal(salvaged.length, 2)
  const parsed = robustJsonParse<any[]>(truncated)
  assert.equal(parsed.length, 2)
  assert.equal(parsed[1].questionText, "Q2")
})

// ─── 2. Canonical Schema & Backward Compatibility ─────────────────────────────

test("canonicalSchema normalizes legacy formats and preserves prefixes vs author names", () => {
  assert.equal(normalizeFormatInput("mcq_multiple"), "mcq_multi")
  assert.equal(normalizeFormatInput("long_descriptive"), "descriptive")
  assert.equal(normalizeFormatInput("truefalse"), "true_false")
  assert.equal(normalizeFormatInput("fill_in_the_blanks"), "fib")

  const single = resolveSingleOptionAnswer("B", ["Force", "Momentum", "Energy", "Power"])
  assert.equal(single, "Momentum")

  const multi = resolveMultiOptionAnswers(["A", "C"], ["Scalar", "Vector", "Tensor", "Constant"])
  assert.deepEqual(multi, ["Scalar", "Tensor"])

  // Legacy competitive FIB (4 options, no blanks[]) adapts smoothly into canonical + DB payload
  const legacyFib = normalizeStoredQuestion({
    type: "fillblanks",
    questionFormat: "fib",
    questionText: "The SI unit of electric charge is ___.",
    options: ["Coulomb", "Volt", "Ampere", "Ohm"],
    correctAnswer: "Coulomb",
    explanation: "Charge is measured in Coulombs.",
  })
  assert.equal(legacyFib.questionFormat, "fib")
  assert.equal(legacyFib.blanks?.[0]?.answer, "Coulomb")

  // Legacy descriptive stored in correctAnswer adapts cleanly without options[]
  const legacyDesc = normalizeStoredQuestion({
    type: "descriptive",
    questionText: "Derive mirror formula.",
    options: ["wrong", "artifact"],
    correctAnswer: "1/f = 1/v + 1/u derived using paraxial rays and similar triangles.",
    explanation: "State assumptions (1m) | Derive triangles (2m) | Simplify (2m)",
    marks: 5,
    wordLimit: "120-150 words",
  })
  const payload = toExamQuestionPayload(legacyDesc)
  assert.equal(payload.options, undefined, "Descriptive payload must strip accidental options")
  assert.equal(payload.wordLimit, 150)
  assert.ok(String(payload.modelAnswer).includes("1/f = 1/v + 1/u"))
})

// ─── 3. Diagram Security, Structure & Fingerprinting ─────────────────────────

test("diagramValidator accepts clean SVG, sanitizes safely, and blocks XSS/empty SVGs", () => {
  const validSvg = `<svg viewBox="0 0 400 280"><rect x="40" y="40" width="120" height="80" fill="none" stroke="#1e293b"/><line x1="40" y1="80" x2="200" y2="80" stroke="#2563eb"/><text x="90" y="30">R1 = 10 Ohm</text></svg>`
  const ok = validateAndSanitizeSvg(validSvg)
  assert.equal(ok.valid, true)
  assert.ok(ok.sanitizedSvg?.includes('xmlns="http://www.w3.org/2000/svg"'))
  assert.equal(ok.primitiveCount, 2)
  assert.deepEqual(ok.textLabels, ["R1 = 10 Ohm"])

  const xssSvg = `<svg viewBox="0 0 200 200"><script>alert(1)</script><rect x="10" y="10" width="50" height="50"/><circle cx="80" cy="80" r="10"/></svg>`
  const badXss = validateAndSanitizeSvg(xssSvg)
  assert.equal(badXss.valid, false)

  const sparseSvg = `<svg viewBox="0 0 200 200"><text x="10" y="20">Empty diagram</text></svg>`
  const badSparse = validateAndSanitizeSvg(sparseSvg)
  assert.equal(badSparse.valid, false)

  const fp1 = computeSvgFingerprint(validSvg)
  const fp2 = computeSvgFingerprint(validSvg)
  assert.equal(fp1, fp2)
})

// ─── 4. Structural, Mathematical & Academic Validation ───────────────────────

test("validators enforce strict format rules and catch explanation/numeric/PYQ contradictions", () => {
  // Reject MCQ when correctAnswer does not match any option (old code silently forced options[0])
  const badKey = validateAndCanonicalizeQuestion(
    {
      questionText: "What is acceleration due to gravity near Earth's surface?",
      options: ["4.9 m/s^2", "9.8 m/s^2", "19.6 m/s^2", "2.4 m/s^2"],
      correctAnswer: "30 m/s^2",
      explanation: "Standard value g = 9.8 m/s^2.",
    },
    { expectedFormat: "mcq_single", defaultMarks: 4 }
  )
  assert.equal(badKey.valid, false)

  // Reject Explanation concluding Option C while answer says Option B
  const mismatch = validateAndCanonicalizeQuestion(
    {
      questionText: "Find the kinetic energy of a 2 kg block moving at 3 m/s.",
      options: ["3 J", "6 J", "9 J", "18 J"],
      correctAnswer: "6 J",
      explanation: "KE = 0.5 * 2 * 3^2 = 9 J. Therefore option (C) is correct.",
    },
    { expectedFormat: "mcq_single", subject: "Physics", defaultMarks: 4 }
  )
  assert.equal(mismatch.valid, false)
  assert.ok(mismatch.errors.some((e) => e.includes("Option (C)") || e.includes("9")))

  // Reject unverified official PYQ claim
  const fakePyq = validateAndCanonicalizeQuestion(
    {
      questionText: "Which organelle synthesizes ATP via oxidative phosphorylation?",
      options: ["Golgi apparatus", "Mitochondria", "Lysosome", "Ribosome"],
      correctAnswer: "Mitochondria",
      explanation: "Mitochondria carry out oxidative phosphorylation.",
      pyqReference: "Official NEET 2024",
    },
    { expectedFormat: "mcq_single", subject: "Biology", defaultMarks: 4 }
  )
  assert.equal(fakePyq.valid, false)

  // Reject multiple-correct with only 1 answer
  const badMulti = validateAndCanonicalizeQuestion(
    {
      questionText: "Which of the following are scalar quantities?",
      options: ["Work", "Energy", "Force", "Momentum"],
      correctAnswer: ["Work"],
      explanation: "Both Work and Energy are scalars.",
    },
    { expectedFormat: "mcq_multi", defaultMarks: 4 }
  )
  assert.equal(badMulti.valid, false)

  // Accept valid Assertion-Reason
  const validAR = validateAndCanonicalizeQuestion(
    {
      assertionText: "Diamond does not conduct electricity.",
      reasonText: "All four valence electrons of carbon are engaged in covalent bonds leaving no free electrons.",
      options: [...STANDARD_ASSERTION_OPTIONS],
      correctAnswer: STANDARD_ASSERTION_OPTIONS[0],
      explanation: "Assertion (A) is true and Reason (R) is true, and R directly explains A.",
    },
    { expectedFormat: "assertion", subject: "Chemistry", defaultMarks: 4 }
  )
  assert.equal(validAR.valid, true)

  // Reject descriptive with rubric marks mismatch
  const badRubric = validateAndCanonicalizeQuestion(
    {
      questionText: "Explain Faraday's laws of electromagnetic induction with mathematical expression.",
      modelAnswer: "First law states induced EMF occurs on flux change; Second law quantifies e = -dPhi/dt in SI units.",
      rubric: ["First law statement (1 mark)", "Second law equation (1 mark)"],
      marks: 5,
    },
    { expectedFormat: "descriptive", subject: "Physics", defaultMarks: 5 }
  )
  assert.equal(badRubric.valid, false)

  // Catch unbalanced math braces
  const mathIssues = checkMathNotation("Calculate $\\frac{1}{2mv^2$.")
  assert.ok(mathIssues.some((i) => i.code === "UNBALANCED_MATH_BRACES"))

  // Strict syllabus boundary rejection
  const outOfSyllabus = validateAndCanonicalizeQuestion(
    {
      questionText: "Derive the Lens Maker formula for a thin biconvex lens.",
      options: ["1/f = (n-1)(1/R1 - 1/R2)", "1/f = (1/R1 + 1/R2)", "f = R/2", "1/f = n/R"],
      correctAnswer: "1/f = (n-1)(1/R1 - 1/R2)",
      chapter: "Ray Optics",
      explanation: "Thin lens refraction yields Lens Maker formula.",
    },
    {
      expectedFormat: "mcq_single",
      allowedChapters: ["Electrostatics", "Current Electricity"],
      strictSyllabusCheck: true,
    }
  )
  assert.equal(outOfSyllabus.valid, false)
})

// ─── 5. Multi-Level Deduplication ─────────────────────────────────────────────

test("QuestionDeduplicator detects exact, numeric-clone, rephrased, and diagram clones without false positives", () => {
  const existing = [
    {
      id: "ex1",
      questionText: "A block of mass 5 kg accelerates at 4 m/s^2 across a smooth horizontal surface. Find the net force acting on the block.",
      options: ["10 N", "20 N", "25 N", "40 N"],
      learningObjective: "Newton second law numerical force calculation",
    },
  ]
  const dedup = new QuestionDeduplicator(existing)

  // Swapped numbers clone -> flagged!
  const numericClone = dedup.check({
    id: "cand1",
    questionText: "A block of mass 12 kg accelerates at 3 m/s^2 across a smooth horizontal surface. Find the net force acting on the block.",
    options: ["12 N", "24 N", "36 N", "48 N"],
    learningObjective: "Newton second law numerical force calculation",
  })
  assert.equal(numericClone.isDuplicate, true)
  assert.equal(numericClone.reason, "numeric_template_clone")

  // Genuinely distinct conceptual question on Newton's laws -> allowed!
  const legitimateConcept = dedup.check({
    id: "cand2",
    questionText: "Two blocks connected by a light inextensible string are pulled on an inclined plane at 30 degrees. Compare the tension in the string when acceleration is upward vs downward.",
    options: ["Larger upward", "Larger downward", "Equal", "Zero"],
    learningObjective: "Connected body pulley tension dynamics on incline",
  })
  assert.equal(legitimateConcept.isDuplicate, false)
})

// ─── 6. Difficulty, Class 11/12 Weightage & Syllabus Planning ─────────────────

test("examBlueprint preserves exact difficulty ratios, rounding, and prevents Class 11 leakage", () => {
  const diff7 = computeDifficultyCounts(7, "mixed", { easy: 30, medium: 50, hard: 20 })
  assert.equal(diff7.easy + diff7.medium + diff7.hard, 7)
  assert.deepEqual(diff7, { easy: 2, medium: 4, hard: 1 })

  const batches = partitionDifficultyAcrossBatches(
    { easy: 6, medium: 10, hard: 4 },
    [8, 7, 5]
  )
  assert.equal(batches.length, 3)
  assert.equal(batches[0].easy + batches[0].medium + batches[0].hard, 8)
  assert.equal(batches[1].easy + batches[1].medium + batches[1].hard, 7)
  assert.equal(batches[2].easy + batches[2].medium + batches[2].hard, 5)
  assert.equal(batches.reduce((s, b) => s + b.easy, 0), 6)
  assert.equal(batches.reduce((s, b) => s + b.medium, 0), 10)
  assert.equal(batches.reduce((s, b) => s + b.hard, 0), 4)

  // Only Class 12 chapters selected -> Class 11 count MUST be 0 even if gradeFilter="both"
  const clsDist = resolveClassDistribution({
    totalQuestions: 20,
    hasClass11Chapters: false,
    hasClass12Chapters: true,
    gradeFilter: "both",
    class11WeightPercent: 50,
  })
  assert.deepEqual(clsDist, { class11Count: 0, class12Count: 20 })

  const slots = planSubjectGenerationSlots({
    subject: "Physics",
    totalQuestions: 10,
    difficultyMode: "mixed",
    gradeFilter: "12",
    chapters: [{ name: "Electrostatics", grade: "12" }],
    formatWeights: [
      { format: "mcq_single", count: 6 },
      { format: "assertion", count: 4 },
    ],
    marks: 4,
    negativeMark: 1,
    maxBatchSize: 6,
  })
  assert.equal(slots.reduce((s, x) => s + x.totalQuestions, 0), 10)
  assert.ok(slots.every((s) => s.chapters.includes("Electrostatics") && s.grade === "12"))
})

// ─── 7. Prompt Construction & Mocked Gemini Orchestration + Fallback ──────────

test("promptBuilder creates consistent format directives across subjects", () => {
  const prompt = buildQuestionGenerationPrompt({
    examName: "JEE Advanced Mock",
    examTarget: "JEE_ADVANCED",
    subject: "Chemistry",
    grade: "12",
    chapters: ["Electrochemistry"],
    format: "mcq_multi",
    count: 5,
    difficulty: "mixed",
    difficultyCounts: { easy: 1, medium: 3, hard: 1 },
    marks: 4,
    negativeMark: 2,
    existingQuestionStems: ["Calculate EMF of Daniel cell at 298K"],
  })
  assert.ok(prompt.systemInstruction.includes("\\ce"))
  assert.ok(prompt.taskPrompt.includes("Easy: 1"))
  assert.ok(prompt.taskPrompt.includes("Electrochemistry"))
  assert.ok(prompt.taskPrompt.includes("mcq_multi"))
})

test("orchestrator handles rate-limit fallback, schema retries, dedup, deficit recovery, and redacts keys", async () => {
  let callNum = 0
  const mockTransport: GeminiTransportFn = async ({ model }) => {
    callNum++
    // First attempt returns 429 rate-limit -> fallback to next model succeeds!
    if (callNum === 1) {
      return { status: 429, bodyText: '{"error":{"message":"Quota exceeded"}}' }
    }
    // Second call returns 1 valid + 1 bad (mismatched answer) + 1 duplicate
    if (callNum === 2) {
      return {
        status: 200,
        bodyText: JSON.stringify({
          candidates: [
            {
              finishReason: "STOP",
              content: {
                parts: [
                  {
                    text: JSON.stringify([
                      {
                        questionText: "What is the dimensional formula of Planck's constant $h$?",
                        chapter: "Units and Measurements",
                        difficulty: "easy",
                        marks: 4,
                        negativeMark: 1,
                        options: ["$[ML^2T^{-1}]$", "$[ML^2T^{-2}]$", "$[MLT^{-1}]$", "$[M^0LT^{-1}]$"],
                        correctAnswer: "$[ML^2T^{-1}]$",
                        explanation: "From $E = h\\nu$, $[h] = [ML^2T^{-2}] / [T^{-1}] = [ML^2T^{-1}]$.",
                        learningObjective: "Dimensional formula of Planck constant",
                      },
                      {
                        questionText: "Broken item whose answer does not match options",
                        chapter: "Units and Measurements",
                        difficulty: "medium",
                        options: ["1", "2", "3", "4"],
                        correctAnswer: "99",
                        explanation: "Broken.",
                      },
                    ]),
                  },
                ],
              },
            },
          ],
        }),
      }
    }
    // Deficit recovery call fills remaining question cleanly
    return {
      status: 200,
      bodyText: JSON.stringify({
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [
                {
                  text: JSON.stringify([
                    {
                      questionText: "Which physical quantity has the same dimensions as angular momentum?",
                      chapter: "Units and Measurements",
                      difficulty: "medium",
                      marks: 4,
                      negativeMark: 1,
                      options: ["Torque", "Planck's constant", "Impulse", "Surface tension"],
                      correctAnswer: "Planck's constant",
                      explanation: "Both angular momentum $L = mvr$ and Planck's constant $h = E/\\nu$ have dimensions $[ML^2T^{-1}]$.",
                      learningObjective: "Compare dimensional equality with Planck constant",
                    },
                  ]),
                },
              ],
            },
          },
        ],
      }),
    }
  }

  const res = await generateQuestionBatch({
    examName: "Physics Test",
    subject: "Physics",
    grade: "11",
    chapters: ["Units and Measurements"],
    format: "mcq_single",
    count: 2,
    difficulty: "mixed",
    marks: 4,
    negativeMark: 1,
    strictSyllabusCheck: true,
    maxRetriesForDeficit: 2,
    transportOverride: mockTransport,
  })

  assert.equal(res.questions.length, 2)
  assert.equal(res.qualityReport.rejectedCount, 1)
  assert.ok(res.qualityReport.retriesExecuted >= 1)
  assert.equal(
    sanitizeErrorMessage("Fetch failed for https://host/v1?key=AIzaSyTestSecret1234567890"),
    "Fetch failed for https://host/v1?key=[REDACTED]"
  )
})

// ─── 8. End-to-End Objective Grading Engine ───────────────────────────────────

test("questionEvaluation grades mcq_single, mcq_multi, assertion, true_false, fib (both modes), and diagram", () => {
  // Multi-correct full & partial
  const multiQ = {
    type: "mcq_multi",
    options: ["Velocity", "Displacement", "Mass", "Speed"],
    correctAnswer: ["Velocity", "Displacement"],
    marks: 4,
    negativeMark: 1,
  }
  const exactMulti = evaluateObjectiveAnswer(multiQ, ["A", "B"])
  assert.equal(exactMulti.isCorrect, true)
  assert.equal(exactMulti.earnedMarks, 4)

  const partialMulti = evaluateObjectiveAnswer(multiQ, ["A"])
  assert.equal(partialMulti.isCorrect, false)
  assert.equal(partialMulti.earnedMarks, 2)

  const wrongMulti = evaluateObjectiveAnswer(multiQ, ["A", "C"])
  assert.equal(wrongMulti.earnedMarks, -1)

  // Assertion by letter vs full text
  const assertionQ = {
    type: "assertion",
    options: [...STANDARD_ASSERTION_OPTIONS],
    correctAnswer: "A",
    marks: 4,
    negativeMark: 1,
  }
  assert.equal(evaluateObjectiveAnswer(assertionQ, STANDARD_ASSERTION_OPTIONS[0]).isCorrect, true)

  // Text FIB with alsoAccept case-insensitivity
  const fibTextQ = {
    type: "fillblanks",
    questionText: "The chemical symbol for Sodium is ___.",
    blanks: [{ id: 1, label: "Blank 1", answer: "Na", alsoAccept: ["Natrium"] }],
    caseInsensitive: true,
    marks: 2,
  }
  assert.equal(evaluateObjectiveAnswer(fibTextQ, ["na"]).isCorrect, true)
  assert.equal(evaluateObjectiveAnswer(fibTextQ, ["natrium"]).isCorrect, true)

  // Legacy 4-option competitive FIB
  const fibOptQ = {
    type: "fillblanks",
    questionText: "The unit of Capacitance is ___.",
    options: ["Farad", "Henry", "Tesla", "Weber"],
    correctAnswer: "Farad",
    marks: 4,
    negativeMark: 1,
  }
  assert.equal(evaluateObjectiveAnswer(fibOptQ, "A").isCorrect, true)
  assert.equal(evaluateObjectiveAnswer(fibOptQ, "B").earnedMarks, -1)

  // Diagram formatting display helper
  assert.equal(formatOptionDisplay(["Velocity", "Displacement"], multiQ.options), "A. Velocity, B. Displacement")

  // Critical negative marking fallback & section override checks
  const zeroNegQ = {
    type: "mcq",
    questionText: "Sample Q",
    options: ["1", "2", "3", "4"],
    correctAnswer: "1",
    marks: 4,
    negativeMark: 0,
  }
  const enabledFallback = evaluateObjectiveAnswer(zeroNegQ, "B", {
    negativeMarking: true,
    negativeValue: 1,
  })
  assert.equal(enabledFallback.negativeApplied, 1)
  assert.equal(enabledFallback.earnedMarks, -1)

  const staleNegQ = { ...zeroNegQ, negativeMark: 1 }
  const disabledOverride = evaluateObjectiveAnswer(staleNegQ, "B", {
    negativeMarking: false,
    negativeValue: 0,
  })
  assert.equal(disabledOverride.negativeApplied, 0)
  assert.equal(disabledOverride.earnedMarks, 0)

  const customPenaltyRes = evaluateObjectiveAnswer({ ...zeroNegQ, negativeMark: 0.25 }, "B", {
    negativeMarking: true,
    negativeValue: 0.25,
  })
  assert.equal(customPenaltyRes.negativeApplied, 0.25)
  assert.equal(customPenaltyRes.earnedMarks, -0.25)
  assert.equal(
    evaluateObjectiveAnswer({ ...zeroNegQ, negativeMark: 1.5 }, "A", {
      negativeMarking: true,
      negativeValue: 1.5,
    }).earnedMarks,
    4
  )
  assert.equal(
    evaluateObjectiveAnswer({ ...zeroNegQ, negativeMark: 1 }, "", {
      negativeMarking: true,
      negativeValue: 1,
    }).negativeApplied,
    0
  )
})

// ─── 9. Full Multi-Format Round-Trip & Secondary Academic Verifier ───────────

test("orchestrator generates all formats canonically and rejects verifier-flagged flaws across subjects", async () => {
  const cases: Array<{
    format: "mcq_multi" | "assertion" | "true_false" | "fib" | "descriptive" | "diagram"
    subject: string
    payload: Record<string, unknown>
    expectedDbType: string
  }> = [
    {
      format: "mcq_multi",
      subject: "Chemistry",
      expectedDbType: "mcq_multi",
      payload: {
        questionText: "Which species act as Bronsted-Lowry bases in aqueous media?",
        chapter: "Ionic Equilibrium",
        difficulty: "medium",
        options: ["$\\ce{NH3}$", "$\\ce{CH3COO-}$", "$\\ce{NH4+}$", "$\\ce{H3O+}$"],
        correctAnswer: ["$\\ce{NH3}$", "$\\ce{CH3COO-}$"],
        explanation: "Both $\\ce{NH3}$ and $\\ce{CH3COO-}$ accept protons cleanly; $\\ce{NH4+}$ and $\\ce{H3O+}$ act as proton donors.",
      },
    },
    {
      format: "true_false",
      subject: "Biology",
      expectedDbType: "truefalse",
      payload: {
        questionText: "During aerobic respiration, glycolysis takes place strictly inside the mitochondrial matrix.",
        chapter: "Respiration in Plants",
        difficulty: "easy",
        correctAnswer: "False",
        explanation: "Glycolysis takes place in the cytoplasm, whereas the Krebs cycle takes place in the mitochondrial matrix.",
      },
    },
    {
      format: "fib",
      subject: "Mathematics",
      expectedDbType: "fillblanks",
      payload: {
        questionText: "The derivative of $\\sin(3x)$ with respect to $x$ is ___.",
        chapter: "Differentiation",
        difficulty: "easy",
        blanks: [{ id: 1, label: "Blank 1", answer: "3cos(3x)", alsoAccept: ["3 cos(3x)"] }],
        explanation: "Applying chain rule gives $\\frac{d}{dx}\\sin(3x) = 3\\cos(3x)$.",
      },
    },
    {
      format: "descriptive",
      subject: "Physics",
      expectedDbType: "descriptive",
      payload: {
        questionText: "State Gauss's Law in electrostatics and derive the electric field due to an infinitely long uniform line charge.",
        chapter: "Electrostatics",
        difficulty: "hard",
        marks: 5,
        wordLimit: 140,
        modelAnswer: "Gauss's law states that total electric flux through any closed surface equals enclosed charge divided by permittivity. Constructing a coaxial cylinder of radius r and length L gives E(2*pi*r*L) = lambda*L/eps0, hence E = lambda / (2*pi*eps0*r).",
        rubric: [
          "Statement & mathematical formula of Gauss's Law (2 marks)",
          "Symmetric cylindrical Gaussian surface & flux integration (2 marks)",
          "Final expression with direction (1 mark)",
        ],
        explanation: "Complete derivation following Gaussian symmetry.",
      },
    },
    {
      format: "diagram",
      subject: "Physics",
      expectedDbType: "diagram",
      payload: {
        questionText: "In the series resistor circuit diagram shown below, calculate the equivalent resistance between X and Y.",
        chapter: "Current Electricity",
        difficulty: "medium",
        questionImage: `<svg viewBox="0 0 400 200"><line x1="20" y1="100" x2="100" y2="100" stroke="#1e293b" stroke-width="2"/><rect x="100" y="85" width="70" height="30" fill="none" stroke="#1e293b"/><rect x="210" y="85" width="70" height="30" fill="none" stroke="#1e293b"/><line x1="280" y1="100" x2="360" y2="100" stroke="#1e293b"/><text x="120" y="75">4 Ohm</text><text x="230" y="75">6 Ohm</text></svg>`,
        options: ["2.4 Ohm", "10 Ohm", "24 Ohm", "1.5 Ohm"],
        correctAnswer: "10 Ohm",
        explanation: "Resistors in series add linearly: $R_{eq} = 4 + 6 = 10\\ \\Omega$.",
      },
    },
  ]

  for (const tc of cases) {
    const transport: GeminiTransportFn = async () => ({
      status: 200,
      bodyText: JSON.stringify({
        candidates: [
          {
            finishReason: "STOP",
            content: { parts: [{ text: JSON.stringify([tc.payload]) }] },
          },
        ],
      }),
    })

    const out = await generateQuestionBatch({
      examName: "Roundtrip Assessment",
      subject: tc.subject,
      chapters: [String(tc.payload.chapter)],
      format: tc.format,
      count: 1,
      difficulty: String(tc.payload.difficulty),
      marks: Number(tc.payload.marks || 4),
      negativeMark: tc.format === "descriptive" ? 0 : 1,
      transportOverride: transport,
    })

    assert.equal(out.questions.length, 1, `Expected 1 valid ${tc.format} question`)
    const dbPayload = toExamQuestionPayload(out.questions[0])
    assert.equal(dbPayload.type, tc.expectedDbType)

    const rehydrated = normalizeStoredQuestion(dbPayload)
    assert.equal(rehydrated.questionFormat, tc.format)
    if (tc.format === "descriptive") {
      assert.equal(dbPayload.options, undefined)
      assert.equal((dbPayload.rubric as string[]).length, 3)
    }
  }

  // Verify academic verification stage drops flagged question when enabled
  let step = 0
  const verifierTransport: GeminiTransportFn = async () => {
    step++
    if (step === 1) {
      return {
        status: 200,
        bodyText: JSON.stringify({
          candidates: [
            {
              finishReason: "STOP",
              content: {
                parts: [
                  {
                    text: JSON.stringify([
                      {
                        questionText: "What is the pH of pure neutral water at 298 K?",
                        chapter: "Equilibrium",
                        difficulty: "easy",
                        options: ["0", "5", "7", "14"],
                        correctAnswer: "7",
                        explanation: "Pure water has $[H^+] = 10^{-7}$ M so pH = 7 at 298 K.",
                      },
                      {
                        questionText: "Flawed subtle chemistry item flagged by academic verifier",
                        chapter: "Equilibrium",
                        difficulty: "hard",
                        options: ["A1", "B1", "C1", "D1"],
                        correctAnswer: "A1",
                        explanation: "Subtle error in thermodynamic equilibrium premise.",
                      },
                    ]),
                  },
                ],
              },
            },
          ],
        }),
      }
    }
    return {
      status: 200,
      bodyText: JSON.stringify({
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [
                {
                  text: JSON.stringify([
                    { index: 0, isAcademicallyValid: true, isUnambiguous: true, computedAnswer: "7", issues: [] },
                    { index: 1, isAcademicallyValid: false, isUnambiguous: false, computedAnswer: "none", issues: ["Thermodynamic premise is inconsistent"] },
                  ]),
                },
              ],
            },
          },
        ],
      }),
    }
  }

  const verifiedOut = await generateQuestionBatch({
    examName: "Verifier Check",
    subject: "Chemistry",
    chapters: ["Equilibrium"],
    format: "mcq_single",
    count: 1,
    difficulty: "mixed",
    marks: 4,
    negativeMark: 1,
    verifyAcademically: true,
    maxRetriesForDeficit: 0,
    transportOverride: verifierTransport,
  })

  assert.equal(verifiedOut.questions.length, 1)
  assert.equal(verifiedOut.questions[0].correctAnswer, "7")
  assert.equal(verifiedOut.qualityReport.verifierRejectedCount, 1)
})

// ─── 10. Competitive Chemistry Visual/Reaction/Mechanism/Hybridization ────────

test("Chemistry prompt builder and validator support organic ring/mechanism SVGs, hybridization notation, and reject raw TeX in SVG", () => {
  const mhtPrompt = buildQuestionGenerationPrompt({
    examName: "MHT-CET Chemistry Mock",
    examTarget: "MHT_CET",
    subject: "Chemistry",
    grade: "12",
    chapters: ["Halogen Derivatives", "Alcohols, Phenols and Ethers"],
    format: "mcq_single",
    count: 10,
    difficulty: "balanced",
    difficultyCounts: { easy: 3, medium: 5, hard: 2 },
    marks: 1,
    negativeMark: 0,
  })
  assert.ok(mhtPrompt.systemInstruction.includes("MHT-CET"))
  assert.ok(mhtPrompt.systemInstruction.includes("Conc. H₂SO₄"))
  assert.ok(mhtPrompt.systemInstruction.includes("\\overset{(sp^2)}"))
  assert.ok(mhtPrompt.formatDirectives.includes("questionImage"))

  const advPrompt = buildQuestionGenerationPrompt({
    examName: "JEE Advanced Chemistry",
    examTarget: "JEE_ADVANCED",
    subject: "Organic Chemistry",
    grade: "11",
    chapters: ["Basic Principles of Organic Chemistry"],
    format: "mcq_multi",
    count: 5,
    difficulty: "hard",
    difficultyCounts: { easy: 0, medium: 0, hard: 5 },
    marks: 4,
    negativeMark: 2,
  })
  assert.ok(advPrompt.systemInstruction.includes("JEE Advanced Chemistry Focus"))
  assert.ok(advPrompt.systemInstruction.includes("homolysis vs heterolysis"))

  // Reject raw unrendered LaTeX $...$ inside SVG <text>
  const brokenSvgTex = `<svg viewBox="0 0 400 200"><polygon points="60,80 90,60 120,80 120,120 90,140 60,120" fill="none" stroke="#1e293b"/><line x1="140" y1="100" x2="220" y2="100" stroke="#1e293b"/><text x="150" y="90">$\\ce{Conc. H2SO4}$</text></svg>`
  const badTexCheck = validateAndSanitizeSvg(brokenSvgTex)
  assert.equal(badTexCheck.valid, false)

  // Accept valid textbook-style Chemistry ring + curved-arrow reaction SVG inside mcq_single
  const chemMechSvg = `<svg viewBox="0 0 520 340"><defs><marker id="arr" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto"><path d="M0,0 L8,3 L0,6 Z" fill="#1e293b"/></marker></defs><polygon points="60,70 85,55 110,70 110,100 85,115 60,100" fill="none" stroke="#1e293b" stroke-width="2"/><circle cx="85" cy="85" r="14" fill="none" stroke="#1e293b"/><text x="65" y="135">Benzene</text><text x="125" y="90">+ Conc. HNO₃</text><line x1="210" y1="85" x2="310" y2="85" stroke="#1e293b" stroke-width="2" marker-end="url(#arr)"/><text x="220" y="75">Conc. H₂SO₄</text><text x="242" y="103">333 K</text><polygon points="340,70 365,55 390,70 390,100 365,115 340,100" fill="none" stroke="#1e293b" stroke-width="2"/><text x="357" y="42">NO₂</text><text x="332" y="135">Nitrobenzene</text></svg>`
  const chemMcq = validateAndCanonicalizeQuestion(
    {
      questionText: "Identify the reaction type shown in the benzene nitration scheme below.",
      questionImage: chemMechSvg,
      chapter: "Hydrocarbons",
      difficulty: "medium",
      options: [
        "Electrophilic aromatic substitution",
        "Nucleophilic substitution",
        "Free radical addition",
        "Elimination reaction",
      ],
      correctAnswer: "Electrophilic aromatic substitution",
      explanation: "Conc. HNO₃ + Conc. H₂SO₄ generates nitronium ion NO₂⁺ which attacks the benzene ring via electrophilic aromatic substitution.",
    },
    { expectedFormat: "mcq_single", subject: "Chemistry", defaultMarks: 4 }
  )
  assert.equal(chemMcq.valid, true)
  assert.ok(chemMcq.question?.questionImage?.includes("xmlns=\"http://www.w3.org/2000/svg\""))

  // Distinct Chemistry SVG figures with similar generic stems must NOT be flagged as duplicate
  const otherChemSvg = `<svg viewBox="0 0 520 340"><line x1="40" y1="90" x2="180" y2="90" stroke="#1e293b"/><path d="M90,90 Q110,60 130,90" fill="none" stroke="#1e293b"/><rect x="200" y="70" width="80" height="40" fill="none" stroke="#1e293b"/><text x="50" y="75">CH₃O–OCH₃ Homolysis → Free radicals</text></svg>`
  const dedup = new QuestionDeduplicator([
    {
      id: "chem1",
      questionText: "Identify the incorrect curved arrow cleavage shown below.",
      questionImage: chemMechSvg,
      options: ["(a)", "(b)", "(c)", "(d)"],
    },
  ])
  const checkOther = dedup.check({
    id: "chem2",
    questionText: "Identify the incorrect curved arrow cleavage shown below.",
    questionImage: otherChemSvg,
    options: ["(a)", "(b)", "(c)", "(d)"],
  })
  assert.equal(checkOther.isDuplicate, false)

  // Verify ESM KaTeX + mhchem registers \ce macro without katex-error red output
  const renderedThiosulfate = katex.renderToString("\\ce{Na2S2O3}", {
    throwOnError: false,
    strict: "ignore",
    trust: true,
  })
  assert.ok(!renderedThiosulfate.includes("katex-error"), "KaTeX must recognize \\ce without red error span")
  assert.ok(renderedThiosulfate.includes("Na") && renderedThiosulfate.includes("S") && renderedThiosulfate.includes("O"))

  const renderedReaction = katex.renderToString(
    "\\ce{CH3CH2I + KOH(aq) ->[\\Delta] CH3CH2OH + KI}",
    { throwOnError: false, strict: "ignore", trust: true }
  )
  assert.ok(!renderedReaction.includes("katex-error"), "KaTeX must render \\ce arrow reactions cleanly")
})

test("normalizeMathContent wraps bare Physics LaTeX options/prose without corrupting plain text", () => {
  const physicsOptions = [
    "2.5 \\mu\\text{F}",
    "5.0 \\mu\\text{F}",
    "f_0/2",
    "f_0",
    "2f_0",
    "0.123 \\text{\\AA}",
    "1.227 \\text{\\AA}",
    "10^{-4} \\text{ T}",
    "2 \\times 10^{-5} \\text{ T}",
    "-1.386 \\times 10^5\\text{ J}",
    "2 \\Omega",
    "9 \\Omega",
    "3 \\epsilon_0 A / d",
    "n\\lambda",
    "(2n+1)\\frac{\\lambda}{2}",
    "(2n-1)\\frac{\\lambda}{2}",
  ]

  for (const raw of physicsOptions) {
    assert.equal(isBareStandaloneMath(raw), true, `Expected standalone math detection for: ${raw}`)
    const normalized = normalizeMathContent(raw)
    assert.ok(normalized.startsWith("$") && normalized.endsWith("$"), `Must wrap ${raw} in $...$`)
    const html = katex.renderToString(normalized.slice(1, -1), {
      throwOnError: true,
      strict: "ignore",
      trust: true,
    })
    assert.ok(!html.includes("katex-error"), `KaTeX failed for ${raw}`)
  }

  // Mixed prose with bare Physics LaTeX must wrap only math tokens and keep English intact
  const mixedProse =
    "If resonance frequency is f_0/2 and path difference is (2n+1)\\frac{\\lambda}{2} at B = 2 \\times 10^{-5} \\text{ T}, find C."
  const normalizedProse = normalizeMathContent(mixedProse)
  assert.ok(normalizedProse.includes("$f_0/2$"))
  assert.ok(normalizedProse.includes("$(2n+1)\\frac{\\lambda}{2}$"))
  assert.ok(normalizedProse.includes("$2 \\times 10^{-5} \\text{ T}$"))
  assert.ok(normalizedProse.startsWith("If resonance frequency is "))

  // Plain options, code snake_case identifiers, and URLs must NOT be wrapped as math
  for (const plain of [
    "40 days",
    "0.16 N-m",
    "2.99 cm",
    "2.21 pC",
    "expected_output",
    "https://example.com/path_name",
  ]) {
    assert.equal(isBareStandaloneMath(plain), false, `Must NOT treat plain text as math: ${plain}`)
    assert.equal(normalizeMathContent(plain), plain)
  }
})

test("computePublicExamCapacity enforces institute maxStudents seat limit cleanly", () => {
  assert.deepEqual(computePublicExamCapacity(10, 0), {
    maxStudents: 10,
    usedSeats: 0,
    remainingSeats: 10,
    limitReached: false,
  })
  assert.deepEqual(computePublicExamCapacity(10, 9), {
    maxStudents: 10,
    usedSeats: 9,
    remainingSeats: 1,
    limitReached: false,
  })
  assert.deepEqual(computePublicExamCapacity(10, 10), {
    maxStudents: 10,
    usedSeats: 10,
    remainingSeats: 0,
    limitReached: true,
  })
  assert.deepEqual(computePublicExamCapacity(10, 14), {
    maxStudents: 10,
    usedSeats: 14,
    remainingSeats: 0,
    limitReached: true,
  })
  assert.deepEqual(computePublicExamCapacity(0, 0), {
    maxStudents: 0,
    usedSeats: 0,
    remainingSeats: 0,
    limitReached: true,
  })
})

test("attemptHelpers prevent answer wipes, resolve _id/id answers, and preserve public portal URL", () => {
  const savedOnServer = [
    { questionId: "q1", sectionType: "mcq", answer: "A" },
    { questionId: "q2", sectionType: "mcq", answer: "B" },
  ]

  // Stale empty client payload must NEVER erase persisted DB answers
  const preservedOnEmpty = mergeAttemptAnswers(savedOnServer, [])
  assert.deepEqual(preservedOnEmpty, savedOnServer)

  // Auto-submit with stale empty entry must keep DB answer intact while merging new answers
  const mergedAutoSubmit = mergeAttemptAnswers(
    savedOnServer,
    [
      { questionId: "q1", sectionType: "mcq", answer: "" },
      { questionId: "q3", sectionType: "mcq", answer: "C" },
    ],
    { preserveNonEmptyOnEmptyIncoming: true }
  )
  assert.equal(mergedAutoSubmit.find((a) => a.questionId === "q1")?.answer, "A")
  assert.equal(mergedAutoSubmit.find((a) => a.questionId === "q2")?.answer, "B")
  assert.equal(mergedAutoSubmit.find((a) => a.questionId === "q3")?.answer, "C")

  // Explicit user clear (non-autoSubmit) updates that question while keeping others
  const explicitClear = mergeAttemptAnswers(
    savedOnServer,
    [{ questionId: "q1", sectionType: "mcq", answer: "" }],
    { preserveNonEmptyOnEmptyIncoming: false }
  )
  assert.equal(explicitClear.find((a) => a.questionId === "q1")?.answer, "")
  assert.equal(explicitClear.find((a) => a.questionId === "q2")?.answer, "B")

  // Answer lookup works with either MongoDB _id or string id
  assert.equal(findAnswerForQuestion(savedOnServer, { id: "q2" })?.answer, "B")
  assert.equal(findAnswerForQuestion(savedOnServer, { _id: "q1" })?.answer, "A")

  // Public exam portal redirect URL preservation
  assert.equal(getExamPortalUrl("674a123", true), "/exam/674a123?access=public")
  assert.equal(getExamPortalUrl("674a123", false), "/exam/674a123")

  // Analytics display score preserves backend-stored organization score when client recalculation misses marks
  assert.equal(
    resolveAnalyticsDisplayScore({
      showResults: true,
      attemptScore: 18,
      calculatedScore: 0,
      isGraded: true,
    }),
    18
  )
  assert.equal(
    resolveAnalyticsDisplayScore({
      showResults: true,
      attemptScore: 12,
      calculatedScore: 16,
      isGraded: true,
      hasManualGrades: true,
    }),
    12
  )
  assert.equal(
    resolveAnalyticsDisplayScore({
      showResults: true,
      attemptScore: 0,
      calculatedScore: 15,
      isGraded: true,
    }),
    15
  )

  // Format concatenated instruction paragraph into clean bullet items and suppress duplicate description
  const legacyParagraph =
    "Read all questions carefully before answering. Ensure you have completed all required questions before finishing the exam. Face Detection: Sit alone in a well-lit, quiet place with your face clearly visible. Tab-Switch Prevention: Do not switch tabs or open other applications during the exam."
  const splitInstructions = formatExamInstructions([legacyParagraph])
  assert.ok(splitInstructions.length >= 4)
  assert.ok(splitInstructions.some((i) => i.startsWith("Face Detection:")))
  assert.ok(splitInstructions.some((i) => i.startsWith("Tab-Switch Prevention:")))
  assert.equal(getCleanExamDescription(legacyParagraph, splitInstructions), null)
  assert.equal(getCleanExamDescription("   \n  ", splitInstructions), null)
  assert.equal(
    getCleanExamDescription("  Full syllabus mock exam based on MHT-CET 2026 pattern.\nIncludes solutions.  ", splitInstructions),
    "Full syllabus mock exam based on MHT-CET 2026 pattern.\nIncludes solutions."
  )
})

test("applyAnswerWithAutoClearReview automatically clears Mark for Review when a substantive answer is given", () => {
  // Unanswered question marked for review -> answering clears review automatically
  const markedEmpty = [
    { questionId: "q1", sectionType: "mcq", answer: "", isMarkedForReview: true },
    { questionId: "q2", sectionType: "descriptive", answer: "", isMarkedForReview: true },
  ]
  const answeredMcq = applyAnswerWithAutoClearReview(markedEmpty, {
    questionId: "q1",
    sectionType: "mcq",
    answer: "B",
  })
  assert.equal(answeredMcq.clearedReview, true)
  assert.deepEqual(answeredMcq.answers[0], {
    questionId: "q1",
    sectionType: "mcq",
    answer: "B",
    isMarkedForReview: false,
  })
  // Sibling marked questions stay marked
  assert.equal(answeredMcq.answers[1]?.isMarkedForReview, true)

  // Fill-in-the-blanks / multi-choice array answers also clear Mark for Review once non-empty
  const withBlanksMarked = [
    { questionId: "q3", sectionType: "fillblanks", answer: ["", ""], isMarkedForReview: true },
  ]
  const answeredBlank = applyAnswerWithAutoClearReview(withBlanksMarked, {
    questionId: "q3",
    sectionType: "fillblanks",
    answer: ["Newton", ""],
  })
  assert.equal(answeredBlank.clearedReview, true)
  assert.equal(answeredBlank.answers[0]?.isMarkedForReview, false)

  // Whitespace-only or cleared answer ("", []) must NOT silently strip Mark for Review
  const clearedToEmpty = applyAnswerWithAutoClearReview(markedEmpty, {
    questionId: "q2",
    sectionType: "descriptive",
    answer: "   ",
  })
  assert.equal(clearedToEmpty.clearedReview, false)
  assert.equal(clearedToEmpty.answers[1]?.isMarkedForReview, true)

  // Already-answered question marked for review clears review when user re-answers/changes option
  const answeredThenMarked = [
    { questionId: "q4", sectionType: "mcq", answer: "A", isMarkedForReview: true },
  ]
  const changedAnswer = applyAnswerWithAutoClearReview(answeredThenMarked, {
    questionId: "q4",
    sectionType: "mcq",
    answer: "C",
  })
  assert.equal(changedAnswer.clearedReview, true)
  assert.equal(changedAnswer.answers[0]?.answer, "C")
  assert.equal(changedAnswer.answers[0]?.isMarkedForReview, false)

  // Coding language switch preserves Mark for Review until student edits or submits actual code
  const markedCoding = [
    { questionId: "q5", sectionType: "coding", answer: "", isMarkedForReview: true },
  ]
  const switchedTemplate = applyAnswerWithAutoClearReview(
    markedCoding,
    { questionId: "q5", sectionType: "coding", answer: "def solve():\n    pass" },
    { preserveReviewIfMarked: true }
  )
  assert.equal(switchedTemplate.clearedReview, false)
  assert.equal(switchedTemplate.answers[0]?.isMarkedForReview, true)

  const submittedCoding = applyAnswerWithAutoClearReview(switchedTemplate.answers, {
    questionId: "q5",
    sectionType: "coding",
    answer: "print(42)",
    totalPassed: 3,
    totalCases: 3,
  } as any)
  assert.equal(submittedCoding.clearedReview, true)
  assert.equal(submittedCoding.answers[0]?.isMarkedForReview, false)
  assert.equal((submittedCoding.answers[0] as any)?.totalPassed, 3)
})

test("supportAutoReply returns default Support Desk opening message and throttles rapid duplicate follow-ups", () => {
  const expectedOpening =
    "Thank you for contacting Progrentures Support Desk!\n" +
    "We have received your message. Our team will review and connect with you shortly. Kindly wait while our support team gets back to you.\n" +
    "Thank you for your patience!"
  assert.equal(DEFAULT_SUPPORT_OPENING_MESSAGE, expectedOpening)

  const quotaMsg = buildSupportAutoReplyMessage({
    instituteName: "Apex Academy",
    category: "quota_increase",
    subject: "Increase exam quota",
    message: "Please increase student seats from 10 to 50.",
  })
  assert.equal(quotaMsg, expectedOpening)

  const generalMsg = buildSupportAutoReplyMessage({
    instituteName: "Spark Coaching",
    category: "general",
    subject: "Support question",
    message: "Need assistance with setup.",
  })
  assert.equal(generalMsg, expectedOpening)

  const customMsg = buildSupportAutoReplyMessage({
    instituteName: "Nova Academy",
    subject: "Urgent Billing",
    customMessage: "Hi {institute}, admin received {subject}.",
  })
  assert.equal(customMsg, "Hi Nova Academy, admin received Urgent Billing.")

  const now = 1_700_000_000_000
  assert.equal(shouldSendFollowUpAutoReply([], now), true)
  assert.equal(
    shouldSendFollowUpAutoReply([{ isAutoReply: true, createdAt: new Date(now - 10_000) }], now, 60_000),
    false
  )
  assert.equal(
    shouldSendFollowUpAutoReply([{ isAutoReply: true, createdAt: new Date(now - 90_000) }], now, 60_000),
    true
  )
})

test("entranceAutoGenerator plans multi-subject auto tests, resolves chapters, rotates batches, and validates subtopics", () => {
  // Divisible auto split between MCQ and Diagram
  const phyRows = buildAutoSubjectTypes("Physics", 25, 100, 4)
  assert.equal(phyRows.reduce((s, r) => s + r.count, 0), 25)
  assert.equal(phyRows.reduce((s, r) => s + r.count * r.marks, 0), 100)
  assert.ok(phyRows.some((r) => r.formatId === "mcq"))
  assert.ok(phyRows.some((r) => r.formatId === "diagram"))

  // Non-divisible total marks remain exact without mismatch
  const oddRows = buildAutoSubjectTypes("Mathematics", 10, 15, 2)
  assert.equal(oddRows.reduce((s, r) => s + r.count, 0), 10)
  assert.equal(oddRows.reduce((s, r) => s + r.count * r.marks, 0), 15)

  // Auto-resolve chapters across multiple selected subjects while respecting manual picks on one subject
  const autoChapters = resolveAutoChaptersForSubjects({
    exam: "NEET",
    grade: "12",
    subjects: ["Physics", "Biology"],
    existingSelectedChapters: ["Electrostatics (Class 12)"],
  })
  assert.ok(autoChapters.perSubjectChapters.Physics.length === 1)
  assert.equal(autoChapters.perSubjectChapters.Physics[0], "Electrostatics (Class 12)")
  assert.equal(autoChapters.perSubjectChapters.Biology.length, 15)
  assert.ok(autoChapters.selectedChapters.includes("Electrostatics (Class 12)"))

  // Chapter rotation produces distinct slices across batches
  const chList = ["Ch1", "Ch2", "Ch3", "Ch4", "Ch5", "Ch6", "Ch7", "Ch8"]
  const slice0 = sliceChaptersForBatch(chList, 0, 3)
  const slice1 = sliceChaptersForBatch(chList, 1, 3)
  assert.equal(slice0.length, 3)
  assert.notDeepEqual(slice0, slice1)

  // Round-robin interleaving across subjects
  const interleaved = interleaveSubjectBatches([
    { subject: "Physics", id: "p1" },
    { subject: "Physics", id: "p2" },
    { subject: "Chemistry", id: "c1" },
    { subject: "Biology", id: "b1" },
  ])
  assert.deepEqual(interleaved.map((x) => x.id), ["p1", "c1", "b1", "p2"])

  // End-to-end multi-subject entrance plan in auto mode
  const batches = buildEntranceGenerationBatches({
    exam: "MHT_CET",
    grade: "both",
    subjects: ["Physics", "Chemistry"],
    subjectDist: {
      Physics: { questions: 10, marksPerQuestion: 1, marks: 10 },
      Chemistry: { questions: 10, marksPerQuestion: 1, marks: 10 },
    },
    subjectTypeDist: {},
    generationMode: "auto",
    selectedChapters: [],
    hasTopicsOrPdf: false,
    class11Weightage: 20,
    negativeMarkingEnabled: false,
    negativeMarkPenalty: 0,
    difficulty: "balanced",
    defaultMarksPerQuestion: 1,
    resolveClassDistributionFn: resolveClassDistribution,
  })
  assert.equal(batches.reduce((s, b) => s + b.count, 0), 20)
  assert.equal(batches.filter((b) => b.subject === "Physics").reduce((s, b) => s + b.count, 0), 10)
  assert.equal(batches.filter((b) => b.subject === "Chemistry").reduce((s, b) => s + b.count, 0), 10)
  assert.ok(batches.every((b) => b.chapters.length > 0))
  assert.notEqual(batches[0].subject, batches[1].subject)

  const largerBatches = buildEntranceGenerationBatches({
    exam: "MHT_CET",
    grade: "12",
    subjects: ["Physics"],
    subjectDist: {
      Physics: { questions: 16, marksPerQuestion: 1, marks: 16 },
    },
    subjectTypeDist: {
      Physics: [{ rowId: "Physics_mcq", formatId: "mcq", count: 16, marks: 1 }],
    },
    generationMode: "manual",
    selectedChapters: [],
    hasTopicsOrPdf: false,
    class11Weightage: 0,
    negativeMarkingEnabled: false,
    negativeMarkPenalty: 0,
    difficulty: "balanced",
    defaultMarksPerQuestion: 1,
    resolveClassDistributionFn: ({ totalQuestions }) => ({
      class11Count: 0,
      class12Count: totalQuestions,
    }),
  })
  assert.equal(largerBatches.length, 2)
  assert.equal(largerBatches.reduce((sum, batch) => sum + batch.count, 0), 16)

  // Validator accepts official subtopic of allowed chapter while still blocking out-of-syllabus chapters
  const subtopicMatch = validateAndCanonicalizeQuestion(
    {
      questionText: "Find the threshold wavelength for photoemission from sodium if work function is 2.3 eV.",
      options: ["540 nm", "420 nm", "310 nm", "680 nm"],
      correctAnswer: "540 nm",
      chapter: "Photoelectric Effect",
      explanation: "Using $\\lambda_0 = \\frac{hc}{\\phi} \\approx 540\\text{ nm}$.",
    },
    {
      expectedFormat: "mcq_single",
      subject: "Physics",
      allowedChapters: ["Dual Nature of Radiation and Matter"],
      allowedSubtopics: ["Photoelectric effect & Einstein equation", "de Broglie wavelength"],
      strictSyllabusCheck: true,
    }
  )
  assert.equal(subtopicMatch.valid, true)

  const stillOut = validateAndCanonicalizeQuestion(
    {
      questionText: "Find focal length of equiconvex lens of refractive index 1.5 and radius 20 cm.",
      options: ["20 cm", "10 cm", "30 cm", "40 cm"],
      correctAnswer: "20 cm",
      chapter: "Ray Optics",
      explanation: "Lens maker formula gives $f = 20\\text{ cm}$.",
    },
    {
      expectedFormat: "mcq_single",
      subject: "Physics",
      allowedChapters: ["Dual Nature of Radiation and Matter"],
      allowedSubtopics: ["Photoelectric effect & Einstein equation"],
      strictSyllabusCheck: true,
    }
  )
  assert.equal(stillOut.valid, false)
})

// ─── 13. Fast Exam Launch Cache & Mobile Proctoring Camera Session Helpers ───

test("examLaunchCache sanitizes answer keys, merges institute fallback, and preserves StrictMode reads", () => {
  const sanitized = sanitizeExamForTake({
    _id: "exam123",
    title: "Mock Test",
    settings: {
      showResults: true,
      competitiveGenerator: { secretPrompt: "hidden" },
    },
    sections: [
      {
        name: "Physics",
        questions: [
          {
            _id: "q1",
            type: "coding",
            questionText: "Speed of light?",
            options: ["3e8", "3e6"],
            correctAnswer: "3e8",
            explanation: "Known constant",
            modelAnswer: "3e8",
            rubric: ["exact value"],
            testCases: [
              { input: "1", expectedOutput: "2", hidden: false },
              { input: "2", expectedOutput: "3", hidden: true },
            ],
          },
        ],
      },
    ],
  })

  assert.equal("competitiveGenerator" in (sanitized.settings || {}), false)
  assert.equal("correctAnswer" in sanitized.sections[0].questions[0], false)
  assert.deepEqual(
    sanitized.sections[0].questions[0].testCases.map((testCase: { hidden?: boolean }) => testCase.hidden),
    [false]
  )
  assert.equal("explanation" in sanitized.sections[0].questions[0], false)
  assert.equal("modelAnswer" in sanitized.sections[0].questions[0], false)
  assert.equal("rubric" in sanitized.sections[0].questions[0], false)
  assert.equal(sanitized.sections[0].questions[0].questionText, "Speed of light?")

  const merged = mergeExamInstituteFallback(
    { _id: "exam123", institute: { name: "Apex", themeColor: "#111111" } as { name: string; themeColor: string; logo?: string | null } },
    { name: "Apex Fallback", logo: "data:image/png;base64,ABC", themeColor: "#222222" }
  )
  assert.equal(merged.institute.logo, "data:image/png;base64,ABC")
  assert.equal(merged.institute.themeColor, "#111111")

  saveExamLaunchPayload("exam123", "attempt456", {
    exam: merged,
    attempt: { _id: "attempt456", status: "in-progress" },
    showResults: true,
  })

  const firstRead = readExamLaunchPayload("exam123", "attempt456")
  const secondRead = readExamLaunchPayload("exam123", "attempt456")
  assert.ok(firstRead)
  assert.ok(secondRead)
  assert.equal(secondRead?.attempt?._id, "attempt456")
  assert.equal(secondRead?.exam?.institute?.logo, "data:image/png;base64,ABC")
})

test("proctoringSession reuses live camera tracks, guards getUserMedia timeouts, and releases cleanly", async () => {
  let stoppedCount = 0
  let closedCount = 0
  const fakeStream = {
    getVideoTracks: () => [{ readyState: "live", stop: () => { stoppedCount++ } }],
    getTracks: () => [{ readyState: "live", stop: () => { stoppedCount++ } }],
  } as unknown as MediaStream

  assert.equal(isLiveVideoStream(fakeStream), true)
  assert.equal(isLiveVideoStream(null), false)
  assert.ok(getFaceDetectionCdnUrl("test.wasm").endsWith("/@mediapipe/face_detection/test.wasm"))

  const session = createProctoringSessionHandle()
  session.stream = fakeStream
  session.detector = {
    close: () => {
      closedCount++
    },
  }
  releaseProctoringSession(session)
  assert.equal(stoppedCount, 1)
  assert.equal(closedCount, 1)
  assert.equal(session.stream, null)
  assert.equal(session.detector, null)

  // OverconstrainedError automatically falls back to generic camera constraints
  let callIndex = 0
  const fallbackStream = await acquireCameraStreamWithTimeout({
    getUserMedia: async () => {
      callIndex++
      if (callIndex === 1) {
        throw Object.assign(new Error("Constraints unsupported"), { name: "OverconstrainedError" })
      }
      return fakeStream
    },
    primaryConstraints: { video: { facingMode: "user" }, audio: false },
    fallbackConstraints: { video: true, audio: false },
    timeoutMs: 500,
  })
  assert.equal(callIndex, 2)
  assert.equal(fallbackStream, fakeStream)

  // Timed-out getUserMedia stops any late-arriving tracks cleanly so mobile camera LED never stays locked
  let lateTrackStopped = false
  let resolveLateStream: ((s: MediaStream) => void) | null = null
  const latePromise = new Promise<MediaStream>((resolve) => {
    resolveLateStream = resolve
  })

  await assert.rejects(
    acquireCameraStreamWithTimeout({
      getUserMedia: () => latePromise,
      primaryConstraints: { video: true, audio: false },
      timeoutMs: 25,
    }),
    (err: any) => err?.name === "TimeoutError"
  )

  resolveLateStream!({
    getTracks: () => [
      {
        stop: () => {
          lateTrackStopped = true
        },
      },
    ],
  } as unknown as MediaStream)
  await new Promise((r) => setTimeout(r, 15))
  assert.equal(lateTrackStopped, true)
})

// ─── 14. Real-Time Support Socket Helpers & Room Isolation ────────────────────

test("supportSocketShared enforces admin/institute identity isolation, serialization, and upsert merges", () => {
  const superAdmin = resolveSupportIdentityFromSession({
    id: "u1",
    name: "Root Admin",
    email: "admin@test.com",
    role: "super_admin",
  })
  assert.ok(superAdmin)
  assert.equal(superAdmin.isSuperAdmin, true)
  assert.equal(superAdmin.isInstitute, false)

  const instituteUser = resolveSupportIdentityFromSession({
    id: "u2",
    name: "Inst User",
    email: "inst@test.com",
    role: "institute",
    instituteId: "inst-42",
    instituteName: "Apex Academy",
    instituteCode: "APX",
  })
  assert.ok(instituteUser)
  assert.equal(instituteUser.isSuperAdmin, false)
  assert.equal(instituteUser.isInstitute, true)
  assert.equal(getInstituteSupportRoom("inst-42"), "support:institute:inst-42")

  // Student sessions must never access support socket rooms
  assert.equal(resolveSupportIdentityFromSession({ id: "s1", role: "student" }), null)

  const serialized = serializeSupportQueryForSocket({
    _id: "q1",
    instituteId: { _id: "inst-42", name: "Apex Academy", code: "APX", city: "Pune", phone: "9999999999" },
    subject: "Quota Increase",
    message: "Please raise limit",
    status: "pending",
    isReadByAdmin: false,
    isReadByInstitute: true,
    replies: [{ _id: "r1", senderRole: "admin", senderName: "Bot", message: "Received", isRead: false, isAutoReply: true }],
    createdAt: "2026-11-29T10:00:00.000Z",
  })

  assert.equal(serialized.instituteId, "inst-42")
  assert.equal(serialized.instituteCity, "Pune")
  assert.equal(serialized.replies.length, 1)
  assert.equal(serialized.replies[0].isAutoReply, true)

  // Upserting preserves existing contact fields when patch lacks city/email
  const updatedList = upsertSupportQueryList(
    [serialized],
    {
      ...serialized,
      instituteCity: "",
      contactPhone: "",
      status: "replied",
      isReadByAdmin: true,
      isReadByInstitute: false,
    }
  )
  assert.equal(updatedList.length, 1)
  assert.equal(updatedList[0].status, "replied")
  assert.equal(updatedList[0].instituteCity, "Pune")
  assert.equal(countUnreadQueriesForViewer(updatedList, true), 0)
  assert.equal(countUnreadQueriesForViewer(updatedList, false), 1)
})

test("supportSocketServer emits created and updated events to both admin and target institute rooms", () => {
  const emitted: Array<{ room: string; event: string; payload: any }> = []
  setSupportSocketServer({
    to: (room: string) => ({
      emit: (event: string, payload: unknown) => {
        emitted.push({ room, event, payload })
      },
    }),
    emit: () => {},
  })

  try {
    emitSupportQueryCreated({
      query: {
        _id: "q99",
        instituteId: "inst-77",
        instituteName: "Bright Minds",
        subject: "Help",
        message: "Test",
        status: "pending",
        isReadByAdmin: false,
        isReadByInstitute: false,
        replies: [],
        createdAt: "2026-11-29T10:00:00.000Z",
      },
      autoReplied: true,
    })

    emitSupportQueryUpdated({
      query: {
        _id: "q99",
        instituteId: "inst-77",
        instituteName: "Bright Minds",
        subject: "Help",
        message: "Test",
        status: "replied",
        isReadByAdmin: true,
        isReadByInstitute: false,
        replies: [{ senderRole: "admin", senderName: "Admin", message: "Fixed", isRead: false, isAutoReply: false }],
        createdAt: "2026-11-29T10:00:00.000Z",
      },
      action: "reply",
      senderRole: "admin",
      autoReplied: false,
    })

    assert.equal(emitted.length, 4)
    assert.deepEqual(
      emitted.map((e) => `${e.room}:${e.event}`),
      [
        `${SUPPORT_ADMIN_ROOM}:support:query-created`,
        `support:institute:inst-77:support:query-created`,
        `${SUPPORT_ADMIN_ROOM}:support:query-updated`,
        `support:institute:inst-77:support:query-updated`,
      ]
    )
    assert.equal(emitted[2].payload.action, "reply")
  } finally {
    setSupportSocketServer(null)
  }
})

test("antiScreenshot classifies OS capture, print, save, and devtools shortcuts while ignoring normal typing", async () => {
  assert.equal(classifyCaptureShortcut({ key: "PrintScreen" }), "screenshot-key")
  assert.equal(classifyCaptureShortcut({ key: "", code: "PrintScreen" }), "screenshot-key")
  assert.equal(classifyCaptureShortcut({ keyCode: 44 }), "screenshot-key")
  assert.equal(classifyCaptureShortcut({ key: "s", metaKey: true, shiftKey: true }), "screenshot-key")
  assert.equal(classifyCaptureShortcut({ key: "4", metaKey: true, shiftKey: true }), "screenshot-key")
  assert.equal(classifyCaptureShortcut({ key: "5", metaKey: true, shiftKey: true }), "screenshot-key")
  assert.equal(classifyCaptureShortcut({ key: "p", ctrlKey: true }), "print")
  assert.equal(classifyCaptureShortcut({ key: "s", ctrlKey: true }), "save-page")
  assert.equal(classifyCaptureShortcut({ key: "F12" }), "devtools")
  assert.equal(classifyCaptureShortcut({ key: "I", ctrlKey: true, shiftKey: true }), "devtools")
  assert.equal(classifyCaptureShortcut({ key: "u", ctrlKey: true }), "devtools")

  // Regular answer typing & coding shortcuts must NOT trigger false capture blocks
  assert.equal(classifyCaptureShortcut({ key: "s" }), null)
  assert.equal(classifyCaptureShortcut({ key: "S", shiftKey: true }), null)
  assert.equal(classifyCaptureShortcut({ key: "Enter" }), null)
  assert.equal(classifyCaptureShortcut({ key: "c", ctrlKey: true }), null)

  let written = ""
  const wiped = await wipeClipboardOnCapture({
    writeText: async (text) => {
      written = text
    },
  })
  assert.equal(wiped, true)
  assert.ok(written.toLowerCase().includes("disabled"))
  assert.equal(await wipeClipboardOnCapture(null), false)

  // Strike dedup: 1 Win+Shift+S followed by window.blur/tab-switch 150ms (or 4s) later counts as ONLY 1 warning
  assert.equal(
    shouldCountProctoringStrike({
      type: "screenshot-attempt",
      nowMs: 10_000,
      lastPunitiveAtMs: 0,
      lastScreenshotAtMs: 0,
    }),
    true
  )
  assert.equal(
    shouldCountProctoringStrike({
      type: "tab-switch",
      nowMs: 10_150,
      lastPunitiveAtMs: 10_000,
      lastScreenshotAtMs: 10_000,
    }),
    false
  )
  assert.equal(
    shouldCountProctoringStrike({
      type: "tab-switch",
      nowMs: 14_000,
      lastPunitiveAtMs: 10_000,
      lastScreenshotAtMs: 10_000,
    }),
    false
  )
  // Cross-type burst (tab-switch + no-face within global cooldown) counts as ONLY 1 warning
  assert.equal(
    shouldCountProctoringStrike({
      type: "no-face",
      nowMs: 21_500,
      lastPunitiveAtMs: 20_000,
      lastScreenshotAtMs: 0,
    }),
    false
  )
  // Separate real action after cooldown counts as next warning (1 -> 2 -> 3)
  assert.equal(
    shouldCountProctoringStrike({
      type: "screenshot-attempt",
      nowMs: 14_000,
      lastPunitiveAtMs: 10_000,
      lastScreenshotAtMs: 10_000,
    }),
    true
  )
  // Mobile multi-touch screenshot gesture: 1-2 fingers allowed (tap/scroll/pinch), 3+ blocked
  assert.equal(isMultiTouchCaptureGesture(0), false)
  assert.equal(isMultiTouchCaptureGesture(1), false)
  assert.equal(isMultiTouchCaptureGesture(2), false)
  assert.equal(isMultiTouchCaptureGesture(3), true)
  assert.equal(isMultiTouchCaptureGesture(4), true)
})

// ─── 15. Class 11 & 12 Entrance Curriculum Index Integrity ────────────────────

test("curriculumData contains all 126 Class 11 & 12 chapters with unique IDs/names and exact exam mappings", () => {
  assert.equal(CHAPTERS_DATABASE.length, 126)

  const uniqueIds = new Set(CHAPTERS_DATABASE.map((c) => c.id))
  const uniqueNames = new Set(CHAPTERS_DATABASE.map((c) => c.name))
  assert.equal(uniqueIds.size, 126, "Every chapter ID must be unique")
  assert.equal(uniqueNames.size, 126, "Every chapter name must be unique for unambiguous selection")

  // Class 11 exact counts (PCM: 18 + 14 + 16 = 48; PCB: 14 + 16 + 16 = 46)
  const math11 = getChapters("MHT_CET", "11", "Mathematics")
  assert.equal(math11.length, 18)
  assert.equal(math11.filter((c) => c.part === "Part 1").length, 9)
  assert.equal(math11.filter((c) => c.part === "Part 2").length, 9)
  assert.equal(getChapters("MHT_CET", "11", "Physics").length, 14)
  assert.equal(getChapters("MHT_CET", "11", "Chemistry").length, 16)
  assert.equal(getChapters("MHT_CET", "11", "Biology").length, 0)
  assert.equal(getChapters("MHT_CET_PCB", "11", "Physics").length, 14)
  assert.equal(getChapters("MHT_CET_PCB", "11", "Chemistry").length, 16)
  assert.equal(getChapters("MHT_CET_PCB", "11", "Biology").length, 16)
  assert.equal(getChapters("MHT_CET_PCB", "11", "Mathematics").length, 0)

  // Class 12 exact counts (PCM: 15 + 16 + 16 = 47; PCB: 16 + 16 + 15 = 47)
  const math12 = getChapters("MHT_CET", "12", "Mathematics")
  assert.equal(math12.length, 15)
  assert.equal(math12.filter((c) => c.part === "M1").length, 7)
  assert.equal(math12.filter((c) => c.part === "M2").length, 8)
  assert.equal(getChapters("MHT_CET", "12", "Physics").length, 16)
  assert.equal(getChapters("MHT_CET", "12", "Chemistry").length, 16)
  assert.equal(getChapters("MHT_CET", "12", "Biology").length, 0)
  assert.equal(getChapters("MHT_CET_PCB", "12", "Physics").length, 16)
  assert.equal(getChapters("MHT_CET_PCB", "12", "Chemistry").length, 16)
  assert.equal(getChapters("MHT_CET_PCB", "12", "Biology").length, 15)
  assert.equal(getChapters("MHT_CET_PCB", "12", "Mathematics").length, 0)

  // Cross-exam availability checks
  assert.equal(getChapters("NEET", "both", "Physics").length, 30)
  assert.equal(getChapters("NEET", "both", "Chemistry").length, 32)
  assert.equal(getChapters("NEET", "both", "Biology").length, 31)
  assert.equal(getChapters("NEET", "both", "Mathematics").length, 0)
  assert.equal(getChapters("JEE_MAIN", "both", "Mathematics").length, 33)
  assert.equal(getChapters("JEE_MAIN", "both", "Biology").length, 0)
  assert.equal(getChapters("CBSE_BOARD", "both").length, 126)
})

// ─── 16. Coding Studio Starter Normalization & LeetCode Formatting ────────────

test("codingProblem normalizes C++/Python language keys, strips markdown ## clutter, and parses LeetCode blocks", () => {
  assert.equal(normalizeCodingLangKey("C++"), "cpp")
  assert.equal(normalizeCodingLangKey("Python 3"), "python")
  assert.equal(normalizeCodingLangKey("JavaScript"), "javascript")

  const map = normalizeTemplateMap({
    Python: "class Solution:\n    def solve(self, s):\n        pass",
    "C++": "class Solution { public: bool solve(string s) { return true; } };",
  })
  assert.ok(map.python)
  assert.ok(map.cpp)
  assert.ok(getTemplateForLanguage(map, undefined, "C++").includes("bool solve(string s)"))
  assert.ok(getTemplateForLanguage(map, undefined, "Python 3").includes("def solve(self, s)"))

  const messyMarkdown = [
    "## Problem Statement",
    "",
    "### Valid Palindrome",
    "",
    "Given a string `s`, return **true** if it is a palindrome.",
    "",
    "### Examples",
    "**Example 1:**",
    "Input: \"racecar\"",
    "Output: true",
    "",
    "### Constraints:",
    "- `1 <= s.length <= 10^5`",
  ].join("\n")

  const cleaned = cleanCodingProblemText(messyMarkdown, {
    stripTrailingExamples: true,
    stripTrailingConstraints: true,
    title: "Valid Palindrome",
  })
  assert.equal(cleaned.includes("##"), false)
  assert.equal(cleaned.includes("###"), false)
  assert.ok(cleaned.startsWith("Valid Palindrome"))
  assert.ok(cleaned.includes("Given a string `s`, return **true** if it is a palindrome."))
  assert.equal(cleaned.includes("Constraints"), false)

  const blocks = parseLeetCodeProblemBlocks(messyMarkdown)
  assert.equal(blocks[0]?.type, "title")
  assert.ok(blocks.some((b) => b.type === "paragraph"))
  assert.ok(blocks.some((b) => b.type === "example"))
  assert.ok(blocks.some((b) => b.type === "bullets"))
})

// ─── 17. Coding MCQ (Predict the Output) Pipeline & Evaluation ────────────────

test("coding_mcq normalizes, validates codeSnippet/options, avoids false dedup across snippets, and grades deterministically", async () => {
  assert.equal(normalizeFormatInput("coding_mcq"), "coding_mcq")
  assert.equal(normalizeFormatInput("predict_output"), "coding_mcq")
  assert.equal(normalizeFormatInput("mcq", { codeSnippet: "print(2 ** 3)" }), "coding_mcq")

  // Missing codeSnippet should fail strict validation
  const missingCodeRes = validateAndCanonicalizeQuestion({
    questionFormat: "coding_mcq",
    questionText: "What will be the output of this snippet?",
    options: ["4", "6", "8", "16"],
    correctAnswer: "8",
    explanation: "2 raised to the power 3 evaluates to 8.",
  })
  assert.equal(missingCodeRes.valid, false)
  assert.ok(missingCodeRes.errors.some((e) => e.toLowerCase().includes("codesnippet")))

  // Valid Coding MCQ including literal $ in JS/Bash output option passes without false LaTeX errors
  const validCodeRes = validateAndCanonicalizeQuestion({
    questionFormat: "coding_mcq",
    codeLanguage: "javascript",
    codeSnippet: "```javascript\nconst price = 25;\nconsole.log(`$${price}`);\n```",
    questionText: "What will be printed to the console?",
    options: ["$25", "${price}", "25$", "ReferenceError"],
    correctAnswer: "$25",
    marks: 2,
    negativeMark: 0.5,
    explanation: "Template literal interpolates price=25 after the literal $ sign, printing $25.",
  })
  assert.equal(validCodeRes.valid, true)
  assert.equal(validCodeRes.question?.type, "mcq")
  assert.equal(validCodeRes.question?.questionFormat, "coding_mcq")
  assert.equal(validCodeRes.question?.codeLanguage, "javascript")
  assert.equal(validCodeRes.question?.codeSnippet, "const price = 25;\nconsole.log(`$${price}`);")

  const payload = toExamQuestionPayload(validCodeRes.question!)
  assert.equal(payload.type, "mcq")
  assert.equal(payload.questionFormat, "coding_mcq")
  assert.equal(payload.codeLanguage, "javascript")
  assert.equal(payload.codeSnippet, "const price = 25;\nconsole.log(`$${price}`);")

  // Same stem "What will be the output of the following Python code?" with different snippets MUST NOT collide
  const dedup = new QuestionDeduplicator([
    {
      id: "c1",
      questionText: "What will be the output of the following Python code?",
      codeSnippet: "x = [1, 2]\nprint(x * 2)",
      options: ["[1, 2, 1, 2]", "[2, 4]", "TypeError", "[1, 2, 2]"],
    },
  ])
  const distinctCheck = dedup.check({
    id: "c2",
    questionText: "What will be the output of the following Python code?",
    codeSnippet: "def f(a=[]):\n  a.append(1)\n  return a\nprint(f(), f())",
    options: ["[1] [1]", "[1] [1, 1]", "[1, 1] [1, 1]", "Error"],
  })
  assert.equal(distinctCheck.isDuplicate, false)

  const sameCodeCheck = dedup.check({
    id: "c3",
    questionText: "Predict the output:",
    codeSnippet: "x = [1, 2]\n  print(x * 2)",
    options: ["[1, 2, 1, 2]", "[2, 4]", "TypeError", "[1, 2, 2]"],
  })
  assert.equal(sameCodeCheck.isDuplicate, true)

  // Evaluation check (correct + negative marking)
  const correctEval = evaluateObjectiveAnswer(payload as any, "A")
  assert.equal(correctEval.isCorrect, true)
  assert.equal(correctEval.earnedMarks, 2)

  const wrongEval = evaluateObjectiveAnswer(payload as any, "B", { negativeMarking: true })
  assert.equal(wrongEval.isCorrect, false)
  assert.equal(wrongEval.earnedMarks, -0.5)

  // Orchestrator batch generation preserves coding_mcq metadata cleanly
  const mockTransport: GeminiTransportFn = async () => ({
    status: 200,
    bodyText: JSON.stringify({
      candidates: [
        {
          finishReason: "STOP",
          content: {
            parts: [
              {
                text: JSON.stringify([
                  {
                    questionFormat: "coding_mcq",
                    codeLanguage: "python",
                    codeSnippet: "nums = [10, 20, 30]\nprint(nums[-2])",
                    questionText: "What will be the output of the following Python code?",
                    chapter: "Python Indexing",
                    topic: "Negative Indexing",
                    learningObjective: "Trace negative list indexing in Python",
                    difficulty: "easy",
                    marks: 1,
                    negativeMark: 0,
                    options: ["10", "20", "30", "IndexError"],
                    correctAnswer: "20",
                    explanation: "nums[-1] is 30 and nums[-2] accesses the second-to-last element, which is 20.",
                  },
                ]),
              },
            ],
          },
        },
      ],
    }),
  })

  const batch = await generateQuestionBatch({
    examName: "CS Coding Quiz",
    subject: "Computer Science",
    chapters: ["Python Indexing"],
    format: "coding_mcq",
    count: 1,
    difficulty: "easy",
    marks: 1,
    negativeMark: 0,
    transportOverride: mockTransport,
  })
  assert.equal(batch.questions.length, 1)
  assert.equal(batch.questions[0].questionFormat, "coding_mcq")
  assert.equal(batch.questions[0].codeLanguage, "python")
  assert.equal(batch.questions[0].codeSnippet, "nums = [10, 20, 30]\nprint(nums[-2])")

  // Coding Output Based Question language helpers + strict prompt language directive + coding storage normalization
  assert.ok(CODING_OUTPUT_LANGUAGES.some((l) => l.value === "cpp" && l.label === "C++"))
  assert.equal(normalizeCodingOutputLanguage("C++"), "cpp")
  assert.equal(normalizeCodingOutputLanguage("py"), "python")
  assert.equal(getCodingOutputLanguageLabel("cpp"), "C++")
  assert.equal(getCodingOutputLanguageLabel("java"), "Java")

  const cppPrompt = buildQuestionGenerationPrompt({
    examName: "CS Assessment",
    subject: "C++ Programming",
    chapters: ["Pointers"],
    format: "coding_mcq",
    codeLanguage: "cpp",
    count: 2,
    difficulty: "medium",
    difficultyCounts: { easy: 0, medium: 2, hard: 0 },
    marks: 3,
    negativeMark: 0,
  })
  assert.ok(cppPrompt.formatDirectives.includes("C++"))
  assert.ok(cppPrompt.formatDirectives.includes('"codeLanguage": "cpp"'))
  assert.ok(cppPrompt.taskPrompt.includes("Target Programming Language: C++"))

  // Missing codeLanguage in AI output falls back cleanly to requested codeLanguage
  const missingLangTransport: GeminiTransportFn = async () => ({
    status: 200,
    bodyText: JSON.stringify({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify([
                  {
                    questionFormat: "coding_mcq",
                    codeSnippet: "int x = 5;\nSystem.out.println(++x);",
                    questionText: "What will be printed when this Java code runs?",
                    chapter: "Operators",
                    topic: "Pre-increment",
                    difficulty: "easy",
                    options: ["5", "6", "4", "Compile Error"],
                    correctAnswer: "6",
                    explanation: "Pre-increment increments x before System.out.println prints 6.",
                  },
                ]),
              },
            ],
          },
        },
      ],
    }),
  })
  const javaBatch = await generateQuestionBatch({
    examName: "Java OOP Quiz",
    subject: "Object Oriented Programming",
    chapters: ["Operators"],
    format: "coding_mcq",
    codeLanguage: "java",
    count: 1,
    difficulty: "easy",
    marks: 2,
    negativeMark: 0,
    transportOverride: missingLangTransport,
  })
  assert.equal(javaBatch.questions.length, 1)
  assert.equal(javaBatch.questions[0].codeLanguage, "java")

  // Coding Studio payload normalization converts legacy isHidden -> hidden & normalizes template keys
  const storedCoding = toExamQuestionPayload(
    normalizeStoredQuestion(
      {
        type: "coding",
        questionText: "Reverse an array in-place.",
        marks: 15,
        languages: ["C++", "Python"],
        codeTemplates: { "C++": "class Solution { public: void solve() {} };" },
        driverCode: { "C++": "int main() { return 0; }" },
        testCases: [{ input: "[1,2,3]", expectedOutput: "[3,2,1]", isHidden: true }],
        constraints: ["1 <= n <= 10^4"],
      },
      0
    )
  )
  assert.equal(storedCoding.type, "coding")
  assert.equal((storedCoding.codeTemplates as Record<string, string>)?.cpp, "class Solution { public: void solve() {} };")
  assert.deepEqual(storedCoding.testCases, [{ input: "[1,2,3]", expectedOutput: "[3,2,1]", hidden: true }])
})

test("resultExportHelpers filters, sorts by rank/name/date, computes summary metrics, and sanitizes PDF titles", () => {
  const sampleRows = [
    {
      _id: "r1",
      examId: "e1",
      examTitle: "Physics Unit Test",
      examSubject: "Physics",
      studentName: "Rohan Verma",
      studentEmail: "rohan@example.com",
      rollNumber: "102",
      score: 36,
      maxScore: 40,
      percentage: 90,
      passed: true,
      isGraded: true,
      submittedAt: "2026-12-01T10:00:00.000Z",
    },
    {
      _id: "r2",
      examId: "e1",
      examTitle: "Physics Unit Test",
      examSubject: "Physics",
      studentName: "Aarav Sharma",
      studentEmail: "aarav@example.com",
      rollNumber: "101",
      score: 12,
      maxScore: 40,
      percentage: 30,
      passed: false,
      isGraded: false,
      submittedAt: "2026-12-01T11:00:00.000Z",
    },
    {
      _id: "r3",
      examId: "e2",
      examTitle: "Chemistry Quiz",
      examSubject: "Chemistry",
      studentName: "Meera Nair",
      studentEmail: "meera@example.com",
      rollNumber: "103",
      score: 32,
      maxScore: 40,
      percentage: 80,
      passed: true,
      isGraded: true,
      submittedAt: "2026-12-01T09:00:00.000Z",
    },
  ]

  const physicsOnly = filterResultsByQuery(sampleRows, "physics")
  assert.equal(physicsOnly.length, 2)

  const byScore = sortResultsForExport(sampleRows, "score_desc")
  assert.deepEqual(byScore.map((r) => r._id), ["r1", "r3", "r2"])

  const byName = sortResultsForExport(sampleRows, "name_asc")
  assert.deepEqual(byName.map((r) => r._id), ["r2", "r3", "r1"])

  const byLatest = sortResultsForExport(sampleRows, "latest")
  assert.deepEqual(byLatest.map((r) => r._id), ["r2", "r1", "r3"])

  const summary = computeResultExportSummary(sampleRows)
  assert.deepEqual(summary, {
    totalStudents: 3,
    passedCount: 2,
    failedCount: 1,
    gradedCount: 2,
    pendingCount: 1,
    passRate: 67,
    averagePercentage: 67,
    highestPercentage: 90,
    lowestPercentage: 30,
  })

  assert.equal(
    buildResultPdfDocumentTitle("Apex Academy", "NEET Mock: Phase 1/2"),
    "Apex Academy - NEET Mock- Phase 1-2 - Results"
  )
})

test("callGeminiJson fast-fails over on HTTP 404 model unavailability and AbortError timeouts", async () => {
  const modelsTried: string[] = []
  const transport404: GeminiTransportFn = async ({ model }) => {
    modelsTried.push(model)
    if (modelsTried.length === 1) {
      return { status: 404, bodyText: '{"error":{"message":"Model not found"}}' }
    }
    return {
      status: 200,
      bodyText: JSON.stringify({
        candidates: [
          {
            finishReason: "STOP",
            content: { parts: [{ text: JSON.stringify({ ok: true }) }] },
          },
        ],
      }),
    }
  }

  const res404 = await callGeminiJson<{ ok: boolean }>(
    {
      userPrompt: "Test 404 fast failover",
      preferredModel: "gemini-unavailable-preview",
      maxAttemptsPerKeyModel: 2,
    },
    transport404
  )
  assert.equal(res404.data.ok, true)
  // 404 immediately skipped remaining keys/retries for the unavailable model
  assert.equal(modelsTried[0], "gemini-unavailable-preview")
  assert.notEqual(modelsTried[1], "gemini-unavailable-preview")
  assert.equal(res404.meta.attempts, 2)

  // Timeout AbortError breaks retry loop immediately without repeating on the same stalled attempt
  let timeoutCalls = 0
  const transportTimeout: GeminiTransportFn = async () => {
    timeoutCalls++
    if (timeoutCalls === 1) {
      const err = new Error("The operation was aborted")
      err.name = "AbortError"
      throw err
    }
    return {
      status: 200,
      bodyText: JSON.stringify({
        candidates: [
          {
            finishReason: "STOP",
            content: { parts: [{ text: JSON.stringify({ recovered: true }) }] },
          },
        ],
      }),
    }
  }

  const resTimeout = await callGeminiJson<{ recovered: boolean }>(
    {
      userPrompt: "Test AbortError fast failover",
      maxAttemptsPerKeyModel: 3,
      timeoutMs: 1000,
    },
    transportTimeout
  )
  assert.equal(resTimeout.data.recovered, true)
  assert.equal(resTimeout.meta.attempts, 2)

  // HTTP 503 high demand immediately switches to fallback model without retrying the same overloaded model
  const modelsTried503: string[] = []
  const transport503: GeminiTransportFn = async ({ model }) => {
    modelsTried503.push(model)
    if (modelsTried503.length === 1) {
      return {
        status: 503,
        bodyText: '{"error":{"code":503,"message":"This model is currently experiencing high demand."}}',
      }
    }
    return {
      status: 200,
      bodyText: JSON.stringify({
        candidates: [
          {
            finishReason: "STOP",
            content: { parts: [{ text: JSON.stringify({ fastFallback: true }) }] },
          },
        ],
      }),
    }
  }

  const res503 = await callGeminiJson<{ fastFallback: boolean }>(
    {
      userPrompt: "Test 503 fast model failover",
      preferredModel: "gemini-3.1-flash-lite",
      maxAttemptsPerKeyModel: 2,
    },
    transport503
  )
  assert.equal(res503.data.fastFallback, true)
  assert.equal(modelsTried503[0], "gemini-3.1-flash-lite")
  assert.notEqual(modelsTried503[1], "gemini-3.1-flash-lite")
  assert.equal(res503.meta.attempts, 2)
})

test("fastThinking applies minimal reasoning config and strips unsupported thinkingConfig on 400", async () => {
  const seenConfigs: Array<{ model: string; thinkingConfig: unknown }> = []
  let calls = 0
  const transportThinking: GeminiTransportFn = async ({ model, payload }) => {
    calls++
    const genCfg = (payload.generationConfig || {}) as Record<string, unknown>
    seenConfigs.push({ model, thinkingConfig: genCfg.thinkingConfig })
    if (calls === 1) {
      return {
        status: 400,
        bodyText: '{"error":{"code":400,"message":"Unknown name \\"thinkingConfig\\": Cannot find field."}}',
      }
    }
    return {
      status: 200,
      bodyText: JSON.stringify({
        candidates: [
          {
            finishReason: "STOP",
            content: { parts: [{ text: JSON.stringify({ ok: true }) }] },
          },
        ],
      }),
    }
  }

  const res = await callGeminiJson<{ ok: boolean }>(
    {
      userPrompt: "Test thinking config strip fallback",
      preferredModel: "gemini-3.5-flash-lite",
      fastThinking: true,
      maxAttemptsPerKeyModel: 1,
    },
    transportThinking
  )
  assert.equal(res.data.ok, true)
  assert.deepEqual(seenConfigs[0].thinkingConfig, { thinkingLevel: "minimal", includeThoughts: false })
  assert.equal(seenConfigs[1].thinkingConfig, undefined)
})

test("orchestrator buffers larger primary passes to prevent tail deficit retries", async () => {
  const promptRequestedCounts: number[] = []
  let apiCalls = 0
  const bufferTransport: GeminiTransportFn = async ({ payload }) => {
    apiCalls++
    const promptText = String((payload as any)?.contents?.[0]?.parts?.[0]?.text || "")
    const m = promptText.match(/Generate EXACTLY (\d+)/)
    promptRequestedCounts.push(m ? Number(m[1]) : 0)
    // Return 6 items where 1 is broken so exact target=5 completes on pass 1 with 0 deficit retries!
    const items = [
      {
        questionText: "A ball is dropped from rest from a cliff of height 45 m. Taking g = 10 m/s^2, find its speed just before hitting the ground.",
        chapter: "Kinematics",
        difficulty: "easy",
        marks: 4,
        negativeMark: 1,
        options: ["20 m/s", "30 m/s", "40 m/s", "45 m/s"],
        correctAnswer: "30 m/s",
        explanation: "Using $v^2 = u^2 + 2gh$ with $u=0$, $v = \\sqrt{2 \\times 10 \\times 45} = 30\\text{ m/s}$.",
      },
      {
        questionText: "A projectile is launched at 30 degrees above horizontal with speed 20 m/s. Find the maximum height attained (g = 10 m/s^2).",
        chapter: "Kinematics",
        difficulty: "medium",
        marks: 4,
        negativeMark: 1,
        options: ["5 m", "10 m", "15 m", "20 m"],
        correctAnswer: "5 m",
        explanation: "Maximum height $H = \\frac{u^2 \\sin^2\\theta}{2g} = \\frac{400 \\times 0.25}{20} = 5\\text{ m}$.",
      },
      {
        questionText: "A cyclist travels north for 3 km and then east for 4 km. What is the magnitude of net displacement?",
        chapter: "Kinematics",
        difficulty: "medium",
        marks: 4,
        negativeMark: 1,
        options: ["1 km", "5 km", "7 km", "12 km"],
        correctAnswer: "5 km",
        explanation: "By Pythagoras theorem, displacement is $\\sqrt{3^2 + 4^2} = 5\\text{ km}$.",
      },
      {
        questionText: "Two trains move on parallel tracks in opposite directions at 54 km/h and 36 km/h. What is their relative speed?",
        chapter: "Kinematics",
        difficulty: "medium",
        marks: 4,
        negativeMark: 1,
        options: ["5 m/s", "15 m/s", "25 m/s", "30 m/s"],
        correctAnswer: "25 m/s",
        explanation: "Opposite speeds add: $54 + 36 = 90\\text{ km/h} = 25\\text{ m/s}$.",
      },
      {
        questionText: "A particle's position varies as x(t) = 3t^2 - 6t + 4 meters. At what instant does its velocity become zero?",
        chapter: "Kinematics",
        difficulty: "hard",
        marks: 4,
        negativeMark: 1,
        options: ["0.5 s", "1 s", "2 s", "3 s"],
        correctAnswer: "1 s",
        explanation: "Velocity $v = dx/dt = 6t - 6 = 0 \\implies t = 1\\text{ s}$.",
      },
      {
        questionText: "Broken item to simulate single validation drop",
        chapter: "Kinematics",
        difficulty: "medium",
        marks: 4,
        negativeMark: 1,
        options: ["1", "2", "3", "4"],
        correctAnswer: "99",
        explanation: "Broken.",
      },
    ]
    return {
      status: 200,
      bodyText: JSON.stringify({
        candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(items) }] } }],
      }),
    }
  }

  const out = await generateQuestionBatch({
    examName: "NEET",
    subject: "Physics",
    grade: "11",
    chapters: ["Kinematics"],
    format: "mcq_single",
    count: 5,
    difficulty: "mixed",
    marks: 4,
    negativeMark: 1,
    maxRetriesForDeficit: 1,
    transportOverride: bufferTransport,
  })
  assert.deepEqual(promptRequestedCounts, [6])
  assert.equal(apiCalls, 1)
  assert.equal(out.questions.length, 5)
  assert.equal(out.qualityReport.retriesExecuted, 0)
})

test("callGeminiJson hedges stalled small requests across keys and aborts slower branch", async () => {
  const prevPrimary = process.env.GEMINI_API_KEY
  const prevK1 = process.env.GEMINI_API_KEY_1
  const prevK2 = process.env.GEMINI_API_KEY_2
  const prevKeys = process.env.GEMINI_API_KEYS
  process.env.GEMINI_API_KEY = "AIzaTestHedgePrimaryKey12345"
  process.env.GEMINI_API_KEY_1 = "AIzaTestHedgeSecondaryKey67890"
  delete process.env.GEMINI_API_KEY_2
  delete process.env.GEMINI_API_KEYS

  let firstAborted = false
  let callIndex = 0
  const seenKeys: string[] = []
  try {
    const hedgedTransport: GeminiTransportFn = async ({ apiKey, signal }) => {
      seenKeys.push(apiKey)
      callIndex++
      if (callIndex === 1) {
        return await new Promise<{ status: number; bodyText: string }>((_, reject) => {
          signal?.addEventListener(
            "abort",
            () => {
              firstAborted = true
              reject(Object.assign(new Error("Aborted"), { name: "AbortError" }))
            },
            { once: true }
          )
        })
      }
      return {
        status: 200,
        bodyText: JSON.stringify({
          candidates: [
            {
              finishReason: "STOP",
              content: { parts: [{ text: JSON.stringify({ ok: true, winnerKey: "hedge" }) }] },
            },
          ],
        }),
      }
    }

    const res = await callGeminiJson<{ ok: boolean; winnerKey: string }>(
      {
        userPrompt: "Hedged tail probe",
        hedgeDelayMs: 25,
        timeoutMs: 2000,
      },
      hedgedTransport
    )

    assert.equal(res.data.ok, true)
    assert.equal(res.data.winnerKey, "hedge")
    assert.equal(seenKeys.length, 2)
    assert.notEqual(seenKeys[0], seenKeys[1])
    assert.equal(firstAborted, true)
  } finally {
    if (prevPrimary === undefined) delete process.env.GEMINI_API_KEY
    else process.env.GEMINI_API_KEY = prevPrimary
    if (prevK1 === undefined) delete process.env.GEMINI_API_KEY_1
    else process.env.GEMINI_API_KEY_1 = prevK1
    if (prevK2 === undefined) delete process.env.GEMINI_API_KEY_2
    else process.env.GEMINI_API_KEY_2 = prevK2
    if (prevKeys === undefined) delete process.env.GEMINI_API_KEYS
    else process.env.GEMINI_API_KEYS = prevKeys
  }
})

test("orchestrator over-fetches small tail batches even when fast partial return disables server retry", async () => {
  const promptCounts: number[] = []
  const transport: GeminiTransportFn = async ({ payload }) => {
    const promptText = String((payload as any)?.contents?.[0]?.parts?.[0]?.text || "")
    const m = promptText.match(/Generate EXACTLY (\d+)/)
    promptCounts.push(m ? Number(m[1]) : 0)
    const items = [
      {
        questionText: "What is the SI unit of luminous intensity?",
        chapter: "Units and Measurements",
        difficulty: "easy",
        options: ["Candela", "Lumen", "Lux", "Watt"],
        correctAnswer: "Candela",
        explanation: "Candela (cd) is the SI base unit of luminous intensity.",
      },
      {
        questionText: "Broken tail item to verify +2 over-fetch buffer absorbs drops",
        chapter: "Units and Measurements",
        difficulty: "medium",
        options: ["1", "2", "3", "4"],
        correctAnswer: "99",
        explanation: "Broken.",
      },
      {
        questionText: "Which physical quantity is dimensionless among these choices?",
        chapter: "Units and Measurements",
        difficulty: "medium",
        options: ["Strain", "Stress", "Pressure", "Impulse"],
        correctAnswer: "Strain",
        explanation: "Strain is ratio of change in dimension to original dimension.",
      },
    ]
    return {
      status: 200,
      bodyText: JSON.stringify({
        candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(items) }] } }],
      }),
    }
  }

  const out = await generateQuestionBatch({
    examName: "NEET",
    subject: "Physics",
    grade: "11",
    chapters: ["Units and Measurements"],
    format: "mcq_single",
    count: 2,
    difficulty: "mixed",
    marks: 4,
    negativeMark: 1,
    maxRetriesForDeficit: 0,
    transportOverride: transport,
  })

  assert.deepEqual(promptCounts, [4])
  assert.equal(out.questions.length, 2)
  assert.equal(out.qualityReport.retriesExecuted, 0)
})

test("buildEntranceGenerationBatches absorbs 1-question tails and schedules diagrams early", () => {
  const batches = buildEntranceGenerationBatches({
    exam: "MHT_CET",
    grade: "12",
    subjects: ["Physics"],
    subjectDist: {
      Physics: { questions: 29, marksPerQuestion: 1, marks: 29 },
    },
    subjectTypeDist: {
      Physics: [
        { rowId: "Physics_mcq", formatId: "mcq", count: 25, marks: 1 },
        { rowId: "Physics_diag", formatId: "diagram", count: 4, marks: 1 },
      ],
    },
    generationMode: "manual",
    selectedChapters: [],
    hasTopicsOrPdf: false,
    class11Weightage: 0,
    negativeMarkingEnabled: false,
    negativeMarkPenalty: 0,
    difficulty: "balanced",
    defaultMarksPerQuestion: 1,
    resolveClassDistributionFn: ({ totalQuestions }) => ({
      class11Count: 0,
      class12Count: totalQuestions,
    }),
  })

  // Diagrams front-loaded cleanly in balanced 2+2 chunks, and 25 MCQs absorbed as 12+13 (no 1-Q orphan tail)
  assert.equal(batches.reduce((sum, b) => sum + b.count, 0), 29)
  assert.equal(batches[0].formatId, "diagram")
  assert.deepEqual(
    batches.filter((b) => b.formatId === "diagram").map((b) => b.count),
    [2, 2]
  )
  assert.deepEqual(
    batches.filter((b) => b.formatId === "mcq").map((b) => b.count),
    [12, 13]
  )
})

test("codingRunner attaches typing-safe drivers even without stored driverCode and matches multi-format outputs", () => {
  // Python attaches typing + __future__ prelude and robust driver even if driverCode is omitted
  const pyFull = assembleFullCode(
    "class Solution:\n    def solve(self, nums: List[int]) -> int:\n        return sum(nums)",
    "",
    "python"
  )
  assert.ok(pyFull.includes("from __future__ import annotations"))
  assert.ok(pyFull.includes("from typing import Any, Dict, List"))
  assert.ok(pyFull.includes("if __name__ == '__main__':"))

  // Java driver keeps valid escaped regex (no illegal escape char) and works when driverCode is omitted
  const javaFull = assembleFullCode(
    "public class Solution {\n    public int[] solve(int[] nums, int target) { return new int[]{0, 1}; }\n}",
    "",
    "java"
  )
  assert.ok(javaFull.includes('inner.split("\\\\],\\\\s*\\\\[")'))
  assert.ok(javaFull.includes("class Solution"))
  assert.ok(javaFull.includes("public class Main"))

  // C++ strips accidental duplicate `class Solution` declarations from AI drivers
  const cppFull = assembleFullCode(
    "class Solution { public: int solve(int n) { return n * 2; } };",
    "class Solution {\npublic:\n    int solve(int n);\n};\nint main() { return 0; }",
    "cpp"
  )
  assert.equal((cppFull.match(/\bclass\s+Solution\b/g) || []).length, 1)
  assert.ok(cppFull.includes("int main()"))

  // Output comparator tolerates quoted/unquoted strings, Python/JSON booleans, spacing, floats, and arrays
  assert.equal(codingOutputsMatch("[0, 1]\n", "[0,1]"), true)
  assert.equal(codingOutputsMatch('"olleh"\n', "olleh"), true)
  assert.equal(codingOutputsMatch("True\n", "true"), true)
  assert.equal(codingOutputsMatch("1\n", "true"), true)
  assert.equal(codingOutputsMatch("['a', 'b']\n", '["a","b"]'), true)
  assert.equal(codingOutputsMatch("3.0\n", "3"), true)
  assert.equal(codingOutputsMatch("1 2 3\n", "[1,2,3]"), true)
  assert.equal(codingOutputsMatch("42\n", "99"), false)
})

test("codingRunner supports problem-specific entrypoint names across JavaScript, C++, Go, and Rust", () => {
  const javascriptCode = `class Solution {
  twoSum(nums, target) {
    for (let i = 0; i < nums.length; i++) {
      for (let j = i + 1; j < nums.length; j++) {
        if (nums[i] + nums[j] === target) return [i, j];
      }
    }
    return [];
  }
}`
  const javascriptProgram = assembleFullCode(javascriptCode, "", "javascript")
  const javascriptOutput = execFileSync(process.execPath, ["-e", javascriptProgram], {
    input: "[2,7,11,15]\n9\n",
    encoding: "utf8",
  })
  assert.equal(codingOutputsMatch(javascriptOutput, "[0,1]"), true)

  const cppProgram = assembleFullCode(
    "class Solution { public: int twoSum(int target) { return target; } };",
    "int main() { Solution sol; vector<int> nums{2,7}; auto result = sol.solve(nums, 9); }",
    "cpp"
  )
  assert.ok(cppProgram.includes("sol.twoSum(nums, 9)"))
  assert.ok(cppProgram.includes("#include <vector>"))
  assert.ok(cppProgram.includes("using namespace std;"))

  const cppTwoSumProgram = assembleFullCode(
    `class Solution {
public:
    vector<int> twoSum(vector<int>& nums, int target) {
        for (int i = 0; i < nums.size(); i++) {
            for (int j = i + 1; j < nums.size(); j++) {
                if (nums[i] + nums[j] == target) return {i, j};
            }
        }
        return {};
    }
};`,
    "",
    "cpp"
  )
  assert.ok(cppTwoSumProgram.includes("solution.twoSum(nums, target)"))
  assert.ok(cppTwoSumProgram.includes("std::istringstream input(firstLine)"))
  assert.ok(cppTwoSumProgram.includes("std::cout << result[i]"))
  assert.ok(cppTwoSumProgram.includes("#include <sstream>"))

  const goProgram = assembleFullCode(
    "package main\ntype Solution struct{}\nfunc (s *Solution) TwoSum(nums []int, target int) []int { return nil }",
    "package main\nimport \"fmt\"\nfunc main() { sol := Solution{}; fmt.Println(sol.Solve([]int{2,7}, 9)) }",
    "go"
  )
  assert.ok(goProgram.includes("sol.TwoSum([]int{2,7}, 9)"))

  const rustProgram = assembleFullCode(
    "struct Solution;\nimpl Solution { pub fn two_sum(nums: Vec<i32>, target: i32) -> Vec<i32> { vec![] } }",
    "fn main() { println!(\"{:?}\", Solution::solve(vec![2,7], 9)); }",
    "rust"
  )
  assert.ok(rustProgram.includes("Solution::two_sum(vec![2,7], 9)"))
})

test("executeCodingTests uses the selected Judge0 language and omits hidden cases in visible runs", async () => {
  const originalFetch = globalThis.fetch
  let submittedLanguageId = 0
  let submissions = 0
  globalThis.fetch = (async (input, init) => {
    if (init?.method === "POST") {
      const requestBody = JSON.parse(String(init.body))
      submittedLanguageId = requestBody.language_id
      submissions++
      return new Response(JSON.stringify({ token: "test-token" }), { status: 201 })
    }

    return new Response(
      JSON.stringify({
        stdout: Buffer.from("42\n").toString("base64"),
        status: { id: 3, description: "Accepted" },
      }),
      { status: 200 }
    )
  }) as typeof fetch

  try {
    const results = await executeCodingTests({
      code: "int main() { return 0; }",
      language: "C++",
      visibleOnly: true,
      testCases: [
        { input: "1", expectedOutput: "42", hidden: false },
        { input: "2", expectedOutput: "0", hidden: true },
      ],
    })

    assert.equal(submittedLanguageId, 54)
    assert.equal(submissions, 1)
    assert.deepEqual(results.map((result) => result.caseIndex), [0])
    assert.equal(results[0].passed, true)
    assert.equal(results[0].expectedOutput, "42")
  } finally {
    globalThis.fetch = originalFetch
  }
})

test("cross-subject guard, strict chapter boundaries, and subtopic sharding prevent repeats and leaks", () => {
  // 1. Biology question inside Physics batch -> REJECTED
  const bioInPhysics = validateAndCanonicalizeQuestion(
    {
      questionText: "In the nephron, which segment reabsorbs the majority of electrolytes and glucose?",
      options: ["Proximal convoluted tubule", "Henle's loop", "Distal tubule", "Collecting duct"],
      correctAnswer: "Proximal convoluted tubule",
      chapter: "Units and Measurements",
      explanation: "Active reabsorption occurs predominantly in the PCT.",
    },
    { expectedFormat: "mcq_single", subject: "Physics", defaultMarks: 4 }
  )
  assert.equal(bioInPhysics.valid, false)

  // 2. Explicit wrong subject on raw question -> REJECTED
  const wrongExplicitSubj = validateAndCanonicalizeQuestion(
    {
      subject: "Physics",
      questionText: "Find the derivative of $\\sin(2x)$ with respect to $x$.",
      options: ["$2\\cos(2x)$", "$\\cos(2x)$", "$-2\\cos(2x)$", "$\\sin(2x)$"],
      correctAnswer: "$2\\cos(2x)$",
      chapter: "Differentiation",
      explanation: "Chain rule gives $2\\cos(2x)$.",
    },
    { expectedFormat: "mcq_single", subject: "Mathematics", defaultMarks: 4 }
  )
  assert.equal(wrongExplicitSubj.valid, false)

  // 3. Generic-word chapter bleed ("Wave Optics" when only "Ray Optics" selected) -> REJECTED
  const genericBleed = validateAndCanonicalizeQuestion(
    {
      questionText: "Find angular fringe width in a diffraction setup with wavelength 600 nm.",
      options: ["0.1 deg", "0.2 deg", "0.3 deg", "0.4 deg"],
      correctAnswer: "0.1 deg",
      chapter: "Wave Optics",
      explanation: "Using diffraction width relation.",
    },
    {
      expectedFormat: "mcq_single",
      subject: "Physics",
      allowedChapters: ["Optics"],
      strictSyllabusCheck: true,
    }
  )
  assert.equal(genericBleed.valid, false)

  // 4. Genuine Electrostatics question passes strict syllabus + subject check cleanly
  const cleanPhysics = validateAndCanonicalizeQuestion(
    {
      subject: "Physics",
      questionText: "Two point charges $+2\\,\\mu\\text{C}$ and $-2\\,\\mu\\text{C}$ are separated by $4\\text{ cm}$. Find electric dipole moment.",
      options: ["$8 \\times 10^{-8}\\text{ C m}$", "$4 \\times 10^{-8}\\text{ C m}$", "$2 \\times 10^{-8}\\text{ C m}$", "$16 \\times 10^{-8}\\text{ C m}$"],
      correctAnswer: "$8 \\times 10^{-8}\\text{ C m}$",
      chapter: "Electrostatics",
      explanation: "Electric dipole moment $p = q \\cdot d = 2 \\times 10^{-6} \\times 0.04 = 8 \\times 10^{-8}\\text{ C m}$.",
    },
    {
      expectedFormat: "mcq_single",
      subject: "Physics",
      allowedChapters: ["Electrostatics"],
      strictSyllabusCheck: true,
    }
  )
  assert.equal(cleanPhysics.valid, true)

  // 5. Multiple parallel chunks for one chapter receive sharded focusSubtopics & distinct batchIndex
  const batches = buildEntranceGenerationBatches({
    exam: "NEET",
    grade: "12",
    subjects: ["Physics"],
    subjectDist: { Physics: { questions: 30, marksPerQuestion: 4, marks: 120 } },
    subjectTypeDist: { Physics: [{ rowId: "p1", formatId: "mcq", count: 30, marks: 4 }] },
    generationMode: "manual",
    selectedChapters: ["Electrostatics"],
    hasTopicsOrPdf: false,
    class11Weightage: 0,
    negativeMarkingEnabled: true,
    negativeMarkPenalty: 1,
    difficulty: "mixed",
    defaultMarksPerQuestion: 4,
    resolveClassDistributionFn: () => ({ class11Count: 0, class12Count: 30 }),
  })
  assert.equal(batches.length, 3)
  assert.notDeepEqual(batches[0].focusSubtopics, batches[1].focusSubtopics)
  assert.equal(batches[0].batchIndex, 0)
  assert.equal(batches[1].batchIndex, 1)
})
