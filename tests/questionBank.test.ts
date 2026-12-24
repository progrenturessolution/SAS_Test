import test from "node:test"
import assert from "node:assert/strict"
import zlib from "node:zlib"
import { PYQ_YEAR_OPTIONS, normalizePyqYears } from "../lib/pyqYears"
import {
  extractTextFromDocxBuffer,
  mergeExtractedBankQuestions,
  normalizeBankStemHash,
  normalizeImportedBankItem,
  parseAnswerKeyDetailsFromText,
  parseAnswerKeyMapFromText,
  parsePatternQuestionsFromText,
  resolveBankChapter,
  selectQuestionsFromBankPool,
  type BankPoolCandidate,
} from "../lib/questionBank"

function buildSyntheticDocxZip(documentXml: string): Buffer {
  const xmlBuf = Buffer.from(documentXml, "utf8")
  const compressed = zlib.deflateRawSync(xmlBuf)
  const fileNameBuf = Buffer.from("word/document.xml", "utf8")

  // Local file header (30 bytes + fileName)
  const localHeader = Buffer.alloc(30 + fileNameBuf.length)
  localHeader.writeUInt32LE(0x04034b50, 0)
  localHeader.writeUInt16LE(20, 4) // version needed
  localHeader.writeUInt16LE(0, 6) // flags
  localHeader.writeUInt16LE(8, 8) // DEFLATE
  localHeader.writeUInt32LE(0, 14) // crc32
  localHeader.writeUInt32LE(compressed.length, 18)
  localHeader.writeUInt32LE(xmlBuf.length, 22)
  localHeader.writeUInt16LE(fileNameBuf.length, 26)
  localHeader.writeUInt16LE(0, 28)
  fileNameBuf.copy(localHeader, 30)

  const cdOffset = localHeader.length + compressed.length
  // Central directory header (46 bytes + fileName)
  const cdHeader = Buffer.alloc(46 + fileNameBuf.length)
  cdHeader.writeUInt32LE(0x02014b50, 0)
  cdHeader.writeUInt16LE(20, 4)
  cdHeader.writeUInt16LE(20, 6)
  cdHeader.writeUInt16LE(8, 10) // DEFLATE
  cdHeader.writeUInt32LE(compressed.length, 20)
  cdHeader.writeUInt32LE(xmlBuf.length, 24)
  cdHeader.writeUInt16LE(fileNameBuf.length, 28)
  cdHeader.writeUInt32LE(0, 42) // local offset = 0
  fileNameBuf.copy(cdHeader, 46)

  // End of central directory (22 bytes)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(1, 8)
  eocd.writeUInt16LE(1, 10)
  eocd.writeUInt32LE(cdHeader.length, 12)
  eocd.writeUInt32LE(cdOffset, 16)

  return Buffer.concat([localHeader, compressed, cdHeader, eocd])
}

test("PYQ_YEAR_OPTIONS spans 1999 through 2026 cleanly", () => {
  assert.equal(PYQ_YEAR_OPTIONS[0], "2026")
  assert.equal(PYQ_YEAR_OPTIONS[PYQ_YEAR_OPTIONS.length - 1], "1999")
  assert.equal(PYQ_YEAR_OPTIONS.length, 28)
  assert.deepEqual(normalizePyqYears(["1999", "2026", "2020", "2020", "1995"]), ["2026", "2020", "1999"])
})

