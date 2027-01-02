import test from "node:test"
import assert from "node:assert/strict"
import {
  getOrLoadSummaryExam,
  getOrLoadTakeExam,
  invalidateAllExamCaches,
  invalidateExamCache,
} from "../lib/serverExamCache"

test("getOrLoadTakeExam collapses concurrent requests (singleflight) and sanitizes payload", async () => {
  invalidateAllExamCaches()
  let loaderCalls = 0
  const loader = async () => {
    loaderCalls += 1
    await new Promise((resolve) => setTimeout(resolve, 25))
    return {
      _id: "exam-1",
      title: "MHT CET Mock",
      settings: { showResults: false, competitiveGenerator: { secretPrompt: "x" } },
      sections: [
        {
          name: "Physics",
          questions: [
            {
              _id: "q1",
              type: "mcq",
              questionText: "Q1",
              correctAnswer: "A",
              explanation: "Secret",
              marks: 1,
            },
            {
              _id: "q2",
              type: "coding",
              questionText: "Code",
              marks: 10,
              testCases: [
                { input: "1", expectedOutput: "1", hidden: false },
                { input: "2", expectedOutput: "2", hidden: true },
              ],
            },
          ],
        },
      ],
    }
  }

  const results = await Promise.all(
    Array.from({ length: 20 }, () => getOrLoadTakeExam("exam-1", loader))
  )

  assert.equal(loaderCalls, 1)
  assert.equal(results.length, 20)
  for (const r of results) {
    assert.equal(r?.settings?.competitiveGenerator, undefined)
    assert.equal(r?.sections?.[0]?.questions?.[0]?.correctAnswer, undefined)
    assert.equal(r?.sections?.[0]?.questions?.[0]?.explanation, undefined)
    assert.equal(r?.sections?.[0]?.questions?.[1]?.testCases?.length, 1)
  }

  // Mutating returned top-level object (e.g. attaching institute branding) must not pollute cache
  results[0].institute = { name: "Org A" }
  const next = await getOrLoadTakeExam("exam-1", loader)
  assert.equal(loaderCalls, 1)
  assert.equal(next?.institute, undefined)

  invalidateExamCache("exam-1")
  await getOrLoadTakeExam("exam-1", loader)
  assert.equal(loaderCalls, 2)
})

test("getOrLoadSummaryExam caches summaries and clears on invalidateAllExamCaches", async () => {
  invalidateAllExamCaches()
  let loaderCalls = 0
  const loader = async () => {
    loaderCalls += 1
    return { _id: "exam-2", title: "Summary Exam", totalQuestions: 150 }
  }

  const [a, b] = await Promise.all([
    getOrLoadSummaryExam("exam-2", loader),
    getOrLoadSummaryExam("exam-2", loader),
  ])
  assert.equal(loaderCalls, 1)
  assert.equal(a?.title, "Summary Exam")
  assert.equal(b?.totalQuestions, 150)

  invalidateAllExamCaches()
  await getOrLoadSummaryExam("exam-2", loader)
  assert.equal(loaderCalls, 2)
})
