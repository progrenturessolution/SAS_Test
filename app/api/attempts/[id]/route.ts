import { NextResponse } from "next/server"
import connectDB from "@/lib/mongodb"
import { getSession } from "@/lib/auth"
import Attempt from "@/models/Attempt"
import Exam from "@/models/Exam"
import { IQuestion } from "@/models/Exam"
import { generateContentWithKeyRotation } from "@/lib/gemini"
import { evaluateObjectiveAnswer, isObjectiveFormat } from "@/lib/ai/questionEvaluation"
import { normalizeFormatInput } from "@/lib/ai/canonicalSchema"
import { findAnswerForQuestion, mergeAttemptAnswers } from "@/lib/attemptHelpers"
import { executeCodingTests } from "@/lib/codingRunner"

async function evaluateDescriptiveAnswerWithAI({
  questionText,
  modelAnswer,
  rubric,
  explanation,
  marks,
  studentAnswerText,
}: {
  questionText: string
  modelAnswer?: string
  rubric?: string[]
  explanation?: string
  marks: number
  studentAnswerText: string
}) {
  if (!studentAnswerText || studentAnswerText.trim().length === 0) {
    return {
      score: 0,
      maxScore: marks,
      verdict: "Unattempted",
      whyRight: "No answer provided.",
      whyWrong: "The response was left blank.",
      feedback: "Please attempt descriptive questions by explaining concepts, steps, and formulas in detail.",
    }
  }

  const prompt = `You are an expert academic examiner evaluating a student's answer to a descriptive exam question.

Question:
${questionText}

${modelAnswer ? `Model / Reference Answer:\n${modelAnswer}\n` : ""}
${rubric && rubric.length > 0 ? `Marking Rubric Breakdown:\n${rubric.map((r, i) => `${i + 1}. ${r}`).join("\n")}\n` : ""}${explanation ? `Expected Key Points:\n${explanation}\n` : ""}
Maximum Marks: ${marks}

Student's Written Answer:
"""
${studentAnswerText}
"""

Evaluate the student's answer objectively:
1. "score": Award marks between 0 and ${marks} (can be fractional like 2.5, 3.5, etc., but within 0 to ${marks}).
2. "verdict": "Correct" (if scored >= 85% of max marks), "Partially Correct" (if scored > 0 and < 85%), or "Incorrect" (if scored 0 or almost entirely wrong).
3. "whyRight": Clearly describe what specific concepts, formulas, keywords, steps, or statements the student got right. If none, write "None identified."
4. "whyWrong": Clearly identify what was incorrect, inaccurate, missing, or omitted from the expected answer and rubric. If perfect, write "No significant errors or omissions found."
5. "feedback": Provide constructive, actionable advice for the student on how to write a better, more comprehensive answer.

Return ONLY a valid JSON object matching this schema:
{
  "score": number,
  "verdict": "Correct" | "Partially Correct" | "Incorrect",
  "whyRight": "string",
  "whyWrong": "string",
  "feedback": "string"
}`

  try {
    const result = await generateContentWithKeyRotation({
      payload: {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
        },
      },
      timeoutMs: 20000,
    })

    const parsed = JSON.parse(result.text.trim())
    const rawScore = typeof parsed.score === "number" ? parsed.score : Number(parsed.score) || 0
    const score = Math.max(0, Math.min(marks, Math.round(rawScore * 10) / 10))
    const verdict = (["Correct", "Partially Correct", "Incorrect"].includes(parsed.verdict)
      ? parsed.verdict
      : score >= marks * 0.85
      ? "Correct"
      : score > 0
      ? "Partially Correct"
      : "Incorrect") as "Correct" | "Partially Correct" | "Incorrect"

    return {
      score,
      maxScore: marks,
      verdict,
      whyRight: parsed.whyRight || "Key concepts identified in the response.",
      whyWrong: parsed.whyWrong || "No major omissions noted.",
      feedback: parsed.feedback || "Good attempt. Continue reviewing the subject fundamentals.",
    }
  } catch (err) {
    console.error("[evaluateDescriptiveAnswerWithAI] Error evaluating answer:", err)
    return {
      score: 0,
      maxScore: marks,
      verdict: "Partially Correct",
      whyRight: "Response recorded and saved for examiner evaluation.",
      whyWrong: "AI automated verification encountered a temporary connection delay.",
      feedback: "Your written answer has been saved and will be reviewed by the instructor.",
    }
  }
}

