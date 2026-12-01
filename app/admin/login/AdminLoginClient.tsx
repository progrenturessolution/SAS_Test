"use client"

import { useState } from "react"
import Link from "next/link"
import Image from "next/image"
import { Building2, Layers, Loader2 } from "lucide-react"

interface AdminLoginClientProps {
  portalType: "institute" | "admin" | "department"
}

export default function AdminLoginClient({ portalType }: AdminLoginClientProps) {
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
    <div className="relative flex min-h-screen flex-col justify-between overflow-hidden bg-[#fafbfc] text-[#324158] selection:bg-[#0f172a] selection:text-white">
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
      <main className="relative z-10 mx-auto flex w-full max-w-[1140px] flex-1 items-center justify-center px-6 py-12 sm:px-10 lg:py-16">
        <div className="grid w-full grid-cols-1 items-center gap-12 lg:grid-cols-[1.12fr_0.88fr] lg:gap-16">
          {/* Left Column: Brand & Platform Value Proposition */}
          <div>
            {/* Logo: Progrentures TestroLab */}
            <Link href="/" className="inline-block group">
              <Image
                src="/Progrentures TestroLab Logo (White Backroung).png"
                alt="Progrentures TestroLab"
                width={260}
                height={70}
                priority
                className="h-12 sm:h-14 w-auto object-contain transition-transform group-hover:scale-[1.02]"
              />
            </Link>

            {/* Horizontal Dark Accent Line */}
            <div className="my-8 h-[3.5px] w-12 rounded-full bg-[#0f172a]" />

            {/* Platform Headline */}
            <h1 className="text-4xl font-extrabold tracking-[-0.035em] text-[#324158] sm:text-[44px] sm:leading-[1.12]">
              Testro Lab Platform
            </h1>

            {/* Sub-description */}
            <p className="mt-4 max-w-[460px] text-[15px] font-normal leading-relaxed text-[#64748b] sm:text-base">
              Create secure competitive and board mock exams, manage questions, and track aspirant performance with a simple and reliable system.
            </p>

            {/* 3 Feature Pills */}
            <div className="mt-9 flex flex-wrap items-center gap-3.5 text-xs font-semibold text-[#324158] sm:text-[13px]">
              <div>Create Exams</div>
              <span className="text-gray-300">|</span>
              <div>Manage Aspirants</div>
              <span className="text-gray-300">|</span>
              <div>Track Performance</div>
            </div>
          </div>

          {/* Right Column: Clean White Login Card */}
          <div className="w-full max-w-[430px] rounded-2xl border border-gray-100 bg-white p-7 shadow-[0_15px_40px_-12px_rgba(0,0,0,0.08),0_0_0_1px_rgba(0,0,0,0.03)] sm:p-9">
            {/* Mobile Brand Logo */}
            <div className="lg:hidden mb-6 flex justify-center sm:justify-start">
              <Link href="/" className="inline-block">
                <Image
                  src="/Progrentures TestroLab Logo (White Backroung).png"
                  alt="Progrentures TestroLab"
                  width={200}
                  height={54}
                  priority
                  className="h-10 sm:h-11 w-auto object-contain"
                />
              </Link>
            </div>

            {/* Portal Switcher (Public Institute/College vs Department) */}
            {!isAdminPortal && (
              <div className="mb-5 grid grid-cols-2 rounded-xl border border-gray-200 bg-gray-50 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setActivePortal("institute")
                    setError("")
                    if (typeof window !== "undefined") {
                      window.history.replaceState(null, "", "/institute/login")
                    }
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all cursor-pointer ${
                    activePortal === "institute"
                      ? "bg-white text-[#111c2e] shadow-xs border border-gray-200/80"
                      : "text-gray-500 hover:text-gray-800"
                  }`}
                >
                  <Building2 className="h-3.5 w-3.5" />
                  <span>Organization / College</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivePortal("department")
                    setError("")
                    if (typeof window !== "undefined") {
                      window.history.replaceState(null, "", "/department/login")
                    }
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all cursor-pointer ${
                    activePortal === "department"
                      ? "bg-white text-[#111c2e] shadow-xs border border-gray-200/80"
                      : "text-gray-500 hover:text-gray-800"
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>Department</span>
                </button>
              </div>
            )}

            {/* Card Header */}
            <h2 className="text-[24px] font-bold tracking-tight text-[#324158]">
              {isAdminPortal
                ? "Platform Admin Login"
                : isDepartmentPortal
                  ? "Department Login"
                  : "Organization / College Login"}
            </h2>
            <p className="mt-1 text-sm text-[#64748b] mb-6">
              {isDepartmentPortal
                ? "Sign in with your Department HOD / Coordinator credentials"
                : isInstitute
                  ? "Sign in to your Coaching Institute or College portal"
                  : "Sign in to continue to Testro Lab"}
            </p>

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
                        : "Organization / College Email"
                  }
                  required
                  className="h-11 w-full rounded-lg border border-gray-200 bg-white px-3.5 text-sm text-[#324158] placeholder:text-gray-400 outline-none transition focus:border-[#0f172a] focus:ring-1 focus:ring-[#0f172a]"
                />
              </div>

              {/* Password Input */}
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  required
                  className="h-11 w-full rounded-lg border border-gray-200 bg-white px-3.5 pr-14 text-sm text-[#324158] placeholder:text-gray-400 outline-none transition focus:border-[#0f172a] focus:ring-1 focus:ring-[#0f172a]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-gray-500 hover:text-gray-800 cursor-pointer select-none"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>

              {/* Keep Me Signed In Checkbox */}
              <div className="pt-0.5 pb-1">
                <label className="flex items-center gap-2 text-xs text-[#64748b] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-gray-300 text-[#324158] focus:ring-[#0f172a] cursor-pointer"
                  />
                  <span>Keep me signed in</span>
                </label>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={loading}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#111c2e] hover:bg-[#0b1320] text-sm font-semibold text-white shadow-xs transition-colors cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <span>Sign In</span>
                )}
              </button>
            </form>

            {/* Bottom Register Contact Link */}
            <div className="mt-7 border-t border-gray-100 pt-4 text-center sm:text-left text-[11.5px] text-[#64748b]">
              {isDepartmentPortal ? (
                <span>
                  Managed by your College Admin? Contact your College HOD / Admin to reset department credentials.
                </span>
              ) : (
                <>
                  <span>
                    {isInstitute
                      ? "Want to register a new organization or college? "
                      : "Need help managing your organization access? "}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      window.open(
                        "https://wa.me/919309470958?text=Hello%20Progrentures,%20we%20want%20to%20onboard%20our%20organization%20on%20Testro%20Lab.",
                        "_blank"
                      )
                    }
                    className="font-bold text-[#324158] hover:underline cursor-pointer inline-flex items-center gap-1"
                  >
                    <span>Contact Platform Admin</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Footer Bar */}
      <footer className="relative z-10 w-full border-t border-gray-100/90 bg-white/70 px-6 py-4.5 text-xs text-gray-500 backdrop-blur-xs sm:px-12">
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
