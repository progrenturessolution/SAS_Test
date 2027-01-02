"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import Image from "next/image"
import { useEffect, useState } from "react"
import { clearStudentOverviewCache, fetchStudentOverviewShared } from "@/lib/clientStudentOverview"
import {
  LayoutDashboard,
  Sparkles,
  Layers,
  Award,
  ClipboardCheck,
  CalendarClock,
  LogOut,
  Building2,
  Menu,
  X,
  Loader2,
  GraduationCap,
} from "lucide-react"

interface StudentSidebarProps {
  studentName: string
  studentEmail: string
  rollNumber?: string
  batch?: string
  instituteName: string
  instituteCode?: string
  instituteLogo?: string | null
  themeColor: string
}

export default function StudentSidebar({
  studentName,
  studentEmail,
  rollNumber,
  batch,
  instituteName,
  instituteCode,
  instituteLogo,
  themeColor,
}: StudentSidebarProps) {
  const pathname = usePathname()
  const router = useRouter()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [pendingHref, setPendingHref] = useState<string | null>(null)
  const [quotaBadge, setQuotaBadge] = useState<{ remaining: number; max: number } | null>(null)
  const [practiceCount, setPracticeCount] = useState<number>(0)
  const [upcomingCount, setUpcomingCount] = useState<number>(0)
  const [resultsLiveCount, setResultsLiveCount] = useState<number>(0)

  useEffect(() => {
    setMobileOpen(false)
    setPendingHref(null)
  }, [pathname])

  useEffect(() => {
    const refreshBadges = (force = false) => {
      fetchStudentOverviewShared({ force })
        .then(({ data }) => {
          if (!data) return
          if (data.student) {
            setQuotaBadge({
              remaining: Number(data.student.remainingPracticeExams ?? 0),
              max: Number(data.student.maxPracticeExams ?? 5),
            })
          }
          if (data.stats) {
            setUpcomingCount(Number(data.stats.orgUpcomingLiveCount ?? 0))
            setPracticeCount(Number(data.stats.practiceCreatedCount ?? 0))
            setResultsLiveCount(Number(data.stats.resultsLiveCount ?? 0))
          }
        })
        .catch(() => {})
    }

    const handleQuotaEvent = () => refreshBadges(true)
    const handleUpcomingEvent = (evt: Event) => {
      const detail = (evt as CustomEvent<number>).detail
      if (typeof detail === "number" && !Number.isNaN(detail)) {
        setUpcomingCount(Math.max(0, detail))
      }
    }

    refreshBadges(false)
    window.addEventListener("student-quota-updated", handleQuotaEvent)
    window.addEventListener("student-upcoming-updated", handleUpcomingEvent)
    return () => {
      window.removeEventListener("student-quota-updated", handleQuotaEvent)
      window.removeEventListener("student-upcoming-updated", handleUpcomingEvent)
    }
  }, [])

  const handleLogout = async () => {
    clearStudentOverviewCache()
    await fetch("/api/student/auth/logout", { method: "POST" }).catch(() => {})
    router.push("/student/login")
    router.refresh()
  }

  const navItems = [
    {
      href: "/student",
      label: "Dashboard",
      icon: LayoutDashboard,
      exact: true,
    },
    {
      href: "/student/entrance-exam",
      label: "Entrance Exam",
      icon: Sparkles,
      badge: quotaBadge ? `${quotaBadge.remaining}/${quotaBadge.max}` : undefined,
      badgeTone: quotaBadge && quotaBadge.remaining === 0 ? "amber" : "slate",
    },
    {
      href: "/student/practice-tests",
      label: "My Practice Tests",
      icon: Layers,
      badge: practiceCount > 0 ? String(practiceCount) : undefined,
      badgeTone: "slate",
    },
    {
      href: "/student/upcoming-exams",
      label: "Upcoming Exams",
      icon: CalendarClock,
      badge: upcomingCount > 0 ? String(upcomingCount) : undefined,
      badgeTone: "emerald",
    },
    {
      href: "/student/given-exams",
      label: "Given Exams",
      icon: ClipboardCheck,
    },
    {
      href: "/student/results",
      label: "Results",
      icon: Award,
      badge: resultsLiveCount > 0 ? `${resultsLiveCount} Live` : undefined,
      badgeTone: "brand",
    },
  ]

  const isActive = (item: { href: string; exact?: boolean }) =>
    item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`)

  const renderLinks = (isMobileDrawer = false) => (
    <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
      {navItems.map((item) => {
        const active = isActive(item)
        const Icon = item.icon
        const loadingHere = pendingHref === item.href

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => {
              if (!active) setPendingHref(item.href)
              if (isMobileDrawer) setMobileOpen(false)
            }}
            className={`group flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-[13px] font-medium transition-all ${
              active
                ? "text-white shadow-xs"
                : "text-[#324158] hover:bg-[#eaf0f8]/70 hover:text-[#1e293b]"
            }`}
            style={active ? { backgroundColor: themeColor || "#324158" } : undefined}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {loadingHere ? (
                <Loader2 size={16} className="shrink-0 animate-spin" />
              ) : (
                <Icon
                  size={16}
                  className={`shrink-0 ${active ? "text-white" : "text-slate-500 group-hover:text-[#324158]"}`}
                />
              )}
              <span className="truncate">{item.label}</span>
            </div>

            {item.badge && (
              <span
                className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                  active
                    ? "bg-white/20 text-white"
                    : item.badgeTone === "brand"
                    ? "bg-[#eaf0f8] text-[#324158] border border-[#324158]/20"
                    : item.badgeTone === "emerald"
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : item.badgeTone === "amber"
                    ? "bg-amber-50 text-amber-700 border border-amber-200"
                    : "bg-slate-100 text-slate-700 border border-slate-200"
                }`}
              >
                {item.badge}
              </span>
            )}
          </Link>
        )
      })}
    </nav>
  )

  return (
    <>
      {/* Mobile Header Bar */}
      <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between bg-white border-b border-gray-200 px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {instituteLogo ? (
            <img
              src={instituteLogo}
              alt={instituteName}
              className="h-9 max-w-[140px] w-auto object-contain"
            />
          ) : (
            <Image
              src="/Progrentures TestroLab Logo (White Backroung) PNG.png"
              alt="TestroLab"
              width={140}
              height={44}
              className="h-8 w-auto object-contain"
            />
          )}
          <span className="truncate text-xs font-semibold text-[#324158] border-l border-slate-200 pl-2">
            {instituteName}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="p-2 rounded-xl border border-slate-200 text-[#324158] hover:bg-slate-50 cursor-pointer"
          aria-label="Open student navigation menu"
        >
          <Menu size={18} />
        </button>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-2xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[82vw] flex-col bg-white h-full border-r border-gray-200 shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-100 px-4 py-4">
              <div className="flex items-center gap-2 min-w-0">
                <GraduationCap className="w-4 h-4 text-[#324158] shrink-0" />
                <span className="text-xs font-bold text-[#324158] truncate">{instituteName}</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="px-4 py-2.5 border-b border-gray-100 bg-slate-50/70">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-600">
                {rollNumber && (
                  <span className="font-mono px-2 py-0.5 rounded bg-white border border-slate-200 text-[#324158]">
                    Roll: {rollNumber}
                  </span>
                )}
                {batch && (
                  <span className="px-2 py-0.5 rounded bg-[#eaf0f8] text-[#324158] truncate max-w-[160px]">
                    {batch}
                  </span>
                )}
              </div>
            </div>

            {renderLinks(true)}

            <div className="border-t border-gray-100 bg-gray-50/70 p-3 mt-auto">
              <div className="flex items-center gap-2.5 px-2 py-1.5">
                <div
                  className="w-8 h-8 rounded-full text-white flex items-center justify-center text-xs font-semibold shrink-0"
                  style={{ backgroundColor: themeColor || "#324158" }}
                >
                  {studentName?.charAt(0).toUpperCase() || "S"}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-gray-800 truncate">{studentName}</p>
                  <p className="text-[11px] text-gray-400 truncate">{studentEmail}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="flex items-center gap-2 w-full px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 rounded-xl mt-1 transition-colors cursor-pointer"
              >
                <LogOut size={14} />
                Logout
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Desktop Permanent Sidebar */}
      <aside className="hidden lg:flex w-[272px] h-screen shrink-0 flex-col border-r border-gray-200 bg-white">
        <div className="border-b border-gray-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            {instituteLogo ? (
              <img
                src={instituteLogo}
                alt={instituteName}
                className="max-h-12 max-w-[190px] w-auto object-contain"
              />
            ) : (
              <Image
                src="/Progrentures TestroLab Logo (White Backroung) PNG.png"
                alt="Progrentures TestroLab"
                width={200}
                height={63}
                priority
                className="h-10 w-auto max-w-[190px] object-contain"
              />
            )}
          </div>

          <div className="mt-3 p-2.5 rounded-xl bg-gray-50 border border-gray-200 space-y-1.5">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <Building2 className="w-3.5 h-3.5 shrink-0" style={{ color: themeColor || "#324158" }} />
                <span className="text-xs font-semibold text-[#324158] truncate">{instituteName}</span>
              </div>
              <span className="shrink-0 px-1.5 py-0.5 rounded bg-[#eaf0f8] text-[#324158] text-[9px] font-bold uppercase">
                Student
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-gray-500">
              {rollNumber && <span className="font-mono font-semibold text-slate-700">Roll: {rollNumber}</span>}
              {instituteCode && <span className="font-mono">Code: {instituteCode}</span>}
            </div>
            {batch && (
              <div className="text-[10px] font-medium text-slate-600 truncate bg-white px-2 py-0.5 rounded border border-slate-200/80">
                {batch}
              </div>
            )}
          </div>
        </div>

        {renderLinks(false)}

        <div className="border-t border-gray-100 bg-gray-50/70 p-3 mt-auto">
          <div className="flex items-center gap-2.5 px-2 py-1.5">
            <div
              className="w-8 h-8 rounded-full text-white flex items-center justify-center text-xs font-semibold shrink-0"
              style={{ backgroundColor: themeColor || "#324158" }}
            >
              {studentName?.charAt(0).toUpperCase() || "S"}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-gray-800 truncate">{studentName}</p>
              <p className="text-[11px] text-gray-400 truncate">{studentEmail}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center gap-2 w-full px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 rounded-xl mt-1 transition-colors cursor-pointer"
          >
            <LogOut size={14} />
            Logout
          </button>
        </div>
      </aside>
    </>
  )
}

