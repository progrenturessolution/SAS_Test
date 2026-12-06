import test from "node:test"
import assert from "node:assert/strict"

import {
  normalizeOrganizationType,
  normalizeCompetitiveSubjects,
  normalizeTeamPermissions,
  canTeamMemberAccessCompetitiveSubjects,
  extractEntranceSubjectsFromExamPayload,
  hasAnyExamCreationPermission,
  hasAnyTeamPermission,
  canTeamPermissionsAccessExamSource,
  isSuperAdminSession,
  isDepartmentSession,
  isTeamMemberSession,
  isOrganizationAdminSession,
  isOrganizationOwnerSession,
  isCollegeAdminSession,
  canManageExamsSession,
  buildScopedExamQuery,
  buildScopedStudentQuery,
  resolveTenantFeatureAccess,
} from "../lib/tenantScope"
import {
  getExamSectionSource,
  getExamSectionLabel,
  getExamEditUrl,
  resolveExamMarksMetadata,
} from "../lib/examEditHelper"
import {
  buildDepartmentalTopicTasks,
  syncFormatCountsToTotal,
  takeUniqueDepartmentalQuestions,
} from "../lib/departmentalPlanner"
import {
  getExamEndDateTimeFromDuration,
  getExamEndScheduleInputFromDuration,
} from "../lib/examSchedule"

test("normalizeOrganizationType distinguishes college vs coaching", () => {
  assert.equal(normalizeOrganizationType("college"), "college")
  assert.equal(normalizeOrganizationType(" COLLEGE "), "college")
  assert.equal(normalizeOrganizationType("coaching"), "coaching")
  assert.equal(normalizeOrganizationType(undefined), "coaching")
})

test("exam end time follows start time and duration across date boundaries", () => {
  const end = getExamEndDateTimeFromDuration(
    { startDate: "2026-12-04", startTime: "23:30" },
    90,
  )

  assert.ok(end)
  assert.equal(end.getFullYear(), 2026)
  assert.equal(end.getMonth(), 11)
  assert.equal(end.getDate(), 5)
  assert.equal(end.getHours(), 1)
  assert.equal(end.getMinutes(), 0)
})

test("exam end time requires a valid start and positive duration", () => {
  assert.equal(getExamEndDateTimeFromDuration(undefined, 60), null)
  assert.equal(getExamEndDateTimeFromDuration({ startDate: "2026-12-04" }, 0), null)
})

test("exam end schedule inputs follow start time and duration across date boundaries", () => {
  assert.deepEqual(
    getExamEndScheduleInputFromDuration(
      { startDate: "2026-12-04", startTime: "23:30" },
      90,
    ),
    { endDate: "2026-12-05", endTime: "01:00" },
  )
})

test("session role helpers isolate Super Admin, College Admin, Department, and Coaching", () => {
  const superAdmin = { id: "u1", role: "super_admin" }
  const collegeAdmin = { id: "u2", role: "institute", instituteId: "c1", organizationType: "college" }
  const departmentUser = {
    id: "u3",
    role: "department",
    instituteId: "c1",
    organizationType: "college",
    departmentId: "d1",
  }
  const coachingAdmin = { id: "u4", role: "institute", instituteId: "i1", organizationType: "coaching" }

  assert.equal(isSuperAdminSession(superAdmin), true)
  assert.equal(canManageExamsSession(superAdmin), true)
  assert.equal(isCollegeAdminSession(superAdmin), false)

  assert.equal(isCollegeAdminSession(collegeAdmin), true)
  assert.equal(isDepartmentSession(collegeAdmin), false)
  assert.equal(canManageExamsSession(collegeAdmin), false)

  assert.equal(isDepartmentSession(departmentUser), true)
  assert.equal(isCollegeAdminSession(departmentUser), false)
  assert.equal(canManageExamsSession(departmentUser), true)
  assert.equal(isOrganizationAdminSession(departmentUser), true)

  assert.equal(isCollegeAdminSession(coachingAdmin), false)
  assert.equal(canManageExamsSession(coachingAdmin), true)
})

