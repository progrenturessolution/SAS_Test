import test from "node:test"
import assert from "node:assert/strict"

import {
  filterResultsByQuery,
  paginateResultsSlice,
  resolveResultsPagination,
} from "../lib/resultExportHelpers"

test("resolveResultsPagination returns all rows by default or when all=1/limit=all is passed", () => {
  assert.deepEqual(resolveResultsPagination(new URLSearchParams()), {
    fetchAll: true,
    page: 1,
    limit: 50,
    skip: 0,
  })

  assert.deepEqual(resolveResultsPagination(new URLSearchParams("examId=abc123")), {
    fetchAll: true,
    page: 1,
    limit: 50,
    skip: 0,
  })

  assert.deepEqual(resolveResultsPagination(new URLSearchParams("all=1&page=2")), {
    fetchAll: true,
    page: 2,
    limit: 50,
    skip: 50,
  })

  assert.deepEqual(resolveResultsPagination(new URLSearchParams("limit=all")), {
    fetchAll: true,
    page: 1,
    limit: 50,
    skip: 0,
  })
})

test("resolveResultsPagination enforces explicit page and numeric limit pagination", () => {
  assert.deepEqual(resolveResultsPagination(new URLSearchParams("page=3&limit=25")), {
    fetchAll: false,
    page: 3,
    limit: 25,
    skip: 50,
  })

  assert.deepEqual(resolveResultsPagination(new URLSearchParams("limit=-10")), {
    fetchAll: false,
    page: 1,
    limit: 50,
    skip: 0,
  })
})

test("paginateResultsSlice returns every row in 'all' mode and slices cleanly when paginated", () => {
  const sample = Array.from({ length: 90 }, (_, idx) => ({
    _id: `att-${idx + 1}`,
    examTitle: "Physics Chemistry Mock Test",
    studentName: `Student ${idx + 1}`,
  }))

  const allView = paginateResultsSlice(sample, 1, "all")
  assert.equal(allView.items.length, 90)
  assert.equal(allView.startIndex, 1)
  assert.equal(allView.endIndex, 90)
  assert.equal(allView.totalPages, 1)

  const page1 = paginateResultsSlice(sample, 1, 50)
  assert.equal(page1.items.length, 50)
  assert.equal(page1.startIndex, 1)
  assert.equal(page1.endIndex, 50)
  assert.equal(page1.totalPages, 2)

  const page2 = paginateResultsSlice(sample, 2, 50)
  assert.equal(page2.items.length, 40)
  assert.equal(page2.startIndex, 51)
  assert.equal(page2.endIndex, 90)
  assert.equal(page2.items[0]._id, "att-51")
  assert.equal(page2.items[39]._id, "att-90")

  // Out-of-bounds page clamps safely to last page
  const clamped = paginateResultsSlice(sample, 99, 50)
  assert.equal(clamped.currentPage, 2)
  assert.equal(clamped.items.length, 40)

  // Empty array stays safe
  const empty = paginateResultsSlice([], 1, 50)
  assert.deepEqual(empty, {
    items: [],
    currentPage: 1,
    totalPages: 1,
    startIndex: 0,
    endIndex: 0,
  })
})

test("filterResultsByQuery locates records beyond position 50 cleanly", () => {
  const rows = Array.from({ length: 90 }, (_, idx) => ({
    _id: `id-${idx + 1}`,
    examTitle: "Class 11th Biology Mock Exam",
    studentName: idx === 72 ? "Tanvi Santosh Kale" : `Aspirant ${idx + 1}`,
    rollNumber: `PUB-${idx + 1}`,
    studentEmail: `student${idx + 1}@example.com`,
  }))

  const matched = filterResultsByQuery(rows, "tanvi")
  assert.equal(matched.length, 1)
  assert.equal(matched[0]._id, "id-73")
})

