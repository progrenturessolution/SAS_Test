import test from "node:test"
import assert from "node:assert/strict"
import {
  buildAnsweredQuestionIdSet,
  findNextSwitchableTabOnExpiry,
  getSectionLockState,
  hasNonEmptyAnswerValue,
  type SectionTimingTabInfo,
} from "../lib/examTiming"

const SAMPLE_TABS: SectionTimingTabInfo[] = [
  {
    id: "sec_0",
    title: "Physics",
    shortTitle: "Physics",
    timerKey: "sec_0",
    questions: [{ _id: "p1" }, { _id: "p2" }],
  },
  {
    id: "sec_1",
    title: "Chemistry",
    shortTitle: "Chemistry",
    timerKey: "sec_1",
    questions: [{ _id: "c1" }, { _id: "c2" }],
  },
  {
    id: "sec_2",
    title: "Maths",
    shortTitle: "Maths",
    timerKey: "sec_2",
    questions: [{ _id: "m1" }, { _id: "m2" }],
  },
]

test("hasNonEmptyAnswerValue distinguishes real answers from blank values", () => {
  assert.equal(hasNonEmptyAnswerValue("A"), true)
  assert.equal(hasNonEmptyAnswerValue(["", "Option B"]), true)
  assert.equal(hasNonEmptyAnswerValue(""), false)
  assert.equal(hasNonEmptyAnswerValue("   "), false)
  assert.equal(hasNonEmptyAnswerValue(["", "  "]), false)
  assert.equal(hasNonEmptyAnswerValue([]), false)
  assert.equal(hasNonEmptyAnswerValue(null), false)
})

test("combined timing mode keeps every section unlocked", () => {
  const answeredIds = buildAnsweredQuestionIdSet([])
  for (const tab of SAMPLE_TABS) {
    const state = getSectionLockState(tab.id, {
      isSectionWiseTiming: false,
      tabs: SAMPLE_TABS,
      sectionTimeLeft: { sec_0: 600, sec_1: 600, sec_2: 600 },
      answeredIds,
    })
    assert.deepEqual(state, { locked: false, reason: null, blockingTab: null })
  }
})

test("section-wise locks upcoming sections until previous section expires or is fully answered", () => {
  const baseTimers = { sec_0: 600, sec_1: 600, sec_2: 600 }

  // Initially only Physics (sec_0) is unlocked
  const partialAnswers = buildAnsweredQuestionIdSet([
    { questionId: "p1", answer: "A" },
    { questionId: "p2", answer: "   " },
  ])
  assert.equal(
    getSectionLockState("sec_0", {
      isSectionWiseTiming: true,
      tabs: SAMPLE_TABS,
      sectionTimeLeft: baseTimers,
      answeredIds: partialAnswers,
    }).locked,
    false
  )
  const chemLockedInitial = getSectionLockState("sec_1", {
    isSectionWiseTiming: true,
    tabs: SAMPLE_TABS,
    sectionTimeLeft: baseTimers,
    answeredIds: partialAnswers,
  })
  assert.equal(chemLockedInitial.locked, true)
  assert.equal(chemLockedInitial.reason, "waiting_previous")
  assert.equal(chemLockedInitial.blockingTab?.id, "sec_0")

  // Once all questions in Physics are answered, Chemistry unlocks early even with time left
  const physicsDoneAnswers = buildAnsweredQuestionIdSet([
    { questionId: "p1", answer: "A" },
    { questionId: "p2", answer: "B" },
  ])
  assert.equal(
    getSectionLockState("sec_1", {
      isSectionWiseTiming: true,
      tabs: SAMPLE_TABS,
      sectionTimeLeft: { sec_0: 360, sec_1: 600, sec_2: 600 },
      answeredIds: physicsDoneAnswers,
    }).locked,
    false
  )
  const mathsStillLocked = getSectionLockState("sec_2", {
    isSectionWiseTiming: true,
    tabs: SAMPLE_TABS,
    sectionTimeLeft: { sec_0: 360, sec_1: 600, sec_2: 600 },
    answeredIds: physicsDoneAnswers,
  })
  assert.equal(mathsStillLocked.locked, true)
  assert.equal(mathsStillLocked.reason, "waiting_previous")
  assert.equal(mathsStillLocked.blockingTab?.id, "sec_1")
})

