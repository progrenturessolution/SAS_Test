import { NextResponse } from "next/server"
import mongoose from "mongoose"
import { getSession } from "@/lib/auth"
import connectDB from "@/lib/mongodb"
import Institute from "@/models/Institute"
import User from "@/models/User"
import Exam from "@/models/Exam"
import { capPermissionsToOrganization } from "@/lib/teamAuth"
import {
  hasAnyTeamPermission,
  isOrganizationOwnerSession,
  isSuperAdminSession,
  normalizeOrganizationType,
  normalizeTeamPermissions,
} from "@/lib/tenantScope"

async function authorizeOwnerAndFindMember(req: Request, memberId: string) {
  const session = await getSession(req)
  const isAllowedOwner =
    session &&
    ((isOrganizationOwnerSession(session) &&
      normalizeOrganizationType(session.organizationType) !== "college") ||
      isSuperAdminSession(session))

  if (!isAllowedOwner) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 403 }) }
  }

  if (!mongoose.Types.ObjectId.isValid(memberId)) {
    return { error: NextResponse.json({ error: "Team member not found" }, { status: 404 }) }
  }

  await connectDB()

  const member = await User.findById(memberId)
  if (!member || member.role !== "team_member") {
    return { error: NextResponse.json({ error: "Team member not found" }, { status: 404 }) }
  }

  if (!isSuperAdminSession(session) && String(member.instituteId || "") !== String(session.instituteId || "")) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) }
  }

  const institute = (await Institute.findById(member.instituteId)
    .select("organizationType limits status validUntil")
    .lean()) as any

  if (!institute || normalizeOrganizationType(institute.organizationType) === "college") {
    return {
      error: NextResponse.json(
        { error: "Team management is only available for coaching organizations." },
        { status: 403 }
      ),
    }
  }

  if (!isSuperAdminSession(session) && institute.limits?.features?.teamManagement === false) {
    return {
      error: NextResponse.json(
        { error: "Access Restricted: Team Management is not enabled in your organization plan. Contact administrator." },
        { status: 403 }
      ),
    }
  }

  return { session, member, institute }
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const auth = await authorizeOwnerAndFindMember(req, id)
    if (auth.error) return auth.error

    const exams = await Exam.find(
      { instituteId: auth.member.instituteId, createdBy: String(auth.member._id) },
      "title subject examType duration totalMarks status createdAt"
    )
      .sort({ createdAt: -1 })
      .lean()

    return NextResponse.json({
      member: {
        _id: String(auth.member._id),
        name: auth.member.name,
        email: auth.member.email,
        designation: auth.member.designation || "",
        status:
          auth.member.status === "suspended" || auth.member.status === "deactivated"
            ? "deactivated"
            : "active",
        teamPassword: auth.member.teamPassword || "",
        teamPermissions: normalizeTeamPermissions(auth.member.teamPermissions),
        createdAt: auth.member.createdAt,
      },
      exams: exams.map((exam: any) => ({
        ...exam,
        _id: String(exam._id),
      })),
    })
  } catch (error) {
    console.error("Get team member detail error:", error)
    return NextResponse.json({ error: "Failed to load team member" }, { status: 500 })
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const auth = await authorizeOwnerAndFindMember(req, id)
    if (auth.error) return auth.error

    const { member, institute } = auth
    const body = await req.json()

    if (typeof body?.name === "string") {
      const nextName = body.name.trim()
      if (!nextName) {
        return NextResponse.json({ error: "Name cannot be empty." }, { status: 400 })
      }
      member.name = nextName
    }

    if (typeof body?.designation === "string") {
      member.designation = body.designation.trim()
    }

    if (typeof body?.email === "string") {
      const nextEmail = body.email.trim().toLowerCase()
      if (!nextEmail) {
        return NextResponse.json({ error: "Email cannot be empty." }, { status: 400 })
      }
      if (nextEmail !== member.email) {
        const duplicate = await User.findOne({ email: nextEmail, _id: { $ne: member._id } })
          .select("_id")
          .lean()
        if (duplicate) {
          return NextResponse.json(
            { error: "Another account with this email already exists." },
            { status: 409 }
          )
        }
        member.email = nextEmail
      }
    }

    if (typeof body?.password === "string" && body.password.trim()) {
      const nextPassword = body.password.trim()
      if (nextPassword.length < 6) {
        return NextResponse.json(
          { error: "Password must be at least 6 characters." },
          { status: 400 }
        )
      }
      member.password = nextPassword
      member.teamPassword = nextPassword
    }

    if (body?.status === "active" || body?.status === "deactivated" || body?.status === "suspended") {
      member.status = body.status === "active" ? "active" : "deactivated"
      member.isActive = body.status === "active"
    }

    if (body?.teamPermissions && typeof body.teamPermissions === "object") {
      const cappedPermissions = capPermissionsToOrganization(body.teamPermissions, institute)
      if (!hasAnyTeamPermission(cappedPermissions)) {
        return NextResponse.json(
          { error: "Select at least one enabled access permission for this team member." },
          { status: 400 }
        )
      }
      member.teamPermissions = cappedPermissions
    }

    await member.save()

    // Keep createdByName synced on existing exams if the team member's display name changed
    await Exam.updateMany(
      { instituteId: member.instituteId, createdBy: String(member._id) },
      { $set: { createdByName: member.name, createdByRole: "team_member" } }
    )

    return NextResponse.json({
      message: "Team member updated successfully",
      member: {
        _id: String(member._id),
        name: member.name,
        email: member.email,
        designation: member.designation || "",
        status:
          member.status === "suspended" || member.status === "deactivated"
            ? "deactivated"
            : "active",
        teamPassword: member.teamPassword || "",
        teamPermissions: normalizeTeamPermissions(member.teamPermissions),
        createdAt: member.createdAt,
      },
    })
  } catch (error: any) {
    console.error("Update team member error:", error)
    return NextResponse.json(
      { error: error?.message || "Failed to update team member" },
      { status: 500 }
    )
  }
}

export async function PUT(req: Request, context: { params: Promise<{ id: string }> }) {
  return PATCH(req, context)
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const auth = await authorizeOwnerAndFindMember(req, id)
    if (auth.error) return auth.error

    const { member } = auth

    // Preserve creator attribution on all exams created by this member before removing login access
    await Exam.updateMany(
      {
        instituteId: member.instituteId,
        createdBy: String(member._id),
      },
      {
        $set: {
          createdByName: member.name,
          createdByRole: "team_member",
        },
      }
    )

    await User.findByIdAndDelete(member._id)

    return NextResponse.json({
      message: "Team member removed. Their created exams remain preserved in your organization.",
    })
  } catch (error) {
    console.error("Delete team member error:", error)
    return NextResponse.json({ error: "Failed to remove team member" }, { status: 500 })
  }
}

