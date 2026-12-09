import { headers } from "next/headers"
import { getStudentSession } from "@/lib/auth"
import StudentShell from "@/components/student/StudentShell"
import { connectDB } from "@/lib/db"
import Institute from "@/models/Institute"

interface CachedStudentInstitute {
  name: string
  code: string
  logo: string | null
  themeColor: string
  cachedAt: number
}

const studentInstituteCache = new Map<string, CachedStudentInstitute>()
const STUDENT_INSTITUTE_CACHE_TTL_MS = 60_000

async function resolveCachedStudentInstitute(
  instituteId: string,
  fallbackName: string,
  fallbackCode: string
): Promise<{ name: string; code: string; logo: string | null; themeColor: string }> {
  const existing = studentInstituteCache.get(instituteId)
  if (existing && Date.now() - existing.cachedAt < STUDENT_INSTITUTE_CACHE_TTL_MS) {
    return {
      name: existing.name,
      code: existing.code,
      logo: existing.logo,
      themeColor: existing.themeColor,
    }
  }
  try {
    await connectDB()
    const inst = (await Institute.findById(instituteId)
      .select("name code logo themeColor")
      .lean()) as any
    if (inst) {
      const resolved = {
        name: inst.name || fallbackName,
        code: inst.code || fallbackCode,
        logo: inst.logo || null,
        themeColor: inst.themeColor || "#324158",
      }
      studentInstituteCache.set(instituteId, { ...resolved, cachedAt: Date.now() })
      return resolved
    }
  } catch {
    // fallback to session values
  }
  return { name: fallbackName, code: fallbackCode, logo: null, themeColor: "#324158" }
}

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const headersList = await headers()
  const currentPath = headersList.get("x-pathname") || ""
  const isAuthPage =
    currentPath === "/student/login" || currentPath.startsWith("/student/login/")

  if (isAuthPage) {
    return <>{children}</>
  }

  const session = await getStudentSession()
  if (!session) {
    return <>{children}</>
  }

  const resolvedInst = session.instituteId
    ? await resolveCachedStudentInstitute(
        session.instituteId,
        session.instituteName || "Coaching Organization",
        session.instituteCode || ""
      )
    : {
        name: session.instituteName || "Coaching Organization",
        code: session.instituteCode || "",
        logo: null,
        themeColor: "#324158",
      }

  return (
    <StudentShell
      studentName={session.name}
      studentEmail={session.email}
      rollNumber={session.rollNumber}
      batch={session.batch}
      instituteName={resolvedInst.name}
      instituteCode={resolvedInst.code}
      instituteLogo={resolvedInst.logo}
      themeColor={resolvedInst.themeColor}
    >
      {children}
    </StudentShell>
  )
}

