"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import {
  Building2,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  KeyRound,
  Layers,
  Loader2,
  Mail,
  Plus,
  Search,
  Trash2,
  Users,
  X,
  XCircle,
} from "lucide-react"
import { toast } from "sonner"

interface DepartmentItem {
  _id: string
  name: string
  code: string
  description?: string
  instituteId: string
  hodName: string
  hodEmail: string
  hodPassword?: string
  status: "active" | "suspended"
  limits?: {
    maxStudents?: number
    maxExams?: number
  }
  usage: {
    studentsEnrolled: number
    examsCreated: number
    activeExams: number
    totalAttempts: number
  }
  createdAt?: string
}

interface CollegeSummary {
  id: string
  name: string
  code: string
  maxDepartments: number
  maxStudents: number
  maxExams: number
  totalStudents: number
  totalExams: number
}

export default function CollegeDepartmentsPage() {
  const [college, setCollege] = useState<CollegeSummary | null>(null)
  const [departments, setDepartments] = useState<DepartmentItem[]>([])
  const [loading, setLoading] = useState(true)
  const [accessError, setAccessError] = useState("")
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "suspended">("all")
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, boolean>>({})

  // Create Modal
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState("")
  const [formName, setFormName] = useState("")
  const [formCode, setFormCode] = useState("")
  const [formDescription, setFormDescription] = useState("")
  const [formHodName, setFormHodName] = useState("")
  const [formEmail, setFormEmail] = useState("")
  const [formPassword, setFormPassword] = useState("")
  const [showCreatePw, setShowCreatePw] = useState(false)
  const [formMaxStudents, setFormMaxStudents] = useState("200")
  const [formMaxExams, setFormMaxExams] = useState("50")

  // Edit Modal
  const [editingDept, setEditingDept] = useState<DepartmentItem | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)
  const [editError, setEditError] = useState("")
  const [editName, setEditName] = useState("")
  const [editCode, setEditCode] = useState("")
  const [editDescription, setEditDescription] = useState("")
  const [editHodName, setEditHodName] = useState("")
  const [editEmail, setEditEmail] = useState("")
  const [editPassword, setEditPassword] = useState("")
  const [showEditPw, setShowEditPw] = useState(false)
  const [editStatus, setEditStatus] = useState<"active" | "suspended">("active")
  const [editMaxStudents, setEditMaxStudents] = useState("")
  const [editMaxExams, setEditMaxExams] = useState("")

  // Delete Modal
  const [deleteTarget, setDeleteTarget] = useState<DepartmentItem | null>(null)
  const [deleting, setDeleting] = useState(false)

  const loadDepartments = async () => {
    try {
      setLoading(true)
      setAccessError("")
      const res = await fetch("/api/admin/departments", { credentials: "include" })
      const data = await res.json()
      if (!res.ok) {
        setAccessError(data.error || "Unable to load departments.")
        return
      }
      setCollege(data.college || null)
      setDepartments(Array.isArray(data.departments) ? data.departments : [])
    } catch {
      setAccessError("Network error while loading departments.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadDepartments()
  }, [])

  const departmentPortalUrl =
    typeof window !== "undefined" ? `${window.location.origin}/department/login` : "/department/login"

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success(`${label} copied to clipboard!`)
    } catch {
      toast.error("Failed to copy to clipboard.")
    }
  }

  const copyDepartmentCredentials = async (dept: DepartmentItem) => {
    const snippet = [
      `College: ${college?.name || "College"} (${college?.code || ""})`,
      `Department: ${dept.name} (${dept.code})`,
      `Login URL: ${departmentPortalUrl}`,
      `Email: ${dept.hodEmail}`,
      `Password: ${dept.hodPassword || "(reset in College Portal)"}`,
    ].join("\n")
    await copyText(snippet, "Department login credentials")
  }

  const filteredDepartments = useMemo(() => {
    const q = search.trim().toLowerCase()
    return departments.filter((dept) => {
      const matchesStatus = statusFilter === "all" || dept.status === statusFilter
      if (!matchesStatus) return false
      if (!q) return true
      return (
        dept.name.toLowerCase().includes(q) ||
        dept.code.toLowerCase().includes(q) ||
        dept.hodName.toLowerCase().includes(q) ||
        dept.hodEmail.toLowerCase().includes(q)
      )
    })
  }, [departments, search, statusFilter])

  const quotaUsed = departments.length
  const maxDepartments = college?.maxDepartments ?? 10
  const isDeptQuotaFull = quotaUsed >= maxDepartments
  const activeCount = departments.filter((d) => d.status === "active").length

  const handleCreateDepartment = async (e: React.FormEvent) => {
    e.preventDefault()
    setCreateError("")
    setCreating(true)
    try {
      const res = await fetch("/api/admin/departments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formName,
          code: formCode,
          description: formDescription,
          hodName: formHodName,
          email: formEmail,
          password: formPassword,
          maxStudents: formMaxStudents ? Number(formMaxStudents) : undefined,
          maxExams: formMaxExams ? Number(formMaxExams) : undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setCreateError(data.error || "Failed to create department.")
        return
      }
      toast.success(`Department "${data.department?.name || formName}" created!`)
      setShowCreateModal(false)
      setFormName("")
      setFormCode("")
      setFormDescription("")
      setFormHodName("")
      setFormEmail("")
      setFormPassword("")
      setShowCreatePw(false)
      setFormMaxStudents("200")
      setFormMaxExams("50")
      await loadDepartments()
    } catch {
      setCreateError("Failed to create department.")
    } finally {
      setCreating(false)
    }
  }

  const openEditModal = (dept: DepartmentItem) => {
    setEditingDept(dept)
    setEditName(dept.name)
    setEditCode(dept.code)
    setEditDescription(dept.description || "")
    setEditHodName(dept.hodName || "")
    setEditEmail(dept.hodEmail || "")
    setEditPassword("")
    setShowEditPw(false)
    setEditStatus(dept.status === "suspended" ? "suspended" : "active")
    setEditMaxStudents(dept.limits?.maxStudents ? String(dept.limits.maxStudents) : "")
    setEditMaxExams(dept.limits?.maxExams ? String(dept.limits.maxExams) : "")
    setEditError("")
  }

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingDept) return
    setEditError("")
    if (editPassword.trim() && editPassword.trim().length < 6) {
      setEditError("Password must be at least 6 characters.")
      return
    }
    setSavingEdit(true)
    try {
      const res = await fetch(`/api/admin/departments/${editingDept._id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName,
          code: editCode,
          description: editDescription,
          hodName: editHodName,
          email: editEmail,
          ...(editPassword.trim() ? { password: editPassword.trim() } : {}),
          status: editStatus,
          limits: {
            maxStudents: editMaxStudents ? Number(editMaxStudents) : undefined,
            maxExams: editMaxExams ? Number(editMaxExams) : undefined,
          },
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setEditError(data.error || "Failed to update department.")
        return
      }
      toast.success("Department updated successfully.")
      setEditingDept(null)
      await loadDepartments()
    } catch {
      setEditError("Failed to update department.")
    } finally {
      setSavingEdit(false)
    }
  }

  const handleToggleStatus = async (dept: DepartmentItem) => {
    const nextStatus = dept.status === "active" ? "suspended" : "active"
    try {
      const res = await fetch(`/api/admin/departments/${dept._id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || "Failed to update status")
        return
      }
      toast.success(`Department ${nextStatus === "active" ? "activated" : "suspended"}.`)
      await loadDepartments()
    } catch {
      toast.error("Failed to update department status.")
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      const res = await fetch(`/api/admin/departments/${deleteTarget._id}`, { method: "DELETE" })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || "Failed to delete department")
        return
      }
      toast.success("Department deleted.")
      setDeleteTarget(null)
      await loadDepartments()
    } catch {
      toast.error("Failed to delete department.")
    } finally {
      setDeleting(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#324158]" />
      </div>
    )
  }

  if (accessError) {
    return (
      <div className="p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-2xl rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
          <h2 className="text-base font-bold text-amber-900">Departments Module Restricted</h2>
          <p className="mt-1 text-xs text-amber-800">{accessError}</p>
          <Link
            href="/admin"
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#324158] px-4 py-2 text-xs font-semibold text-white"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200/80">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900">
              Academic Departments
            </h1>
            {college && (
              <span className="rounded-lg bg-[#324158]/8 border border-[#324158]/20 px-2.5 py-0.5 text-[11px] font-semibold text-[#324158]">
                {college.name} ({college.code})
              </span>
            )}
          </div>
          <p className="mt-1 text-xs sm:text-sm text-slate-500">
            Create departments, assign HOD / coordinator credentials, and monitor every department&apos;s exams, students &amp; results.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => copyText(departmentPortalUrl, "Department login URL")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#324158] hover:bg-slate-50 shadow-2xs transition-colors cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>Copy Department Login URL</span>
          </button>

          <button
            type="button"
            disabled={isDeptQuotaFull}
            onClick={() => {
              setCreateError("")
              setShowCreateModal(true)
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2D3A4A] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1e2834] shadow-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Add Department</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4.5 rounded-2xl bg-white border border-slate-200/90 shadow-xs hover:border-[#324158]/40 hover:shadow-sm transition-all">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-1.5">
            <span>Departments Used</span>
            <div className="w-8 h-8 rounded-xl bg-[#324158]/8 text-[#324158] flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-[#324158]">
            {quotaUsed}{" "}
            <span className="text-xs font-medium text-slate-400">/ {maxDepartments}</span>
          </div>
          <span className="text-[11px] text-slate-400 font-medium mt-1 inline-block">
            Allocated department slots
          </span>
        </div>

        <div className="p-4.5 rounded-2xl bg-white border border-slate-200/90 shadow-xs hover:border-[#324158]/40 hover:shadow-sm transition-all">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-1.5">
            <span>Active Departments</span>
            <div className="w-8 h-8 rounded-xl bg-[#324158]/8 text-[#324158] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-[#324158]">{activeCount}</div>
          <span className="text-[11px] text-slate-500 font-medium mt-1 inline-block">
            {Math.max(0, quotaUsed - activeCount)} Suspended
          </span>
        </div>

        <div className="p-4.5 rounded-2xl bg-white border border-slate-200/90 shadow-xs hover:border-[#324158]/40 hover:shadow-sm transition-all">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-1.5">
            <span>College Students</span>
            <div className="w-8 h-8 rounded-xl bg-[#324158]/8 text-[#324158] flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-[#324158]">
            {college?.totalStudents || 0}{" "}
            <span className="text-xs font-medium text-slate-400">/ {college?.maxStudents ?? 100}</span>
          </div>
          <span className="text-[11px] text-slate-400 font-medium mt-1 inline-block">
            Across all departments
          </span>
        </div>

        <div className="p-4.5 rounded-2xl bg-white border border-slate-200/90 shadow-xs hover:border-[#324158]/40 hover:shadow-sm transition-all">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-1.5">
            <span>Department Exams</span>
            <div className="w-8 h-8 rounded-xl bg-[#324158]/8 text-[#324158] flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-bold text-[#324158]">
            {college?.totalExams || 0}{" "}
            <span className="text-xs font-medium text-slate-400">/ {college?.maxExams ?? 20}</span>
          </div>
          <span className="text-[11px] text-slate-400 font-medium mt-1 inline-block">
            Published &amp; draft papers
          </span>
        </div>
      </div>

      {/* Filters & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-white border border-slate-200/80 shadow-xs">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search department name, code, HOD or email..."
            className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-8 text-xs sm:text-[13px] text-[#324158] placeholder:text-slate-400 focus:border-[#324158] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#324158]/10 transition-all"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              title="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50/70 p-1 self-start sm:self-auto">
          {(["all", "active", "suspended"] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold capitalize transition-all cursor-pointer ${
                statusFilter === status
                  ? "bg-[#324158] text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-white/80"
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {/* Department Grid */}
      {filteredDepartments.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-2xs">
          <Building2 className="mx-auto h-9 w-9 text-slate-400" />
          <h3 className="mt-3 text-sm font-bold text-[#324158]">
            {departments.length === 0 ? "No Departments Created Yet" : "No Matching Departments"}
          </h3>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            {departments.length === 0
              ? "Add your college departments (e.g. CSE, ECE, Mechanical). Each department gets its own HOD login at /department/login."
              : "Try clearing your search or changing the status filter."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredDepartments.map((dept) => {
            const deptMaxStu = dept.limits?.maxStudents ?? college?.maxStudents ?? 200
            const deptMaxEx = dept.limits?.maxExams ?? college?.maxExams ?? 50
            const showPw = Boolean(revealedPasswords[dept._id])

            return (
              <div
                key={dept._id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition-all hover:border-[#324158]/40 hover:shadow-md"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-[#324158] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                          {dept.code}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            dept.status === "active"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-rose-50 text-rose-700 border border-rose-200"
                          }`}
                        >
                          {dept.status === "active" ? "Active" : "Suspended"}
                        </span>
                      </div>
                      <h3 className="mt-2 truncate text-base font-bold text-[#324158]">{dept.name}</h3>
                      {dept.description && (
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">{dept.description}</p>
                      )}
                    </div>
                  </div>

                  {/* HOD Login Box */}
                  <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#324158] flex items-center gap-1.5 min-w-0 truncate">
                        <GraduationCap className="h-3.5 w-3.5 text-[#324158] shrink-0" />
                        <span className="truncate">{dept.hodName}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => copyDepartmentCredentials(dept)}
                        className="inline-flex items-center gap-1 rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-[#324158] hover:bg-slate-100 cursor-pointer shrink-0"
                      >
                        <Copy className="h-3 w-3" />
                        Copy Login
                      </button>
                    </div>
                    <p className="flex items-center gap-1.5 text-slate-600 truncate">
                      <Mail className="h-3 w-3 shrink-0 text-slate-400" />
                      <span className="truncate">{dept.hodEmail}</span>
                    </p>
                    <div className="flex items-center justify-between text-slate-600">
                      <span className="flex items-center gap-1.5 font-mono">
                        <KeyRound className="h-3 w-3 shrink-0 text-slate-400" />
                        {showPw ? dept.hodPassword || "••••••••" : "••••••••"}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setRevealedPasswords((prev) => ({ ...prev, [dept._id]: !prev[dept._id] }))
                        }
                        className="text-slate-400 hover:text-slate-700 cursor-pointer"
                        title={showPw ? "Hide password" : "Show password"}
                      >
                        {showPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>

                  {/* Usage stats */}
                  <div className="mt-3.5 grid grid-cols-3 gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 text-center">
                    <div>
                      <p className="text-[10px] font-semibold uppercase text-slate-400">Students</p>
                      <p className="text-xs font-bold text-[#324158]">
                        {dept.usage.studentsEnrolled}
                        <span className="text-[10px] font-normal text-slate-400">/{deptMaxStu}</span>
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase text-slate-400">Exams</p>
                      <p className="text-xs font-bold text-[#324158]">
                        {dept.usage.examsCreated}
                        <span className="text-[10px] font-normal text-slate-400">/{deptMaxEx}</span>
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase text-slate-400">Attempts</p>
                      <p className="text-xs font-bold text-[#324158]">{dept.usage.totalAttempts}</p>
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <Link
                    href={`/admin/departments/${dept._id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#324158] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1e2834] transition-colors"
                  >
                    <span>Inspect Activity</span>
                    <ExternalLink className="h-3 w-3" />
                  </Link>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(dept)}
                      className="rounded-lg border border-gray-200 p-1.5 text-gray-600 hover:bg-gray-100 cursor-pointer"
                      title="Edit department"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(dept)}
                      className="rounded-lg border border-gray-200 p-1.5 text-gray-600 hover:bg-gray-100 cursor-pointer"
                      title={dept.status === "active" ? "Suspend department" : "Activate department"}
                    >
                      {dept.status === "active" ? (
                        <XCircle className="h-3.5 w-3.5 text-amber-600" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(dept)}
                      className="rounded-lg border border-gray-200 p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Delete department"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Create Department Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
              <div>
                <h2 className="text-sm font-bold text-[#324158]">Add College Department</h2>
                <p className="text-[11px] text-gray-400">
                  Creates a dedicated department login for /department/login
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateDepartment} className="p-5 space-y-3.5 text-xs">
              {createError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-red-600 font-medium">
                  {createError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-gray-700 mb-1">Department Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Computer Science & Engineering"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 focus:border-[#324158] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Dept Code *</label>
                  <input
                    type="text"
                    required
                    placeholder="CSE"
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value.toUpperCase())}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 uppercase font-mono focus:border-[#324158] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Description</label>
                <input
                  type="text"
                  placeholder="Optional overview (e.g. B.Tech CSE & AI programs)"
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 px-3 py-2 focus:border-[#324158] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">HOD / Coordinator Name</label>
                  <input
                    type="text"
                    placeholder="Prof. Meera Deshmukh"
                    value={formHodName}
                    onChange={(e) => setFormHodName(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 focus:border-[#324158] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Department Login Email *</label>
                  <input
                    type="email"
                    required
                    placeholder="cse@college.edu"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 focus:border-[#324158] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Password *</label>
                  <div className="relative">
                    <input
                      type={showCreatePw ? "text" : "password"}
                      required
                      minLength={6}
                      placeholder="Min 6 chars"
                      value={formPassword}
                      onChange={(e) => setFormPassword(e.target.value)}
                      className="w-full rounded-lg border border-gray-200 px-3 py-2 pr-8 focus:border-[#324158] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCreatePw((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 cursor-pointer"
                    >
                      {showCreatePw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Max Students</label>
                  <input
                    type="number"
                    min={1}
                    value={formMaxStudents}
                    onChange={(e) => setFormMaxStudents(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 focus:border-[#324158] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Max Exams</label>
                  <input
                    type="number"
                    min={1}
                    value={formMaxExams}
                    onChange={(e) => setFormMaxExams(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 focus:border-[#324158] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-lg border border-gray-200 px-4 py-2 font-medium text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2D3A4A] px-4 py-2 font-semibold text-white hover:bg-[#1e2834] cursor-pointer disabled:opacity-60"
                >
                  {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Create Department
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Department Modal */}
      {editingDept && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
              <h2 className="text-sm font-bold text-[#324158]">Edit Department: {editingDept.name}</h2>
              <button
                type="button"
                onClick={() => setEditingDept(null)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-5 space-y-3.5 text-xs">
              {editError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-red-600 font-medium">
                  {editError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-gray-700 mb-1">Department Name *</label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 focus:border-[#324158] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Dept Code *</label>
                  <input
                    type="text"
                    required
                    value={editCode}
                    onChange={(e) => setEditCode(e.target.value.toUpperCase())}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 uppercase font-mono focus:border-[#324158] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">HOD Name</label>
                  <input
                    type="text"
                    value={editHodName}
                    onChange={(e) => setEditHodName(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 focus:border-[#324158] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Coordinator Email *</label>
                  <input
                    type="email"
                    required
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 focus:border-[#324158] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Reset Password (optional)</label>
                  <div className="relative">
                    <input
                      type={showEditPw ? "text" : "password"}
                      placeholder="Leave blank to keep current"
                      value={editPassword}
                      onChange={(e) => setEditPassword(e.target.value)}
                      className="w-full rounded-lg border border-gray-200 px-3 py-2 pr-8 focus:border-[#324158] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEditPw((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 cursor-pointer"
                    >
                      {showEditPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Status</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as "active" | "suspended")}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 bg-white focus:border-[#324158] focus:outline-none"
                  >
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Max Students Cap</label>
                  <input
                    type="number"
                    min={1}
                    placeholder="College default"
                    value={editMaxStudents}
                    onChange={(e) => setEditMaxStudents(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 focus:border-[#324158] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Max Exams Cap</label>
                  <input
                    type="number"
                    min={1}
                    placeholder="College default"
                    value={editMaxExams}
                    onChange={(e) => setEditMaxExams(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 focus:border-[#324158] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setEditingDept(null)}
                  className="rounded-lg border border-gray-200 px-4 py-2 font-medium text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2D3A4A] px-4 py-2 font-semibold text-white hover:bg-[#1e2834] cursor-pointer disabled:opacity-60"
                >
                  {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <h3 className="text-sm font-bold text-rose-700">Delete Department?</h3>
            <p className="text-xs text-gray-600 leading-relaxed">
              Deleting <strong>{deleteTarget.name}</strong> ({deleteTarget.code}) will permanently remove its HOD login, department exams, attempts, and enrolled students in this department.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-gray-200 px-4 py-2 text-xs font-medium text-gray-600 hover:bg-gray-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer disabled:opacity-60"
              >
                {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

