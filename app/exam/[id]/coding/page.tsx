"use client"

import { useState, useEffect, useCallback, use } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { CheckCircle2, Circle, ChevronDown, Play, Flag } from "lucide-react"
import { ExamHeader, ProctoringCamera } from "@/components/exam/ExamShared"
import { ProctoringWarning } from "@/components/exam/ProctoringWarning"
import { ExamPrivacyShield } from "@/components/exam/ExamPrivacyShield"
import { useProctoring } from "@/hooks/use-proctoring"
import { useAntiScreenshot } from "@/hooks/use-anti-screenshot"
import { CodingPageSkeleton } from "@/components/SkeletonLoaders"
import { ExamSubmitModal } from "@/components/exam/ExamSubmitModal"
import { CodingProblemView } from "@/components/exam/CodingProblemView"
import { getTemplateForLanguage, NEUTRAL_STARTER_TEMPLATES, normalizeCodingLangKey } from "@/lib/codingProblem"

interface TestCase { input: string; expectedOutput: string; hidden?: boolean }
interface CodingQuestion {
  _id: string
  questionText: string
  marks: number
  difficulty?: string
  codeTemplate?: string
  codeTemplates?: Record<string, string>
  driverCode?: Record<string, string>
  languages?: string[]
  testCases?: TestCase[]
  constraints?: string[]
  timeLimit?: number
  memoryLimit?: number
}
interface ExamData {
  _id: string
  title: string
  duration: number
  sections: { name: string; type: string; questionRange: string; questions: CodingQuestion[] }[]
  institute?: { name: string; code?: string; logo?: string | null; themeColor?: string }
  proctoring: { enabled: boolean; tabSwitch: boolean; fullscreenExit: boolean; faceDetection: boolean; maxWarnings: number }
}

const DEFAULT_LANGUAGES = ["Python", "Java", "C++", "JavaScript"]

