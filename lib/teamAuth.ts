import connectDB from "@/lib/mongodb"
import User from "@/models/User"
import Institute from "@/models/Institute"
import type { AdminSession } from "@/lib/auth"
import { getExamSectionSource } from "@/lib/examEditHelper"
import {
  type TeamPermissions,
  canTeamMemberAccessCompetitiveSubjects,
  canTeamPermissionsAccessExamSource,
  hasAnyExamCreationPermission,
  isTeamMemberSession,
  normalizeCompetitiveSubjects,
  normalizeOrganizationType,
  normalizeTeamPermissions,
  resolveTenantFeatureAccess,
} from "@/lib/tenantScope"

export type TeamFeatureRequirement =
  | "exam"
  | "entrance"
  | "other"
  | "any_exam"
  | "aspirants"
  | "results"
  | "owner_only"

export type TeamAccessResult =
  | {
      ok: true
      isTeamMember: boolean
      teamPermissions: TeamPermissions | null
      actorName: string
      actorRole: string
    }
  | {
      ok: false
      status: number
      error: string
    }

const FEATURE_LABELS: Record<TeamFeatureRequirement, string> = {
  exam: "Standard Exam Creation",
  entrance: "Entrance Exams",
  other: "Other Exams",
  any_exam: "Exam Creation",
  aspirants: "Aspirants / Students",
  results: "Results",
  owner_only: "Organization Admin",
}

/**
 * Loads live Team Member status, parent Institute type/expiry, and current permissions
 * from MongoDB so revoked permissions or suspended member accounts take effect immediately.
 */
export async function resolveTeamMemberActor(
  session: AdminSession | null | undefined
): Promise<TeamAccessResult> {
  if (!session) {
    return { ok: false, status: 401, error: "Unauthorized" }
  }

  if (!isTeamMemberSession(session)) {
    return {
      ok: true,
      isTeamMember: false,
      teamPermissions: null,
      actorName: session.name,
      actorRole: session.role,
    }
  }

  await connectDB()

  const user = await User.findById(session.id)
    .select("name role instituteId status teamPermissions")
    .lean()

  if (!user || user.role !== "team_member") {
    return {
      ok: false,
      status: 403,
      error: "Team member account is no longer active.",
    }
  }

  if (user.status === "suspended" || user.status === "deactivated") {
    return {
      ok: false,
      status: 403,
      error: "Your team member account has been deactivated by the organization admin.",
    }
  }

  if (String(user.instituteId || "") !== String(session.instituteId || "")) {
    return { ok: false, status: 403, error: "Forbidden" }
  }

  let effectivePermissions = normalizeTeamPermissions(user.teamPermissions)

  if (user.instituteId) {
    const institute = await Institute.findById(user.instituteId)
      .select("organizationType status validUntil limits")
      .lean()

    const isExpired = Boolean(
      institute?.validUntil && new Date(institute.validUntil).getTime() < Date.now()
    )

    if (!institute || institute.status === "suspended" || institute.status === "expired") {
      return {
        ok: false,
        status: 403,
        error: "Organization account is suspended.",
      }
    }

    if (normalizeOrganizationType(institute.organizationType) === "college") {
      return {
        ok: false,
        status: 403,
        error: "Team member access is only available for coaching organizations.",
      }
    }

    if (isExpired) {
      return {
        ok: false,
        status: 403,
        error: "Organization subscription plan has expired.",
      }
    }

    if (institute.limits?.features?.teamManagement === false) {
      return {
        ok: false,
        status: 403,
        error: "Team Management is disabled in your organization plan.",
      }
    }

    effectivePermissions = capPermissionsToOrganization(user.teamPermissions, institute)
  }

  return {
    ok: true,
    isTeamMember: true,
    teamPermissions: effectivePermissions,
    actorName: user.name || session.name,
    actorRole: "team_member",
  }
}

/**
 * Enforces a required capability when the caller is a Team Member while leaving
 * Organization Owners, Super Admins, and College/Department flows completely untouched.
 */
