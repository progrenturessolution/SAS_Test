import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import connectDB from "@/lib/mongodb"
import Institute from "@/models/Institute"
import { isDepartmentSession, isTeamMemberSession } from "@/lib/tenantScope"
import { normalizeIndianPhone, sendTextBeeSms } from "@/lib/smsGateway"

export async function POST(req: Request) {
  try {
    const session = await getSession(req)
    if (!session || !session.instituteId) {
      return NextResponse.json({ error: "Organization admin access required." }, { status: 401 })
    }
    if (isDepartmentSession(session) || isTeamMemberSession(session)) {
      return NextResponse.json(
        { error: "Only the Organization Admin can test the SMS gateway." },
        { status: 403 }
      )
    }

    const body = await req.json().catch(() => ({}))
    const normalizedPhone = normalizeIndianPhone(body?.testPhone)
    if (!normalizedPhone) {
      return NextResponse.json(
        { error: "Please enter a valid 10-digit Indian mobile number (or +91 format)." },
        { status: 400 }
      )
    }

    await connectDB()
    const institute = (await Institute.findById(session.instituteId)
      .select("name smsGateway")
      .lean()) as any
    if (!institute) {
      return NextResponse.json({ error: "Organization not found." }, { status: 404 })
    }

    const apiKey =
      typeof body?.apiKey === "string" && body.apiKey.trim()
        ? body.apiKey.trim()
        : String(institute.smsGateway?.apiKey || "").trim()
    const deviceId =
      typeof body?.deviceId === "string"
        ? body.deviceId.trim()
        : String(institute.smsGateway?.deviceId || "").trim()
    const rawSlot = body?.simSlotIndex
    const simSlotIndex =
      rawSlot === 0 || rawSlot === "0"
        ? 0
        : rawSlot === 1 || rawSlot === "1"
          ? 1
          : rawSlot === null || rawSlot === ""
            ? null
            : institute.smsGateway?.simSlotIndex ?? null

    if (!apiKey) {
      return NextResponse.json(
        { error: "Please enter and save your TextBee API Key first." },
        { status: 400 }
      )
    }

    const message = `Test SMS from ${institute.name || "Testro Lab"}: Your Android SMS Gateway is connected and ready!`
    const result = await sendTextBeeSms({
      apiKey,
      deviceId,
      simSlotIndex,
      recipient: normalizedPhone,
      message,
    })

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error || "Failed to send test SMS." },
        { status: 502 }
      )
    }

    return NextResponse.json({
      ok: true,
      message: `Test SMS sent to ${normalizedPhone}!`,
    })
  } catch (err: any) {
    console.error("[TestSMS] Error:", err)
    return NextResponse.json({ error: err?.message || "Failed to send test SMS." }, { status: 500 })
  }
}