export default function CodingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const searchParams = useSearchParams()
  const attemptId = searchParams.get("attemptId")
  const router = useRouter()

  const [exam, setExam] = useState<ExamData | null>(null)
  const [timeLeft, setTimeLeft] = useState(0)
  const [currentQ, setCurrentQ] = useState(0)
  const [lang, setLang] = useState("Python")
  const [codes, setCodes] = useState<Record<string, string>>({})
  const [codeLanguages, setCodeLanguages] = useState<Record<string, string>>({})
  const [activeCase, setActiveCase] = useState(0)
  const [testResults, setTestResults] = useState<Record<number, { output: string; passed: boolean } | null>>({})
  const [runError, setRunError] = useState("")
  const [running, setRunning] = useState(false)
  const [activeTab, setActiveTab] = useState<"problem" | "code" | "tests">("code")
  const [activeWarning, setActiveWarning] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [showSubmitModal, setShowSubmitModal] = useState(false)

  useEffect(() => {
    if (!attemptId) { router.push(`/exam/${id}`); return }
    fetch(`/api/exams/${id}?mode=take`).then((r) => r.json()).then((d) => {
      setExam(d.exam)
      setTimeLeft(d.exam.duration * 60)
      const section = d.exam.sections?.find((s: { type: string }) => s.type === "coding")
      if (section) {
        const initCodes: Record<string, string> = {}
        const initLanguages: Record<string, string> = {}
        const firstQuestion = section.questions[0] as CodingQuestion | undefined
        const firstDefaultLang = firstQuestion?.languages?.[0] || "Python"
        setLang(firstDefaultLang)
        section.questions.forEach((q: CodingQuestion) => {
          const initialQ = q.languages?.[0] || firstDefaultLang
          initCodes[q._id] = getTemplateForLanguage(q.codeTemplates, q.codeTemplate, initialQ, NEUTRAL_STARTER_TEMPLATES)
          initLanguages[q._id] = initialQ
        })
        setCodes(initCodes)
        setCodeLanguages(initLanguages)
      }
    })
  }, [id, attemptId, router])

  const handleAutoSubmit = useCallback((reason?: string) => {
    if (!attemptId || !exam) return
    setSubmitting(true)
    const section = exam.sections.find((s) => s.type === "coding")
    const answers = section?.questions.map((q) => ({
      questionId: q._id,
      sectionType: "coding",
      answer: codes[q._id] ?? "",
      language: codeLanguages[q._id] || q.languages?.[0] || "Python",
    })) ?? []
    fetch(`/api/attempts/${attemptId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        answers,
        autoSubmit: true,
        autoSubmitReason: reason || "Auto-submitted automatically",
        timeLeft,
      }),
    })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.error || "Unable to submit the coding answers.")
        return data
      })
      .then((data) => {
        const dest = data?.showResults === false ? "submitted" : "result"
        router.push(`/exam/${id}/${dest}?attemptId=${attemptId}`)
      })
      .catch((error) => {
        setSubmitting(false)
        setRunError(error instanceof Error ? error.message : "Unable to submit the coding answers.")
        setActiveTab("tests")
      })
  }, [attemptId, exam, codes, codeLanguages, id, router, timeLeft])

  const { state: procState, requestFullscreen, logEvent } = useProctoring({
    attemptId,
    maxWarnings: exam?.proctoring?.maxWarnings ?? 3,
    enableFaceDetection: exam?.proctoring?.faceDetection ?? false,
    enableTabSwitch: exam?.proctoring?.tabSwitch ?? true,
    enableFullscreen: exam?.proctoring?.fullscreenExit ?? true,
    onAutoSubmit: handleAutoSubmit,
    onWarning: (type) => setActiveWarning(type),
  })

  const {
    shieldReason,
    cooldownSeconds,
    captureAttempts,
    dismissShield,
  } = useAntiScreenshot({
    enabled: Boolean(exam) && !procState.autoSubmitted,
    suppressFocusShield: showSubmitModal,
    onCaptureAttempt: (_kind, details) => {
      void logEvent("screenshot-attempt", details)
    },
  })

  useEffect(() => {
    if (exam?.proctoring?.fullscreenExit) requestFullscreen()
  }, [exam, requestFullscreen])

  useEffect(() => {
    if (!exam || timeLeft <= 0) return
    const t = setInterval(() => setTimeLeft((p) => { if (p <= 1) { clearInterval(t); handleAutoSubmit("Auto-submitted: Exam time limit reached"); return 0 } return p - 1 }), 1000)
    return () => clearInterval(t)
  }, [exam, handleAutoSubmit, timeLeft])

  const handleRunCode = async () => {
    if (!exam) return
    const section = exam.sections.find((s) => s.type === "coding")
    const q = section?.questions[currentQ]
    if (!q?.testCases?.length) {
      setRunError("No test cases are configured for this question.")
      setActiveTab("tests")
      return
    }
    if (!q.testCases.some((testCase) => !testCase.hidden)) {
      setRunError("No visible test cases are available to run.")
      setActiveTab("tests")
      return
    }
    setRunning(true)
    setRunError("")
    try {
      const response = await fetch("/api/code/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: codes[q._id] ?? "",
          language: normalizeCodingLangKey(codeLanguages[q._id] || lang),
          testCases: q.testCases,
          driverCode: q.driverCode?.[normalizeCodingLangKey(codeLanguages[q._id] || lang)] || "",
          timeLimit: q.timeLimit,
          memoryLimit: q.memoryLimit,
          visibleOnly: true,
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Failed to run test cases.")
      const results: Record<number, { output: string; passed: boolean } | null> = {}
      data.results.forEach((result: { caseIndex: number; actualOutput: string | null; passed: boolean }) => {
        results[result.caseIndex] = { output: result.actualOutput || "", passed: result.passed }
      })
      setTestResults(results)
      setActiveTab("tests")
    } catch (error) {
      setTestResults({})
      setRunError(error instanceof Error ? error.message : "Failed to run test cases.")
      setActiveTab("tests")
    } finally {
      setRunning(false)
    }
  }

  const handleSubmitCode = () => {
    setShowSubmitModal(true)
  }

  const confirmSubmitCode = async () => {
    if (!attemptId || !exam) return
    setSubmitting(true)
    setShowSubmitModal(false)
    const section = exam.sections.find((s) => s.type === "coding")
    const answers = section?.questions.map((q) => ({
      questionId: q._id,
      sectionType: "coding",
      answer: codes[q._id] ?? "",
      language: codeLanguages[q._id] || q.languages?.[0] || "Python",
    })) ?? []
    try {
      const res = await fetch(`/api/attempts/${attemptId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers, autoSubmit: false, timeSpent: exam.duration * 60 - timeLeft }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "Unable to submit the coding answers.")
      const dest = data?.showResults === false ? "submitted" : "result"
      router.push(`/exam/${id}/${dest}?attemptId=${attemptId}`)
    } catch (error) {
      setSubmitting(false)
      setRunError(error instanceof Error ? error.message : "Unable to submit the coding answers.")
      setActiveTab("tests")
    }
  }

  if (!exam) return <CodingPageSkeleton />

  const section = exam.sections.find((s) => s.type === "coding")
  if (!section) return <div className="flex h-screen items-center justify-center text-gray-400">No coding section found.</div>

  const questions = section.questions
  const question = questions[currentQ]
  const availableLangs = question?.languages && question.languages.length > 0 ? question.languages : DEFAULT_LANGUAGES
  const currentCode =
    codes[question?._id] ??
    getTemplateForLanguage(question?.codeTemplates, question?.codeTemplate, lang, NEUTRAL_STARTER_TEMPLATES)
  const testCases = question?.testCases ?? []
  const activeLanguage = codeLanguages[question?._id || ""] || lang

  const sectionTabs = exam.sections.map((s, i) => {
    const paths: Record<string, string> = { mcq: "take", truefalse: "take", descriptive: "descriptive", fillblanks: "fill-blanks", coding: "coding" }
    return { label: `${s.name} (${s.questionRange})`, path: paths[s.type] ?? "take" }
  })

  return (
    <>
    <div
      onContextMenu={(e) => e.preventDefault()}
      onCopy={(e) => e.preventDefault()}
      onCut={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      className="exam-no-print-capture flex flex-col h-screen bg-white overflow-hidden select-none"
    >
      <ProctoringWarning
        warningCount={procState.warnings}
        maxWarnings={exam?.proctoring?.maxWarnings ?? 3}
        warningType={activeWarning}
        onDismiss={() => setActiveWarning(null)}
        autoSubmitted={procState.autoSubmitted}
        autoSubmitReason={procState.autoSubmitReason}
      />

      <ExamHeader
        title={exam?.title || "Loading"}
        section={section?.name || ""}
        timeLeft={timeLeft}
        duration={exam?.duration || 0}
        studentName="Aspirant"
        rollNo="N/A"
        onSubmit={handleSubmitCode}
        warningCount={procState.warnings}
        maxWarnings={exam?.proctoring?.maxWarnings ?? 3}
        instituteLogo={exam?.institute?.logo}
        instituteName={exam?.institute?.name}
        themeColor={exam?.institute?.themeColor}
      />

      <div className="flex-1 overflow-y-auto">
        {/* Question Metadata Section */}
        <div className="bg-white border-b border-gray-100 px-4 py-3 sticky top-0 z-10">
          <div className="flex items-center gap-3 mb-3">
            <div className="px-3 py-1.5 bg-[#2D3A4A] text-white text-sm font-bold rounded">Q{currentQ + 1}</div>
            <div className="px-3 py-1.5 bg-blue-100 text-blue-600 text-xs font-semibold rounded-full">{question?.marks} Marks</div>
            {question?.difficulty && (
              <div className={`px-3 py-1.5 text-xs font-semibold rounded-full ${question.difficulty === "easy" ? "bg-green-100 text-green-600" :
                  question.difficulty === "medium" ? "bg-yellow-100 text-yellow-600" :
                    "bg-red-100 text-red-600"
                }`}>
                {question.difficulty.charAt(0).toUpperCase() + question.difficulty.slice(1)}
              </div>
            )}
            <button onClick={() => { }} className="ml-auto p-1 hover:bg-gray-100 rounded">
              <svg className="w-5 h-5 text-gray-400" fill="currentColor" viewBox="0 0 24 24">
                <path d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z" />
              </svg>
            </button>
          </div>

          {/* Tab Navigation */}
          <div className="flex gap-6 border-t border-gray-100 pt-3">
            {(["problem", "code", "tests"] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`pb-2 text-sm font-semibold transition-colors relative ${activeTab === tab
                    ? "text-[#324158]"
                    : "text-gray-500 hover:text-gray-700"
                  } ${activeTab === tab ? "border-b-2 border-[#2D3A4A]" : ""}`}
              >
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {/* Content Area */}
        <div className="px-4 py-4">
          {/* Problem Tab */}
          {activeTab === "problem" && question && (
            <CodingProblemView
              questionText={question.questionText}
              constraints={question.constraints}
              testCases={testCases}
              timeLimit={question.timeLimit}
              memoryLimit={question.memoryLimit}
            />
          )}

          {/* Code Tab */}
          {activeTab === "code" && (
            <div className="space-y-3">
              {/* Language Selector */}
              <div className="flex items-center gap-2 pb-3 border-b border-gray-100">
                <span className="text-sm font-bold text-gray-600">Language:</span>
                <div className="flex flex-wrap gap-2">
                  {availableLangs.map((l) => {
                    const isActive = normalizeCodingLangKey(l) === normalizeCodingLangKey(activeLanguage)
                    return (
                      <button
                        key={l}
                        onClick={() => {
                          const prevDefault = getTemplateForLanguage(
                            question?.codeTemplates,
                            question?.codeTemplate,
                            lang,
                            NEUTRAL_STARTER_TEMPLATES
                          )
                          const nextDefault = getTemplateForLanguage(
                            question?.codeTemplates,
                            question?.codeTemplate,
                            l,
                            NEUTRAL_STARTER_TEMPLATES
                          )
                          const existing = codes[question._id]
                          setLang(l)
                          setCodeLanguages((p) => ({ ...p, [question._id]: l }))
                          if (!existing || existing.trim() === "" || existing === prevDefault) {
                            setCodes((p) => ({ ...p, [question._id]: nextDefault }))
                          }
                        }}
                        className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors ${isActive
                            ? "bg-[#2D3A4A] text-white"
                            : "border border-gray-200 text-gray-600 hover:bg-gray-50"
                          }`}
                      >
                        {l}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Code Editor */}
              <div className="bg-[#1e1e2e] rounded-lg overflow-hidden border border-gray-700">
                <div className="flex">
                  <div className="p-3 pr-2 select-none bg-[#252535] border-r border-gray-700">
                    {currentCode.split("\n").map((_, i) => (
                      <div key={i} className="text-gray-600 text-xs font-mono leading-6 text-right pr-2 min-w-[32px]">
                        {i + 1}
                      </div>
                    ))}
                  </div>
                  <textarea
                    value={currentCode}
                    onChange={(e) => setCodes((p) => ({ ...p, [question._id]: e.target.value }))}
                    className="flex-1 p-3 bg-transparent text-gray-200 font-mono text-xs leading-6 resize-none focus:outline-none"
                    spellCheck={false}
                  />
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex gap-3">
                <button
                  onClick={handleRunCode}
                  disabled={running}
                  className="flex-1 px-4 py-3 border-2 border-gray-300 text-gray-700 font-bold text-sm rounded-lg hover:bg-gray-50 disabled:opacity-60 flex items-center justify-center gap-2 transition-colors"
                >
                  <Play size={18} />
                  {running ? "Running..." : "Run Code"}
                </button>
                <button
                  onClick={handleSubmitCode}
                  disabled={submitting}
                  className="flex-1 px-4 py-3 bg-[#10B981] text-white font-bold text-sm rounded-lg hover:bg-[#059669] disabled:opacity-60 transition-colors"
                >
                  {submitting ? "Submitting..." : "Submit"}
                </button>
              </div>
            </div>
          )}

          {/* Test Results Tab */}
          {activeTab === "tests" && (
            <div className="space-y-3">
              {runError ? (
                <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{runError}</div>
              ) : Object.keys(testResults).length > 0 ? (
                <>
                  <div className="flex items-center gap-2 mb-4">
                    <span className="text-sm font-bold text-gray-600">Test Results:</span>
                    <span className="text-sm font-bold text-[#10B981]">
                      {Object.values(testResults).filter(r => r?.passed).length}/{Object.keys(testResults).length} Passed
                    </span>
                  </div>
                  <div className="space-y-2">
                    {testCases.map((tc, i) => ({ tc, i })).filter(({ i, tc }) => !tc.hidden && testResults[i]).map(({ tc, i }) => (
                      <div key={i} className="bg-gray-50 border border-gray-200 rounded-lg p-4">
                        <div className="flex items-center gap-3 mb-3">
                          <span className="text-sm font-bold text-gray-600">Test {i + 1}</span>
                          <span className={`text-xs font-semibold px-2 py-1 rounded ${testResults[i]?.passed
                              ? "bg-green-100 text-[#10B981]"
                              : "bg-red-100 text-red-600"
                            }`}>
                            {testResults[i]?.passed ? "✓ Passed" : "✗ Failed"}
                          </span>
                          {tc.input && <span className="ml-auto text-xs text-gray-500">{tc.input}</span>}
                        </div>
                        <div className="font-mono text-xs text-gray-700 space-y-1">
                          <p><span className="font-semibold">Expected:</span> {tc.expectedOutput}</p>
                          <p><span className="font-semibold">Your Output:</span> {testResults[i]?.output}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-center justify-center py-8 text-gray-400">
                  <Circle size={32} className="mb-2 opacity-20" />
                  <p className="text-sm">Run code to see test results</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="bg-white border-t border-gray-100 px-4 py-3 flex items-center justify-between text-sm">
        <button
          onClick={() => {
            const nextQuestion = Math.max(0, currentQ - 1)
            setCurrentQ(nextQuestion)
            setLang(codeLanguages[questions[nextQuestion]?._id] || questions[nextQuestion]?.languages?.[0] || "Python")
            setTestResults({})
            setRunError("")
          }}
          className="p-2 hover:bg-gray-100 rounded"
        >
          <svg className="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>

        <div className="flex items-center gap-3">
          <span className="text-xs font-bold text-gray-600">{currentQ + 1}/{questions.length}</span>
          <button
            onClick={() => { }}
            style={{ color: exam?.institute?.themeColor || "#324158" }}
            className="p-2 hover:bg-slate-100 rounded cursor-pointer"
            title="Marks for review"
          >
            <Flag size={18} />
          </button>
        </div>

        <button
          onClick={() => {
            const nextQuestion = Math.min(questions.length - 1, currentQ + 1)
            setCurrentQ(nextQuestion)
            setLang(codeLanguages[questions[nextQuestion]?._id] || questions[nextQuestion]?.languages?.[0] || "Python")
            setTestResults({})
            setRunError("")
          }}
          className="p-2 hover:bg-gray-100 rounded"
        >
          <svg className="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </div>

      <ExamSubmitModal
        isOpen={showSubmitModal}
        onClose={() => setShowSubmitModal(false)}
        onConfirm={confirmSubmitCode}
        submitting={submitting}
        totalAnswered={questions.filter((q) => (codes[q._id] ?? "").trim().length > 0).length}
        totalQuestions={questions.length}
        warnings={procState.warnings}
        maxWarnings={exam.proctoring?.maxWarnings ?? 3}
        confirmText="Confirm & Submit"
      />
    </div>
    <ExamPrivacyShield
      enabled={Boolean(exam) && !procState.autoSubmitted}
      shieldReason={shieldReason}
      cooldownSeconds={cooldownSeconds}
      captureAttempts={captureAttempts}
      onDismiss={dismissShield}
    />
    </>
  )
}