test("extractTextFromDocxBuffer reads OOXML DEFLATE document XML with math runs", () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">
    <w:body>
      <w:p><w:r><w:t>Q1. Find force for </w:t></w:r><m:r><m:t>F = ma</m:t></m:r><w:r><w:t> [NEET 2018]</w:t></w:r></w:p>
      <w:p><w:r><w:t>(A) 10 N</w:t></w:r></w:p>
      <w:p><w:r><w:t>(B) 20 N*</w:t></w:r></w:p>
    </w:body>
  </w:document>`

  const zipBuf = buildSyntheticDocxZip(xml)
  const extracted = extractTextFromDocxBuffer(zipBuf)
  assert.ok(extracted.includes("Q1. Find force for F = ma [NEET 2018]"))
  assert.ok(extracted.includes("(A) 10 N"))
  assert.ok(extracted.includes("(B) 20 N*"))
})

test("parsePatternQuestionsFromText extracts PYQ years, correct options, explanations, and resolves chapters", () => {
  const raw = `
Q1. A particle starts from rest with uniform acceleration 4 m/s^2 for 3 seconds. What is its velocity? [NEET 2021]
(A) 6 m/s
(B) 12 m/s
(C) 18 m/s
(D) 24 m/s
Answer: B
Explanation: Using v = u + at = 0 + 4 * 3 = 12 m/s.

2. Assertion (A): Dimensional consistency is necessary for physical equations.
Reason (R): Dimensionally consistent equations may still miss dimensionless constants.
A) Both Assertion (A) and Reason (R) are true, and Reason (R) is the correct explanation of Assertion (A).
B) Both Assertion (A) and Reason (R) are true, but Reason (R) is NOT the correct explanation of Assertion (A). *
C) Assertion (A) is true, but Reason (R) is false.
D) Assertion (A) is false, but Reason (R) is true.
  `

  const items = parsePatternQuestionsFromText(raw, {
    examTargets: ["NEET"],
    subject: "Physics",
    chapter: "Kinematics",
  })

  assert.equal(items.length, 2)
  assert.equal(items[0].pyqYear, 2021)
  assert.equal(items[0].isPYQ, true)
  assert.equal(items[0].correctAnswer, "12 m/s")
  assert.equal(items[0].chapter, "Motion in a Plane")
  assert.equal(items[1].questionFormat, "assertion")
  assert.ok(String(items[1].correctAnswer).includes("NOT the correct explanation"))

  const resolved = resolveBankChapter("Newton's laws of motion", "Physics", "NEET")
  assert.equal(resolved.chapter, "Laws of Motion")
  assert.equal(resolved.classLevel, "11")
})

test("selectQuestionsFromBankPool respects PYQ year filter, unseen priority, chapter balance, and shortfalls", () => {
  const pool: BankPoolCandidate[] = [
    {
      _id: "1",
      examTargets: ["NEET", "MHT_CET"],
      subject: "Physics",
      classLevel: "11",
      chapter: "Motion in a Plane",
      isPYQ: true,
      pyqYear: 2024,
      questionFormat: "mcq_single",
      type: "mcq",
      difficulty: "easy",
      questionText: "Fresh Kinematics PYQ 2024 item 1",
      options: ["1", "2", "3", "4"],
      correctAnswer: "1",
      stemHash: normalizeBankStemHash("Fresh Kinematics PYQ 2024 item 1"),
    },
    {
      _id: "2",
      examTargets: ["NEET"],
      subject: "Physics",
      classLevel: "11",
      chapter: "Motion in a Plane",
      isPYQ: true,
      pyqYear: 2002,
      questionFormat: "mcq_single",
      type: "mcq",
      difficulty: "medium",
      questionText: "Used previously Kinematics PYQ 2002 item 2",
      options: ["1", "2", "3", "4"],
      correctAnswer: "2",
      stemHash: normalizeBankStemHash("Used previously Kinematics PYQ 2002 item 2"),
    },
    {
      _id: "3",
      examTargets: ["NEET"],
      subject: "Physics",
      classLevel: "11",
      chapter: "Laws of Motion",
      isPYQ: true,
      pyqYear: 2019,
      questionFormat: "mcq_single",
      type: "mcq",
      difficulty: "hard",
      questionText: "Fresh Laws of Motion PYQ 2019 item 3",
      options: ["1", "2", "3", "4"],
      correctAnswer: "3",
      stemHash: normalizeBankStemHash("Fresh Laws of Motion PYQ 2019 item 3"),
    },
    {
      _id: "4",
      examTargets: ["NEET"],
      subject: "Physics",
      classLevel: "11",
      chapter: "Laws of Motion",
      isPYQ: false,
      pyqYear: null,
      questionFormat: "mcq_single",
      type: "mcq",
      difficulty: "medium",
      questionText: "Chapter practice non-PYQ Physics item 4",
      options: ["1", "2", "3", "4"],
      correctAnswer: "4",
      stemHash: normalizeBankStemHash("Chapter practice non-PYQ Physics item 4"),
    },
  ]

  // PYQ-only mode requesting 4 questions when only 3 PYQs exist -> picks fresh 2024 & 2019 first, then 2002 fallback, and reports shortfall of 1!
  const excludeUsed = new Set([normalizeBankStemHash("Used previously Kinematics PYQ 2002 item 2")])
  const res = selectQuestionsFromBankPool(pool, {
    examTarget: "NEET",
    difficulty: "balanced",
    pyqYears: ["2024", "2019", "2002"],
    bankFilterMode: "pyq_only",
    excludeStemHashes: excludeUsed,
    slots: [
      {
        subject: "Physics",
        grade: "11",
        formatId: "mcq",
        formatLabel: "MCQ",
        count: 4,
        marks: 4,
        negativeMark: 1,
        chapters: ["Motion in a Plane", "Laws of Motion"],
      },
    ],
  })

  assert.equal(res.totalFulfilled, 3)
  assert.equal(res.usedFreshCount, 2)
  assert.equal(res.reusedFallbackCount, 1)
  assert.equal(res.shortfalls.length, 1)
  assert.equal(res.shortfalls[0].missing, 1)
  assert.ok(!res.questions.some((q) => q.questionText.includes("non-PYQ")))

  // Practice-only mode should pick ONLY item 4
  const practiceRes = selectQuestionsFromBankPool(pool, {
    examTarget: "NEET",
    difficulty: "balanced",
    bankFilterMode: "practice_only",
    slots: [
      {
        subject: "Physics",
        grade: "11",
        formatId: "mcq",
        formatLabel: "MCQ",
        count: 2,
        marks: 4,
        negativeMark: 1,
        chapters: ["Motion in a Plane", "Laws of Motion"],
      },
    ],
  })
  assert.equal(practiceRes.totalFulfilled, 1)
  assert.equal(practiceRes.questions[0].questionText, "Chapter practice non-PYQ Physics item 4")

  // Validate imported item normalization sets Exam targets + PYQ reference cleanly
  const norm = normalizeImportedBankItem(
    {
      questionText: "Find equivalent resistance of two 4 ohm resistors in parallel [JEE Main 2026]",
      optionA: "1 ohm",
      optionB: "2 ohm",
      optionC: "4 ohm",
      optionD: "8 ohm",
      answer: "B",
    },
    { examTargets: ["JEE Main"], subject: "Physics" }
  )
  assert.ok(norm)
  assert.equal(norm.pyqYear, 2026)
  assert.equal(norm.correctAnswer, "2 ohm")
  assert.deepEqual(norm.examTargets, ["JEE_MAIN"])
})

test("Full Question Set mode auto-detects subjects across headings and content without manual subject selection", () => {
  const fullPaperText = `
