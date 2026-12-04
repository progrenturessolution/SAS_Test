"use client"

import { useState, useEffect, use, Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import Image from "next/image"
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ClipboardList,
  Headphones,
  Info,
  Loader2,
  Mail,
  Phone,
  X,
} from "lucide-react"
import { getExamPortalUrl } from "@/lib/attemptHelpers"
import { ResultPendingEvaluation } from "@/components/exam/ResultPendingEvaluation"

interface ExamSummaryInfo {
  title: string
  subject: string
  class?: string
  duration?: number
  totalMarks?: number
  passMarks?: number
  totalQuestions?: number
  institute?: {
    name: string
    logo?: string | null
    themeColor?: string
  }
}

function ResultsLookupInner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const searchParams = useSearchParams()
  const isPublicAccess =
    searchParams.get("access") === "public" || searchParams.get("type") === "public"
  const router = useRouter()

  const [email, setEmail] = useState("")
  const [phone, setPhone] = useState("")
  const [loading, setLoading] = useState(false)
  const [checkingAvailability, setCheckingAvailability] = useState(true)
  const [resultsAvailable, setResultsAvailable] = useState(true)
  const [error, setError] = useState("")
  const [showExamDetails, setShowExamDetails] = useState(false)
  const [showHelpModal, setShowHelpModal] = useState(false)
  const [examInfo, setExamInfo] = useState<ExamSummaryInfo | null>(null)

  useEffect(() => {
    fetch(`/api/exams/${id}?summary=1&capacity=0`)
      .then((r) => r.json())
      .then((data) => {
        if (data.exam) {
          setExamInfo({
            title: data.exam.title,
            subject: data.exam.subject,
            class: data.exam.class,
            duration: data.exam.duration,
            totalMarks: data.exam.totalMarks,
            passMarks: data.exam.passMarks,
            totalQuestions: data.exam.totalQuestions,
            institute: data.exam.institute,
          })
          const canShow =
            data.exam.settings?.showResults !== false ||
            data.exam.settings?.resultsPublished === true
          setResultsAvailable(canShow)
          if (data.exam.institute?.themeColor) {
            document.documentElement.style.setProperty("--primary", data.exam.institute.themeColor)
          }
        }
      })
      .catch((err) => {
        console.warn("Error fetching exam info:", err)
      })
      .finally(() => setCheckingAvailability(false))
  }, [id])

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim() || !phone.trim()) {
      setError("Please enter both your Email Address and Mobile Number.")
      return
    }
    if (phone.replace(/\D/g, "").length < 8) {
      setError("Please enter a valid Mobile Number.")
      return
    }
    setLoading(true)
    setError("")

    try {
      const res = await fetch(`/api/exams/${id}/results/lookup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
        }),
      })
      const data = await res.json()

      if (!res.ok) {
        setError(data.error || "No matching result found.")
        setLoading(false)
        return
      }

      if (data.attempt?._id) {
        router.push(
          `/exam/${id}/result/analytics?attemptId=${data.attempt._id}${
            isPublicAccess ? "&access=public" : ""
          }`
        )
      } else {
        setError("Result not found.")
        setLoading(false)
      }
    } catch {
      setError("Something went wrong. Please try again.")
      setLoading(false)
    }
  }

  const accentColor = examInfo?.institute?.themeColor || "#27384d"
  const examPortalHref = getExamPortalUrl(id, isPublicAccess)

  const renderBrandHeader = () => (
    <header className="relative z-20 w-full px-4 py-4 sm:px-8 sm:py-5">
      <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-3">
        <Link href={examPortalHref} className="flex items-center gap-2.5 min-w-0">
          {examInfo?.institute?.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={examInfo.institute.logo}
              alt={examInfo.institute.name || "Institute"}
              className="h-8 sm:h-10 max-w-[160px] object-contain"
            />
          ) : examInfo?.institute?.name ? (
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white shadow-xs"
                style={{ backgroundColor: accentColor }}
              >
                {examInfo.institute.name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <span className="block truncate text-sm sm:text-base font-bold text-[#1e293b]">
                  {examInfo.institute.name}
                </span>
                <span className="hidden sm:block text-[10px] font-medium text-slate-500">
                  Powered by Testro Lab
                </span>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2.5">
              <Image
                src="/logo.png"
                alt="Testro Lab — A Progrentures Product"
                width={130}
                height={38}
                priority
                className="h-8 sm:h-9 w-auto object-contain mix-blend-multiply"
              />
            </div>
          )}
        </Link>

        <button
          type="button"
          onClick={() => setShowHelpModal(true)}
          style={{ backgroundColor: accentColor }}
          className="inline-flex shrink-0 items-center gap-1.5 sm:gap-2 rounded-lg px-3.5 py-2 sm:px-4 sm:py-2.5 text-xs sm:text-sm font-medium text-white shadow-xs transition-opacity hover:opacity-95 cursor-pointer"
        >
          <Headphones className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          <span>Need Help?</span>
        </button>
      </div>
    </header>
  )

  if (!checkingAvailability && !resultsAvailable) {
    return (
      <div className="min-h-screen flex flex-col bg-[#f7f9fc] text-[#1e293b]">
        {renderBrandHeader()}
        <main className="flex-1 flex items-center justify-center px-4 pb-10">
          <ResultPendingEvaluation
            backHref={examPortalHref}
            backLabel="Go to Exam"
            examTitle={examInfo?.title}
          />
        </main>
      </div>
    )
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-[#f7f9fc] text-[#1e293b] selection:bg-[#27384d] selection:text-white">
      {/* ─── Decorative Top-Right Soft Waves ────────────────────────────── */}
      <div className="pointer-events-none absolute top-0 right-0 w-44 h-28 sm:w-80 sm:h-48 lg:w-[420px] lg:h-[230px] overflow-hidden opacity-85">
        <svg viewBox="0 0 420 230" fill="none" className="h-full w-full" preserveAspectRatio="none">
          <path
            d="M110 0C165 65 250 115 420 135V0H110Z"
            fill="#e5ecf4"
          />
          <path
            d="M210 0C255 52 325 88 420 98V0H210Z"
            fill="#d4dfec"
          />
          <path
            d="M65 0C135 82 238 148 420 172"
            stroke="#cbd5e1"
            strokeWidth="1.2"
          />
        </svg>
      </div>

      {/* ─── Decorative Bottom-Left Navy Accent Waves ────────────────────── */}
      <div className="pointer-events-none fixed bottom-0 left-0 w-48 h-24 sm:w-80 sm:h-36 lg:w-[440px] lg:h-[170px] overflow-hidden">
        <svg viewBox="0 0 440 170" fill="none" className="h-full w-full" preserveAspectRatio="none">
          <path
            d="M0 40C105 48 185 112 260 170H0V40Z"
            fill="#d9e2ec"
          />
          <path
            d="M0 78C92 84 162 128 212 170H0V78Z"
            fill="#2b3d54"
          />
          <path
            d="M0 14C135 28 232 95 315 170"
            stroke="#cbd5e1"
            strokeWidth="1.2"
          />
        </svg>
      </div>

      {renderBrandHeader()}

      {/* ─── Centered Hero + Lookup Card ────────────────────────────────── */}
      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 pt-2 pb-12 sm:px-6 sm:pb-16">
        <div className="w-full max-w-[660px]">
          {/* Centered Icon Badge + Heading Above Card */}
          <div className="text-center mb-6 sm:mb-7 px-2">
            <div className="mx-auto mb-3.5 flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-full bg-[#e6edf5] shadow-2xs ring-4 ring-white/80">
              <svg
                viewBox="0 0 36 36"
                className="h-7 w-7 sm:h-8 sm:w-8"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <rect
                  x="7"
                  y="7"
                  width="17"
                  height="22"
                  rx="2.5"
                  fill="#ffffff"
                  stroke="#27384d"
                  strokeWidth="1.8"
                />
                <rect x="12" y="4.5" width="7" height="4" rx="1.2" fill="#27384d" />
                <path
                  d="M10.5 14L12 15.5L14.5 13"
                  stroke="#27384d"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <line x1="16.5" y1="14.2" x2="21" y2="14.2" stroke="#64748b" strokeWidth="1.6" strokeLinecap="round" />
                <path
                  d="M10.5 19.5L12 21L14.5 18.5"
                  stroke="#27384d"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <line x1="16.5" y1="19.7" x2="21" y2="19.7" stroke="#64748b" strokeWidth="1.6" strokeLinecap="round" />
                <rect x="22" y="22" width="3" height="7" rx="1" fill="#4b6787" />
                <rect x="26" y="18" width="3" height="11" rx="1" fill="#27384d" />
              </svg>
            </div>

            <h1 className="text-2xl sm:text-[32px] font-bold tracking-tight text-[#1e293b]">
              View Your Results
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm text-[#64748b] max-w-md mx-auto leading-relaxed">
              Enter your Email Address and Mobile Number to view your exam results.
            </p>
          </div>

          {/* Main Elevated White Card */}
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-7 shadow-[0_14px_40px_-14px_rgba(15,23,42,0.09)]">
            {checkingAvailability ? (
              <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-500 text-sm">
                <Loader2 className="h-6 w-6 animate-spin text-[#27384d]" />
                <span>Checking result status...</span>
              </div>
            ) : (
              <form onSubmit={handleLookup} className="space-y-4 sm:space-y-5">
                {/* Exam Title / Code Selector-Style Box */}
                <div>
                  <label className="block text-xs font-semibold text-[#1e293b] mb-1.5">
                    Exam Title / Code
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowExamDetails((prev) => !prev)}
                    className="w-full rounded-xl border border-slate-200 bg-[#f8fafc] px-3.5 py-2.5 sm:py-3 text-left transition-colors hover:border-slate-300 flex items-center justify-between gap-2.5 cursor-pointer"
                    title="Click to toggle exam details"
                  >
                    <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                      <ClipboardList className="h-4 w-4 text-[#27384d] shrink-0 mt-0.5 sm:mt-0" />
                      <span className="text-xs sm:text-sm font-medium text-[#1e293b] break-words sm:truncate leading-snug">
                        {examInfo?.title || id}
                      </span>
                    </div>
                    <ChevronDown
                      className={`h-4 w-4 text-slate-500 shrink-0 transition-transform ${
                        showExamDetails ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {showExamDetails && examInfo && (
                    <div className="mt-2 rounded-xl border border-slate-200/90 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-slate-800 break-words">
                        {examInfo.title}
                      </span>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        {examInfo.subject && <span>{examInfo.subject}</span>}
                        {examInfo.totalMarks !== undefined && (
                          <span>• {examInfo.totalMarks} Marks</span>
                        )}
                        {examInfo.passMarks !== undefined && (
                          <span>• Pass: {examInfo.passMarks}m</span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Email Address & Mobile Number Side-by-Side (stacks cleanly on mobile) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#1e293b] mb-1.5">
                      Email Address <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value)
                          setError("")
                        }}
                        placeholder="Enter your email address"
                        className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-[#27384d] focus:ring-2 focus:ring-[#27384d]/10"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#1e293b] mb-1.5">
                      Mobile Number <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <Phone className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => {
                          setPhone(e.target.value)
                          setError("")
                        }}
                        placeholder="Enter your mobile number"
                        className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-[#27384d] focus:ring-2 focus:ring-[#27384d]/10"
                      />
                    </div>
                  </div>
                </div>

                {/* Error Message */}
                {error && (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
                    <span>{error}</span>
                  </div>
                )}

                {/* Full-width Primary Button */}
                <button
                  type="submit"
                  disabled={loading}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#324158] text-sm font-semibold text-white shadow-xs transition-all hover:bg-[#253244] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Looking up result...</span>
                    </>
                  ) : (
                    <>
                      <span>View Results</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>

                {/* Bottom Grey Helper Strip */}
                <button
                  type="button"
                  onClick={() => setShowHelpModal(true)}
                  className="w-full rounded-xl bg-[#f3f5f8] hover:bg-[#eaedf2] border border-slate-200/70 px-3.5 py-2.5 text-xs text-[#475569] flex items-center justify-center gap-2 text-center transition-colors cursor-pointer"
                >
                  <Info className="h-3.5 w-3.5 text-[#27384d] shrink-0" />
                  <span>Forgot your credentials? Contact your exam administrator.</span>
                </button>
              </form>
            )}
          </div>

          <div className="mt-4 text-center">
            <Link
              href={examPortalHref}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Exam Portal</span>
            </Link>
          </div>
        </div>
      </main>

      {/* Help Modal */}
      {showHelpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-[#27384d]">
                  <Headphones className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Result Lookup Help</h3>
                  <p className="text-xs text-slate-500">Having trouble viewing your result?</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                aria-label="Close help dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs text-slate-600 leading-relaxed">
              <p>
                1. Use the exact <strong>Email Address</strong> and <strong>Mobile Number</strong> registered when you took this exam.
              </p>
              <p>
                2. Enter your mobile number without spaces or special characters if you experience an error.
              </p>
              <p>
                3. If you no longer have those details, contact{" "}
                <strong>{examInfo?.institute?.name || "your exam administrator"}</strong>.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <Link
                href={examPortalHref}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Go to Exam
              </Link>
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                style={{ backgroundColor: accentColor }}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-white hover:opacity-95 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default function ResultsLookupPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f7f9fc] flex items-center justify-center">
          <div className="w-10 h-10 border-4 border-[#27384d] border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <ResultsLookupInner params={params} />
    </Suspense>
  )
}
