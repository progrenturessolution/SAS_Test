import type { Metadata } from "next"
import { redirect } from "next/navigation"
import AdminLoginClient from "@/components/admin/AdminLoginClient"

export const metadata: Metadata = {
  title: "Platform Admin Login | Testro Lab",
  description: "Sign in to the Testro Lab platform administration portal.",
  robots: {
    index: false,
    follow: false,
  },
}

/**
 * Private Platform Admin Login Page
 *
 * Always renders the Platform Admin Login form when accessed directly,
 * even if an organization/institute session cookie is already present.
 */
export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams?: Promise<{ type?: string }>
}) {
  const sp = searchParams ? await searchParams : {}
  if (sp.type === "institute") {
    redirect("/institute/login")
  }

  return <AdminLoginClient portalType="admin" />
}