export async function assertTeamFeaturePermission(
  session: AdminSession | null | undefined,
  requirement: TeamFeatureRequirement
): Promise<TeamAccessResult> {
  const actor = await resolveTeamMemberActor(session)
  if (!actor.ok || !actor.isTeamMember) {
    return actor
  }

  const perms = actor.teamPermissions!
  if (requirement === "owner_only") {
    return {
      ok: false,
      status: 403,
      error: "Only the Organization Admin can access this section.",
    }
  }

  let permitted = false
  if (requirement === "aspirants") permitted = perms.aspirantsAccess
  else if (requirement === "results") permitted = perms.resultsAccess
  else if (requirement === "any_exam") permitted = hasAnyExamCreationPermission(perms)
  else permitted = canTeamPermissionsAccessExamSource(perms, requirement)

  if (!permitted) {
    return {
      ok: false,
      status: 403,
      error: `Access denied. Your organization has not granted ${FEATURE_LABELS[requirement]} permission to your account.`,
    }
  }

  return actor
}

export async function assertTeamCanAccessCompetitiveSubject(
  session: AdminSession | null | undefined,
  subjects: unknown[]
): Promise<TeamAccessResult> {
  const actor = await assertTeamFeaturePermission(session, "entrance")
  if (!actor.ok || !actor.isTeamMember) {
    return actor
  }

  const allowed = normalizeCompetitiveSubjects(actor.teamPermissions?.competitiveSubjects)
  if (allowed.length > 0 && !canTeamMemberAccessCompetitiveSubjects(actor.teamPermissions, subjects)) {
    return {
      ok: false,
      status: 403,
      error: `Access denied. Your organization only permits Entrance Exams for ${allowed.join(", ")}.`,
    }
  }

  return actor
}

export async function assertTeamCanAccessExamType(
  session: AdminSession | null | undefined,
  examType?: string,
  entranceSubjects?: unknown[]
): Promise<TeamAccessResult> {
  const source = getExamSectionSource({ examType })
  if (source === "departmental") {
    if (isTeamMemberSession(session)) {
      return {
        ok: false,
        status: 403,
        error: "Departmental exams are not available for organization team members.",
      }
    }
  }
  if (source === "entrance") {
    const compResult = await assertTeamFeaturePermission(session, "entrance")
    if (!compResult.ok || !compResult.isTeamMember) {
      return compResult
    }
    if (Array.isArray(entranceSubjects) && entranceSubjects.length > 0) {
      return assertTeamCanAccessCompetitiveSubject(session, entranceSubjects)
    }
    return compResult
  }
  const reqKey: TeamFeatureRequirement = source === "other" ? "other" : "exam"
  return assertTeamFeaturePermission(session, reqKey)
}

export function getOrganizationAvailablePermissions(institute: {
  organizationType?: unknown
  validUntil?: Date | string | null
  limits?: {
    examTypes?: string[]
    features?: {
      neetJeeGenerator?: boolean
      aspirantsManagement?: boolean
      departmentalExams?: boolean
      customLogo?: boolean
      customThemeColor?: boolean
    } | null
  } | null
}): TeamPermissions & { isExpired: boolean } {
  const isExpired = Boolean(
    institute?.validUntil && new Date(institute.validUntil).getTime() < Date.now()
  )
  const resolved = resolveTenantFeatureAccess({
    organizationType: institute?.organizationType,
    role: "institute",
    isExpired,
    rawExamTypes: institute?.limits?.examTypes,
    features: institute?.limits?.features,
  })
  return {
    examAccess: resolved.hasExamAccess,
    competitiveAccess: resolved.hasCompetitiveAccess,
    otherExamsAccess: resolved.hasOtherExamsAccess,
    aspirantsAccess: resolved.hasAspirantsAccess,
    resultsAccess: resolved.hasResultsAccess,
    isExpired,
  }
}

export function capPermissionsToOrganization(
  requestedPerms: Partial<TeamPermissions> | null | undefined,
  institute: Parameters<typeof getOrganizationAvailablePermissions>[0]
): TeamPermissions {
  const requested = normalizeTeamPermissions(requestedPerms)
  const available = getOrganizationAvailablePermissions(institute)
  const allowComp = available.competitiveAccess && requested.competitiveAccess
  return {
    examAccess: available.examAccess && requested.examAccess,
    competitiveAccess: allowComp,
    competitiveSubjects: allowComp ? normalizeCompetitiveSubjects(requested.competitiveSubjects) : [],
    otherExamsAccess: available.otherExamsAccess && requested.otherExamsAccess,
    aspirantsAccess: available.aspirantsAccess && requested.aspirantsAccess,
    resultsAccess: available.resultsAccess && requested.resultsAccess,
  }
}

