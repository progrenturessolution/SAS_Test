export type OrgKind = "coaching" | "college"

export const COMPETITIVE_SUBJECT_OPTIONS = [
  "Physics",
  "Chemistry",
  "Mathematics",
  "Biology",
] as const

export interface TeamPermissions {
  examAccess: boolean
  competitiveAccess: boolean
  competitiveSubjects?: string[]
  otherExamsAccess: boolean
  aspirantsAccess: boolean
  resultsAccess: boolean
}

export const DEFAULT_TEAM_PERMISSIONS: TeamPermissions = {
  examAccess: false,
  competitiveAccess: false,
  competitiveSubjects: [],
  otherExamsAccess: false,
  aspirantsAccess: false,
  resultsAccess: false,
}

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
  teamPermissions?: Partial<TeamPermissions> | null
}

export function normalizeOrganizationType(raw?: unknown): OrgKind {
  return String(raw || "").trim().toLowerCase() === "college" ? "college" : "coaching"
}

export function normalizeCompetitiveSubjects(raw?: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const picked = new Set<string>()
  for (const item of raw) {
    const clean = String(item || "").trim().toLowerCase()
    if (!clean) continue
    const match = COMPETITIVE_SUBJECT_OPTIONS.find((opt) => opt.toLowerCase() === clean)
    if (match) picked.add(match)
  }
  return COMPETITIVE_SUBJECT_OPTIONS.filter((opt) => picked.has(opt))
}

export function normalizeTeamPermissions(raw?: Partial<TeamPermissions> | null): TeamPermissions {
  const competitiveAccess = Boolean(raw?.competitiveAccess)
  return {
    examAccess: Boolean(raw?.examAccess),
    competitiveAccess,
    competitiveSubjects: competitiveAccess ? normalizeCompetitiveSubjects(raw?.competitiveSubjects) : [],
    otherExamsAccess: Boolean(raw?.otherExamsAccess),
    aspirantsAccess: Boolean(raw?.aspirantsAccess),
    resultsAccess: Boolean(raw?.resultsAccess),
  }
}

export function canTeamMemberAccessCompetitiveSubjects(
  perms: Partial<TeamPermissions> | null | undefined,
  subjects: unknown[]
): boolean {
  const normalized = normalizeTeamPermissions(perms)
  if (!normalized.competitiveAccess) return false
  const allowed = normalized.competitiveSubjects || []
  if (allowed.length === 0) return true

  const cleanedTargets = Array.from(
    new Set(
      subjects
        .flatMap((entry) => String(entry || "").split(/[+,&/]/))
        .map((part) => part.trim())
        .filter(Boolean)
    )
  )
  if (cleanedTargets.length === 0) return false

  return cleanedTargets.every((sub) => {
    const canonical = normalizeCompetitiveSubjects([sub])[0]
    return Boolean(canonical && allowed.includes(canonical))
  })
}

