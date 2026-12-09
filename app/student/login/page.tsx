"use client"

import { Suspense, useEffect, useState } from "react"
import Link from "next/link"
import Image from "next/image"
import { useRouter, useSearchParams } from "next/navigation"
import { GraduationCap } from "lucide-react"

function StudentLoginContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.title = "Student Portal Login | Testro Lab"
    }
    void fetch("/api/student/auth/login", { cache: "no-store" }).catch(() => {})
    router.prefetch("/student")
  }, [router])

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError("")
    setLoading(true)

    try {
      const response = await fetch("/api/student/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      })
      const data = await response.json()

      if (!response.ok) {
        setError(data.error || "Invalid email or password")
        setLoading(false)
        return
      }

      const rawCallback = searchParams.get("callbackUrl") || ""
      const targetUrl =
        rawCallback.startsWith("/student") && !rawCallback.startsWith("/student/login")
          ? rawCallback
          : "/student"
      window.location.assign(targetUrl)
    } catch {
      setError("Network connection error. Please try again.")
      setLoading(false)
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col justify-between overflow-hidden bg-white text-[#324158] selection:bg-[#0f172a] selection:text-white">
      {/* Background Soft Wave */}
      <div className="pointer-events-none absolute bottom-0 left-0 h-[240px] w-full max-w-[680px] overflow-hidden opacity-40">
        <svg viewBox="0 0 500 150" preserveAspectRatio="none" className="h-full w-full">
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

      {/* Main Content */}
      <main className="relative z-10 mx-auto flex w-full max-w-[1176px] flex-1 items-center justify-center px-6 py-10 sm:px-10 lg:px-0 lg:py-16">
        <div className="grid w-full grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,1fr)_525px] lg:gap-12">
          {/* Left Column: Brand & Portal Overview (Desktop) */}
          <div className="hidden lg:block">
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

            <h1 className="mt-7 max-w-[440px] text-[40px] font-bold leading-[1.15] tracking-tight text-[#324158]">
              Coaching Aspirant
              <br />
              Learning Portal
            </h1>

            <p className="mt-5 max-w-[420px] text-[15px] leading-relaxed text-[#64748b]">
              Attend upcoming coaching tests, review your past scores with full analytics, and generate custom NEET, JEE &amp; MHT-CET practice exams within your institute quota.
            </p>

            <div className="mt-6 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-[#eaf0f8] px-3.5 py-1.5 text-xs font-semibold text-[#324158]">
              <GraduationCap className="h-4 w-4 text-[#324158]" />
              <span>Exclusively for Coaching Organization Aspirants</span>
            </div>
          </div>

          {/* Right Column: Login Card */}
          <div className="mx-auto w-full max-w-[525px] rounded-[16px] border border-gray-100 bg-white px-7 py-9 shadow-[0_14px_45px_rgba(15,23,42,0.06)] sm:px-12 sm:py-12">
            {/* Mobile Logo Header */}
            <div className="mb-7 flex flex-col items-center lg:hidden">
              <Image
                src="/Progrentures TestroLab Logo (White Backroung) PNG.png"
                alt="Progrentures TestroLab"
                width={180}
                height={58}
                className="h-11 w-auto object-contain"
              />
            </div>

            <div className="mb-7">
              <h2 className="text-[28px] font-bold tracking-tight text-[#324158]">
                Student Login
              </h2>
              <p className="mt-1 text-sm text-[#64748b]">
                Sign in using the email and password provided by your coaching organization.
              </p>
            </div>

            {error && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-600">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label htmlFor="student-email" className="sr-only">
                  Student Email
                </label>
                <input
                  id="student-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Registered Student Email"
                  required
                  className="h-11 w-full rounded-lg border border-[#e2e8f2] bg-[#eef3fb] px-3.5 text-sm text-[#324158] placeholder:text-gray-500 outline-none transition focus:border-[#324158] focus:ring-1 focus:ring-[#324158]"
                />
              </div>

              <div className="relative">
                <label htmlFor="student-password" className="sr-only">
                  Password
                </label>
                <input
                  id="student-password"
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

              <button
                type="submit"
                disabled={loading}
                className="flex h-11 w-full items-center justify-center rounded-lg bg-[#324158] text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#263449] cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed"
              >
                <span>{loading ? "Signing In..." : "Sign In"}</span>
              </button>
            </form>

            <div className="mt-6 border-t border-gray-100 pt-4 text-left text-[12px] leading-relaxed text-[#64748b] space-y-2">
              <p>
                Only students registered under a Coaching Organization can sign in here. College students attend exams directly via exam links.
              </p>
              <p>
                Organization or Department Staff?{" "}
                <Link href="/institute/login" className="font-bold text-[#324158] hover:underline">
                  Organization Login
                </Link>
              </p>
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
            <span>Coaching Student Portal</span>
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

export default function StudentLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-white text-sm text-[#64748b]">
          Loading Student Login...
        </div>
      }
    >
      <StudentLoginContent />
    </Suspense>
  )
}

