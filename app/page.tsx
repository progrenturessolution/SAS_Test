"use client"

import { useState, useRef, useEffect } from "react"
import Link from "next/link"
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
  const [aiPreviewOption, setAiPreviewOption] = useState("B")
  const [aiPreviewApproved, setAiPreviewApproved] = useState(false)
  const [candidatePreviewSearch, setCandidatePreviewSearch] = useState("")
  const [candidatePreviewStatus, setCandidatePreviewStatus] = useState<"All" | "Active" | "Inactive">("All")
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
      e.preventDefault()
      const target = document.querySelector(href)
      if (target) {
        if (locomotiveScrollRef.current) {
          locomotiveScrollRef.current.scrollTo(target, { offset: -70, duration: 1.2 })
        } else {
          target.scrollIntoView({ behavior: "smooth" })
        }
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
            <span className="flex items-center gap-2 sm:gap-2.5 transition-transform group-hover:scale-[1.02]">
              <svg
                className="h-8 w-8 sm:h-[35px] sm:w-[35px] shrink-0 drop-shadow-xs"
                viewBox="0 0 44 44"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M0 12C0 5.37258 5.37258 0 12 0H32C38.6274 0 44 5.37258 44 12V32C44 38.6274 38.6274 44 32 44H3C1.34315 44 0 42.6569 0 41V12Z"
                  fill="#324158"
                />
                <path
                  d="M15.5 13.5H28.5V17.5H24V28.5H20V17.5H15.5V13.5Z"
                  fill="white"
                />
              </svg>
              <span className="flex flex-col leading-none">
                <span className="text-[14px] sm:text-[15px] font-bold tracking-[0.12em] text-[#324158]">
                  TESTRO
                </span>
                <span className="mt-1 text-[7.5px] sm:text-[8px] font-semibold tracking-[0.24em] text-[#64748b]">
                  LAB
                </span>
              </span>
            </span>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden items-center gap-6 xl:gap-7 text-[14px] xl:text-[15px] font-medium text-[#324158] lg:flex">
            {[
              { label: "Home", href: "/" },
              { label: "Features", href: "#features" },
              { label: "JEE / CET / NEET", href: "#exams" },
              { label: "Solutions", href: "#workflow" },
              { label: "Pricing", href: "#pricing" },
              { label: "About Us", href: "#about" },
              { label: "Contact", href: "https://progrentures.com/#contact", external: true },
            ].map((item) => (
              <Link
                key={item.label}
                href={item.href}
                target={item.external ? "_blank" : undefined}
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
              onClick={() => window.open("https://wa.me/919309470958", "_blank")}
              className="flex h-11 items-center gap-2 rounded-lg bg-[#304058] px-4.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#243246] cursor-pointer"
            >
              Schedule Demo
              <ArrowRight className="h-3.5 w-3.5" />
            </button>

            {/* Direct Login Button (Redirects to Institute Login) */}
            <Link
              href="/institute/login"
              className="flex h-11 items-center gap-2 rounded-lg border border-[#cbd3dd] bg-white px-4 text-xs font-semibold text-[#324158] transition-colors hover:bg-[#f5f7fa]"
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
                { label: "Home", href: "/" },
                { label: "Features", href: "#features" },
                { label: "JEE / CET / NEET", href: "#exams" },
                { label: "Solutions", href: "#workflow" },
                { label: "Pricing", href: "#pricing" },
                { label: "About Us", href: "#about" },
                { label: "Contact", href: "https://progrentures.com/#contact", external: true },
              ].map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  target={item.external ? "_blank" : undefined}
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
                  window.open("https://wa.me/919309470958", "_blank")
                }}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#304058] py-3 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#243246] cursor-pointer"
              >
                Schedule Demo
                <ArrowRight className="h-3.5 w-3.5" />
              </button>

              <Link
                href="/institute/login"
                onClick={() => setMobileMenuOpen(false)}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#cbd5e1] bg-[#f8fafc] py-2.5 text-xs font-semibold text-[#324158] hover:bg-white transition-colors"
              >
                <Building2 className="h-3.5 w-3.5 text-[#324158]" />
                <span>Login</span>
              </Link>
            </div>
          </div>
        )}
      </header>

      {/* ─── 2. Hero Section ─── */}
      <section className="relative overflow-hidden bg-[#1f2e43] pb-16 pt-12 sm:pb-20 sm:pt-16 lg:pb-24 lg:pt-20">
        <div className="pointer-events-none absolute inset-0 opacity-30" style={{ backgroundImage: "linear-gradient(rgba(165,188,212,.12) 1px, transparent 1px), linear-gradient(90deg, rgba(165,188,212,.12) 1px, transparent 1px)", backgroundSize: "40px 40px" }} />
        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-10">
          <div className="grid items-center gap-10 sm:gap-12 lg:grid-cols-[0.86fr_1.14fr] lg:gap-10">
            {/* Left Content */}
            <ScrollReveal direction="up" className="space-y-5 sm:space-y-7 text-center lg:text-left text-white">
              <div className="flex items-center justify-center gap-2 text-[10px] sm:text-[12px] font-semibold tracking-[0.1em] sm:tracking-[0.12em] text-[#c2ccda] lg:justify-start">
                <span className="h-px w-5 sm:w-7 bg-[#c2ccda]" />
                AI-POWERED EXAMINATION MANAGEMENT PLATFORM
              </div>

              <h1 className="hero-title mx-auto max-w-[560px] text-[30px] xs:text-[34px] sm:text-5xl lg:text-[50px] font-bold leading-[1.14] tracking-[-0.03em] text-white text-balance lg:mx-0">
                Smarter Exams.<br />
                Secure Assessments.<br />
                Instant Results.
              </h1>

              <p className="mx-auto max-w-[540px] text-[13.5px] sm:text-base lg:text-lg leading-[1.6] text-[#c4cedb] lg:mx-0">
                Create AI-powered examinations, conduct secure online assessments, automate evaluations and monitor aspirant performance — all through one integrated platform.
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center lg:justify-start gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => window.open("https://wa.me/919309470958", "_blank")}
                  className="flex h-[48px] sm:h-[52px] w-full sm:w-auto items-center justify-center gap-3 rounded-lg bg-[#263c5a] px-6 sm:px-7 text-[14px] sm:text-[15px] font-semibold text-white shadow-xs transition-colors hover:bg-[#304b6f] cursor-pointer"
                >
                  Talk to Our Team
                  <ArrowRight className="h-4 w-4" />
                </button>

                <Link
                  href="/institute/login"
                  className="hero-demo-btn flex h-[48px] sm:h-[52px] w-full sm:w-auto items-center justify-center gap-3 rounded-lg bg-white px-6 sm:px-7 text-[14px] sm:text-[15px] font-semibold text-[#324158] shadow-xs transition-colors hover:bg-[#edf2f7]"
                  style={{ color: "#324158" }}
                >
                  <span className="text-[11px]" style={{ color: "#324158" }}>▶</span>
                  <span style={{ color: "#324158" }}>Watch Product Demo</span>
                </Link>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-x-4 sm:gap-x-5 gap-y-2 pt-2 text-[11px] sm:text-[13px] font-medium text-[#d3dbe5] lg:justify-start">
                <span className="flex items-center gap-1.5 sm:gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  AI-Powered
                </span>
                <span className="flex items-center gap-1.5 sm:gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Secure Assessments
                </span>
                <span className="flex items-center gap-1.5 sm:gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Automated Evaluation
                </span>
              </div>
            </ScrollReveal>

            {/* Right Mockup Showcase */}
            <ScrollReveal direction="up" delay={150} className="hero-mockup relative mx-auto w-full max-w-[790px] pt-3 pb-4 sm:py-0 lg:translate-y-1 text-[#324158]">
              {/* Floating Badge 1 - Top Right */}
              <div className="hero-floating-badge absolute -top-1.5 right-1 sm:-top-7 sm:right-0 z-20 flex min-w-0 sm:min-w-[195px] items-center gap-2 sm:gap-3 rounded-xl border border-[#cbd5e1] bg-white px-2.5 py-1.5 sm:px-4 sm:py-3 shadow-[0_12px_30px_rgba(15,23,42,0.18)] scale-[0.84] xs:scale-90 sm:scale-100 origin-top-right text-[#324158]">
                <span className="flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-lg bg-[#eaf0f8] border border-[#cbd5e1] text-xs font-bold" style={{ color: "#324158" }}>✦</span>
                <span className="text-[10px] sm:text-[11px] font-bold leading-tight" style={{ color: "#324158" }}>AI Question Generated<br /><small className="font-semibold text-[8px] sm:text-[9px]" style={{ color: "#64748b" }}>Ready to review</small></span>
                <span className="text-xs sm:text-sm font-black ml-0.5" style={{ color: "#324158" }}>✓</span>
              </div>

              {/* Offset decorative border frame */}
              <div className="pointer-events-none absolute left-2 sm:left-[26px] top-[-6px] sm:top-[-26px] z-0 h-full w-[calc(100%-10px)] sm:w-full rounded-[18px] sm:rounded-[22px] border border-white/20 bg-white/5 backdrop-blur-xs" />

              {/* Mockup Card Main Window */}
              <div className="relative z-10 overflow-hidden rounded-[16px] border border-slate-700/80 bg-white shadow-[0_24px_50px_rgba(0,0,0,0.45),0_0_0_1px_rgba(255,255,255,0.1)] text-[#324158]">
                {/* Window Header Bar */}
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100/90 px-3 sm:px-4 py-2 select-none">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57] border border-[#e0443e]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e] border border-[#d89e24]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#324158] border border-[#1e293b]" />
                  </div>
                  <div className="mockup-label flex items-center gap-1.5 rounded-md bg-white border border-slate-200/80 px-2.5 py-0.5 text-[8.5px] sm:text-[10px] font-medium shadow-2xs" style={{ color: "#475569" }}>
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "#324158" }} />
                    <span>testrolab.progrentures.com/admin</span>
                  </div>
                  <div className="mockup-label hidden xs:flex items-center text-[8.5px] font-bold" style={{ color: "#64748b" }}>
                    Admin Portal
                  </div>
                </div>

                <div className="flex min-h-[350px] xs:min-h-[370px] sm:min-h-[355px] md:min-h-[365px] lg:min-h-[375px]">
                  {/* Sidebar */}
                  <aside className="mockup-sidebar w-[48px] xs:w-[56px] sm:w-[24%] lg:w-[22%] shrink-0 bg-[#324158] p-2 sm:p-4 text-white flex flex-col justify-between border-r border-[#263346]">
                    <div>
                      {/* Logo */}
                      <div className="mb-4 sm:mb-8 flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2">
                        <span className="flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded bg-white text-[9px] sm:text-[11px] font-black shadow-xs" style={{ color: "#324158" }}>T</span>
                        <div className="hidden sm:block text-[9.5px] sm:text-[11px] font-extrabold tracking-widest leading-none text-white">
                          TESTRO<br /><small className="text-[7px] tracking-[0.22em] text-[#cbd5e1] font-bold">LAB</small>
                        </div>
                      </div>

                      {/* Nav Items */}
                      <div className="space-y-1 sm:space-y-2 text-[9px] sm:text-[10.5px]">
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
                              className={`flex w-full items-center justify-center sm:justify-start gap-2 rounded-md p-1.5 sm:px-2.5 sm:py-2 transition-all cursor-pointer ${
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
                  <div className="min-w-0 flex-1 bg-[#f8fafc] p-3 sm:p-5 lg:p-6 flex flex-col justify-between" style={{ color: "#324158" }}>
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
      <section id="who-its-for" className="relative overflow-hidden border-b border-[#e7ebef] bg-[#f5f7fa] py-16 sm:py-20 lg:py-24">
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
      <section id="platform" className="relative overflow-hidden border-b border-[#e7ebef] bg-white py-16 sm:py-20 lg:py-24">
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

      {/* ─── 3. Professional Features Grid ─── */}
      <section id="features" className="relative overflow-hidden bg-white py-16 sm:py-20 lg:py-24">
        <div className="pointer-events-none absolute inset-0 opacity-60" style={{ backgroundImage: "linear-gradient(#e9eef3 1px, transparent 1px), linear-gradient(90deg, #e9eef3 1px, transparent 1px)", backgroundSize: "64px 64px" }} />
        <div className="relative mx-auto max-w-[1115px] px-5 sm:px-8">
          <ScrollReveal direction="up" className="mx-auto mb-10 max-w-3xl space-y-3 text-center sm:mb-11">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#718096]">
              Platform Capabilities
            </span>
            <h2 className="text-3xl font-bold leading-tight tracking-[-0.035em] text-[#324158] sm:text-5xl">
              Everything Your Examination
              <br />
              <span className="font-semibold italic">Process Needs.</span>
            </h2>
            <p className="text-sm sm:text-base text-[#718096]">
              One integrated platform to create, conduct, secure and evaluate examinations.
            </p>
          </ScrollReveal>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              [Sparkles, "AI Question Generation", "Create structured questions and answer sets from topics or learning material."],
              [Laptop, "Coding Assessments", "Evaluate programming knowledge with purpose-built technical question formats."],
              [Shield, "Advanced Exam Proctoring", "Configure controls that promote a focused and fair testing environment."],
              [ScanFace, "Face Detection Monitoring", "Monitor candidate presence throughout an online assessment session."],
              [FileText, "Automatic Result Generation", "Generate organized outcomes instantly for supported question types."],
              [BarChart2, "Performance Analytics", "Turn examination data into clear, actionable aspirant performance insights."],
            ].map(([Icon, title, description], index) => {
              const FeatureIcon = Icon as typeof Sparkles
              return (
                <ScrollReveal key={title as string} direction="up" delay={index * 60}>
                  <article className="group relative flex min-h-[224px] flex-col rounded-[15px] border border-[#dce3e9] bg-white p-6 shadow-[0_8px_24px_rgba(47,64,87,0.04)] transition-all duration-300 hover:-translate-y-1 hover:border-[#9eafc0] hover:shadow-[0_14px_30px_rgba(47,64,87,0.1)]">
                    <span className="absolute left-5 top-0 h-px w-3 bg-[#8da0b3]" />
                    <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-[#f0f3f6] text-[#324158]">
                      <FeatureIcon className="h-5 w-5" />
                    </div>
                    <h3 className="text-[18px] font-medium tracking-tight text-[#324158]">{title as string}</h3>
                    <p className="mt-2 max-w-[290px] text-[14px] leading-relaxed text-[#718096]">{description as string}</p>
                    <ArrowRight className="mt-auto ml-auto h-4 w-4 text-[#8fa0b0] transition-transform group-hover:translate-x-1" />
                  </article>
                </ScrollReveal>
              )
            })}
          </div>
        </div>
      </section>

      {/* ─── 5. End-to-End Exam Management ─── */}
      <section id="workflow" className="relative overflow-hidden border-y border-[#e7ebef] bg-white py-16 sm:py-20 lg:py-24">
        <div className="pointer-events-none absolute inset-0 opacity-60" style={{ backgroundImage: "linear-gradient(#e9eef3 1px, transparent 1px), linear-gradient(90deg, #e9eef3 1px, transparent 1px)", backgroundSize: "64px 64px" }} />
        <div className="relative mx-auto max-w-[1115px] px-5 sm:px-8">
          <ScrollReveal direction="up" className="mx-auto max-w-3xl space-y-4 text-center">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#718096]">
              End-to-End Exam Management
            </span>
            <h2 className="text-3xl font-bold leading-[1.08] tracking-[-0.035em] text-[#324158] sm:text-5xl">
              From Exam Creation to Results.
              <br />
              All in One Place.
            </h2>
            <p className="text-[14px] sm:text-[15px] text-[#718096]">
              Manage every stage of your examination process through a single centralized dashboard.
            </p>
          </ScrollReveal>

          <div className="relative mt-12 grid gap-8 md:grid-cols-4 md:gap-0">
            <div className="pointer-events-none absolute left-[12%] right-[12%] top-[42px] hidden border-t border-dashed border-[#d6dee6] md:block" />
            {[
              [FileText, "Create Exam", "Configure title, duration, marks and instructions."],
              [Sparkles, "Add Questions", "Generate with AI, upload PDFs or add manually."],
              [Clock, "Schedule & Share", "Set timing, security and share access links."],
              [BarChart2, "Evaluate & Analyze", "Evaluate supported answers and access results."],
            ].map(([Icon, title, description], index) => {
              const StepIcon = Icon as typeof FileText
              return (
                <ScrollReveal key={title as string} direction="up" delay={index * 80}>
                  <article className="relative z-10 flex flex-col items-center text-center">
                    <span className="mb-1 text-[10px] font-bold text-[#9aa8b6]">0{index + 1}</span>
                    <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#dce3e9] bg-white text-[#526982] shadow-[0_5px_15px_rgba(47,64,87,0.06)]">
                      <StepIcon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-5 text-[16px] font-medium text-[#324158]">{title as string}</h3>
                    <p className="mt-2 max-w-[185px] text-[13px] leading-relaxed text-[#8190a0]">{description as string}</p>
                  </article>
                </ScrollReveal>
              )
            })}
          </div>
        </div>
      </section>

      {/* ─── 6. Exam Security & Proctoring ─── */}
      <section id="security" className="relative overflow-hidden bg-[#1f2e43] py-16 text-white sm:py-20 lg:py-24">
        <div className="pointer-events-none absolute inset-0 opacity-20" style={{ backgroundImage: "linear-gradient(rgba(165,188,212,.14) 1px, transparent 1px), linear-gradient(90deg, rgba(165,188,212,.14) 1px, transparent 1px)", backgroundSize: "40px 40px" }} />
        <div className="relative mx-auto grid max-w-[1115px] items-center gap-10 px-5 sm:px-8 lg:grid-cols-[0.72fr_1.28fr] lg:gap-16">
          <ScrollReveal direction="up">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#c2ccda]">
              Exam Security &amp; Proctoring
            </span>
            <h2 className="mt-5 max-w-[390px] text-3xl font-bold leading-[1.08] tracking-[-0.035em] sm:text-5xl">
              Examination Security,
              <br />
              <span className="font-semibold italic">Built Into Every</span>
              <br />
              <span className="font-semibold italic">Assessment.</span>
            </h2>
            <p className="mt-5 max-w-[390px] text-[14px] sm:text-[15px] leading-relaxed text-[#c4cedb]">
              Advanced monitoring tools help institutions conduct more controlled and reliable online examinations.
            </p>

            {/* Left Column Controls List */}
            <div className="mt-6 max-w-[420px]">
              {SECURITY_CONTROLS.map((ctrl, index) => {
                const isActive = activeSecurityTab === index
                return (
                  <button
                    key={ctrl.title}
                    type="button"
                    onClick={() => setActiveSecurityTab(index)}
                    className={`w-full text-left transition-all duration-200 cursor-pointer flex items-center gap-4 border-t border-[#52657b]/50 py-4 ${
                      isActive
                        ? "border-l-2 border-l-white bg-[#2c3e55] pl-3"
                        : "pl-3 hover:bg-[#253549]/60 hover:pl-4 text-[#aebdcb]"
                    }`}
                  >
                    <span className={`w-4 text-[9px] font-mono transition-colors ${isActive ? "text-white font-bold" : "text-[#94a8bc]"}`}>
                      0{index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className={`text-[12px] font-semibold transition-colors ${isActive ? "text-white" : "text-[#dce4ec]"}`}>
                        {ctrl.title}
                      </p>
                      {ctrl.description && (
                        <p className="mt-1 text-[9px] leading-relaxed text-[#aebdcb]">
                          {ctrl.description}
                        </p>
                      )}
                    </div>
                    <ArrowRight className={`h-3.5 w-3.5 transition-transform ${isActive ? "text-white translate-x-1" : "text-[#8fa4b8]"}`} />
                  </button>
                )
              })}
              <div className="flex items-center gap-2 border-t border-[#52657b]/50 pt-4 text-[10px] text-[#aebdcb]">
                <Shield className="h-3.5 w-3.5 text-emerald-400" />
                <span>Configurable security controls. Greater examination integrity.</span>
              </div>
            </div>
          </ScrollReveal>

          <ScrollReveal direction="up" delay={150} className="relative">
            {/* Scoped CSS for Face Scanner Animation */}
            <style dangerouslySetInnerHTML={{ __html: `
              @keyframes scanning {
                0% {
                  transform: translateY(8px);
                }
                50% {
                  transform: translateY(102px);
                }
                100% {
                  transform: translateY(8px);
                }
              }
              .scan-line-anim {
                position: absolute;
                left: 5px;
                right: 5px;
                height: 1px;
                top: 0px;
                background: #b6c4d1;
                box-shadow: 0 0 6px #dce8ff80;
                will-change: transform;
                animation: scanning 2.6s ease-in-out infinite !important;
              }
            `}} />

            {/* Outer card */}
            {(() => {
              const currentControl = SECURITY_CONTROLS[activeSecurityTab] || SECURITY_CONTROLS[0]
              const ControlIcon = currentControl.icon

              return (
                <div className="w-full rounded-xl border border-[#344151] bg-[#192331] p-[10px] shadow-[0_15px_40px_rgba(0,0,0,0.25)] transition-all">

                  {/* Top header */}
                  <div className="flex items-center justify-between px-[7px] pb-[16px] pt-[9px] text-[9px]">
                    <div className="flex items-center gap-[7px]">
                      <span className="h-[6px] w-[6px] rounded-full bg-[#a6b7c8]" style={{ boxShadow: "0 0 8px #a6b7c8" }} />
                      <strong className="tracking-wide text-white">{currentControl.headerTitle}</strong>
                    </div>
                    <div className="flex items-center gap-3 text-[#8c9bad]">
                      <span>{currentControl.subHeader}</span>
                      <span className="rounded-full border border-[#344151] px-[9px] py-[5px] text-[#dce7f2]">
                        {currentControl.statusBadge}
                      </span>
                    </div>
                  </div>

                  {/* Monitor panel */}
                  <div className="relative overflow-hidden rounded-[9px] border border-[#344151]">

                    {/* Monitor header */}
                    <div className="flex h-[33px] items-center justify-between border-b border-[#344151] bg-[#17212e] px-3 text-[9px] font-bold">
                      <span className="flex items-center gap-1.5 text-white">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                        <span>{currentControl.headerTitle}</span>
                      </span>
                      <span className="font-normal text-[#8c9bad]">{currentControl.subHeader}</span>
                    </div>

                    {/* Security Display Area */}
                    <div
                      className="relative h-[265px] overflow-hidden bg-[#202c3b]"
                      style={{
                        backgroundImage: "linear-gradient(#ffffff08 1px, transparent 1px), linear-gradient(90deg, #ffffff08 1px, transparent 1px)",
                        backgroundSize: "25px 25px",
                      }}
                    >
                      {/* TAB 0: Face Detection Monitoring */}
                      {activeSecurityTab === 0 && (
                        <div className="relative h-full w-full">
                          {/* Face detection frame — single box, all 4 corners + scan line */}
                          <div className="absolute left-1/2 top-[18px] h-[116px] w-[110px] -translate-x-1/2">
                            <span className="absolute left-0 top-0 h-[19px] w-[19px] border-l-2 border-t-2 border-[#f2f5fa]" />
                            <span className="absolute right-0 top-0 h-[19px] w-[19px] border-r-2 border-t-2 border-[#f2f5fa]" />
                            <span className="absolute bottom-0 left-0 h-[19px] w-[19px] border-b-2 border-l-2 border-[#f2f5fa]" />
                            <span className="absolute bottom-0 right-0 h-[19px] w-[19px] border-b-2 border-r-2 border-[#f2f5fa]" />
                            
                            {/* Animated Scanning Line */}
                            <div className="scan-line-anim" />
                          </div>

                          {/* Person silhouette — CSS head + shoulders */}
                          <div className="absolute bottom-0 left-1/2 flex -translate-x-1/2 flex-col items-center">
                            <div
                              className="h-[60px] w-[50px] bg-[#596779]"
                              style={{ borderRadius: "45% 45% 48% 48%", boxShadow: "inset 0 0 15px #ffffff12" }}
                            />
                            <div className="mt-[5px] h-[45px] w-[112px] rounded-t-[65px] bg-[#465467]" />
                          </div>

                          {/* Face status — bottom left */}
                          <div
                            className="absolute bottom-3 left-3 flex items-center gap-[7px] rounded-[7px] border border-[#39485a] px-[10px] py-[7px] text-[9px]"
                            style={{ background: "rgba(23,33,46,0.92)" }}
                          >
                            <ScanFace className="h-3.5 w-3.5 text-[#8aaac8]" />
                            <span>Face positioned correctly</span>
                          </div>

                          {/* Camera status — inside camera area, positioned top right */}
                          <div
                            className="absolute right-[-1px] top-[30px] w-[92px] rounded-l-[9px] border border-[#3a4858] bg-[#192431] p-[10px] text-[8px]"
                            style={{ boxShadow: "0 5px 15px #0003" }}
                          >
                            <span>● &nbsp; Camera</span>
                            <strong className="mt-1 block font-bold text-white">Connected</strong>
                          </div>
                        </div>
                      )}

                      {/* TAB 1: Tab-Switch Prevention */}
                      {activeSecurityTab === 1 && (
                        <div className="relative h-full w-full flex flex-col justify-between p-3.5">
                          {/* Browser Tab Bar Mockup */}
                          <div className="flex items-center gap-2 border-b border-[#354354] pb-2 text-[8px]">
                            <div className="flex items-center gap-1.5 rounded-md bg-[#2d3d52] px-2.5 py-1 text-white border border-[#48596f]">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                              <span className="font-semibold">Live Test Portal (Focused)</span>
                            </div>
                            <div className="flex items-center gap-1.5 rounded-md bg-[#192330]/70 px-2.5 py-1 text-[#6f8295] border border-[#2b3746]">
                              <Lock className="h-2.5 w-2.5" />
                              <span>External App (Restricted)</span>
                            </div>
                          </div>

                          {/* Central Focus Security Display */}
                          <div className="my-auto text-center space-y-2">
                            <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[#28384b] border border-[#44566c] text-emerald-400 shadow-[0_0_20px_rgba(52,211,153,0.15)] mx-auto">
                              <Shield className="w-6 h-6" />
                            </div>
                            <div>
                              <div className="text-[12px] font-bold text-white tracking-wide">
                                Browser Focus Active
                              </div>
                              <p className="text-[9px] text-[#9bb0c4] max-w-[260px] mx-auto mt-0.5">
                                Candidate is actively interacting with the examination window.
                              </p>
                            </div>
                            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[8px] font-semibold">
                              <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                              <span>0 Tab Switches Detected · 3 Max Allowed</span>
                            </div>
                          </div>

                          {/* Live Event Log ticker */}
                          <div className="rounded-lg bg-[#182330] border border-[#303f51] p-2 text-[8px] font-mono text-[#899cb0] flex items-center justify-between">
                            <span className="flex items-center gap-1.5">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                              <span>Window state: Foreground locked</span>
                            </span>
                            <span className="text-[#a5b6c7]">Clipboard: Disabled</span>
                          </div>

                          {/* Top Right Status Badge */}
                          <div
                            className="absolute right-[-1px] top-[30px] w-[92px] rounded-l-[9px] border border-[#3a4858] bg-[#192431] p-[10px] text-[8px]"
                            style={{ boxShadow: "0 5px 15px #0003" }}
                          >
                            <span>● &nbsp; Focus</span>
                            <strong className="mt-1 block font-bold text-emerald-400">Locked</strong>
                          </div>
                        </div>
                      )}

                      {/* TAB 2: Fullscreen Enforcement */}
                      {activeSecurityTab === 2 && (
                        <div className="relative h-full w-full flex flex-col justify-between p-3.5">
                          {/* Fullscreen corner brackets overlay */}
                          <div className="pointer-events-none absolute inset-2.5 border border-dashed border-[#44556a]/60 rounded-lg">
                            <span className="absolute -top-1 -left-1 w-3 h-3 border-t-2 border-l-2 border-cyan-400" />
                            <span className="absolute -top-1 -right-1 w-3 h-3 border-t-2 border-r-2 border-cyan-400" />
                            <span className="absolute -bottom-1 -left-1 w-3 h-3 border-b-2 border-l-2 border-cyan-400" />
                            <span className="absolute -bottom-1 -right-1 w-3 h-3 border-b-2 border-r-2 border-cyan-400" />
                          </div>

                          {/* Top Banner */}
                          <div className="flex items-center justify-between text-[8px] text-[#9cb0c2] border-b border-[#354354] pb-1.5">
                            <span className="flex items-center gap-1">
                              <Maximize2 className="w-2.5 h-2.5 text-cyan-400" />
                              <span>Resolution: 1920 × 1080 (100% Viewport)</span>
                            </span>
                            <span className="text-cyan-300 font-mono">KIOSK MODE</span>
                          </div>

                          {/* Center Fullscreen Shield */}
                          <div className="my-auto text-center space-y-2 relative z-1">
                            <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[#233547] border border-[#3a5068] text-cyan-400 shadow-[0_0_20px_rgba(34,211,238,0.15)] mx-auto">
                              <Maximize2 className="w-6 h-6" />
                            </div>
                            <div>
                              <div className="text-[12px] font-bold text-white tracking-wide">
                                True Fullscreen Kiosk Enforced
                              </div>
                              <p className="text-[9px] text-[#9bb0c4] max-w-[270px] mx-auto mt-0.5">
                                System shortcuts, Escape key, and Alt+Tab combinations are automatically trapped.
                              </p>
                            </div>
                            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-[8px] font-semibold">
                              <Lock className="w-3 h-3 text-cyan-400" />
                              <span>Single Monitor Verified · 0 Displays Added</span>
                            </div>
                          </div>

                          {/* Bottom bar status */}
                          <div className="rounded-lg bg-[#182330] border border-[#303f51] p-2 text-[8px] font-mono text-[#899cb0] flex items-center justify-between">
                            <span>Taskbar / Dock: Hidden</span>
                            <span className="text-cyan-400">Violations: 0</span>
                          </div>

                          {/* Top Right Status Badge */}
                          <div
                            className="absolute right-[-1px] top-[30px] w-[92px] rounded-l-[9px] border border-[#3a4858] bg-[#192431] p-[10px] text-[8px]"
                            style={{ boxShadow: "0 5px 15px #0003" }}
                          >
                            <span>● &nbsp; Viewport</span>
                            <strong className="mt-1 block font-bold text-cyan-400">100% Full</strong>
                          </div>
                        </div>
                      )}

                      {/* TAB 3: AI-Assisted Status Analysis */}
                      {activeSecurityTab === 3 && (
                        <div className="relative h-full w-full flex flex-col justify-between p-3.5">
                          {/* Top analysis metrics */}
                          <div className="flex items-center justify-between text-[8px] text-[#9cb0c2] border-b border-[#354354] pb-1.5">
                            <span className="flex items-center gap-1.5 text-purple-300 font-semibold">
                              <Sparkles className="w-3 h-3 text-purple-400" />
                              <span>Neural Vision Engine v2.4</span>
                            </span>
                            <span className="font-mono text-purple-400">60 FPS Inference</span>
                          </div>

                          {/* Central AI Radar / Behavioral Analysis Matrix */}
                          <div className="my-auto space-y-2.5">
                            {/* Trust Index Meter */}
                            <div className="bg-[#182330] border border-[#334458] rounded-xl p-2.5 space-y-1.5">
                              <div className="flex items-center justify-between text-[9px]">
                                <span className="text-[#a4b5c7] font-medium">Session Integrity Score</span>
                                <span className="text-emerald-400 font-bold font-mono">99.4% (Safe)</span>
                              </div>
                              <div className="w-full bg-[#273648] h-1.5 rounded-full overflow-hidden">
                                <div className="bg-gradient-to-r from-emerald-500 to-cyan-400 h-full rounded-full w-[99.4%]" />
                              </div>
                            </div>

                            {/* 2-column live AI detectors */}
                            <div className="grid grid-cols-2 gap-2 text-[8px]">
                              <div className="bg-[#182330]/80 border border-[#2e3e52] rounded-lg p-2">
                                <span className="text-[#8496a9] block mb-0.5">Candidate Presence</span>
                                <strong className="text-white font-semibold">1 Face (Match Confirmed)</strong>
                              </div>
                              <div className="bg-[#182330]/80 border border-[#2e3e52] rounded-lg p-2">
                                <span className="text-[#8496a9] block mb-0.5">Gaze Alignment</span>
                                <strong className="text-white font-semibold">Center Display (98.6%)</strong>
                              </div>
                            </div>

                            {/* Behavior Log */}
                            <div className="flex items-center justify-between rounded-lg bg-[#253243]/60 px-2.5 py-1.5 text-[8px] text-[#a4b5c7]">
                              <span>Unauthorized Devices: None</span>
                              <span className="text-emerald-400 font-semibold">Low Anomaly Risk</span>
                            </div>
                          </div>

                          {/* Bottom bar */}
                          <div className="rounded-lg bg-[#182330] border border-[#303f51] p-2 text-[8px] font-mono text-[#899cb0] flex items-center justify-between">
                            <span>Multiple faces: 0 detected</span>
                            <span className="text-purple-300">Continuous AI Active</span>
                          </div>

                          {/* Top Right Status Badge */}
                          <div
                            className="absolute right-[-1px] top-[30px] w-[92px] rounded-l-[9px] border border-[#3a4858] bg-[#192431] p-[10px] text-[8px]"
                            style={{ boxShadow: "0 5px 15px #0003" }}
                          >
                            <span>● &nbsp; AI Status</span>
                            <strong className="mt-1 block font-bold text-purple-400">Normal</strong>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Status grid — 3 columns */}
                    <div className="grid grid-cols-3 gap-[6px] bg-[#17212e] p-2">
                      {currentControl.stats.map((stat) => (
                        <div key={stat.label} className="rounded-[7px] border border-[#3b495a] bg-[#202b3a] px-[7px] py-[9px]">
                          <p className="mb-[5px] text-[7px] text-[#a6b2c0]">{stat.label}</p>
                          <p className="text-[9px] font-medium text-white">{stat.value}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Footer */}
                  <div className="flex items-center gap-[10px] pb-[7px] pt-[19px] px-1">
                    <span className="flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-[8px] border border-[#435267] text-[#8aaac8]">
                      <ControlIcon className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-[7px] text-[#8b9bae]">{currentControl.tagline}</p>
                      <h3 className="my-1 text-[14px] font-semibold text-white">{currentControl.title}</h3>
                      <p className="text-[9px] text-[#a3afbd]">{currentControl.summary}</p>
                    </div>
                  </div>

                </div>
              )
            })()}
          </ScrollReveal>
        </div>
      </section>

      {/* ─── 7. Competitive Exam Preparation ─── */}
      <section id="exams" className="relative overflow-hidden border-y border-[#e7ebef] bg-white py-16 sm:py-20 lg:py-24">
        <div className="pointer-events-none absolute inset-0 opacity-60" style={{ backgroundImage: "linear-gradient(#e9eef3 1px, transparent 1px), linear-gradient(90deg, #e9eef3 1px, transparent 1px)", backgroundSize: "64px 64px" }} />
        <div className="relative mx-auto grid max-w-[1115px] items-center gap-10 px-5 sm:px-8 lg:grid-cols-[0.72fr_1.28fr] lg:gap-16">
          <ScrollReveal direction="up">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#718096]">
              Specialized Test Creation
            </span>
            <h2 className="mt-5 max-w-[390px] text-3xl font-bold leading-[1.05] tracking-[-0.035em] text-[#324158] sm:text-5xl">
              Built for
              <br />
              Competitive
              <br />
              Exam Preparation.
            </h2>
            <p className="mt-5 max-w-[390px] text-[14px] sm:text-[15px] leading-relaxed text-[#718096]">
              Give organizations a structured way to create practice tests and mock examinations for Class 11th and 12th aspirants.
            </p>
            <div className="mt-6 flex max-w-[420px] flex-wrap gap-2 text-[11px] text-[#718096]">
              {["Chapter-wise tests", "Subject-wise assessments", "Revision tests", "Practice examinations", "Full-length mock tests"].map((item) => (
                <span key={item} className="flex items-center gap-2 rounded-md border border-[#dce3e9] bg-white px-3 py-2">
                  <CheckCircle2 className="h-3 w-3 text-[#718096]" />
                  {item}
                </span>
              ))}
            </div>
          </ScrollReveal>

          <ScrollReveal direction="up" delay={150} className="rounded-2xl border border-[#dce3e9] bg-white p-5 shadow-[0_16px_40px_rgba(47,64,87,0.1)] sm:p-6">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-[16px] font-bold text-[#324158]">Create competitive test</h3>
                <p className="mt-1 text-[9px] text-[#9aa8b6]">Configure examination</p>
              </div>
              <span className="rounded-full border border-[#dce3e9] px-3 py-1 text-[9px] text-[#718096]">Step 3 of 6</span>
            </div>
            <div className="mt-7 flex gap-1">
              {[1, 2, 3, 4, 5, 6].map((step) => <span key={step} className={`h-[3px] flex-1 rounded-full ${step <= 3 ? "bg-[#526982]" : "bg-[#e2e7ec]"}`} />)}
            </div>
            <div className="mt-5 space-y-4 text-[9px] text-[#899aaa]">
              <div>
                <p className="mb-1">Select class</p>
                <div className="grid grid-cols-2 gap-2">
                  {["Class 11", "Class 12"].map((item, index) => <div key={item} className={`rounded-md border px-3 py-3 text-center text-[10px] ${index === 1 ? "border-[#526982] bg-[#f3f5f7] font-medium text-[#324158]" : "border-[#dce3e9] text-[#526982]"}`}>{item}</div>)}
                </div>
              </div>
              <div>
                <p className="mb-1">Select course</p>
                <div className="grid grid-cols-3 gap-2">
                  {["JEE", "MHT-CET", "NEET"].map((item, index) => <div key={item} className={`rounded-md border px-3 py-3 text-center text-[10px] ${index === 0 ? "border-[#526982] bg-[#f3f5f7] font-medium text-[#324158]" : "border-[#dce3e9] text-[#526982]"}`}>{item}</div>)}
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div><p className="mb-1">Subject</p><div className="rounded-md border border-[#dce3e9] px-3 py-3 text-[10px] text-[#526982]">Physics⌄</div></div>
                <div><p className="mb-1">Chapters</p><div className="rounded-md border border-[#dce3e9] px-3 py-3 text-[10px] text-[#526982]">3 selected⌄</div></div>
              </div>
            </div>
            <div className="mt-5 flex items-center justify-between rounded-lg bg-[#f0f3f6] px-3 py-3">
              <div className="flex gap-7 text-[#324158]">
                <span><small className="block text-[8px] text-[#899aaa]">Questions</small><b className="text-[14px]">60</b></span>
                <span><small className="block text-[8px] text-[#899aaa]">Duration</small><b className="text-[14px]">180 min</b></span>
              </div>
              <button type="button" className="rounded-md bg-[#304058] px-4 py-2.5 text-[10px] font-semibold text-white">Continue　→</button>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* ─── 8. Coding Assessments ─── */}
      <section id="coding" className="relative overflow-hidden bg-[#172335] py-12 text-white sm:py-14 lg:py-16">
        <div className="pointer-events-none absolute inset-0 opacity-20" style={{ backgroundImage: "linear-gradient(rgba(165,188,212,.12) 1px, transparent 1px), linear-gradient(90deg, rgba(165,188,212,.12) 1px, transparent 1px)", backgroundSize: "40px 40px" }} />
        <div className="relative mx-auto max-w-[1115px] px-5 sm:px-8">
          <ScrollReveal direction="up" className="max-w-[720px]">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#c2ccda]">
              Coding Assessments
            </span>
            <h2 className="mt-5 text-3xl font-bold leading-[1.08] tracking-[-0.035em] sm:text-5xl">
              Go Beyond Traditional
              <br />
              Multiple-Choice Tests.
            </h2>
            <p className="mt-5 max-w-[650px] text-[14px] sm:text-[15px] leading-relaxed text-[#c4cedb]">
              Assess programming knowledge through dedicated coding question formats and technical assessments.
            </p>
          </ScrollReveal>

          <ScrollReveal direction="up" delay={150} className="mt-10 overflow-hidden rounded-xl border border-[#52657b] bg-[#1d2b3d] shadow-[0_20px_50px_rgba(7,15,27,0.35)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#52657b] bg-[#2b3d55] px-4 sm:px-5 py-3 sm:py-4 text-[10px]">
              <div className="flex items-center gap-3 font-semibold"><span className="rounded bg-[#3a4d66] px-2 py-1">T</span> Technical Assessment</div>
              <div className="flex items-center gap-3 sm:gap-5 text-[#b8c5d2]">Question 2 of 5 <span className="rounded bg-[#172335] px-3 py-1.5 font-semibold text-white">42:18 remaining</span></div>
            </div>
            <div className="grid lg:grid-cols-[0.68fr_1.32fr]">
              <div className="border-b border-[#52657b] p-5 sm:p-8 lg:border-b-0 lg:border-r">
                <p className="text-[9px] uppercase tracking-[0.14em] text-[#9fb1c3]">Problem 02 · 20 marks</p>
                <h3 className="mt-4 sm:mt-5 max-w-[310px] text-xl sm:text-2xl font-medium leading-tight">Find the first non-repeating character</h3>
                <p className="mt-4 sm:mt-5 text-[12px] leading-relaxed text-[#b9c6d3]">
                  Given a string of lowercase characters, return the first character that does not repeat. Return -1 if no such character exists.
                </p>
                <p className="mt-5 sm:mt-6 text-[9px] font-semibold text-white">Example input</p>
                <div className="mt-2 rounded bg-[#2b3d55] px-3 py-2.5 font-mono text-[10px] text-[#d0dbe5]">assessment</div>
                <p className="mt-4 sm:mt-5 text-[9px] font-semibold text-white">Expected output</p>
                <div className="mt-2 rounded bg-[#2b3d55] px-3 py-2.5 font-mono text-[10px] text-[#d0dbe5]">a</div>
                <p className="mt-4 sm:mt-5 text-[9px] font-semibold text-white">Constraints</p>
                <p className="mt-2 text-[10px] text-[#9fb1c3]">1 ≤ string length ≤ 10⁵</p>
              </div>
              <div className="flex flex-col bg-[#121d2c]">
                <div className="flex items-center justify-between border-b border-[#34465c] px-4 sm:px-5 py-3 text-[10px]">
                  <span className="font-semibold">Solution</span>
                  <span className="rounded bg-[#2b3d55] px-3 py-1.5 text-[8px]">JavaScript⌄</span>
                </div>
                <div className="flex-1 space-y-2 p-4 sm:p-5 font-mono text-[10px] leading-relaxed text-[#c6d4e2] overflow-x-auto">
                  <p><span className="mr-4 sm:mr-5 text-[#71869d]">1</span><span className="text-[#d78cff]">function</span> <span className="text-[#7dd3fc]">firstUniqueChar</span>(<span className="text-[#f6c177]">str</span>) &#123;</p>
                  <p><span className="mr-4 sm:mr-5 text-[#71869d]">2</span>  <span className="text-[#d78cff]">const</span> <span className="text-[#7dd3fc]">frequency</span> = &#123;&#125;;</p>
                  <p><span className="mr-4 sm:mr-5 text-[#71869d]">3</span>  <span className="text-[#d78cff]">for</span> (<span className="text-[#d78cff]">const</span> <span className="text-[#f6c177]">char</span> <span className="text-[#d78cff]">of</span> <span className="text-[#f6c177]">str</span>) &#123;</p>
                  <p><span className="mr-4 sm:mr-5 text-[#71869d]">4</span>    <span className="text-[#7dd3fc]">frequency</span>[<span className="text-[#f6c177]">char</span>] = (<span className="text-[#7dd3fc]">frequency</span>[<span className="text-[#f6c177]">char</span>] || <span className="text-[#f6c177]">0</span>) + <span className="text-[#f6c177]">1</span>;</p>
                  <p><span className="mr-4 sm:mr-5 text-[#71869d]">5</span>  &#125;</p>
                  <p><span className="mr-4 sm:mr-5 text-[#71869d]">6</span>  <span className="text-[#d78cff]">return</span> <span className="text-[#f6c177]">str</span>.<span className="text-[#7dd3fc]">split</span>(<span className="text-[#9ee493]">&quot;&quot;</span>).<span className="text-[#7dd3fc]">find</span>(<span className="text-[#f6c177]">char</span> =&gt;</p>
                  <p><span className="mr-4 sm:mr-5 text-[#71869d]">7</span>    <span className="text-[#7dd3fc]">frequency</span>[<span className="text-[#f6c177]">char</span>] === <span className="text-[#f6c177]">1</span>) || <span className="text-[#f6c177]">-1</span>;</p>
                  <p><span className="mr-4 sm:mr-5 text-[#71869d]">8</span>&#125;</p>
                  <p><span className="mr-4 sm:mr-5 text-[#71869d]">9</span></p>
                  <p><span className="mr-4 sm:mr-5 text-[#71869d]">10</span><span className="text-[#8ea2b6]">// Find the first unique character</span></p>
                  <p><span className="mr-4 sm:mr-5 text-[#71869d]">11</span><span className="text-[#d78cff]">const</span> result = <span className="text-[#7dd3fc]">firstUniqueChar</span>(<span className="text-[#9ee493]">&quot;assessment&quot;</span>);</p>
                  <p><span className="mr-4 sm:mr-5 text-[#71869d]">12</span><span className="text-[#7dd3fc]">console</span>.<span className="text-[#7dd3fc]">log</span>(result);</p>
                  <p><span className="mr-4 sm:mr-5 text-[#71869d]">13</span><span className="text-[#8ea2b6]">// Output: a</span></p>
                </div>
                <div className="flex items-center justify-between border-t border-[#34465c] px-4 sm:px-5 py-2.5 text-[9px]">
                  <span className="text-[#8ea2b6]">Saved just now</span>
                  <button type="button" className="rounded bg-white px-3 sm:px-4 py-1.5 sm:py-2 font-semibold text-[#324158]">Submit code　→</button>
                </div>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* ─── 9. Automated Results & Analytics ─── */}
      <section id="analytics" className="relative overflow-hidden border-y border-[#e7ebef] bg-[#f7f9fb] py-16 sm:py-20 lg:py-24">
        <div className="pointer-events-none absolute inset-0 opacity-60" style={{ backgroundImage: "linear-gradient(#e9eef3 1px, transparent 1px), linear-gradient(90deg, #e9eef3 1px, transparent 1px)", backgroundSize: "64px 64px" }} />
        <div className="relative mx-auto max-w-[1115px] px-5 sm:px-8">
          <ScrollReveal direction="up" className="mx-auto max-w-3xl space-y-4 text-center">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#718096]">Automated Results &amp; Analytics</span>
            <h2 className="text-3xl font-bold leading-[1.08] tracking-[-0.035em] text-[#324158] sm:text-5xl">
              Every Result. Every Aspirant.
              <br />
              <span className="font-semibold italic">Every Insight.</span>
            </h2>
            <p className="text-[14px] sm:text-[15px] leading-relaxed text-[#718096]">
              Reduce manual evaluation and understand aspirant performance through organized examination
              <br className="hidden sm:block" /> results and analytics.
            </p>
          </ScrollReveal>

          <ScrollReveal direction="up" delay={150} className="mt-10 overflow-hidden rounded-2xl border border-[#dce3e9] bg-white shadow-[0_16px_40px_rgba(47,64,87,0.1)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5eaee] px-5 sm:px-6 py-4 sm:py-5">
              <div>
                <h3 className="text-[14px] sm:text-[15px] font-bold text-[#324158]">JEE Mock Test — Results</h3>
                <p className="mt-0.5 sm:mt-1 text-[9px] text-[#9aa8b6]">Published on 24 May 2025</p>
              </div>
              <button type="button" className="rounded border border-[#dce3e9] bg-white px-3 py-2 text-[9px] font-medium text-[#526982]">Export report</button>
            </div>
            <div className="grid grid-cols-2 gap-4 sm:gap-5 border-b border-[#e5eaee] px-5 sm:px-6 py-4 sm:py-5 sm:grid-cols-4">
              {[
                ["Class average", "76.4%", "82%"],
                ["Highest score", "94%", "94%"],
                ["Pass rate", "88.2%", "88%"],
                ["Aspirants", "152", "65%"],
              ].map(([label, value, width]) => (
                <div key={label}>
                  <div className="flex items-end justify-between gap-2"><p className="text-[9px] text-[#899aaa]">{label}</p><b className="text-xl sm:text-2xl text-[#324158]">{value}</b></div>
                  <div className="mt-2 h-[3px] rounded-full bg-[#e6ebef]"><div className="h-full bg-[#526982]" style={{ width }} /></div>
                </div>
              ))}
            </div>
            {/* Responsive Table Wrapper */}
            <div className="w-full overflow-x-auto">
              <div className="min-w-[700px]">
                <div className="grid grid-cols-[1.6fr_0.7fr_0.7fr_0.8fr_0.8fr_0.7fr_1fr] border-b border-[#e5eaee] px-5 py-3 text-[8px] text-[#899aaa]">
                  <span>Aspirant</span><span>Obtained</span><span>Total</span><span>Percentage</span><span>Result</span><span>Grade</span><span>Exam date</span>
                </div>
                {[
                  ["AS", "Aarav Sharma", "282", "94%", "A+", "24 May 2025"],
                  ["IK", "Isha Kulkarni", "264", "88%", "A", "24 May 2025"],
                  ["RP", "Rohan Patil", "231", "77%", "B+", "24 May 2025"],
                  ["MJ", "Meera Joshi", "198", "66%", "B", "24 May 2025"],
                ].map(([initials, name, obtained, percentage, grade, date]) => (
                  <div key={name} className="grid grid-cols-[1.6fr_0.7fr_0.7fr_0.8fr_0.8fr_0.7fr_1fr] items-center border-b border-[#edf0f3] px-5 py-3 text-[9px] text-[#526982]">
                    <span className="flex items-center gap-2 font-semibold text-[#324158]"><b className="flex h-6 w-6 items-center justify-center rounded-full bg-[#edf1f4] text-[7px] font-normal">{initials}</b>{name}</span>
                    <span>{obtained}</span><span>300</span><span>{percentage}</span><span><b className="rounded-md bg-[#e7f5ef] px-2 py-1 text-[8px] font-medium text-[#56977b]">Pass</b></span><span>{grade}</span><span>{date}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2 bg-[#f5f7f9] px-5 sm:px-6 py-3 text-[8px] sm:text-[9px] text-[#899aaa]">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              Instant results are available for supported automatically evaluated question types when enabled.
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* ─── 10. Multiple Educational Needs ─── */}
      <section id="solutions" className="relative overflow-hidden border-y border-[#e7ebef] bg-white py-16 sm:py-20 lg:py-24">
        <div className="pointer-events-none absolute inset-0 opacity-60" style={{ backgroundImage: "linear-gradient(#e9eef3 1px, transparent 1px), linear-gradient(90deg, #e9eef3 1px, transparent 1px)", backgroundSize: "64px 64px" }} />
        <div className="relative mx-auto max-w-[1115px] px-5 sm:px-8">
          <ScrollReveal direction="up" className="mx-auto max-w-3xl space-y-4 text-center">
            <h2 className="text-3xl font-bold leading-[1.08] tracking-[-0.035em] text-[#324158] sm:text-5xl">
              One Platform. Multiple
              <br />
              Educational Needs.
            </h2>
            <p className="text-[14px] sm:text-[15px] leading-relaxed text-[#718096]">
              Flexible examination capabilities designed for different learning environments and institutional
              <br className="hidden sm:block" /> requirements.
            </p>
          </ScrollReveal>

          <div className="mt-10 grid gap-3 lg:grid-cols-2">
            {[
              ["01", "JEE / CET / NEET Organizations", "Create chapter-wise practice tests, subject assessments and full-length competitive examination simulations."],
              ["02", "Schools", "Conduct regular academic assessments, unit tests and structured aspirant evaluations."],
              ["03", "Colleges & Universities", "Manage technical assessments, aptitude tests, coding examinations and internal evaluations."],
              ["04", "Training & Assessment Organizations", "Evaluate knowledge, technical capabilities and candidate performance through structured online assessments."],
            ].map(([number, title, description], index) => (
              <ScrollReveal key={title} direction="up" delay={index * 70}>
                <article className="relative min-h-[260px] sm:min-h-[245px] overflow-hidden rounded-xl border border-[#dce3e9] bg-white p-5 shadow-[0_8px_24px_rgba(47,64,87,0.04)]">
                  <span className="absolute left-5 top-0 h-px w-3 bg-[#8da0b3]" />
                  <div className="pr-0 pb-36 sm:pb-0 sm:pr-[46%] h-full">
                    <p className="text-[10px] font-bold tracking-[0.14em] text-[#899aaa]">{number}</p>
                    <h3 className="mt-3 sm:mt-4 text-[16px] sm:text-[18px] font-medium leading-tight text-[#324158]">{title}</h3>
                    <p className="mt-2 sm:mt-3 text-[12px] sm:text-[13px] leading-relaxed text-[#718096]">{description}</p>
                    <span className="absolute bottom-5 left-5 text-[11px] font-semibold text-[#526982]">Learn more　→</span>
                  </div>
                  <div className="absolute bottom-2 right-2 sm:top-2 w-[88%] sm:w-[43%] h-[125px] sm:h-auto rounded-lg border border-[#dce3e9] bg-[#f3f6f8] p-3 overflow-hidden">
                    {index === 0 && <><div className="mb-3 h-3 w-24 rounded bg-[#304058]" /><div className="space-y-2">{["Electrostatics", "Current electricity"].map((item) => <div key={item} className="rounded border border-[#dce3e9] bg-white p-2 text-[8px] text-[#718096]">□ {item}</div>)}</div></>}
                    {index === 1 && <><div className="mb-4 h-3 w-20 rounded bg-[#304058]" /><p className="text-[9px] font-semibold text-[#324158]">Which organelle is known as the powerhouse of the cell?</p><div className="mt-3 space-y-2">{["Nucleus", "Mitochondria", "Ribosome"].map((item) => <div key={item} className="rounded border border-[#cbd6df] bg-white p-2 text-[8px] text-[#718096]">{item}</div>)}</div></>}
                    {index === 2 && <div className="h-full rounded bg-[#1d2b3d] p-3 font-mono text-[8px] leading-relaxed text-[#9ee493]"><p>1 function findResult(data) &#123;</p><p>2 const values = data.map</p><p>3 item.score();</p><p>4 return Math.max(...values)</p><p>5 &#125;</p></div>}
                    {index === 3 && <><p className="text-2xl font-bold text-[#324158]">82%</p><p className="text-[8px] text-[#899aaa]">Average score</p><div className="mt-8 flex h-16 items-end gap-1">{[35, 55, 42, 68, 52, 78, 60].map((height, bar) => <span key={bar} className="flex-1 bg-[#718198]" style={{ height: `${height}%` }} />)}</div><p className="mt-2 text-[8px] text-[#899aaa]">Completed　　　　　　 124 candidates</p></>}
                  </div>
                </article>
              </ScrollReveal>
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

      {/* ─── 12. Institutional CTA Section ─── */}
      <section id="institutes" className="relative overflow-hidden border-t border-[#e7ebef] bg-white py-16 sm:py-20 lg:py-24">
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            backgroundImage: "linear-gradient(#e9eef3 1px, transparent 1px), linear-gradient(90deg, #e9eef3 1px, transparent 1px)",
            backgroundSize: "48px 48px",
          }}
        />
        <div className="relative mx-auto grid max-w-[1140px] items-center gap-10 px-6 sm:px-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-14">
          <ScrollReveal direction="up">
            <span className="text-[12px] font-bold uppercase tracking-[0.16em] text-[#64748b]">
              Start Your Transformation
            </span>
            <h2 className="mt-5 text-3xl sm:text-5xl lg:text-[50px] font-extrabold leading-[1.08] tracking-[-0.035em] text-[#324158]">
              Ready to Transform the Way
              <br />
              You Conduct Examinations?
            </h2>
            <p className="mt-6 max-w-[500px] text-[15px] leading-relaxed text-[#64748b] sm:text-base">
              Experience a smarter, more secure and efficient examination management platform built for modern educational organizations.
            </p>
          </ScrollReveal>

          {/* 3D Dashboard Mockup Card */}
          <ScrollReveal direction="up" delay={150} className="relative flex items-center justify-center py-4">
            <div className="relative w-full max-w-[390px] -rotate-[3.5deg] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_25px_50px_-12px_rgba(15,23,42,0.18),0_0_0_1px_rgba(226,232,240,0.9)] transition-transform duration-300 hover:rotate-0">
              <div className="flex min-h-[225px]">
                {/* Mini Sidebar */}
                <aside className="w-[72px] shrink-0 bg-[#0f172a] px-2.5 py-3 text-slate-300 border-r border-slate-800">
                  <div className="flex items-center gap-1.5 text-[7px] font-bold text-white">
                    <span className="flex h-3.5 w-3.5 items-center justify-center rounded bg-white text-[8px] font-black text-[#324158] shadow-xs">
                      T
                    </span>
                    <span className="tracking-wider font-extrabold text-white">TESTRO</span>
                  </div>
                  <div className="mt-4 space-y-1.5 text-[6.5px]">
                    <span className="block rounded bg-[#445872] px-1.5 py-1 font-bold text-white">Dashboard</span>
                    <span className="block px-1.5 py-0.5 text-slate-300 font-medium hover:text-white">Exams</span>
                    <span className="block px-1.5 py-0.5 text-slate-300 font-medium hover:text-white">Questions</span>
                    <span className="block px-1.5 py-0.5 text-slate-300 font-medium hover:text-white">Aspirants</span>
                    <span className="block px-1.5 py-0.5 text-slate-300 font-medium hover:text-white">Analytics</span>
                  </div>
                </aside>

                {/* Mini Content Area */}
                <div className="flex-1 bg-[#f8fafc] p-3 text-[#324158]">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2 text-[7px] text-slate-600">
                    <b className="font-extrabold text-[#324158]">Dashboard</b>
                    <span className="font-medium text-[#324158]">Good morning, Admin</span>
                    <span className="h-2.5 w-2.5 rounded-full bg-[#324158]" />
                  </div>

                  {/* Metric Tiles */}
                  <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                    {["248", "12", "4,826", "1,842"].map((val) => (
                      <span key={val} className="rounded border border-slate-200 bg-white p-1.5 text-center text-[9px] font-black text-[#324158] shadow-2xs">
                        {val}
                      </span>
                    ))}
                  </div>

                  {/* 2-Col Widgets */}
                  <div className="mt-2.5 grid grid-cols-[1.4fr_1fr] gap-2">
                    {/* Left: Recent Contributions / Exams */}
                    <div className="rounded border border-slate-200 bg-white p-2 shadow-2xs">
                      <span className="block text-[6.5px] font-bold text-[#324158]">Recent examinations</span>
                      <div className="mt-2 space-y-1.5">
                        <span className="block h-1 w-full rounded-full bg-[#324158]/70" />
                        <span className="block h-1 w-[80%] rounded-full bg-[#324158]/40" />
                        <span className="block h-1 w-[60%] rounded-full bg-slate-300" />
                      </div>
                    </div>

                    {/* Right: Circular Progress Ring */}
                    <div className="flex flex-col items-center justify-center rounded border border-slate-200 bg-white p-2 shadow-2xs">
                      <span className="text-[6.5px] font-bold text-[#324158]">Result overview</span>
                      <div className="relative mt-1 flex h-10 w-10 items-center justify-center rounded-full border-[3.5px] border-slate-200 border-t-[#324158] border-r-[#324158] text-[8px] font-black text-[#324158]">
                        84%
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* ─── Modern Deep Dark Footer ─── */}
      <footer className="border-t border-[#182333] bg-[#0c1524] pt-16 pb-12 text-[#8c9bab]">
        <div className="mx-auto max-w-[1140px] px-6 sm:px-8">
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:grid-cols-[1.5fr_1fr_1fr_1fr_1.1fr] lg:gap-10">
            {/* Brand Column */}
            <div className="col-span-2 sm:col-span-3 lg:col-span-1">
              <div className="flex items-center gap-2.5">
                <svg
                  className="h-8 w-8 shrink-0"
                  viewBox="0 0 44 44"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d="M0 12C0 5.37258 5.37258 0 12 0H32C38.6274 0 44 5.37258 44 12V32C44 38.6274 38.6274 44 32 44H3C1.34315 44 0 42.6569 0 41V12Z"
                    fill="white"
                  />
                  <path
                    d="M15.5 13.5H28.5V17.5H24V28.5H20V17.5H15.5V13.5Z"
                    fill="#0c1524"
                  />
                </svg>
                <div>
                  <span className="block text-[14px] font-bold tracking-wider text-white">
                    TESTRO
                  </span>
                  <span className="block text-[7.5px] font-semibold tracking-[0.3em] text-[#64748b]">
                    LAB
                  </span>
                </div>
              </div>
              <p className="mt-4 max-w-[240px] text-[12px] leading-relaxed text-[#8c9bab]">
                An integrated AI-powered examination and assessment management platform by Progrentures Solution Pvt. Ltd.
              </p>
            </div>

            {/* Platform */}
            <div>
              <h3 className="text-[12px] font-bold tracking-wider text-white">Platform</h3>
              <div className="mt-4 space-y-2.5 text-[11px]">
                <Link href="#features" className="block text-[#8c9bab] transition-colors hover:text-white">Features</Link>
                <Link href="#workflow" className="block text-[#8c9bab] transition-colors hover:text-white">AI Question Generation</Link>
                <Link href="#workflow" className="block text-[#8c9bab] transition-colors hover:text-white">Exam Management</Link>
                <Link href="#coding" className="block text-[#8c9bab] transition-colors hover:text-white">Online Assessments</Link>
                <Link href="#security" className="block text-[#8c9bab] transition-colors hover:text-white">Proctoring &amp; Security</Link>
                <Link href="#analytics" className="block text-[#8c9bab] transition-colors hover:text-white">Analytics</Link>
              </div>
            </div>

            {/* Solutions */}
            <div>
              <h3 className="text-[12px] font-bold tracking-wider text-white">Solutions</h3>
              <div className="mt-4 space-y-2.5 text-[11px]">
                <Link href="#exams" className="block text-[#8c9bab] transition-colors hover:text-white">Organizations</Link>
                <Link href="#solutions" className="block text-[#8c9bab] transition-colors hover:text-white">Schools</Link>
                <Link href="#solutions" className="block text-[#8c9bab] transition-colors hover:text-white">Colleges</Link>
                <Link href="#exams" className="block text-[#8c9bab] transition-colors hover:text-white">JEE / CET / NEET</Link>
              </div>
            </div>

            {/* Company */}
            <div>
              <h3 className="text-[12px] font-bold tracking-wider text-white">Company</h3>
              <div className="mt-4 space-y-2.5 text-[11px]">
                <Link href="#about" className="block text-[#8c9bab] transition-colors hover:text-white">About Us</Link>
                <Link href="#pricing" className="block text-[#8c9bab] transition-colors hover:text-white">Pricing</Link>
                <Link href="https://progrentures.com/#contact" target="_blank" className="block text-[#8c9bab] transition-colors hover:text-white">Contact</Link>
                <button
                  type="button"
                  onClick={() => window.open("https://wa.me/919309470958", "_blank")}
                  className="block text-[#8c9bab] transition-colors hover:text-white cursor-pointer"
                >
                  Schedule a Demo
                </button>
              </div>
            </div>

            {/* Contact */}
            <div>
              <h3 className="text-[12px] font-bold tracking-wider text-white">Contact</h3>
              <div className="mt-4 space-y-3 text-[11px]">
                <button
                  type="button"
                  onClick={() => window.open("https://wa.me/919309470958", "_blank")}
                  className="flex items-center gap-2 text-[#8c9bab] transition-colors hover:text-white cursor-pointer"
                >
                  <Phone className="h-3.5 w-3.5 shrink-0 text-[#8c9bab]" />
                  <span>9309470958</span>
                </button>
                <a
                  href="mailto:hello@progrentures.com"
                  className="flex items-center gap-2 text-[#8c9bab] transition-colors hover:text-white"
                >
                  <Mail className="h-3.5 w-3.5 shrink-0 text-[#8c9bab]" />
                  <span>hello@progrentures.com</span>
                </a>
                <a
                  href="https://www.progrentures.com"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 text-[#8c9bab] transition-colors hover:text-white"
                >
                  <Globe className="h-3.5 w-3.5 shrink-0 text-[#8c9bab]" />
                  <span>www.progrentures.com</span>
                </a>
              </div>
            </div>
          </div>

          {/* Divider Line */}
          <div className="mt-14 border-t border-[#1a2638]" />

          {/* Bottom Copyright & Legal Links */}
          <div className="mt-6 flex flex-col items-center justify-between gap-3 text-[11px] text-[#6b7c93] sm:flex-row">
            <p>© 2026 Progrentures Solution Pvt. Ltd. All rights reserved.</p>
            <div className="flex items-center gap-6">
              <a href="#" className="transition-colors hover:text-white">Privacy Policy</a>
              <a href="#" className="transition-colors hover:text-white">Terms &amp; Conditions</a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}
