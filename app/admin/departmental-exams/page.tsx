"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  BookOpen,
  CheckCircle2,
  Code2,
  FileText,
  FileUp,
  GraduationCap,
  Loader2,
  Lock,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react"
import { toast } from "sonner"
import { ExamAboutField } from "@/components/exam/ExamAboutField"

interface GeneratedQuestion {
  id?: string
  type: string
  questionText: string
  title?: string
  options?: string[]
  correctAnswer?: string | number | number[] | boolean
  explanation?: string
  marks: number
  difficulty?: string
  constraints?: string[]
  codeTemplates?: Record<string, string>
  driverCode?: Record<string, string>
  testCases?: Array<{ input: string; expectedOutput: string; isHidden?: boolean }>
}

const ASSESSMENT_CATEGORIES = [
  { value: "Unit Test", label: "Unit Test / Quiz" },
  { value: "Mid-Semester", label: "Mid-Semester Exam" },
  { value: "End-Semester", label: "End-Semester Theory" },
  { value: "Lab Practical", label: "Lab / Practical Coding" },
  { value: "Placement Prep", label: "Placement & Aptitude" },
]

export default function DepartmentalExamsStudioPage() {
  const router = useRouter()
  const pdfInputRef = useRef<HTMLInputElement>(null)

  const [accessLoading, setAccessLoading] = useState(true)
  const [hasAccess, setHasAccess] = useState(false)
  const [isCollegeAdmin, setIsCollegeAdmin] = useState(false)
  const [isQuotaReached, setIsQuotaReached] = useState(false)
  const [maxExams, setMaxExams] = useState(50)
  const [examCount, setExamCount] = useState(0)
  const [departmentName, setDepartmentName] = useState("")
  const [departmentCode, setDepartmentCode] = useState("")
  const [themeColor, setThemeColor] = useState("#2D3A4A")

  // Form Metadata
  const [category, setCategory] = useState("Mid-Semester")
  const [title, setTitle] = useState("")
  const [subject, setSubject] = useState("")
  const [semester, setSemester] = useState("Sem IV")
  const [duration, setDuration] = useState(60)
  const [passingPercentage, setPassingPercentage] = useState(40)
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium")
  const [topicsInput, setTopicsInput] = useState("")
  const [aboutExam, setAboutExam] = useState("")
  const [customInstructions, setCustomInstructions] = useState("")

  // Syllabus PDF state
  const [uploadingPdf, setUploadingPdf] = useState(false)
  const [pdfFileName, setPdfFileName] = useState("")
  const [syllabusSummary, setSyllabusSummary] = useState("")
  const [detectedTopics, setDetectedTopics] = useState<string[]>([])

  // Blueprint counts
  const [bpMcq, setBpMcq] = useState(10)
  const [bpMulti, setBpMulti] = useState(0)
  const [bpTrueFalse, setBpTrueFalse] = useState(0)
  const [bpFillBlanks, setBpFillBlanks] = useState(0)
  const [bpDescriptive, setBpDescriptive] = useState(2)

  // AI Coding Question addon
  const [codingPrompt, setCodingPrompt] = useState("")
  const [generatingCoding, setGeneratingCoding] = useState(false)

  // Generated questions + saving state
  const [generating, setGenerating] = useState(false)
  const [savingExam, setSavingExam] = useState<"draft" | "active" | null>(null)
  const [questions, setQuestions] = useState<GeneratedQuestion[]>([])

  useEffect(() => {
    fetch("/api/admin/institute-access", { credentials: "include" })
      .then((r) => r.json())
      .then((d) => {
        setHasAccess(Boolean(d.hasDepartmentalExamsAccess))
        setIsCollegeAdmin(Boolean(d.isCollegeAdmin))
        setIsQuotaReached(Boolean(d.isExamQuotaReached))
        if (d.maxExams !== undefined) setMaxExams(Number(d.maxExams))
        if (d.examCount !== undefined) setExamCount(Number(d.examCount))
        if (d.departmentName) setDepartmentName(d.departmentName)
        if (d.departmentCode) setDepartmentCode(d.departmentCode)
        if (d.themeColor) setThemeColor(d.themeColor)
      })
      .catch(() => {
        setHasAccess(false)
      })
      .finally(() => setAccessLoading(false))
  }, [])

  const totalQuestionMarks = useMemo(
    () => questions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0),
    [questions]
  )

  const handleSyllabusUpload = async (file: File | undefined) => {
    if (!file) return
    setUploadingPdf(true)
    try {
      const formData = new FormData()
      formData.append("file", file)
      const res = await fetch("/api/admin/parse-syllabus-pdf", {
        method: "POST",
        body: formData,
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || "Could not parse syllabus PDF.")
        return
      }
      setPdfFileName(file.name)
      setSyllabusSummary(data.extractedText || "")
      const topics = Array.isArray(data.detectedTopics) ? data.detectedTopics : []
      setDetectedTopics(topics)
      if (!topicsInput.trim() && topics.length > 0) {
        setTopicsInput(topics.slice(0, 5).join(", "))
      }
      toast.success(`Extracted ${data.wordCount || 0} words and ${topics.length} topics from syllabus PDF.`)
    } catch {
      toast.error("Failed to upload syllabus PDF.")
    } finally {
      setUploadingPdf(false)
    }
  }

  const handleGenerateQuestions = async () => {
    if (isQuotaReached) {
      toast.error(`Exam quota reached (${examCount}/${maxExams}). Contact College Admin.`)
      return
    }
    if (!subject.trim()) {
      toast.error("Please enter the Subject / Course name.")
      return
    }
    if (!topicsInput.trim()) {
      toast.error("Please enter at least one topic or unit (or upload syllabus PDF).")
      return
    }
    const totalRequested = bpMcq + bpMulti + bpTrueFalse + bpFillBlanks + bpDescriptive
    if (totalRequested <= 0) {
      toast.error("Select at least 1 question across the blueprint counts.")
      return
    }
    if (totalRequested > 40) {
      toast.error("Please generate up to 40 AI questions per batch.")
      return
    }

    setGenerating(true)
    try {
      const res = await fetch("/api/admin/generate-exam-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: topicsInput.trim(),
          subject: subject.trim(),
          grade: semester,
          difficulty,
          syllabusSummary: syllabusSummary || undefined,
          customInstructions: customInstructions
            ? `${category} (${semester}) college examination style. ${customInstructions}`
            : `${category} (${semester}) college examination style.`,
          blueprint: {
            mcq: bpMcq,
            mcq_multi: bpMulti,
            truefalse: bpTrueFalse,
            fillblanks: bpFillBlanks,
            descriptive: bpDescriptive,
          },
          defaultMarks: {
            mcq: 2,
            mcq_multi: 3,
            truefalse: 1,
            fillblanks: 2,
            descriptive: 5,
          },
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || "Failed to generate departmental questions.")
        return
      }
      const nextQs = Array.isArray(data.questions) ? data.questions : []
      setQuestions((prev) => [...prev, ...nextQs])
      if (!title.trim()) {
        setTitle(`${subject.trim()} — ${category} (${semester})`)
      }
      toast.success(`Generated ${nextQs.length} departmental questions!`)
    } catch {
      toast.error("Network error while generating questions.")
    } finally {
      setGenerating(false)
    }
  }

  const handleGenerateCodingQuestion = async () => {
    if (!codingPrompt.trim()) {
      toast.error("Describe the lab coding problem first.")
      return
    }
    setGeneratingCoding(true)
    try {
      const res = await fetch("/api/admin/generate-coding-question", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `${subject ? `${subject}: ` : ""}${codingPrompt.trim()}`,
          mode: "full",
          languages: ["python", "java", "cpp", "c"],
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.data) {
        toast.error(data.error || "Failed to generate coding problem.")
        return
      }
      const problem = data.data
      setQuestions((prev) => [
        ...prev,
        {
          type: "coding",
          title: problem.title || "Coding Problem",
          questionText: problem.questionText || codingPrompt.trim(),
          difficulty: problem.difficulty || difficulty,
          marks: 10,
          constraints: problem.constraints || [],
          codeTemplates: problem.codeTemplates || {},
          driverCode: problem.driverCode || {},
          testCases: problem.testCases || [],
        },
      ])
      setCodingPrompt("")
      toast.success("Added LeetCode-style coding problem to exam!")
    } catch {
      toast.error("Network error generating coding question.")
    } finally {
      setGeneratingCoding(false)
    }
  }

  const handleSaveExam = async (status: "draft" | "active") => {
    if (!title.trim() || !subject.trim()) {
      toast.error("Exam Title and Subject are required.")
      return
    }
    if (questions.length === 0) {
      toast.error("Generate or add at least 1 question before saving.")
      return
    }

    setSavingExam(status)
    try {
      const res = await fetch("/api/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          subject: subject.trim(),
          class: semester,
          examType: "DEPARTMENTAL",
          duration: Number(duration) || 60,
          passingPercentage: Number(passingPercentage) || 40,
          totalMarks: totalQuestionMarks,
          description: aboutExam.trim(),
          status,
          sections: [
            {
              name: `${category} — ${subject.trim()}`,
              title: `${category} Section`,
              instructions:
                customInstructions.trim() ||
                `Departmental ${category} examination for ${semester} (${subject.trim()}).`,
              questions,
            },
          ],
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || "Failed to save departmental exam.")
        return
      }

      toast.success(
        status === "active"
          ? "Departmental exam published cleanly!"
          : "Departmental exam saved as draft."
      )
      router.push("/admin/exams")
    } catch {
      toast.error("Failed to save departmental exam.")
    } finally {
      setSavingExam(null)
    }
  }

  if (accessLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#324158]" />
      </div>
    )
  }

  if (!hasAccess) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
        <Lock className="mx-auto h-8 w-8 text-amber-600" />
        <h2 className="mt-3 text-base font-bold text-amber-950">
          Departmental Exam Studio Unavailable
        </h2>
        <p className="mt-1 text-xs text-amber-800">
          {isCollegeAdmin
            ? "College Admins oversee Departments and Students. Department Coordinators create Departmental Exams from /department/login."
            : "This module is enabled for active College Department logins."}
        </p>
        <Link
          href={isCollegeAdmin ? "/admin/departments" : "/admin"}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#324158] px-4 py-2 text-xs font-semibold text-white"
        >
          {isCollegeAdmin ? "Go to Departments" : "Back to Dashboard"}
        </Link>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-[1360px] space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between shadow-2xs">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-[#324158] flex items-center gap-2">
              <GraduationCap className="h-5 w-5 text-indigo-600" />
              Departmental Exam Studio
            </h1>
            {(departmentCode || departmentName) && (
              <span className="rounded-md bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                {departmentCode ? `${departmentCode} — ` : ""}
                {departmentName}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-gray-500">
            Generate Unit Tests, Mid-Semesters, End-Semester Theory, or Lab Coding assessments aligned with your department syllabus.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="rounded-lg bg-slate-100 px-3 py-1.5 font-semibold text-[#324158]">
            Dept Exams: {examCount} / {maxExams}
          </span>
        </div>
      </div>

      {isQuotaReached && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex items-center gap-2.5">
          <Lock className="h-4 w-4 text-amber-600 shrink-0" />
          <span>
            Exam quota reached ({examCount}/{maxExams}). Existing exams remain active; contact your College Admin to raise your department cap.
          </span>
        </div>
      )}

      {/* Setup + Blueprint Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Exam & Syllabus Configuration */}
        <div className="lg:col-span-7 space-y-5 rounded-2xl border border-gray-200 bg-white p-5 shadow-2xs">
          <h2 className="text-sm font-bold text-[#324158] flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-indigo-600" />
            Course &amp; Syllabus Setup
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Assessment Type</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 focus:border-[#324158] focus:outline-none"
              >
                {ASSESSMENT_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Semester / Year</label>
              <select
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 focus:border-[#324158] focus:outline-none"
              >
                {["Sem I", "Sem II", "Sem III", "Sem IV", "Sem V", "Sem VI", "Sem VII", "Sem VIII", "FY", "SY", "TY", "Final Year"].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Subject / Course Name *</label>
              <input
                type="text"
                placeholder="e.g. Data Structures & Algorithms"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 focus:border-[#324158] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Exam Title</label>
              <input
                type="text"
                placeholder="Auto-filled or custom title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 focus:border-[#324158] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Duration (mins)</label>
              <input
                type="number"
                min={5}
                max={300}
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value))}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 focus:border-[#324158] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Passing %</label>
              <input
                type="number"
                min={1}
                max={100}
                value={passingPercentage}
                onChange={(e) => setPassingPercentage(Number(e.target.value))}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 focus:border-[#324158] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Difficulty</label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as "easy" | "medium" | "hard")}
                className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 focus:border-[#324158] focus:outline-none"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard / End-Sem</option>
              </select>
            </div>
          </div>

          <div className="text-xs">
            <label className="block font-semibold text-gray-700 mb-1">
              Syllabus Units / Topics *
            </label>
            <input
              type="text"
              placeholder="e.g. Trees, AVL Rotations, Graph BFS/DFS, Shortest Path"
              value={topicsInput}
              onChange={(e) => setTopicsInput(e.target.value)}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 focus:border-[#324158] focus:outline-none"
            />
          </div>

          {/* Syllabus PDF Upload */}
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3.5 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[#324158] font-semibold">
                <FileUp className="h-4 w-4 text-indigo-600" />
                <span>Optional: Upload Course Syllabus PDF</span>
              </div>
              <input
                ref={pdfInputRef}
                type="file"
                accept=".pdf"
                className="hidden"
                onChange={(e) => handleSyllabusUpload(e.target.files?.[0])}
              />
              <button
                type="button"
                disabled={uploadingPdf}
                onClick={() => pdfInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-[#324158] hover:bg-gray-100 cursor-pointer disabled:opacity-60"
              >
                {uploadingPdf ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
                <span>{pdfFileName ? "Replace PDF" : "Upload Syllabus PDF"}</span>
              </button>
            </div>
            {pdfFileName && (
              <p className="text-[11px] text-emerald-700 font-medium">
                Loaded: {pdfFileName}
              </p>
            )}
            {detectedTopics.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {detectedTopics.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() =>
                      setTopicsInput((prev) =>
                        prev.includes(t) ? prev : prev ? `${prev}, ${t}` : t
                      )
                    }
                    className="rounded-full bg-white border border-indigo-200 px-2 py-0.5 text-[10px] font-medium text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                  >
                    + {t}
                  </button>
                ))}
              </div>
            )}
          </div>

          <ExamAboutField value={aboutExam} onChange={setAboutExam} />

          <div className="text-xs">
            <label className="block font-semibold text-gray-700 mb-1">
              Custom Instructions / Exam Pattern Notes (Optional)
            </label>
            <textarea
              rows={2}
              placeholder="e.g. Focus on numerical derivation problems, time complexity analysis, and practical edge cases..."
              value={customInstructions}
              onChange={(e) => setCustomInstructions(e.target.value)}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 focus:border-[#324158] focus:outline-none"
            />
          </div>
        </div>

        {/* Right: Blueprint + Coding Question Generator */}
        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-2xs space-y-4">
            <h2 className="text-sm font-bold text-[#324158] flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              AI Question Paper Blueprint
            </h2>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-gray-600 mb-1">Single-Choice MCQ</label>
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={bpMcq}
                  onChange={(e) => setBpMcq(Number(e.target.value))}
                  className="w-full rounded-lg border border-gray-200 px-3 py-1.5"
                />
              </div>
              <div>
                <label className="block font-semibold text-gray-600 mb-1">Multi-Correct MCQ</label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={bpMulti}
                  onChange={(e) => setBpMulti(Number(e.target.value))}
                  className="w-full rounded-lg border border-gray-200 px-3 py-1.5"
                />
              </div>
              <div>
                <label className="block font-semibold text-gray-600 mb-1">True / False</label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={bpTrueFalse}
                  onChange={(e) => setBpTrueFalse(Number(e.target.value))}
                  className="w-full rounded-lg border border-gray-200 px-3 py-1.5"
                />
              </div>
              <div>
                <label className="block font-semibold text-gray-600 mb-1">Fill in Blanks</label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={bpFillBlanks}
                  onChange={(e) => setBpFillBlanks(Number(e.target.value))}
                  className="w-full rounded-lg border border-gray-200 px-3 py-1.5"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold text-gray-600 mb-1">Descriptive / Long Answer</label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={bpDescriptive}
                  onChange={(e) => setBpDescriptive(Number(e.target.value))}
                  className="w-full rounded-lg border border-gray-200 px-3 py-1.5"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={generating || isQuotaReached}
              onClick={handleGenerateQuestions}
              style={{ backgroundColor: themeColor }}
              className="flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold text-white shadow-sm hover:opacity-95 cursor-pointer disabled:opacity-50"
            >
              {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              <span>{generating ? "Generating Questions..." : "Generate Theory / Objective Questions"}</span>
            </button>
          </div>

          {/* Optional Coding Lab Addon */}
          <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-2xs space-y-3">
            <h3 className="text-xs font-bold text-[#324158] flex items-center gap-2">
              <Code2 className="h-4 w-4 text-emerald-600" />
              Optional: Add AI Lab Coding Problem
            </h3>
            <textarea
              rows={2}
              placeholder="e.g. Implement Binary Search Tree insertion and inorder traversal..."
              value={codingPrompt}
              onChange={(e) => setCodingPrompt(e.target.value)}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-xs focus:border-[#324158] focus:outline-none"
            />
            <button
              type="button"
              disabled={generatingCoding || isQuotaReached}
              onClick={handleGenerateCodingQuestion}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer disabled:opacity-60"
            >
              {generatingCoding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              <span>{generatingCoding ? "Building Coding Problem..." : "Add Coding Problem"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Review & Publish */}
      <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-2xs space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-gray-100 pb-4">
          <div>
            <h2 className="text-sm font-bold text-[#324158]">
              Question Paper Preview ({questions.length} Questions • {totalQuestionMarks} Marks)
            </h2>
            <p className="text-[11px] text-gray-500">
              Review generated questions, edit marks or wording, then save draft or publish immediately.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={savingExam !== null || questions.length === 0 || isQuotaReached}
              onClick={() => handleSaveExam("draft")}
              className="rounded-lg border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer disabled:opacity-50"
            >
              {savingExam === "draft" ? "Saving..." : "Save Draft"}
            </button>
            <button
              type="button"
              disabled={savingExam !== null || questions.length === 0 || isQuotaReached}
              style={{ backgroundColor: themeColor }}
              className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 cursor-pointer disabled:opacity-50"
              onClick={() => handleSaveExam("active")}
            >
              {savingExam === "active" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              <span>{savingExam === "active" ? "Publishing..." : "Publish Exam"}</span>
            </button>
          </div>
        </div>

        {questions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50/50 p-8 text-center text-xs text-gray-500">
            Configure your subject, topics, and question blueprint above, then click Generate to build your departmental question paper.
          </div>
        ) : (
          <div className="space-y-3">
            {questions.map((q, idx) => (
              <div
                key={q.id || idx}
                className="rounded-xl border border-gray-200 bg-gray-50/50 p-4 space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-[#324158] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                      Q{idx + 1}
                    </span>
                    <span className="rounded bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-semibold uppercase text-indigo-700">
                      {q.type}
                    </span>
                    {q.title && q.type === "coding" && (
                      <span className="font-bold text-[#324158]">{q.title}</span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="text-[11px] text-gray-500 flex items-center gap-1">
                      Marks:
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={q.marks}
                        onChange={(e) => {
                          const val = Math.max(1, Number(e.target.value) || 1)
                          setQuestions((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, marks: val } : item))
                          )
                        }}
                        className="w-14 rounded border border-gray-200 bg-white px-2 py-0.5 text-center font-semibold text-[#324158]"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setQuestions((prev) => prev.filter((_, i) => i !== idx))}
                      className="rounded p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Remove question"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <textarea
                  rows={q.type === "coding" ? 4 : 2}
                  value={q.questionText}
                  onChange={(e) =>
                    setQuestions((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, questionText: e.target.value } : item))
                    )
                  }
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-[#324158] focus:border-[#324158] focus:outline-none"
                />

                {Array.isArray(q.options) && q.options.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                    {q.options.map((opt, oIdx) => (
                      <div
                        key={oIdx}
                        className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[11px] text-gray-700"
                      >
                        <strong>{String.fromCharCode(65 + oIdx)}.</strong> {opt}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

