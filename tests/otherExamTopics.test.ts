import test from "node:test"
import assert from "node:assert/strict"
import {
  computeTopicFormatMatrix,
  distributeTopicCountsEvenly,
  groupQuestionsForPaper,
  orderQuestionsForPaper,
  pickNextDeficitCustomSectionCell,
  pickNextDeficitTopicFormat,
  planCustomSectionBatches,
  planTopicFormatBatches,
  resolveEffectiveTopicCounts,
  scaleDifficultyCountsToTotal,
  sliceDifficultyDeficit,
  sortQuestionsByTopics,
} from "../lib/otherExamTopics"

test("scaleDifficultyCountsToTotal scales proportionally with exact total sum", () => {
  const scaled = scaleDifficultyCountsToTotal({ easy: 10, medium: 20, hard: 10 }, 25)
  assert.equal(scaled.easy + scaled.medium + scaled.hard, 25)
  assert.deepEqual(scaled, { easy: 6, medium: 13, hard: 6 })

  const fallback = scaleDifficultyCountsToTotal({ easy: 0, medium: 0, hard: 0 }, 20)
  assert.deepEqual(fallback, { easy: 6, medium: 10, hard: 4 })
})

test("sliceDifficultyDeficit honors remaining easy/medium/hard targets strictly", () => {
  const target = { easy: 4, medium: 4, hard: 2 }
  const existing = [
    { difficulty: "easy" },
    { difficulty: "easy" },
    { difficulty: "easy" },
    { difficulty: "easy" },
    { difficulty: "medium" },
    { difficulty: "medium" },
    { difficulty: "medium" },
  ]
  const slice = sliceDifficultyDeficit(target, existing, 3)
  assert.deepEqual(slice, { easy: 0, medium: 1, hard: 2 })

  const partial = sliceDifficultyDeficit(target, [{ difficulty: "easy" }], 2)
  assert.equal(partial.easy + partial.medium + partial.hard, 2)
  assert.ok(partial.easy <= 3 && partial.medium <= 4 && partial.hard <= 2)
})

test("distributeTopicCountsEvenly splits counts with remainder assigned to earlier topics", () => {
  assert.deepEqual(distributeTopicCountsEvenly(["Polity", "History", "Geography"], 10), {
    Polity: 4,
    History: 3,
    Geography: 3,
  })
  assert.deepEqual(distributeTopicCountsEvenly([], 10), {})
})

test("resolveEffectiveTopicCounts falls back to even split when none are customized", () => {
  assert.deepEqual(resolveEffectiveTopicCounts(["A", "B"], {}, 15), {
    A: 8,
    B: 7,
  })
  assert.deepEqual(resolveEffectiveTopicCounts(["A", "B", "C"], { A: 10, B: 5 }, 15), {
    A: 10,
    B: 5,
    C: 0,
  })
})

