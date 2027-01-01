import type { Metadata } from "next"
import AdminLoginClient from "@/components/admin/AdminLoginClient"

export const metadata: Metadata = {
  title: "Organization Login | Testro Lab",
  description: "Sign in to your Coaching Organization, Team Member, or College portal on Testro Lab.",
}

/**
 * Organization/Institute Login Page (/institute/login)
 * 
 * Always renders the Organization Login form so organizations can sign in
 * without conflicting with platform admin credentials or redirects.
 */
export default async function InstituteLoginPage() {
  return <AdminLoginClient portalType="institute" />
}
