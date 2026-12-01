/**
 * Single switch controlling full-site Under Maintenance lockdown.
 * Set MAINTENANCE_MODE="false" (or NEXT_PUBLIC_MAINTENANCE_MODE="false")
 * when production updates are complete to restore full access.
 */
export function isMaintenanceModeEnabled(): boolean {
  const raw = process.env.MAINTENANCE_MODE ?? process.env.NEXT_PUBLIC_MAINTENANCE_MODE
  if (typeof raw === "string" && raw.trim().length > 0) {
    return raw.trim().toLowerCase() !== "false"
  }
  return true
}

export type MaintenanceDecision = "allow" | "redirect_home" | "block_api"

export function evaluateMaintenanceRequest(pathname: string): MaintenanceDecision {
  if (!isMaintenanceModeEnabled()) {
    return "allow"
  }

  if (pathname === "/api" || pathname.startsWith("/api/")) {
    return "block_api"
  }

  if (pathname !== "/") {
    return "redirect_home"
  }

  return "allow"
}
