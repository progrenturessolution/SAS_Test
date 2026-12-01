import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { jwtVerify } from "jose"
import { evaluateMaintenanceRequest } from "@/lib/maintenance"

const SECRET = new TextEncoder().encode(
  process.env.AUTH_SECRET ?? "progrentures-auth-secret-change-in-production"
)
const COOKIE_NAME = "admin_token"
const PUBLIC_ADMIN_PATHS = ["/admin/login", "/admin/register"]

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl

  // Full-site lockdown when maintenance mode is active: block all APIs (503) and redirect every page URL to /
  const maintenanceDecision = evaluateMaintenanceRequest(pathname)
  if (maintenanceDecision === "block_api") {
    return NextResponse.json(
      { error: "Platform is currently under scheduled maintenance. Please try again shortly." },
      { status: 503, headers: { "Retry-After": "3600", "Cache-Control": "no-store" } }
    )
  }
  if (maintenanceDecision === "redirect_home") {
    const res = NextResponse.redirect(new URL("/", req.nextUrl.origin))
    res.headers.set("Cache-Control", "no-store")
    return res
  }

  if (!pathname.startsWith("/admin")) return NextResponse.next()

  const requestHeaders = new Headers(req.headers)
  requestHeaders.set("x-pathname", pathname)

  if (PUBLIC_ADMIN_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return NextResponse.next({ request: { headers: requestHeaders } })
  }

  // Differentiate super admin routes (/admin/institutes, /admin/overview)
  // from regular organization dashboard routes (/admin, /admin/exams, /admin/students, etc.)
  const isSuperAdminPath =
    pathname.startsWith("/admin/institutes") || pathname.startsWith("/admin/overview")
  const defaultLoginPath = isSuperAdminPath ? "/admin/login" : "/institute/login"

  const token = req.cookies.get(COOKIE_NAME)?.value
  if (!token) {
    const loginUrl = new URL(defaultLoginPath, req.nextUrl.origin)
    loginUrl.searchParams.set("callbackUrl", pathname)
    return NextResponse.redirect(loginUrl)
  }

  try {
    const { payload } = await jwtVerify(token, SECRET)
    const role = typeof payload.role === "string" ? payload.role : ""
    const instituteId = typeof payload.instituteId === "string" ? payload.instituteId : ""
    const organizationType = payload.organizationType === "college" ? "college" : "coaching"
    const isDepartment = role === "department"
    const isSuperAdmin = !instituteId && (role === "super_admin" || role === "admin")
    const isInstitute = Boolean(
      instituteId || role === "institute" || role === "coaching_institute" || isDepartment
    )

    if (!isSuperAdmin && !isInstitute) {
      const loginUrl = new URL(defaultLoginPath, req.nextUrl.origin)
      const res = NextResponse.redirect(loginUrl)
      res.cookies.delete(COOKIE_NAME)
      return res
    }

    if (isSuperAdminPath && !isSuperAdmin) {
      const loginUrl = new URL("/admin/login", req.nextUrl.origin)
      loginUrl.searchParams.set("callbackUrl", pathname)
      return NextResponse.redirect(loginUrl)
    }

    // Department coordinators cannot access College-wide /admin/departments management
    if (pathname.startsWith("/admin/departments") && (isDepartment || (!isSuperAdmin && organizationType !== "college"))) {
      return NextResponse.redirect(new URL("/admin", req.nextUrl.origin))
    }

    // Colleges & Departments do not use Coaching-only Entrance (NEET/JEE) or Other Exams (UPSC)
    if (
      !isSuperAdmin &&
      organizationType === "college" &&
      (pathname.startsWith("/admin/ai-generator") || pathname.startsWith("/admin/other-exams"))
    ) {
      return NextResponse.redirect(new URL("/admin", req.nextUrl.origin))
    }

    // Only College Admin monitors/manages College, whereas Department Admin creates Exams & Departmental Exams
    if (
      !isSuperAdmin &&
      organizationType === "college" &&
      !isDepartment &&
      (pathname.startsWith("/admin/exams") || pathname.startsWith("/admin/departmental-exams"))
    ) {
      return NextResponse.redirect(new URL("/admin/departments", req.nextUrl.origin))
    }

    // Coaching institutes cannot access College-only Departmental Exams studio
    if (!isSuperAdmin && organizationType !== "college" && pathname.startsWith("/admin/departmental-exams")) {
      return NextResponse.redirect(new URL("/admin", req.nextUrl.origin))
    }

    return NextResponse.next({ request: { headers: requestHeaders } })
  } catch {
    const loginUrl = new URL(defaultLoginPath, req.nextUrl.origin)
    const res = NextResponse.redirect(loginUrl)
    res.cookies.delete(COOKIE_NAME)
    return res
  }
}

export default proxy

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2|css|js|map)$).*)",
  ],
}
