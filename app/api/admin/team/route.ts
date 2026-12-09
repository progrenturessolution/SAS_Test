import { NextResponse } from "next/server"
import mongoose from "mongoose"
import { getSession } from "@/lib/auth"
import connectDB from "@/lib/mongodb"
import Institute from "@/models/Institute"
import User from "@/models/User"
import Exam from "@/models/Exam"
import { getExamSectionSource } from "@/lib/examEditHelper"
import { capPermissionsToOrganization, getOrganizationAvailablePermissions } from "@/lib/teamAuth"
import {
  hasAnyTeamPermission,
  isOrganizationOwnerSession,
  isSuperAdminSession,
  normalizeCompetitiveSubjects,
  normalizeOrganizationType,
} from "@/lib/tenantScope"

function sanitizeMember(member: any, examStats?: { total: number; active: number; bySection: { exam: number; entrance: number; other: number } }) {
  const competitiveAccess = Boolean(member.teamPermissions?.competitiveAccess)
  return {
    _id: String(member._id),
    name: member.name,
    email: member.email,
    designation: member.designation || "",
    status: member.status === "suspended" || member.status === "deactivated" ? "deactivated" : "active",
    teamPassword: member.teamPassword || "",
    teamPermissions: {
      examAccess: Boolean(member.teamPermissions?.examAccess),
      competitiveAccess,
      competitiveSubjects: competitiveAccess
        ? normalizeCompetitiveSubjects(member.teamPermissions?.competitiveSubjects)
        : [],
      otherExamsAccess: Boolean(member.teamPermissions?.otherExamsAccess),
      aspirantsAccess: Boolean(member.teamPermissions?.aspirantsAccess),
      resultsAccess: Boolean(member.teamPermissions?.resultsAccess),
    },
    createdAt: member.createdAt,
    examStats: examStats || {
      total: 0,
      active: 0,
      bySection: { exam: 0, entrance: 0, other: 0 },
    },
  }
}

