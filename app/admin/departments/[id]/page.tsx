"use client"

import { use, useEffect, useState } from "react"
import Link from "next/link"
import {
  ArrowLeft,
  BarChart2,
  Copy,
  FileText,
  GraduationCap,
  Loader2,
  Mail,
  Users,
} from "lucide-react"
import { toast } from "sonner"

interface DepartmentDetailPayload {
  department: {
    _id: string
    name: string
    code: string
    description?: string
    hodName: string
    hodEmail: string
    status: "active" | "suspended"
  }
  exams: Array<{
    _id: string
    title: string
    subject?: string
    class?: string
    examType?: string
    duration: number
    totalMarks: number
    status: string
    attemptCount: number
    createdAt: string
  }>
  students: Array<{
    _id: string
    name: string
    email: string
    rollNumber?: string
    phone?: string
    batch?: string
    status?: string
  }>
  results: Array<{
    _id: string
    examId: string
    examTitle: string
    studentName: string
    studentEmail: string
    rollNumber?: string
    score: number
    totalMarks: number
    percentage: number
    status: string
    submittedAt?: string
  }>
}

export default function DepartmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = use(params)
  const [data, setData] = useState<DepartmentDetailPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [activeTab, setActiveTab] = useState<"exams" | "students" | "results">("exams")

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true)
        const res = await fetch(`/api/admin/departments/${id}`, { credentials: "include" })
        const json = await res.json()
        if (!res.ok) {
          setError(json.error || "Failed to load department details.")
          return
        }
        setData(json)
      } catch {
        setError("Network error while loading department details.")
      } finally {
        setLoading(false)
      }
    }
    void load()
  }, [id])

  const copyPortalUrl = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/department/login`)
      toast.success("Department login URL copied!")
    } catch {
      toast.error("Failed to copy URL")
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#324158]" />
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <p className="text-sm font-bold text-red-800">{error || "Department not found"}</p>
          <Link
            href="/admin/departments"
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#324158] px-4 py-2 text-xs font-semibold text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Departments
          </Link>
        </div>
      </div>
    )
  }

  const { department, exams, students, results } = data

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Top Breadcrumb + Header */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-xs space-y-4">
        <Link
          href="/admin/departments"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-[#324158]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to All Departments
        </Link>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-[#324158] px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                {department.code}
              </span>
              <h1 className="text-xl font-bold text-[#324158]">{department.name}</h1>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                  department.status === "active"
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : "bg-rose-50 text-rose-700 border border-rose-200"
                }`}
              >
                {department.status}
              </span>
            </div>
            {department.description && (
              <p className="mt-1 text-xs text-gray-500">{department.description}</p>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-gray-600">
              <span className="inline-flex items-center gap-1.5">
                <GraduationCap className="h-3.5 w-3.5 text-[#324158]" />
                HOD: <strong>{department.hodName}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 text-gray-400" />
                {department.hodEmail}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={copyPortalUrl}
              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-semibold text-[#324158] hover:bg-gray-100 cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy Department Login URL
            </button>
            <Link
              href={`/admin/results?departmentId=${department._id}`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#324158] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1e2834]"
            >
              <BarChart2 className="h-3.5 w-3.5" />
              Full Results View
            </Link>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 pb-3">
        {[
          { key: "exams" as const, label: `Exams (${exams.length})`, icon: FileText },
          { key: "students" as const, label: `Students (${students.length})`, icon: Users },
          { key: "results" as const, label: `Recent Results (${results.length})`, icon: BarChart2 },
        ].map((tab) => {
          const Icon = tab.icon
          const active = activeTab === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? "bg-[#324158] text-white shadow-2xs"
                  : "bg-white border border-gray-200 text-gray-600 hover:bg-gray-50"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          )
        })}
      </div>

      {/* Tab Content: Exams (Read-Only Monitoring) */}
      {activeTab === "exams" && (
        <div className="rounded-2xl border border-gray-200 bg-white overflow-hidden shadow-2xs">
          {exams.length === 0 ? (
            <div className="p-8 text-center text-xs text-gray-500">
              No exams created by this department yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 border-b border-gray-200 text-[11px] uppercase text-gray-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Exam Title</th>
                    <th className="px-4 py-3 font-semibold">Subject / Class</th>
                    <th className="px-4 py-3 font-semibold">Category</th>
                    <th className="px-4 py-3 font-semibold">Duration / Marks</th>
                    <th className="px-4 py-3 font-semibold">Attempts</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {exams.map((exam) => (
                    <tr key={exam._id} className="hover:bg-gray-50/70">
                      <td className="px-4 py-3 font-semibold text-[#324158]">{exam.title}</td>
                      <td className="px-4 py-3 text-gray-600">
                        {exam.subject || "General"}
                        {exam.class ? ` • ${exam.class}` : ""}
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                          {exam.examType || "STANDARD"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        {exam.duration} min • {exam.totalMarks} marks
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#324158]">{exam.attemptCount}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            exam.status === "active"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-gray-100 text-gray-600"
                          }`}
                        >
                          {exam.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab Content: Students */}
      {activeTab === "students" && (
        <div className="rounded-2xl border border-gray-200 bg-white overflow-hidden shadow-2xs">
          {students.length === 0 ? (
            <div className="p-8 text-center text-xs text-gray-500">
              No students enrolled in this department yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 border-b border-gray-200 text-[11px] uppercase text-gray-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Student</th>
                    <th className="px-4 py-3 font-semibold">Roll No</th>
                    <th className="px-4 py-3 font-semibold">Email</th>
                    <th className="px-4 py-3 font-semibold">Batch / Sem</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {students.map((stu) => (
                    <tr key={stu._id} className="hover:bg-gray-50/70">
                      <td className="px-4 py-3 font-semibold text-[#324158]">{stu.name}</td>
                      <td className="px-4 py-3 font-mono text-gray-600">{stu.rollNumber || "—"}</td>
                      <td className="px-4 py-3 text-gray-600">{stu.email}</td>
                      <td className="px-4 py-3 text-gray-600">{stu.batch || "—"}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            stu.status === "inactive"
                              ? "bg-rose-50 text-rose-700"
                              : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {stu.status || "active"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab Content: Results */}
      {activeTab === "results" && (
        <div className="rounded-2xl border border-gray-200 bg-white overflow-hidden shadow-2xs">
          {results.length === 0 ? (
            <div className="p-8 text-center text-xs text-gray-500">
              No submitted exam attempts recorded for this department yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 border-b border-gray-200 text-[11px] uppercase text-gray-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Student</th>
                    <th className="px-4 py-3 font-semibold">Roll No</th>
                    <th className="px-4 py-3 font-semibold">Exam</th>
                    <th className="px-4 py-3 font-semibold">Score</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {results.map((r) => (
                    <tr key={r._id} className="hover:bg-gray-50/70">
                      <td className="px-4 py-3 font-semibold text-[#324158]">{r.studentName}</td>
                      <td className="px-4 py-3 font-mono text-gray-600">{r.rollNumber || "—"}</td>
                      <td className="px-4 py-3 text-gray-700">{r.examTitle}</td>
                      <td className="px-4 py-3 font-semibold text-[#324158]">
                        {r.score} / {r.totalMarks} ({r.percentage}%)
                      </td>
                      <td className="px-4 py-3 capitalize text-gray-600">{r.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

