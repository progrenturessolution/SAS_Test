"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import Image from "next/image"

interface AdminLoginClientProps {
  portalType: "institute" | "admin" | "department"
}

export default function AdminLoginClient({ portalType }: AdminLoginClientProps) {
  const router = useRouter()
  const isAdminPortal = portalType === "admin"
  const [activePortal, setActivePortal] = useState<"institute" | "admin" | "department">(portalType)
  const isInstitute = activePortal === "institute"
  const isDepartmentPortal = activePortal === "department"
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(true)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    setActivePortal(portalType)
    setError("")
  }, [portalType])

  useEffect(() => {
    if (typeof document === "undefined") return
    document.title = isAdminPortal
      ? "Platform Admin Login | Testro Lab"
      : isDepartmentPortal
        ? "Department Login | Testro Lab"
        : "Organization Login | Testro Lab"
  }, [isAdminPortal, isDepartmentPortal])

  // Pre-warm login API + MongoDB connection pool and prefetch dashboard chunks while user types
  useEffect(() => {
    void fetch("/api/auth/login", { cache: "no-store" }).catch(() => {})
    if (isAdminPortal) {
      router.prefetch("/admin/institutes")
    } else {
      router.prefetch("/admin")
    }
  }, [isAdminPortal, router])

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError("")
    setLoading(true)

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, portalType: activePortal }),
      })
      const data = await response.json()

      if (!response.ok) {
        setError(data.error || "Invalid email or password")
        setLoading(false)
        return
      }

      const targetUrl = data.role === "super_admin" ? "/admin/institutes" : "/admin"
      // Single clean navigation so cookies & server layout apply without double RSC fetches
      window.location.assign(targetUrl)
    } catch {
      setError("Network connection error. Please try again.")
      setLoading(false)
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col justify-between overflow-hidden bg-white text-[#324158] selection:bg-[#0f172a] selection:text-white">
      {/* Background Soft Wave (matches uploaded Figma design) */}
      <div className="pointer-events-none absolute bottom-0 left-0 h-[240px] w-full max-w-[680px] overflow-hidden opacity-40">
        <svg
          viewBox="0 0 500 150"
          preserveAspectRatio="none"
          className="h-full w-full"
        >
          <path
            d="M0.00,49.98 C149.99,150.00 349.81,-49.98 500.00,49.98 L500.00,150.00 L0.00,150.00 Z"
            fill="#e2e8f0"
            opacity="0.45"
          />
          <path
            d="M0.00,75.00 C170.00,165.00 330.00,15.00 500.00,75.00 L500.00,150.00 L0.00,150.00 Z"
            fill="#cbd5e1"
            opacity="0.35"
          />
        </svg>
      </div>

      {/* Main Content Showcase */}
      <main className="relative z-10 mx-auto flex w-full max-w-[1240px] flex-1 items-center justify-center px-6 py-10 sm:px-10 lg:px-8 lg:py-16">
        <div className="grid w-full grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,1fr)_540px] lg:gap-14">
          {/* Left Column: Brand & Platform Value Proposition (Desktop) */}
          <div className="hidden lg:block">
            {/* Logo: Progrentures TestroLab */}
            <Link href="/" className="inline-block group">
              <Image
                src="/Progrentures TestroLab Logo (White Backroung) PNG.png"
                alt="Progrentures TestroLab"
                width={260}
                height={82}
                priority
                className="h-14 w-auto object-contain transition-transform group-hover:scale-[1.02]"
              />
            </Link>

            {/* Horizontal Dark Accent Line */}
            <div className="my-7 h-[3.5px] w-12 rounded-full bg-[#0f172a]" />

            {/* Portal Context Pill */}
            <div className="mb-3 inline-flex items-center rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#324158] shadow-2xs">
              {isAdminPortal ? (
                <span>Platform Admin Portal</span>
              ) : isDepartmentPortal ? (
                <span>College Department Portal</span>
              ) : (
                <span>Organization &amp; College Portal</span>
              )}
            </div>

            {/* Platform Headline */}
            <h1 className="text-[44px] font-extrabold leading-[1.12] tracking-[-0.035em] text-[#324158]">
              Testro Lab Platform
            </h1>

            {/* Sub-description */}
            <p className="mt-4 max-w-[460px] text-base font-normal leading-relaxed text-[#64748b]">
              Create secure competitive and board mock exams, manage questions, and track performance with a simple and reliable system.
            </p>

            {/* 3 Feature Pills */}
            <div className="mt-9 flex flex-wrap items-center gap-3.5 text-[13px] font-semibold text-[#324158]">
              <div>Create Exams</div>
              <span className="text-gray-300">|</span>
              <div>{isDepartmentPortal ? "Manage Students" : "Manage Aspirants"}</div>
              <span className="text-gray-300">|</span>
              <div>Track Performance</div>
            </div>
          </div>

          {/* Right Column: Clean White Login Card */}
          <div className="mx-auto w-full max-w-[500px] rounded-2xl border border-[#edf0f4] bg-white p-7 shadow-[0_15px_40px_-12px_rgba(0,0,0,0.08),0_0_0_1px_rgba(0,0,0,0.03)] sm:p-10 lg:mx-0">
            {/* Mobile & Tablet Brand Logo */}
            <div className="lg:hidden mb-6 flex justify-center">
              <Link href="/" className="inline-block">
                <Image
                  src="/Progrentures TestroLab Logo (White Backroung) PNG.png"
                  alt="Progrentures TestroLab"
                  width={200}
                  height={63}
                  priority
                  className="h-10 sm:h-11 w-auto object-contain"
                />
              </Link>
            </div>

            {/* Portal Switcher (Organization vs Department) */}
            {isAdminPortal ? (
              <div className="mb-5 inline-flex h-9 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-[#111c2e]">
                <span>Platform Administration</span>
              </div>
            ) : (
              <div role="tablist" aria-label="Login portal" className="mb-5 grid h-[46px] grid-cols-2 border-b border-[#e5e9f0] bg-[#f3f5f9]">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activePortal === "institute"}
                  onClick={() => {
                    setActivePortal("institute")
                    setError("")
                    if (typeof window !== "undefined") {
                      window.history.replaceState(null, "", "/institute/login")
                    }
                  }}
                  className={`flex h-full items-center justify-center gap-1.5 whitespace-nowrap border-b-[3px] px-2 text-sm font-semibold transition-all cursor-pointer ${
                    activePortal === "institute"
                      ? "border-[#324158] text-[#14243a]"
                      : "border-transparent text-[#7b8491] hover:text-[#324158]"
                  }`}
                >
                  <span>Organization</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activePortal === "department"}
                  onClick={() => {
                    setActivePortal("department")
                    setError("")
                    if (typeof window !== "undefined") {
                      window.history.replaceState(null, "", "/department/login")
                    }
                  }}
                  className={`flex h-full items-center justify-center gap-1.5 whitespace-nowrap border-b-[3px] px-2 text-sm font-semibold transition-all cursor-pointer ${
                    activePortal === "department"
                      ? "border-[#324158] text-[#14243a]"
                      : "border-transparent text-[#7b8491] hover:text-[#324158]"
                  }`}
                >
                  <span>Department</span>
                </button>
              </div>
            )}

            {/* Card Header */}
            <h2 className="text-[24px] font-bold tracking-tight text-[#324158] leading-tight">
              {isAdminPortal
                ? "Platform Admin Login"
                : isDepartmentPortal
                  ? "Department Login"
                  : "Organization Login"}
            </h2>
            {isAdminPortal ? (
              <p className="mt-1.5 mb-5 min-h-[39px] text-[12px] leading-relaxed text-[#64748b]">
                Sign in with your Platform Super Admin credentials.
              </p>
            ) : (
              <div className="mt-1.5 mb-5 grid text-[12px] leading-relaxed text-[#64748b]">
                <p
                  aria-hidden={!isInstitute}
                  className={`col-start-1 row-start-1 ${isInstitute ? "" : "invisible pointer-events-none select-none"}`}
                >
                  Sign in with your Organization, Team Member, or College Admin credentials.
                </p>
                <p
                  aria-hidden={!isDepartmentPortal}
                  className={`col-start-1 row-start-1 ${isDepartmentPortal ? "" : "invisible pointer-events-none select-none"}`}
                >
                  Sign in with your Department HOD or Coordinator credentials.
                </p>
              </div>
            )}

            {/* Error Message */}
            {error && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs font-semibold text-red-600">
                {error}
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {/* Email Input */}
              <div>
                <label htmlFor="login-email" className="sr-only">
                  Email address
                </label>
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={
                    isAdminPortal
                      ? "Admin Email"
                      : isDepartmentPortal
                        ? "Department Email"
                        : "Organization / Team Email"
                  }
                  required
                  className="h-11 w-full rounded-lg border border-[#e2e8f2] bg-[#eef3fb] px-3.5 text-sm text-[#324158] placeholder:text-gray-500 outline-none transition focus:border-[#324158] focus:ring-1 focus:ring-[#324158]"
                />
              </div>

              {/* Password Input */}
              <div className="relative">
                <label htmlFor="login-password" className="sr-only">
                  Password
                </label>
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  required
                  className="h-11 w-full rounded-lg border border-[#e2e8f2] bg-[#eef3fb] px-3.5 pr-16 text-sm text-[#324158] placeholder:text-gray-500 outline-none transition focus:border-[#324158] focus:ring-1 focus:ring-[#324158]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded px-1.5 py-0.5 text-xs font-semibold text-gray-500 hover:bg-gray-100 hover:text-gray-800 cursor-pointer select-none"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>

              {/* Keep Me Signed In Checkbox */}
              <div className="pt-0.5 pb-1">
                <label className="inline-flex items-center gap-2 text-xs text-[#64748b] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-gray-300 text-[#324158] focus:ring-[#324158] cursor-pointer"
                  />
                  <span>Keep me signed in</span>
                </label>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={loading}
                className="flex h-11 w-full items-center justify-center rounded-lg bg-[#324158] text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#263449] cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed"
              >
                <span>{loading ? "Signing In..." : "Sign In"}</span>
              </button>
            </form>

            {/* Bottom Contact / Portal Note */}
            <div className="mt-6 border-t border-gray-100 pt-4 text-left text-[12px] leading-relaxed text-[#64748b]">
              {isAdminPortal ? (
                <div className="flex min-h-[56px] items-center">
                  <span>
                    Looking for Organization or Department login?{" "}
                    <Link
                      href="/institute/login"
                      className="font-bold text-[#324158] hover:underline"
                    >
                      Open Portal Login
                    </Link>
                  </span>
                </div>
              ) : (
                <div className="grid">
                  <div
                    aria-hidden={!isDepartmentPortal}
                    className={`col-start-1 row-start-1 flex items-center ${
                      isDepartmentPortal ? "" : "invisible pointer-events-none select-none"
                    }`}
                  >
                    <span>
                      Managed by your College Admin? Contact your College HOD / Admin to reset department credentials.
                    </span>
                  </div>
                  <div
                    aria-hidden={!isInstitute}
                    className={`col-start-1 row-start-1 space-y-2 ${
                      isInstitute ? "" : "invisible pointer-events-none select-none"
                    }`}
                  >
                    <span className="block">
                      Coaching student?{" "}
                      <Link
                        href="/student/login"
                        tabIndex={isInstitute ? undefined : -1}
                        className="font-bold text-[#324158] hover:underline"
                      >
                        Sign in to Student Portal
                      </Link>
                    </span>
                    <span className="block">
                      Want to register a new organization or college?{" "}
                      <button
                        type="button"
                        tabIndex={isInstitute ? undefined : -1}
                        onClick={() =>
                          window.open(
                            "https://wa.me/919309470958?text=Hello%20Progrentures,%20we%20want%20to%20onboard%20our%20organization%20on%20Testro%20Lab.",
                            "_blank"
                          )
                        }
                        className="font-bold text-[#324158] hover:underline cursor-pointer"
                      >
                        Contact Platform Admin
                      </button>
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Footer Bar */}
      <footer className="relative z-10 w-full border-t border-gray-100/90 bg-white px-6 py-4.5 text-xs text-gray-500 sm:px-10">
        <div className="mx-auto flex max-w-[1140px] flex-col items-center justify-between gap-3 sm:flex-row">
          <div className="flex items-center gap-2 text-[#64748b]">
            <span>© 2026 Testro Lab</span>
            <span className="text-gray-300">|</span>
            <span>Exam &amp; Assessment Platform</span>
          </div>

          <Link
            href="/"
            className="rounded-md border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-[#475569] shadow-2xs hover:bg-gray-50 hover:text-[#324158] transition-colors"
          >
            Home
          </Link>
        </div>
      </footer>
    </div>
  )
}
