import type { Metadata } from "next"
import AdminLoginClient from "@/components/admin/AdminLoginClient"

export const metadata: Metadata = {
  title: "Department Login | Testro Lab",
  description: "Sign in to your College Department portal to manage exams, students, and results.",
}

export default function DepartmentLoginPage() {
  return <AdminLoginClient portalType="department" />
}