test("buildScopedExamQuery & buildScopedStudentQuery enforce strict department isolation", () => {
  const deptSession = {
    id: "u3",
    role: "department",
    instituteId: "college-1",
    departmentId: "dept-cse",
  }
  // Department coordinators cannot override scope with another filterDepartmentId
  assert.deepEqual(buildScopedExamQuery(deptSession, { filterDepartmentId: "dept-ece" }), {
    instituteId: "college-1",
    departmentId: "dept-cse",
  })
  assert.deepEqual(buildScopedStudentQuery(deptSession, { filterDepartmentId: "dept-ece" }), {
    role: "student",
    instituteId: "college-1",
    departmentId: "dept-cse",
  })

  // College Admin sees whole college or filtered department
  const collegeSession = {
    id: "u2",
    role: "institute",
    instituteId: "college-1",
    organizationType: "college",
  }
  assert.deepEqual(buildScopedStudentQuery(collegeSession, { filterDepartmentId: "dept-ece" }), {
    role: "student",
    instituteId: "college-1",
    departmentId: "dept-ece",
  })
  assert.deepEqual(buildScopedExamQuery(collegeSession, { filterDepartmentId: "dept-ece" }), {
    $and: [
      { $or: [{ instituteId: "college-1" }, { createdBy: "u2" }] },
      { departmentId: "dept-ece" },
    ],
  })
})

test("resolveTenantFeatureAccess keeps College Admin, Department, and Coaching sidebars strictly separated", () => {
  const collegeAdminAccess = resolveTenantFeatureAccess({
    organizationType: "college",
    role: "institute",
  })
  assert.equal(collegeAdminAccess.isCollegeAdmin, true)
  assert.equal(collegeAdminAccess.hasDepartmentsAccess, true)
  assert.equal(collegeAdminAccess.hasExamAccess, false)
  assert.equal(collegeAdminAccess.hasDepartmentalExamsAccess, false)
  assert.equal(collegeAdminAccess.hasCompetitiveAccess, false)
  assert.equal(collegeAdminAccess.hasOtherExamsAccess, false)
  assert.equal(collegeAdminAccess.hasSupportAccess, true)
  assert.equal(collegeAdminAccess.canEditBranding, true)

  const deptAccess = resolveTenantFeatureAccess({
    organizationType: "college",
    role: "department",
    departmentId: "dept-cse",
  })
  assert.equal(deptAccess.isDepartment, true)
  assert.equal(deptAccess.isCollegeAdmin, false)
  assert.equal(deptAccess.hasDepartmentsAccess, false)
  assert.equal(deptAccess.hasExamAccess, true)
  assert.equal(deptAccess.hasDepartmentalExamsAccess, true)
  assert.equal(deptAccess.hasCompetitiveAccess, false)
  assert.equal(deptAccess.hasOtherExamsAccess, false)
  assert.equal(deptAccess.hasSupportAccess, false)
  assert.equal(deptAccess.canEditBranding, false)

  const coachingAccess = resolveTenantFeatureAccess({
    organizationType: "coaching",
    role: "institute",
    rawExamTypes: ["COMPETITIVE", "OTHER", "ASPIRANTS"],
  })
  assert.equal(coachingAccess.isCollegeAdmin, false)
  assert.equal(coachingAccess.hasDepartmentsAccess, false)
  assert.equal(coachingAccess.hasDepartmentalExamsAccess, false)
  assert.equal(coachingAccess.hasExamAccess, true)
  assert.equal(coachingAccess.hasCompetitiveAccess, true)
  assert.equal(coachingAccess.hasOtherExamsAccess, true)
  assert.equal(coachingAccess.hasSupportAccess, true)

  const expiredCollege = resolveTenantFeatureAccess({
    organizationType: "college",
    role: "department",
    departmentId: "dept-cse",
    isExpired: true,
  })
  assert.equal(expiredCollege.hasExamAccess, false)
  assert.equal(expiredCollege.hasDepartmentalExamsAccess, false)
  assert.equal(expiredCollege.hasAspirantsAccess, false)
  assert.equal(expiredCollege.hasSupportAccess, false)

  const expiredCollegeAdmin = resolveTenantFeatureAccess({
    organizationType: "college",
    role: "institute",
    isExpired: true,
  })
  assert.equal(expiredCollegeAdmin.hasSupportAccess, true)
})

