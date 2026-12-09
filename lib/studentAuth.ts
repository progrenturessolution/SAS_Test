import { getStudentSession, type StudentSession } from "@/lib/auth"
import connectDB from "@/lib/mongodb"
import Institute from "@/models/Institute"
import User from "@/models/User"
import Exam from "@/models/Exam"
import { normalizeOrganizationType } from "@/lib/tenantScope"

export interface VerifiedCoachingStudentContext {
  ok: true
  session: StudentSession
  student: {
    _id: string
    name: string
    email: string
    rollNumber: string
    phone: string
    batch: string
    maxPracticeExams: number
    practiceExamsUsed: number
    remainingPracticeExams: number
  }
  institute: {
    _id: string
    name: string
    code: string
    logo: string | null
    themeColor: string
    organizationType: "coaching"
    limits: Record<string, any>
  }
}

export interface RejectedStudentContext {
  ok: false
  status: number
  error: string
}

export type StudentVerificationResult = VerifiedCoachingStudentContext | RejectedStudentContext

/**
 * Verifies the student cookie and live database state.
 * Strictly blocks college students, department-scoped students, deactivated accounts,
 * and expired or inactive coaching organizations.
 */
export async function resolveVerifiedCoachingStudent(
  req?: Request
): Promise<StudentVerificationResult> {
  const session = await getStudentSession(req)
  if (!session) {
    return {
      ok: false,
      status: 401,
      error: "Unauthorized. Please log in to your Student Portal.",
    }
  }

  await connectDB()

  const [studentDoc, instituteDoc] = await Promise.all([
    User.findById(session.id)
      .select(
        "name email rollNumber phone batch role status isActive deactivationReason instituteId departmentId maxPracticeExams practiceExamsUsed"
      )
      .lean() as Promise<any>,
    Institute.findById(session.instituteId)
      .select("name code logo themeColor organizationType status validUntil limits")
      .lean() as Promise<any>,
  ])

  if (!studentDoc || studentDoc.role !== "student") {
    return {
      ok: false,
      status: 401,
      error: "Student account not found.",
    }
  }

  if (studentDoc.departmentId) {
    return {
      ok: false,
      status: 403,
      error: "Student portal is only available for coaching organization students, not college students.",
    }
  }

  if (studentDoc.status === "deactivated" || studentDoc.status === "suspended" || studentDoc.isActive === false) {
    return {
      ok: false,
      status: 403,
      error:
        String(studentDoc.deactivationReason || "").trim() ||
        "Your student account has been deactivated. Contact your coaching administrator.",
    }
  }

  if (!instituteDoc || String(studentDoc.instituteId || "") !== String(instituteDoc._id || "")) {
    return {
      ok: false,
      status: 403,
      error: "Your coaching organization could not be verified.",
    }
  }

  if (normalizeOrganizationType(instituteDoc.organizationType) === "college") {
    return {
      ok: false,
      status: 403,
      error: "Student portal login is only available for coaching organizations, not colleges.",
    }
  }

  if (instituteDoc.status !== "active") {
    return {
      ok: false,
      status: 403,
      error: "Your coaching organization account is currently inactive.",
    }
  }

  if (instituteDoc.validUntil && new Date(instituteDoc.validUntil).getTime() < Date.now()) {
    return {
      ok: false,
      status: 403,
      error: "Your coaching organization's subscription has expired.",
    }
  }

  const createdPracticeCount = await Exam.countDocuments({
    isStudentPractice: true,
    studentOwnerId: studentDoc._id,
  })
  const storedUsed = Math.max(0, Number(studentDoc.practiceExamsUsed) || 0)
  const practiceExamsUsed = Math.max(storedUsed, createdPracticeCount)
  const maxPracticeExams =
    typeof studentDoc.maxPracticeExams === "number"
      ? Math.max(0, studentDoc.maxPracticeExams)
      : 5
  const remainingPracticeExams = Math.max(0, maxPracticeExams - practiceExamsUsed)

  return {
    ok: true,
    session,
    student: {
      _id: String(studentDoc._id),
      name: String(studentDoc.name || session.name),
      email: String(studentDoc.email || session.email).toLowerCase(),
      rollNumber: String(studentDoc.rollNumber || session.rollNumber || ""),
      phone: String(studentDoc.phone || ""),
      batch: String(studentDoc.batch || ""),
      maxPracticeExams,
      practiceExamsUsed,
      remainingPracticeExams,
    },
    institute: {
      _id: String(instituteDoc._id),
      name: String(instituteDoc.name || session.instituteName || "Coaching Organization"),
      code: String(instituteDoc.code || session.instituteCode || ""),
      logo: instituteDoc.logo || null,
      themeColor: String(instituteDoc.themeColor || "#324158"),
      organizationType: "coaching",
      limits: instituteDoc.limits || {},
    },
  }
}

