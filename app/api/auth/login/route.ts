import { NextResponse } from "next/server"
import bcrypt from "bcryptjs"
import connectDB from "@/lib/mongodb"
import User from "@/models/User"
import Institute from "@/models/Institute"
import Department from "@/models/Department"
import { createSession, COOKIE_NAME, COOKIE_MAX_AGE } from "@/lib/auth"
import { normalizeOrganizationType, normalizeTeamPermissions } from "@/lib/tenantScope"
import { formatDateDDMMYYYY } from "@/lib/utils"

const ALLOWED_PORTAL_ROLES = new Set([
  "super_admin",
  "admin",
  "institute",
  "coaching_institute",
  "department",
  "team_member",
])

export async function GET() {
  try {
    await connectDB()
  } catch {}
  return NextResponse.json({ ok: true })
}

export async function POST(req: Request) {
  try {
    const { email, password, portalType } = await req.json()
    const cleanEmail = String(email || "").toLowerCase().trim()
    if (!cleanEmail || !password) {
      return NextResponse.json({ error: "Email and password are required" }, { status: 400 })
    }

    await connectDB()

    const user = (await User.findOne({ email: cleanEmail })
      .select("name email password role instituteId departmentId status teamPermissions")
      .lean()) as any
    if (!user || !ALLOWED_PORTAL_ROLES.has(user.role)) {
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 })
    }

    const isValid = await bcrypt.compare(password, user.password)
    if (!isValid) {
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 })
    }

    // Transparently re-hash legacy high-cost passwords (10/12 rounds) down to fast cost 8 in background
    if (typeof user.password === "string" && /^\$2[aby]\$(1[0-9]|2[0-9])\$/.test(user.password)) {
      void bcrypt
        .hash(password, 8)
        .then((fastHash) => User.updateOne({ _id: user._id }, { $set: { password: fastHash } }))
        .catch(() => {})
    }

    const isDepartmentUser = user.role === "department" || Boolean(user.departmentId)
    const isTeamMember = user.role === "team_member"
    const isInstituteAccount = Boolean(
      user.instituteId || user.role === "institute" || isDepartmentUser || isTeamMember
    )

    if (portalType === "admin" && isInstituteAccount) {
      return NextResponse.json(
        {
          error: isDepartmentUser
            ? "This account belongs to a College Department. Please use the Department Login portal."
            : "This account belongs to an Organization. Please use the Organization Login portal.",
        },
        { status: 403 }
      )
    }

    if (portalType === "institute" && !isInstituteAccount) {
      return NextResponse.json(
        { error: "This is a Super Admin account. Please use the Admin Login portal." },
        { status: 403 }
      )
    }

    if (portalType === "institute" && isDepartmentUser) {
      return NextResponse.json(
        { error: "This account belongs to a Department. Please switch to the Department Login tab (/department/login)." },
        { status: 403 }
      )
    }

    if (portalType === "department" && !isDepartmentUser) {
      return NextResponse.json(
        {
          error: isInstituteAccount
            ? "This is a College / Organization account. Please use the Organization / College Login tab."
            : "This is a Super Admin account. Please use the Admin Login portal.",
        },
        { status: 403 }
      )
    }

    if (isTeamMember && (user.status === "suspended" || user.status === "deactivated")) {
      return NextResponse.json(
        { error: "Your team member account has been deactivated by the Organization administrator." },
        { status: 403 }
      )
    }

    if (isInstituteAccount && !user.instituteId) {
      return NextResponse.json(
        { error: "This organization account is no longer available. Please contact platform support." },
        { status: 403 }
      )
    }

    if (isDepartmentUser && !user.departmentId) {
      return NextResponse.json(
        { error: "No department is linked to this account. Please contact your College administrator." },
        { status: 403 }
      )
    }

    const [instituteData, departmentData] = await Promise.all([
      user.instituteId
        ? (Institute.findById(user.instituteId)
            .select("name code status validUntil organizationType limits")
            .lean() as Promise<any>)
        : Promise.resolve(null),
      isDepartmentUser && user.departmentId
        ? (Department.findById(user.departmentId)
            .select("name code status instituteId")
            .lean() as Promise<any>)
        : Promise.resolve(null),
    ])

    if (user.instituteId) {
      if (!instituteData) {
        return NextResponse.json(
          { error: "This organization account is no longer available. Please contact platform support." },
          { status: 403 }
        )
      }
      const isExpired = Boolean(
        instituteData.validUntil && new Date(instituteData.validUntil).getTime() < Date.now()
      )
      if (instituteData.status === "suspended" || instituteData.status === "expired" || isExpired) {
        let errorMsg = `Your organization account is ${instituteData.status === "suspended" ? "deactivated" : instituteData.status}. Please contact platform support.`
        if (isExpired) {
          const expDate = formatDateDDMMYYYY(instituteData.validUntil)
          errorMsg = `Your organization subscription expired on ${expDate}. Please contact administrator to renew your plan.`
        }
        return NextResponse.json({ error: errorMsg }, { status: 403 })
      }
    }

    if (isDepartmentUser) {
      if (!departmentData || String(departmentData.instituteId) !== String(user.instituteId)) {
        return NextResponse.json(
          { error: "This department account is no longer available. Please contact your College administrator." },
          { status: 403 }
        )
      }
      if (departmentData.status === "suspended") {
        return NextResponse.json(
          { error: "Your department has been suspended by the College administrator." },
          { status: 403 }
        )
      }
    }

    const organizationType = instituteData
      ? normalizeOrganizationType(instituteData.organizationType)
      : undefined

    if (isTeamMember && organizationType === "college") {
      return NextResponse.json(
        { error: "Team member login is only available for coaching organizations." },
        { status: 403 }
      )
    }

    if (isTeamMember && instituteData?.limits?.features?.teamManagement === false) {
      return NextResponse.json(
        { error: "Team Management is currently disabled for this organization." },
        { status: 403 }
      )
    }

    const effectiveRole = isDepartmentUser
      ? "department"
      : isTeamMember
      ? "team_member"
      : isInstituteAccount
      ? "institute"
      : "super_admin"

    const teamPermissions = isTeamMember ? normalizeTeamPermissions(user.teamPermissions) : undefined

    const token = await createSession({
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: effectiveRole,
      instituteId: user.instituteId ? user.instituteId.toString() : undefined,
      instituteName: instituteData?.name,
      instituteCode: instituteData?.code,
      organizationType,
      departmentId: departmentData ? String(departmentData._id) : undefined,
      departmentName: departmentData?.name,
      departmentCode: departmentData?.code,
      teamPermissions,
    })

    const cookieOptions = {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax" as const,
      maxAge: COOKIE_MAX_AGE,
      path: "/",
    }

    const response = NextResponse.json({
      ok: true,
      name: user.name,
      email: user.email,
      role: effectiveRole,
      instituteName: instituteData?.name,
      instituteCode: instituteData?.code,
      organizationType,
      departmentName: departmentData?.name,
      departmentCode: departmentData?.code,
      teamPermissions,
    })

    response.cookies.set(COOKIE_NAME, token, cookieOptions)
    return response
  } catch (error) {
    console.error("[v0] Login error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