test("examEditHelper classifies DEPARTMENTAL exams accurately", () => {
  assert.equal(getExamSectionSource({ examType: "DEPARTMENTAL" }), "departmental")
  assert.equal(getExamSectionLabel({ examType: "DEPARTMENTAL" }), "Departmental Exam")
  assert.equal(
    getExamEditUrl({ _id: "ex-1", examType: "DEPARTMENTAL" }),
    "/admin/departmental-exams?edit=ex-1"
  )
  assert.equal(getExamSectionSource({ examType: "NEET" }), "entrance")
  assert.equal(getExamSectionSource({ examType: "OTHER" }), "other")
  assert.equal(getExamSectionSource({ examType: "CUSTOM" }), "exam")

  const deptMarks = resolveExamMarksMetadata({
    totalMarks: 50,
    passingPercentage: 40,
  })
  assert.deepEqual(deptMarks, { totalMarks: 50, passMarks: 20, passingPercentage: 40 })

  const inferredMarks = resolveExamMarksMetadata({
    sections: [{ questions: [{ marks: 4 }, { marks: 6 }, { marks: 10 }] }],
    passingPercentage: 35,
  })
  assert.deepEqual(inferredMarks, { totalMarks: 20, passMarks: 7, passingPercentage: 35 })

  const explicitMarks = resolveExamMarksMetadata({
    totalMarks: 40,
    passMarks: 15,
    passingPercentage: 50,
  })
  assert.deepEqual(explicitMarks, { totalMarks: 40, passMarks: 15, passingPercentage: 50 })
})

test("departmentalPlanner distributes multi-topic question counts accurately across formats and chunks", () => {
  const synced = syncFormatCountsToTotal(
    [
      { format: "mcq_single", checked: true, count: 6, marks: 2 },
      { format: "diagram", checked: true, count: 2, marks: 4 },
      { format: "descriptive", checked: true, count: 2, marks: 5 },
      { format: "fib", checked: false, count: 4, marks: 2 },
    ],
    15
  )
  const syncedEnabledTotal = synced.filter((f) => f.checked).reduce((s, f) => s + f.count, 0)
  assert.equal(syncedEnabledTotal, 15)
  assert.equal(synced.find((f) => f.format === "fib")?.count, 0)

  const tasks = buildDepartmentalTopicTasks({
    topics: [
      { topic: "Trees & AVL", count: 7 },
      { topic: "Graph BFS/DFS", count: 5 },
      { topic: "Hashing", count: 3 },
    ],
    formats: synced,
    negativeMarkingEnabled: true,
    negativeMarkPenalty: 0.25,
  })

  // Exact per-topic question counts preserved
  const countFor = (name: string) => tasks.filter((t) => t.topic === name).reduce((s, t) => s + t.count, 0)
  assert.equal(countFor("Trees & AVL"), 7)
  assert.equal(countFor("Graph BFS/DFS"), 5)
  assert.equal(countFor("Hashing"), 3)

  // Fast bounded chunk sizes and descriptive negativeMark = 0
  assert.ok(tasks.every((t) => (t.questionType === "diagram" || t.questionType === "descriptive" ? t.count <= 2 : t.count <= 5)))
  assert.ok(tasks.filter((t) => t.questionType === "descriptive").every((t) => t.negativeMark === 0))
  assert.ok(tasks.filter((t) => t.questionType === "mcq_single").every((t) => t.negativeMark === 0.25))

  // Coding Output Based Question format propagates selected programming language to every coding_mcq task
  const codingTasks = buildDepartmentalTopicTasks({
    topics: [
      { topic: "Pointers & References", count: 5 },
      { topic: "Classes & Inheritance", count: 3 },
    ],
    formats: [
      { format: "coding_mcq", checked: true, count: 6, marks: 3, codeLanguage: "cpp" },
      { format: "mcq_single", checked: true, count: 2, marks: 2 },
    ],
    negativeMarkingEnabled: true,
    negativeMarkPenalty: 0.25,
  })
  const codingMcqTasks = codingTasks.filter((t) => t.questionType === "coding_mcq")
  assert.equal(codingMcqTasks.reduce((sum, t) => sum + t.count, 0), 6)
  assert.ok(codingMcqTasks.every((t) => t.codeLanguage === "cpp"))
  assert.ok(codingMcqTasks.every((t) => t.count <= 4))
})