test("planTopicFormatBatches spreads every format evenly across all topics with exact totals", () => {
  const formats = [
    { formatId: "mcq_single", formatLabel: "MCQ", count: 20, marks: 1 },
    { formatId: "assertion", formatLabel: "Assertion", count: 12, marks: 1 },
    { formatId: "diagram", formatLabel: "Diagram", count: 12, marks: 1 },
    { formatId: "fib", formatLabel: "Fill in the Blanks", count: 16, marks: 1 },
  ]
  const topics = [
    { topic: "Physics", count: 15 },
    { topic: "Chemistry", count: 15 },
    { topic: "Biology", count: 15 },
    { topic: "Math", count: 15 },
  ]

  const matrix = computeTopicFormatMatrix(formats, topics)
  for (const t of topics) {
    assert.equal(
      matrix.find((c) => c.topic === t.topic && c.formatId === "mcq_single")?.count,
      5
    )
    assert.equal(
      matrix.find((c) => c.topic === t.topic && c.formatId === "assertion")?.count,
      3
    )
    assert.equal(
      matrix.find((c) => c.topic === t.topic && c.formatId === "diagram")?.count,
      3
    )
    assert.equal(
      matrix.find((c) => c.topic === t.topic && c.formatId === "fib")?.count,
      4
    )
  }

  // Also check uneven split: exact row sums, exact col sums, and no format clumped in 1 topic
  const unevenFormats = [
    { formatId: "mcq_single", formatLabel: "MCQ", count: 30, marks: 1 },
    { formatId: "assertion", formatLabel: "Assertion", count: 10, marks: 1 },
    { formatId: "fib", formatLabel: "FIB", count: 10, marks: 1 },
    { formatId: "diagram", formatLabel: "Diagram", count: 10, marks: 1 },
  ]
  const batches = planTopicFormatBatches(unevenFormats, topics)
  const sumByTopic = new Map<string, number>()
  const sumByFormat = new Map<string, number>()
  const sumByCell = new Map<string, number>()
  for (const b of batches) {
    const t = b.targetTopic || ""
    sumByTopic.set(t, (sumByTopic.get(t) || 0) + b.count)
    sumByFormat.set(b.formatId, (sumByFormat.get(b.formatId) || 0) + b.count)
    sumByCell.set(`${t}::${b.formatId}`, (sumByCell.get(`${t}::${b.formatId}`) || 0) + b.count)
  }
  for (const t of topics) {
    assert.equal(sumByTopic.get(t.topic), 15)
    assert.ok((sumByCell.get(`${t.topic}::assertion`) || 0) >= 2)
    assert.ok((sumByCell.get(`${t.topic}::fib`) || 0) >= 2)
    assert.ok((sumByCell.get(`${t.topic}::diagram`) || 0) >= 2)
  }
  assert.equal(sumByFormat.get("mcq_single"), 30)
  assert.equal(sumByFormat.get("assertion"), 10)
  assert.equal(sumByFormat.get("fib"), 10)
  assert.equal(sumByFormat.get("diagram"), 10)
})

test("pickNextDeficitTopicFormat targets the exact missing (topic, format) cell", () => {
  const formats = [
    { formatId: "mcq_single", formatLabel: "MCQ", count: 4, marks: 1 },
    { formatId: "fib", formatLabel: "FIB", count: 4, marks: 1 },
  ]
  const topics = [
    { topic: "Physics", count: 4 },
    { topic: "Math", count: 4 },
  ]
  const planned = computeTopicFormatMatrix(formats, topics)
  const cellCounts = new Map<string, number>([
    ["Physics::mcq_single", 2],
    ["Physics::fib", 2],
    ["Math::mcq_single", 2],
    ["Math::fib", 0],
  ])
  const pick = pickNextDeficitTopicFormat(
    planned,
    formats,
    topics,
    cellCounts,
    new Map([["mcq_single", 4], ["fib", 2]]),
    new Map([["Physics", 4], ["Math", 2]]),
    2
  )
  assert.equal(pick.targetTopic, "Math")
  assert.equal(pick.formatId, "fib")
  assert.equal(pick.needed, 2)
})

test("groupQuestionsForPaper orders sections by custom formatOrder with topic subsections inside", () => {
  const qs = [
    { id: "1", chapter: "Bio", questionFormat: "fib", marks: 1 },
    { id: "2", chapter: "Math", questionFormat: "diagram", marks: 2 },
    { id: "3", chapter: "Physics", questionFormat: "mcq_single", marks: 1 },
    { id: "4", chapter: "Chemistry", questionFormat: "mcq_single", marks: 1 },
    { id: "5", chapter: "Physics", questionFormat: "diagram", marks: 2 },
    { id: "6", chapter: "Physics", questionFormat: "true_false", marks: 1 },
  ]
  const sections = groupQuestionsForPaper(qs, {
    layoutMode: "by_format",
    formatOrder: ["mcq_single", "diagram", "true_false", "fib"],
    topicOrder: ["Physics", "Chemistry", "Math", "Bio"],
  })
  assert.deepEqual(
    sections.map((s) => s.title),
    ["MCQ Section", "Diagram-Based Section", "True / False Section", "Fill in the Blanks Section"]
  )
  assert.deepEqual(
    sections[0].subsections.map((sub) => sub.title),
    ["Physics", "Chemistry"]
  )
  assert.deepEqual(
    sections[1].subsections.map((sub) => sub.title),
    ["Physics", "Math"]
  )
  assert.deepEqual(
    orderQuestionsForPaper(qs, {
      layoutMode: "by_format",
      formatOrder: ["mcq_single", "diagram", "true_false", "fib"],
      topicOrder: ["Physics", "Chemistry", "Math", "Bio"],
    }).map((q) => q.id),
    ["3", "4", "5", "2", "6", "1"]
  )

  const byTopic = groupQuestionsForPaper(qs, {
    layoutMode: "by_topic",
    formatOrder: ["diagram", "mcq_single", "true_false", "fib"],
    topicOrder: ["Physics", "Chemistry", "Math", "Bio"],
  })
  assert.deepEqual(
    byTopic.map((s) => s.title),
    ["Physics", "Chemistry", "Math", "Bio"]
  )
  assert.deepEqual(
    byTopic[0].subsections.map((sub) => sub.title),
    ["Diagram-Based Section", "MCQ Section", "True / False Section"]
  )
})