export function extractEntranceSubjectsFromExamPayload(payload: {
  subject?: unknown
  sections?: Array<{ name?: unknown; questions?: Array<{ subject?: unknown }> }>
  settings?: { competitiveGenerator?: { selectedSubjects?: unknown[]; selectedSubject?: unknown } }
}): string[] {
  const subjects: string[] = []
  if (payload.subject) {
    String(payload.subject)
      .split(/[+,&/]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((s) => subjects.push(s))
  }
  const gen = payload.settings?.competitiveGenerator
  if (Array.isArray(gen?.selectedSubjects)) {
    gen.selectedSubjects.forEach((s) => {
      if (s) subjects.push(String(s).trim())
    })
  }
  if (gen?.selectedSubject) {
    subjects.push(String(gen.selectedSubject).trim())
  }
  if (Array.isArray(payload.sections)) {
    for (const sec of payload.sections) {
      const secName = String(sec?.name || "").trim()
      const matchedCatalog = normalizeCompetitiveSubjects([secName])[0]
      if (matchedCatalog) subjects.push(matchedCatalog)
      if (Array.isArray(sec?.questions)) {
        for (const q of sec.questions) {
          if (q?.subject) subjects.push(String(q.subject).trim())
        }
      }
    }
  }
  return Array.from(new Set(subjects.filter(Boolean)))
}

export function hasAnyExamCreationPermission(perms?: Partial<TeamPermissions> | null): boolean {
  const normalized = normalizeTeamPermissions(perms)
  return normalized.examAccess || normalized.competitiveAccess || normalized.otherExamsAccess
}

export function hasAnyTeamPermission(perms?: Partial<TeamPermissions> | null): boolean {
  const normalized = normalizeTeamPermissions(perms)
  return (
    normalized.examAccess ||
    normalized.competitiveAccess ||
    normalized.otherExamsAccess ||
    normalized.aspirantsAccess ||
    normalized.resultsAccess
  )
}

export function canTeamPermissionsAccessExamSource(
  perms: Partial<TeamPermissions> | null | undefined,
  source: "exam" | "entrance" | "other" | "departmental"
): boolean {
  const normalized = normalizeTeamPermissions(perms)
  if (source === "exam") return normalized.examAccess
  if (source === "entrance") return normalized.competitiveAccess
  if (source === "other") return normalized.otherExamsAccess
  return false
}

export function isSuperAdminSession(session?: TenantSessionLike | null): boolean {
  if (!session) return false
  return !session.instituteId && (session.role === "super_admin" || session.role === "admin")
}

export function isDepartmentSession(session?: TenantSessionLike | null): boolean {
  if (!session) return false
  return session.role === "department" && Boolean(session.departmentId)
}

export function isTeamMemberSession(session?: TenantSessionLike | null): boolean {
  if (!session) return false
  return session.role === "team_member" && Boolean(session.instituteId)
}

export function isOrganizationAdminSession(session?: TenantSessionLike | null): boolean {
  if (!session) return false
  return Boolean(
    session.instituteId ||
      session.role === "institute" ||
      session.role === "coaching_institute" ||
      session.role === "department" ||
      session.role === "team_member"
  )
}

export function isOrganizationOwnerSession(session?: TenantSessionLike | null): boolean {
  if (!session) return false
  return (
    isOrganizationAdminSession(session) &&
    !isDepartmentSession(session) &&
    !isTeamMemberSession(session)
  )
}

export function isCollegeAdminSession(session?: TenantSessionLike | null): boolean {
  if (!session) return false
  return (
    isOrganizationAdminSession(session) &&
    !isDepartmentSession(session) &&
    !isTeamMemberSession(session) &&
    normalizeOrganizationType(session.organizationType) === "college"
  )
}

export function canManageExamsSession(
  session?: TenantSessionLike | null,
  liveTeamPermissions?: Partial<TeamPermissions> | null
): boolean {
  if (!session) return false
  if (isSuperAdminSession(session)) return true
  if (isDepartmentSession(session)) return true
  if (isTeamMemberSession(session)) {
    return (
      normalizeOrganizationType(session.organizationType) !== "college" &&
      hasAnyExamCreationPermission(liveTeamPermissions ?? session.teamPermissions)
    )
  }
  return (
    isOrganizationAdminSession(session) &&
    normalizeOrganizationType(session.organizationType) !== "college"
  )
}

export function buildScopedExamQuery(
  session: TenantSessionLike,
  options: { filterDepartmentId?: string | null; filterCreatorId?: string | null; includeStudentPractice?: boolean } = {}
): Record<string, unknown> {
  const practiceGuard: Record<string, unknown> = options.includeStudentPractice
    ? {}
    : { isStudentPractice: { $ne: true } }

  if (isSuperAdminSession(session)) {
    const query: Record<string, unknown> = { ...practiceGuard }
    if (options.filterDepartmentId) query.departmentId = options.filterDepartmentId
    if (options.filterCreatorId) query.createdBy = options.filterCreatorId
    return query
  }

  if (isDepartmentSession(session)) {
    return {
      ...practiceGuard,
      instituteId: session.instituteId,
      departmentId: session.departmentId,
    }
  }

  if (isTeamMemberSession(session)) {
    return {
      ...practiceGuard,
      instituteId: session.instituteId,
      createdBy: session.id,
    }
  }

  const base: Record<string, unknown> = session.instituteId
    ? { $or: [{ instituteId: session.instituteId }, { createdBy: session.id }] }
    : { $or: [{ createdBy: session.id }, { sharedWith: session.email }] }

  const extraConditions: Record<string, unknown>[] = []
  if (!options.includeStudentPractice) {
    extraConditions.push({ isStudentPractice: { $ne: true } })
  }
  if (options.filterDepartmentId) {
    extraConditions.push({ departmentId: options.filterDepartmentId })
  }
  if (options.filterCreatorId) {
    extraConditions.push({ createdBy: options.filterCreatorId })
  }

  if (extraConditions.length > 0) {
    return {
      $and: [base, ...extraConditions],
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
  isTeamMember: boolean
  hasDepartmentsAccess: boolean
  hasTeamAccess: boolean
  hasExamAccess: boolean
  hasCompetitiveAccess: boolean
  allowedCompetitiveSubjects: string[]
  hasOtherExamsAccess: boolean
  hasDepartmentalExamsAccess: boolean
  hasAspirantsAccess: boolean
  hasResultsAccess: boolean
  hasSupportAccess: boolean
  canEditBranding: boolean
}

/**
 * Resolves exact navigation & API capabilities across Coaching Institute, Organization Team Member,
 * College Admin, and Department Coordinator logins without leaking coaching-only modules into
 * Colleges/Departments, exam creation into College Admin, or restricted admin sections into Team Members.
 */
export function resolveTenantFeatureAccess(params: {
  organizationType?: unknown
  role?: string
  departmentId?: string
  isExpired?: boolean
  rawExamTypes?: string[]
  teamPermissions?: Partial<TeamPermissions> | null
  features?: {
    neetJeeGenerator?: boolean
    aspirantsManagement?: boolean
    departmentalExams?: boolean
    teamManagement?: boolean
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
      isTeamMember: false,
      hasDepartmentsAccess: !expired && isCollegeAdmin,
      hasTeamAccess: false,
      hasExamAccess: !expired && isDepartment,
      hasCompetitiveAccess: false,
      allowedCompetitiveSubjects: [],
      hasOtherExamsAccess: false,
      hasDepartmentalExamsAccess: !expired && isDepartment && features.departmentalExams !== false,
      hasAspirantsAccess: hasAspirants,
      hasResultsAccess: !expired,
      hasSupportAccess: isCollegeAdmin,
      canEditBranding: !expired && isCollegeAdmin,
    }
  }

  const isTeamMember = params.role === "team_member"
  const teamPerms = normalizeTeamPermissions(params.teamPermissions)

  const rawExamTypes = Array.isArray(params.rawExamTypes)
    ? params.rawExamTypes.map((t) => String(t).trim().toUpperCase())
    : ["COMPETITIVE", "OTHER", "ASPIRANTS"]

  const orgHasCompetitive =
    !expired &&
    rawExamTypes.some((t) =>
      ["COMPETITIVE", "NEET", "JEE_MAIN", "JEE_ADVANCED", "MHT_CET", "MHT_CET_PCB", "CBSE_BOARD"].includes(t)
    ) &&
    features.neetJeeGenerator !== false

  const orgHasOther = !expired && rawExamTypes.some((t) => ["OTHER", "OTHER_EXAMS"].includes(t))

  const orgHasAspirants =
    !expired &&
    features.aspirantsManagement !== false &&
    (rawExamTypes.some((t) => ["ASPIRANTS", "STUDENTS"].includes(t)) ||
      (features.aspirantsManagement === undefined &&
        !rawExamTypes.some((t) => ["COMPETITIVE", "OTHER"].includes(t))))

  if (isTeamMember) {
    const hasCompetitive = orgHasCompetitive && teamPerms.competitiveAccess
    return {
      organizationType,
      isDepartment: false,
      isCollegeAdmin: false,
      isTeamMember: true,
      hasDepartmentsAccess: false,
      hasTeamAccess: false,
      hasExamAccess: !expired && teamPerms.examAccess,
      hasCompetitiveAccess: hasCompetitive,
      allowedCompetitiveSubjects: hasCompetitive ? (teamPerms.competitiveSubjects || []) : [],
      hasOtherExamsAccess: orgHasOther && teamPerms.otherExamsAccess,
      hasDepartmentalExamsAccess: false,
      hasAspirantsAccess: orgHasAspirants && teamPerms.aspirantsAccess,
      hasResultsAccess: !expired && teamPerms.resultsAccess,
      hasSupportAccess: false,
      canEditBranding: false,
    }
  }

  return {
    organizationType,
    isDepartment: false,
    isCollegeAdmin: false,
    isTeamMember: false,
    hasDepartmentsAccess: false,
    hasTeamAccess: !expired && features.teamManagement !== false,
    hasExamAccess: !expired,
    hasCompetitiveAccess: orgHasCompetitive,
    allowedCompetitiveSubjects: [],
    hasOtherExamsAccess: orgHasOther,
    hasDepartmentalExamsAccess: false,
    hasAspirantsAccess: orgHasAspirants,
    hasResultsAccess: !expired,
    hasSupportAccess: true,
    canEditBranding: !expired,
  }
}

