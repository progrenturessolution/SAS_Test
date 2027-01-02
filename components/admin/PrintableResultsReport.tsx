"use client"

import { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { Building2, FileText, Printer, X } from "lucide-react"
import {
  buildResultPdfDocumentTitle,
  computeResultExportSummary,
  sortResultsForExport,
  type ExportableResultRow,
  type ResultExportSort,
} from "@/lib/resultExportHelpers"

interface PrintableResultsReportProps {
  isOpen: boolean
  onClose: () => void
  results: ExportableResultRow[]
  organizationName: string
  organizationCode?: string
  organizationLogo?: string | null
  themeColor?: string
  examTitle?: string
  candidateScopeLabel?: string
  searchFilter?: string
}

export function PrintableResultsReport({
  isOpen,
  onClose,
  results,
  organizationName,
  organizationCode,
  organizationLogo,
  themeColor = "#324158",
  examTitle,
  candidateScopeLabel = "All Candidates",
  searchFilter,
}: PrintableResultsReportProps) {
  const [mounted, setMounted] = useState(false)
  const [customOrgName, setCustomOrgName] = useState(organizationName || "Organization")
  const [sortBy, setSortBy] = useState<ResultExportSort>("score_desc")
  const [showContact, setShowContact] = useState(true)
  const [showWarnings, setShowWarnings] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (organizationName) {
      setCustomOrgName(organizationName)
    }
  }, [organizationName])

  useEffect(() => {
    if (!isOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    document.body.style.overflow = "hidden"
    document.body.classList.add("printing-results-report")
    return () => {
      window.removeEventListener("keydown", onKey)
      document.body.style.overflow = ""
      document.body.classList.remove("printing-results-report")
    }
  }, [isOpen, onClose])

  const sortedResults = useMemo(
    () => sortResultsForExport(results, sortBy),
    [results, sortBy]
  )

  const summary = useMemo(
    () => computeResultExportSummary(sortedResults),
    [sortedResults]
  )

  const hasMultipleExams = useMemo(() => {
    if (!examTitle) {
      return new Set(sortedResults.map((r) => r.examId || r.examTitle)).size > 1
    }
    return false
  }, [examTitle, sortedResults])

  if (!isOpen || !mounted) return null

  const effectiveOrgName = customOrgName.trim() || organizationName || "Organization"
  const activeAccentColor = themeColor || "#324158"
  const resolvedExamTitle =
    examTitle ||
    (!hasMultipleExams && sortedResults[0]?.examTitle) ||
    "All Examinations Summary"

  const generatedAtLabel = new Date().toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })

  const handleSavePdf = () => {
    const previousTitle = document.title
    document.title = buildResultPdfDocumentTitle(effectiveOrgName, resolvedExamTitle)
    const restoreTitle = () => {
      document.title = previousTitle
      window.removeEventListener("afterprint", restoreTitle)
    }
    window.addEventListener("afterprint", restoreTitle)
    window.print()
    window.setTimeout(restoreTitle, 1500)
  }

  return createPortal(
    <div
      id="printable-results-portal-root"
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/70 backdrop-blur-xs flex flex-col items-center p-0 sm:p-4 md:p-6 print:static print:inset-auto print:z-auto print:bg-white print:p-0 print:m-0 print:overflow-visible print:block"
    >
      {/* ─── Control Bar (Screen Only, Hidden on Print/PDF) ─── */}
      <div className="no-print w-full max-w-5xl bg-white border border-slate-200 rounded-b-2xl sm:rounded-2xl shadow-xl p-3.5 sm:p-4 mb-4 sticky top-0 sm:top-2 z-10 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-xl text-white flex items-center justify-center shadow-xs shrink-0"
              style={{ backgroundColor: activeAccentColor }}
            >
              <FileText className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-slate-900">
                Extract Student Results (PDF Report)
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500">
                {sortedResults.length} student {sortedResults.length === 1 ? "result" : "results"} ready • Choose{" "}
                <strong className="font-semibold text-slate-700">Save as PDF</strong> in the print dialog
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            <button
              type="button"
              onClick={handleSavePdf}
              className="px-4 py-2 rounded-xl bg-primary hover:opacity-90 text-white font-semibold text-xs sm:text-sm flex items-center gap-2 shadow-sm transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Save PDF / Print</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              title="Close PDF Preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Report Formatting Options */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <label className="text-slate-500 font-medium shrink-0">Organization Name:</label>
              <input
                type="text"
                value={customOrgName}
                onChange={(e) => setCustomOrgName(e.target.value)}
                placeholder="Enter organization name..."
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-800 w-48 sm:w-56 focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <label className="text-slate-500 font-medium shrink-0">Sort By:</label>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as ResultExportSort)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-800 font-medium cursor-pointer focus:outline-none focus:ring-1 focus:ring-slate-900"
              >
                <option value="score_desc">Merit / Rank (Highest Score)</option>
                <option value="latest">Submitted Time (Latest First)</option>
                <option value="name_asc">Student Name (A - Z)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-1.5 text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showContact}
                onChange={(e) => setShowContact(e.target.checked)}
                className="rounded text-slate-900 w-3.5 h-3.5"
              />
              <span>Show Email &amp; Phone</span>
            </label>

            <label className="flex items-center gap-1.5 text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showWarnings}
                onChange={(e) => setShowWarnings(e.target.checked)}
                className="rounded text-slate-900 w-3.5 h-3.5"
              />
              <span>Show Warnings</span>
            </label>
          </div>
        </div>
      </div>

      {/* ─── Printable A4 Result Sheet ─── */}
      <div
        id="printable-results-document"
        className="w-full max-w-5xl bg-white text-slate-900 shadow-2xl rounded-none sm:rounded-xl p-6 sm:p-10 mb-10 border border-slate-200 print:border-none print:shadow-none print:p-0 print:m-0 print:max-w-none print:w-full"
      >
        <table className="w-full table-fixed border-collapse">
          <thead className="hidden print:table-header-group">
            <tr>
              <td className="h-[10mm] p-0 border-0" />
            </tr>
          </thead>
          <tfoot className="hidden print:table-footer-group">
            <tr>
              <td className="h-[12mm] p-0 border-0" />
            </tr>
          </tfoot>
          <tbody>
            <tr>
              <td className="p-0 border-0 align-top print:px-[12mm]">
        {/* Organization Letterhead Header */}
        <header
          className="pb-4 mb-5 border-b-2"
          style={{ borderBottomColor: activeAccentColor }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              {organizationLogo ? (
                <div className="p-1.5 rounded-lg border border-slate-200 bg-white shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={organizationLogo}
                    alt={effectiveOrgName}
                    className="h-11 max-w-[140px] w-auto object-contain"
                  />
                </div>
              ) : (
                <div
                  className="w-11 h-11 rounded-xl text-white flex items-center justify-center shrink-0 font-bold text-base"
                  style={{ backgroundColor: activeAccentColor }}
                >
                  {effectiveOrgName.charAt(0).toUpperCase() || <Building2 className="w-5 h-5" />}
                </div>
              )}

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-bold uppercase tracking-wide text-slate-900 break-words">
                    {effectiveOrgName}
                  </h1>
                  {organizationCode && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                      {organizationCode}
                    </span>
                  )}
                </div>
                <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-widest text-slate-500 mt-0.5">
                  Official Examination Result Statement
                </p>
              </div>
            </div>

            <div className="sm:text-right shrink-0 space-y-1">
              <span
                className="inline-block text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded text-white"
                style={{ backgroundColor: activeAccentColor }}
              >
                {resolvedExamTitle}
              </span>
              <p className="text-[11px] text-slate-500">
                Generated: <strong className="text-slate-700 font-semibold">{generatedAtLabel}</strong>
              </p>
            </div>
          </div>

          {/* Exam Scope Metadata Strip */}
          <div className="mt-4 pt-3 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[11px] text-slate-700">
            <div>
              <span className="text-slate-500">Examination:</span>{" "}
              <strong className="font-semibold text-slate-900">{resolvedExamTitle}</strong>
            </div>
            <div>
              <span className="text-slate-500">Candidate Scope:</span>{" "}
              <strong className="font-semibold text-slate-900">{candidateScopeLabel}</strong>
            </div>
            <div>
              <span className="text-slate-500">Sort Order:</span>{" "}
              <strong className="font-semibold text-slate-900">
                {sortBy === "score_desc"
                  ? "Merit / Rank"
                  : sortBy === "name_asc"
                  ? "Name (A–Z)"
                  : "Latest Submission"}
              </strong>
            </div>
            <div>
              <span className="text-slate-500">Search Filter:</span>{" "}
              <strong className="font-semibold text-slate-900">
                {searchFilter?.trim() ? `"${searchFilter.trim()}"` : "None"}
              </strong>
            </div>
          </div>
        </header>

        {/* Summary KPI Strip */}
        <section className="grid grid-cols-4 gap-2.5 mb-5 print-avoid-break">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Total Students
            </p>
            <p className="text-lg font-bold text-slate-900 mt-0.5">{summary.totalStudents}</p>
            <p className="text-[10px] text-slate-500">
              {summary.gradedCount} graded • {summary.pendingCount} pending
            </p>
          </div>

          <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2.5 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-800">
              Passed
            </p>
            <p className="text-lg font-bold text-emerald-800 mt-0.5">{summary.passedCount}</p>
            <p className="text-[10px] text-emerald-700">{summary.passRate}% pass rate</p>
          </div>

          <div className="rounded-lg border border-rose-200 bg-rose-50/60 px-3 py-2.5 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-rose-800">
              Failed
            </p>
            <p className="text-lg font-bold text-rose-800 mt-0.5">{summary.failedCount}</p>
            <p className="text-[10px] text-rose-700">
              {summary.totalStudents > 0 ? 100 - summary.passRate : 0}% below pass mark
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Average Score
            </p>
            <p className="text-lg font-bold text-slate-900 mt-0.5">{summary.averagePercentage}%</p>
            <p className="text-[10px] text-slate-500">Top score: {summary.highestPercentage}%</p>
          </div>
        </section>

        {/* Student Results Table */}
        <section>
          <table className="w-full border-collapse text-[11px] border border-slate-200">
            <thead>
              <tr
                className="text-white text-left"
                style={{ backgroundColor: activeAccentColor }}
              >
                <th className="py-2.5 px-2.5 font-semibold uppercase tracking-wider text-[10px] text-white w-11 text-center border-r border-white/15">
                  {sortBy === "score_desc" ? "Rank" : "Sr."}
                </th>
                <th className="py-2.5 px-3 font-semibold uppercase tracking-wider text-[10px] text-white border-r border-white/15">
                  Student Details
                </th>
                {hasMultipleExams && (
                  <th className="py-2.5 px-3 font-semibold uppercase tracking-wider text-[10px] text-white border-r border-white/15">
                    Examination
                  </th>
                )}
                <th className="py-2.5 px-2.5 font-semibold uppercase tracking-wider text-[10px] text-white text-center border-r border-white/15">
                  Score
                </th>
                <th className="py-2.5 px-2.5 font-semibold uppercase tracking-wider text-[10px] text-white text-center border-r border-white/15">
                  %
                </th>
                <th className="py-2.5 px-2.5 font-semibold uppercase tracking-wider text-[10px] text-white text-center border-r border-white/15">
                  Result
                </th>
                <th className="py-2.5 px-2.5 font-semibold uppercase tracking-wider text-[10px] text-white text-center border-r border-white/15">
                  Grading
                </th>
                {showWarnings && (
                  <th className="py-2.5 px-2.5 font-semibold uppercase tracking-wider text-[10px] text-white text-center border-r border-white/15">
                    Warnings
                  </th>
                )}
                <th className="py-2.5 px-2.5 font-semibold uppercase tracking-wider text-[10px] text-white text-right">
                  Submitted
                </th>
              </tr>
            </thead>

            <tbody>
              {sortedResults.map((row, idx) => {
                const warnings = row.proctoring?.warnings || 0
                const pct = row.percentage ?? 0
                return (
                  <tr
                    key={row._id || idx}
                    className="print-avoid-break border-b border-slate-200 even:bg-slate-50/70"
                  >
                    <td className="py-2 px-2.5 text-center font-bold text-slate-700 border-r border-slate-200/70">
                      {idx + 1}
                    </td>

                    <td className="py-2 px-3 border-r border-slate-200/70">
                      <div className="font-semibold text-slate-900 leading-snug">
                        {row.studentName || "—"}
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        {row.rollNumber && <span>ID: {row.rollNumber}</span>}
                        <span>• {row.candidateType === "public" ? "Public" : "Enrolled"}</span>
                      </div>
                      {showContact && (row.studentEmail || row.studentPhone) && (
                        <div className="text-[10px] text-slate-500 mt-0.5 break-all">
                          {[row.studentEmail, row.studentPhone].filter(Boolean).join(" • ")}
                        </div>
                      )}
                    </td>

                    {hasMultipleExams && (
                      <td className="py-2 px-3 border-r border-slate-200/70">
                        <div className="font-medium text-slate-800 leading-snug">
                          {row.examTitle || "—"}
                        </div>
                        {row.examSubject && (
                          <div className="text-[10px] text-slate-500">{row.examSubject}</div>
                        )}
                      </td>
                    )}

                    <td className="py-2 px-2.5 text-center font-bold text-slate-900 whitespace-nowrap border-r border-slate-200/70">
                      {row.score ?? "—"} / {row.maxScore ?? "—"}
                    </td>

                    <td className="py-2 px-2.5 text-center font-semibold text-slate-800 whitespace-nowrap border-r border-slate-200/70">
                      {pct}%
                    </td>

                    <td className="py-2 px-2.5 text-center border-r border-slate-200/70">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider border ${
                          row.passed
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                            : "bg-rose-50 text-rose-800 border-rose-200"
                        }`}
                      >
                        {row.passed ? "Pass" : "Fail"}
                      </span>
                    </td>

                    <td className="py-2 px-2.5 text-center text-[10px] font-medium text-slate-700 border-r border-slate-200/70">
                      {row.isGraded ? "Graded" : "Pending"}
                    </td>

                    {showWarnings && (
                      <td className="py-2 px-2.5 text-center text-[10px] font-semibold text-slate-700 border-r border-slate-200/70">
                        {warnings}
                      </td>
                    )}

                    <td className="py-2 px-2.5 text-right text-[10px] text-slate-600 whitespace-nowrap">
                      {row.submittedAt
                        ? new Date(row.submittedAt).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })
                        : "—"}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>

        {/* Official Footer & Sign-Off */}
        <footer className="mt-8 pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-end justify-between gap-4 text-[11px] text-slate-500 print-avoid-break">
          <div>
            <p className="font-semibold text-slate-800">{effectiveOrgName}</p>
            <p className="text-[10px] text-slate-500 mt-0.5">
              Official result record generated from {effectiveOrgName} examination portal on{" "}
              {generatedAtLabel}.
            </p>
          </div>

          <div className="sm:text-right pt-4 sm:pt-0">
            <div className="w-48 border-b border-slate-400 sm:ml-auto mb-1" />
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-600">
              Authorized Signatory / Exam Controller
            </p>
          </div>
        </footer>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>,
    document.body
  )
}
