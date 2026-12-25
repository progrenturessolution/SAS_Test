"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import Image from "next/image"
import { useEffect, useRef, useState } from "react"
import { playSupportNotificationSound } from "@/lib/supportSound"
import { useSupportSocket } from "@/hooks/use-support-socket"
import {
  countUnreadQueriesForViewer,
  upsertSupportQueryList,
  type SupportQueryEventPayload,
} from "@/lib/supportSocketShared"
import {
  LayoutDashboard,
  FileText,
  BookOpen,
  Users,
  UserPlus,
  BarChart2,
  Settings,
  LogOut,
  GraduationCap,
  Building2,
  Menu,
  X,
  Lock,
  Layers,
  MessageSquare,
  Loader2,
  Sparkles,
} from "lucide-react"
import { toast } from "sonner"
import { formatDateDDMMYYYY } from "@/lib/utils"
import { getInstituteAccessCached } from "@/lib/clientAccessCache"

interface AdminSidebarProps {
  userName: string
  userEmail: string
  role?: string
  instituteId?: string
  instituteName?: string
  instituteCode?: string
  initialThemeColor?: string
  organizationType?: string
  departmentId?: string
  departmentName?: string
  departmentCode?: string
}

export default function AdminSidebar({
  userName,
  userEmail,
  role = "super_admin",
  instituteId,
  instituteName,
  instituteCode,
  initialThemeColor,
  organizationType = "coaching",
  departmentId,
  departmentName,
  departmentCode,
}: AdminSidebarProps) {
  const pathname = usePathname()
  const router = useRouter()
  const initialIsDepartment = role === "department" || Boolean(departmentId)
  const initialIsTeamMember = role === "team_member"
  const initialOrgType: "coaching" | "college" =
    organizationType === "college" ? "college" : "coaching"
  const [pendingHref, setPendingHref] = useState<string | null>(null)
  const [orgType, setOrgType] = useState<"coaching" | "college">(initialOrgType)
  const [deptName, setDeptName] = useState<string>(departmentName || "")
  const [deptCode, setDeptCode] = useState<string>(departmentCode || "")
  const [hasDepartmentsAccess, setHasDepartmentsAccess] = useState(
    initialOrgType === "college" && !initialIsDepartment
  )
  const [hasTeamAccess, setHasTeamAccess] = useState(
    initialOrgType !== "college" && !initialIsDepartment && !initialIsTeamMember
  )
  const [hasCompetitiveAccess, setHasCompetitiveAccess] = useState(initialOrgType !== "college")
  const [hasExamAccess, setHasExamAccess] = useState(!(initialOrgType === "college" && !initialIsDepartment))
  const [hasOtherExamsAccess, setHasOtherExamsAccess] = useState(initialOrgType !== "college")
  const [hasDepartmentalExamsAccess, setHasDepartmentalExamsAccess] = useState(
    initialOrgType === "college" && initialIsDepartment
  )
  const [hasAspirantsAccess, setHasAspirantsAccess] = useState(true)
  const [hasResultsAccess, setHasResultsAccess] = useState(true)
  const [hasSupportAccess, setHasSupportAccess] = useState(!initialIsDepartment && !initialIsTeamMember)
  const [isExamQuotaReached, setIsExamQuotaReached] = useState(false)
  const [maxExams, setMaxExams] = useState(20)
  const [examCount, setExamCount] = useState(0)
  const [validUntil, setValidUntil] = useState<string | null>(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [instituteLogo, setInstituteLogo] = useState<string | null>(null)
  const [themeColor, setThemeColor] = useState<string>(initialThemeColor || "#2D3A4A")
  const [unreadSupportCount, setUnreadSupportCount] = useState<number>(0)
  const prevSupportUnreadRef = useRef<number>(0)
  const supportPollInitRef = useRef<boolean>(false)
  const queriesCacheRef = useRef<Array<{ _id: string; isReadByAdmin?: boolean; isReadByInstitute?: boolean }>>([])
  const pathnameRef = useRef<string | null>(pathname)
  pathnameRef.current = pathname

  const isDepartment = role === "department" || Boolean(departmentId)
  const isTeamMember = role === "team_member"
  const isOrganization =
    role === "institute" ||
    role === "coaching_institute" ||
    role === "department" ||
    role === "team_member" ||
    Boolean(instituteId) ||
    Boolean(instituteName) ||
    Boolean(instituteCode)
  const isCollegeAdmin = isOrganization && orgType === "college" && !isDepartment && !isTeamMember

  const isSuperAdmin = !isOrganization && (role === "super_admin" || role === "admin")

  const loadUnreadSupport = async () => {
    if (isDepartment || isTeamMember || !hasSupportAccess) {
      setUnreadSupportCount(0)
      return
    }
    try {
      const res = await fetch("/api/admin/queries", { credentials: "include" })
      const data = await res.json()
      if (data.success) {
        if (Array.isArray(data.queries)) {
          queriesCacheRef.current = data.queries
        }
        const nextCount = Number(data.unreadCount || data.unreadReplies || 0)
        if (
          supportPollInitRef.current &&
          nextCount > prevSupportUnreadRef.current &&
          pathnameRef.current !== "/admin/queries"
        ) {
          playSupportNotificationSound("incoming")
        }
        prevSupportUnreadRef.current = nextCount
        supportPollInitRef.current = true
        setUnreadSupportCount(nextCount)
      }
    } catch {
      // silent
    }
  }

  const handleRealtimeQueryChange = (payload: SupportQueryEventPayload) => {
    if (!payload?.query?._id) return
    queriesCacheRef.current = upsertSupportQueryList(queriesCacheRef.current, payload.query)
    const nextCount = countUnreadQueriesForViewer(queriesCacheRef.current, isSuperAdmin)
    const isIncomingForViewer =
      (isSuperAdmin && payload.senderRole === "institute") ||
      (!isSuperAdmin && (payload.senderRole === "admin" || payload.autoReplied))

    if (
      isIncomingForViewer &&
      payload.action !== "mark-read" &&
      nextCount > prevSupportUnreadRef.current &&
      pathnameRef.current !== "/admin/queries"
    ) {
      playSupportNotificationSound(payload.autoReplied ? "auto-reply" : "incoming")
    }
    prevSupportUnreadRef.current = nextCount
    supportPollInitRef.current = true
    setUnreadSupportCount(nextCount)
  }

  const { connectionState: supportSocketState } = useSupportSocket({
    enabled: Boolean(isSuperAdmin || (isOrganization && !isDepartment && !isTeamMember && hasSupportAccess)),
    onQueryCreated: handleRealtimeQueryChange,
    onQueryUpdated: handleRealtimeQueryChange,
    onSyncNudge: () => {
      void loadUnreadSupport()
    },
    onReconnect: () => {
      void loadUnreadSupport()
    },
  })

  useEffect(() => {
    if (!isSuperAdmin && (isDepartment || isTeamMember || !hasSupportAccess)) {
      setUnreadSupportCount(0)
      return
    }
    loadUnreadSupport()
    const pollIntervalMs = supportSocketState === "connected" ? 60000 : 15000
    const interval = setInterval(loadUnreadSupport, pollIntervalMs)
    window.addEventListener("queries-updated", loadUnreadSupport)
    return () => {
      clearInterval(interval)
      window.removeEventListener("queries-updated", loadUnreadSupport)
    }
  }, [supportSocketState, isSuperAdmin, isDepartment, isTeamMember, hasSupportAccess])

  const superAdminNavItems = [
    { label: "Organizations", href: "/admin/institutes", icon: Building2 },
    { label: "PYQ & Question Bank", href: "/admin/question-bank", icon: BookOpen },
    { label: "Uploaded Papers", href: "/admin/uploaded-papers", icon: FileText },
    { label: "Chapter-Wise Bank", href: "/admin/chapter-wise", icon: Layers },
    { label: "Platform Overview", href: "/admin/overview", icon: LayoutDashboard },
    { label: "Support & Requests", href: "/admin/queries", icon: MessageSquare },
  ]

  const collegeAdminNavItems = [
    { label: "Dashboard", href: "/admin", icon: LayoutDashboard },
    { label: "Departments", href: "/admin/departments", icon: Layers },
    { label: "Students", href: "/admin/students", icon: Users },
    { label: "Results", href: "/admin/results", icon: BarChart2 },
    { label: "Support & Help", href: "/admin/queries", icon: MessageSquare },
  ]

  const departmentNavItems = [
    { label: "Dashboard", href: "/admin", icon: LayoutDashboard },
    { label: "Exams", href: "/admin/exams", icon: FileText },
    { label: "Departmental Exams", href: "/admin/departmental-exams", icon: GraduationCap },
    { label: "Students", href: "/admin/students", icon: Users },
    { label: "Results", href: "/admin/results", icon: BarChart2 },
    { label: "Support & Help", href: "/admin/queries", icon: MessageSquare },
  ]

  const instituteNavItems = [
    { label: "Dashboard", href: "/admin", icon: LayoutDashboard },
    { label: "Exams", href: "/admin/exams", icon: FileText },
    { label: "Entrance Exams", href: "/admin/ai-generator", icon: GraduationCap },
    { label: "Other Exams", href: "/admin/other-exams", icon: Layers },
    { label: "Aspirants", href: "/admin/students", icon: Users },
    { label: "Student Practice", href: "/admin/practice-tracker", icon: Sparkles },
    { label: "Team Management", href: "/admin/team", icon: UserPlus },
    { label: "Results", href: "/admin/results", icon: BarChart2 },
    { label: "Support & Help", href: "/admin/queries", icon: MessageSquare },
  ]

  const teamMemberNavItems = [
    { label: "Dashboard", href: "/admin", icon: LayoutDashboard },
    { label: "Exams", href: "/admin/exams", icon: FileText },
    { label: "Entrance Exams", href: "/admin/ai-generator", icon: GraduationCap },
    { label: "Other Exams", href: "/admin/other-exams", icon: Layers },
    { label: "Aspirants", href: "/admin/students", icon: Users },
    { label: "Results", href: "/admin/results", icon: BarChart2 },
    { label: "Support & Help", href: "/admin/queries", icon: MessageSquare },
  ]

  // Close mobile drawer and reset pending navigation on route change
  useEffect(() => {
    setMobileOpen(false)
    setPendingHref(null)
  }, [pathname])

  // Prevent background scroll & close on Escape when mobile drawer is open
  useEffect(() => {
    if (!mobileOpen) {
      document.body.style.overflow = "unset"
      return
    }
    document.body.style.overflow = "hidden"
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false)
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => {
      document.body.style.overflow = "unset"
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [mobileOpen])

  useEffect(() => {
    if (isSuperAdmin) return
    const applyAccessData = (data: Record<string, any> | null) => {
      if (!data) return
      const resolvedOrgType = data.organizationType === "college" ? "college" : "coaching"
      setOrgType(resolvedOrgType)
      if (data.departmentName) setDeptName(data.departmentName)
      if (data.departmentCode) setDeptCode(data.departmentCode)
      setHasDepartmentsAccess(Boolean(data.hasDepartmentsAccess))
      setHasTeamAccess(Boolean(data.hasTeamAccess))
      setHasDepartmentalExamsAccess(Boolean(data.hasDepartmentalExamsAccess))
      setHasCompetitiveAccess(data.hasCompetitiveAccess !== false)
      setHasExamAccess(data.hasExamAccess !== false)
      setHasOtherExamsAccess(data.hasOtherExamsAccess !== false)
      setHasAspirantsAccess(data.hasAspirantsAccess !== false)
      setHasResultsAccess(data.hasResultsAccess !== false)
      setHasSupportAccess(
        data.hasSupportAccess !== undefined
          ? Boolean(data.hasSupportAccess)
          : !isDepartment && !isTeamMember
      )
      setIsExamQuotaReached(Boolean(data.isExamQuotaReached))
      if (data.maxExams !== undefined) setMaxExams(Number(data.maxExams))
      if (data.examCount !== undefined) setExamCount(Number(data.examCount))
      if (data.validUntil) setValidUntil(data.validUntil)
      if (data.logo) setInstituteLogo(data.logo)
      if (data.themeColor) {
        setThemeColor(data.themeColor)
        document.documentElement.style.setProperty("--primary", data.themeColor)
      }
    }

    const loadAccess = (force = false) => {
      getInstituteAccessCached({ force })
        .then((data) => {
          if (data) {
            applyAccessData(data)
            return
          }
          throw new Error("Failed access fetch")
        })
        .catch(() => {
          setHasCompetitiveAccess(orgType !== "college")
          setHasExamAccess(!isCollegeAdmin)
          setHasOtherExamsAccess(orgType !== "college")
          setHasDepartmentalExamsAccess(orgType === "college" && isDepartment)
          setHasDepartmentsAccess(isCollegeAdmin)
          setHasTeamAccess(orgType !== "college" && !isDepartment && !isTeamMember)
          setHasAspirantsAccess(true)
          setHasResultsAccess(true)
          setHasSupportAccess(!isDepartment && !isTeamMember)
          setIsExamQuotaReached(false)
        })
    }
    loadAccess(false)
    const handleForceReload = () => loadAccess(true)
    window.addEventListener("institute-settings-updated", handleForceReload)
    window.addEventListener("exam-quota-updated", handleForceReload)
    return () => {
      window.removeEventListener("institute-settings-updated", handleForceReload)
      window.removeEventListener("exam-quota-updated", handleForceReload)
    }
  }, [isSuperAdmin, isCollegeAdmin, isDepartment, isTeamMember, orgType])

  const navItems = isSuperAdmin
    ? superAdminNavItems
    : isDepartment
      ? departmentNavItems
      : isTeamMember
        ? teamMemberNavItems
        : orgType === "college"
          ? collegeAdminNavItems
          : instituteNavItems

  const settingsItems =
    isTeamMember || isDepartment
      ? []
      : [{ label: "Settings", href: "/admin/settings", icon: Settings }]

  const isActive = (href: string) => {
    if (href === "/admin") return pathname === "/admin"
    if (href === "/admin/students") return pathname.startsWith("/admin/students") || pathname.startsWith("/admin/aspirants")
    return pathname.startsWith(href)
  }

  const getNavItemMeta = (item: { label: string; href: string; isWip?: boolean }) => {
    const isCompetitiveItem = item.href === "/admin/ai-generator"
    const isExamItem = item.href === "/admin/exams"
    const isOtherExamsItem = item.href === "/admin/other-exams"
    const isDepartmentalExamsItem = item.href === "/admin/departmental-exams"
    const isDepartmentsItem = item.href === "/admin/departments"
    const isTeamItem = item.href === "/admin/team"
    const isAspirantsItem = item.href === "/admin/students" || item.href === "/admin/aspirants"
    const isResultsItem = item.href === "/admin/results"
    const isSupportItem = item.href === "/admin/queries"
    const isWip = Boolean(item.isWip)
    const teamHasAnyExamListAccess =
      hasExamAccess || hasCompetitiveAccess || hasOtherExamsAccess
    const isQuotaBlocked =
      (isExamQuotaReached || (maxExams > 0 && examCount >= maxExams)) &&
      (isCompetitiveItem || isOtherExamsItem || isExamItem || isDepartmentalExamsItem)
    const isRestricted =
      !isSuperAdmin &&
      (isQuotaBlocked ||
        (isCompetitiveItem && !hasCompetitiveAccess) ||
        (isExamItem && (isTeamMember ? !teamHasAnyExamListAccess : !hasExamAccess)) ||
        (isOtherExamsItem && !hasOtherExamsAccess) ||
        (isDepartmentalExamsItem && !hasDepartmentalExamsAccess) ||
        (isDepartmentsItem && !hasDepartmentsAccess) ||
        (isTeamItem && !hasTeamAccess) ||
        (isAspirantsItem && !hasAspirantsAccess) ||
        (isResultsItem && !hasResultsAccess) ||
        (isSupportItem && (!hasSupportAccess || isDepartment || isTeamMember)))

    const restrictedMessage =
      !isSuperAdmin && isQuotaBlocked
        ? `Exam Limit Reached: ${
            isDepartment ? "Your department or college" : "Your organization"
          } has reached the limit of ${maxExams} exams (${examCount}/${maxExams} used).`
        : isSupportItem
          ? isTeamMember
            ? "Access Restricted: Only your Organization Admin has access to Contact Support."
            : "Access Restricted: Only College Admin has access to Contact Support."
          : isCompetitiveItem
            ? "Access Restricted: You do not have permission to create Entrance Exams."
            : isOtherExamsItem
              ? "Access Restricted: You do not have permission to create Other Exams."
              : isDepartmentalExamsItem
                ? "Access Restricted: Departmental exam studio is unavailable."
                : isDepartmentsItem
                  ? "Access Restricted: Only College Admin can manage departments."
                  : isTeamItem
                    ? isTeamMember
                      ? "Access Restricted: Only Organization Admin can manage team members."
                      : "Access Restricted: Team Management is not enabled in your organization plan. Contact administrator."
                    : isResultsItem
                      ? "Access Restricted: You do not have permission to view Results."
                      : isAspirantsItem
                        ? `Access Restricted: You do not have permission to access ${
                            orgType === "college" ? "Students" : "Aspirants"
                          }.`
                        : "Access Restricted: You do not have permission to manage Exams."

    return {
      active: isActive(item.href),
      isWip,
      isQuotaBlocked,
      isRestricted,
      restrictedMessage,
    }
  }

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" })
    } catch {}
    const targetUrl = isSuperAdmin
      ? "/admin/login"
      : isDepartment
        ? "/department/login"
        : "/institute/login"
    window.location.href = targetUrl
  }

  return (
    <>
      {/* ─── Mobile Sticky Top Bar with Hamburger Button ─── */}
      <div className="lg:hidden sticky top-0 z-40 flex items-center justify-between border-b border-gray-200 bg-white px-4 py-3 shadow-2xs">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="p-2 rounded-xl text-gray-700 hover:bg-gray-100 hover:text-gray-900 active:scale-95 transition-all cursor-pointer -ml-1 touch-manipulation"
            aria-label="Open navigation menu"
            aria-expanded={mobileOpen}
            aria-controls="admin-mobile-sidebar"
          >
            <Menu size={22} />
          </button>
          {isSuperAdmin ? (
            <Link href="/" className="inline-flex items-center">
              <Image
                src="/Progrentures TestroLab Logo (White Backroung) PNG.png"
                alt="Progrentures TestroLab"
                width={130}
                height={41}
                priority
                className="object-contain"
              />
            </Link>
          ) : (
            <div className="flex items-center gap-2">
              {instituteLogo ? (
                <img
                  src={instituteLogo}
                  alt={instituteName || "Coaching Logo"}
                  className="h-8 max-w-[140px] w-auto object-contain"
                />
              ) : (
                <div className="flex min-w-0 items-center gap-2">
                  <Image
                    src="/Progrentures TestroLab Logo (White Backroung) PNG.png"
                    alt="Progrentures TestroLab"
                    width={150}
                    height={47}
                    priority
                    className="h-7 w-auto max-w-[100px] object-contain"
                  />
                  <span className="max-w-[72px] truncate text-[10px] font-semibold text-gray-600">
                    {instituteName || (orgType === "college" ? "College Portal" : "Coaching Portal")}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {instituteCode && (
            <span className="hidden sm:inline-block text-[10px] font-mono px-2 py-0.5 rounded-md bg-gray-100 text-gray-600 border border-gray-200">
              {instituteCode}
            </span>
          )}
          <div
            className="w-8 h-8 rounded-full text-white flex items-center justify-center text-xs font-medium shrink-0 shadow-2xs"
            style={{ backgroundColor: themeColor }}
          >
            {userName?.charAt(0).toUpperCase() || "A"}
          </div>
        </div>
      </div>

      {/* ─── Mobile Slide-Over Drawer & Overlay Backdrop ─── */}
      <div
        aria-hidden={!mobileOpen}
        inert={!mobileOpen}
        className={`lg:hidden fixed inset-0 z-50 flex ${
          mobileOpen ? "pointer-events-auto" : "pointer-events-none"
        }`}
      >
        {/* Backdrop overlay */}
        <div
          onClick={() => setMobileOpen(false)}
          className={`fixed inset-0 bg-slate-900/45 backdrop-blur-[1px] transition-opacity duration-300 ease-out ${
            mobileOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
          }`}
        />

        {/* Drawer container */}
        <aside
          id="admin-mobile-sidebar"
          className={`relative flex flex-col w-[280px] max-w-[85vw] h-full bg-white z-50 will-change-transform transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            mobileOpen
              ? "translate-x-0 shadow-2xl pointer-events-auto"
              : "-translate-x-full shadow-none pointer-events-none"
          }`}
        >
            {/* Header inside drawer */}
            <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
              {isSuperAdmin ? (
                <Link href="/" onClick={() => setMobileOpen(false)} className="inline-flex items-center">
                  <Image
                    src="/Progrentures TestroLab Logo (White Backroung) PNG.png"
                    alt="Progrentures TestroLab"
                    width={140}
                    height={44}
                    priority
                    className="object-contain"
                  />
                </Link>
              ) : (
                <div className="flex items-center gap-2">
                  {instituteLogo ? (
                    <img
                      src={instituteLogo}
                      alt={instituteName || "Coaching Logo"}
                      className="h-9 max-w-[160px] w-auto object-contain"
                    />
                  ) : (
                    <Image
                      src="/Progrentures TestroLab Logo (White Backroung) PNG.png"
                      alt="Progrentures TestroLab"
                      width={180}
                      height={57}
                      priority
                      className="h-8 w-auto max-w-[180px] object-contain"
                    />
                  )}
                </div>
              )}
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-2 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 active:scale-95 transition-all cursor-pointer touch-manipulation"
                aria-label="Close navigation menu"
              >
                <X size={20} />
              </button>
            </div>

            {/* Role / Tenant Badge */}
            <div className="px-5 pt-3 pb-2">
              {isSuperAdmin ? (
                <div className="flex items-center px-2.5 py-1 rounded-md bg-[#2D3A4A] text-white text-[11px] font-medium w-fit shadow-xs">
                  <span>Super Admin Portal</span>
                </div>
              ) : (
                <div className="p-2.5 rounded-xl bg-gray-50 border border-gray-200 space-y-1.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Building2 className="w-3.5 h-3.5 shrink-0" style={{ color: themeColor }} />
                      <span className="text-xs font-semibold text-[#324158] truncate">
                        {instituteName || "Organization"}
                      </span>
                    </div>
                    {orgType === "college" && (
                      <span className="shrink-0 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[9px] font-bold uppercase">
                        College
                      </span>
                    )}
                  </div>
                  {isDepartment && (
                    <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-white border border-gray-200 text-[10px] font-semibold text-[#324158]">
                      <Layers className="w-3 h-3 shrink-0" style={{ color: themeColor }} />
                      <span className="truncate">
                        {deptCode ? `${deptCode} • ` : ""}
                        {deptName || "Department"}
                      </span>
                    </div>
                  )}
                  {isTeamMember && (
                    <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-amber-50 border border-amber-200 text-[10px] font-semibold text-amber-800">
                      <UserPlus className="w-3 h-3 shrink-0 text-amber-600" />
                      <span className="truncate">Team Member</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[10px] text-gray-500">
                    {instituteCode && <span className="font-mono">Code: {instituteCode}</span>}
                    {validUntil ? (
                      <span className="font-medium text-slate-600">Valid: {formatDateDDMMYYYY(validUntil)}</span>
                    ) : (
                      <span className="font-medium text-slate-500">Lifetime</span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Navigation items in drawer */}
            <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
              <p className="px-2 text-[10px] font-medium uppercase tracking-widest text-gray-400 mb-2">
                {isSuperAdmin
                  ? "Management"
                  : isDepartment
                    ? "Department Navigation"
                    : isCollegeAdmin
                      ? "College Navigation"
                      : "Navigation"}
              </p>

              {navItems.map((item) => {
                const Icon = item.icon
                const { active, isWip, isQuotaBlocked, isRestricted, restrictedMessage } =
                  getNavItemMeta(item)

                return (
                  <div key={item.href} className="relative group">
                    <Link
                      href={item.href}
                      prefetch={true}
                      title={isRestricted ? restrictedMessage : undefined}
                      onClick={(e) => {
                        if (isRestricted) {
                          e.preventDefault()
                          toast.error(restrictedMessage)
                        } else if (isWip) {
                          toast.info("Other Exams: Work in progress soon! 🚀", {
                            description: "Other exam modules and additional board formats are currently under development.",
                          })
                          setMobileOpen(false)
                        } else {
                          setPendingHref(item.href)
                          setMobileOpen(false)
                        }
                      }}
                      style={{ backgroundColor: active ? themeColor : undefined }}
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-medium transition-colors ${
                        isRestricted
                          ? "opacity-60 cursor-not-allowed bg-gray-100/50 text-gray-500 hover:bg-gray-100/70"
                          : active
                            ? "text-white shadow-xs font-semibold"
                            : pendingHref === item.href
                              ? "bg-gray-100 text-gray-900 font-semibold"
                              : "text-gray-700 hover:bg-gray-100/70 hover:text-gray-900"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        {pendingHref === item.href && !active ? (
                          <Loader2 size={17} className="animate-spin text-gray-700 shrink-0" />
                        ) : (
                          <Icon size={17} className="shrink-0" />
                        )}
                        <span>{item.label}</span>
                      </div>
                      {isRestricted ? (
                        <span className="flex items-center gap-1 text-[10px] font-medium text-amber-700 bg-amber-50 border border-amber-200/80 px-1.5 py-0.5 rounded">
                          <Lock size={10} className="text-amber-600" />
                          <span>{isQuotaBlocked ? "Quota Full" : "Locked"}</span>
                        </span>
                      ) : item.href === "/admin/queries" && unreadSupportCount > 0 ? (
                        <span className="flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-extrabold shadow-xs">
                          {unreadSupportCount > 99 ? "99+" : unreadSupportCount}
                        </span>
                      ) : isWip ? (
                        <span className="flex items-center gap-1 text-[9px] font-bold text-blue-700 bg-blue-50 border border-blue-200/80 px-1.5 py-0.5 rounded-full">
                          Soon
                        </span>
                      ) : null}
                    </Link>

                    {isRestricted && (
                      <div className="hidden group-hover:block mt-1 p-2 rounded-lg bg-[#1E293B] text-white text-[11px] leading-relaxed shadow-lg border border-slate-700 animate-in fade-in slide-in-from-top-1 duration-150">
                        <div className="flex items-start gap-1.5">
                          <Lock size={12} className="text-amber-400 mt-0.5 shrink-0" />
                          <p className="text-slate-200 font-normal">{restrictedMessage}</p>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}

              {settingsItems.length > 0 && (
                <div className="pt-4">
                  <p className="px-2 text-[10px] font-medium uppercase tracking-widest text-gray-400 mb-2">
                    Configuration
                  </p>
                  {settingsItems.map((item) => {
                    const Icon = item.icon
                    const active = isActive(item.href)
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        prefetch={true}
                        onClick={() => {
                          setPendingHref(item.href)
                          setMobileOpen(false)
                        }}
                        style={{ backgroundColor: active ? themeColor : undefined }}
                        className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-medium transition-colors ${
                          active
                            ? "text-white shadow-xs font-semibold"
                            : pendingHref === item.href
                              ? "bg-gray-100 text-gray-900 font-semibold"
                              : "text-gray-700 hover:bg-gray-100/70 hover:text-gray-900"
                        }`}
                      >
                        {pendingHref === item.href && !active ? (
                          <Loader2 size={17} className="animate-spin text-gray-700 shrink-0" />
                        ) : (
                          <Icon size={17} className="shrink-0" />
                        )}
                        <span>{item.label}</span>
                      </Link>
                    )
                  })}
                </div>
              )}
            </nav>

            {/* Footer inside drawer */}
            <div className="border-t border-gray-100 bg-gray-50/70 p-3 mt-auto">
              <div className="flex items-center gap-2.5 px-2 py-1.5">
                <div
                  className="w-8 h-8 rounded-full text-white flex items-center justify-center text-xs font-medium shrink-0"
                  style={{ backgroundColor: themeColor }}
                >
                  {userName?.charAt(0).toUpperCase() || "A"}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-gray-800 truncate">{userName}</p>
                  <p className="text-[11px] text-gray-400 truncate">{userEmail}</p>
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

      {/* ─── Desktop Permanent Sidebar (lg: and above) ─── */}
      <aside className="hidden lg:flex w-[272px] h-screen shrink-0 flex-col border-r border-gray-200 bg-white">
        {/* Brand Header */}
        <div className="border-b border-gray-100 px-5 py-4">
          {isSuperAdmin ? (
            <Link href="/" className="group inline-flex items-center">
              <Image
                src="/Progrentures TestroLab Logo (White Backroung) PNG.png"
                alt="Progrentures TestroLab"
                width={160}
                height={50}
                priority
                className="object-contain group-hover:opacity-80 transition-opacity"
              />
            </Link>
          ) : (
            <div className="flex items-center gap-2.5">
              {instituteLogo ? (
                <img
                  src={instituteLogo}
                  alt={instituteName || "Coaching Logo"}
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
          )}

          {/* Role / Tenant Badge */}
          <div className="mt-3">
            {isSuperAdmin ? (
              <div className="flex items-center px-2.5 py-1 rounded-md bg-[#2D3A4A] text-white text-[11px] font-medium w-fit shadow-xs">
                <span>Super Admin Portal</span>
              </div>
            ) : (
              <div className="p-2 rounded-lg bg-gray-50 border border-gray-200 space-y-1.5">
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Building2 className="w-3.5 h-3.5 shrink-0" style={{ color: themeColor }} />
                    <span className="text-xs font-semibold text-[#324158] truncate">
                      {instituteName || "Organization"}
                    </span>
                  </div>
                  {orgType === "college" && (
                    <span className="shrink-0 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[9px] font-bold uppercase">
                      College
                    </span>
                  )}
                </div>
                {isDepartment && (
                  <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-white border border-gray-200 text-[10px] font-semibold text-[#324158]">
                    <Layers className="w-3 h-3 shrink-0" style={{ color: themeColor }} />
                    <span className="truncate">
                      {deptCode ? `${deptCode} • ` : ""}
                      {deptName || "Department"}
                    </span>
                  </div>
                )}
                {isTeamMember && (
                  <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-amber-50 border border-amber-200 text-[10px] font-semibold text-amber-800">
                    <UserPlus className="w-3 h-3 shrink-0 text-amber-600" />
                    <span className="truncate">Team Member</span>
                  </div>
                )}
                <div className="flex items-center justify-between text-[10px] text-gray-500">
                  {instituteCode && <span className="font-mono">Code: {instituteCode}</span>}
                  {validUntil ? (
                    <span className="font-medium text-slate-600">Valid: {formatDateDDMMYYYY(validUntil)}</span>
                  ) : (
                    <span className="font-medium text-slate-500">Lifetime</span>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Main Navigation */}
        <nav className="flex-1 space-y-1 overflow-y-auto overflow-x-hidden px-3 py-4">
          <p className="px-2 text-[10px] font-medium uppercase tracking-widest text-gray-400 mb-2">
            {isSuperAdmin
              ? "Management"
              : isDepartment
                ? "Department Navigation"
                : isCollegeAdmin
                  ? "College Navigation"
                  : "Organization Navigation"}
          </p>

          {navItems.map((item) => {
            const Icon = item.icon
            const { active, isWip, isQuotaBlocked, isRestricted, restrictedMessage } =
              getNavItemMeta(item)

            return (
              <div key={item.href} className="relative group">
                <Link
                  href={item.href}
                  prefetch={true}
                  title={isRestricted ? restrictedMessage : undefined}
                  onClick={(e) => {
                    if (isRestricted) {
                      e.preventDefault()
                      toast.error(restrictedMessage)
                    } else if (isWip) {
                      toast.info("Other Exams: Work in progress soon! 🚀", {
                        description: "Other exam modules and additional board formats are currently under development.",
                      })
                    } else {
                      setPendingHref(item.href)
                    }
                  }}
                  style={{ backgroundColor: active ? themeColor : undefined }}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-xs font-medium transition-colors ${
                    isRestricted
                      ? "opacity-60 cursor-not-allowed bg-gray-100/50 text-gray-500 hover:bg-gray-100/70"
                      : active
                        ? "text-white font-medium shadow-xs"
                        : pendingHref === item.href
                          ? "bg-gray-100 text-gray-900 font-semibold"
                          : "text-gray-600 hover:bg-gray-100/70 hover:text-gray-900"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    {pendingHref === item.href && !active ? (
                      <Loader2 size={16} className="animate-spin text-gray-700 shrink-0" />
                    ) : (
                      <Icon size={16} className="shrink-0" />
                    )}
                    <span>{item.label}</span>
                  </div>
                  {isRestricted ? (
                    <span className="flex items-center gap-1 text-[10px] font-medium text-amber-700 bg-amber-50 border border-amber-200/80 px-1.5 py-0.5 rounded">
                      <Lock size={10} className="text-amber-600" />
                      <span>{isQuotaBlocked ? "Quota Full" : "Locked"}</span>
                    </span>
                  ) : item.href === "/admin/queries" && unreadSupportCount > 0 ? (
                    <span className="flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-extrabold shadow-xs">
                      {unreadSupportCount > 99 ? "99+" : unreadSupportCount}
                    </span>
                  ) : isWip ? (
                    <span className="flex items-center gap-1 text-[9px] font-bold text-blue-700 bg-blue-50 border border-blue-200/80 px-1.5 py-0.5 rounded-full">
                      Soon
                    </span>
                  ) : null}
                </Link>

                {isRestricted && (
                  <div className="hidden group-hover:block mt-1 p-2 rounded-lg bg-[#1E293B] text-white text-[11px] leading-relaxed shadow-lg border border-slate-700 animate-in fade-in slide-in-from-top-1 duration-150">
                    <div className="flex items-start gap-1.5">
                      <Lock size={12} className="text-amber-400 mt-0.5 shrink-0" />
                      <p className="text-slate-200 font-normal">{restrictedMessage}</p>
                    </div>
                  </div>
                )}
              </div>
            )
          })}

          {settingsItems.length > 0 && (
            <>
              <p className="px-2 text-[10px] font-medium uppercase tracking-widest text-gray-400 mb-2 mt-6">
                Configuration
              </p>
              {settingsItems.map((item) => {
                const Icon = item.icon
                const active = isActive(item.href)
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={true}
                    onClick={() => setPendingHref(item.href)}
                    style={{ backgroundColor: active ? themeColor : undefined }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                      active
                        ? "text-white font-medium shadow-xs"
                        : pendingHref === item.href
                          ? "bg-gray-100 text-gray-900 font-semibold"
                          : "text-gray-600 hover:bg-gray-100/70 hover:text-gray-900"
                    }`}
                  >
                    {pendingHref === item.href && !active ? (
                      <Loader2 size={16} className="animate-spin text-gray-700 shrink-0" />
                    ) : (
                      <Icon size={16} className="shrink-0" />
                    )}
                    <span>{item.label}</span>
                  </Link>
                )
              })}
            </>
          )}
        </nav>

        {/* User & Logout Footer */}
        <div className="border-t border-gray-100 bg-gray-50/50 px-3 py-3 mt-auto">
          <div className="flex items-center gap-2.5 px-2 py-1.5">
            <div
              className="w-8 h-8 rounded-full text-white flex items-center justify-center text-xs font-medium shrink-0"
              style={{ backgroundColor: themeColor }}
            >
              {userName?.charAt(0).toUpperCase() || "A"}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-gray-800 truncate">{userName}</p>
              <p className="text-[11px] text-gray-400 truncate">{userEmail}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center gap-2 w-full px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 rounded-lg mt-1 transition-colors cursor-pointer"
          >
            <LogOut size={13} />
            Logout
          </button>
        </div>
      </aside>
    </>
  )
}
