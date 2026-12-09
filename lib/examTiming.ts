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

export interface SectionTimingTabInfo {
  id: string
  shortTitle: string
  title: string
  timerKey: string
  questions: Array<{ _id: string }>
}

export type SectionLockReason = "expired" | "waiting_previous" | null

export interface SectionLockState {
  locked: boolean
  reason: SectionLockReason
  blockingTab: SectionTimingTabInfo | null
}

/**
 * Determines whether a stored question answer represents an actual non-empty response.
 */
export function hasNonEmptyAnswerValue(answerValue: unknown): boolean {
  if (Array.isArray(answerValue)) {
    return answerValue.some((item) => String(item ?? "").trim() !== "")
  }
  return Boolean(String(answerValue ?? "").trim())
}

/**
 * Builds a Set of questionIds that currently have a non-empty answer.
 */
export function buildAnsweredQuestionIdSet(
  answers: Array<{ questionId?: string; answer?: unknown }>
): Set<string> {
  const answeredIds = new Set<string>()
  for (const entry of answers || []) {
    if (entry?.questionId && hasNonEmptyAnswerValue(entry.answer)) {
      answeredIds.add(String(entry.questionId))
    }
  }
  return answeredIds
}

/**
 * Returns unique timing stage keys in the exact sequential order tabs appear.
 */
export function getOrderedTimingStageKeys(tabs: SectionTimingTabInfo[]): string[] {
  const seen = new Set<string>()
  const ordered: string[] = []
  for (const tab of tabs) {
    if (!tab.timerKey || seen.has(tab.timerKey)) continue
    seen.add(tab.timerKey)
    ordered.push(tab.timerKey)
  }
  return ordered
}

/**
 * Returns true once a timing stage has either expired OR had every question in it answered.
 */
export function isTimingStageCompleted(
  stageKey: string,
  tabs: SectionTimingTabInfo[],
  sectionTimeLeft: Record<string, number>,
  answeredIds: Set<string>
): boolean {
  if (sectionTimeLeft[stageKey] !== undefined && Number(sectionTimeLeft[stageKey]) <= 0) {
    return true
  }
  const stageTabs = tabs.filter((tab) => tab.timerKey === stageKey)
  if (stageTabs.length === 0) return true
  return stageTabs.every((tab) => tab.questions.every((q) => answeredIds.has(q._id)))
}

/**
 * Computes whether a section tab is locked due to its own timer expiring or because
 * an earlier sequential timing stage has neither expired nor been fully answered yet.
 */
export function getSectionLockState(
  tabId: string,
  params: {
    isSectionWiseTiming: boolean
    tabs: SectionTimingTabInfo[]
    sectionTimeLeft: Record<string, number>
    answeredIds: Set<string>
  }
): SectionLockState {
  const { isSectionWiseTiming, tabs, sectionTimeLeft, answeredIds } = params
  if (!isSectionWiseTiming) {
    return { locked: false, reason: null, blockingTab: null }
  }

  const targetTab = tabs.find((tab) => tab.id === tabId)
  if (!targetTab) {
    return { locked: false, reason: null, blockingTab: null }
  }

  const ownLeft = sectionTimeLeft[targetTab.timerKey]
  if (ownLeft !== undefined && Number(ownLeft) <= 0) {
    return { locked: true, reason: "expired", blockingTab: null }
  }

  const stageKeys = getOrderedTimingStageKeys(tabs)
  const targetStageIdx = stageKeys.indexOf(targetTab.timerKey)

  for (let i = 0; i < targetStageIdx; i += 1) {
    const prevKey = stageKeys[i]
    if (!isTimingStageCompleted(prevKey, tabs, sectionTimeLeft, answeredIds)) {
      const prevTabs = tabs.filter((tab) => tab.timerKey === prevKey)
      const blockingTab =
        prevTabs.find((tab) => tab.questions.some((q) => !answeredIds.has(q._id))) ||
        prevTabs[0] ||
        null
      return { locked: true, reason: "waiting_previous", blockingTab }
    }
  }

  return { locked: false, reason: null, blockingTab: null }
}

/**
 * When the active timing pool expires, picks the next forward unlocked tab first,
 * falling back to an earlier unlocked tab only if unused time remains there.
 */
export function findNextSwitchableTabOnExpiry<T extends SectionTimingTabInfo>(params: {
  curSecId: string
  curTimerKey: string
  tabs: T[]
  sectionTimeLeft: Record<string, number>
  answeredIds: Set<string>
}): T | null {
  const { curSecId, curTimerKey, tabs, sectionTimeLeft, answeredIds } = params
  const curTabIdx = tabs.findIndex((tab) => tab.id === curSecId)
  const candidates =
    curTabIdx >= 0
      ? [...tabs.slice(curTabIdx + 1), ...tabs.slice(0, curTabIdx)]
      : tabs

  return (
    candidates.find((tab) => {
      if (tab.timerKey === curTimerKey) return false
      if ((Number(sectionTimeLeft[tab.timerKey]) || 0) <= 0) return false
      return !getSectionLockState(tab.id, {
        isSectionWiseTiming: true,
        tabs,
        sectionTimeLeft,
        answeredIds,
      }).locked
    }) || null
  )
}


