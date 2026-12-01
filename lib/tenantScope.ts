export type OrgKind = "coaching" | "college"

export interface TenantSessionLike {
  id?: string
  email?: string
  role?: string
  instituteId?: string
  instituteName?: string
  instituteCode?: string
  organizationType?: OrgKind | string
  departmentId?: string
  departmentName?: string
  departmentCode?: string
}

export function normalizeOrganizationType(raw?: unknown): OrgKind {
  return String(raw || "").trim().toLowerCase() === "college" ? "college" : "coaching"
}

export function isSuperAdminSession(session?: TenantSessionLike | null): boolean {
  if (!session) return false
  return !session.instituteId && (session.role === "super_admin" || session.role === "admin")
}

export function isDepartmentSession(session?: TenantSessionLike | null): boolean {
  if (!session) return false
  return session.role === "department" && Boolean(session.departmentId)
}

export function isOrganizationAdminSession(session?: TenantSessionLike | null): boolean {
  if (!session) return false
  return Boolean(
    session.instituteId ||
      session.role === "institute" ||
      session.role === "coaching_institute" ||
      session.role === "department"
  )
}

export function isCollegeAdminSession(session?: TenantSessionLike | null): boolean {
  if (!session) return false
  return (
    isOrganizationAdminSession(session) &&
    !isDepartmentSession(session) &&
    normalizeOrganizationType(session.organizationType) === "college"
  )
}

export function canManageExamsSession(session?: TenantSessionLike | null): boolean {
  if (!session) return false
  if (isSuperAdminSession(session)) return true
  if (isDepartmentSession(session)) return true
  return (
    isOrganizationAdminSession(session) &&
    normalizeOrganizationType(session.organizationType) !== "college"
  )
}

export function buildScopedExamQuery(
  session: TenantSessionLike,
  options: { filterDepartmentId?: string | null } = {}
): Record<string, unknown> {
  if (isSuperAdminSession(session)) {
    return options.filterDepartmentId ? { departmentId: options.filterDepartmentId } : {}
  }

  if (isDepartmentSession(session)) {
    return {
      instituteId: session.instituteId,
      departmentId: session.departmentId,
    }
  }

  const base: Record<string, unknown> = session.instituteId
    ? { $or: [{ instituteId: session.instituteId }, { createdBy: session.id }] }
    : { $or: [{ createdBy: session.id }, { sharedWith: session.email }] }

  if (options.filterDepartmentId) {
    return {
      $and: [base, { departmentId: options.filterDepartmentId }],
    }
  }
  return base
}

export function buildScopedStudentQuery(
  session: TenantSessionLike,
  options: { filterDepartmentId?: string | null } = {}
): Record<string, unknown> {
  const filter: Record<string, unknown> = { role: "student" }
  if (session.instituteId) {
    filter.instituteId = session.instituteId
  }
  if (isDepartmentSession(session)) {
    filter.departmentId = session.departmentId
  } else if (options.filterDepartmentId) {
    filter.departmentId = options.filterDepartmentId
  }
  return filter
}

export interface TenantFeatureAccess {
  organizationType: OrgKind
  isDepartment: boolean
  isCollegeAdmin: boolean
  hasDepartmentsAccess: boolean
  hasExamAccess: boolean
  hasCompetitiveAccess: boolean
  hasOtherExamsAccess: boolean
  hasDepartmentalExamsAccess: boolean
  hasAspirantsAccess: boolean
  hasResultsAccess: boolean
  canEditBranding: boolean
}

/**
 * Resolves exact navigation & API capabilities across Coaching Institute, College Admin,
 * and Department Coordinator logins without leaking coaching-only (NEET/JEE, UPSC/Other Exams)
 * modules into Colleges/Departments or exam creation into College Admin.
 */
export function resolveTenantFeatureAccess(params: {
  organizationType?: unknown
  role?: string
  departmentId?: string
  isExpired?: boolean
  rawExamTypes?: string[]
  features?: {
    neetJeeGenerator?: boolean
    aspirantsManagement?: boolean
    departmentalExams?: boolean
    customLogo?: boolean
    customThemeColor?: boolean
  } | null
}): TenantFeatureAccess {
  const organizationType = normalizeOrganizationType(params.organizationType)
  const isDepartment = params.role === "department" && Boolean(params.departmentId)
  const isCollegeAdmin = organizationType === "college" && !isDepartment
  const expired = Boolean(params.isExpired)
  const features = params.features || {}

  if (organizationType === "college") {
    const hasAspirants = !expired && features.aspirantsManagement !== false
    return {
      organizationType,
      isDepartment,
      isCollegeAdmin,
      hasDepartmentsAccess: !expired && isCollegeAdmin,
      hasExamAccess: !expired && isDepartment,
      hasCompetitiveAccess: false,
      hasOtherExamsAccess: false,
      hasDepartmentalExamsAccess: !expired && isDepartment && features.departmentalExams !== false,
      hasAspirantsAccess: hasAspirants,
      hasResultsAccess: !expired,
      canEditBranding: !expired && isCollegeAdmin,
    }
  }

  const rawExamTypes = Array.isArray(params.rawExamTypes)
    ? params.rawExamTypes.map((t) => String(t).trim().toUpperCase())
    : ["COMPETITIVE", "OTHER", "ASPIRANTS"]

  const hasCompetitive =
    !expired &&
    rawExamTypes.some((t) =>
      ["COMPETITIVE", "NEET", "JEE_MAIN", "JEE_ADVANCED", "MHT_CET", "CBSE_BOARD"].includes(t)
    ) &&
    features.neetJeeGenerator !== false

  const hasOther = !expired && rawExamTypes.some((t) => ["OTHER", "OTHER_EXAMS"].includes(t))

  const hasAspirants =
    !expired &&
    features.aspirantsManagement !== false &&
    (rawExamTypes.some((t) => ["ASPIRANTS", "STUDENTS"].includes(t)) ||
      (features.aspirantsManagement === undefined &&
        !rawExamTypes.some((t) => ["COMPETITIVE", "OTHER"].includes(t))))

  return {
    organizationType,
    isDepartment: false,
    isCollegeAdmin: false,
    hasDepartmentsAccess: false,
    hasExamAccess: !expired,
    hasCompetitiveAccess: hasCompetitive,
    hasOtherExamsAccess: hasOther,
    hasDepartmentalExamsAccess: false,
    hasAspirantsAccess: hasAspirants,
    hasResultsAccess: !expired,
    canEditBranding: !expired,
  }
}

