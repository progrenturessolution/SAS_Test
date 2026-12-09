import { saveCachedExamInstitute, saveExamLaunchPayload } from "@/lib/examLaunchCache"

export interface LaunchStudentExamResult {
  ok: boolean
  error?: string
  alreadySubmitted?: boolean
  attemptId?: string
  showResults?: boolean
}

/**
 * Starts or resumes an exam for the currently signed-in coaching student,
 * primes the launch cache, and navigates straight into /exam/[id]/take.
 */
export async function launchStudentExam(
  examId: string,
  navigate: (href: string) => void
): Promise<LaunchStudentExamResult> {
  try {
    const res = await fetch("/api/student/launch-exam", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ examId }),
    })

    const data = await res.json().catch(() => ({}))

    if (res.status === 409 && data?.alreadySubmitted && data?.attempt?._id) {
      return {
        ok: false,
        alreadySubmitted: true,
        attemptId: String(data.attempt._id),
        error: "You have already submitted this exam.",
      }
    }

    if (!res.ok || !data?.attempt?._id) {
      return {
        ok: false,
        error: data?.error || "Unable to start exam right now.",
      }
    }

    if (data.exam?.institute) {
      saveCachedExamInstitute(examId, data.exam.institute)
    }

    if (data.exam) {
      saveExamLaunchPayload(examId, String(data.attempt._id), {
        exam: data.exam,
        attempt: data.attempt,
        showResults: data.showResults !== false,
      })
    }

    navigate(`/exam/${examId}/take?attemptId=${encodeURIComponent(String(data.attempt._id))}`)
    return { ok: true, attemptId: String(data.attempt._id) }
  } catch {
    return { ok: false, error: "Network error while starting exam." }
  }
}