test("planCustomSectionBatches and custom section grouping honor per-topic types, numerical focus, and section assignment", () => {
  const plan = planCustomSectionBatches([
    {
      id: "sec_a",
      name: "Section A",
      rows: [
        { id: "r1", topic: "Math", formatOption: "diagram", count: 10, marks: 2 },
        { id: "r2", topic: "Bio", formatOption: "mcq_single", count: 5, marks: 1 },
      ],
    },
    {
      id: "sec_b",
      name: "Section B",
      rows: [
        { id: "r3", topic: "Math", formatOption: "numerical", count: 5, marks: 3 },
      ],
    },
  ])

  assert.equal(plan.totalQuestions, 20)
  assert.equal(plan.totalMarks, 40)
  const mathDiagSum = plan.batches
    .filter((b) => b.sectionId === "sec_a" && b.targetTopic === "Math" && b.formatId === "diagram")
    .reduce((s, b) => s + b.count, 0)
  const mathNumBatch = plan.batches.find(
    (b) => b.sectionId === "sec_b" && b.targetTopic === "Math" && b.formatOption === "numerical"
  )
  assert.equal(mathDiagSum, 10)
  assert.ok(mathNumBatch && mathNumBatch.formatId === "mcq_single" && mathNumBatch.customInstructions?.includes("NUMERICAL FOCUS"))

  // Deficit picker targets exact missing (section, topic, formatOption)
  const missing = pickNextDeficitCustomSectionCell(plan.cells, [
    { sectionId: "sec_a", chapter: "Math", customFormatKey: "diagram" },
    { sectionId: "sec_a", chapter: "Bio", customFormatKey: "mcq_single" },
  ])
  assert.equal(missing?.sectionId, "sec_a")
  assert.equal(missing?.targetTopic, "Math")
  assert.equal(missing?.formatOption, "diagram")
  assert.equal(missing?.needed, 9)

  // Grouping keeps Section A -> Section B order with topic-type subsections
  const grouped = groupQuestionsForPaper(
    [
      { id: "1", sectionName: "Section B", chapter: "Math", customFormatLabel: "Numerical", questionFormat: "mcq_single", marks: 3 },
      { id: "2", sectionName: "Section A", chapter: "Math", customFormatLabel: "Diagram", questionFormat: "diagram", marks: 2 },
      { id: "3", sectionName: "Section A", chapter: "Bio", customFormatLabel: "MCQ", questionFormat: "mcq_single", marks: 1 },
    ],
    {
      layoutMode: "by_custom_section",
      customSectionOrder: ["Section A", "Section B"],
      customRowOrder: ["Section A::Bio — MCQ", "Section A::Math — Diagram", "Section B::Math — Numerical"],
      topicOrder: ["Math", "Bio"],
    }
  )
  assert.deepEqual(grouped.map((s) => s.title), ["Section A", "Section B"])
  assert.deepEqual(grouped[0].subsections.map((s) => s.title), ["Bio — MCQ", "Math — Diagram"])
  assert.deepEqual(grouped[1].subsections.map((s) => s.title), ["Math — Numerical"])
})

test("sortQuestionsByTopics orders questions strictly by user topic sequence", () => {
  const input = [
    { id: "1", chapter: "Geography" },
    { id: "2", chapter: "Unrelated Misc" },
    { id: "3", chapter: "History" },
    { id: "4", chapter: "Polity" },
    { id: "5", chapter: "Indian Polity Basics" },
  ]
  const sorted = sortQuestionsByTopics(input, ["Polity", "History", "Geography"])
  assert.deepEqual(
    sorted.map((q) => q.id),
    ["4", "5", "3", "1", "2"]
  )
})

