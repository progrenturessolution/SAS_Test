import { SignJWT, jwtVerify } from "jose"
import { cookies } from "next/headers"

import type { TeamPermissions } from "@/lib/tenantScope"

const SECRET = new TextEncoder().encode(
  process.env.AUTH_SECRET ?? "progrentures-auth-secret-change-in-production"
)
const COOKIE_NAME = "admin_token"
const STUDENT_COOKIE_NAME = "student_token"
const COOKIE_MAX_AGE = 60 * 60 * 24 * 7 // 7 days

export interface AdminSession {
  id: string
  name: string
  email: string
  role: "super_admin" | "admin" | "institute" | "department" | "team_member" | "student" | string
  instituteId?: string
  instituteName?: string
  instituteCode?: string
  organizationType?: "coaching" | "college"
  departmentId?: string
  departmentName?: string
  departmentCode?: string
  teamPermissions?: TeamPermissions
}

export interface StudentSession {
  id: string
  name: string
  email: string
  rollNumber?: string
  role: "student"
  instituteId: string
  instituteName?: string
  instituteCode?: string
  organizationType: "coaching"
  batch?: string
}

export async function createSession(payload: AdminSession): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(SECRET)
}

export async function createStudentSession(payload: StudentSession): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(SECRET)
}

async function readCookieToken(cookieName: string, req?: Request, allowBearer = false): Promise<string | undefined> {
  let token: string | undefined

  if (req) {
    if (allowBearer) {
      const authHeader = req.headers.get("authorization")
      if (authHeader && authHeader.startsWith("Bearer ")) {
        token = authHeader.substring(7).trim()
      }
    }
    if (!token) {
      const cookieHeader = req.headers.get("cookie")
      if (cookieHeader) {
        const escaped = cookieName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]*)`))
        if (match) {
          token = decodeURIComponent(match[1])
        }
      }
    }
  }

  if (!token) {
    try {
      const cookieStore = await cookies()
      token = cookieStore.get(cookieName)?.value
    } catch {
      // cookies() may throw if called outside request context
    }
  }

  return token
}

export async function getSession(req?: Request): Promise<AdminSession | null> {
  try {
    const token = await readCookieToken(COOKIE_NAME, req, true)
    if (!token) return null
    const { payload } = await jwtVerify(token, SECRET)
    const session = payload as unknown as AdminSession
    if (session?.role === "student") return null
    return session
  } catch {
    return null
  }
}

export async function getStudentSession(req?: Request): Promise<StudentSession | null> {
  try {
    const token = await readCookieToken(STUDENT_COOKIE_NAME, req, false)
    if (!token) return null
    const { payload } = await jwtVerify(token, SECRET)
    const session = payload as unknown as StudentSession
    if (
      !session ||
      session.role !== "student" ||
      !session.id ||
      !session.instituteId ||
      session.organizationType === ("college" as string)
    ) {
      return null
    }
    return session
  } catch {
    return null
  }
}

export async function verifyToken(token: string): Promise<AdminSession | null> {
  try {
    const { payload } = await jwtVerify(token, SECRET)
    return payload as unknown as AdminSession
  } catch {
    return null
  }
}

export { COOKIE_NAME, STUDENT_COOKIE_NAME, COOKIE_MAX_AGE }