test("section-wise unlocks next section when previous section timer hits zero even with skipped questions", () => {
  const answeredIds = buildAnsweredQuestionIdSet([{ questionId: "p1", answer: "A" }])
  const timers = { sec_0: 0, sec_1: 600, sec_2: 600 }

  const physState = getSectionLockState("sec_0", {
    isSectionWiseTiming: true,
    tabs: SAMPLE_TABS,
    sectionTimeLeft: timers,
    answeredIds,
  })
  assert.equal(physState.locked, true)
  assert.equal(physState.reason, "expired")

  const chemState = getSectionLockState("sec_1", {
    isSectionWiseTiming: true,
    tabs: SAMPLE_TABS,
    sectionTimeLeft: timers,
    answeredIds,
  })
  assert.equal(chemState.locked, false)

  const mathsState = getSectionLockState("sec_2", {
    isSectionWiseTiming: true,
    tabs: SAMPLE_TABS,
    sectionTimeLeft: timers,
    answeredIds,
  })
  assert.equal(mathsState.locked, true)
  assert.equal(mathsState.reason, "waiting_previous")
})

test("grouped timing keeps shared pool sections open together and gates the next pool", () => {
  const groupedTabs: SectionTimingTabInfo[] = [
    { id: "sec_0", title: "Physics", shortTitle: "Physics", timerKey: "grp_1", questions: [{ _id: "p1" }] },
    { id: "sec_1", title: "Chemistry", shortTitle: "Chemistry", timerKey: "grp_1", questions: [{ _id: "c1" }] },
    { id: "sec_2", title: "Maths", shortTitle: "Maths", timerKey: "grp_2", questions: [{ _id: "m1" }] },
  ]
  const timers = { grp_1: 1200, grp_2: 600 }

  // Only Physics answered, Chemistry still unanswered inside grp_1
  const onlyPhys = buildAnsweredQuestionIdSet([{ questionId: "p1", answer: "A" }])
  assert.equal(
    getSectionLockState("sec_0", {
      isSectionWiseTiming: true,
      tabs: groupedTabs,
      sectionTimeLeft: timers,
      answeredIds: onlyPhys,
    }).locked,
    false
  )
  assert.equal(
    getSectionLockState("sec_1", {
      isSectionWiseTiming: true,
      tabs: groupedTabs,
      sectionTimeLeft: timers,
      answeredIds: onlyPhys,
    }).locked,
    false
  )
  const mathsLocked = getSectionLockState("sec_2", {
    isSectionWiseTiming: true,
    tabs: groupedTabs,
    sectionTimeLeft: timers,
    answeredIds: onlyPhys,
  })
  assert.equal(mathsLocked.locked, true)
  assert.equal(mathsLocked.reason, "waiting_previous")
  assert.equal(mathsLocked.blockingTab?.id, "sec_1")

  // Both Physics and Chemistry answered -> Maths unlocks
  const grp1Done = buildAnsweredQuestionIdSet([
    { questionId: "p1", answer: "A" },
    { questionId: "c1", answer: "B" },
  ])
  assert.equal(
    getSectionLockState("sec_2", {
      isSectionWiseTiming: true,
      tabs: groupedTabs,
      sectionTimeLeft: timers,
      answeredIds: grp1Done,
    }).locked,
    false
  )
})

test("findNextSwitchableTabOnExpiry prefers advancing forward before returning to earlier unspent time", () => {
  const answeredIds = buildAnsweredQuestionIdSet([
    { questionId: "p1", answer: "A" },
    { questionId: "p2", answer: "B" },
  ])

  // Physics has 300s left from early completion, Chemistry just expired, Maths has 600s -> switch forward to Maths
  const forwardChoice = findNextSwitchableTabOnExpiry({
    curSecId: "sec_1",
    curTimerKey: "sec_1",
    tabs: SAMPLE_TABS,
    sectionTimeLeft: { sec_0: 300, sec_1: 0, sec_2: 600 },
    answeredIds,
  })
  assert.equal(forwardChoice?.id, "sec_2")

  // When all timers reach 0, returns null (ready for final auto-submit)
  const exhausted = findNextSwitchableTabOnExpiry({
    curSecId: "sec_2",
    curTimerKey: "sec_2",
    tabs: SAMPLE_TABS,
    sectionTimeLeft: { sec_0: 0, sec_1: 0, sec_2: 0 },
    answeredIds,
  })
  assert.equal(exhausted, null)
})

