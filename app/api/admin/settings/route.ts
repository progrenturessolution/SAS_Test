import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import connectDB from "@/lib/mongodb"
import GlobalSettings from "@/models/GlobalSettings"
import Institute from "@/models/Institute"
import Department from "@/models/Department"
import User from "@/models/User"
import { maskApiKey } from "@/lib/smsGateway"
import { isDepartmentSession, isTeamMemberSession, normalizeOrganizationType } from "@/lib/tenantScope"

// GET /api/admin/settings
export async function GET(req: Request) {
  try {
    const session = await getSession(req)
    const canReadSettings = session && (
      ["super_admin", "admin", "institute", "coaching_institute", "department"].includes(session.role) ||
      Boolean(session.instituteId)
    )
    if (!canReadSettings) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
    if (isTeamMemberSession(session)) {
      return NextResponse.json(
        { error: "Only the Organization Admin can access organization settings." },
        { status: 403 }
      )
    }

    await connectDB()

    // 1. If logged in as Coaching Institute, College, or Department Coordinator, return organization profile & branding
    if (session.instituteId) {
      const institute = (await Institute.findById(session.instituteId)
        .select("name code email phone address city contactPerson logo themeColor validUntil status limits adminPassword organizationType smsGateway")
        .lean()) as any

      if (!institute) {
        return NextResponse.json({ error: "Institute not found" }, { status: 404 })
      }

      const isDept = isDepartmentSession(session)
      const organizationType = normalizeOrganizationType(institute.organizationType)
      const canEditLogo = !isDept && institute.limits?.features?.customLogo !== false
      const canEditThemeColor = !isDept && institute.limits?.features?.customThemeColor !== false

      let deptDoc: any = null
      if (isDept && session.departmentId) {
        deptDoc = await Department.findById(session.departmentId).select("name code hodName hodEmail status").lean()
      }

      return NextResponse.json({
        success: true,
        isInstitute: true,
        isDepartment: isDept,
        organizationType,
        department: deptDoc
          ? {
              id: String(deptDoc._id),
              name: deptDoc.name,
              code: deptDoc.code,
              hodName: deptDoc.hodName || session.name,
              hodEmail: deptDoc.hodEmail || session.email,
              status: deptDoc.status,
            }
          : isDept
          ? {
              id: session.departmentId,
              name: session.departmentName,
              code: session.departmentCode,
              hodName: session.name,
              hodEmail: session.email,
            }
          : null,
        permissions: {
          canEditLogo,
          canEditThemeColor,
          canEditOrganizationProfile: !isDept,
        },
        institute: {
          id: institute._id.toString(),
          name: institute.name || "",
          code: institute.code || "",
          organizationType,
          email: institute.email || "",
          phone: institute.phone || "",
          address: institute.address || "",
          city: institute.city || "",
          contactPerson: institute.contactPerson || "",
          logo: institute.logo || "",
          themeColor: institute.themeColor || "#2D3A4A",
          adminPassword: isDept ? "" : institute.adminPassword || "",
          validUntil: institute.validUntil ? new Date(institute.validUntil).toISOString() : null,
          status: institute.status || "active",
          limits: institute.limits || null,
          smsGateway: isDept
            ? null
            : {
                enabled: Boolean(institute.smsGateway?.enabled),
                provider: "textbee",
                deviceId: institute.smsGateway?.deviceId || "",
                simSlotIndex:
                  institute.smsGateway?.simSlotIndex === 0 ||
                  institute.smsGateway?.simSlotIndex === 1
                    ? institute.smsGateway.simSlotIndex
                    : null,
                hasApiKey: Boolean(institute.smsGateway?.apiKey),
                apiKeyMasked: maskApiKey(institute.smsGateway?.apiKey),
              },
        },
      })
    }

    // 2. If logged in as Super Admin, return global platform settings
    let settings = await GlobalSettings.findOne().lean()
    if (!settings) {
      settings = await GlobalSettings.create({
        platformName: "Progrentures Exam Platform",
        supportEmail: "support@progrentures.com",
        supportPhone: "+91 93094 70958",
      })
    }

    return NextResponse.json({
      success: true,
      isSuperAdmin: true,
      settings,
    })
  } catch (err: any) {
    console.error("[GetAdminSettings] Error:", err)
    return NextResponse.json({ error: err?.message || "Internal server error" }, { status: 500 })
  }
}