test("takeUniqueDepartmentalQuestions deduplicates results and never exceeds the remaining count", () => {
  const seenKeys = new Set(["already-added"])
  const incoming = [
    { key: "already-added", id: "old" },
    { key: "first", id: "q1" },
    { key: "first", id: "duplicate" },
    { key: "second", id: "q2" },
    { key: "third", id: "extra" },
  ]

  const accepted = takeUniqueDepartmentalQuestions(incoming, 2, seenKeys, (question) => question.key)

  assert.deepEqual(accepted.map((question) => question.id), ["q1", "q2"])
  assert.equal(seenKeys.has("third"), false)
  assert.deepEqual(takeUniqueDepartmentalQuestions(incoming, 0, seenKeys, (question) => question.key), [])
})

test("team member permissions, creator scoping, and org-plan capping work without affecting colleges", () => {
  const defaultPerms = normalizeTeamPermissions(undefined)
  assert.deepEqual(defaultPerms, {
    examAccess: false,
    competitiveAccess: false,
    competitiveSubjects: [],
    otherExamsAccess: false,
    aspirantsAccess: false,
    resultsAccess: false,
  })
  assert.equal(hasAnyExamCreationPermission(defaultPerms), false)

  const entranceOnlyPerms = normalizeTeamPermissions({ competitiveAccess: true, resultsAccess: true })
  assert.equal(hasAnyExamCreationPermission(entranceOnlyPerms), true)
  assert.equal(canTeamPermissionsAccessExamSource(entranceOnlyPerms, "entrance"), true)
  assert.equal(canTeamPermissionsAccessExamSource(entranceOnlyPerms, "exam"), false)
  assert.equal(canTeamPermissionsAccessExamSource(entranceOnlyPerms, "other"), false)
  assert.equal(canTeamPermissionsAccessExamSource(entranceOnlyPerms, "departmental"), false)

  const orgOwner = {
    id: "owner-1",
    role: "institute",
    instituteId: "org-1",
    organizationType: "coaching",
  }
  const teamMember = {
    id: "tm-1",
    role: "team_member",
    instituteId: "org-1",
    organizationType: "coaching",
    teamPermissions: entranceOnlyPerms,
  }
  const resultsOnlyMember = {
    id: "tm-2",
    role: "team_member",
    instituteId: "org-1",
    organizationType: "coaching",
    teamPermissions: { resultsAccess: true },
  }

  assert.equal(isOrganizationOwnerSession(orgOwner), true)
  assert.equal(isTeamMemberSession(orgOwner), false)
  assert.equal(isOrganizationOwnerSession(teamMember), false)
  assert.equal(isTeamMemberSession(teamMember), true)
  assert.equal(isOrganizationAdminSession(teamMember), true)
  assert.equal(canManageExamsSession(teamMember), true)
  assert.equal(canManageExamsSession(resultsOnlyMember), false)

  // Team members strictly see only their own created exams even if creator/dept params are passed
  assert.deepEqual(
    buildScopedExamQuery(teamMember, { filterCreatorId: "owner-1", filterDepartmentId: "d1" }),
    {
      instituteId: "org-1",
      createdBy: "tm-1",
    }
  )

  // Organization owner sees all org exams and can filter by team member
  assert.deepEqual(buildScopedExamQuery(orgOwner, { filterCreatorId: "tm-1" }), {
    $and: [{ $or: [{ instituteId: "org-1" }, { createdBy: "owner-1" }] }, { createdBy: "tm-1" }],
  })

  // Coaching owner retains all accesses + Team Management
  const ownerAccess = resolveTenantFeatureAccess({
    organizationType: "coaching",
    role: "institute",
    rawExamTypes: ["COMPETITIVE", "OTHER", "ASPIRANTS"],
  })
  assert.equal(ownerAccess.isTeamMember, false)
  assert.equal(ownerAccess.hasTeamAccess, true)
  assert.equal(ownerAccess.hasSupportAccess, true)
  assert.equal(ownerAccess.canEditBranding, true)

  // Team member gets only granted permissions, locked from Team/Support/Branding
  const memberAccess = resolveTenantFeatureAccess({
    organizationType: "coaching",
    role: "team_member",
    rawExamTypes: ["COMPETITIVE", "OTHER", "ASPIRANTS"],
    teamPermissions: {
      examAccess: false,
      competitiveAccess: true,
      otherExamsAccess: false,
      aspirantsAccess: true,
      resultsAccess: false,
    },
  })
  assert.equal(memberAccess.isTeamMember, true)
  assert.equal(memberAccess.hasTeamAccess, false)
  assert.equal(memberAccess.hasExamAccess, false)
  assert.equal(memberAccess.hasCompetitiveAccess, true)
  assert.equal(memberAccess.hasOtherExamsAccess, false)
  assert.equal(memberAccess.hasAspirantsAccess, true)
  assert.equal(memberAccess.hasResultsAccess, false)
  assert.equal(memberAccess.hasSupportAccess, false)
  assert.equal(memberAccess.canEditBranding, false)

  // Organization subscription caps Team Member permissions even if member flag was true
  const cappedAccess = resolveTenantFeatureAccess({
    organizationType: "coaching",
    role: "team_member",
    rawExamTypes: ["OTHER", "ASPIRANTS"],
    features: { neetJeeGenerator: false },
    teamPermissions: {
      examAccess: true,
      competitiveAccess: true,
      otherExamsAccess: true,
      aspirantsAccess: true,
      resultsAccess: true,
    },
  })
  assert.equal(cappedAccess.hasCompetitiveAccess, false)
  assert.equal(cappedAccess.hasExamAccess, true)
  assert.equal(cappedAccess.hasOtherExamsAccess, true)

  // Expired plan disables all Team Member features
  const expiredMember = resolveTenantFeatureAccess({
    organizationType: "coaching",
    role: "team_member",
    isExpired: true,
    rawExamTypes: ["COMPETITIVE", "OTHER", "ASPIRANTS"],
    teamPermissions: { examAccess: true, competitiveAccess: true, resultsAccess: true },
  })
  assert.equal(expiredMember.hasExamAccess, false)
  assert.equal(expiredMember.hasCompetitiveAccess, false)
  assert.equal(expiredMember.hasResultsAccess, false)

  // College Admin & Department NEVER receive coaching Team Management access
  const collegeAdmin = resolveTenantFeatureAccess({ organizationType: "college", role: "institute" })
  assert.equal(collegeAdmin.hasTeamAccess, false)
  assert.equal(collegeAdmin.isTeamMember, false)
})