PART A: PHYSICS
1. A capacitor of 4 uF is charged to 100 V. Calculate its electrostatic energy. [NEET 2022]
(A) 0.01 J
(B) 0.02 J
(C) 0.04 J
(D) 0.08 J
Answer: B

SECTION B - CHEMISTRY
2. What is the hybridization of carbon in benzene and ethene respectively? [NEET 2020]
(A) sp2, sp2
(B) sp3, sp2
(C) sp, sp2
(D) sp3, sp3
Answer: A

PART C - BOTANY
3. Which organelle performs oxidative phosphorylation and ATP synthesis in eukaryotic cells? [NEET 2019]
(A) Golgi body
(B) Mitochondria
(C) Ribosome
(D) Lysosome
Answer: B
  `

  const extracted = parsePatternQuestionsFromText(fullPaperText, {
    examTargets: ["NEET"],
    subject: "AUTO",
  })

  assert.equal(extracted.length, 3)
  assert.equal(extracted[0].subject, "Physics")
  assert.equal(extracted[0].pyqYear, 2022)
  assert.equal(extracted[1].subject, "Chemistry")
  assert.equal(extracted[1].pyqYear, 2020)
  assert.equal(extracted[2].subject, "Biology")
  assert.equal(extracted[2].pyqYear, 2019)

  // Unheaded items in AUTO mode classify cleanly by scientific content
  const unheadedMath = normalizeImportedBankItem(
    {
      questionText: "Evaluate the definite integral of x^2 dx from 0 to 3 and find determinant of 2x2 matrix.",
      options: ["3", "6", "9", "12"],
      correctAnswer: "9",
    },
    { examTargets: ["JEE_MAIN"], subject: "AUTO" }
  )
  assert.ok(unheadedMath)
  assert.equal(unheadedMath.subject, "Mathematics")
})

test("parseAnswerKeyMapFromText extracts multi-subject MCQ & numerical keys without false prose matches", () => {
  const mixedPdfPages = [
    // Simulated question page with numbered units/wavelength values that must NOT be parsed as answer key
    `23. Calculate wavelength ratio for transitions:\n1. 2000 nm in IR region\n2. 6000 nm in far IR\n3. 4000 nm test`,
    // Simulated ExamGOAL Answer Key page
    `ExamGOAL