function normalizeOptionToken(val: string): string {
  return val
    .trim()
    .replace(/^[\(\[\{]/, "")
    .replace(/[\)\]\}]$/, "")
    .replace(/^option\s*/i, "")
    .replace(/^[a-d]\s*[\)\.\-:]\s*/i, "")
    .replace(/\s+/g, " ")
    .toLowerCase()
}

function resolveOptionIndex(val: string, options?: string[]): number {
  const trimmed = val.trim()
  const clean = trimmed
    .replace(/^[\(\[\{]/, "")
    .replace(/[\)\]\}]$/, "")
    .replace(/^option\s*/i, "")
    .trim()

  if (/^[a-d]$/i.test(clean)) {
    return clean.toUpperCase().charCodeAt(0) - 65
  }

  const num = Number(clean)
  if (Number.isInteger(num)) {
    if (num >= 0 && (!options || num < options.length)) return num
    if (num >= 1 && options && num <= options.length) return num - 1
  }

  if (options && options.length > 0) {
    const norm = normalizeOptionToken(trimmed)
    const idx = options.findIndex(o => normalizeOptionToken(o) === norm)
    if (idx >= 0) return idx
  }

  return -1
}

function parseTokens(val: unknown, options?: string[]): number[] {
  if (val === undefined || val === null) return []
  let rawItems: string[] = []
  if (Array.isArray(val)) {
    rawItems = val.map(v => String(v).trim()).filter(Boolean)
  } else if (typeof val === "string") {
    const s = val.trim()
    if (s.startsWith("[") && s.endsWith("]")) {
      try {
        const parsed = JSON.parse(s)
        if (Array.isArray(parsed)) rawItems = parsed.map(v => String(v).trim()).filter(Boolean)
      } catch {}
    }
    if (rawItems.length === 0) {
      rawItems = s.split(/,|\band\b|&/i).map(x => x.trim()).filter(Boolean)
    }
  }

  const indices = new Set<number>()
  for (const item of rawItems) {
    const idx = resolveOptionIndex(item, options)
    if (idx >= 0) indices.add(idx)
  }
  return Array.from(indices).sort((a, b) => a - b)
}

function answersMatch(
  studentAnswer: string | string[],
  correctAnswer: string | string[] | undefined,
  options?: string[]
): boolean {
  if (studentAnswer === undefined || correctAnswer === undefined) return false

  const isMulti =
    Array.isArray(correctAnswer) ||
    (typeof correctAnswer === "string" && (correctAnswer.includes(",") || /\band\b/i.test(correctAnswer))) ||
    Array.isArray(studentAnswer) ||
    (typeof studentAnswer === "string" && (studentAnswer.includes(",") || /\band\b/i.test(studentAnswer)))

  if (isMulti) {
    const studentIndices = parseTokens(studentAnswer, options)
    const correctIndices = parseTokens(correctAnswer, options)

    if (studentIndices.length > 0 && correctIndices.length > 0) {
      if (studentIndices.length !== correctIndices.length) return false
      return studentIndices.every((val, i) => val === correctIndices[i])
    }
  }

  // Single answer comparison
  const student = Array.isArray(studentAnswer) ? studentAnswer[0] : studentAnswer
  const correct = Array.isArray(correctAnswer) ? correctAnswer[0] : correctAnswer
  if (student === undefined || correct === undefined) return false

  const sNorm = normalizeOptionToken(student)
  const cNorm = normalizeOptionToken(correct)
  if (sNorm && cNorm && sNorm === cNorm) return true

  const sIdx = resolveOptionIndex(student, options)
  const cIdx = resolveOptionIndex(correct, options)
  return sIdx >= 0 && sIdx === cIdx
}