test("subject-wise entrance exam permissions normalize, validate payloads, and scope team access", () => {
  assert.deepEqual(
    normalizeCompetitiveSubjects(["biology", "PHYSICS", "Physics", "Unknown"]),
    ["Physics", "Biology"]
  )

  const allSubjectsMember = { competitiveAccess: true, competitiveSubjects: [] }
  assert.equal(canTeamMemberAccessCompetitiveSubjects(allSubjectsMember, ["Physics", "Chemistry"]), true)
  assert.equal(canTeamMemberAccessCompetitiveSubjects(allSubjectsMember, ["Biology"]), true)

  const physicsOnlyMember = { competitiveAccess: true, competitiveSubjects: ["Physics"] }
  assert.equal(canTeamMemberAccessCompetitiveSubjects(physicsOnlyMember, ["Physics"]), true)
  assert.equal(canTeamMemberAccessCompetitiveSubjects(physicsOnlyMember, ["Chemistry"]), false)
  assert.equal(canTeamMemberAccessCompetitiveSubjects(physicsOnlyMember, ["Physics + Chemistry"]), false)
  assert.equal(canTeamMemberAccessCompetitiveSubjects(physicsOnlyMember, []), false)

  const pcMember = { competitiveAccess: true, competitiveSubjects: ["Physics", "Chemistry"] }
  assert.equal(canTeamMemberAccessCompetitiveSubjects(pcMember, ["Physics + Chemistry"]), true)
  assert.equal(canTeamMemberAccessCompetitiveSubjects(pcMember, ["Physics", "Mathematics"]), false)

  const disabledMember = { competitiveAccess: false, competitiveSubjects: ["Physics"] }
  assert.equal(canTeamMemberAccessCompetitiveSubjects(disabledMember, ["Physics"]), false)

  const extracted = extractEntranceSubjectsFromExamPayload({
    subject: "Physics",
    sections: [
      { name: "Physics Section", questions: [{ subject: "Physics" }] },
      { name: "Chemistry", questions: [{ subject: "Chemistry" }] },
    ],
    settings: {
      competitiveGenerator: {
        selectedSubjects: ["Physics", "Chemistry"],
        selectedSubject: "Physics",
      },
    },
  })
  assert.deepEqual(extracted, ["Physics", "Chemistry"])
  assert.equal(canTeamMemberAccessCompetitiveSubjects(physicsOnlyMember, extracted), false)

  const physicsAccess = resolveTenantFeatureAccess({
    organizationType: "coaching",
    role: "team_member",
    rawExamTypes: ["COMPETITIVE"],
    teamPermissions: { competitiveAccess: true, competitiveSubjects: ["physics"] },
  })
  assert.equal(physicsAccess.hasCompetitiveAccess, true)
  assert.deepEqual(physicsAccess.allowedCompetitiveSubjects, ["Physics"])

  const downgradedPlanAccess = resolveTenantFeatureAccess({
    organizationType: "coaching",
    role: "team_member",
    rawExamTypes: ["CUSTOM"],
    features: { neetJeeGenerator: false },
    teamPermissions: { competitiveAccess: true, competitiveSubjects: ["Physics"] },
  })
  assert.equal(downgradedPlanAccess.hasCompetitiveAccess, false)
  assert.deepEqual(downgradedPlanAccess.allowedCompetitiveSubjects, [])

  assert.equal(hasAnyTeamPermission({ competitiveSubjects: [] }), false)
  assert.equal(hasAnyTeamPermission({ resultsAccess: true }), true)

  const disabledTeamOrgAccess = resolveTenantFeatureAccess({
    organizationType: "coaching",
    role: "institute",
    features: { teamManagement: false },
  })
  assert.equal(disabledTeamOrgAccess.hasTeamAccess, false)

  const enabledTeamOrgAccess = resolveTenantFeatureAccess({
    organizationType: "coaching",
    role: "institute",
    features: { teamManagement: true },
  })
  assert.equal(enabledTeamOrgAccess.hasTeamAccess, true)
})