Answer Key
Chemistry
1. C 2. A 3. A 4. C 5. C
21. 6 22. 16 23. 3 24. 1126 25. 4
Mathematics
26. A 27. B 50. 395
Physics
51. B 72. 203 75. 9
Keep practising on the ExamGOAL app
JEE Main 2026 (Online) 8th April Evening Shift · Page 23 / 24`,
  ].join("\f")

  const map = parseAnswerKeyMapFromText(mixedPdfPages)
  assert.equal(map["1"], "C")
  assert.equal(map["21"], "6")
  assert.equal(map["23"], "3") // NOT "2000" from the question page!
  assert.equal(map["24"], "1126")
  assert.equal(map["50"], "395")
  assert.equal(map["72"], "203")
  assert.equal(map["75"], "9")

  const details = parseAnswerKeyDetailsFromText(mixedPdfPages)
  assert.equal(details.subjectByQuestion["1"], "Chemistry")
  assert.equal(details.subjectByQuestion["26"], "Mathematics")
  assert.equal(details.subjectByQuestion["72"], "Physics")
})

test("Numerical normalization, split-window merge, and diagram-MCQ slot supplementation work end-to-end", () => {
  const defaults = { examTargets: ["JEE_MAIN"], subject: "AUTO", isPYQ: true, pyqYear: 2026 }
  const keyMap = { "16": "A", "24": "1126" }
  const subMap = { "16": "Chemistry", "24": "Chemistry" }

  // Partial Q16 fragment from Page 9 (missing options C, D) + complete Q16 from overlapping [8,9,10] window
  const partialQ16 = normalizeImportedBankItem(
    {
      questionNumber: 16,
      subject: "Physics",
      questionText: "Consider the reaction $A + B \\rightarrow C$ shown in the scheme.",
      questionFormat: "diagram",
      options: ["Product P", "Product Q"],
      diagramPageIndex: 1,
      diagramBox: [120, 40, 380, 620],
    },
    defaults
  )
  const fullQ16 = normalizeImportedBankItem(
    {
      questionNumber: 16,
      subject: "Physics",
      questionText: "Consider the reaction $A + B \\rightarrow C$ shown in the scheme.",
      questionFormat: "diagram",
      options: ["Product P", "Product Q", "Product R", "Product S"],
      diagramPageIndex: 1,
      diagramBox: [120, 40, 380, 620],
    },
    defaults
  )
  const numericalQ24 = normalizeImportedBankItem(
    {
      questionNumber: 24,
      subject: "Chemistry",
      questionText: "Find the value of $1000 K$ for the equilibrium cell.",
      questionFormat: "numerical",
      options: [],
    },
    defaults,
    keyMap
  )

  assert.ok(partialQ16 && fullQ16 && numericalQ24)
  assert.equal(numericalQ24.questionFormat, "fib")
  assert.equal(numericalQ24.correctAnswer, "1126")
  assert.equal(numericalQ24.blanks?.[0]?.answer, "1126")
  assert.deepEqual(fullQ16.diagramBox, [120, 40, 380, 620])
  assert.equal(fullQ16.diagramPageIndex, 1)

  const merged = mergeExtractedBankQuestions([partialQ16, fullQ16, numericalQ24], keyMap, subMap)
  assert.equal(merged.length, 2)
  assert.equal(merged[0].questionNumber, 16)
  assert.equal(merged[0].options.length, 4)
  assert.equal(merged[0].correctAnswer, "Product P")
  assert.equal(merged[0].subject, "Chemistry")

  // Diagram 4-option question supplements a tight mcq slot inside matching chapter
  const diagCandidate: BankPoolCandidate = {
    _id: "diag_1",
    examTargets: ["JEE_MAIN"],
    subject: "Physics",
    classLevel: "12",
    chapter: "Current Electricity",
    isPYQ: true,
    pyqYear: 2026,
    questionFormat: "diagram",
    type: "mcq",
    difficulty: "medium",
    questionText: "Find equivalent resistance across AB in the circuit diagram.",
    questionImage: "data:image/jpeg;base64,abc123",
    options: ["2 ohm", "4 ohm", "6 ohm", "8 ohm"],
    correctAnswer: "4 ohm",
    explanation: "",
    marks: 4,
    negativeMark: 1,
    stemHash: "diag1hash",
  }

  const poolRes = selectQuestionsFromBankPool([diagCandidate], {
    examTarget: "JEE_MAIN",
    difficulty: "medium",
    pyqYears: ["2026"],
    excludeStemHashes: new Set(),
    slots: [
      {
        subject: "Physics",
        grade: "12",
        formatId: "mcq",
        formatLabel: "Single Choice MCQ",
        count: 1,
        marks: 4,
        negativeMark: 1,
        chapters: ["Current Electricity"],
      },
    ],
  })
  assert.equal(poolRes.totalFulfilled, 1)
  assert.equal(poolRes.questions[0].questionImage, "data:image/jpeg;base64,abc123")

  // Chapter alias resolution + "any" flexible pure-text format picking
  assert.equal(resolveBankChapter("rotational-motion", "Physics").chapter, "Rotational Dynamics")
  assert.equal(resolveBankChapter("thermodynamics", "Chemistry").chapter, "Chemical Thermodynamics")
  assert.equal(resolveBankChapter("thermodynamics", "Physics").chapter, "Thermodynamics")
  assert.equal(resolveBankChapter("3d-geometry", "Mathematics").chapter, "Line and Plane")

  const mixedTextPool: BankPoolCandidate[] = [
    {
      _id: "t_mcq",
      examTargets: ["JEE_MAIN"],
      subject: "Physics",
      classLevel: "12",
      chapter: "AC Circuits",
      isPYQ: true,
      pyqYear: 2023,
      questionFormat: "mcq_single",
      type: "mcq",
      difficulty: "medium",
      questionText: "Find rms current in the AC circuit.",
      options: ["1 A", "2 A", "3 A", "4 A"],
      correctAnswer: "2 A",
      stemHash: "ac_mcq_hash",
    },
    {
      _id: "t_fib",
      examTargets: ["JEE_MAIN"],
      subject: "Physics",
      classLevel: "12",
      chapter: "AC Circuits",
      isPYQ: true,
      pyqYear: 2024,
      questionFormat: "fib",
      type: "fill_blanks",
      difficulty: "medium",
      questionText: "Power factor in series LCR circuit is ___.",
      options: [],
      correctAnswer: "1",
      blanks: [{ id: 1, answer: "1", alsoAccept: ["1.0"], caseInsensitive: true }],
      stemHash: "ac_fib_hash",
    },
  ]

  const anyRes = selectQuestionsFromBankPool(mixedTextPool, {
    examTarget: "JEE_MAIN",
    difficulty: "balanced",
    slots: [
      {
        subject: "Physics",
        grade: "both",
        formatId: "any",
        formatLabel: "Pure Text",
        count: 2,
        marks: 4,
        negativeMark: 1,
        chapters: ["AC Circuits"],
      },
    ],
  })
  assert.equal(anyRes.totalFulfilled, 2)
  assert.equal(anyRes.questions[0].questionFormat, "mcq_single")
  assert.equal(anyRes.questions[1].questionFormat, "fib")
})