// GET /api/attempts/[id]
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await connectDB()
    const { id } = await params
    if (!/^[0-9a-fA-F]{24}$/.test(id)) {
      return NextResponse.json({ error: "Invalid attempt ID format" }, { status: 400 })
    }
    const { searchParams } = new URL(req.url)
    const isLight = searchParams.get("light") === "1"

    // Never populate heavy exam.sections here (callers read exam sections from /api/exams/[id])
    const attempt = (await Attempt.findById(id)
      .populate("examId", "title totalMarks passMarks duration subject settings instituteId createdBy")
      .lean()) as any
    if (!attempt) {
      return NextResponse.json({ error: "Attempt not found" }, { status: 404 })
    }
    
    // Ensure examId exists and is properly structured
    if (!attempt.examId) {
      console.error('Attempt found but examId missing:', id)
      return NextResponse.json({ error: "Exam data not found for this attempt" }, { status: 500 })
    }

    if (!isLight && (attempt.examId as any)?.instituteId) {
      try {
        const Institute = (await import("@/models/Institute")).default
        const inst: any = await Institute.findById((attempt.examId as any).instituteId).select("name code logo themeColor").lean()
        if (inst) {
          (attempt.examId as any).institute = {
            name: inst.name,
            code: inst.code,
            logo: inst.logo || null,
            themeColor: inst.themeColor || "#2D3A4A",
          }
        }
      } catch {}
    }
    
    const session = await getSession(req)
    const examData = attempt.examId as Record<string, unknown> | null
    const examInstituteId = (examData as any)?.instituteId?.toString?.()
    const examCreatedBy = (examData as any)?.createdBy?.toString?.()
    const isPlatformAdmin = Boolean(
      session && !session.instituteId && ["super_admin", "admin"].includes(session.role)
    )
    const isCreatorCoaching = Boolean(
      session &&
        (
          (session.instituteId && examInstituteId === session.instituteId) ||
          (session.id && examCreatedBy === session.id)
        )
    )
    const showResults =
      isPlatformAdmin ||
      isCreatorCoaching ||
      (examData as any)?.settings?.showResults !== false ||
      (examData as any)?.settings?.resultsPublished === true
    
    // Sanitize attempt data if results are hidden
    const sanitizedAttempt = { ...attempt }
    if (!showResults) {
      delete (sanitizedAttempt as any).score
      delete (sanitizedAttempt as any).percentage
      delete (sanitizedAttempt as any).passed
      delete (sanitizedAttempt as any).manualScore
      delete (sanitizedAttempt as any).sectionResults
      if (sanitizedAttempt.answers) {
        sanitizedAttempt.answers = sanitizedAttempt.answers.map((ans: any) => {
          const { correct, marks, manualScore, ...rest } = ans
          return rest
        })
      }
    }

    return NextResponse.json({ attempt: sanitizedAttempt, showResults })
  } catch (error) {
    console.error("[GET /api/attempts/[id]] Error:", error)
    return NextResponse.json({ error: "Failed to fetch attempt" }, { status: 500 })
  }
}

