"use client"

import { useState, useRef, useEffect } from "react"
import Link from "next/link"
import Image from "next/image"
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import { faUser } from "@fortawesome/free-solid-svg-icons"
import {
  Building2,
  Shield,
  GraduationCap,
  CheckCircle2,
  BookOpen,
  Clock,
  BarChart2,
  ScanFace,
  FileText,
  ArrowRight,
  Menu,
  X,
  Phone,
  Mail,
  Globe,
  Lock,
  Layers,
  Sparkles,
  Laptop,
  Maximize2,
  School,
  Briefcase,
  Check,
  LayoutGrid,
  ListChecks,
  Scale,
  SlidersHorizontal,
  Upload,
  Palette,
  IdCard,
  ChevronDown,
  Play,
} from "lucide-react"

function ScrollReveal({
  children,
  direction = "up",
  delay = 0,
  className = "",
}: {
  children: React.ReactNode
  direction?: "up" | "down" | "left" | "right" | "fade"
  delay?: number
  className?: string
}) {
  const elementRef = useRef<HTMLDivElement>(null)
  const [isVisible, setIsVisible] = useState(false)

  useEffect(() => {
    const element = elementRef.current
    if (!element) return

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true)
          observer.disconnect()
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -40px 0px" }
    )

    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const getTransform = () => {
    if (isVisible) return "translate-x-0 translate-y-0 opacity-100"
    switch (direction) {
      case "up":
        return "translate-y-8 opacity-0"
      case "down":
        return "-translate-y-8 opacity-0"
      case "left":
        return "-translate-x-8 opacity-0"
      case "right":
        return "translate-x-8 opacity-0"
      case "fade":
      default:
        return "opacity-0"
    }
  }

  return (
    <div
      ref={elementRef}
      style={{
        transitionDelay: `${delay}ms`,
        transitionDuration: "700ms",
      }}
      className={`transform-gpu transition-all ease-out ${getTransform()} ${className}`}
    >
      {children}
    </div>
  )
}

const SECURITY_CONTROLS = [
  {
    id: "face-detection",
    title: "Face Detection Monitoring",
    description: "Monitor candidate presence and face positioning during examination sessions.",
    icon: ScanFace,
    headerTitle: "LIVE EXAMINATION MONITORING",
    subHeader: "JEE Mock Test 08",
    statusBadge: "Camera Connected",
    stats: [
      { label: "Candidate", value: "Present" },
      { label: "Session", value: "Active" },
      { label: "Camera", value: "Connected" },
    ],
    tagline: "Active security control",
    summary: "Monitor candidate presence and face positioning during examination sessions.",
  },
  {
    id: "tab-switch",
    title: "Tab-Switch Prevention",
    description: "Detects unauthorized tab switching, window blurring, and external app usage.",
    icon: Layers,
    headerTitle: "BROWSER FOCUS & WINDOW GUARD",
    subHeader: "Strict Anti-Cheat",
    statusBadge: "Focus Guard Active",
    stats: [
      { label: "Tab Switches", value: "0 / 3 (Safe)" },
      { label: "Window Focus", value: "Foreground" },
      { label: "Clipboard", value: "Restricted" },
    ],
    tagline: "Active security control",
    summary: "Detects window leaving, unauthorized tab switching, and clipboard actions with instant proctor warnings.",
  },
  {
    id: "fullscreen",
    title: "Fullscreen Enforcement",
    description: "Locks assessment interface to kiosk fullscreen to restrict background applications.",
    icon: Maximize2,
    headerTitle: "KIOSK FULLSCREEN ENFORCEMENT",
    subHeader: "Display Locked",
    statusBadge: "Fullscreen 100%",
    stats: [
      { label: "Display Mode", value: "Kiosk Fullscreen" },
      { label: "OS Shortcuts", value: "Disabled" },
      { label: "Multi-Display", value: "1 Screen (Safe)" },
    ],
    tagline: "Active security control",
    summary: "Locks assessment interface to kiosk fullscreen to restrict desktop shortcuts, side windows, and split screens.",
  },
  {
    id: "ai-status",
    title: "AI-Assisted Status Analysis",
    description: "Computer vision behavioral scoring for multiple faces and suspicious activity.",
    icon: Sparkles,
    headerTitle: "AI BEHAVIORAL & INTEGRITY ANALYSIS",
    subHeader: "Neural Engine 60fps",
    statusBadge: "AI Proctor Online",
    stats: [
      { label: "Faces in Frame", value: "1 Confirmed" },
      { label: "Gaze Direction", value: "Center Display" },
      { label: "Trust Score", value: "99.4% (Safe)" },
    ],
    tagline: "Active security control",
    summary: "Computer vision neural models continuously verify single-candidate presence, gaze alignment, and behavioral compliance.",
  },
]

const PLATFORM_TABS = [
  {
    id: "exam-management",
    label: "Exam Management",
    heading: "Create, publish and run every examination.",
    bullets: [
      "Create and manage examinations",
      "Draft, publish and schedule exams",
      "Configure duration, marks and instructions",
      "Manage active and completed examinations",
      "Separate public and organization-based access links",
    ],
  },
  {
    id: "ai-generation",
    label: "AI Question Generation",
    heading: "Build question papers faster with AI assistance.",
    bullets: [
      "Generate questions from topics and reference material",
      "Review and edit generated questions",
      "Add questions manually",
      "Upload questions through supported document formats",
      "Organize questions by subject and format",
    ],
  },
  {
    id: "question-formats",
    label: "Question Formats",
    heading: "Ten formats for every kind of assessment.",
    bullets: [
      "Objective, reasoning, short and long answer formats",
      "Case study / passage-based questions",
      "Visual questions with diagrams",
      "Dedicated coding questions",
    ],
  },
  {
    id: "candidate-management",
    label: "Candidate Management",
    heading: "Every candidate, organised in one place.",
    bullets: [
      "Add and manage candidates",
      "Bulk upload through Excel",
      "Candidate profile and account management",
      "Search and filter candidates",
      "Candidate access and status management",
    ],
  },
  {
    id: "scheduling-settings",
    label: "Scheduling & Settings",
    heading: "Control when and how exams run.",
    bullets: [
      "Schedule examinations with start and end times",
      "Set examination duration",
      "Configure supported evaluation options",
      "Configure available examination security controls",
    ],
  },
  {
    id: "results-analytics",
    label: "Results & Analytics",
    heading: "Results the moment the exam ends.",
    bullets: [
      "Automatic evaluation for supported objective types",
      "Candidate-wise results",
      "Correct, incorrect and skipped questions",
      "Marks, percentage, accuracy and section-wise performance",
      "Question-wise analysis and downloadable reports",
    ],
  },
] as const

const PLATFORM_EXAM_ROWS = [
  { title: "Physics Unit Test 3", meta: "60 min · 80 marks · Public link", status: "Published", pillClass: "bg-[#dcfce7] text-[#15803d]" },
  { title: "NEET Full Mock 04", meta: "180 min · 720 marks · Organization", status: "Scheduled", pillClass: "bg-[#fef3c7] text-[#b45309]" },
  { title: "Java Fundamentals", meta: "45 min · 50 marks · Organization", status: "Draft", pillClass: "bg-[#f1f5f9] text-[#475569]" },
]

const PLATFORM_FORMAT_CARDS = [
  { num: "01", label: "MCQ – Single Correct" },
  { num: "02", label: "MCQ – Multiple Correct" },
  { num: "03", label: "Assertion & Reason" },
  { num: "04", label: "True / False" },
  { num: "05", label: "Fill in the Blanks" },
  { num: "06", label: "Descriptive" },
  { num: "07", label: "Diagram / Visual" },
  { num: "08", label: "Coding" },
]

const PLATFORM_CANDIDATES = [
  { initials: "AS", name: "Aarav Sharma", email: "aarav@inst.in", status: "Active" },
  { initials: "PP", name: "Priya Patil", email: "priya@inst.in", status: "Active" },
  { initials: "RD", name: "Rohan Desai", email: "rohan@inst.in", status: "Inactive" },
]

interface PricingPlan {
  name: string
  price: string
  unit: string
  recommended: boolean
  note: string | null
  action: string
  primaryButton: boolean
  features: string[]
}

const YEARLY_PRICING_PLANS: PricingPlan[] = [
  {
    name: "Basic",
    price: "₹8,500",
    unit: "/ year",
    recommended: false,
    note: null,
    action: "Get Started",
    primaryButton: false,
    features: [
      "Up to 100 Exams",
      "Up to 85 Students",
      "Examination Management",
      "Question Creation",
      "Results & Reports",
      "Public Test",
      "Basic Analytics",
      "Personalized Training",
    ],
  },
  {
    name: "Standard",
    price: "₹10,500",
    unit: "/ year",
    recommended: true,
    note: "Includes one exam section of your choice — Entrance Exams or Other Exams, not both.",
    action: "Get Started",
    primaryButton: true,
    features: [
      "Up to 200 Exams",
      "Up to 150 Students",
      "Examination Management",
      "Question Creation",
      "Results & Reports",
      "Aspirant Management",
      "Public Test & Organizational Test",
      "Entrance Exams OR Other Exams (choose one)",
      "Colour Customization",
      "Personalized Training",
    ],
  },
  {
    name: "Premium",
    price: "₹12,500",
    unit: "/ year",
    recommended: false,
    note: "Includes both Entrance Exams and Other Exams.",
    action: "Get Started",
    primaryButton: false,
    features: [
      "Up to 350 Exams",
      "Up to 250 Students",
      "Examination Management",
      "Question Creation",
      "Results & Reports",
      "Aspirant Management",
      "Public Test & Organizational Test",
      "Full Entrance Exams Access",
      "Full Other Exams Access",
      "Colour & Logo Customization",
      "Personalized Training",
    ],
  },
  {
    name: "Custom Package",
    price: "Custom",
    unit: "pricing",
    recommended: false,
    note: null,
    action: "Contact Sales",
    primaryButton: false,
    features: [
      "Everything in Premium",
      "Unlimited Exams (as per agreed package)",
      "Higher Candidate Capacity",
      "Multi-Organization / Branch Access",
      "Role & Permission Management",
      "API Integration (LMS / ERP)",
      "Dedicated Account Support",
      "Customized Requirements",
    ],
  },
]

const MONTHLY_PRICING_PLANS: PricingPlan[] = [
  {
    name: "Monthly",
    price: "₹1,000",
    unit: "/ month",
    recommended: false,
    note: null,
    action: "Get Started",
    primaryButton: false,
    features: [
      "Up to 8 Exams",
      "Up to 25 Students",
      "Examination Management",
      "Question Creation",
      "Results & Reports",
      "Basic Assessment Features",
    ],
  },
  {
    name: "Custom Package",
    price: "Custom",
    unit: "pricing",
    recommended: false,
    note: null,
    action: "Contact Sales",
    primaryButton: false,
    features: [
      "Custom Examination Capacity",
      "Higher Candidate Capacity",
      "Custom Feature Access",
      "Organization-specific Requirements",
    ],
  },
]

