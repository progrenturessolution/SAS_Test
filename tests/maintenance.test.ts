import test from "node:test"
import assert from "node:assert/strict"
import { evaluateMaintenanceRequest, isMaintenanceModeEnabled } from "../lib/maintenance"

test("maintenance lockdown blocks login/admin/exam URLs and APIs while allowing /", () => {
  const prevMaint = process.env.MAINTENANCE_MODE
  const prevPublicMaint = process.env.NEXT_PUBLIC_MAINTENANCE_MODE

  try {
    delete process.env.MAINTENANCE_MODE
    delete process.env.NEXT_PUBLIC_MAINTENANCE_MODE
    assert.equal(isMaintenanceModeEnabled(), true)

    assert.equal(evaluateMaintenanceRequest("/"), "allow")

    for (const blockedPath of [
      "/admin",
      "/admin/login",
      "/institute/login",
      "/department/login",
      "/admin/exams",
      "/exam/12345",
      "/exam/12345/take",
    ]) {
      assert.equal(
        evaluateMaintenanceRequest(blockedPath),
        "redirect_home",
        `Expected redirect_home for ${blockedPath}`
      )
    }

    for (const apiPath of ["/api", "/api/auth/login", "/api/exams", "/api/admin/stats"]) {
      assert.equal(
        evaluateMaintenanceRequest(apiPath),
        "block_api",
        `Expected block_api for ${apiPath}`
      )
    }

    process.env.MAINTENANCE_MODE = "false"
    assert.equal(isMaintenanceModeEnabled(), false)
    assert.equal(evaluateMaintenanceRequest("/institute/login"), "allow")
    assert.equal(evaluateMaintenanceRequest("/admin"), "allow")
    assert.equal(evaluateMaintenanceRequest("/api/auth/login"), "allow")
  } finally {
    if (prevMaint === undefined) delete process.env.MAINTENANCE_MODE
    else process.env.MAINTENANCE_MODE = prevMaint
    if (prevPublicMaint === undefined) delete process.env.NEXT_PUBLIC_MAINTENANCE_MODE
    else process.env.NEXT_PUBLIC_MAINTENANCE_MODE = prevPublicMaint
  }
})
