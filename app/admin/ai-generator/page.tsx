import { Suspense } from "react"
import { Loader2 } from "lucide-react"
import { EntranceExamStudio } from "@/components/exams/EntranceExamStudio"

export { getSynchronizedConfigs, type GeneratedCompetitiveQuestion } from "@/components/exams/EntranceExamStudio"

export default function AIGeneratorPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F5F6FA] flex items-center justify-center">
          <div className="flex items-center gap-3 text-gray-500">
            <Loader2 className="animate-spin text-slate-700" size={24} />
            <span className="text-sm font-medium">Loading Entrance Exam Section...</span>
          </div>
        </div>
      }
    >
      <EntranceExamStudio mode="admin" />
    </Suspense>
  )
}