// POST /api/admin/settings
export async function POST(req: Request) {
  try {
    const session = await getSession(req)
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
    if (isTeamMemberSession(session)) {
      return NextResponse.json(
        { error: "Only the Organization Admin can modify organization settings." },
        { status: 403 }
      )
    }

    await connectDB()
    const body = await req.json()

    if (isDepartmentSession(session)) {
      if (body.logo !== undefined || body.themeColor !== undefined) {
        return NextResponse.json(
          { error: "Department coordinators cannot modify College profile or branding." },
          { status: 403 }
        )
      }

      if (body.newPassword && typeof body.newPassword === "string") {
        const trimmedPass = body.newPassword.trim()
        if (trimmedPass.length < 6) {
          return NextResponse.json(
            { error: "New password must be at least 6 characters long." },
            { status: 400 }
          )
        }

        const user = await User.findById(session.id)
        if (!user) {
          return NextResponse.json({ error: "Department coordinator account not found." }, { status: 404 })
        }
        user.password = trimmedPass
        await user.save()

        if (session.departmentId) {
          await Department.findByIdAndUpdate(session.departmentId, {
            $set: { hodPassword: trimmedPass },
          })
        }

        return NextResponse.json({
          success: true,
          isDepartment: true,
          message: "Department login password updated successfully!",
        })
      }

      return NextResponse.json(
        { error: "No editable department settings were provided." },
        { status: 400 }
      )
    }

    // 1. Coaching Institute saves their profile, logo, and theme color
    if (session.instituteId) {
      const institute = await Institute.findById(session.instituteId)
      if (!institute) {
        return NextResponse.json({ error: "Institute not found" }, { status: 404 })
      }

      const canEditLogo = institute.limits?.features?.customLogo !== false
      const canEditThemeColor = institute.limits?.features?.customThemeColor !== false

      // Organization details (name, contactPerson, phone, email, city, address) are read-only for organizations.
      if (body.logo !== undefined && body.logo !== (institute.logo || "")) {
        if (!canEditLogo) {
          return NextResponse.json(
            { error: "Custom Logo editing is disabled for your organization. Contact administrator." },
            { status: 403 }
          )
        }
        institute.logo = body.logo
      }

      if (body.themeColor !== undefined && body.themeColor !== (institute.themeColor || "#2D3A4A")) {
        if (!canEditThemeColor) {
          return NextResponse.json(
            { error: "Theme Color customization is disabled for your organization. Contact administrator." },
            { status: 403 }
          )
        }
        institute.themeColor = body.themeColor
      }

      // Handle password update if provided
      if (body.newPassword && typeof body.newPassword === "string") {
        const trimmedPass = body.newPassword.trim()
        if (trimmedPass.length < 6) {
          return NextResponse.json({ error: "New password must be at least 6 characters long." }, { status: 400 })
        }
        institute.adminPassword = trimmedPass

        // Also update User account for this institute admin
        const user = await User.findOne({
          $or: [{ _id: institute.adminUserId }, { email: institute.email }],
        })
        if (user) {
          user.password = trimmedPass
          await user.save()
        }
      }

      // Handle per-organization Android SMS Gateway (TextBee) settings
      if (body.smsGateway && typeof body.smsGateway === "object") {
        const currentGw = institute.smsGateway || {
          enabled: false,
          provider: "textbee" as const,
          apiKey: "",
          deviceId: "",
          simSlotIndex: null,
        }
        const incoming = body.smsGateway as Record<string, unknown>
        const nextApiKey =
          incoming.clearApiKey === true
            ? ""
            : typeof incoming.apiKey === "string" && incoming.apiKey.trim()
              ? incoming.apiKey.trim()
              : currentGw.apiKey || ""
        const nextDeviceId =
          typeof incoming.deviceId === "string"
            ? incoming.deviceId.trim()
            : currentGw.deviceId || ""
        const rawSlot = incoming.simSlotIndex
        const nextSimSlot =
          rawSlot === 0 || rawSlot === "0"
            ? 0
            : rawSlot === 1 || rawSlot === "1"
              ? 1
              : rawSlot === "" || rawSlot === null
                ? null
                : currentGw.simSlotIndex ?? null

        const nextGateway = {
          enabled: Boolean(incoming.enabled),
          provider: "textbee" as const,
          apiKey: nextApiKey,
          deviceId: nextDeviceId,
          simSlotIndex: nextSimSlot,
        }
        institute.smsGateway = nextGateway
        institute.markModified("smsGateway")
        await Institute.collection.updateOne(
          { _id: institute._id },
          { $set: { smsGateway: nextGateway } }
        )
      }

      await institute.save()

      return NextResponse.json({
        success: true,
        isInstitute: true,
        permissions: {
          canEditLogo,
          canEditThemeColor,
        },
        message: body.newPassword ? "Settings and password updated successfully!" : "Settings saved successfully!",
        institute: {
          id: institute._id.toString(),
          name: institute.name,
          code: institute.code,
          email: institute.email,
          phone: institute.phone || "",
          address: institute.address || "",
          city: institute.city || "",
          contactPerson: institute.contactPerson || "",
          logo: institute.logo || "",
          themeColor: institute.themeColor || "#2D3A4A",
          adminPassword: institute.adminPassword || "",
          limits: institute.limits || null,
          smsGateway: {
            enabled: Boolean(institute.smsGateway?.enabled),
            provider: "textbee",
            deviceId: institute.smsGateway?.deviceId || "",
            simSlotIndex:
              institute.smsGateway?.simSlotIndex === 0 ||
              institute.smsGateway?.simSlotIndex === 1
                ? institute.smsGateway.simSlotIndex
                : null,
            hasApiKey: Boolean(institute.smsGateway?.apiKey),
            apiKeyMasked: maskApiKey(institute.smsGateway?.apiKey),
          },
        },
      })
    }

    // 2. Super Admin saves platform configuration
    if (!["super_admin", "admin"].includes(session.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { platformName, supportEmail, supportPhone } = body
    let settings = await GlobalSettings.findOne()
    if (!settings) {
      settings = new GlobalSettings()
    }

    if (platformName !== undefined) settings.platformName = platformName
    if (supportEmail !== undefined) settings.supportEmail = supportEmail
    if (supportPhone !== undefined) settings.supportPhone = supportPhone

    await settings.save()

    return NextResponse.json({ success: true, settings })
  } catch (err: any) {
    console.error("[SaveAdminSettings] Error:", err)
    return NextResponse.json({ error: err?.message || "Internal server error" }, { status: 500 })
  }
}
