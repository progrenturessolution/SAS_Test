import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import connectDB from "@/lib/mongodb"
import Institute from "@/models/Institute"
import Department from "@/models/Department"
import Exam from "@/models/Exam"
import User from "@/models/User"
import {
  buildScopedExamQuery,
  isDepartmentSession,
  isTeamMemberSession,
  normalizeOrganizationType,
  normalizeTeamPermissions,
  resolveTenantFeatureAccess,
} from "@/lib/tenantScope"

const ALL_EXAM_TYPES = [
  "NEET",
  "JEE_MAIN",
  "JEE_ADVANCED",
  "MHT_CET",
  "CBSE_BOARD",
  "CUSTOM",
  "CODING",
  "OTHER",
  "OTHER_EXAMS",
  "ASPIRANTS",
]
const LEGACY_INSTITUTE_EXAM_TYPES = [
  "NEET",
  "JEE_MAIN",
  "JEE_ADVANCED",
  "MHT_CET",
  "CBSE_BOARD",
  "CUSTOM",
  "OTHER",
  "OTHER_EXAMS",
  "ASPIRANTS",
]
const ALL_CUSTOM_QUESTION_TYPES = ["mcq", "assertion", "truefalse", "descriptive", "fillblanks", "coding"]

export async function GET(req: Request) {
  try {
    const session = await getSession(req)
    const canReadAccess =
      session &&
      (["admin", "institute", "super_admin", "coaching_institute", "department", "team_member"].includes(session.role) ||
        Boolean(session.instituteId))
    if (!canReadAccess) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    if (!session.instituteId) {
      return NextResponse.json({
        instituteName: session.instituteName || session.name || "Coaching Institute",
        instituteCode: session.instituteCode || "",
        organizationType: "coaching",
        isDepartment: false,
        isCollegeAdmin: false,
        isTeamMember: false,
        validUntil: null,
        isExpired: false,
        status: "active",
        hasDepartmentsAccess: false,
        hasTeamAccess: false,
        hasCompetitiveAccess: true,
        allowedCompetitiveSubjects: [],
        hasExamAccess: true,
        hasOtherExamsAccess: true,
        hasDepartmentalExamsAccess: false,
        hasAspirantsAccess: true,
        hasResultsAccess: true,
        canEditLogo: true,
        canEditThemeColor: true,
        maxExams: 999999,
        maxDepartments: 999999,
        examCount: 0,
        isExamQuotaReached: false,
        examTypes: ALL_EXAM_TYPES,
        features: {},
        customQuestionTypes: ALL_CUSTOM_QUESTION_TYPES,
      })
    }

    await connectDB()
    const institute = (await Institute.findById(session.instituteId)
      .select("name code logo themeColor limits validUntil status adminUserId organizationType")
      .lean()) as any
    if (!institute) {
      return NextResponse.json({ error: "Institute not found" }, { status: 404 })
    }

    const organizationType = normalizeOrganizationType(institute.organizationType)
    const isDepartment = isDepartmentSession(session)
    const isTeamMember = isTeamMemberSession(session)

    let departmentDoc: any = null
    if (isDepartment && session.departmentId) {
      departmentDoc = await Department.findById(session.departmentId)
        .select("name code status limits")
        .lean()
      if (!departmentDoc || departmentDoc.status === "suspended") {
        return NextResponse.json({ error: "Department account suspended or unavailable." }, { status: 403 })
      }
    }

    let memberDoc: any = null
    if (isTeamMember) {
      memberDoc = await User.findById(session.id)
        .select("name role status instituteId teamPermissions")
        .lean()
      if (
        !memberDoc ||
        memberDoc.role !== "team_member" ||
        memberDoc.status === "suspended" ||
        memberDoc.status === "deactivated" ||
        String(memberDoc.instituteId || "") !== String(session.instituteId || "") ||
        institute.limits?.features?.teamManagement === false
      ) {
        return NextResponse.json({ error: "Team member account deactivated or unavailable." }, { status: 403 })
      }
    }

    const isExpired = Boolean(
      institute.validUntil && new Date(institute.validUntil).getTime() < Date.now()
    )

    const rawExamTypes = Array.isArray(institute.limits?.examTypes)
      ? institute.limits.examTypes.map((type: unknown) => String(type).trim().toUpperCase())
      : LEGACY_INSTITUTE_EXAM_TYPES

    const resolved = resolveTenantFeatureAccess({
      organizationType,
      role: session.role,
      departmentId: session.departmentId,
      isExpired,
      rawExamTypes,
      teamPermissions: memberDoc ? memberDoc.teamPermissions : session.teamPermissions,
      features: institute.limits?.features,
    })

    const canEditLogo = resolved.canEditBranding && institute.limits?.features?.customLogo !== false
    const canEditThemeColor = resolved.canEditBranding && institute.limits?.features?.customThemeColor !== false

    const mongoose = (await import("mongoose")).default
    const instObjId =
      session.instituteId && mongoose.Types.ObjectId.isValid(session.instituteId)
        ? new mongoose.Types.ObjectId(session.instituteId)
        : null

    let examCount = 0
    if (isDepartment && session.departmentId) {
      examCount = await Exam.countDocuments(buildScopedExamQuery(session))
    } else {
      const userObjId =
        session.id && mongoose.Types.ObjectId.isValid(session.id)
          ? new mongoose.Types.ObjectId(session.id)
          : null
      const adminObjId =
        institute.adminUserId && mongoose.Types.ObjectId.isValid(institute.adminUserId)
          ? new mongoose.Types.ObjectId(institute.adminUserId)
          : null

      const examConditions: any[] = [
        { instituteId: session.instituteId },
        { instituteId: String(session.instituteId) },
        ...(instObjId ? [{ instituteId: instObjId }] : []),
      ]
      if (session.id) {
        examConditions.push({ createdBy: session.id }, { createdBy: String(session.id) })
        if (userObjId) examConditions.push({ createdBy: userObjId })
      }
      if (institute.adminUserId) {
        examConditions.push({ createdBy: institute.adminUserId }, { createdBy: String(institute.adminUserId) })
        if (adminObjId) examConditions.push({ createdBy: adminObjId })
      }
      examCount = await Exam.countDocuments({ $or: examConditions })
    }

    const collegeMaxExams = Number(institute.limits?.maxExams ?? 20)
    const deptMaxExams = Number(departmentDoc?.limits?.maxExams || 0)
    const effectiveMaxExams =
      isDepartment && deptMaxExams > 0 ? Math.min(collegeMaxExams, deptMaxExams) : collegeMaxExams
    const isExamQuotaReached = examCount >= effectiveMaxExams

    return NextResponse.json({
      instituteName: institute.name || session.instituteName || "Coaching Institute",
      instituteCode: institute.code || session.instituteCode || "",
      organizationType,
      isDepartment: resolved.isDepartment,
      isCollegeAdmin: resolved.isCollegeAdmin,
      isTeamMember: resolved.isTeamMember,
      departmentId: departmentDoc ? String(departmentDoc._id) : session.departmentId,
      departmentName: departmentDoc?.name || session.departmentName,
      departmentCode: departmentDoc?.code || session.departmentCode,
      teamPermissions: resolved.isTeamMember
        ? normalizeTeamPermissions(memberDoc?.teamPermissions ?? session.teamPermissions)
        : undefined,
      logo: institute.logo || null,
      themeColor: institute.themeColor || "#2D3A4A",
      validUntil: institute.validUntil ? new Date(institute.validUntil).toISOString() : null,
      isExpired,
      status: institute.status || "active",
      hasDepartmentsAccess: resolved.hasDepartmentsAccess,
      hasTeamAccess: resolved.hasTeamAccess,
      hasCompetitiveAccess: resolved.hasCompetitiveAccess,
      allowedCompetitiveSubjects: resolved.allowedCompetitiveSubjects,
      hasExamAccess: resolved.hasExamAccess,
      hasOtherExamsAccess: resolved.hasOtherExamsAccess,
      hasDepartmentalExamsAccess: resolved.hasDepartmentalExamsAccess,
      hasAspirantsAccess: resolved.hasAspirantsAccess,
      hasResultsAccess: resolved.hasResultsAccess,
      hasSupportAccess: resolved.hasSupportAccess,
      canEditLogo,
      canEditThemeColor,
      maxExams: effectiveMaxExams,
      maxDepartments: Number(institute.limits?.maxDepartments ?? 10),
      examCount,
      isExamQuotaReached,
      examTypes: isExpired ? [] : rawExamTypes,
      features: institute.limits?.features || {},
      customQuestionTypes:
        Array.isArray(institute.limits?.customQuestionTypes) && institute.limits.customQuestionTypes.length > 0
          ? institute.limits.customQuestionTypes
          : ALL_CUSTOM_QUESTION_TYPES,
    })
  } catch (error) {
    console.error("Fetch institute access error:", error)
    return NextResponse.json({ error: "Failed to fetch institute access" }, { status: 500 })
  }
}