export async function GET(req: Request) {
  try {
    const session = await getSession(req)
    const isAllowedOwner =
      session &&
      ((isOrganizationOwnerSession(session) &&
        normalizeOrganizationType(session.organizationType) !== "college") ||
        isSuperAdminSession(session))

    if (!isAllowedOwner) {
      return NextResponse.json(
        { error: "Unauthorized. Only Organization Administrators can manage team members." },
        { status: 403 }
      )
    }

    await connectDB()

    const { searchParams } = new URL(req.url)
    const targetInstituteId = isSuperAdminSession(session)
      ? searchParams.get("instituteId") || session.instituteId
      : session.instituteId

    if (!targetInstituteId || !mongoose.Types.ObjectId.isValid(targetInstituteId)) {
      return NextResponse.json({ error: "Organization ID is required." }, { status: 400 })
    }

    const instObjId = new mongoose.Types.ObjectId(targetInstituteId)
    const institute = (await Institute.findById(instObjId)
      .select("name code organizationType limits status validUntil adminUserId")
      .lean()) as any

    if (!institute) {
      return NextResponse.json({ error: "Organization not found." }, { status: 404 })
    }

    if (normalizeOrganizationType(institute.organizationType) === "college") {
      return NextResponse.json(
        { error: "Team management is only available for coaching organizations." },
        { status: 403 }
      )
    }

    if (!isSuperAdminSession(session) && institute.limits?.features?.teamManagement === false) {
      return NextResponse.json(
        { error: "Access Restricted: Team Management is not enabled in your organization plan. Contact administrator." },
        { status: 403 }
      )
    }

    const [members, orgExams] = await Promise.all([
      User.find({ role: "team_member", instituteId: instObjId })
        .select("name email designation status teamPassword teamPermissions createdAt")
        .sort({ createdAt: -1 })
        .lean(),
      Exam.find(
        {
          isStudentPractice: { $ne: true },
          $or: [
            { instituteId: instObjId },
            { instituteId: String(instObjId) },
            ...(institute.adminUserId ? [{ createdBy: String(institute.adminUserId) }] : []),
          ],
        },
        "_id createdBy status examType"
      ).lean(),
    ])

    const statsByMemberId = new Map<
      string,
      { total: number; active: number; bySection: { exam: number; entrance: number; other: number } }
    >()

    for (const exam of orgExams as any[]) {
      const creatorId = exam.createdBy ? String(exam.createdBy) : ""
      if (!creatorId) continue
      const current = statsByMemberId.get(creatorId) || {
        total: 0,
        active: 0,
        bySection: { exam: 0, entrance: 0, other: 0 },
      }
      current.total += 1
      if (exam.status === "active") current.active += 1
      const source = getExamSectionSource(exam)
      if (source === "entrance") current.bySection.entrance += 1
      else if (source === "other") current.bySection.other += 1
      else current.bySection.exam += 1
      statsByMemberId.set(creatorId, current)
    }

    const availablePermissions = getOrganizationAvailablePermissions(institute)

    return NextResponse.json({
      organization: {
        id: String(institute._id),
        name: institute.name,
        code: institute.code,
        maxExams: Number(institute.limits?.maxExams ?? 20),
        totalExams: orgExams.length,
        isExpired: availablePermissions.isExpired,
        availablePermissions: {
          examAccess: availablePermissions.examAccess,
          competitiveAccess: availablePermissions.competitiveAccess,
          otherExamsAccess: availablePermissions.otherExamsAccess,
          aspirantsAccess: availablePermissions.aspirantsAccess,
          resultsAccess: availablePermissions.resultsAccess,
        },
      },
      members: members.map((member: any) =>
        sanitizeMember(member, statsByMemberId.get(String(member._id)))
      ),
    })
  } catch (error) {
    console.error("Fetch organization team error:", error)
    return NextResponse.json({ error: "Failed to load team members" }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const session = await getSession(req)
    const isAllowedOwner =
      session &&
      ((isOrganizationOwnerSession(session) &&
        normalizeOrganizationType(session.organizationType) !== "college") ||
        isSuperAdminSession(session))

    if (!isAllowedOwner) {
      return NextResponse.json(
        { error: "Unauthorized. Only Organization Administrators can add team members." },
        { status: 403 }
      )
    }

    const body = await req.json()
    const name = String(body?.name || "").trim()
    const email = String(body?.email || "").trim().toLowerCase()
    const password = String(body?.password || "").trim()
    const designation = String(body?.designation || "").trim()

    if (!name || !email || !password) {
      return NextResponse.json(
        { error: "Name, email, and password are required." },
        { status: 400 }
      )
    }

    if (password.length < 6) {
      return NextResponse.json(
        { error: "Password must be at least 6 characters." },
        { status: 400 }
      )
    }

    const targetInstituteId = isSuperAdminSession(session)
      ? body?.instituteId || session.instituteId
      : session.instituteId

    if (!targetInstituteId || !mongoose.Types.ObjectId.isValid(targetInstituteId)) {
      return NextResponse.json({ error: "Organization ID is required." }, { status: 400 })
    }

    await connectDB()

    const instObjId = new mongoose.Types.ObjectId(targetInstituteId)
    const institute = (await Institute.findById(instObjId)
      .select("organizationType limits status validUntil")
      .lean()) as any

    if (!institute) {
      return NextResponse.json({ error: "Organization not found." }, { status: 404 })
    }

    if (normalizeOrganizationType(institute.organizationType) === "college") {
      return NextResponse.json(
        { error: "Team management is only available for coaching organizations." },
        { status: 403 }
      )
    }

    if (!isSuperAdminSession(session) && institute.limits?.features?.teamManagement === false) {
      return NextResponse.json(
        { error: "Access Restricted: Team Management is not enabled in your organization plan. Contact administrator." },
        { status: 403 }
      )
    }

    const isExpired = Boolean(
      institute.validUntil && new Date(institute.validUntil).getTime() < Date.now()
    )
    if (institute.status === "suspended" || isExpired) {
      return NextResponse.json(
        { error: "Active organization subscription is required to add team members." },
        { status: 403 }
      )
    }

    const cappedPermissions = capPermissionsToOrganization(body?.teamPermissions, institute)
    if (!hasAnyTeamPermission(cappedPermissions)) {
      return NextResponse.json(
        { error: "Select at least one enabled access permission for this team member." },
        { status: 400 }
      )
    }

    const existing = await User.findOne({ email }).select("_id").lean()
    if (existing) {
      return NextResponse.json(
        { error: "A user with this email already exists." },
        { status: 409 }
      )
    }

    const created = await User.create({
      name,
      email,
      password,
      teamPassword: password,
      designation,
      role: "team_member",
      instituteId: instObjId,
      status: "active",
      isActive: true,
      teamPermissions: cappedPermissions,
    })

    return NextResponse.json(
      {
        message: "Team member created successfully",
        member: sanitizeMember(created),
      },
      { status: 201 }
    )
  } catch (error: any) {
    console.error("Create team member error:", error)
    return NextResponse.json(
      { error: error?.message || "Failed to create team member" },
      { status: 500 }
    )
  }
}

