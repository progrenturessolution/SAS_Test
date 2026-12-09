export type ExamTimingMode = "combined" | "section_wise" | "grouped"

export interface TimingGroupConfig {
  id: string
  label: string
  subjects: string[]
  duration: number
}

export function normalizeExamTimingMode(mode?: unknown): ExamTimingMode {
  if (mode === "section_wise") return "section_wise"
  if (mode === "grouped") return "grouped"
  return "combined"
}

export function formatTimingGroupLabel(subjects: string[], customLabel?: string): string {
  const cleanCustom = String(customLabel || "").trim()
  if (cleanCustom) return cleanCustom
  if (!subjects || subjects.length === 0) return "Section Timer"
  return subjects.join(" + ")
}

/**
 * Ensures every active subject belongs to strictly one timing group,
 * prunes subjects no longer present in the exam, removes empty groups,
 * and ensures valid positive integer durations.
 */
export function reconcileTimingGroups(
  activeSubjects: string[],
  rawGroups: TimingGroupConfig[],
  fallbackTotalMinutes = 60
): TimingGroupConfig[] {
  const subjects = Array.from(
    new Set(activeSubjects.map((s) => String(s || "").trim()).filter(Boolean))
  )
  if (subjects.length === 0) return []

  const subjectSet = new Set(subjects)
  const assigned = new Set<string>()
  const cleaned: TimingGroupConfig[] = []

  ;(Array.isArray(rawGroups) ? rawGroups : []).forEach((grp, idx) => {
    const grpSubjects = Array.from(
      new Set(
        (Array.isArray(grp?.subjects) ? grp.subjects : [])
          .map((s) => String(s || "").trim())
          .filter((s) => subjectSet.has(s) && !assigned.has(s))
      )
    )
    if (grpSubjects.length === 0) return
    grpSubjects.forEach((s) => assigned.add(s))

    const rawLabel = String(grp?.label || "").trim()
    const isAutoJoinedLabel =
      !rawLabel ||
      rawLabel.includes(" + ") ||
      rawLabel === "Combined Group" ||
      subjects.includes(rawLabel)

    cleaned.push({
      id: String(grp?.id || `grp_${idx + 1}`).trim() || `grp_${idx + 1}`,
      label: isAutoJoinedLabel ? grpSubjects.join(" + ") : rawLabel,
      subjects: grpSubjects,
      duration: Math.max(1, Math.min(360, Math.round(Number(grp?.duration) || 15))),
    })
  })

  const unassigned = subjects.filter((s) => !assigned.has(s))

  if (cleaned.length === 0) {
    // Seed a smart default split: if 3+ subjects, combine first (N-1) or first 2 + remaining separate
    if (subjects.length >= 3) {
      const splitCount = subjects.length === 3 ? 2 : Math.min(2, subjects.length - 1)
      const firstGroupSubjects = subjects.slice(0, splitCount)
      const remaining = subjects.slice(splitCount)
      const total = Math.max(subjects.length * 10, Math.round(fallbackTotalMinutes || 30))
      const firstDur = Math.max(5, Math.round((firstGroupSubjects.length / subjects.length) * total))
      const remEach = Math.max(5, Math.round((total - firstDur) / Math.max(1, remaining.length)))

      const seeded: TimingGroupConfig[] = [
        {
          id: "grp_1",
          label: firstGroupSubjects.join(" + "),
          subjects: firstGroupSubjects,
          duration: firstDur,
        },
      ]
      remaining.forEach((sub, idx) => {
        seeded.push({
          id: `grp_${idx + 2}`,
          label: sub,
          subjects: [sub],
          duration: remEach,
        })
      })
      return seeded
    }

    return [
      {
        id: "grp_1",
        label: subjects.join(" + "),
        subjects,
        duration: Math.max(5, Math.round(fallbackTotalMinutes || 30)),
      },
    ]
  }

  unassigned.forEach((sub, idx) => {
    const nextId = `grp_${cleaned.length + idx + 1}`
    cleaned.push({
      id: nextId,
      label: sub,
      subjects: [sub],
      duration: 15,
    })
  })

  return cleaned
}