export default function HomePage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [hoveredFeature, setHoveredFeature] = useState<number | null>(null)
  const [activeSecurityTab, setActiveSecurityTab] = useState(0)
  const [activePlatformTab, setActivePlatformTab] = useState(0)
  const [platformWindowFilter, setPlatformWindowFilter] = useState("All")
  const [pricingBilling, setPricingBilling] = useState<"monthly" | "yearly">("yearly")
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0)
  const [demoNoticeOpen, setDemoNoticeOpen] = useState(false)
  const [aiPreviewOption, setAiPreviewOption] = useState("B")
  const [aiPreviewApproved, setAiPreviewApproved] = useState(false)
  const [candidatePreviewSearch, setCandidatePreviewSearch] = useState("")
  const [candidatePreviewStatus, setCandidatePreviewStatus] = useState<"All" | "Active" | "Inactive">("All")
  const [brandingPreviewColor, setBrandingPreviewColor] = useState("#324158")
  const [settingToggles, setSettingToggles] = useState({
    faceDetection: true,
    tabSwitch: true,
    fullscreen: true,
  })
  const [activeMockupTab, setActiveMockupTab] = useState<"Overview" | "Examinations" | "Question Bank" | "Aspirants" | "Results">("Overview")
  const locomotiveScrollRef = useRef<any>(null)

  // Initialize Locomotive Scroll for smooth scrolling
  useEffect(() => {
    let scrollInstance: any = null

    const initLocomotive = async () => {
      try {
        const LocomotiveScroll = (await import("locomotive-scroll")).default
        scrollInstance = new LocomotiveScroll({
          lenisOptions: {
            lerp: 0.1,
            duration: 1.2,
            smoothWheel: true,
            wheelMultiplier: 1,
            touchMultiplier: 1.8,
          },
        })
        locomotiveScrollRef.current = scrollInstance
      } catch (err) {
        console.error("LocomotiveScroll initialization error:", err)
      }
    }

    initLocomotive()

    return () => {
      if (scrollInstance) {
        scrollInstance.destroy()
      }
      locomotiveScrollRef.current = null
    }
  }, [])

  // Smooth scroll handler for anchor links
  const handleAnchorClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    if (href.startsWith("#")) {
      const target = document.getElementById(href.slice(1))
      if (!target) return

      e.preventDefault()
      if (locomotiveScrollRef.current) {
        locomotiveScrollRef.current.scrollTo(target, { offset: -100, duration: 1.2 })
      } else {
        target.scrollIntoView({ behavior: "smooth", block: "start" })
      }
    }
  }

  return (
    <div className="min-h-screen overflow-x-clip bg-white font-sans text-gray-800 selection:bg-[#2D3A4A] selection:text-white">
      {/* ─── 1. Header / Navbar ─── */}
      <header className="sticky top-0 z-50 border-b border-[#e5eaf0]/80 bg-white/95 backdrop-blur-md shadow-[0_2px_15px_rgba(0,0,0,0.04)] transition-all">
        <div className="mx-auto flex h-[74px] sm:h-[84px] lg:h-[90px] max-w-[1320px] items-center justify-between px-4 sm:px-8 lg:px-16">
          {/* Logo */}
          <Link href="/" className="group flex items-center">
            <Image
              src="/Progrentures TestroLab Logo (White Backroung) PNG.png"
              alt="Progrentures TestroLab"
              width={300}
              height={95}
              priority
              className="h-10 w-auto object-contain transition-transform group-hover:scale-[1.02] sm:h-12"
            />
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden items-center gap-4 lg:gap-5 xl:gap-7 text-[13px] xl:text-[15px] font-medium text-[#324158] lg:flex">
            {[
              { label: "Home", href: "#home" },
              { label: "Features", href: "#platform" },
              { label: "JEE / CET / NEET", href: "#entrance-exams" },
              { label: "Solutions", href: "#who-its-for" },
              { label: "Pricing", href: "#pricing" },
              { label: "About Us", href: "#about" },
              { label: "Contact", href: "#contact" },
            ].map((item) => (
              <Link
                key={item.label}
                href={item.href}
                onClick={(e) => {
                  if (item.href.startsWith("#")) {
                    handleAnchorClick(e, item.href)
                  }
                }}
                className="group relative py-1.5 text-[#324158] transition-colors hover:text-[#324158] cursor-pointer"
              >
                <span>{item.label}</span>
                {/* Smooth Animated Hover Underline */}
                <span className="absolute bottom-0 left-0 h-[2px] w-0 rounded-full bg-[#304058] transition-all duration-300 ease-out group-hover:w-full" />
              </Link>
            ))}
          </nav>

          {/* Desktop Actions */}
          <div className="hidden items-center gap-2.5 lg:flex">
            <button
              onClick={() => window.open("https://wa.me/919309470958?text=Hello%20Testro%20Lab%20Team%2C%0A%0AI%20am%20interested%20in%20Testro%20Lab%20and%20would%20like%20to%20schedule%20a%20product%20demo%20for%20my%20institution.%0A%0APlease%20share%20your%20available%20demo%20slots.%0A%0AThank%20you.", "_blank", "noopener,noreferrer")}
              className="flex h-11 items-center gap-2 rounded-lg bg-[#304058] px-4.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#243246] cursor-pointer"
            >
              Schedule Demo
              <ArrowRight className="h-3.5 w-3.5" />
            </button>

            {/* Direct Student Login Button */}
            <Link
              href="/student/login"
              className="flex h-11 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#cbd3dd] bg-[#f8fafc] px-3.5 text-xs font-semibold text-[#324158] transition-colors hover:bg-white"
            >
              <span>Student Login</span>
            </Link>

            {/* Direct Login Button (Redirects to Institute Login) */}
            <Link
              href="/institute/login"
              className="flex h-11 items-center gap-2 whitespace-nowrap rounded-lg border border-[#cbd3dd] bg-white px-4 text-xs font-semibold text-[#324158] transition-colors hover:bg-[#f5f7fa]"
            >
              <span>Login</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* Mobile / Tablet Menu Button */}
          <div className="flex items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="flex items-center gap-1.5 rounded-lg border border-[#cbd5e1] bg-[#f8fafc] px-3 py-2 text-xs font-bold text-[#324158] shadow-xs hover:bg-white hover:border-[#94a3b8] transition-all cursor-pointer"
              aria-label="Toggle navigation menu"
            >
              <span>{mobileMenuOpen ? "Close" : "Menu"}</span>
              {mobileMenuOpen ? <X className="h-4 w-4 text-[#324158]" /> : <Menu className="h-4 w-4 text-[#324158]" />}
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Full Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-[#e2e8f0] bg-white px-5 py-6 shadow-2xl lg:hidden animate-in slide-in-from-top-2 duration-200">
            <div className="mb-2 px-1 text-[11px] font-bold uppercase tracking-wider text-[#94a3b8]">
              Menu Options
            </div>
            <nav className="flex flex-col space-y-1">
              {[
                { label: "Home", href: "#home" },
                { label: "Features", href: "#platform" },
                { label: "JEE / CET / NEET", href: "#entrance-exams" },
                { label: "Solutions", href: "#who-its-for" },
                { label: "Pricing", href: "#pricing" },
                { label: "About Us", href: "#about" },
                { label: "Contact", href: "#contact" },
              ].map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  onClick={(e) => {
                    setMobileMenuOpen(false)
                    if (item.href.startsWith("#")) {
                      handleAnchorClick(e, item.href)
                    }
                  }}
                  className="flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium text-[#324158] hover:bg-[#f1f5f9] transition-colors"
                >
                  <span>{item.label}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#94a3b8]" />
                </Link>
              ))}
            </nav>

            <div className="my-4 border-t border-[#e2e8f0]" />

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false)
                  window.open("https://wa.me/919309470958?text=Hello%20Testro%20Lab%20Team%2C%0A%0AI%20am%20interested%20in%20Testro%20Lab%20and%20would%20like%20to%20schedule%20a%20product%20demo%20for%20my%20institution.%0A%0APlease%20share%20your%20available%20demo%20slots.%0A%0AThank%20you.", "_blank", "noopener,noreferrer")
                }}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#304058] py-3 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#243246] cursor-pointer"
              >
                Schedule Demo
                <ArrowRight className="h-3.5 w-3.5" />
              </button>

              <Link
                href="/student/login"
                onClick={() => setMobileMenuOpen(false)}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#cbd5e1] bg-white py-2.5 text-xs font-semibold text-[#324158] hover:bg-slate-50 transition-colors"
              >
                <GraduationCap className="h-3.5 w-3.5 text-[#324158]" />
                <span>Student Login</span>
              </Link>

              <Link
                href="/institute/login"
                onClick={() => setMobileMenuOpen(false)}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#cbd5e1] bg-[#f8fafc] py-2.5 text-xs font-semibold text-[#324158] hover:bg-white transition-colors"
              >
                <Building2 className="h-3.5 w-3.5 text-[#324158]" />
                <span>Organization Login</span>
              </Link>
            </div>
          </div>
        )}
      </header>

      {/* ─── 2. Hero Section ─── */}
      <section id="home" className="scroll-mt-24 relative overflow-hidden bg-white border-b border-slate-100 pb-14 pt-16 sm:pb-18 sm:pt-20 lg:pb-20 lg:pt-24">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              "linear-gradient(rgba(148, 163, 184, 0.14) 1px, transparent 1px), linear-gradient(90deg, rgba(148, 163, 184, 0.14) 1px, transparent 1px)",
            backgroundSize: "42px 42px",
            WebkitMaskImage: "radial-gradient(ellipse 88% 88% at 50% 45%, #000 55%, transparent 100%)",
            maskImage: "radial-gradient(ellipse 88% 88% at 50% 45%, #000 55%, transparent 100%)",
          }}
        />
        <div className="relative z-10 mx-auto max-w-[1320px] px-4 sm:px-8 lg:px-10">
          <div className="grid items-center gap-9 sm:gap-10 lg:grid-cols-[0.87fr_1.13fr] lg:gap-9">
            {/* Left Content */}
            <ScrollReveal direction="up" className="space-y-4 sm:space-y-5.5 text-center lg:text-left">
              <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.135em] text-[#64748b]">
                AI-POWERED EXAMINATION &amp; ASSESSMENT PLATFORM
              </p>

              <h1 className="mx-auto max-w-[500px] text-[30px] xs:text-[34px] sm:text-[40px] lg:text-[44px] font-bold leading-[1.12] tracking-[-0.03em] text-[#324158] text-balance lg:mx-0">
                One Platform for<br />
                Every Assessment.
              </h1>

              <p className="mx-auto max-w-[475px] text-[13.5px] sm:text-[14.5px] lg:text-[15.5px] leading-[1.62] text-[#64748b] lg:mx-0">
                Create exams, generate questions with AI, conduct secure online assessments, evaluate candidates and understand performance — all from one integrated platform.
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center lg:justify-start gap-3 pt-0.5">
                <button
                  type="button"
                  onClick={() => window.open("https://wa.me/919309470958?text=Hello%20Testro%20Lab%20Team%2C%0A%0AI%20am%20interested%20in%20Testro%20Lab%20and%20would%20like%20to%20schedule%20a%20product%20demo%20for%20my%20institution.%0A%0APlease%20share%20your%20available%20demo%20slots.%0A%0AThank%20you.", "_blank", "noopener,noreferrer")}
                  className="flex h-[44px] sm:h-[46px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[#2D3A4A] px-5.5 sm:px-6 text-[13.5px] font-semibold text-white shadow-sm transition-colors hover:bg-[#1e2a38] cursor-pointer"
                >
                  <span>Book a Free Demo</span>
                  <ArrowRight className="h-4 w-4" />
                </button>

                <Link
                  href="#platform"
                  onClick={(e) => handleAnchorClick(e, "#platform")}
                  className="flex h-[44px] sm:h-[46px] w-full sm:w-auto items-center justify-center rounded-xl border border-slate-200 bg-white px-5.5 sm:px-6 text-[13.5px] font-semibold text-[#324158] shadow-2xs transition-colors hover:border-slate-300 hover:bg-slate-50"
                >
                  Explore Platform
                </Link>
              </div>

              <div className="mx-auto inline-grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 pt-0.5 text-[12px] sm:text-[12.5px] font-medium text-[#475569] lg:mx-0">
                <span className="flex items-center justify-center lg:justify-start gap-1.5">
                  <Check className="h-3.5 w-3.5 shrink-0 text-[#475569]" strokeWidth={2.2} />
                  <span>AI-Assisted Question Creation</span>
                </span>
                <span className="flex items-center justify-center lg:justify-start gap-1.5">
                  <Check className="h-3.5 w-3.5 shrink-0 text-[#475569]" strokeWidth={2.2} />
                  <span>Secure Online Assessments</span>
                </span>
                <span className="flex items-center justify-center lg:justify-start gap-1.5 sm:col-span-2">
                  <Check className="h-3.5 w-3.5 shrink-0 text-[#475569]" strokeWidth={2.2} />
                  <span>Automated Results &amp; Analytics</span>
                </span>
              </div>
            </ScrollReveal>

            {/* Right Mockup Showcase */}
            <ScrollReveal direction="up" delay={150} className="hero-mockup relative mx-auto w-full max-w-[710px] pt-2.5 pb-3.5 sm:py-0 lg:translate-y-1 text-[#324158]">
              {/* Floating Badge 1 - Top Right */}
              <div className="hero-floating-badge absolute -top-1.5 right-1 sm:-top-6 sm:right-0 z-20 flex min-w-0 sm:min-w-[182px] items-center gap-2 sm:gap-2.5 rounded-xl border border-[#cbd5e1] bg-white px-2.5 py-1.5 sm:px-3.5 sm:py-2.5 shadow-[0_12px_30px_rgba(15,23,42,0.16)] scale-[0.82] xs:scale-[0.88] sm:scale-[0.96] origin-top-right text-[#324158]">
                <span className="flex h-6 w-6 sm:h-6.5 sm:w-6.5 items-center justify-center rounded-lg bg-[#eaf0f8] border border-[#cbd5e1] text-[11px] font-bold" style={{ color: "#324158" }}>✦</span>
                <span className="text-[10px] sm:text-[10.5px] font-bold leading-tight" style={{ color: "#324158" }}>AI Question Generated<br /><small className="font-semibold text-[8px] sm:text-[8.5px]" style={{ color: "#64748b" }}>Ready to review</small></span>
                <span className="text-xs sm:text-sm font-black ml-0.5" style={{ color: "#324158" }}>✓</span>
              </div>

              {/* Offset decorative border frame */}
              <div className="pointer-events-none absolute left-2 sm:left-[22px] top-[-6px] sm:top-[-22px] z-0 h-full w-[calc(100%-10px)] sm:w-full rounded-[16px] sm:rounded-[20px] border border-slate-200/80 bg-slate-100/50 backdrop-blur-xs" />

              {/* Mockup Card Main Window */}
              <div className="relative z-10 overflow-hidden rounded-[15px] border border-slate-200/90 bg-white shadow-[0_18px_45px_rgba(15,23,42,0.10),0_1px_3px_rgba(15,23,42,0.06)] text-[#324158]">
                {/* Window Header Bar */}
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100/90 px-3 sm:px-3.5 py-2 select-none">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57] border border-[#e0443e]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e] border border-[#d89e24]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#324158] border border-[#1e293b]" />
                  </div>
                  <div className="mockup-label flex items-center gap-1.5 rounded-md bg-white border border-slate-200/80 px-2.5 py-0.5 text-[8.5px] sm:text-[9.5px] font-medium shadow-2xs" style={{ color: "#475569" }}>
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "#324158" }} />
                    <span>testrolab.progrentures.com/admin</span>
                  </div>
                  <div className="mockup-label hidden xs:flex items-center text-[8px] font-bold" style={{ color: "#64748b" }}>
                    Admin Portal
                  </div>
                </div>

                <div className="flex min-h-[325px] xs:min-h-[345px] sm:min-h-[340px] md:min-h-[345px] lg:min-h-[355px]">
                  {/* Sidebar */}
                  <aside className="mockup-sidebar w-[46px] xs:w-[54px] sm:w-[23.5%] lg:w-[21.5%] shrink-0 bg-[#324158] p-2 sm:p-3.5 text-white flex flex-col justify-between border-r border-[#263346]">
                    <div>
                      {/* Logo */}
                      <div className="mb-4 sm:mb-7 flex items-center justify-center gap-1.5 pt-2 sm:gap-2 sm:pt-3">
                        <span className="flex h-5 w-5 items-center justify-center rounded bg-white text-[9px] font-black shadow-xs sm:hidden" style={{ color: "#324158" }}>T</span>
                        <span className="hidden w-full max-w-[108px] sm:block">
                          <Image
                            src="/Progrentures TestroLab Logo (Dark Backroung) PNG.png"
                            alt="Progrentures TestroLab"
                            width={240}
                            height={76}
                            className="h-auto w-full object-contain object-left"
                          />
                        </span>
                      </div>

                      {/* Nav Items */}
                      <div className="space-y-1 sm:space-y-1.5 text-[9px] sm:text-[10.5px]">
                        {[
                          { name: "Overview" as const, icon: Layers },
                          { name: "Examinations" as const, icon: FileText },
                          { name: "Question Bank" as const, icon: BookOpen },
                          { name: "Aspirants" as const, icon: GraduationCap },
                          { name: "Results" as const, icon: BarChart2 },
                        ].map((item) => {
                          const ItemIcon = item.icon
                          const isActive = activeMockupTab === item.name
                          return (
                            <button
                              key={item.name}
                              type="button"
                              onClick={() => setActiveMockupTab(item.name)}
                              className={`flex w-full items-center justify-center sm:justify-start gap-2 rounded-md p-1.5 sm:px-2.5 sm:py-1.5 transition-all cursor-pointer ${
                                isActive
                                  ? "bg-[#445872] text-white font-bold shadow-xs ring-1 ring-white/25"
                                  : "text-slate-300 hover:bg-[#27364a] hover:text-white font-medium"
                              }`}
                              title={item.name}
                            >
                              <ItemIcon className="h-3.5 w-3.5 shrink-0 text-white" />
                              <span className="hidden sm:inline-block truncate">{item.name}</span>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </aside>

                  {/* Main Content Area - Size locked consistently across all tabs */}
                  <div className="min-w-0 flex-1 bg-[#f8fafc] p-3 sm:p-4.5 lg:p-5 flex flex-col justify-between" style={{ color: "#324158" }}>
                    {/* 1. OVERVIEW TAB */}
                    {activeMockupTab === "Overview" && (
                      <div className="space-y-2.5 sm:space-y-3.5 flex flex-col justify-between h-full">
                        {/* Header */}
                        <div className="flex items-start justify-between border-b border-slate-200/90 pb-2 sm:pb-2.5">
                          <div>
                            <p className="mockup-label text-[8px] sm:text-[9.5px] font-bold uppercase tracking-wider" style={{ color: "#64748b" }}>Dashboard</p>
                            <h2 className="mockup-title mb-0.5 text-xs sm:text-base font-extrabold tracking-tight" style={{ color: "#324158" }}>Good morning, Admin</h2>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="flex h-5 w-5 sm:h-7 sm:w-7 items-center justify-center rounded-full bg-[#324158] text-[7px] sm:text-[9px] font-black text-white shadow-xs">
                              AS
                            </span>
                          </div>
                        </div>

                        {/* Metric Cards */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2">
                          {[
                            { label: "Total Exams", value: "248" },
                            { label: "Active Exams", value: "12" },
                            { label: "Total Questions", value: "4,826" },
                            { label: "Aspirants", value: "1,842" },
                          ].map((stat) => (
                            <div key={stat.label} className="rounded-lg border border-slate-200 bg-white p-2 sm:p-2.5 shadow-2xs h-[46px] sm:h-[52px] flex flex-col justify-center">
                              <p className="mockup-label text-[7.5px] sm:text-[8.5px] font-semibold leading-tight truncate" style={{ color: "#64748b" }}>{stat.label}</p>
                              <p className="mockup-value mt-0.5 text-xs sm:text-base font-black leading-none" style={{ color: "#324158" }}>{stat.value}</p>
                            </div>
                          ))}
                        </div>

                        {/* Widgets Grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-[1.38fr_0.92fr] gap-2 sm:gap-3">
                          {/* Left: Recent Examinations */}
                          <div className="rounded-lg border border-slate-200 bg-white p-2.5 sm:p-3 shadow-2xs h-[148px] sm:h-[158px] flex flex-col justify-between">
                            <div className="mb-1 flex items-center justify-between text-[8.5px] sm:text-[10px] font-extrabold" style={{ color: "#324158" }}>
                              <span className="mockup-title" style={{ color: "#324158" }}>Recent examinations</span>
                              <button type="button" onClick={() => setActiveMockupTab("Examinations")} className="mockup-label text-[7px] sm:text-[8px] font-semibold hover:underline cursor-pointer" style={{ color: "#64748b" }}>View all</button>
                            </div>
                            <div className="space-y-1 sm:space-y-1.5">
                              {[
                                { name: "JEE Mock Test 08", status: "Live", badgeClass: "mockup-badge-live bg-[#eaf0f8] text-[#324158] border border-[#cbd5e1] font-bold", dot: "bg-[#324158]" },
                                { name: "Biology: Human Physiology", status: "Scheduled", badgeClass: "mockup-badge-scheduled bg-[#eaf0f8] text-[#324158] border border-[#cbd5e1] font-bold", dot: "bg-[#324158]" },
                                { name: "MHT-CET Practice Set", status: "Completed", badgeClass: "mockup-badge-completed bg-slate-100 text-slate-800 border-slate-300 font-semibold", dot: "bg-slate-400" },
                              ].map((exam, index) => (
                                <div key={exam.name} className="flex items-center justify-between rounded-md border border-slate-100 bg-slate-50/70 px-2 py-1 text-[7.5px] sm:text-[8.5px]">
                                  <span className="flex items-center gap-1.5 truncate">
                                    <b className="flex h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 items-center justify-center rounded bg-white border border-slate-200 text-[6.5px] sm:text-[7.5px] font-bold" style={{ color: "#324158" }}>
                                      {index + 1}
                                    </b>
                                    <span className="mockup-title truncate max-w-[125px] xs:max-w-[170px] sm:max-w-none font-semibold" style={{ color: "#324158" }}>
                                      {exam.name}
                                    </span>
                                  </span>
                                  <span className={`shrink-0 flex items-center gap-1 rounded-full border px-1.5 sm:px-2 py-0.5 text-[6.5px] sm:text-[7.5px] ${exam.badgeClass}`}>
                                    <span className={`h-1.5 w-1.5 rounded-full ${exam.dot}`} />
                                    {exam.status}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* Right: Result Overview */}
                          <div className="rounded-lg border border-slate-200 bg-white p-2.5 sm:p-3 shadow-2xs h-[148px] sm:h-[158px] flex flex-col justify-between">
                            <div className="flex items-center justify-between text-[8.5px] sm:text-[10px] font-extrabold" style={{ color: "#324158" }}>
                              <span className="mockup-title" style={{ color: "#324158" }}>Result overview</span>
                              <span className="mockup-label text-[7px] sm:text-[8px] font-semibold" style={{ color: "#64748b" }}>This month</span>
                            </div>
                            <div className="my-1 flex items-center justify-center">
                              <div className="relative flex h-14 w-14 sm:h-18 sm:w-18 items-center justify-center">
                                <svg className="h-full w-full -rotate-90" viewBox="0 0 36 36">
                                  <path
                                    className="text-slate-100"
                                    strokeWidth="3.5"
                                    stroke="currentColor"
                                    fill="none"
                                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                  />
                                  <path
                                    className="text-[#324158]"
                                    strokeDasharray="84, 100"
                                    strokeWidth="3.5"
                                    strokeLinecap="round"
                                    stroke="currentColor"
                                    fill="none"
                                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                  />
                                </svg>
                                <div className="absolute inset-0 flex flex-col items-center justify-center">
                                  <span className="mockup-value text-xs sm:text-base font-black leading-none" style={{ color: "#324158" }}>84%</span>
                                  <span className="text-[6.5px] sm:text-[7.5px] font-bold mt-0.5" style={{ color: "#324158" }}>Passed</span>
                                </div>
                              </div>
                            </div>
                            <p className="mockup-label border-t border-slate-100 pt-1 text-center text-[7px] sm:text-[8px] font-semibold" style={{ color: "#475569" }}>
                              <span className="inline-block h-1.5 w-1.5 rounded-full mr-1 align-middle" style={{ backgroundColor: "#324158" }} />
                              1,547 Passed &nbsp;·&nbsp; 295 Review
                            </p>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* 2. EXAMINATIONS TAB */}
                    {activeMockupTab === "Examinations" && (
                      <div className="space-y-2.5 sm:space-y-3.5 flex flex-col justify-between h-full">
                        {/* Header */}
                        <div className="flex items-start justify-between border-b border-slate-200/90 pb-2 sm:pb-2.5">
                          <div>
                            <p className="mockup-label text-[8px] sm:text-[9.5px] font-bold uppercase tracking-wider" style={{ color: "#64748b" }}>Assessment Control</p>
                            <h2 className="mockup-title mb-0.5 text-xs sm:text-base font-extrabold tracking-tight" style={{ color: "#324158" }}>All Examinations</h2>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#324158] px-2 py-1 text-[7.5px] sm:text-[8.5px] font-bold text-white shadow-xs">
                            + Create Exam
                          </span>
                        </div>

                        {/* Metric Cards */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2">
                          {[
                            { label: "Live Tests", value: "12" },
                            { label: "Scheduled", value: "48" },
                            { label: "Completed", value: "188" },
                            { label: "Drafts", value: "6" },
                          ].map((stat) => (
                            <div key={stat.label} className="rounded-lg border border-slate-200 bg-white p-2 sm:p-2.5 shadow-2xs h-[46px] sm:h-[52px] flex flex-col justify-center">
                              <p className="mockup-label text-[7.5px] sm:text-[8.5px] font-semibold leading-tight truncate" style={{ color: "#64748b" }}>{stat.label}</p>
                              <p className="mockup-value mt-0.5 text-xs sm:text-base font-black leading-none" style={{ color: "#324158" }}>{stat.value}</p>
                            </div>
                          ))}
                        </div>

                        {/* 2-Col Grid - Identical height */}
                        <div className="grid grid-cols-1 sm:grid-cols-[1.38fr_0.92fr] gap-2 sm:gap-3">
                          {/* Left: Active Exams Table */}
                          <div className="rounded-lg border border-slate-200 bg-white p-2.5 sm:p-3 shadow-2xs h-[148px] sm:h-[158px] flex flex-col justify-between">
                            <div className="mb-1 flex items-center justify-between text-[8.5px] sm:text-[10px] font-extrabold" style={{ color: "#324158" }}>
                              <span className="mockup-title" style={{ color: "#324158" }}>Active & Scheduled</span>
                              <span className="mockup-label text-[7px] sm:text-[8px] font-semibold" style={{ color: "#64748b" }}>420 Active</span>
                            </div>
                            <div className="space-y-1 sm:space-y-1.5">
                              {[
                                { name: "JEE Adv. Mock 09", details: "180 Min · 300 M", status: "Live", badgeClass: "bg-[#eaf0f8] text-[#324158] border border-[#cbd5e1] font-bold", dot: "bg-[#324158]" },
                                { name: "NEET Biology Test", details: "90 Min · 180 M", status: "Scheduled", badgeClass: "bg-[#eaf0f8] text-[#324158] border border-[#cbd5e1] font-bold", dot: "bg-[#324158]" },
                                { name: "MHT-CET Chem Drill", details: "60 Min · 100 M", status: "Completed", badgeClass: "bg-slate-100 text-slate-800 border-slate-300 font-semibold", dot: "bg-slate-400" },
                              ].map((item, index) => (
                                <div key={item.name} className="flex items-center justify-between rounded-md border border-slate-100 bg-slate-50/70 px-2 py-1 text-[7.5px] sm:text-[8.5px]">
                                  <span className="flex items-center gap-1.5 truncate">
                                    <b className="flex h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 items-center justify-center rounded bg-white border border-slate-200 text-[6.5px] sm:text-[7.5px] font-bold" style={{ color: "#324158" }}>
                                      {index + 1}
                                    </b>
                                    <span className="mockup-title truncate max-w-[125px] xs:max-w-[170px] sm:max-w-none font-semibold" style={{ color: "#324158" }}>
                                      {item.name}
                                    </span>
                                  </span>
                                  <span className={`shrink-0 flex items-center gap-1 rounded-full border px-1.5 sm:px-2 py-0.5 text-[6.5px] sm:text-[7.5px] ${item.badgeClass}`}>
                                    <span className={`h-1.5 w-1.5 rounded-full ${item.dot}`} />
                                    {item.status}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* Right: Completion Gauge */}
                          <div className="rounded-lg border border-slate-200 bg-white p-2.5 sm:p-3 shadow-2xs h-[148px] sm:h-[158px] flex flex-col justify-between">
                            <div className="flex items-center justify-between text-[8.5px] sm:text-[10px] font-extrabold" style={{ color: "#324158" }}>
                              <span className="mockup-title" style={{ color: "#324158" }}>Exam Completion</span>
                              <span className="mockup-label text-[7px] sm:text-[8px] font-semibold" style={{ color: "#64748b" }}>Monthly</span>
                            </div>
                            <div className="my-1 flex items-center justify-center">
                              <div className="relative flex h-14 w-14 sm:h-18 sm:w-18 items-center justify-center">
                                <svg className="h-full w-full -rotate-90" viewBox="0 0 36 36">
                                  <path className="text-slate-100" strokeWidth="3.5" stroke="currentColor" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                                  <path className="text-[#324158]" strokeDasharray="76, 100" strokeWidth="3.5" strokeLinecap="round" stroke="currentColor" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                                </svg>
                                <div className="absolute inset-0 flex flex-col items-center justify-center">
                                  <span className="mockup-value text-xs sm:text-base font-black leading-none" style={{ color: "#324158" }}>76%</span>
                                  <span className="text-[6.5px] sm:text-[7.5px] font-bold mt-0.5" style={{ color: "#324158" }}>Executed</span>
                                </div>
                              </div>
                            </div>
                            <p className="mockup-label border-t border-slate-100 pt-1 text-center text-[7px] sm:text-[8px] font-semibold" style={{ color: "#475569" }}>
                              <span className="inline-block h-1.5 w-1.5 rounded-full mr-1 align-middle" style={{ backgroundColor: "#324158" }} />
                              188 Finished &nbsp;·&nbsp; 60 Active/Sched
                            </p>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* 3. QUESTION BANK TAB */}
                    {activeMockupTab === "Question Bank" && (
                      <div className="space-y-2.5 sm:space-y-3.5 flex flex-col justify-between h-full">
                        {/* Header */}
                        <div className="flex items-start justify-between border-b border-slate-200/90 pb-2 sm:pb-2.5">
                          <div>
                            <p className="mockup-label text-[8px] sm:text-[9.5px] font-bold uppercase tracking-wider" style={{ color: "#64748b" }}>AI Repository</p>
                            <h2 className="mockup-title mb-0.5 text-xs sm:text-base font-extrabold tracking-tight" style={{ color: "#324158" }}>Question Bank (4,826)</h2>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#324158] px-2 py-1 text-[7.5px] sm:text-[8.5px] font-bold text-white shadow-xs">
                            ✦ AI Generator
                          </span>
                        </div>

                        {/* Metric Cards */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2">
                          {[
                            { label: "Physics", value: "1,420" },
                            { label: "Chemistry", value: "1,280" },
                            { label: "Mathematics", value: "1,510" },
                            { label: "Biology", value: "616" },
                          ].map((stat) => (
                            <div key={stat.label} className="rounded-lg border border-slate-200 bg-white p-2 sm:p-2.5 shadow-2xs h-[46px] sm:h-[52px] flex flex-col justify-center">
                              <p className="mockup-label text-[7.5px] sm:text-[8.5px] font-semibold leading-tight truncate" style={{ color: "#64748b" }}>{stat.label}</p>
                              <p className="mockup-value mt-0.5 text-xs sm:text-base font-black leading-none" style={{ color: "#324158" }}>{stat.value}</p>
                            </div>
                          ))}
                        </div>

                        {/* 2-Col Grid - Identical height */}
                        <div className="grid grid-cols-1 sm:grid-cols-[1.38fr_0.92fr] gap-2 sm:gap-3">
                          {/* Left: Questions List */}
                          <div className="rounded-lg border border-slate-200 bg-white p-2.5 sm:p-3 shadow-2xs h-[148px] sm:h-[158px] flex flex-col justify-between">
                            <div className="mb-1 flex items-center justify-between text-[8.5px] sm:text-[10px] font-extrabold" style={{ color: "#324158" }}>
                              <span className="mockup-title" style={{ color: "#324158" }}>Question Vault</span>
                              <span className="mockup-label text-[7px] sm:text-[8px] font-semibold" style={{ color: "#64748b" }}>Recent AI</span>
                            </div>
                            <div className="space-y-1 sm:space-y-1.5">
                              {[
                                { topic: "Rotational Dynamics", exam: "JEE Main", level: "Hard", badgeClass: "bg-[#eaf0f8] text-[#324158] border border-[#cbd5e1] font-bold" },
                                { topic: "Electrochemistry", exam: "NEET Med", level: "Medium", badgeClass: "bg-slate-100 text-slate-800 border-slate-300 font-semibold" },
                                { topic: "Definite Integrals", exam: "JEE Adv", level: "Hard", badgeClass: "bg-[#eaf0f8] text-[#324158] border border-[#cbd5e1] font-bold" },
                              ].map((item, index) => (
                                <div key={item.topic} className="flex items-center justify-between rounded-md border border-slate-100 bg-slate-50/70 px-2 py-1 text-[7.5px] sm:text-[8.5px]">
                                  <span className="flex items-center gap-1.5 truncate">
                                    <b className="flex h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 items-center justify-center rounded bg-white border border-slate-200 text-[6.5px] sm:text-[7.5px] font-bold" style={{ color: "#324158" }}>
                                      {index + 1}
                                    </b>
                                    <span className="mockup-title truncate max-w-[125px] xs:max-w-[170px] sm:max-w-none font-semibold" style={{ color: "#324158" }}>
                                      {item.topic}
                                    </span>
                                  </span>
                                  <span className={`shrink-0 flex items-center gap-1 rounded-full border px-1.5 sm:px-2 py-0.5 text-[6.5px] sm:text-[7.5px] ${item.badgeClass}`}>
                                    {item.level}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* Right: Coverage Gauge */}
                          <div className="rounded-lg border border-slate-200 bg-white p-2.5 sm:p-3 shadow-2xs h-[148px] sm:h-[158px] flex flex-col justify-between">
                            <div className="flex items-center justify-between text-[8.5px] sm:text-[10px] font-extrabold" style={{ color: "#324158" }}>
                              <span className="mockup-title" style={{ color: "#324158" }}>Syllabus Ready</span>
                              <span className="mockup-label text-[7px] sm:text-[8px] font-semibold" style={{ color: "#64748b" }}>Full Term</span>
                            </div>
                            <div className="my-1 flex items-center justify-center">
                              <div className="relative flex h-14 w-14 sm:h-18 sm:w-18 items-center justify-center">
                                <svg className="h-full w-full -rotate-90" viewBox="0 0 36 36">
                                  <path className="text-slate-100" strokeWidth="3.5" stroke="currentColor" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                                  <path className="text-[#324158]" strokeDasharray="92, 100" strokeWidth="3.5" strokeLinecap="round" stroke="currentColor" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                                </svg>
                                <div className="absolute inset-0 flex flex-col items-center justify-center">
                                  <span className="mockup-value text-xs sm:text-base font-black leading-none" style={{ color: "#324158" }}>92%</span>
                                  <span className="text-[6.5px] sm:text-[7.5px] font-bold mt-0.5" style={{ color: "#324158" }}>Ready</span>
                                </div>
                              </div>
                            </div>
                            <p className="mockup-label border-t border-slate-100 pt-1 text-center text-[7px] sm:text-[8px] font-semibold" style={{ color: "#475569" }}>
                              <span className="inline-block h-1.5 w-1.5 rounded-full mr-1 align-middle" style={{ backgroundColor: "#324158" }} />
                              4,826 Qs &nbsp;·&nbsp; 4 Subjects Mapped
                            </p>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* 4. ASPIRANTS TAB */}
                    {activeMockupTab === "Aspirants" && (
                      <div className="space-y-2.5 sm:space-y-3.5 flex flex-col justify-between h-full">
                        {/* Header */}
                        <div className="flex items-start justify-between border-b border-slate-200/90 pb-2 sm:pb-2.5">
                          <div>
                            <p className="mockup-label text-[8px] sm:text-[9.5px] font-bold uppercase tracking-wider" style={{ color: "#64748b" }}>Candidate Management</p>
                            <h2 className="mockup-title mb-0.5 text-xs sm:text-base font-extrabold tracking-tight" style={{ color: "#324158" }}>Aspirant Directory (1,842)</h2>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#324158] px-2 py-1 text-[7.5px] sm:text-[8.5px] font-bold text-white shadow-xs">
                            + Add Aspirant
                          </span>
                        </div>

                        {/* Metric Cards */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2">
                          {[
                            { label: "Active", value: "1,790" },
                            { label: "Deactivated", value: "52" },
                            { label: "Fees Completed", value: "1,620" },
                            { label: "Fees Pending", value: "222" },
                          ].map((stat) => (
                            <div key={stat.label} className="rounded-lg border border-slate-200 bg-white p-2 sm:p-2.5 shadow-2xs h-[46px] sm:h-[52px] flex flex-col justify-center">
                              <p className="mockup-label text-[7.5px] sm:text-[8.5px] font-semibold leading-tight truncate" style={{ color: "#64748b" }}>{stat.label}</p>
                              <p className="mockup-value mt-0.5 text-xs sm:text-base font-black leading-none" style={{ color: "#324158" }}>{stat.value}</p>
                            </div>
                          ))}
                        </div>

                        {/* 2-Col Grid - Identical height */}
                        <div className="grid grid-cols-1 sm:grid-cols-[1.38fr_0.92fr] gap-2 sm:gap-3">
                          {/* Left: Aspirants Table */}
                          <div className="rounded-lg border border-slate-200 bg-white p-2.5 sm:p-3 shadow-2xs h-[148px] sm:h-[158px] flex flex-col justify-between">
                            <div className="mb-1 flex items-center justify-between text-[8.5px] sm:text-[10px] font-extrabold" style={{ color: "#324158" }}>
                              <span className="mockup-title" style={{ color: "#324158" }}>Enrolled Candidates</span>
                              <span className="mockup-label text-[7px] sm:text-[8px] font-semibold" style={{ color: "#64748b" }}>Total 1,842</span>
                            </div>
                            <div className="space-y-1 sm:space-y-1.5">
                              {[
                                { name: "Rohan S. Sharma", batch: "JEE Target 26", fees: "Completed", badgeClass: "bg-[#eaf0f8] text-[#324158] border border-[#cbd5e1] font-bold" },
                                { name: "Priya V. Patel", batch: "NEET Medical", fees: "Completed", badgeClass: "bg-[#eaf0f8] text-[#324158] border border-[#cbd5e1] font-bold" },
                                { name: "Aditya N. Deshmukh", batch: "MHT-CET Crash", fees: "Pending", badgeClass: "bg-amber-50 text-amber-800 border-amber-200 font-bold" },
                              ].map((item, index) => (
                                <div key={item.name} className="flex items-center justify-between rounded-md border border-slate-100 bg-slate-50/70 px-2 py-1 text-[7.5px] sm:text-[8.5px]">
                                  <span className="flex items-center gap-1.5 truncate">
                                    <b className="flex h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 items-center justify-center rounded bg-white border border-slate-200 text-[6.5px] sm:text-[7.5px] font-bold" style={{ color: "#324158" }}>
                                      {index + 1}
                                    </b>
                                    <span className="mockup-title truncate max-w-[125px] xs:max-w-[170px] sm:max-w-none font-semibold" style={{ color: "#324158" }}>
                                      {item.name}
                                    </span>
                                  </span>
                                  <span className={`shrink-0 flex items-center gap-1 rounded-full border px-1.5 sm:px-2 py-0.5 text-[6.5px] sm:text-[7.5px] ${item.badgeClass}`}>
                                    {item.fees}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* Right: Fee Clearance Gauge */}
                          <div className="rounded-lg border border-slate-200 bg-white p-2.5 sm:p-3 shadow-2xs h-[148px] sm:h-[158px] flex flex-col justify-between">
                            <div className="flex items-center justify-between text-[8.5px] sm:text-[10px] font-extrabold" style={{ color: "#324158" }}>
                              <span className="mockup-title" style={{ color: "#324158" }}>Fee Clearance</span>
                              <span className="mockup-label text-[7px] sm:text-[8px] font-semibold" style={{ color: "#64748b" }}>Active Term</span>
                            </div>
                            <div className="my-1 flex items-center justify-center">
                              <div className="relative flex h-14 w-14 sm:h-18 sm:w-18 items-center justify-center">
                                <svg className="h-full w-full -rotate-90" viewBox="0 0 36 36">
                                  <path className="text-slate-100" strokeWidth="3.5" stroke="currentColor" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                                  <path className="text-[#324158]" strokeDasharray="88, 100" strokeWidth="3.5" strokeLinecap="round" stroke="currentColor" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                                </svg>
                                <div className="absolute inset-0 flex flex-col items-center justify-center">
                                  <span className="mockup-value text-xs sm:text-base font-black leading-none" style={{ color: "#324158" }}>88%</span>
                                  <span className="text-[6.5px] sm:text-[7.5px] font-bold mt-0.5" style={{ color: "#324158" }}>Paid</span>
                                </div>
                              </div>
                            </div>
                            <p className="mockup-label border-t border-slate-100 pt-1 text-center text-[7px] sm:text-[8px] font-semibold" style={{ color: "#475569" }}>
                              <span className="inline-block h-1.5 w-1.5 rounded-full mr-1 align-middle" style={{ backgroundColor: "#324158" }} />
                              1,620 Paid &nbsp;·&nbsp; 222 Pending
                            </p>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* 5. RESULTS TAB */}
                    {activeMockupTab === "Results" && (
                      <div className="space-y-2.5 sm:space-y-3.5 flex flex-col justify-between h-full">
                        {/* Header */}
                        <div className="flex items-start justify-between border-b border-slate-200/90 pb-2 sm:pb-2.5">
                          <div>
                            <p className="mockup-label text-[8px] sm:text-[9.5px] font-bold uppercase tracking-wider" style={{ color: "#64748b" }}>Evaluation & Insights</p>
                            <h2 className="mockup-title mb-0.5 text-xs sm:text-base font-extrabold tracking-tight" style={{ color: "#324158" }}>Assessment Results</h2>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#324158] px-2 py-1 text-[7.5px] sm:text-[8.5px] font-bold text-white shadow-xs">
                            Export Excel
                          </span>
                        </div>

                        {/* Metric Cards */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2">
                          {[
                            { label: "Passing Rate", value: "84%" },
                            { label: "Average Score", value: "78.4%" },
                            { label: "Highest Score", value: "99.2%" },
                            { label: "Evaluations", value: "14,280" },
                          ].map((stat) => (
                            <div key={stat.label} className="rounded-lg border border-slate-200 bg-white p-2 sm:p-2.5 shadow-2xs h-[46px] sm:h-[52px] flex flex-col justify-center">
                              <p className="mockup-label text-[7.5px] sm:text-[8.5px] font-semibold leading-tight truncate" style={{ color: "#64748b" }}>{stat.label}</p>
                              <p className="mockup-value mt-0.5 text-xs sm:text-base font-black leading-none" style={{ color: "#324158" }}>{stat.value}</p>
                            </div>
                          ))}
                        </div>

                        {/* 2-Col Grid - Identical height */}
                        <div className="grid grid-cols-1 sm:grid-cols-[1.38fr_0.92fr] gap-2 sm:gap-3">
                          {/* Left: Score Distribution */}
                          <div className="rounded-lg border border-slate-200 bg-white p-2.5 sm:p-3 shadow-2xs h-[148px] sm:h-[158px] flex flex-col justify-between">
                            <div className="mb-1 flex items-center justify-between text-[8.5px] sm:text-[10px] font-extrabold" style={{ color: "#324158" }}>
                              <span className="mockup-title" style={{ color: "#324158" }}>Batch Performance</span>
                              <span className="mockup-label text-[7px] sm:text-[8px] font-semibold" style={{ color: "#64748b" }}>Avg Marks</span>
                            </div>
                            <div className="space-y-1.5">
                              {[
                                { exam: "JEE Mock 08", avg: "218/300", pct: 72 },
                                { exam: "NEET Biology", avg: "152/180", pct: 84 },
                                { exam: "MHT-CET Drill", avg: "82/100", pct: 82 },
                              ].map((row) => (
                                <div key={row.exam} className="space-y-0.5">
                                  <div className="flex justify-between text-[7px] sm:text-[8px] font-bold">
                                    <span className="mockup-title" style={{ color: "#324158" }}>{row.exam}</span>
                                    <span className="mockup-label" style={{ color: "#64748b" }}>{row.avg} ({row.pct}%)</span>
                                  </div>
                                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                                    <div className="h-full rounded-full bg-[#324158]" style={{ width: `${row.pct}%` }} />
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* Right: Passing Gauge */}
                          <div className="rounded-lg border border-slate-200 bg-white p-2.5 sm:p-3 shadow-2xs h-[148px] sm:h-[158px] flex flex-col justify-between">
                            <div className="flex items-center justify-between text-[8.5px] sm:text-[10px] font-extrabold" style={{ color: "#324158" }}>
                              <span className="mockup-title" style={{ color: "#324158" }}>Pass / Review Ratio</span>
                              <span className="mockup-label text-[7px] sm:text-[8px] font-semibold" style={{ color: "#64748b" }}>Monthly</span>
                            </div>
                            <div className="my-1 flex items-center justify-center">
                              <div className="relative flex h-14 w-14 sm:h-18 sm:w-18 items-center justify-center">
                                <svg className="h-full w-full -rotate-90" viewBox="0 0 36 36">
                                  <path className="text-slate-100" strokeWidth="3.5" stroke="currentColor" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                                  <path className="text-[#324158]" strokeDasharray="84, 100" strokeWidth="3.5" strokeLinecap="round" stroke="currentColor" fill="none" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                                </svg>
                                <div className="absolute inset-0 flex flex-col items-center justify-center">
                                  <span className="mockup-value text-xs sm:text-base font-black leading-none" style={{ color: "#324158" }}>84%</span>
                                  <span className="text-[6.5px] sm:text-[7.5px] font-bold mt-0.5" style={{ color: "#324158" }}>Passed</span>
                                </div>
                              </div>
                            </div>
                            <p className="mockup-label border-t border-slate-100 pt-1 text-center text-[7px] sm:text-[8px] font-semibold" style={{ color: "#475569" }}>
                              <span className="inline-block h-1.5 w-1.5 rounded-full mr-1 align-middle" style={{ backgroundColor: "#324158" }} />
                              1,547 Passed &nbsp;·&nbsp; 295 Review
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Floating Badges Bottom */}
              <div className="hero-floating-badge absolute -bottom-1.5 left-1 sm:-bottom-3 sm:-left-3 z-20 flex items-center gap-1.5 sm:gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 sm:px-4 sm:py-3 shadow-[0_12px_30px_rgba(15,23,42,0.18)] scale-[0.84] xs:scale-90 sm:scale-100 origin-bottom-left text-[#324158]">
                <span className="flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded-md bg-[#eaf0f8] text-[#324158] text-xs font-bold border border-[#cbd5e1]">⚙</span>
                <div>
                  <span className="font-bold text-[9px] sm:text-[10px]" style={{ color: "#324158" }}>Face Detection Active</span>
                  <small className="block font-semibold text-[7px] sm:text-[8px]" style={{ color: "#64748b" }}>Session monitored <span className="font-bold" style={{ color: "#324158" }}>●</span></small>
                </div>
              </div>

              <div className="hero-floating-badge absolute -bottom-1.5 right-1 sm:-bottom-3 sm:-right-1 z-20 hidden xs:flex items-center gap-1.5 sm:gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 sm:px-4 sm:py-3 shadow-[0_12px_30px_rgba(15,23,42,0.18)] scale-[0.84] xs:scale-90 sm:scale-100 origin-bottom-right text-[#324158]">
                <span className="flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded-md bg-[#eaf0f8] text-[#324158] text-xs font-bold border border-[#cbd5e1]">▥</span>
                <div>
                  <span className="font-bold text-[9px] sm:text-[10px]" style={{ color: "#324158" }}>Exam Results Available</span>
                  <small className="block font-semibold text-[7px] sm:text-[8px]" style={{ color: "#64748b" }}>152 submissions</small>
                </div>
              </div>
            </ScrollReveal>
          </div>
        </div>
        <style jsx>{`
          @keyframes heroTextReveal {
            from {
              opacity: 0;
              transform: translateY(14px);
            }
            to {
              opacity: 1;
              transform: translateY(0);
            }
          }

          .hero-title,
          .hero-tagline {
            animation: heroTextReveal 700ms cubic-bezier(0.22, 1, 0.36, 1) both;
          }

          .hero-tagline {
            animation-delay: 140ms;
          }

          .feature-track {
            animation: featureTrackRun 28s ease-in-out infinite alternate;
            will-change: transform;
          }

          .feature-track:hover {
            animation-play-state: paused;
          }

          .feature-card:hover {
            position: relative;
            z-index: 1;
            transform: scale(1.04);
          }

          @keyframes featureTrackRun {
            from {
              transform: translateX(-38%);
            }
            to {
              transform: translateX(0);
            }
          }

          @media (prefers-reduced-motion: reduce) {
            .hero-title,
            .hero-tagline {
              animation: none;
            }

            .scroll-reveal {
              opacity: 1 !important;
              transform: none !important;
              transition: none !important;
            }

            .feature-track {
              animation: none;
            }
          }
        `}</style>
      </section>

      {/* ─── 2B. Who It's For Section ─── */}
      <section id="who-its-for" className="scroll-mt-24 relative overflow-hidden border-b border-[#e7ebef] bg-[#f5f7fa] py-16 sm:py-20 lg:py-24">
        <div className="relative mx-auto max-w-[1115px] px-5 sm:px-8">
          <ScrollReveal direction="up" className="max-w-[740px] text-left">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#64748b]">
              WHO IT&apos;S FOR
            </span>
            <h2 className="mt-3.5 text-[26px] font-bold leading-[1.16] tracking-[-0.03em] text-[#324158] sm:text-[36px] lg:text-[40px]">
              Everything You Need to Manage Your
              <br className="hidden sm:block" />{" "}
              Examinations.
            </h2>
            <p className="mt-4 max-w-[620px] text-[14px] sm:text-[15px] leading-[1.65] text-[#64748b]">
              From creating question papers to conducting examinations and analysing results, Testro Lab brings the complete examination workflow into one platform.
            </p>
          </ScrollReveal>

          <div className="mt-10 sm:mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-5">
            {[
              {
                icon: GraduationCap,
                title: "Coaching Institutes",
                description:
                  "Manage practice tests, mock examinations, entrance preparation and candidate performance.",
              },
              {
                icon: School,
                title: "Schools",
                description:
                  "Conduct regular tests, academic assessments and structured evaluations.",
              },
              {
                icon: Building2,
                title: "Colleges & Universities",
                description:
                  "Manage internal assessments, technical tests, coding assessments and entrance examinations.",
              },
              {
                icon: Briefcase,
                title: "Training & Recruitment",
                description:
                  "Conduct aptitude tests, skill assessments and candidate evaluations.",
              },
            ].map((item, index) => {
              const CardIcon = item.icon
              return (
                <ScrollReveal key={item.title} direction="up" delay={index * 70} className="h-full">
                  <article className="flex h-full flex-col rounded-xl sm:rounded-2xl border border-[#e5eaf0] bg-white p-6 sm:p-7 shadow-[0_8px_24px_rgba(30,41,59,0.05)] transition-all duration-300 hover:-translate-y-1 hover:border-[#cbd5e1] hover:shadow-[0_14px_30px_rgba(30,41,59,0.09)]">
                    <div className="text-[#475569]">
                      <CardIcon className="h-[18px] w-[18px] stroke-[1.75]" />
                    </div>
                    <h3 className="mt-5 text-[15px] sm:text-[16px] font-bold tracking-[-0.015em] text-[#1e293b]">
                      {item.title}
                    </h3>
                    <p className="mt-2.5 text-[13px] leading-[1.6] text-[#64748b]">
                      {item.description}
                    </p>
                  </article>
                </ScrollReveal>
              )
            })}
          </div>
        </div>
      </section>

      {/* ─── 2C. Platform Features Lifecycle Tabs Section ─── */}
      <section id="platform" className="scroll-mt-24 relative overflow-hidden border-b border-[#e7ebef] bg-white py-16 sm:py-20 lg:py-24">
        <div className="relative mx-auto max-w-[1115px] px-5 sm:px-8">
          <ScrollReveal direction="up" className="max-w-[700px] text-left">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#64748b]">
              PLATFORM
            </span>
            <h2 className="mt-3.5 text-[26px] font-bold leading-[1.16] tracking-[-0.03em] text-[#324158] sm:text-[36px] lg:text-[40px]">
              Powerful Features. One Integrated
              <br className="hidden sm:block" />{" "}
              Platform.
            </h2>
            <p className="mt-4 text-[14px] sm:text-[15px] leading-[1.65] text-[#64748b]">
              Every stage of the examination lifecycle, built into one product.
            </p>
          </ScrollReveal>

          {/* Horizontal Tab Bar */}
          <div className="mt-9 sm:mt-10 border-b border-[#e5eaf0]">
            <div className="flex items-center gap-6 sm:gap-9 overflow-x-auto scrollbar-none [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
              {PLATFORM_TABS.map((tab, index) => {
                const isActive = activePlatformTab === index
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActivePlatformTab(index)
                      setPlatformWindowFilter("All")
                    }}
                    className={`shrink-0 whitespace-nowrap border-b-2 pb-3.5 text-[13px] transition-colors cursor-pointer ${
                      isActive
                        ? "border-[#324158] font-semibold text-[#324158]"
                        : "border-transparent font-medium text-[#64748b] hover:text-[#324158]"
                    }`}
                  >
                    {tab.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Selected Tab Split View */}
          {(() => {
            const currentTab = PLATFORM_TABS[activePlatformTab] || PLATFORM_TABS[0]

            const visibleExamRows =
              platformWindowFilter === "All"
                ? PLATFORM_EXAM_ROWS
                : PLATFORM_EXAM_ROWS.filter((r) => r.status.toLowerCase() === platformWindowFilter.toLowerCase())

            const visibleCandidates = PLATFORM_CANDIDATES.filter((c) => {
              const q = candidatePreviewSearch.trim().toLowerCase()
              const matchesSearch =
                !q || c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q)
              const matchesStatus =
                candidatePreviewStatus === "All" || c.status === candidatePreviewStatus
              return matchesSearch && matchesStatus
            })

            return (
              <div className="mt-10 sm:mt-12 grid grid-cols-1 items-center gap-8 lg:grid-cols-[0.95fr_1.05fr] lg:gap-12">
                {/* Left Copy & Bullet Points — fixed min-height keeps position steady across 4 & 5 bullet tabs */}
                <div className="flex flex-col justify-center lg:min-h-[388px]">
                  <div key={`left-${currentTab.id}`} className="platform-tab-fade space-y-5">
                    <h3 className="text-[19px] sm:text-[22px] font-bold tracking-[-0.02em] text-[#324158]">
                      {currentTab.heading}
                    </h3>
                    <ul className="space-y-3.5">
                      {currentTab.bullets.map((bullet) => (
                        <li key={bullet} className="flex items-start gap-3 text-[13.5px] sm:text-[14px] text-[#475569]">
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#475569] stroke-[2]" />
                          <span>{bullet}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Right Preview Column — locked uniform frame across all 6 tabs */}
                <div className="flex w-full min-h-[340px] sm:h-[388px] flex-col overflow-hidden rounded-2xl border border-[#e2e8f0] bg-white shadow-[0_18px_45px_rgba(30,41,59,0.08)]">
                  {/* Window Top Bar */}
                  <div className="shrink-0 flex items-center gap-4 border-b border-[#edf1f5] bg-[#f8fafc] px-4 sm:px-5 py-3">
                    <div className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#dce3eb]" />
                      <span className="h-2.5 w-2.5 rounded-full bg-[#dce3eb]" />
                      <span className="h-2.5 w-2.5 rounded-full bg-[#dce3eb]" />
                    </div>
                    <span className="text-[11px] font-medium text-[#64748b]">
                      {currentTab.id === "exam-management"
                        ? "Exams"
                        : currentTab.id === "ai-generation"
                        ? "AI Question Generator"
                        : currentTab.id === "question-formats"
                        ? "Question Formats"
                        : currentTab.id === "candidate-management"
                        ? "Candidates"
                        : currentTab.id === "scheduling-settings"
                        ? "Exam Settings"
                        : "Results · JEE Mock Test 08"}
                    </span>
                  </div>

                  {/* Inner Animated Content Area */}
                  <div key={`right-${currentTab.id}`} className="platform-tab-fade flex flex-1 flex-col min-h-0">
                    {/* 1. Exam Management Window */}
                    {currentTab.id === "exam-management" && (
                      <div className="flex flex-1 flex-col justify-between p-5 sm:p-6">
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                          {["All", "Draft", "Published", "Scheduled", "Completed"].map((filterLabel) => {
                            const isFilterActive = platformWindowFilter === filterLabel
                            return (
                              <button
                                key={filterLabel}
                                type="button"
                                onClick={() => setPlatformWindowFilter(filterLabel)}
                                className={`rounded-full px-3 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                                  isFilterActive
                                    ? "bg-[#324158] text-white"
                                    : "bg-[#f1f5f9] text-[#475569] hover:bg-[#e2e8f0]"
                                }`}
                              >
                                {filterLabel}
                              </button>
                            )
                          })}
                        </div>

                        <div className="flex flex-1 flex-col justify-center divide-y divide-[#edf1f5] py-2">
                          {(visibleExamRows.length > 0 ? visibleExamRows : PLATFORM_EXAM_ROWS).map((row) => (
                            <div key={row.title} className="flex items-center justify-between gap-3 py-4 first:pt-2 last:pb-2">
                              <div className="min-w-0">
                                <p className="text-[13.5px] font-semibold text-[#324158] truncate">{row.title}</p>
                                <p className="mt-0.5 text-[11px] text-[#64748b] truncate">{row.meta}</p>
                              </div>
                              <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${row.pillClass}`}>
                                {row.status}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 2. AI Question Generation Window */}
                    {currentTab.id === "ai-generation" && (
                      <div className="flex flex-1 flex-col justify-between gap-2.5 p-4 sm:p-5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div className="rounded-xl border border-[#e2e8f0] bg-white px-3.5 py-2.5">
                            <p className="text-[10.5px] text-[#64748b]">Topic</p>
                            <p className="mt-0.5 text-[12.5px] font-semibold text-[#324158]">Laws of Motion</p>
                          </div>
                          <div className="rounded-xl border border-[#e2e8f0] bg-white px-3.5 py-2.5">
                            <p className="text-[10.5px] text-[#64748b]">Format</p>
                            <p className="mt-0.5 text-[12.5px] font-semibold text-[#324158]">MCQ – Single Correct</p>
                          </div>
                        </div>

                        <div className="rounded-xl border border-dashed border-[#cbd5e1] bg-white px-3.5 py-2 text-[11px] text-[#64748b]">
                          Reference: chapter-5-notes.pdf
                        </div>

                        <div className="flex flex-1 flex-col justify-between rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-3.5 sm:p-4">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#475569]">
                            <Sparkles className="h-3.5 w-3.5 text-[#475569]" />
                            <span>
                              {aiPreviewApproved ? "Approved · Added to question bank" : "Generated · Ready to review"}
                            </span>
                          </div>

                          <p className="my-1.5 text-[12.5px] font-medium text-[#324158]">
                            A body of mass 2 kg is acted upon by a force of 10 N. Its acceleration is:
                          </p>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {[
                              { key: "A", label: "A. 2 m/s²" },
                              { key: "B", label: "B. 5 m/s²" },
                              { key: "C", label: "C. 10 m/s²" },
                              { key: "D", label: "D. 20 m/s²" },
                            ].map((opt) => {
                              const isSelected = aiPreviewOption === opt.key
                              return (
                                <button
                                  key={opt.key}
                                  type="button"
                                  onClick={() => setAiPreviewOption(opt.key)}
                                  className={`rounded-lg border px-3 py-1.5 text-left text-[11.5px] transition-all cursor-pointer ${
                                    isSelected
                                      ? "border-[#324158] bg-white font-semibold text-[#324158] ring-1 ring-[#324158]/20"
                                      : "border-[#e2e8f0] bg-white text-[#475569] hover:border-[#cbd5e1]"
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              )
                            })}
                          </div>

                          <div className="flex items-center gap-2 pt-2">
                            <button
                              type="button"
                              onClick={() => setAiPreviewApproved((prev) => !prev)}
                              className="rounded-lg bg-[#324158] px-3.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#243246] cursor-pointer"
                            >
                              {aiPreviewApproved ? "Approved" : "Approve"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setAiPreviewApproved(false)}
                              className="rounded-lg border border-[#e2e8f0] bg-white px-3 py-1.5 text-[11px] font-medium text-[#475569] transition-colors hover:bg-[#f8fafc] cursor-pointer"
                            >
                              Edit
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* 3. Question Formats Window */}
                    {currentTab.id === "question-formats" && (
                      <div className="flex flex-1 flex-col justify-center p-5 sm:p-6">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {PLATFORM_FORMAT_CARDS.map((fmt) => (
                            <div
                              key={fmt.num}
                              className="flex items-center gap-3 rounded-xl border border-[#e2e8f0] bg-[#f8fafc]/60 px-4 py-3.5 transition-all hover:border-[#cbd5e1] hover:bg-white hover:shadow-[0_4px_14px_rgba(30,41,59,0.05)]"
                            >
                              <span className="font-mono text-[10.5px] font-medium text-[#94a3b8]">
                                {fmt.num}
                              </span>
                              <span className="text-[12.5px] font-medium text-[#324158]">
                                {fmt.label}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 4. Candidate Management Window */}
                    {currentTab.id === "candidate-management" && (
                      <div className="flex flex-1 flex-col justify-between p-5 sm:p-6">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={candidatePreviewSearch}
                            onChange={(e) => setCandidatePreviewSearch(e.target.value)}
                            placeholder="Search candidates..."
                            className="min-w-0 flex-1 rounded-xl border border-[#e2e8f0] bg-white px-3.5 py-2 text-base sm:text-[11.5px] text-[#324158] placeholder:text-[#94a3b8] focus:border-[#324158] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setCandidatePreviewStatus((prev) =>
                                prev === "All" ? "Active" : prev === "Active" ? "Inactive" : "All"
                              )
                            }
                            className={`shrink-0 rounded-xl border px-3.5 py-2 text-[11.5px] font-medium transition-colors cursor-pointer ${
                              candidatePreviewStatus === "All"
                                ? "border-[#e2e8f0] bg-white text-[#475569] hover:bg-[#f8fafc]"
                                : "border-[#324158] bg-[#324158] text-white"
                            }`}
                          >
                            {candidatePreviewStatus === "All" ? "Filter" : candidatePreviewStatus}
                          </button>
                        </div>

                        <div className="flex flex-1 flex-col justify-center divide-y divide-[#edf1f5] py-2">
                          {visibleCandidates.length === 0 ? (
                            <p className="py-6 text-center text-xs text-[#64748b]">
                              No matching candidates found.
                            </p>
                          ) : (
                            visibleCandidates.map((cand) => (
                              <div key={cand.email} className="flex items-center justify-between gap-3 py-3.5 first:pt-2 last:pb-2">
                                <div className="flex items-center gap-3 min-w-0">
                                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#eef2f6] text-[10.5px] font-bold text-[#475569]">
                                    {cand.initials}
                                  </span>
                                  <div className="min-w-0">
                                    <p className="text-[13px] font-semibold text-[#324158] truncate">{cand.name}</p>
                                    <p className="text-[11px] text-[#64748b] truncate">{cand.email}</p>
                                  </div>
                                </div>
                                <span
                                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${
                                    cand.status === "Active"
                                      ? "bg-[#dcfce7] text-[#15803d]"
                                      : "bg-[#f1f5f9] text-[#64748b]"
                                  }`}
                                >
                                  {cand.status}
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    )}

                    {/* 5. Scheduling & Settings Window */}
                    {currentTab.id === "scheduling-settings" && (
                      <div className="flex flex-1 flex-col justify-between gap-3.5 p-5 sm:p-6">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {[
                            { label: "Start", value: "24 Nov 2026 · 10:00" },
                            { label: "End", value: "24 Nov 2026 · 13:00" },
                            { label: "Duration", value: "180 minutes" },
                            { label: "Negative marking", value: "-1 per wrong" },
                          ].map((field) => (
                            <div key={field.label} className="rounded-xl border border-[#e2e8f0] bg-white px-3.5 py-2.5">
                              <p className="text-[10.5px] text-[#64748b]">{field.label}</p>
                              <p className="mt-0.5 text-[12.5px] font-semibold text-[#324158]">{field.value}</p>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-1 flex-col justify-evenly rounded-xl border border-[#e2e8f0] bg-white divide-y divide-[#edf1f5]">
                          {[
                            { key: "faceDetection" as const, label: "Face detection" },
                            { key: "tabSwitch" as const, label: "Tab-switch detection" },
                            { key: "fullscreen" as const, label: "Fullscreen enforcement" },
                          ].map((item) => {
                            const isOn = settingToggles[item.key]
                            return (
                              <div key={item.key} className="flex items-center justify-between px-4 py-3">
                                <span className="text-[12.5px] font-medium text-[#324158]">{item.label}</span>
                                <button
                                  type="button"
                                  aria-pressed={isOn}
                                  onClick={() =>
                                    setSettingToggles((prev) => ({
                                      ...prev,
                                      [item.key]: !prev[item.key],
                                    }))
                                  }
                                  className={`flex h-5 w-9 items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                                    isOn ? "bg-[#324158] justify-end" : "bg-[#cbd5e1] justify-start"
                                  }`}
                                >
                                  <span className="h-4 w-4 rounded-full bg-white shadow-2xs" />
                                </button>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )}

                    {/* 6. Results & Analytics Window */}
                    {currentTab.id === "results-analytics" && (
                      <div className="flex flex-1 flex-col justify-between p-5 sm:p-6">
                        <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                          {[
                            { label: "Correct", value: "52" },
                            { label: "Incorrect", value: "14" },
                            { label: "Skipped", value: "9" },
                          ].map((stat) => (
                            <div key={stat.label} className="rounded-xl border border-[#e2e8f0] bg-white p-3.5 sm:p-4">
                              <p className="text-[10.5px] text-[#64748b]">{stat.label}</p>
                              <p className="mt-1.5 text-xl sm:text-[24px] font-bold leading-none text-[#324158]">
                                {stat.value}
                              </p>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-1 flex-col justify-center space-y-4 py-2">
                          {[
                            { subject: "Physics", pct: 78 },
                            { subject: "Chemistry", pct: 64 },
                            { subject: "Mathematics", pct: 71 },
                          ].map((bar) => (
                            <div key={bar.subject} className="space-y-1.5">
                              <div className="flex items-center justify-between text-[12px]">
                                <span className="font-medium text-[#324158]">{bar.subject}</span>
                                <span className="font-semibold text-[#64748b] tabular-nums">{bar.pct}%</span>
                              </div>
                              <div className="h-2 w-full overflow-hidden rounded-full bg-[#eef2f6]">
                                <div
                                  className="h-full rounded-full bg-[#324158] transition-all duration-500"
                                  style={{ width: `${bar.pct}%` }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )
          })()}
        </div>
      </section>

      {/* Question types and assessment blueprint */}
      <section className="bg-white py-14 sm:py-16 lg:py-20">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <div className="mx-auto max-w-[680px] text-center">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#718096] sm:text-[11px]">
              Question Types &amp; Advanced Assessment
            </p>
            <h2 className="mt-3 text-[29px] font-bold leading-[1.12] tracking-[-0.035em] text-[#182b43] sm:text-[36px]">
              Ten Question Types. One Flexible
              <br className="hidden sm:block" /> Blueprint.
            </h2>
            <p className="mx-auto mt-3 max-w-[650px] text-[14px] leading-relaxed text-[#718096] sm:text-[15px]">
              Mix formats in a single paper and control marks, negative marking and evaluation for every section.
            </p>
          </div>

          <div className="mt-10 grid items-start gap-8 lg:mt-12 lg:grid-cols-[1.05fr_1fr] lg:gap-10">
            <div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {[
                  "MCQ - Single Correct",
                  "MCQ - Multiple Correct",
                  "Assertion & Reason",
                  "True / False",
                  "Fill in the Blanks",
                  "Short Answer",
                  "Long Answer / Descriptive",
                  "Case Study / Passage-based",
                  "Diagram / Visual Questions",
                  "Coding / Programming",
                ].map((type, index) => (
                  <div
                    key={type}
                    className="flex min-h-9 items-center gap-2.5 rounded-xl border border-[#dfe5ec] px-3 py-2"
                  >
                    <span className="text-[10px] font-medium tabular-nums text-[#8391a3]">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className="text-[12px] font-medium text-[#324158]">{type}</span>
                  </div>
                ))}
              </div>

              <div className="mt-6 grid grid-cols-1 gap-x-5 gap-y-3 sm:grid-cols-2">
                {[
                  { icon: Sparkles, label: "AI-powered Question Generation" },
                  { icon: CheckCircle2, label: "Automatic Evaluation (where supported)" },
                  { icon: ListChecks, label: "Custom Marks Allocation" },
                  { icon: Scale, label: "Negative Marking Configuration" },
                  { icon: SlidersHorizontal, label: "Subject-wise Question Configuration" },
                  { icon: LayoutGrid, label: "Flexible Examination Blueprint" },
                ].map(({ icon: Icon, label }) => (
                  <div key={label} className="flex items-center gap-2.5 text-[12px] text-[#324158]">
                    <Icon className="h-4 w-4 shrink-0 text-[#64748b]" />
                    <span>{label}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="overflow-hidden rounded-[14px] border border-[#e1e6ec] bg-white shadow-[0_12px_30px_rgba(47,64,87,0.08)]">
              <div className="flex h-[39px] items-center gap-2 border-b border-[#e8edf2] bg-[#f5f7f9] px-4">
                <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
                <span className="ml-3 text-[11px] text-[#64748b]">
                  Exam Blueprint · Class 12 Board Prep
                </span>
              </div>

              <div className="overflow-x-auto px-4 pt-3">
                <div className="min-w-[490px] text-[10px] text-[#64748b]">
                  <div className="grid grid-cols-[48px_minmax(130px,1fr)_38px_80px_72px] items-center border-b border-[#e8edf2] px-1 pb-2 font-medium">
                    <span>Section</span>
                    <span>Type</span>
                    <span>Qty</span>
                    <span>Marks</span>
                    <span>Eval</span>
                  </div>
                  {[
                    { section: "A", type: "MCQ - Single", qty: "20", marks: "+1 / -0.25", eval: "Auto", automatic: true },
                    { section: "B", type: "Assertion & Reason", qty: "5", marks: "+2 / -0.5", eval: "Auto", automatic: true },
                    { section: "C", type: "Short Answer", qty: "6", marks: "3", eval: "Review", automatic: false },
                    { section: "D", type: "Case Study", qty: "2", marks: "4", eval: "Review", automatic: false },
                    { section: "E", type: "Long Answer", qty: "3", marks: "5", eval: "Review", automatic: false },
                  ].map((row) => (
                    <div
                      key={row.section}
                      className="grid min-h-[29px] grid-cols-[48px_minmax(130px,1fr)_38px_80px_72px] items-center border-b border-[#e8edf2] px-1 text-[#324158]"
                    >
                      <span>{row.section}</span>
                      <span>{row.type}</span>
                      <span>{row.qty}</span>
                      <span>{row.marks}</span>
                      <span>
                        <span
                          className={`rounded-full px-2 py-1 text-[9px] ${
                            row.automatic ? "bg-[#eaf5ef] text-[#478466]" : "bg-[#f0f3f6] text-[#64748b]"
                          }`}
                        >
                          {row.eval}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mx-4 mt-3 flex items-center justify-between rounded-lg bg-[#f4f6f8] px-2.5 py-2">
                <span className="flex items-center gap-1.5 text-[10px] font-medium text-[#324158]">
                  <Sparkles className="h-3.5 w-3.5" />
                  Fill Section C with AI
                </span>
                <span className="rounded-full border border-[#e1e6ec] bg-white px-2.5 py-1 text-[10px] font-medium text-[#324158]">
                  Generate
                </span>
              </div>

              <div className="flex items-center justify-between px-4 py-3 text-[10px] text-[#718096]">
                <span>36 questions · 70 marks</span>
                <span>Negative marking: ON</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-[#f5f7fa] py-16 sm:py-20 lg:py-24">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <div className="mx-auto max-w-[760px] text-center">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#718096] sm:text-[11px]">
              How It Works
            </p>
            <h2 className="mt-3 text-[29px] font-bold leading-[1.12] tracking-[-0.035em] text-[#182b43] sm:text-[36px]">
              From Exam Creation to Performance
              <br className="hidden sm:block" /> Analysis.
            </h2>
          </div>

          <div className="relative mt-10 sm:mt-12">
            <div
              aria-hidden="true"
              className="absolute bottom-4 left-4 top-4 w-px bg-[#dfe5ec] lg:bottom-auto lg:left-4 lg:right-4 lg:top-4 lg:h-px lg:w-auto"
            />
            <ol className="relative grid grid-cols-1 gap-y-6 lg:grid-cols-7 lg:gap-x-5 lg:gap-y-0">
              {[
                {
                  title: "Create Examination",
                  description: "Configure exam title, subjects, duration and instructions.",
                },
                {
                  title: "Build Question Paper",
                  description: "Add questions manually, use AI assistance or upload supported questions.",
                },
                {
                  title: "Configure Blueprint",
                  description: "Select question formats, quantity, marks and evaluation rules.",
                },
                {
                  title: "Schedule Examination",
                  description: "Set examination dates, duration and access settings.",
                },
                {
                  title: "Invite Candidates",
                  description: "Share the appropriate examination access link.",
                },
                {
                  title: "Conduct & Evaluate",
                  description: "Candidates attempt the exam; supported types are evaluated automatically.",
                },
                {
                  title: "Analyse Results",
                  description: "Review candidate performance, question-wise insights and reports.",
                },
              ].map((step, index) => (
                <li key={step.title} className="relative flex items-start gap-4 lg:block">
                  <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#64748b] bg-[#f5f7fa] text-[11px] font-medium tabular-nums text-[#324158] lg:mb-4">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <div className="pt-0.5 lg:pt-0">
                    <h3 className="text-[13px] font-semibold leading-snug text-[#182b43] sm:text-[14px]">
                      {step.title}
                    </h3>
                    <p className="mt-1.5 text-[12px] leading-[1.55] text-[#64748b] sm:text-[13px]">
                      {step.description}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section id="entrance-exams" className="scroll-mt-24 bg-white py-16 sm:py-20 lg:py-24">
        <div className="mx-auto grid max-w-[1240px] items-start gap-8 px-5 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:gap-10">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#718096] sm:text-[11px]">
              Entrance Exam Studio
            </p>
            <h2 className="mt-3 max-w-[590px] text-[29px] font-bold leading-[1.12] tracking-[-0.035em] text-[#182b43] sm:text-[36px]">
              Designed for Competitive &amp;
              <br className="hidden sm:block" /> Entrance Exam Preparation.
            </h2>
            <p className="mt-3 max-w-[620px] text-[14px] leading-relaxed text-[#718096] sm:text-[15px]">
              Category-based workflows with class, subject and chapter-wise configuration, question quantity, marks and custom blueprints.
            </p>

            <div className="mt-5 flex flex-wrap gap-2">
              {["JEE", "MHT-CET", "NEET", "UPSC", "MPSC", "CAT", "Banking", "SSC"].map((exam) => (
                <span
                  key={exam}
                  className="rounded-full bg-[#324158] px-3 py-1 text-[10px] font-semibold text-white"
                >
                  {exam}
                </span>
              ))}
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[#52647a] sm:text-[13px]">
              <span>Select Category</span>
              <span aria-hidden="true" className="text-[#8290a1]">→</span>
              <span>Select Exam</span>
              <span aria-hidden="true" className="text-[#8290a1]">→</span>
              <span>Configure Blueprint</span>
              <span aria-hidden="true" className="text-[#8290a1]">→</span>
              <span>Create Examination</span>
            </div>

            <div className="mt-7 grid grid-cols-1 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {[
                "Engineering Entrance",
                "Medical & Health Entrance",
                "Management Entrance",
                "Law Entrance",
                "Defence Exams",
                "Banking & Financial",
                "UPSC & Civil Services",
                "MPSC & State PSC",
                "SSC & Central Govt.",
                "Teaching & Eligibility",
                "Scholarship Exams",
                "Other Competitive Exams",
              ].map((category) => (
                <div
                  key={category}
                  className="border-l border-[#d9e0e8] pl-2.5 text-[12px] leading-relaxed text-[#64748b]"
                >
                  {category}
                </div>
              ))}
            </div>

            <p className="mt-6 max-w-[620px] text-[11px] leading-relaxed text-[#64748b] sm:text-[12px]">
              The Other Exams section covers a broad range of competitive categories, with manual exam entry when an exam isn&apos;t listed.
            </p>
          </div>

          <div className="overflow-hidden rounded-[14px] border border-[#e1e6ec] bg-white shadow-[0_12px_30px_rgba(47,64,87,0.08)]">
            <div className="flex h-[39px] items-center gap-2 border-b border-[#e8edf2] bg-[#f5f7f9] px-4">
              <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
              <span className="ml-3 text-[11px] text-[#64748b]">Entrance Exam Studio</span>
            </div>

            <div className="p-4">
              <div className="flex flex-wrap gap-1.5">
                {["1. Category", "2. Exam", "3. Blueprint", "4. Create"].map((step, index) => (
                  <span
                    key={step}
                    className={`rounded-full px-2.5 py-1 text-[9px] font-medium ${
                      index < 3 ? "bg-[#324158] text-white" : "bg-[#f0f3f6] text-[#8a97a7]"
                    }`}
                  >
                    {step}
                  </span>
                ))}
              </div>

              <div className="mt-3 flex gap-2">
                {["JEE", "MHT-CET", "NEET"].map((exam, index) => (
                  <span
                    key={exam}
                    className={`rounded-xl border px-3 py-1.5 text-[10px] ${
                      index === 0
                        ? "border-[#64748b] bg-[#f8fafc] font-medium text-[#324158]"
                        : "border-[#e1e6ec] text-[#324158]"
                    }`}
                  >
                    {exam}
                  </span>
                ))}
              </div>

              <p className="mt-3 text-[10px] text-[#64748b]">
                Class 12 · Physics, Chemistry, Mathematics
              </p>

              <div className="mt-3 text-[10px]">
                <div className="grid grid-cols-[minmax(0,1fr)_56px_112px] border-b border-[#e8edf2] px-1 pb-2 font-medium text-[#718096]">
                  <span>Chapter</span>
                  <span>Qty</span>
                  <span>Marks</span>
                </div>
                {[
                  { chapter: "Electrostatics", quantity: "8" },
                  { chapter: "Chemical Kinetics", quantity: "6" },
                  { chapter: "Integrals", quantity: "10" },
                  { chapter: "Modern Physics", quantity: "6" },
                ].map((row) => (
                  <div
                    key={row.chapter}
                    className="grid min-h-[30px] grid-cols-[minmax(0,1fr)_56px_112px] items-center border-b border-[#e8edf2] px-1 text-[#324158]"
                  >
                    <span>{row.chapter}</span>
                    <span>{row.quantity}</span>
                    <span>+4 / -1</span>
                  </div>
                ))}
              </div>

              <div className="mt-3 flex items-center justify-between gap-3 text-[10px]">
                <span className="text-[#718096]">30 questions · 120 marks</span>
                <span className="rounded-full bg-[#324158] px-3 py-1.5 font-semibold text-white">
                  Create Examination
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-[#303e53] py-16 text-white sm:py-20 lg:py-24">
        <div className="mx-auto grid max-w-[1240px] items-start gap-8 px-5 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:gap-10">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#c2ccd8] sm:text-[11px]">
              Other Exams
            </p>
            <h2 className="mt-3 max-w-[590px] text-[29px] font-bold leading-[1.12] tracking-[-0.035em] text-white sm:text-[36px]">
              Not Just Exams. Create Any
              <br className="hidden sm:block" /> Examination You Can
              <br className="hidden sm:block" /> Imagine.
            </h2>
            <p className="mt-3 max-w-[620px] text-[14px] leading-relaxed text-[#d0d8e2] sm:text-[15px]">
              Create and manage examinations across competitive, government, professional, academic and institution-specific categories.
            </p>

            <ul className="mt-5 space-y-2.5">
              {[
                "Create examinations for virtually any exam category",
                "UPSC, MPSC, SSC, Banking, Defence, Law, Scholarship and other competitive exams",
                "Create custom examinations by entering the exam name manually",
                "Flexible question blueprint and subject-wise configuration",
                "Multiple question formats",
                "Customizable marks and negative marking",
              ].map((feature) => (
                <li key={feature} className="flex items-start gap-2.5 text-[12px] leading-relaxed text-[#edf1f5] sm:text-[13px]">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#edf1f5]" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>

            <div className="mt-7 rounded-[14px] border border-white/10 px-4 py-4">
              <p className="text-[12px] font-bold leading-relaxed text-white sm:text-[13px]">
                Built for Coaching Institutes, Educational Institutions and Government Examination Requirements.
              </p>
              <p className="mt-2 text-[11px] leading-relaxed text-[#d0d8e2] sm:text-[12px]">
                No predefined list to hold you back — configure each organization&apos;s examination exactly as it needs to run.
              </p>
            </div>
          </div>

          <div className="overflow-hidden rounded-[14px] border border-[#e1e6ec] bg-white text-[#324158] shadow-[0_12px_30px_rgba(15,23,42,0.16)]">
            <div className="flex h-[39px] items-center gap-2 border-b border-[#e8edf2] bg-[#f5f7f9] px-4">
              <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
              <span className="ml-3 text-[11px] text-[#64748b]">Other Exams · Create Examination</span>
            </div>

            <div className="p-4">
              <p className="text-[10px] text-[#64748b]">Category</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {["UPSC", "MPSC", "SSC", "Banking", "Defence", "Law", "Scholarship", "+ Custom"].map((category, index) => (
                  <span
                    key={category}
                    className={`rounded-full border px-2.5 py-1 text-[9px] ${
                      index === 7
                        ? "border-[#324158] bg-[#324158] font-semibold text-white"
                        : "border-[#e1e6ec] bg-white text-[#324158]"
                    }`}
                  >
                    {category}
                  </span>
                ))}
              </div>

              <div className="mt-3 rounded-xl border border-[#64748b] px-2.5 py-2">
                <p className="text-[9px] text-[#718096]">Exam name (entered manually)</p>
                <p className="mt-0.5 text-[10px] font-medium text-[#182b43]">
                  District Cooperative Bank Clerk Recruitment 2026
                </p>
              </div>

              <div className="mt-3 text-[9px] sm:text-[10px]">
                <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_34px_66px] border-b border-[#e8edf2] px-1 pb-2 font-medium text-[#718096]">
                  <span>Subject</span>
                  <span>Format</span>
                  <span>Qty</span>
                  <span>Marks</span>
                </div>
                {[
                  { subject: "Reasoning", format: "MCQ - Single", quantity: "30", marks: "+2 / -0.5" },
                  { subject: "Quantitative Aptitude", format: "MCQ - Single", quantity: "30", marks: "+2 / -0.5" },
                  { subject: "English Language", format: "Passage-based", quantity: "20", marks: "+1 / -0.25" },
                  { subject: "Banking Awareness", format: "True / False", quantity: "20", marks: "+1 / 0" },
                ].map((row) => (
                  <div
                    key={row.subject}
                    className="grid min-h-[30px] grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_34px_66px] items-center border-b border-[#e8edf2] px-1 text-[#324158]"
                  >
                    <span>{row.subject}</span>
                    <span>{row.format}</span>
                    <span>{row.quantity}</span>
                    <span>{row.marks}</span>
                  </div>
                ))}
              </div>

              <div className="mt-3 flex items-center justify-between gap-3 text-[10px]">
                <span className="text-[#718096]">100 questions · 160 marks · 120 min</span>
                <span className="shrink-0 rounded-full bg-[#324158] px-3 py-1.5 font-semibold text-white">
                  Create Examination
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-[#f5f7fa] py-16 sm:py-20 lg:py-24">
        <div className="mx-auto grid max-w-[1240px] items-center gap-8 px-5 sm:px-8 lg:grid-cols-[0.95fr_1.05fr] lg:gap-10">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#718096] sm:text-[11px]">
              Branding &amp; Customization
            </p>
            <h2 className="mt-3 max-w-[560px] text-[29px] font-bold leading-[1.12] tracking-[-0.035em] text-[#182b43] sm:text-[36px]">
              Make Your Examination Portal
              <br className="hidden sm:block" /> Truly Yours.
            </h2>
            <p className="mt-3 max-w-[570px] text-[14px] leading-relaxed text-[#718096] sm:text-[15px]">
              Your logo, your colours, your identity — across every screen your team and candidates see.
            </p>

            <div className="mt-7 space-y-4">
              {[
                {
                  icon: Upload,
                  title: "Custom Organization Logo",
                  description: "Upload your institute or organization's own logo.",
                },
                {
                  icon: Palette,
                  title: "Custom Brand Colours",
                  description: "Personalize the portal theme using your organization's brand colours.",
                },
                {
                  icon: IdCard,
                  title: "Personalized Portal Identity",
                  description: "Give your examination portal a consistent organizational identity.",
                },
                {
                  icon: Building2,
                  title: "Organization Profile Management",
                  description: "Manage your institute details and portal branding.",
                },
                {
                  icon: Laptop,
                  title: "Customized Examination Experience",
                  description: "Provide candidates with a portal experience that reflects your organization.",
                },
              ].map(({ icon: Icon, title, description }) => (
                <div key={title} className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#e1e6ec] bg-white text-[#52647a]">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="pt-0.5">
                    <h3 className="text-[13px] font-semibold text-[#182b43] sm:text-[14px]">{title}</h3>
                    <p className="mt-0.5 text-[12px] leading-relaxed text-[#718096] sm:text-[13px]">{description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="overflow-hidden rounded-[14px] border border-[#e1e6ec] bg-white shadow-[0_12px_30px_rgba(47,64,87,0.1)]">
              <div className="flex h-[38px] items-center gap-2 border-b border-[#e8edf2] bg-[#f5f7f9] px-4">
                <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
                <span className="ml-3 text-[10px] text-[#64748b] sm:text-[11px]">
                  testrolab.testrolab.com / portal
                </span>
              </div>

              <div className="grid grid-cols-[88px_minmax(0,1fr)] sm:grid-cols-[132px_minmax(0,1fr)]">
                <aside
                  className="min-h-[236px] px-2 py-3 text-white sm:px-3"
                  style={{ backgroundColor: brandingPreviewColor }}
                >
                  <div className="flex items-center gap-1.5 border-b border-white/15 pb-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/15 text-[8px] font-bold">
                      TL
                    </span>
                    <span className="text-[8px] font-semibold sm:text-[9px]">Testro Lab</span>
                  </div>
                  <div className="mt-3 space-y-1 text-[8px] sm:text-[9px]">
                    {["Dashboard", "Exams", "Questions", "Aspirants", "Results"].map((item, index) => (
                      <div
                        key={item}
                        className={`rounded px-1.5 py-1.5 ${index === 0 ? "font-semibold text-white" : "text-white/80"}`}
                        style={index === 0 ? { backgroundColor: "rgba(255,255,255,0.16)" } : undefined}
                      >
                        {item}
                      </div>
                    ))}
                  </div>
                </aside>

                <div className="min-w-0 bg-[#f7f8fa] p-2.5 sm:p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="truncate text-[10px] font-semibold text-[#182b43] sm:text-[12px]">
                      Welcome to Testro Lab
                    </h3>
                    <span
                      className="shrink-0 rounded-full px-2 py-1 text-[8px] font-semibold text-white sm:px-2.5 sm:text-[9px]"
                      style={{ backgroundColor: brandingPreviewColor }}
                    >
                      New Exam
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-1.5 sm:gap-2">
                    {[
                      { label: "Exams", value: "42" },
                      { label: "Aspirants", value: "318" },
                      { label: "Avg. Score", value: "71%" },
                    ].map((stat) => (
                      <div key={stat.label} className="rounded-xl border border-[#e1e6ec] bg-white px-2 py-2 sm:px-3">
                        <p className="text-[8px] text-[#718096] sm:text-[9px]">{stat.label}</p>
                        <p className="mt-0.5 text-[13px] font-bold text-[#324158] sm:text-[16px]">{stat.value}</p>
                      </div>
                    ))}
                  </div>

                  <div className="mt-3 rounded-xl border border-[#e1e6ec] bg-white p-2.5 sm:p-3">
                    <p className="mb-2 text-[9px] font-medium text-[#324158] sm:text-[10px]">
                      Candidate exam screen
                    </p>
                    <div
                      className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[8px] text-white sm:text-[9px]"
                      style={{ backgroundColor: brandingPreviewColor }}
                    >
                      <span className="truncate">Testro Lab · Mock Test 05</span>
                      <span className="shrink-0">01:24:10</span>
                    </div>
                    <div className="mt-2 grid grid-cols-10 gap-1">
                      {Array.from({ length: 10 }, (_, index) => (
                        <span
                          key={index + 1}
                          className={`flex h-5 items-center justify-center rounded text-[7px] font-medium sm:text-[8px] ${
                            index < 6 ? "text-white" : "bg-[#f0f3f6] text-[#64748b]"
                          }`}
                          style={index < 6 ? { backgroundColor: brandingPreviewColor } : undefined}
                        >
                          {index + 1}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="mr-1 text-[12px] text-[#718096]">Try a theme:</span>
              {[
                { name: "Testro Navy", color: "#324158" },
                { name: "Emerald", color: "#21785b" },
                { name: "Maroon", color: "#82384b" },
                { name: "Royal Blue", color: "#2856a3" },
              ].map((theme) => {
                const isSelected = brandingPreviewColor === theme.color
                return (
                  <button
                    key={theme.name}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setBrandingPreviewColor(theme.color)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[10px] transition-colors ${
                      isSelected
                        ? "border-[#64748b] bg-white text-[#324158]"
                        : "border-[#e1e6ec] bg-transparent text-[#52647a] hover:bg-white"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: theme.color }}
                    />
                    {theme.name}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </section>

      <section className="bg-[#f5f7fa] py-16 sm:py-20 lg:py-24">
        <div className="mx-auto grid max-w-[1240px] items-center gap-8 px-5 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-10">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#718096] sm:text-[11px]">
              Aspirant Management
            </p>
            <h2 className="mt-3 max-w-[570px] text-[29px] font-bold leading-[1.12] tracking-[-0.035em] text-[#182b43] sm:text-[36px]">
              Manage Your Candidates.
              <br className="hidden sm:block" /> Track Every Detail.
            </h2>
            <p className="mt-3 max-w-[570px] text-[14px] leading-relaxed text-[#718096] sm:text-[15px]">
              Registration, fees, attempts and results for every aspirant — in one dashboard.
            </p>

            <ul className="mt-5 space-y-2.5">
              {[
                "Candidate Registration and Management",
                "Bulk Candidate Upload through Excel",
                "Candidate Profile Management",
                "Fee Collection and Pending Fee Tracking",
                "Exam Attempt History",
                "Individual Performance Tracking",
                "Candidate-wise Results and Reports",
              ].map((feature) => (
                <li key={feature} className="flex items-start gap-2.5 text-[12px] leading-relaxed text-[#324158] sm:text-[13px]">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#52647a]" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="overflow-hidden rounded-[14px] border border-[#e1e6ec] bg-white shadow-[0_12px_30px_rgba(47,64,87,0.1)]">
            <div className="flex h-[38px] items-center gap-2 border-b border-[#e8edf2] bg-[#f5f7f9] px-4">
              <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
              <span className="ml-3 text-[10px] text-[#64748b] sm:text-[11px]">Aspirants</span>
            </div>

            <div className="p-3 sm:p-4">
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 sm:gap-2">
                {[
                  { label: "Total Aspirants", value: "318" },
                  { label: "Active", value: "296" },
                  { label: "Fees Collected", value: "₹4.2L" },
                  { label: "Pending Fees", value: "₹38,500" },
                ].map((stat) => (
                  <div key={stat.label} className="rounded-xl border border-[#e1e6ec] bg-white px-2.5 py-2 sm:px-3">
                    <p className="text-[8px] text-[#718096] sm:text-[9px]">{stat.label}</p>
                    <p className="mt-0.5 text-[12px] font-bold text-[#182b43] sm:text-[15px]">{stat.value}</p>
                  </div>
                ))}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <div className="min-w-[140px] flex-1 rounded-lg border border-[#e1e6ec] px-2.5 py-2 text-[9px] text-[#98a3b1] sm:text-[10px]">
                  Search aspirants...
                </div>
                <span className="inline-flex items-center gap-1 rounded-lg border border-[#e1e6ec] px-2 py-2 text-[8px] text-[#52647a] sm:px-2.5 sm:text-[9px]">
                  <Upload className="h-3 w-3" />
                  Import Excel
                </span>
                <span className="rounded-lg bg-[#324158] px-2.5 py-2 text-[8px] font-semibold text-white sm:px-3 sm:text-[9px]">
                  Add Aspirant
                </span>
              </div>

              <div className="mt-3 overflow-x-auto">
                <div className="min-w-[510px] text-[9px] sm:text-[10px]">
                  <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1.15fr)_60px_46px_minmax(90px,0.9fr)] border-b border-[#e8edf2] px-1 pb-2 font-medium text-[#718096]">
                    <span>Name</span>
                    <span>Batch</span>
                    <span>Attempts</span>
                    <span>Avg.</span>
                    <span>Fee status</span>
                  </div>
                  {[
                    { name: "Aarav Sharma", batch: "JEE Batch A", attempts: "6", average: "78%", status: "Paid", kind: "paid" },
                    { name: "Priya Patil", batch: "NEET Batch B", attempts: "9", average: "84%", status: "Paid", kind: "paid" },
                    { name: "Rohan Desai", batch: "MPSC Prelims", attempts: "4", average: "61%", status: "Pending ₹2,500", kind: "pending" },
                    { name: "Sneha Kulkarni", batch: "JEE Batch A", attempts: "7", average: "72%", status: "Partial", kind: "partial" },
                  ].map((candidate) => (
                    <div
                      key={candidate.name}
                      className="grid min-h-[33px] grid-cols-[minmax(0,1.25fr)_minmax(0,1.15fr)_60px_46px_minmax(90px,0.9fr)] items-center border-b border-[#e8edf2] px-1 text-[#324158]"
                    >
                      <span className="font-medium">{candidate.name}</span>
                      <span>{candidate.batch}</span>
                      <span>{candidate.attempts}</span>
                      <span>{candidate.average}</span>
                      <span>
                        <span
                          className={`rounded-full px-2 py-1 text-[8px] ${
                            candidate.kind === "paid"
                              ? "bg-[#eaf5ef] text-[#478466]"
                              : candidate.kind === "pending"
                                ? "bg-[#fff0ef] text-[#c74f48]"
                                : "bg-[#fff4e5] text-[#9a6a22]"
                          }`}
                        >
                          {candidate.status}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-[#f5f7fa] py-16 sm:py-20 lg:py-24">
        <div className="mx-auto grid max-w-[1240px] items-center gap-8 px-5 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10">
          <div className="overflow-hidden rounded-[14px] border border-[#e1e6ec] bg-white shadow-[0_12px_30px_rgba(47,64,87,0.1)]">
            <div className="flex h-[38px] items-center gap-2 border-b border-[#e8edf2] bg-[#f5f7f9] px-4">
              <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
              <span className="ml-3 text-[10px] text-[#64748b] sm:text-[11px]">Exam Session Monitoring</span>
            </div>

            <div className="grid gap-3 p-3 sm:grid-cols-[1fr_1fr] sm:p-4">
              <div className="relative flex min-h-[170px] flex-col justify-between rounded-xl bg-[#324158] p-3 text-white">
                <div className="flex items-center gap-1.5 text-[9px] font-medium">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#35b779]" />
                  Camera connected
                </div>
                <div className="absolute left-1/2 top-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-dashed border-[#35b779] text-[#dce4ec]">
                  <ScanFace className="h-6 w-6" />
                </div>
                <span className="text-[9px] text-[#dce4ec]">Face positioned correctly</span>
              </div>

              <div className="space-y-2">
                <p className="truncate text-[10px] font-semibold text-[#182b43]">
                  JEE Mock Test 08 · Aarav Sharma
                </p>
                {[
                  { icon: CheckCircle2, label: "Session", status: "Active" },
                  { icon: ScanFace, label: "Camera", status: "Connected" },
                  { icon: Maximize2, label: "Fullscreen", status: "Enforced" },
                  { icon: CheckCircle2, label: "Candidate", status: "Present" },
                ].map(({ icon: Icon, label, status }) => (
                  <div
                    key={label}
                    className="flex min-h-[33px] items-center justify-between gap-2 rounded-lg border border-[#e1e6ec] px-2"
                  >
                    <span className="flex items-center gap-1.5 text-[10px] text-[#324158]">
                      <Icon className="h-3.5 w-3.5 text-[#64748b]" />
                      {label}
                    </span>
                    <span className="rounded-full bg-[#eaf5ef] px-2 py-1 text-[9px] font-medium text-[#478466]">
                      {status}
                    </span>
                  </div>
                ))}

                <div className="rounded-lg bg-[#f5f7f9] px-2.5 py-2">
                  <p className="text-[9px] font-medium text-[#324158]">Security events</p>
                  <p className="mt-1 text-[8px] leading-relaxed text-[#64748b]">
                    10:42 · Tab switch detected — warning 1/3
                    <br />
                    10:15 · Fullscreen resumed
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#718096] sm:text-[11px]">
              Examination Security
            </p>
            <h2 className="mt-3 max-w-[590px] text-[29px] font-bold leading-[1.12] tracking-[-0.035em] text-[#182b43] sm:text-[36px]">
              A More Controlled Examination
              <br className="hidden sm:block" /> Environment.
            </h2>
            <p className="mt-3 max-w-[590px] text-[14px] leading-relaxed text-[#718096] sm:text-[15px]">
              Security settings can be configured per examination, depending on its requirements.
            </p>

            <ul className="mt-5 space-y-2.5">
              {[
                "Face Detection Monitoring",
                "Tab-Switch Detection / Prevention",
                "Fullscreen Enforcement",
                "Configurable Examination Security",
                "Exam Session Monitoring",
              ].map((feature) => (
                <li key={feature} className="flex items-start gap-2.5 text-[12px] leading-relaxed text-[#324158] sm:text-[13px]">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#52647a]" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section id="about" className="scroll-mt-24 bg-white py-16 sm:py-20 lg:py-24">
        <div className="mx-auto grid max-w-[1240px] items-center gap-8 px-5 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-10">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#718096] sm:text-[11px]">
              Coding Assessments
            </p>
            <h2 className="mt-3 max-w-[570px] text-[29px] font-bold leading-[1.12] tracking-[-0.035em] text-[#182b43] sm:text-[34px] lg:text-[32px]">
              Assess Technical Skills Beyond
              <br className="hidden sm:block" /> MCQs.
            </h2>
            <p className="mt-3 max-w-[570px] text-[14px] leading-relaxed text-[#718096] sm:text-[15px]">
              Evaluate programming knowledge through dedicated coding question formats and technical assessments.
            </p>

            <div className="mt-6 rounded-[14px] border border-[#e1e6ec] bg-white px-4 py-4">
              <p className="text-[12px] font-semibold text-[#182b43] sm:text-[13px]">Available now</p>
              <p className="mt-1 text-[12px] leading-relaxed text-[#718096] sm:text-[13px]">
                Coding question format with problem statement, language selection, sample input/output and code submission.
              </p>
            </div>
          </div>

          <div className="overflow-hidden rounded-[14px] border border-[#e1e6ec] bg-white shadow-[0_12px_30px_rgba(47,64,87,0.1)]">
            <div className="flex h-[38px] items-center gap-2 border-b border-[#e8edf2] bg-[#f5f7f9] px-4">
              <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
              <span className="ml-3 text-[10px] text-[#64748b] sm:text-[11px]">
                Coding Assessment · Question 3 of 5
              </span>
            </div>

            <div className="grid sm:grid-cols-2">
              <div className="p-3.5 sm:p-4">
                <h3 className="text-[11px] font-semibold text-[#182b43] sm:text-[12px]">
                  Reverse Words in a String
                </h3>
                <p className="mt-2 text-[10px] leading-relaxed text-[#64748b] sm:text-[11px]">
                  Given a string s, return the words in reverse order separated by a single space.
                </p>
                <div className="mt-3 rounded-xl bg-[#f5f7f9] px-2.5 py-2.5 font-mono text-[9px] leading-relaxed text-[#324158]">
                  <p>Input: &quot;exam ready are you&quot;</p>
                  <p>Output: &quot;you are ready exam&quot;</p>
                </div>
              </div>

              <div className="min-w-0 bg-[#303e53] p-3.5 text-white sm:p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[9px] text-white/90">
                    Python 3 <span aria-hidden="true">⌄</span>
                  </span>
                  <span className="rounded-md bg-white px-2.5 py-1 text-[9px] font-medium text-[#324158]">
                    Submit Code
                  </span>
                </div>
                <div className="mt-3 space-y-1 font-mono text-[9px] leading-[1.8] text-[#f1f5f9] sm:text-[10px]">
                  {[
                    { number: "1", code: "def reverse_words(s):", indent: false },
                    { number: "2", code: "words = s.split()", indent: true },
                    { number: "3", code: 'return " ".join(words[::-1])', indent: true },
                    { number: "4", code: "", indent: false },
                    { number: "5", code: "print(reverse_words(input()))", indent: false },
                  ].map((line) => (
                    <div key={line.number} className="grid grid-cols-[12px_minmax(0,1fr)] gap-1">
                      <span className="text-white/45">{line.number}</span>
                      <code className={line.indent ? "pl-2" : ""}>{line.code}</code>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-[#f5f7fa] py-16 sm:py-20 lg:py-24">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <div className="mx-auto max-w-[760px] text-center">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#718096] sm:text-[11px]">
              Results &amp; Analytics
            </p>
            <h2 className="mt-3 text-[29px] font-bold leading-[1.12] tracking-[-0.035em] text-[#182b43] sm:text-[36px]">
              Every Result. Every Candidate. Every
              <br className="hidden sm:block" /> Insight.
            </h2>
          </div>

          <div className="mt-9 grid items-stretch gap-4 sm:mt-11 lg:grid-cols-[1.6fr_1fr] lg:gap-5">
            <div className="overflow-hidden rounded-[14px] border border-[#e1e6ec] bg-white shadow-[0_12px_30px_rgba(47,64,87,0.08)]">
              <div className="flex h-[38px] items-center gap-2 border-b border-[#e8edf2] bg-[#f5f7f9] px-4">
                <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
                <span className="ml-3 text-[10px] text-[#64748b] sm:text-[11px]">Results &amp; Analytics</span>
              </div>

              <div className="p-3 sm:p-4">
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-5 sm:gap-2">
                  {[
                    { label: "Total Attempts", value: "152" },
                    { label: "Passed / Failed", value: "128 / 24" },
                    { label: "Average Score", value: "64.2%" },
                    { label: "Highest Score", value: "96%" },
                    { label: "Accuracy", value: "72%" },
                  ].map((stat) => (
                    <div key={stat.label} className="rounded-xl border border-[#e1e6ec] px-2.5 py-2.5 sm:px-3">
                      <p className="text-[8px] text-[#718096] sm:text-[9px]">{stat.label}</p>
                      <p className="mt-1 text-[13px] font-bold text-[#182b43] sm:text-[15px]">{stat.value}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  <div className="rounded-xl border border-[#e1e6ec] p-2.5 sm:p-3">
                    <h3 className="text-[9px] font-medium text-[#324158] sm:text-[10px]">
                      Correct / Incorrect / Skipped
                    </h3>
                    <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-[#edf0f3]">
                      <span className="bg-[#35a06a]" style={{ width: "64%" }} />
                      <span className="bg-[#e47777]" style={{ width: "22%" }} />
                      <span className="bg-[#cfd4d9]" style={{ width: "14%" }} />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[8px] text-[#718096]">
                      <span>64% correct</span>
                      <span>22% incorrect</span>
                      <span>14% skipped</span>
                    </div>

                    <h3 className="mt-4 text-[9px] font-medium text-[#324158] sm:text-[10px]">
                      Section-wise Performance
                    </h3>
                    <div className="mt-2 flex h-[76px] items-end justify-around border-b border-[#e8edf2] bg-[linear-gradient(to_bottom,transparent_32%,#edf1f5_33%,transparent_34%,transparent_65%,#edf1f5_66%,transparent_67%)] pb-1 text-[8px] text-[#718096]">
                      <span>Phy</span>
                      <span>Chem</span>
                      <span>Math</span>
                      <span>Bio</span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#e1e6ec] p-2.5 sm:p-3">
                    <h3 className="text-[9px] font-medium text-[#324158] sm:text-[10px]">
                      Question-wise Analysis
                    </h3>
                    <div className="mt-2 grid grid-cols-10 gap-1">
                      {Array.from({ length: 40 }, (_, index) => {
                        const questionNumber = index + 1
                        const incorrectQuestions = [2, 9, 12, 19, 22, 29, 32, 39]
                        const skippedQuestions = [5, 8, 15, 18, 25, 28, 35, 38]
                        const resultClass = incorrectQuestions.includes(questionNumber)
                          ? "bg-[#f7dada] text-[#9b4444]"
                          : skippedQuestions.includes(questionNumber)
                            ? "bg-[#eef2f6] text-[#64748b]"
                            : "bg-[#d7eee4] text-[#39765b]"

                        return (
                          <span
                            key={questionNumber}
                            className={`flex aspect-square items-center justify-center rounded text-[7px] font-medium ${resultClass}`}
                          >
                            {questionNumber}
                          </span>
                        )
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="overflow-hidden rounded-[14px] border border-[#e1e6ec] bg-white shadow-[0_12px_30px_rgba(47,64,87,0.08)]">
              <div className="flex h-[38px] items-center gap-2 border-b border-[#e8edf2] bg-[#f5f7f9] px-4">
                <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
                <span className="ml-3 text-[10px] text-[#64748b] sm:text-[11px]">Candidate Report</span>
              </div>

              <div className="p-3.5 sm:p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-[11px] font-semibold text-[#182b43] sm:text-[12px]">Priya Patil</h3>
                    <p className="mt-0.5 text-[8px] text-[#718096] sm:text-[9px]">
                      NEET Full Mock 04 · 24 Nov 2026
                    </p>
                  </div>
                  <span className="rounded-full bg-[#eaf5ef] px-2.5 py-1 text-[8px] font-medium text-[#478466] sm:text-[9px]">
                    Passed
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-1.5 sm:gap-2">
                  {[
                    { label: "Score", value: "586/720" },
                    { label: "Time Taken", value: "2h 41m" },
                    { label: "Solved / Total", value: "168/180" },
                  ].map((stat) => (
                    <div key={stat.label} className="rounded-xl border border-[#e1e6ec] px-2.5 py-2.5 sm:px-3">
                      <p className="text-[8px] text-[#718096] sm:text-[9px]">{stat.label}</p>
                      <p className="mt-1 text-[12px] font-bold text-[#182b43] sm:text-[15px]">{stat.value}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-3">
                  <p className="text-[9px] font-medium text-[#324158] sm:text-[10px]">Performance summary</p>
                  <p className="mt-1 text-[9px] leading-relaxed text-[#718096] sm:text-[10px]">
                    Strong in Biology; Physics numericals need revision. Accuracy 81%.
                  </p>
                </div>

                <div className="mt-3 space-y-2.5">
                  {[
                    { subject: "Biology", score: "88%", progress: "88%" },
                    { subject: "Chemistry", score: "76%", progress: "76%" },
                    { subject: "Physics", score: "63%", progress: "63%" },
                  ].map((subject) => (
                    <div key={subject.subject}>
                      <div className="flex items-center justify-between text-[9px] text-[#52647a]">
                        <span>{subject.subject}</span>
                        <span>{subject.score}</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#edf0f3]">
                        <div className="h-full rounded-full bg-[#324158]" style={{ width: subject.progress }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-7 flex justify-center">
            <span className="inline-flex items-center gap-2 rounded-lg bg-[#324158] px-5 py-3 text-[12px] font-semibold text-white">
              See How Results Work
              <ArrowRight className="h-4 w-4" />
            </span>
          </div>
        </div>
      </section>

      <section className="bg-white py-16 sm:py-20 lg:py-24">
        <div className="mx-auto grid max-w-[1240px] gap-8 px-5 sm:px-8 lg:grid-cols-[0.75fr_1.25fr] lg:gap-10">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#718096] sm:text-[11px]">
              Why Testro Lab
            </p>
            <h2 className="mt-3 max-w-[430px] text-[29px] font-bold leading-[1.12] tracking-[-0.035em] text-[#182b43] sm:text-[36px]">
              Everything Connected.
              <br /> Nothing Complicated.
            </h2>
            <p className="mt-4 max-w-[470px] text-[14px] leading-relaxed text-[#718096] sm:text-[15px]">
              Testro Lab is built by Progrentures Solution Pvt. Ltd. to replace scattered spreadsheets, paper workflows and disconnected tools with one examination platform.
            </p>
          </div>

          <div className="grid grid-cols-1 border-l border-t border-[#e1e6ec] sm:grid-cols-2">
            {[
              {
                title: "Centralized Examination Management",
                description: "Exams, questions, candidates and results in one dashboard.",
              },
              {
                title: "AI-Assisted Question Creation",
                description: "Draft questions from topics and material, then review.",
              },
              {
                title: "Flexible Question Formats",
                description: "Ten formats including case study, coding and diagram questions.",
              },
              {
                title: "Competitive Exam Workflows",
                description: "Blueprints for JEE, NEET, MHT-CET and more.",
              },
              {
                title: "Candidate Management",
                description: "Profiles, access and status in one place.",
              },
              {
                title: "Automated Objective Evaluation",
                description: "Supported objective answers are scored instantly.",
              },
              {
                title: "Detailed Performance Reports",
                description: "Section and question-wise insight per candidate.",
              },
              {
                title: "Organization-Level Management",
                description: "Organization-based access for your institution.",
              },
            ].map((feature) => (
              <div key={feature.title} className="border-b border-r border-[#e1e6ec] px-4 py-4 sm:px-5 sm:py-5">
                <h3 className="text-[12px] font-semibold text-[#182b43] sm:text-[13px]">{feature.title}</h3>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[#718096] sm:text-[12px]">
                  {feature.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-[#f5f7fa] py-16 sm:py-20 lg:py-24">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#718096] sm:text-[11px]">
            Roadmap
          </p>
          <h2 className="mt-3 text-[29px] font-bold leading-[1.12] tracking-[-0.035em] text-[#182b43] sm:text-[36px]">
            Continuously Evolving with Your Needs.
          </h2>
          <p className="mt-3 text-[13px] leading-relaxed text-[#718096] sm:text-[14px]">
            The following are upcoming or in development and are not yet available.
          </p>

          <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              "Enhanced Explanation-Based Question Workflows",
              "Advanced Candidate Management",
              "Additional Entrance Exam Categories",
              "Team Creation & Collaboration",
              "Dedicated MPSC / UPSC Workflows",
              "Enhanced Examination Security Controls",
              "Application-Based Access",
            ].map((item) => (
              <article
                key={item}
                className="min-h-[96px] rounded-xl border border-dashed border-[#d6dee7] bg-white px-4 py-4"
              >
                <span className="inline-flex items-center gap-1 rounded-full bg-[#f0f3f6] px-2 py-1 text-[9px] text-[#718096]">
                  <Clock className="h-3 w-3" />
                  In development
                </span>
                <h3 className="mt-3 text-[12px] font-medium leading-relaxed text-[#182b43] sm:text-[13px]">
                  {item}
                </h3>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ─── 11. Pricing Section ─── */}
      <section id="pricing" className="relative overflow-hidden border-y border-[#e7ebef] bg-[#f7f9fb] py-16 sm:py-20 lg:py-24">
        <div className="pointer-events-none absolute inset-0 opacity-60" style={{ backgroundImage: "linear-gradient(#e9eef3 1px, transparent 1px), linear-gradient(90deg, #e9eef3 1px, transparent 1px)", backgroundSize: "64px 64px" }} />
        <div className="relative mx-auto max-w-[1240px] px-5 sm:px-8">
          <ScrollReveal direction="up" className="mx-auto max-w-3xl space-y-4 text-center">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#718096]">PRICING</span>
            <h2 className="text-[28px] font-bold leading-[1.12] tracking-[-0.03em] text-[#324158] sm:text-[42px]">
              Simple Plans. Powerful Examination
              <br className="hidden sm:block" />{" "}
              Capabilities.
            </h2>
            <p className="text-[14px] sm:text-[15px] text-[#64748b]">
              Choose a plan that matches your examination volume and candidate capacity.
            </p>

            {/* Monthly / Yearly Toggle */}
            <div className="pt-2">
              <div className="inline-flex items-center rounded-full border border-[#e2e8f0] bg-[#f1f5f9] p-1 shadow-2xs">
                <button
                  type="button"
                  onClick={() => setPricingBilling("monthly")}
                  className={`rounded-full px-5 py-2 text-[12.5px] transition-all cursor-pointer ${
                    pricingBilling === "monthly"
                      ? "bg-[#324158] font-semibold text-white shadow-xs"
                      : "font-medium text-[#475569] hover:text-[#324158]"
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setPricingBilling("yearly")}
                  className={`rounded-full px-5 py-2 text-[12.5px] transition-all cursor-pointer ${
                    pricingBilling === "yearly"
                      ? "bg-[#324158] font-semibold text-white shadow-xs"
                      : "font-medium text-[#475569] hover:text-[#324158]"
                  }`}
                >
                  Yearly
                </button>
              </div>
            </div>
          </ScrollReveal>

          <ScrollReveal direction="up" delay={80} className="mt-10 sm:mt-12">
            <div
              key={pricingBilling}
              className={`platform-tab-fade items-stretch gap-5 ${
                pricingBilling === "monthly"
                  ? "mx-auto grid max-w-[780px] sm:grid-cols-2"
                  : "grid sm:grid-cols-2 lg:grid-cols-4 lg:gap-4"
              }`}
            >
              {(pricingBilling === "monthly" ? MONTHLY_PRICING_PLANS : YEARLY_PRICING_PLANS).map((plan) => (
                <article
                  key={plan.name}
                  className={`relative flex h-full flex-col rounded-2xl border bg-white p-5 sm:p-6 transition-all duration-300 hover:-translate-y-1 ${
                    pricingBilling === "monthly" ? "min-h-[360px]" : ""
                  } ${
                    plan.recommended
                      ? "border-[#324158] shadow-[0_14px_34px_rgba(30,41,59,0.1)]"
                      : "border-[#e2e8f0] shadow-[0_4px_18px_rgba(30,41,59,0.03)] hover:border-[#cbd5e1] hover:shadow-[0_12px_28px_rgba(30,41,59,0.07)]"
                  }`}
                >
                  {plan.recommended && (
                    <span className="absolute -top-3 left-5 rounded-full bg-[#324158] px-3 py-1 text-[10px] font-semibold text-white shadow-xs">
                      Recommended
                    </span>
                  )}

                  <div>
                    <p className="text-[13px] font-semibold text-[#324158]">{plan.name}</p>
                    <div className="mt-3 flex items-baseline gap-1.5 text-[#324158]">
                      <span className="text-[26px] sm:text-[28px] font-bold tracking-tight">{plan.price}</span>
                      <span className="text-[11px] font-normal text-[#64748b]">{plan.unit}</span>
                    </div>

                    {plan.note && (
                      <div className="mt-4 rounded-xl bg-[#f1f5f9] px-3.5 py-2.5 text-[11px] leading-relaxed text-[#475569]">
                        {plan.note}
                      </div>
                    )}
                  </div>

                  <ul className="mt-5 space-y-2.5 text-[12px] text-[#475569]">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5 leading-snug">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#475569] stroke-[2]" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-auto pt-6">
                    <button
                      type="button"
                      onClick={() =>
                        window.open(
                          `https://wa.me/919309470958?text=${encodeURIComponent(
                            `Hi, I am interested in the Testro Lab ${plan.name} (${pricingBilling}) plan.`
                          )}`,
                          "_blank"
                        )
                      }
                      className={`flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-[12.5px] font-semibold transition-colors cursor-pointer ${
                        plan.primaryButton
                          ? "border-[#324158] bg-[#324158] text-white hover:bg-[#243246]"
                          : "border-[#dce3e9] bg-white text-[#324158] hover:bg-[#f8fafc]"
                      }`}
                    >
                      <span>{plan.action}</span>
                      {plan.primaryButton && <ArrowRight className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </ScrollReveal>
        </div>
      </section>

      <section className="bg-[#f5f7fa] py-16 sm:py-20 lg:py-24">
        <div className="mx-auto grid max-w-[1240px] gap-8 px-5 sm:px-8 lg:grid-cols-[0.7fr_1.3fr] lg:gap-10">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#718096] sm:text-[11px]">
              FAQ
            </p>
            <h2 className="mt-3 max-w-[390px] text-[29px] font-bold leading-[1.12] tracking-[-0.035em] text-[#182b43] sm:text-[36px]">
              Frequently Asked
              <br /> Questions.
            </h2>
          </div>

          <div className="overflow-hidden rounded-[16px] border border-[#e1e6ec] bg-white">
            {[
              {
                question: "What is Testro Lab?",
                answer: "An online examination and assessment management platform to create exams, generate questions with AI, conduct assessments and analyse results.",
              },
              {
                question: "Who can use Testro Lab?",
                answer: "Coaching institutes, schools, colleges, universities and organizations that conduct training, recruitment or other assessments.",
              },
              {
                question: "Can I create my own examinations?",
                answer: "Yes. Create examinations for your chosen category, configure subjects, question formats, marks, duration and schedule.",
              },
              {
                question: "Does Testro Lab support AI question generation?",
                answer: "Yes. Generate draft questions from topics or learning material, then review and edit them before adding them to an exam.",
              },
              {
                question: "Which question formats are supported?",
                answer: "MCQ single and multiple correct, Assertion & Reason, True / False, Fill in the Blanks, Short and Long Answer, Case Study / Passage-based, Diagram / Visual and Coding / Programming questions.",
              },
              {
                question: "Can I conduct JEE, NEET and MHT-CET mock tests?",
                answer: "Yes. Create practice exams and mock tests for JEE, NEET, MHT-CET and similar entrance examinations.",
              },
              {
                question: "Can I create other competitive exam tests?",
                answer: "Yes. Create exams for categories such as UPSC, MPSC, SSC, Banking, Defence and Law, or enter a custom exam name when needed.",
              },
              {
                question: "Does the platform generate results automatically?",
                answer: "Supported objective question types can be evaluated automatically. Subjective responses can be reviewed and evaluated as configured.",
              },
              {
                question: "Can I manage candidates from one dashboard?",
                answer: "Yes. Manage candidate registrations, profiles, statuses, fees, attempts and results from one dashboard.",
              },
              {
                question: "Is a product demo available?",
                answer: "Yes. Use Schedule Demo to contact our team and request a product walkthrough.",
              },
              {
                question: "Are custom packages available?",
                answer: "Yes. Custom packages are available for organizations with specific exam volumes, candidate capacity or other requirements.",
              },
            ].map((faq, index) => {
              const isOpen = openFaqIndex === index
              const questionId = `faq-question-${index}`
              const answerId = `faq-answer-${index}`

              return (
                <div key={faq.question} className="border-b border-[#e1e6ec] last:border-b-0">
                  <button
                    id={questionId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={answerId}
                    onClick={() => setOpenFaqIndex((current) => (current === index ? null : index))}
                    className="flex w-full items-center justify-between gap-4 px-4 py-4 text-left sm:px-5"
                  >
                    <span className="text-[12px] font-semibold text-[#182b43] sm:text-[13px]">
                      {faq.question}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[#64748b] transition-transform ${isOpen ? "rotate-180" : ""}`}
                    />
                  </button>
                  <div
                    id={answerId}
                    role="region"
                    aria-labelledby={questionId}
                    hidden={!isOpen}
                    className="px-4 pb-4 text-[11px] leading-relaxed text-[#718096] sm:px-5 sm:text-[12px]"
                  >
                    {faq.answer}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      <section className="bg-white py-16 sm:py-20 lg:py-24">
        <div className="mx-auto grid max-w-[1240px] items-center gap-8 px-5 sm:px-8 lg:grid-cols-[0.95fr_1.05fr] lg:gap-10">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#718096] sm:text-[11px]">
              Product Demo
            </p>
            <h2 className="mt-3 max-w-[540px] text-[29px] font-bold leading-[1.12] tracking-[-0.035em] text-[#182b43] sm:text-[36px]">
              See Testro Lab in Action.
            </h2>
            <p className="mt-3 max-w-[560px] text-[14px] leading-relaxed text-[#718096] sm:text-[15px]">
              Explore how Testro Lab helps organizations create examinations, manage candidates, conduct assessments and analyse results.
            </p>

            <div className="mt-6 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => setDemoNoticeOpen(true)}
                className="rounded-lg bg-[#324158] px-4 py-3 text-[12px] font-semibold text-white transition-colors hover:bg-[#243246]"
              >
                Watch Product Demo
              </button>
              <button
                type="button"
                onClick={() => window.open("https://wa.me/919309470958?text=Hello%20Testro%20Lab%20Team%2C%0A%0AI%20am%20interested%20in%20Testro%20Lab%20and%20would%20like%20to%20schedule%20a%20product%20demo%20for%20my%20institution.%0A%0APlease%20share%20your%20available%20demo%20slots.%0A%0AThank%20you.", "_blank", "noopener,noreferrer")}
                className="rounded-lg border border-[#dce3e9] bg-white px-4 py-3 text-[12px] font-semibold text-[#324158] transition-colors hover:bg-[#f8fafc]"
              >
                Schedule a Personal Demo
              </button>
            </div>
            {demoNoticeOpen && (
              <p role="status" className="mt-3 text-[12px] text-[#64748b]">
                Product walkthrough video coming soon. Schedule a personal demo to see Testro Lab in action.
              </p>
            )}
          </div>

          <div className="relative overflow-hidden rounded-[14px] border border-[#e1e6ec] bg-white shadow-[0_12px_30px_rgba(47,64,87,0.12)]">
            <div className="flex h-[38px] items-center gap-2 border-b border-[#e8edf2] bg-[#f5f7f9] px-4">
              <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#dfe4e9]" />
              <span className="ml-3 text-[10px] text-[#64748b] sm:text-[11px]">
                app.testrolab.com / dashboard
              </span>
            </div>

            <div className="grid min-h-[300px] grid-cols-[96px_minmax(0,1fr)] sm:grid-cols-[132px_minmax(0,1fr)]">
              <aside className="bg-[#324158] px-2 py-3 text-white sm:px-3">
                <p className="border-b border-white/10 pb-3 text-center text-[8px] font-bold tracking-[0.08em] sm:text-[9px]">
                  TESTRO LAB
                </p>
                <div className="mt-3 space-y-1 text-[8px] sm:text-[9px]">
                  {["Dashboard", "Exams", "Entrance Studio", "Questions", "Candidates", "Results", "Settings"].map(
                    (item, index) => (
                      <div
                        key={item}
                        className={`rounded px-1.5 py-1.5 ${index === 0 ? "bg-white/15 font-semibold text-white" : "text-white/75"}`}
                      >
                        {item}
                      </div>
                    )
                  )}
                </div>
              </aside>

              <div className="min-w-0 bg-[#f7f8fa] p-2.5 text-[#324158] sm:p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[8px] text-[#718096] sm:text-[9px]">Dashboard</p>
                    <p className="mt-0.5 text-[10px] font-bold text-[#182b43] sm:text-[12px]">Good morning, Admin</p>
                  </div>
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#324158] text-[7px] font-semibold text-white">
                    AS
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4 sm:gap-2">
                  {[
                    { label: "Total Exams", value: "248" },
                    { label: "Active Exams", value: "12" },
                    { label: "Total Questions", value: "4,826" },
                    { label: "Total Candidates", value: "1,842" },
                  ].map((stat) => (
                    <div key={stat.label} className="rounded-lg border border-[#e1e6ec] bg-white px-2 py-2">
                      <p className="truncate text-[7px] text-[#718096] sm:text-[8px]">{stat.label}</p>
                      <p className="mt-1 text-[11px] font-bold sm:text-[13px]">{stat.value}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-2 grid gap-2 sm:grid-cols-[1.3fr_0.9fr]">
                  <div className="rounded-lg border border-[#e1e6ec] bg-white p-2">
                    <p className="text-[8px] font-semibold sm:text-[9px]">Recent examinations</p>
                    <div className="mt-1.5 space-y-1.5 text-[7px] sm:text-[8px]">
                      {[
                        { name: "JEE Mock Test 08", status: "Live" },
                        { name: "Biology: Human Physiology", status: "Scheduled" },
                        { name: "MHT-CET Practice Set", status: "Completed" },
                        { name: "Aptitude Assessment · Batch B", status: "Draft" },
                      ].map((exam) => (
                        <div key={exam.name} className="flex items-center justify-between gap-1">
                          <span className="truncate">{exam.name}</span>
                          <span className="shrink-0 rounded-full bg-[#eef2f6] px-1.5 py-0.5 text-[#64748b]">
                            {exam.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#e1e6ec] bg-white p-2">
                    <p className="text-[8px] font-semibold sm:text-[9px]">Results Overview</p>
                    <div className="mt-2 flex items-center justify-center gap-2">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full border-[4px] border-[#dbe2e9] border-t-[#324158] text-[9px] font-bold">
                        84%
                      </div>
                      <div className="text-[7px] leading-relaxed text-[#718096] sm:text-[8px]">
                        <p>● Passed 128</p>
                        <p>● Needs review 24</p>
                      </div>
                    </div>
                    <div className="mt-2 flex h-5 items-end gap-1">
                      {[45, 70, 52, 82, 61, 90, 72].map((height, index) => (
                        <span
                          key={index}
                          className="flex-1 rounded-t bg-[#64748b]"
                          style={{ height: `${height}%` }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="absolute inset-0 bg-[#263449]/55 backdrop-blur-[1px]" />
            <button
              type="button"
              aria-label="Watch product walkthrough"
              onClick={() => setDemoNoticeOpen(true)}
              className="absolute left-1/2 top-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-[#324158] shadow-lg transition-transform hover:scale-105"
            >
              <Play className="ml-1 h-6 w-6 fill-current" />
            </button>
            <p className="absolute bottom-3 left-4 text-[10px] font-medium text-white sm:text-[12px]">
              Product walkthrough · Demo video coming soon
            </p>
          </div>
        </div>
      </section>

      <section className="bg-[#324158] px-5 pb-16 pt-12 text-center sm:px-8 sm:pb-20 sm:pt-14">
        <div className="mx-auto max-w-[760px]">
          <h2 className="text-[26px] font-bold leading-[1.2] tracking-[-0.025em] text-white sm:text-[30px]">
            Your Institution Deserves More Than Just an
            <br className="hidden sm:block" /> Examination Portal.
          </h2>
          <p className="mt-4 text-[13px] leading-relaxed text-[#c2ccda] sm:text-[14px]">
            Create, customize and manage your entire examination ecosystem with Testro Lab.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <a
              href="https://wa.me/919309470958?text=Hello%20Testro%20Lab%20Team%2C%0A%0AI%20am%20interested%20in%20Testro%20Lab%20and%20would%20like%20to%20schedule%20a%20product%20demo%20for%20my%20institution.%0A%0APlease%20share%20your%20available%20demo%20slots.%0A%0AThank%20you."
              target="_blank"
              rel="noreferrer"
              className="rounded-lg bg-white px-5 py-3 text-[12px] font-semibold text-[#324158] transition-colors hover:bg-[#eef2f6]"
            >
              Schedule a Demo
            </a>
            <Link
              href="/institute/login"
              className="rounded-lg border border-white/20 px-5 py-3 text-[12px] font-semibold text-white transition-colors hover:bg-white/10"
            >
              Get Started
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/10 bg-[#324158] pb-6 pt-12 text-[#c2ccda] sm:pt-14">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <div className="grid grid-cols-2 gap-x-6 gap-y-9 sm:grid-cols-3 lg:grid-cols-[1.35fr_1fr_1.1fr_1fr_1.25fr] lg:gap-10">
            <div className="col-span-2 sm:col-span-1">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-[10px] font-bold text-[#324158]">
                  TL
                </span>
                <div>
                  <p className="text-[12px] font-bold tracking-[0.13em] text-white">TESTRO LAB</p>
                  <p className="text-[9px] text-[#aebacc]">A Progrentures Product</p>
                </div>
              </div>
              <p className="mt-4 max-w-[190px] text-[12px] leading-relaxed text-[#c2ccda]">
                One Platform for Every Assessment.
              </p>
            </div>

            <div>
              <h3 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#aebacc]">Platform</h3>
              <div className="mt-4 space-y-2.5 text-[12px]">
                <Link href="#platform" className="block transition-colors hover:text-white">Features</Link>
                <Link href="#platform" className="block transition-colors hover:text-white">Exam Management</Link>
                <Link href="#platform" className="block transition-colors hover:text-white">AI Question Generation</Link>
                <Link href="#who-its-for" className="block transition-colors hover:text-white">Entrance Exams</Link>
                <Link href="#platform" className="block transition-colors hover:text-white">Results &amp; Analytics</Link>
              </div>
            </div>

            <div>
              <h3 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#aebacc]">Solutions</h3>
              <div className="mt-4 space-y-2.5 text-[12px]">
                <Link href="#who-its-for" className="block transition-colors hover:text-white">Coaching Institutes</Link>
                <Link href="#who-its-for" className="block transition-colors hover:text-white">Schools</Link>
                <Link href="#who-its-for" className="block transition-colors hover:text-white">Colleges &amp; Universities</Link>
                <Link href="#who-its-for" className="block transition-colors hover:text-white">Training Organisations</Link>
              </div>
            </div>

            <div>
              <h3 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#aebacc]">Company</h3>
              <div className="mt-4 space-y-2.5 text-[12px]">
                <a href="https://www.progrentures.com" target="_blank" rel="noreferrer" className="block transition-colors hover:text-white">About Us</a>
                <a href="https://progrentures.com/#contact" target="_blank" rel="noreferrer" className="block transition-colors hover:text-white">Contact</a>
                <Link href="#pricing" className="block transition-colors hover:text-white">Pricing</Link>
                <a href="https://wa.me/919309470958?text=Hello%20Testro%20Lab%20Team%2C%0A%0AI%20am%20interested%20in%20Testro%20Lab%20and%20would%20like%20to%20schedule%20a%20product%20demo%20for%20my%20institution.%0A%0APlease%20share%20your%20available%20demo%20slots.%0A%0AThank%20you." target="_blank" rel="noreferrer" className="block transition-colors hover:text-white">Schedule a Demo</a>
              </div>
            </div>

            <div id="contact" className="scroll-mt-24">
              <h3 className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#aebacc]">Contact</h3>
              <div className="mt-4 space-y-3 text-[12px]">
                <a href="tel:+919309470958" className="flex items-center gap-2 transition-colors hover:text-white">
                  <Phone className="h-3.5 w-3.5 shrink-0" />
                  <span>+91 9309470958</span>
                </a>
                <a href="mailto:hello@progrentures.com" className="flex items-center gap-2 transition-colors hover:text-white">
                  <Mail className="h-3.5 w-3.5 shrink-0" />
                  <span>hello@progrentures.com</span>
                </a>
                <a href="https://www.progrentures.com" target="_blank" rel="noreferrer" className="flex items-center gap-2 transition-colors hover:text-white">
                  <Globe className="h-3.5 w-3.5 shrink-0" />
                  <span>www.progrentures.com</span>
                </a>
              </div>
            </div>
          </div>

          <div className="mt-10 border-t border-white/10 pt-5 text-center text-[11px] text-[#aebacc] sm:mt-12">
            © 2026 Progrentures Solution Pvt. Ltd. All rights reserved.
          </div>
        </div>
      </footer>

    </div>
  )
}