// PATCH /api/attempts/[id] - save answers
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await connectDB()
    const { id } = await params
    const body = await req.json()

    const existing = await Attempt.findById(id).select("answers status")
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 })
    if (existing.status !== "in-progress") {
      return NextResponse.json({ attempt: existing, alreadySubmitted: true })
    }

    const update: Record<string, unknown> = {}
    if (Array.isArray(body.answers) && body.answers.length > 0) {
      update.answers = mergeAttemptAnswers(existing.answers as any, body.answers, {
        preserveNonEmptyOnEmptyIncoming: false,
      })
    }
    if (body.proctoring !== undefined) update.proctoring = body.proctoring
    if (body.timeLeft !== undefined) update.timeLeft = body.timeLeft
    if (body.sectionTimeLeft && typeof body.sectionTimeLeft === "object" && !Array.isArray(body.sectionTimeLeft)) {
      update.sectionTimeLeft = body.sectionTimeLeft
    }
    if (typeof body.activeSectionId === "string" && body.activeSectionId.trim()) {
      update.activeSectionId = body.activeSectionId.trim()
    }
    update.lastSavedAt = new Date()

    const attempt = await Attempt.findByIdAndUpdate(id, { $set: update }, { returnDocument: "after" })
    if (!attempt) return NextResponse.json({ error: "Not found" }, { status: 404 })
    return NextResponse.json({ attempt })
  } catch (error) {
    console.error("[v0] Save attempt error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

// POST /api/attempts/[id]/submit - submit and calculate score
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await connectDB()
    const { id } = await params
    const body = await req.json()

    const attempt = await Attempt.findById(id)
    if (!attempt) return NextResponse.json({ error: "Not found" }, { status: 404 })

    // Idempotency check: If already submitted/graded (e.g. double-click or fast retry),
    // return existing calculated result immediately without re-grading or extra DB writes.
    if (attempt.status === "graded" || (attempt.status === "submitted" && attempt.submittedAt)) {
      const existingExam = (await Exam.findById(attempt.examId).select("settings").lean()) as any
      const showResults = existingExam?.settings?.showResults !== false || existingExam?.settings?.resultsPublished === true
      const sanitizedAttempt = { ...attempt.toObject() }
      if (!showResults) {
        delete (sanitizedAttempt as any).score
        delete (sanitizedAttempt as any).percentage
        delete (sanitizedAttempt as any).passed
        delete (sanitizedAttempt as any).manualScore
        delete (sanitizedAttempt as any).sectionResults
        if (sanitizedAttempt.answers) {
          sanitizedAttempt.answers = sanitizedAttempt.answers.map((ans: any) => {
            const { correct, marks, manualScore, ...rest } = ans
            return rest
          })
        }
      }
      return NextResponse.json({ attempt: sanitizedAttempt, showResults, alreadySubmitted: true })
    }

    if (Array.isArray(body.answers) && body.answers.length > 0) {
      attempt.answers = mergeAttemptAnswers(attempt.answers as any, body.answers, {
        preserveNonEmptyOnEmptyIncoming: Boolean(body.autoSubmit),
      }) as any
    }
    if (body.proctoring) attempt.proctoring = body.proctoring
    if (body.autoSubmit) attempt.proctoring.autoSubmitted = true

    // Calculate score - select ONLY fields needed for grading (skip multi-MB base64 questionImage/optionImages!)
    const exam = (await Exam.findById(attempt.examId)
      .select(
        "duration passMarks settings sections.name sections.type sections.negativeMarking sections.sectionNegativeMark sections.questions._id sections.questions.type sections.questions.questionFormat sections.questions.questionText sections.questions.options sections.questions.correctAnswer sections.questions.modelAnswer sections.questions.rubric sections.questions.explanation sections.questions.caseInsensitive sections.questions.marks sections.questions.negativeMark sections.questions.blanks sections.questions.testCases sections.questions.scoringMode sections.questions.driverCode sections.questions.languages sections.questions.codeLanguage sections.questions.timeLimit sections.questions.memoryLimit"
      )
      .lean()) as any
    const descriptiveAiResults = new Map<
      string,
      Awaited<ReturnType<typeof evaluateDescriptiveAnswerWithAI>>
    >()

    if (exam) {
      const codingQuestions = (exam.sections || []).flatMap((section: any) =>
        (section.questions || [])
          .filter((question: any) => question.type === "coding" && Array.isArray(question.testCases) && question.testCases.length > 0)
          .map((question: any) => ({ question, answer: findAnswerForQuestion(attempt.answers as any[], question) }))
          .filter(({ answer }: { answer: any }) => typeof answer?.answer === "string" && answer.answer.trim())
      )

      const descriptiveTasks = (exam.sections || []).flatMap((section: any) =>
        (section.questions || [])
          .filter((question: any) => question.type === "descriptive")
          .map((question: any) => {
            const studentAnswer = findAnswerForQuestion(attempt.answers as any[], question)
            const ansText =
              typeof studentAnswer?.answer === "string"
                ? studentAnswer.answer.trim()
                : Array.isArray(studentAnswer?.answer)
                ? studentAnswer.answer.join(" ").trim()
                : ""
            return { question, studentAnswer, ansText }
          })
          .filter(({ studentAnswer, ansText }: any) => Boolean(studentAnswer && ansText.length > 0))
      )

      await Promise.all([
        ...codingQuestions.map(async ({ question, answer }: { question: any; answer: any }) => {
          const language = answer.language || question.languages?.[0] || question.codeLanguage || "Python"
          const languageKey = String(language).toLowerCase().replace(/^c\+\+$/, "cpp")
          const testResults = await executeCodingTests({
            code: answer.answer,
            language,
            testCases: question.testCases,
            driverCode: question.driverCode?.[languageKey] || "",
            timeLimit: question.timeLimit || 5,
            memoryLimit: question.memoryLimit || 128,
          })
          answer.testResults = testResults.map(({ caseIndex, hidden, passed, status, time, memory }) => ({
            caseIndex,
            hidden,
            passed,
            status,
            time,
            memory,
          }))
          answer.totalPassed = testResults.filter((result) => result.passed).length
          answer.totalCases = testResults.length
        }),
        (async () => {
          const CONCURRENCY = 5
          for (let i = 0; i < descriptiveTasks.length; i += CONCURRENCY) {
            const chunk = descriptiveTasks.slice(i, i + CONCURRENCY)
            await Promise.all(
              chunk.map(async ({ question }: any) => {
                const key = String(question._id || "")
                const matching = descriptiveTasks.find((t: any) => String(t.question._id || "") === key)
                if (!matching) return
                const res = await evaluateDescriptiveAnswerWithAI({
                  questionText: question.questionText,
                  modelAnswer:
                    question.modelAnswer ||
                    (Array.isArray(question.correctAnswer)
                      ? question.correctAnswer.join(", ")
                      : (question.correctAnswer as string | undefined)),
                  rubric: Array.isArray(question.rubric) ? question.rubric : undefined,
                  explanation: question.explanation,
                  marks: question.marks,
                  studentAnswerText: matching.ansText,
                })
                descriptiveAiResults.set(key, res)
              })
            )
          }
        })(),
      ])
    }

    let score = 0
    let maxScore = 0
    const sectionResults: {
      name: string
      type: string
      attempted: number
      total: number
      correctOrMarked: number
      score: number
      maxScore: number
    }[] = []

    if (exam) {
      for (const section of exam.sections as any[]) {
        const sectionNegativeMarking = section.negativeMarking || exam.settings?.negativeMarking || false;
        const sectionNegativeValue = section.sectionNegativeMark ?? 0;

        let secScore = 0
        let secMaxScore = 0
        let secAttempted = 0
        let secCorrectOrMarked = 0

        for (const q of section.questions as IQuestion[]) {
          secMaxScore += q.marks
          maxScore += q.marks
          const studentAnswer = findAnswerForQuestion(attempt.answers as any[], q as any)
          
          if (!studentAnswer || !studentAnswer.answer || (Array.isArray(studentAnswer.answer) && !studentAnswer.answer.some(Boolean))) continue

          secAttempted++

          let isCorrect = false;
          let earnedMarks = 0;
          let negativeApplied = 0;

          const canonicalFormat = normalizeFormatInput((q as any).questionFormat || q.type, q as any)
          if (isObjectiveFormat(canonicalFormat)) {
            const evalRes = evaluateObjectiveAnswer(q as any, studentAnswer.answer, {
              negativeMarking: sectionNegativeMarking,
              negativeValue: sectionNegativeValue,
            })
            isCorrect = evalRes.isCorrect
            earnedMarks = evalRes.earnedMarks > 0 ? evalRes.earnedMarks : 0
            negativeApplied = evalRes.negativeApplied
          } else if (q.type === "coding") {
            const testResults = (studentAnswer as any).testResults as { passed: boolean }[] | undefined
            const totalPassed = (studentAnswer as any).totalPassed ?? testResults?.filter(r => r.passed).length ?? 0
            const totalCases = (studentAnswer as any).totalCases ?? testResults?.length ?? 1
            
            if (totalPassed > 0) {
              const scoringMode = (q as any).scoringMode || "partial"
              if (scoringMode === "all") {
                if (totalPassed === totalCases) {
                  isCorrect = true;
                  earnedMarks = q.marks;
                }
              } else {
                earnedMarks = q.marks * (totalPassed / totalCases);
                isCorrect = totalPassed === totalCases;
              }
            }
          } else if (q.type === "descriptive") {
            const qKey = String((q as any)._id || "")
            const aiResult = descriptiveAiResults.get(qKey)

            if (aiResult) {
              earnedMarks = aiResult.score
              isCorrect = aiResult.verdict === "Correct" || aiResult.score >= (q.marks * 0.85)
              studentAnswer.earnedMarks = earnedMarks
              studentAnswer.isCorrect = isCorrect
              studentAnswer.feedback = aiResult.feedback
              studentAnswer.manualScore = earnedMarks
              studentAnswer.aiEvaluation = {
                score: aiResult.score,
                maxScore: q.marks,
                verdict: aiResult.verdict,
                whyRight: aiResult.whyRight,
                whyWrong: aiResult.whyWrong,
                feedback: aiResult.feedback,
              }
            }
          }

          if (isCorrect) {
            secCorrectOrMarked++
            score += earnedMarks;
            secScore += earnedMarks;
          } else if (earnedMarks > 0) {
            secCorrectOrMarked++
            score += earnedMarks;
            secScore += earnedMarks;
          } else if (negativeApplied > 0) {
            score -= negativeApplied;
            secScore -= negativeApplied;
          }
        }

        sectionResults.push({
          name: section.name || "Questions",
          type: section.type || "mcq",
          attempted: secAttempted,
          total: section.questions.length,
          correctOrMarked: secCorrectOrMarked,
          score: Math.round(secScore * 100) / 100,
          maxScore: secMaxScore,
        })
      }
    }

    // AI verification grades descriptive questions automatically upon submit
    attempt.isGraded = true
    attempt.status = "graded"
    attempt.submittedAt = new Date()
    
    // Correctly calculate time taken: total exam duration minus time left
    if (exam && body.timeLeft !== undefined) {
      attempt.timeSpent = (exam.duration * 60) - body.timeLeft
    } else {
      attempt.timeSpent = body.timeSpent || 0
    }

    attempt.score = Math.round(score * 100) / 100
    attempt.maxScore = maxScore
    attempt.percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0
    attempt.set("sectionResults", sectionResults)
    attempt.markModified("sectionResults")
    attempt.markModified("answers")
    // passed = scored at least passMarks (absolute, not relative)
    attempt.passed = exam ? attempt.score >= exam.passMarks : false

    await attempt.save()
    const showResults = exam?.settings?.showResults !== false || exam?.settings?.resultsPublished === true
    
    // Sanitize attempt data if results are hidden
    const sanitizedAttempt = { ...attempt.toObject() }
    if (!showResults) {
      delete (sanitizedAttempt as any).score
      delete (sanitizedAttempt as any).percentage
      delete (sanitizedAttempt as any).passed
      delete (sanitizedAttempt as any).manualScore
      delete (sanitizedAttempt as any).sectionResults
      if (sanitizedAttempt.answers) {
        sanitizedAttempt.answers = sanitizedAttempt.answers.map((ans: any) => {
          const { correct, marks, manualScore, ...rest } = ans
          return rest
        })
      }
    }

    return NextResponse.json({ attempt: sanitizedAttempt, showResults })
  } catch (error) {
    console.error("[v0] Submit attempt error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
