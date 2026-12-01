import LandingPage from "@/components/home/LandingPage"
import { UnderMaintenancePage } from "@/components/maintenance/UnderMaintenancePage"

/**
 * Shows the Under Maintenance screen on `/` while production updates are rolled out.
 * Set NEXT_PUBLIC_MAINTENANCE_MODE="false" (or flip the flag below to false)
 * to restore the full public Home Page.
 */
const IS_MAINTENANCE_MODE = process.env.NEXT_PUBLIC_MAINTENANCE_MODE !== "false"

export default function HomePage() {
  if (IS_MAINTENANCE_MODE) {
    return <UnderMaintenancePage />
  }

  return <LandingPage />
}
