import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { jwtVerify } from "jose"

const SECRET = new TextEncoder().encode(
  process.env.AUTH_SECRET ?? "progrentures-auth-secret-change-in-production"
)
const COOKIE_NAME = "admin_token"
const STUDENT_COOKIE_NAME = "student_token"
const PUBLIC_ADMIN_PATHS = ["/admin/register"]
const PUBLIC_STUDENT_PATHS = ["/student/login"]

async function handleStudentProxy(req: NextRequest, pathname: string) {
  const requestHeaders = new Headers(req.headers)
  requestHeaders.set("x-pathname", pathname)

  const token = req.cookies.get(STUDENT_COOKIE_NAME)?.value
  const isLoginPage = PUBLIC_STUDENT_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))

  if (!token) {
    if (isLoginPage) {
      return NextResponse.next({ request: { headers: requestHeaders } })
    }
    const loginUrl = new URL("/student/login", req.nextUrl.origin)
    loginUrl.searchParams.set("callbackUrl", pathname)
    return NextResponse.redirect(loginUrl)
  }

  try {
    const { payload } = await jwtVerify(token, SECRET)
    const role = typeof payload.role === "string" ? payload.role : ""
    const instituteId = typeof payload.instituteId === "string" ? payload.instituteId : ""
    const organizationType = payload.organizationType === "college" ? "college" : "coaching"

    if (role !== "student" || !instituteId || organizationType === "college") {
      if (isLoginPage) {
        const res = NextResponse.next({ request: { headers: requestHeaders } })
        res.cookies.delete(STUDENT_COOKIE_NAME)
        return res
      }
      const res = NextResponse.redirect(new URL("/student/login", req.nextUrl.origin))
      res.cookies.delete(STUDENT_COOKIE_NAME)
      return res
    }

    if (isLoginPage) {
      return NextResponse.redirect(new URL("/student", req.nextUrl.origin))
    }

    return NextResponse.next({ request: { headers: requestHeaders } })
  } catch {
    if (isLoginPage) {
      const res = NextResponse.next({ request: { headers: requestHeaders } })
      res.cookies.delete(STUDENT_COOKIE_NAME)
      return res
    }
    const res = NextResponse.redirect(new URL("/student/login", req.nextUrl.origin))
    res.cookies.delete(STUDENT_COOKIE_NAME)
    return res
  }
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl

  if (pathname === "/student" || pathname.startsWith("/student/")) {
    return handleStudentProxy(req, pathname)
  }

  if (!pathname.startsWith("/admin")) return NextResponse.next()

  const requestHeaders = new Headers(req.headers)
  requestHeaders.set("x-pathname", pathname)

  if (pathname === "/admin/login" || pathname.startsWith("/admin/login/")) {
    return NextResponse.next({ request: { headers: requestHeaders } })
  }

  if (PUBLIC_ADMIN_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return NextResponse.next({ request: { headers: requestHeaders } })
  }

  // Differentiate super admin routes (/admin/institutes, /admin/overview, /admin/question-bank, /admin/uploaded-papers)
  // from regular organization dashboard routes (/admin, /admin/exams, /admin/students, etc.)
  const isSuperAdminPath =
    pathname.startsWith("/admin/institutes") ||
    pathname.startsWith("/admin/overview") ||
    pathname.startsWith("/admin/question-bank") ||
    pathname.startsWith("/admin/uploaded-papers") ||
    pathname.startsWith("/admin/chapter-wise")
  const defaultLoginPath = isSuperAdminPath ? "/" : "/institute/login"

  const token = req.cookies.get(COOKIE_NAME)?.value
  if (!token) {
    const loginUrl = new URL(defaultLoginPath, req.nextUrl.origin)
    if (!isSuperAdminPath) {
      loginUrl.searchParams.set("callbackUrl", pathname)
    }
    return NextResponse.redirect(loginUrl)
  }

  try {
    const { payload } = await jwtVerify(token, SECRET)
    const role = typeof payload.role === "string" ? payload.role : ""
    const instituteId = typeof payload.instituteId === "string" ? payload.instituteId : ""
    const organizationType = payload.organizationType === "college" ? "college" : "coaching"
    const isDepartment = role === "department"
    const isTeamMember = role === "team_member"
    const isSuperAdmin = !instituteId && (role === "super_admin" || role === "admin")
    const isInstitute = Boolean(
      instituteId || role === "institute" || role === "coaching_institute" || isDepartment || isTeamMember
    )

    if (!isSuperAdmin && !isInstitute) {
      const loginUrl = new URL(defaultLoginPath, req.nextUrl.origin)
      const res = NextResponse.redirect(loginUrl)
      res.cookies.delete(COOKIE_NAME)
      return res
    }

    if (isSuperAdminPath && !isSuperAdmin) {
      return NextResponse.redirect(new URL("/", req.nextUrl.origin))
    }

    // Department coordinators cannot access College-wide /admin/departments or /admin/queries (Contact Support).
    // Team Members belong strictly to coaching organizations and cannot manage departments, teams, settings, or support.
    if (
      (pathname.startsWith("/admin/departments") &&
        (isDepartment || isTeamMember || (!isSuperAdmin && organizationType !== "college"))) ||
      (pathname.startsWith("/admin/team") &&
        (isDepartment || isTeamMember || (!isSuperAdmin && organizationType === "college"))) ||
      (pathname.startsWith("/admin/practice-tracker") &&
        (isDepartment || isTeamMember || (!isSuperAdmin && organizationType === "college"))) ||
      (pathname.startsWith("/admin/queries") && (isDepartment || isTeamMember)) ||
      (pathname.startsWith("/admin/settings") && isTeamMember)
    ) {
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
  matcher: ["/admin/:path*", "/student/:path*"],
}
