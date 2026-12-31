"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Mail,
  MoreVertical,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
  XCircle,
} from "lucide-react"
import { toast } from "sonner"
import {
  COMPETITIVE_SUBJECT_OPTIONS,
  normalizeCompetitiveSubjects,
  type TeamPermissions,
} from "@/lib/tenantScope"

interface TeamMemberItem {
  _id: string
  name: string
  email: string
  designation?: string
  status: "active" | "deactivated"
  teamPassword?: string
  teamPermissions: TeamPermissions
  createdAt?: string
  examStats: {
    total: number
    active: number
    bySection: {
      exam: number
      entrance: number
      other: number
    }
  }
}

interface OrganizationSummary {
  id: string
  name: string
  code: string
  maxExams: number
  totalExams: number
  isExpired?: boolean
  availablePermissions: TeamPermissions
}

const EMPTY_PERMS: TeamPermissions = {
  examAccess: true,
  competitiveAccess: false,
  competitiveSubjects: [],
  otherExamsAccess: false,
  aspirantsAccess: false,
  resultsAccess: true,
}

type BooleanTeamPermissionKey =
  | "examAccess"
  | "competitiveAccess"
  | "otherExamsAccess"
  | "aspirantsAccess"
  | "resultsAccess"

const EXAM_PERMISSION_OPTIONS: Array<{
  key: BooleanTeamPermissionKey
  title: string
  description: string
  group: "exam" | "workspace"
  icon: typeof FileText
}> = [
  {
    key: "examAccess",
    title: "Exam Section (Standard Exam Creation)",
    description: "Create & manage custom tests, PDF/AI paper uploads, coding & descriptive exams.",
    group: "exam",
    icon: FileText,
  },
  {
    key: "competitiveAccess",
    title: "Entrance Exams Generator",
    description: "Create NEET, JEE Main/Advanced, MHT-CET & CBSE Board mock tests using AI.",
    group: "exam",
    icon: GraduationCap,
  },
  {
    key: "otherExamsAccess",
    title: "Other Exams",
    description: "Create UPSC, SSC, Banking & competitive government exams using the Other Exams studio.",
    group: "exam",
    icon: Layers,
  },
  {
    key: "aspirantsAccess",
    title: "Aspirants Management",
    description: "Add, import, edit, and manage enrolled organization aspirants.",
    group: "workspace",
    icon: Users,
  },
  {
    key: "resultsAccess",
    title: "Results & Manual Evaluation",
    description: "View, grade, publish, and export student results for exams created by this member.",
    group: "workspace",
    icon: ShieldCheck,
  },
]

