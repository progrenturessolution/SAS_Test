export type ResultExportSort = "latest" | "score_desc" | "name_asc"

export interface ExportableResultRow {
  _id: string
  examId?: string
  examTitle: string
  examSubject?: string
  studentName: string
  studentEmail?: string
  studentPhone?: string
  rollNumber?: string
  candidateType?: "institute" | "public"
  score?: number
  maxScore?: number
  percentage?: number
  passed?: boolean
  status?: string
  submittedAt?: string
  proctoring?: { warnings?: number; autoSubmitted?: boolean }
  isGraded?: boolean
}

export interface ResultExportSummary {
  totalStudents: number
  passedCount: number
  failedCount: number
  gradedCount: number
  pendingCount: number
  passRate: number
  averagePercentage: number
  highestPercentage: number
  lowestPercentage: number
}

/**
 * Filters exported student results by the active search query (name, roll, email, phone, exam, or subject).
 */
export function filterResultsByQuery<T extends ExportableResultRow>(
  rows: T[],
  searchQuery: string
): T[] {
  const q = String(searchQuery || "").trim().toLowerCase()
  if (!q) return [...rows]

  return rows.filter((r) =>
    Boolean(
      r.studentName?.toLowerCase().includes(q) ||
      r.rollNumber?.toLowerCase().includes(q) ||
      r.studentEmail?.toLowerCase().includes(q) ||
      r.studentPhone?.toLowerCase().includes(q) ||
      r.examTitle?.toLowerCase().includes(q) ||
      r.examSubject?.toLowerCase().includes(q)
    )
  )
}

/**
 * Sorts student results deterministically for PDF export sheets.
 */
export function sortResultsForExport<T extends ExportableResultRow>(
  rows: T[],
  sortBy: ResultExportSort
): T[] {
  const copy = [...rows]
  if (sortBy === "score_desc") {
    return copy.sort((a, b) => {
      const pctDiff = (Number(b.percentage) || 0) - (Number(a.percentage) || 0)
      if (pctDiff !== 0) return pctDiff
      const scoreDiff = (Number(b.score) || 0) - (Number(a.score) || 0)
      if (scoreDiff !== 0) return scoreDiff
      return String(a.studentName || "").localeCompare(String(b.studentName || ""))
    })
  }
  if (sortBy === "name_asc") {
    return copy.sort((a, b) =>
      String(a.studentName || "").localeCompare(String(b.studentName || ""))
    )
  }
  // "latest"
  return copy.sort((a, b) => {
    const tA = a.submittedAt ? new Date(a.submittedAt).getTime() : 0
    const tB = b.submittedAt ? new Date(b.submittedAt).getTime() : 0
    return tB - tA
  })
}

/**
 * Computes summary metrics for the header strip of an extracted PDF result report.
 */
export function computeResultExportSummary(rows: ExportableResultRow[]): ResultExportSummary {
  const totalStudents = rows.length
  if (totalStudents === 0) {
    return {
      totalStudents: 0,
      passedCount: 0,
      failedCount: 0,
      gradedCount: 0,
      pendingCount: 0,
      passRate: 0,
      averagePercentage: 0,
      highestPercentage: 0,
      lowestPercentage: 0,
    }
  }

  let passedCount = 0
  let gradedCount = 0
  let sumPct = 0
  let highestPercentage = Number.NEGATIVE_INFINITY
  let lowestPercentage = Number.POSITIVE_INFINITY

  for (const r of rows) {
    if (r.passed) passedCount++
    if (r.isGraded) gradedCount++
    const pct = Number(r.percentage ?? 0)
    sumPct += pct
    if (pct > highestPercentage) highestPercentage = pct
    if (pct < lowestPercentage) lowestPercentage = pct
  }

  return {
    totalStudents,
    passedCount,
    failedCount: totalStudents - passedCount,
    gradedCount,
    pendingCount: totalStudents - gradedCount,
    passRate: Math.round((passedCount / totalStudents) * 100),
    averagePercentage: Math.round(sumPct / totalStudents),
    highestPercentage: Number.isFinite(highestPercentage) ? highestPercentage : 0,
    lowestPercentage: Number.isFinite(lowestPercentage) ? lowestPercentage : 0,
  }
}

/**
 * Formats a clean filesystem/PDF-safe document title using organization and exam names.
 */
export function buildResultPdfDocumentTitle(organizationName: string, examTitle?: string): string {
  const org = String(organizationName || "Organization").trim().replace(/[\\/:*?"<>|]+/g, "-")
  const exam = String(examTitle || "All Exam Results").trim().replace(/[\\/:*?"<>|]+/g, "-")
  return `${org} - ${exam} - Results`
}

export interface ResultsPaginationParams {
  fetchAll: boolean
  page: number
  limit: number
  skip: number
}

/**
 * Resolves pagination options for GET /api/admin/results.
 * Returns all records unless `page` or a numeric `limit` is explicitly requested without `all=1`.
 */
export function resolveResultsPagination(searchParams: URLSearchParams): ResultsPaginationParams {
  const allParam = searchParams.get("all")
  const limitParam = searchParams.get("limit")
  const pageParam = searchParams.get("page")

  const hasExplicitPagination =
    pageParam !== null || (limitParam !== null && limitParam !== "all")
  const fetchAll = allParam === "1" || limitParam === "all" || !hasExplicitPagination

  const page = Math.max(1, parseInt(pageParam || "1", 10) || 1)
  const rawLimit = parseInt(limitParam || "50", 10)
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 50
  const skip = (page - 1) * limit

  return { fetchAll, page, limit, skip }
}

export interface PaginatedSliceResult<T> {
  items: T[]
  currentPage: number
  totalPages: number
  startIndex: number
  endIndex: number
}

/**
 * Slices filtered results for optional UI pagination while preserving a full-list mode ("all").
 */
export function paginateResultsSlice<T>(
  rows: T[],
  page: number,
  rowsPerPage: "all" | number
): PaginatedSliceResult<T> {
  const total = rows.length
  if (total === 0) {
    return { items: [], currentPage: 1, totalPages: 1, startIndex: 0, endIndex: 0 }
  }
  if (rowsPerPage === "all" || rowsPerPage <= 0) {
    return {
      items: rows,
      currentPage: 1,
      totalPages: 1,
      startIndex: 1,
      endIndex: total,
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / rowsPerPage))
  const currentPage = Math.min(Math.max(1, Math.floor(page) || 1), totalPages)
  const offset = (currentPage - 1) * rowsPerPage
  const items = rows.slice(offset, offset + rowsPerPage)

  return {
    items,
    currentPage,
    totalPages,
    startIndex: offset + 1,
    endIndex: offset + items.length,
  }
}

