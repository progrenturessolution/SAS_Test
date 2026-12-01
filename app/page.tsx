import LandingPage from "@/components/home/LandingPage"
import { UnderMaintenancePage } from "@/components/maintenance/UnderMaintenancePage"
import { isMaintenanceModeEnabled } from "@/lib/maintenance"

export const dynamic = "force-dynamic"

export default function HomePage() {
  if (isMaintenanceModeEnabled()) {
    return <UnderMaintenancePage />
  }

  return <LandingPage />
}
