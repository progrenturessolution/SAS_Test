"use client"

import { usePathname } from "next/navigation"
import StudentSidebar from "@/components/student/StudentSidebar"
import { Toaster } from "sonner"

interface StudentShellProps {
  children: React.ReactNode
  studentName: string
  studentEmail: string
  rollNumber?: string
  batch?: string
  instituteName: string
  instituteCode?: string
  instituteLogo?: string | null
  themeColor: string
}

const AUTH_FREE_PATHS = ["/student/login"]

export default function StudentShell({
  children,
  studentName,
  studentEmail,
  rollNumber,
  batch,
  instituteName,
  instituteCode,
  instituteLogo,
  themeColor,
}: StudentShellProps) {
  const pathname = usePathname() || ""
  const isAuthPage = AUTH_FREE_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  )

  if (isAuthPage) {
    return <>{children}</>
  }

  return (
    <div className="flex min-h-screen w-full flex-col overflow-x-hidden bg-[#F5F6FA] lg:h-screen lg:flex-row lg:overflow-hidden">
      <Toaster position="top-right" richColors />
      <StudentSidebar
        studentName={studentName}
        studentEmail={studentEmail}
        rollNumber={rollNumber}
        batch={batch}
        instituteName={instituteName}
        instituteCode={instituteCode}
        instituteLogo={instituteLogo}
        themeColor={themeColor}
      />
      <main className="min-w-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
        {children}
      </main>
    </div>
  )
}

