import { NextResponse } from "next/server"
import bcrypt from "bcryptjs"
import connectDB from "@/lib/mongodb"
import User from "@/models/User"
import Institute from "@/models/Institute"
import {
  COOKIE_MAX_AGE,
  createStudentSession,
  STUDENT_COOKIE_NAME,
} from "@/lib/auth"
import { normalizeOrganizationType } from "@/lib/tenantScope"

export async function GET() {
  try {
    await connectDB()
  } catch {}
  return NextResponse.json({ ok: true })
}

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const cleanEmail = String(body?.email || "").trim().toLowerCase()
    const password = String(body?.password || "")

    if (!cleanEmail || !password) {
      return NextResponse.json(
        { error: "Email and password are required." },
        { status: 400 }
      )
    }

    await connectDB()

    const student = (await User.findOne({ email: cleanEmail })
      .select(
        "name email password role rollNumber batch instituteId departmentId status isActive deactivationReason examPassword"
      )
      .lean()) as any

    if (!student || student.role !== "student") {
      return NextResponse.json(
        { error: "Invalid student email or password." },
        { status: 401 }
      )
    }

    const isPasswordValid = await bcrypt.compare(password, student.password)
    if (!isPasswordValid) {
      return NextResponse.json(
        { error: "Invalid student email or password." },
        { status: 401 }
      )
    }

    if (typeof student.password === "string" && /^\$2[aby]\$(1[0-9]|2[0-9])\$/.test(student.password)) {
      void bcrypt
        .hash(password, 8)
        .then((fastHash) => User.updateOne({ _id: student._id }, { $set: { password: fastHash } }))
        .catch(() => {})
    }

    if (
      student.status === "deactivated" ||
      student.status === "suspended" ||
      student.isActive === false
    ) {
      return NextResponse.json(
        {
          error:
            String(student.deactivationReason || "").trim() ||
            "Your student account has been deactivated. Please contact your coaching administrator.",
        },
        { status: 403 }
      )
    }

    if (student.departmentId) {
      return NextResponse.json(
        {
          error:
            "Student portal login is only available for coaching organizations, not college students.",
        },
        { status: 403 }
      )
    }

    if (!student.instituteId) {
      return NextResponse.json(
        { error: "Your account is not linked to any coaching organization." },
        { status: 403 }
      )
    }

    const institute = (await Institute.findById(student.instituteId)
      .select("name code organizationType status validUntil limits")
      .lean()) as any

    if (!institute) {
      return NextResponse.json(
        { error: "Coaching organization not found." },
        { status: 403 }
      )
    }

    if (normalizeOrganizationType(institute.organizationType) === "college") {
      return NextResponse.json(
        {
          error:
            "Student portal login is only available for coaching organizations. College students cannot log in here.",
        },
        { status: 403 }
      )
    }

    if (institute.status !== "active") {
      return NextResponse.json(
        {
          error:
            "Your coaching organization account is currently suspended or inactive. Contact administrator.",
        },
        { status: 403 }
      )
    }

    if (institute.validUntil && new Date(institute.validUntil).getTime() < Date.now()) {
      return NextResponse.json(
        {
          error:
            "Your coaching organization's subscription has expired. Contact your coaching administrator.",
        },
        { status: 403 }
      )
    }

    if (!student.examPassword && password.trim()) {
      void User.updateOne(
        { _id: student._id },
        { $set: { examPassword: password.trim() } }
      ).catch(() => {})
    }

    const token = await createStudentSession({
      id: String(student._id),
      name: String(student.name),
      email: String(student.email),
      rollNumber: student.rollNumber ? String(student.rollNumber) : "",
      role: "student",
      instituteId: String(institute._id),
      instituteName: String(institute.name || ""),
      instituteCode: String(institute.code || ""),
      organizationType: "coaching",
      batch: student.batch ? String(student.batch) : "",
    })

    const response = NextResponse.json({
      ok: true,
      student: {
        id: String(student._id),
        name: String(student.name),
        email: String(student.email),
        rollNumber: student.rollNumber || "",
        instituteName: institute.name,
      },
    })

    response.cookies.set(STUDENT_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: COOKIE_MAX_AGE,
    })

    return response
  } catch (error) {
    console.error("[StudentLogin] Error:", error)
    return NextResponse.json(
      { error: "Unable to sign in right now. Please try again." },
      { status: 500 }
    )
  }
}

