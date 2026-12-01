import test from "node:test"
import assert from "node:assert/strict"

import {
  normalizeOrganizationType,
  isSuperAdminSession,
  isDepartmentSession,
  isOrganizationAdminSession,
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
} from "../lib/examEditHelper"

test("normalizeOrganizationType distinguishes college vs coaching", () => {
  assert.equal(normalizeOrganizationType("college"), "college")
  assert.equal(normalizeOrganizationType(" COLLEGE "), "college")
  assert.equal(normalizeOrganizationType("coaching"), "coaching")
  assert.equal(normalizeOrganizationType(undefined), "coaching")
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

  const expiredCollege = resolveTenantFeatureAccess({
    organizationType: "college",
    role: "department",
    departmentId: "dept-cse",
    isExpired: true,
  })
  assert.equal(expiredCollege.hasExamAccess, false)
  assert.equal(expiredCollege.hasDepartmentalExamsAccess, false)
  assert.equal(expiredCollege.hasAspirantsAccess, false)
})

test("examEditHelper classifies DEPARTMENTAL exams accurately", () => {
  assert.equal(getExamSectionSource({ examType: "DEPARTMENTAL" }), "departmental")
  assert.equal(getExamSectionLabel({ examType: "DEPARTMENTAL" }), "Departmental Exam")
  assert.equal(
    getExamEditUrl({ _id: "ex-1", examType: "DEPARTMENTAL" }),
    "/admin/exams/ex-1/edit"
  )
  assert.equal(getExamSectionSource({ examType: "NEET" }), "entrance")
  assert.equal(getExamSectionSource({ examType: "OTHER" }), "other")
  assert.equal(getExamSectionSource({ examType: "CUSTOM" }), "exam")
})

