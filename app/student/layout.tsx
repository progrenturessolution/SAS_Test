import { headers } from "next/headers"
import { getStudentSession } from "@/lib/auth"
import StudentShell from "@/components/student/StudentShell"
import { connectDB } from "@/lib/db"
import Institute from "@/models/Institute"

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

  let instituteName = session.instituteName || "Coaching Organization"
  let instituteCode = session.instituteCode || ""
  let instituteLogo: string | null = null
  let themeColor = "#324158"

  try {
    await connectDB()
    const inst = (await Institute.findById(session.instituteId)
      .select("name code logo themeColor")
      .lean()) as any
    if (inst) {
      instituteName = inst.name || instituteName
      instituteCode = inst.code || instituteCode
      instituteLogo = inst.logo || null
      themeColor = inst.themeColor || "#324158"
    }
  } catch {
    // fallback to session values
  }

  return (
    <StudentShell
      studentName={session.name}
      studentEmail={session.email}
      rollNumber={session.rollNumber}
      batch={session.batch}
      instituteName={instituteName}
      instituteCode={instituteCode}
      instituteLogo={instituteLogo}
      themeColor={themeColor}
    >
      {children}
    </StudentShell>
  )
}