export default function OrganizationTeamPage() {
  const [organization, setOrganization] = useState<OrganizationSummary | null>(null)
  const [members, setMembers] = useState<TeamMemberItem[]>([])
  const [loading, setLoading] = useState(true)
  const [accessError, setAccessError] = useState("")
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "deactivated">("all")
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, boolean>>({})

  // Create Modal state
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState("")
  const [formName, setFormName] = useState("")
  const [formDesignation, setFormDesignation] = useState("")
  const [formEmail, setFormEmail] = useState("")
  const [formPassword, setFormPassword] = useState("")
  const [showCreatePw, setShowCreatePw] = useState(false)
  const [formPermissions, setFormPermissions] = useState<TeamPermissions>(EMPTY_PERMS)

  // Edit Modal state
  const [editingMember, setEditingMember] = useState<TeamMemberItem | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)
  const [editError, setEditError] = useState("")
  const [editName, setEditName] = useState("")
  const [editDesignation, setEditDesignation] = useState("")
  const [editEmail, setEditEmail] = useState("")
  const [editPassword, setEditPassword] = useState("")
  const [showEditPw, setShowEditPw] = useState(false)
  const [editStatus, setEditStatus] = useState<"active" | "deactivated">("active")
  const [editPermissions, setEditPermissions] = useState<TeamPermissions>(EMPTY_PERMS)

  // Delete confirmation modal
  const [deletingMember, setDeletingMember] = useState<TeamMemberItem | null>(null)
  const [deleting, setDeleting] = useState(false)

  // Three-dot menu & Full Profile modal
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const [viewingMember, setViewingMember] = useState<TeamMemberItem | null>(null)

  useEffect(() => {
    if (!openMenuId) return
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      if (!target?.closest("[data-team-menu-root]")) {
        setOpenMenuId(null)
      }
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenuId(null)
    }
    document.addEventListener("mousedown", handleOutside)
    document.addEventListener("keydown", handleKey)
    return () => {
      document.removeEventListener("mousedown", handleOutside)
      document.removeEventListener("keydown", handleKey)
    }
  }, [openMenuId])

  const loadTeam = async () => {
    setLoading(true)
    setAccessError("")
    try {
      const res = await fetch("/api/admin/team", { credentials: "include" })
      const data = await res.json()
      if (!res.ok) {
        setAccessError(data.error || "Unable to access Organization Team Management.")
        return
      }
      setOrganization(data.organization || null)
      setMembers(Array.isArray(data.members) ? data.members : [])
    } catch {
      setAccessError("Failed to load team members.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadTeam()
  }, [])

  const availablePerms: TeamPermissions = organization?.availablePermissions || {
    examAccess: true,
    competitiveAccess: true,
    otherExamsAccess: true,
    aspirantsAccess: true,
    resultsAccess: true,
  }

  const openCreateModal = () => {
    setCreateError("")
    setFormName("")
    setFormDesignation("")
    setFormEmail("")
    setFormPassword("")
    setShowCreatePw(false)
    setFormPermissions({
      examAccess: availablePerms.examAccess,
      competitiveAccess: false,
      competitiveSubjects: [],
      otherExamsAccess: false,
      aspirantsAccess: false,
      resultsAccess: availablePerms.resultsAccess,
    })
    setShowCreateModal(true)
  }

  const openEditModal = (member: TeamMemberItem) => {
    setEditError("")
    setEditingMember(member)
    setEditName(member.name)
    setEditDesignation(member.designation || "")
    setEditEmail(member.email)
    setEditPassword("")
    setShowEditPw(false)
    setEditStatus(member.status)
    const canComp = Boolean(member.teamPermissions?.competitiveAccess && availablePerms.competitiveAccess)
    setEditPermissions({
      examAccess: Boolean(member.teamPermissions?.examAccess && availablePerms.examAccess),
      competitiveAccess: canComp,
      competitiveSubjects: canComp
        ? normalizeCompetitiveSubjects(member.teamPermissions?.competitiveSubjects)
        : [],
      otherExamsAccess: Boolean(member.teamPermissions?.otherExamsAccess && availablePerms.otherExamsAccess),
      aspirantsAccess: Boolean(member.teamPermissions?.aspirantsAccess && availablePerms.aspirantsAccess),
      resultsAccess: Boolean(member.teamPermissions?.resultsAccess && availablePerms.resultsAccess),
    })
  }

  const handleCopyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text)
    toast.success(`${label} copied`)
  }

  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault()
    setCreateError("")
    if (
      !formPermissions.examAccess &&
      !formPermissions.competitiveAccess &&
      !formPermissions.otherExamsAccess &&
      !formPermissions.aspirantsAccess &&
      !formPermissions.resultsAccess
    ) {
      setCreateError("Please grant at least one access permission to this team member.")
      return
    }
    setCreating(true)
    try {
      const res = await fetch("/api/admin/team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: formName,
          designation: formDesignation,
          email: formEmail,
          password: formPassword,
          teamPermissions: formPermissions,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setCreateError(data.error || "Failed to create team member.")
        return
      }
      toast.success("Team member added! They can sign in using Organization Login.")
      setShowCreateModal(false)
      await loadTeam()
    } catch {
      setCreateError("Something went wrong while creating team member.")
    } finally {
      setCreating(false)
    }
  }

  const handleUpdateMember = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingMember) return
    setEditError("")
    if (
      !editPermissions.examAccess &&
      !editPermissions.competitiveAccess &&
      !editPermissions.otherExamsAccess &&
      !editPermissions.aspirantsAccess &&
      !editPermissions.resultsAccess
    ) {
      setEditError("Please keep at least one access permission enabled.")
      return
    }
    setSavingEdit(true)
    try {
      const res = await fetch(`/api/admin/team/${editingMember._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: editName,
          designation: editDesignation,
          email: editEmail,
          password: editPassword.trim() || undefined,
          status: editStatus,
          teamPermissions: editPermissions,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setEditError(data.error || "Failed to update team member.")
        return
      }
      toast.success("Team member updated")
      setEditingMember(null)
      await loadTeam()
    } catch {
      setEditError("Failed to update team member.")
    } finally {
      setSavingEdit(false)
    }
  }

  const handleToggleStatus = async (member: TeamMemberItem) => {
    const nextStatus = member.status === "active" ? "deactivated" : "active"
    try {
      const res = await fetch(`/api/admin/team/${member._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ status: nextStatus }),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || "Failed to update member status")
        return
      }
      setMembers((prev) =>
        prev.map((m) => (m._id === member._id ? { ...m, status: nextStatus } : m))
      )
      setViewingMember((prev) =>
        prev && prev._id === member._id ? { ...prev, status: nextStatus } : prev
      )
      toast.success(
        nextStatus === "deactivated"
          ? `${member.name}'s login deactivated`
          : `${member.name}'s login activated`
      )
    } catch {
      toast.error("Failed to update status")
    }
  }

  const handleDeleteMember = async () => {
    if (!deletingMember) return
    setDeleting(true)
    try {
      const res = await fetch(`/api/admin/team/${deletingMember._id}`, {
        method: "DELETE",
        credentials: "include",
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || "Failed to remove team member")
        return
      }
      toast.success(data.message || "Team member removed")
      setDeletingMember(null)
      await loadTeam()
    } catch {
      toast.error("Failed to remove team member")
    } finally {
      setDeleting(false)
    }
  }

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase()
    return members.filter((member) => {
      if (statusFilter !== "all" && member.status !== statusFilter) return false
      if (!q) return true
      return (
        member.name.toLowerCase().includes(q) ||
        member.email.toLowerCase().includes(q) ||
        (member.designation || "").toLowerCase().includes(q)
      )
    })
  }, [members, search, statusFilter])

  const activeCount = useMemo(
    () => members.filter((m) => m.status === "active").length,
    [members]
  )
  const totalTeamExams = useMemo(
    () => members.reduce((sum, m) => sum + (m.examStats?.total || 0), 0),
    [members]
  )

  if (loading) {
    return (
      <div className="p-8 flex items-center justify-center min-h-[55vh]">
        <div className="flex items-center gap-3 text-slate-600 bg-white px-5 py-3 rounded-2xl border border-slate-200 shadow-xs">
          <Loader2 className="animate-spin text-[#324158]" size={20} />
          <span className="text-sm font-semibold">Loading team members...</span>
        </div>
      </div>
    )
  }

  if (accessError) {
    return (
      <div className="p-6 sm:p-10 max-w-xl mx-auto">
        <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center shadow-sm space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#eaf0f8] border border-[#324158]/20 flex items-center justify-center text-[#324158]">
            <Lock size={24} />
          </div>
          <h2 className="text-xl font-bold text-[#324158]">Access Restricted</h2>
          <p className="text-sm text-slate-500">{accessError}</p>
          <Link
            href="/admin"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#2D3A4A] text-white text-sm font-semibold hover:bg-[#1E293B] transition-colors"
          >
            <ArrowLeft size={16} /> Back to Dashboard
          </Link>
        </div>
      </div>
    )
  }

  const renderPermissionPicker = (
    perms: TeamPermissions,
    onChange: (next: TeamPermissions) => void
  ) => (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
          Exam Creation Access (Uses Existing Organization Flow)
        </p>
        <div className="space-y-2">
          {EXAM_PERMISSION_OPTIONS.filter((o) => o.group === "exam").map((opt) => {
            const Icon = opt.icon
            const planEnabled = Boolean(availablePerms[opt.key])
            const checked = Boolean(planEnabled && perms[opt.key])
            const selectedSubjects = normalizeCompetitiveSubjects(perms.competitiveSubjects)
            const toggleCompSubject = (sub: string) => {
              const current = normalizeCompetitiveSubjects(perms.competitiveSubjects)
              const next = current.includes(sub)
                ? current.filter((item) => item !== sub)
                : [...current, sub]
              onChange({
                ...perms,
                competitiveSubjects: normalizeCompetitiveSubjects(next),
              })
            }
            return (
              <div
                key={opt.key}
                className={`rounded-xl border transition-all ${
                  !planEnabled
                    ? "bg-slate-50 border-slate-200 opacity-60"
                    : checked
                      ? "bg-[#eaf0f8]/50 border-[#324158]/40"
                      : "bg-white border-slate-200 hover:border-slate-300"
                }`}
              >
                <label
                  className={`flex items-start gap-3 p-3 ${
                    !planEnabled ? "cursor-not-allowed" : "cursor-pointer"
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={!planEnabled}
                    checked={checked}
                    onChange={(e) => {
                      const nextChecked = e.target.checked
                      onChange({
                        ...perms,
                        [opt.key]: nextChecked,
                        ...(opt.key === "competitiveAccess" && !nextChecked ? { competitiveSubjects: [] } : {}),
                      })
                    }}
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-[#324158] focus:ring-[#324158]"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Icon size={14} className="text-[#324158] shrink-0" />
                      <span className="text-xs sm:text-sm font-semibold text-slate-900">
                        {opt.title}
                      </span>
                      {!planEnabled && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#eaf0f8] border border-[#324158]/20 text-[10px] font-semibold text-[#324158]">
                          <Lock size={10} /> Not in Org Plan
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">{opt.description}</p>
                  </div>
                </label>

                {opt.key === "competitiveAccess" && checked && planEnabled && (
                  <div className="px-3 pb-3 pt-1 ml-7 border-t border-slate-200/70">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Allowed Entrance Subjects
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => onChange({ ...perms, competitiveSubjects: [] })}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                          selectedSubjects.length === 0
                            ? "bg-[#324158] text-white border-[#324158]"
                            : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        All Subjects
                      </button>
                      {COMPETITIVE_SUBJECT_OPTIONS.map((sub) => {
                        const subChecked = selectedSubjects.includes(sub)
                        return (
                          <button
                            key={sub}
                            type="button"
                            onClick={() => toggleCompSubject(sub)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                              subChecked
                                ? "bg-[#324158] text-white border-[#324158]"
                                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                            }`}
                          >
                            {sub}
                          </button>
                        )
                      })}
                    </div>
                    <p className="text-[10px] text-slate-500 mt-1">
                      {selectedSubjects.length === 0
                        ? "Can create Entrance Exams for any subject (Physics, Chemistry, Mathematics, Biology)."
                        : `Restricted to ${selectedSubjects.join(", ")} only in Entrance Exams.`}
                    </p>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
          Workspace Access
        </p>
        <div className="space-y-2">
          {EXAM_PERMISSION_OPTIONS.filter((o) => o.group === "workspace").map((opt) => {
            const Icon = opt.icon
            const planEnabled = availablePerms[opt.key]
            const checked = planEnabled && perms[opt.key]
            return (
              <label
                key={opt.key}
                className={`flex items-start gap-3 p-3 rounded-xl border transition-all ${
                  !planEnabled
                    ? "bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed"
                    : checked
                      ? "bg-[#eaf0f8]/50 border-[#324158]/40 cursor-pointer"
                      : "bg-white border-slate-200 hover:border-slate-300 cursor-pointer"
                }`}
              >
                <input
                  type="checkbox"
                  disabled={!planEnabled}
                  checked={checked}
                  onChange={(e) => onChange({ ...perms, [opt.key]: e.target.checked })}
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-[#324158] focus:ring-[#324158]"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Icon size={14} className="text-[#324158] shrink-0" />
                    <span className="text-xs sm:text-sm font-semibold text-slate-900">
                      {opt.title}
                    </span>
                    {!planEnabled && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#eaf0f8] border border-[#324158]/20 text-[10px] font-semibold text-[#324158]">
                        <Lock size={10} /> Not in Org Plan
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">{opt.description}</p>
                </div>
              </label>
            )
          })}
        </div>
      </div>
    </div>
  )

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900">
            Team Members
          </h1>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          disabled={Boolean(organization?.isExpired)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-primary hover:opacity-90 disabled:opacity-50 text-white rounded-xl text-sm font-semibold shadow-sm transition-all cursor-pointer shrink-0"
        >
          <UserPlus size={16} />
          Add Team Member
        </button>
      </div>

      {/* Organization Summary Cards */}
      {organization && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-2xs flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-gray-500">Total Team Members</p>
              <p className="text-2xl font-bold text-[#324158] mt-0.5">{members.length}</p>
              <p className="text-[11px] text-[#324158] font-medium mt-0.5">
                {activeCount} active login{activeCount === 1 ? "" : "s"}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#eaf0f8] border border-[#cbd5e1]/60 flex items-center justify-center text-[#324158]">
              <Users size={20} />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-2xs flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-gray-500">Exams Created by Team</p>
              <p className="text-2xl font-bold text-[#324158] mt-0.5">{totalTeamExams}</p>
              <p className="text-[11px] text-gray-500 font-medium mt-0.5">
                Visible under your Organization
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#eaf0f8] border border-[#cbd5e1]/60 flex items-center justify-center text-[#324158]">
              <UserCheck size={20} />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-2xs flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-gray-500">Organization Exam Quota</p>
              <p className="text-2xl font-bold text-[#324158] mt-0.5">
                {organization.totalExams} / {organization.maxExams}
              </p>
              <p className="text-[11px] text-gray-500 font-medium mt-0.5">
                Shared across owner & team
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#eaf0f8] border border-[#cbd5e1]/60 flex items-center justify-center text-[#324158]">
              <FileText size={20} />
            </div>
          </div>
        </div>
      )}

      {/* Search & Status Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={15} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search team member by name, email, role..."
            className="w-full pl-9 pr-9 py-2 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-800 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#324158]/15 focus:border-[#324158]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {(["all", "active", "deactivated"] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize transition-all cursor-pointer border ${
                statusFilter === status
                  ? "bg-[#324158] text-white border-[#324158]"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {/* Team Members Grid */}
      {filteredMembers.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <UserPlus size={22} />
          </div>
          <p className="text-base font-semibold text-slate-800">
            {members.length === 0 ? "No team members added yet" : "No team members match your filter"}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {members.length === 0
              ? "Add coordinators or faculty members and assign specific exam sections. They will log in via the Organization Login page and create exams with their creator badge."
              : "Try clearing your search or status filter."}
          </p>
          {members.length === 0 && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-white text-xs font-semibold hover:opacity-90 cursor-pointer"
            >
              <Plus size={15} /> Add First Team Member
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-2xs">
          {/* Table Header (Desktop) */}
          <div className="hidden lg:grid grid-cols-12 gap-3 px-5 py-3 bg-slate-50/90 border-b border-slate-200/80 rounded-t-2xl text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <span className="col-span-4">Member</span>
            <span className="col-span-3">Permitted Sections</span>
            <span className="col-span-2">Exams Created</span>
            <span className="col-span-2">Status</span>
            <span className="col-span-1 text-right">Actions</span>
          </div>

          <div className="divide-y divide-slate-100">
            {filteredMembers.map((member, idx) => {
              const activePerms = EXAM_PERMISSION_OPTIONS.filter((o) => member.teamPermissions?.[o.key])
              const formatPermLabel = (perm: (typeof EXAM_PERMISSION_OPTIONS)[number]) =>
                perm.key === "examAccess"
                  ? "Exam Section"
                  : perm.key === "competitiveAccess"
                    ? member.teamPermissions?.competitiveSubjects?.length
                      ? `Entrance: ${member.teamPermissions.competitiveSubjects.join(", ")}`
                      : "Entrance Exams"
                    : perm.key === "otherExamsAccess"
                      ? "Other Exams"
                      : perm.key === "aspirantsAccess"
                        ? "Aspirants"
                        : "Results"
              const firstPerm = activePerms[0]
              const extraCount = Math.max(0, activePerms.length - 1)
              const isMenuOpen = openMenuId === member._id
              const openUpward = idx >= filteredMembers.length - 1 && filteredMembers.length > 2
              return (
                <div
                  key={member._id}
                  className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 lg:gap-3 px-4 sm:px-5 py-4 items-start lg:items-center hover:bg-slate-50/60 transition-colors"
                >
                  {/* Member Info */}
                  <div className="lg:col-span-4 flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#2D3A4A] text-white flex items-center justify-center font-bold text-sm shrink-0">
                      {member.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-bold text-[#324158] truncate">
                          {member.name}
                        </span>
                        {member.designation && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-semibold">
                            {member.designation}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5 truncate">
                        <Mail size={11} className="shrink-0" />
                        <span className="truncate">{member.email}</span>
                      </p>
                    </div>

                    {/* Mobile Actions */}
                    <div className="lg:hidden relative shrink-0" data-team-menu-root>
                      <button
                        type="button"
                        aria-label={`Actions for ${member.name}`}
                        onClick={() => setOpenMenuId((prev) => (prev === member._id ? null : member._id))}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-[#324158] hover:bg-slate-100 cursor-pointer"
                      >
                        <MoreVertical size={16} />
                      </button>
                      {isMenuOpen && (
                        <div
                          className={`absolute right-0 z-30 w-48 rounded-xl border border-slate-200 bg-white shadow-xl py-1.5 ${
                            openUpward ? "bottom-full mb-1" : "top-full mt-1"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null)
                              setViewingMember(member)
                            }}
                            className="w-full px-3.5 py-2 text-left text-xs font-semibold text-[#324158] hover:bg-[#eaf0f8] flex items-center gap-2 cursor-pointer"
                          >
                            <Eye size={13} /> View Full Profile
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null)
                              openEditModal(member)
                            }}
                            className="w-full px-3.5 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                          >
                            <Edit3 size={13} /> Edit Access
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null)
                              void handleToggleStatus(member)
                            }}
                            className="w-full px-3.5 py-2 text-left text-xs font-semibold text-[#324158] hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                          >
                            {member.status === "active" ? <XCircle size={13} /> : <CheckCircle2 size={13} />}
                            {member.status === "active" ? "Deactivate" : "Activate"}
                          </button>
                          <div className="my-1 border-t border-slate-100" />
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null)
                              setDeletingMember(member)
                            }}
                            className="w-full px-3.5 py-2 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-2 cursor-pointer"
                          >
                            <Trash2 size={13} /> Remove
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Permitted Sections (1 badge + hover popover for all) */}
                  <div className="lg:col-span-3">
                    <span className="lg:hidden text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                      Permitted Sections
                    </span>
                    {firstPerm ? (
                      <div className="relative inline-flex items-center gap-1.5 max-w-full group">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border max-w-[180px] truncate ${
                            firstPerm.group === "exam"
                              ? "bg-[#eaf0f8] text-[#324158] border-[#324158]/20"
                              : "bg-slate-100 text-slate-700 border-slate-200"
                          }`}
                        >
                          <firstPerm.icon size={11} className="shrink-0" />
                          <span className="truncate">{formatPermLabel(firstPerm)}</span>
                        </span>
                        {extraCount > 0 && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[10px] font-bold text-[#324158] shrink-0 cursor-default">
                            +{extraCount} more
                          </span>
                        )}

                        {/* Hover Tooltip showing all permitted sections */}
                        <div
                          className={`hidden group-hover:block absolute left-0 z-30 w-60 rounded-xl border border-slate-200 bg-white shadow-xl p-3 space-y-1.5 pointer-events-none ${
                            openUpward ? "bottom-full mb-2" : "top-full mt-2"
                          }`}
                        >
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Permitted Features ({activePerms.length})
                          </p>
                          <div className="space-y-1">
                            {activePerms.map((perm) => (
                              <div
                                key={perm.key}
                                className="flex items-start gap-1.5 text-[11px] font-semibold text-[#324158]"
                              >
                                <perm.icon size={12} className="mt-0.5 shrink-0 text-[#324158]" />
                                <span className="leading-snug">{formatPermLabel(perm)}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">No permissions</span>
                    )}
                  </div>

                  {/* Exams Created */}
                  <div className="lg:col-span-2 text-xs">
                    <span className="lg:hidden text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-0.5">
                      Exams Created
                    </span>
                    <p className="font-bold text-[#324158]">
                      {member.examStats.total}{" "}
                      <span className="text-[11px] font-medium text-slate-500">
                        ({member.examStats.active} live)
                      </span>
                    </p>
                    <p className="text-[10px] text-slate-500">
                      Std {member.examStats.bySection.exam} · Ent {member.examStats.bySection.entrance} · Other{" "}
                      {member.examStats.bySection.other}
                    </p>
                  </div>

                  {/* Status */}
                  <div className="lg:col-span-2 flex items-center">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${
                        member.status === "active"
                          ? "bg-[#eaf0f8] text-[#324158] border-[#324158]/20"
                          : "bg-rose-50 text-rose-700 border-rose-200"
                      }`}
                    >
                      {member.status === "active" ? (
                        <CheckCircle2 size={11} />
                      ) : (
                        <XCircle size={11} />
                      )}
                      {member.status === "active" ? "Active" : "Deactivated"}
                    </span>
                  </div>

                  {/* Desktop Three-Dot Menu */}
                  <div className="hidden lg:flex lg:col-span-1 justify-end relative" data-team-menu-root>
                    <button
                      type="button"
                      aria-label={`Actions for ${member.name}`}
                      onClick={() => setOpenMenuId((prev) => (prev === member._id ? null : member._id))}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-[#324158] hover:bg-slate-100 cursor-pointer transition-colors"
                    >
                      <MoreVertical size={16} />
                    </button>
                    {isMenuOpen && (
                      <div
                        className={`absolute right-0 z-30 w-48 rounded-xl border border-slate-200 bg-white shadow-xl py-1.5 ${
                          openUpward ? "bottom-full mb-1" : "top-full mt-1"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuId(null)
                            setViewingMember(member)
                          }}
                          className="w-full px-3.5 py-2 text-left text-xs font-semibold text-[#324158] hover:bg-[#eaf0f8] flex items-center gap-2 cursor-pointer"
                        >
                          <Eye size={13} /> View Full Profile
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuId(null)
                            openEditModal(member)
                          }}
                          className="w-full px-3.5 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                        >
                          <Edit3 size={13} /> Edit Access
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuId(null)
                            void handleToggleStatus(member)
                          }}
                          className="w-full px-3.5 py-2 text-left text-xs font-semibold text-[#324158] hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                        >
                          {member.status === "active" ? <XCircle size={13} /> : <CheckCircle2 size={13} />}
                          {member.status === "active" ? "Deactivate" : "Activate"}
                        </button>
                        <div className="my-1 border-t border-slate-100" />
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuId(null)
                            setDeletingMember(member)
                          }}
                          className="w-full px-3.5 py-2 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-2 cursor-pointer"
                        >
                          <Trash2 size={13} /> Remove
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Full Profile Modal */}
      {viewingMember && (() => {
        const isProfilePwRevealed = Boolean(revealedPasswords[viewingMember._id])
        const joinedLabel = viewingMember.createdAt
          ? new Date(viewingMember.createdAt).toLocaleDateString("en-IN", {
              day: "2-digit",
              month: "short",
              year: "numeric",
            })
          : null
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200">
              <div className="flex items-start justify-between gap-3 px-6 py-5 border-b border-slate-100 sticky top-0 bg-white z-10">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-[#2D3A4A] text-white flex items-center justify-center font-bold text-lg shrink-0">
                    {viewingMember.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-base sm:text-lg font-bold text-[#324158] truncate">
                        {viewingMember.name}
                      </h2>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          viewingMember.status === "active"
                            ? "bg-[#eaf0f8] text-[#324158] border-[#324158]/20"
                            : "bg-rose-50 text-rose-700 border-rose-200"
                        }`}
                      >
                        {viewingMember.status === "active" ? (
                          <CheckCircle2 size={11} />
                        ) : (
                          <XCircle size={11} />
                        )}
                        {viewingMember.status === "active" ? "Active" : "Deactivated"}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                      <span>{viewingMember.designation || "Team Member"}</span>
                      {joinedLabel && (
                        <>
                          <span className="text-slate-300">•</span>
                          <span>Joined {joinedLabel}</span>
                        </>
                      )}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingMember(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="p-6 space-y-5">
                {/* Credentials */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Login Credentials (/institute/login)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <span className="text-[10px] font-semibold uppercase text-slate-400 block">Email</span>
                        <span className="text-xs font-semibold text-[#324158] truncate block">
                          {viewingMember.email}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyText(viewingMember.email, "Email")}
                        className="p-1.5 rounded-md text-slate-400 hover:text-[#324158] hover:bg-slate-100 cursor-pointer shrink-0"
                        title="Copy email"
                      >
                        <Copy size={13} />
                      </button>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <span className="text-[10px] font-semibold uppercase text-slate-400 block">Password</span>
                        <span className="text-xs font-mono font-semibold text-[#324158] truncate block">
                          {viewingMember.teamPassword
                            ? isProfilePwRevealed
                              ? viewingMember.teamPassword
                              : "••••••••"
                            : "Reset via Edit Access"}
                        </span>
                      </div>
                      {viewingMember.teamPassword && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedPasswords((prev) => ({
                                ...prev,
                                [viewingMember._id]: !prev[viewingMember._id],
                              }))
                            }
                            className="p-1.5 rounded-md text-slate-400 hover:text-[#324158] hover:bg-slate-100 cursor-pointer"
                            title={isProfilePwRevealed ? "Hide password" : "Show password"}
                          >
                            {isProfilePwRevealed ? <EyeOff size={13} /> : <Eye size={13} />}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyText(viewingMember.teamPassword || "", "Password")}
                            className="p-1.5 rounded-md text-slate-400 hover:text-[#324158] hover:bg-slate-100 cursor-pointer"
                            title="Copy password"
                          >
                            <Copy size={13} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Exam Activity Summary */}
                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Exams Created Breakdown
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    {[
                      { label: "Total", value: viewingMember.examStats.total },
                      { label: "Live / Active", value: viewingMember.examStats.active },
                      { label: "Standard", value: viewingMember.examStats.bySection.exam },
                      { label: "Entrance", value: viewingMember.examStats.bySection.entrance },
                      { label: "Other", value: viewingMember.examStats.bySection.other },
                    ].map((stat) => (
                      <div
                        key={stat.label}
                        className="rounded-xl border border-slate-200 bg-white p-3 text-center"
                      >
                        <p className="text-lg font-bold text-[#324158] tabular-nums">{stat.value}</p>
                        <p className="text-[10px] font-semibold text-slate-500 mt-0.5">{stat.label}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Full Permissions Matrix */}
                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Section Access &amp; Permissions
                  </p>
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                    {EXAM_PERMISSION_OPTIONS.map((opt) => {
                      const granted = Boolean(viewingMember.teamPermissions?.[opt.key])
                      const subjects =
                        opt.key === "competitiveAccess"
                          ? normalizeCompetitiveSubjects(viewingMember.teamPermissions?.competitiveSubjects)
                          : []
                      return (
                        <div
                          key={opt.key}
                          className="flex items-start justify-between gap-3 px-4 py-3 bg-white"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <opt.icon size={15} className="text-[#324158] mt-0.5 shrink-0" />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900">{opt.title}</p>
                              <p className="text-[11px] text-slate-500 mt-0.5">{opt.description}</p>
                              {opt.key === "competitiveAccess" && granted && (
                                <p className="text-[11px] font-semibold text-[#324158] mt-1">
                                  Subjects: {subjects.length > 0 ? subjects.join(", ") : "All Subjects"}
                                </p>
                              )}
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${
                              granted
                                ? "bg-[#eaf0f8] text-[#324158] border-[#324158]/20"
                                : "bg-slate-50 text-slate-400 border-slate-200"
                            }`}
                          >
                            {granted ? "Allowed" : "Restricted"}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>

              <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2.5 sticky bottom-0">
                <button
                  type="button"
                  onClick={() => {
                    const target = viewingMember
                    setViewingMember(null)
                    setDeletingMember(target)
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 size={13} /> Remove Member
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleToggleStatus(viewingMember)}
                    className="px-3.5 py-2 rounded-xl border border-[#324158]/20 bg-[#eaf0f8] text-[#324158] hover:bg-[#dce6f5] text-xs font-semibold cursor-pointer"
                  >
                    {viewingMember.status === "active" ? "Deactivate" : "Activate"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = viewingMember
                      setViewingMember(null)
                      openEditModal(target)
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2D3A4A] hover:bg-[#1E293B] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Edit3 size={13} /> Edit Access
                  </button>
                </div>
              </div>
            </div>
          </div>
        )
      })()}

      {/* Create Team Member Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 sticky top-0 bg-white z-10">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#324158]">
                  Add Organization Team Member
                </h2>
                <p className="text-xs text-slate-500">
                  Member logs in at Organization Login (/institute/login) using these credentials.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateMember} className="p-6 space-y-5">
              {createError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                  {createError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Full Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Dr. Rahul Sharma"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#324158]/20 focus:border-[#324158]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Role / Designation
                  </label>
                  <input
                    value={formDesignation}
                    onChange={(e) => setFormDesignation(e.target.value)}
                    placeholder="e.g. Physics Faculty"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#324158]/20 focus:border-[#324158]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Login Email <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="rahul@institute.com"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#324158]/20 focus:border-[#324158]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Password <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showCreatePw ? "text" : "password"}
                      required
                      minLength={6}
                      value={formPassword}
                      onChange={(e) => setFormPassword(e.target.value)}
                      placeholder="Min 6 characters"
                      className="w-full px-3 pr-9 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#324158]/20 focus:border-[#324158]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCreatePw((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showCreatePw ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
              </div>

              {renderPermissionPicker(formPermissions, setFormPermissions)}

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
                Organization Settings, Branding, Team Management, and Contact Support remain exclusive to the Organization Admin.
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-primary text-white text-xs sm:text-sm font-semibold hover:opacity-90 disabled:opacity-60 cursor-pointer"
                >
                  {creating && <Loader2 size={15} className="animate-spin" />}
                  Create Team Member
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Team Member Modal */}
      {editingMember && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 sticky top-0 bg-white z-10">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#324158]">
                  Edit Team Member & Permissions
                </h2>
                <p className="text-xs text-slate-500">
                  Permission updates take effect immediately for {editingMember.name}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleUpdateMember} className="p-6 space-y-5">
              {editError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                  {editError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Full Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#324158]/20 focus:border-[#324158]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Role / Designation
                  </label>
                  <input
                    value={editDesignation}
                    onChange={(e) => setEditDesignation(e.target.value)}
                    placeholder="e.g. Physics Faculty"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#324158]/20 focus:border-[#324158]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Login Email <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#324158]/20 focus:border-[#324158]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Reset Password (Optional)
                  </label>
                  <div className="relative">
                    <input
                      type={showEditPw ? "text" : "password"}
                      minLength={6}
                      value={editPassword}
                      onChange={(e) => setEditPassword(e.target.value)}
                      placeholder="Leave blank to keep existing"
                      className="w-full px-3 pr-9 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#324158]/20 focus:border-[#324158]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEditPw((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showEditPw ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Account Status
                </label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as "active" | "deactivated")}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#324158]/20 focus:border-[#324158]"
                >
                  <option value="active">Active (Can Sign In)</option>
                  <option value="deactivated">Deactivated (Login Disabled)</option>
                </select>
              </div>

              {renderPermissionPicker(editPermissions, setEditPermissions)}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-primary text-white text-xs sm:text-sm font-semibold hover:opacity-90 disabled:opacity-60 cursor-pointer"
                >
                  {savingEdit && <Loader2 size={15} className="animate-spin" />}
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingMember && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Remove {deletingMember.name}?
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              This will permanently remove <strong>{deletingMember.name}</strong>&apos;s login access. Any exams they already created ({deletingMember.examStats.total}) will remain preserved in your organization with their creator name intact.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeletingMember(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteMember}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
              >
                {deleting && <Loader2 size={14} className="animate-spin" />}
                Remove Member
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

