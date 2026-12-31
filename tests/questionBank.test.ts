import test from "node:test"
import assert from "node:assert/strict"
import zlib from "node:zlib"
import { PYQ_YEAR_OPTIONS, normalizePyqYears } from "../lib/pyqYears"
import {
  buildSmartPdfExtractionWindows,
  cleanDiagramPixelsAndGetTrim,
  doesPageBoundarySplitQuestion,
  isBoilerplateOrProseLine,
  refineDiagramBox,
} from "../lib/pdfDiagramUtils"
import {
  doesShiftReferenceBelongToExam,
  extractMetadataFromJsonPayload,
  extractPaperMetaFromText,
  isBankOptionMarkedCorrect,
  normalizeExamTargetValue,
  sanitizeExtractedOptionText,
  sanitizeExtractedQuestionText,
  selectBalancedQuestionsFromList,
  selectSubjectCountQuestionsFromList,
  distributeCombinedSubjectCountsAcrossPapers,
  suggestPaperReferenceFromFilename,
  type MergeableBankQuestion,
} from "../lib/questionBankClientUtils"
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

test("Answer key parser ignores numeric MCQ option lines and maps option-image diagrams & paper title cleanly", () => {
  const pagesWithNumericOptions = [
    `Q54. In the light of the above statements, choose the correct answer from the options given below :\n(A) 85 (B) 150 (C) 129 (D) 125\nQ56. Two identical bodies...\n(A) 250 (B) 25 (C) 500 (D) 125\nQ29. Matrix problem...\n(A) 289 (B) 361 (C) 441 (D) 529`,
    `Answer Key\nChemistry\n13. B\nPhysics\n54. D 56. A`,
  ].join("\f")

  const { answerKeyMap } = parseAnswerKeyDetailsFromText(pagesWithNumericOptions)
  assert.equal(answerKeyMap["13"], "B")
  assert.equal(answerKeyMap["54"], "D")
  assert.equal(answerKeyMap["56"], "A")
  assert.equal(answerKeyMap["85"], undefined)
  assert.equal(answerKeyMap["129"], undefined)
  assert.equal(answerKeyMap["150"], undefined)
  assert.equal(answerKeyMap["250"], undefined)
  assert.equal(answerKeyMap["289"], undefined)

  const refTitle = suggestPaperReferenceFromFilename(
    "JEE_Main_2026_(Online)_8th_April_Evening_Shift_Question_Paper_with_Answer_Key.pdf",
    ["JEE_MAIN"],
    2026
  )
  assert.equal(refTitle, "JEE Main 2026 (Online) 8th April Evening Shift")
  assert.equal(extractPaperMetaFromText("MHT-CET 2025 Shift 1.pdf").pyqYear, 2025)

  // Option-image diagram MCQ resolves Answer Key letter B -> "Option B" and preserves custom pyqReference
  const defaults = {
    examTargets: ["JEE_MAIN"],
    subject: "Chemistry",
    isPYQ: true,
    pyqYear: 2026,
    pyqReference: "JEE Main 2026 (8 Apr Evening Shift)",
  }
  const q13 = normalizeImportedBankItem(
    {
      questionNumber: 13,
      subject: "Chemistry",
      questionText: "The major product of which reaction is not obtained by rearrangement reaction?",
      questionFormat: "diagram",
      options: [],
      optionDiagramPageIndex: 0,
      optionDiagramBoxes: [
        [100, 50, 220, 600],
        [240, 50, 360, 600],
        [380, 50, 500, 600],
        [520, 50, 640, 600],
      ],
      correctAnswer: "A", // Wrong AI guess must be overridden by official answerKeyMap["13"] = "B"
    },
    defaults,
    answerKeyMap
  )

  assert.ok(q13)
  assert.equal(q13.pyqReference, "JEE Main 2026 (8 Apr Evening Shift)")
  assert.deepEqual(q13.options, ["Option A", "Option B", "Option C", "Option D"])
  assert.equal(q13.correctAnswer, "Option B")
  assert.equal(q13.answerNeedsReview, false)
  assert.equal(q13.optionDiagramBoxes?.length, 4)

  const merged = mergeExtractedBankQuestions(
    [
      {
        ...q13,
        optionImages: [
          "data:image/jpeg;base64,optA",
          "data:image/jpeg;base64,optB",
          "data:image/jpeg;base64,optC",
          "data:image/jpeg;base64,optD",
        ],
      },
    ],
    answerKeyMap
  )
  assert.equal(merged.length, 1)
  assert.equal(merged[0].correctAnswer, "Option B")
  assert.equal(merged[0].optionImages?.length, 4)

  // Strips Markdown **bold** stars emitted by vision extraction cleanly
  const stmtQ = normalizeImportedBankItem(
    {
      questionNumber: 12,
      subject: "Chemistry",
      questionText: "Given below are two statements :\n**Statement I :** Vapours condense.\n**Statement II :** Richer in high boiling.",
      options: ["**Option** 1", "Option 2", "Option 3", "Option 4"],
      correctAnswer: "C",
    },
    defaults
  )
  assert.ok(stmtQ)
  assert.equal(stmtQ.questionText.includes("**"), false)
  assert.equal(stmtQ.options[0], "Option 1")
})

test("refineDiagramBox snaps to embedded images and excludes overlapping question prose and option labels", () => {
  assert.equal(isBoilerplateOrProseLine("The output Y for the given inputs A and B to the circuit is :", 456), true)
  assert.equal(isBoilerplateOrProseLine("(A)"), true)
  assert.equal(isBoilerplateOrProseLine("Open solution"), true)
  assert.equal(isBoilerplateOrProseLine("R = 4", 30), false)
  assert.equal(isBoilerplateOrProseLine("10 m/s", 40), false)

  // Case 1: Embedded PDF diagram snaps tightly away from above question line and neighbor (A) graphic
  const snapped = refineDiagramBox([118, 45, 240, 580], {
    textLines: [
      {
        text: "The output Y for the given inputs A and B to the circuit is :",
        ymin: 116,
        xmin: 57,
        ymax: 130,
        xmax: 513,
        isProseOrBoilerplate: true,
      },
      {
        text: "(A)",
        ymin: 231,
        xmin: 57,
        ymax: 246,
        xmax: 81,
        isProseOrBoilerplate: true,
      },
    ],
    embeddedImages: [
      { ymin: 136, xmin: 57, ymax: 223, xmax: 557 },
      { ymin: 229, xmin: 88, ymax: 357, xmax: 413 },
    ],
  })
  assert.equal(snapped.snappedToEmbedded, true)
  assert.deepEqual(snapped.box, [136, 57, 223, 557])

  // Case 2: Vector diagram without embedded ImageXObject clamps below prose, above (B), and right of (A)
  const clamped = refineDiagramBox([120, 50, 368, 420], {
    textLines: [
      {
        text: "Find the equivalent capacitance between A and B shown below:",
        ymin: 112,
        xmin: 55,
        ymax: 132,
        xmax: 480,
        isProseOrBoilerplate: true,
      },
      {
        text: "(A)",
        ymin: 240,
        xmin: 55,
        ymax: 258,
        xmax: 80,
        isProseOrBoilerplate: true,
      },
      {
        text: "(B)",
        ymin: 352,
        xmin: 55,
        ymax: 370,
        xmax: 80,
        isProseOrBoilerplate: true,
      },
    ],
  })
  assert.equal(clamped.snappedToEmbedded, false)
  assert.ok(clamped.box[0] >= 134, `Expected ymin >= 134, got ${clamped.box[0]}`)
  assert.ok(clamped.box[1] >= 83, `Expected xmin >= 83, got ${clamped.box[1]}`)
  assert.ok(clamped.box[2] <= 350, `Expected ymax <= 350, got ${clamped.box[2]}`)
})

test("cleanDiagramPixelsAndGetTrim strips light watermarks, preserves strokes, and trims sliced top text", () => {
  const w = 80
  const h = 70
  const rgba = new Uint8ClampedArray(w * h * 4)

  const setPx = (x: number, y: number, r: number, g: number, b: number) => {
    const idx = (y * w + x) * 4
    rgba[idx] = r
    rgba[idx + 1] = g
    rgba[idx + 2] = b
    rgba[idx + 3] = 255
  }

  // Fill white canvas with both single watermark (216,230,253) and double-overlap diagonal watermark (196,209,236)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if ((x + y) % 5 === 0) {
        setPx(x, y, 196, 209, 236)
      } else if (y % 4 === 0) {
        setPx(x, y, 216, 230, 253)
      } else {
        setPx(x, y, 255, 255, 255)
      }
    }
  }

  // Simulated sliced text fragment touching top rows 0..4 above a 7px white/watermark gap
  for (let y = 0; y <= 4; y++) {
    for (let x = 10; x <= 60; x++) {
      setPx(x, y, 20, 24, 32)
    }
  }

  // Real circuit/waveform block in blue ink (59,130,246) spanning rows 14..58
  for (let y = 14; y <= 58; y++) {
    for (let x = 16; x <= 64; x++) {
      if (y === 14 || y === 58 || x === 16 || x === 64) {
        setPx(x, y, 59, 130, 246)
      }
    }
  }

  const res = cleanDiagramPixelsAndGetTrim(rgba, w, h, { snappedToEmbedded: false })
  assert.equal(res.cleanedApplied, true)
  assert.ok(res.trimBox)
  // Sliced top fragment (rows 0..4) should be excluded; tight trim starts at y=14
  assert.equal(res.trimBox.y, 14)
  assert.equal(res.trimBox.h, 45)
  assert.equal(res.trimBox.x, 16)
  assert.equal(res.trimBox.w, 49)

  // Watermark pixels inside the diagram interior must now be pure white (255, 255, 255)
  const interiorIdx = (30 * w + 30) * 4
  assert.deepEqual([rgba[interiorIdx], rgba[interiorIdx + 1], rgba[interiorIdx + 2]], [255, 255, 255])

  // Real blue stroke pixel must remain crisp
  const strokeIdx = (14 * w + 25) * 4
  assert.deepEqual([rgba[strokeIdx], rgba[strokeIdx + 1], rgba[strokeIdx + 2]], [59, 130, 246])

  // Continuous dark image/photo should NOT be altered by watermark remover
  const photoRgba = new Uint8ClampedArray(20 * 20 * 4)
  for (let i = 0; i < photoRgba.length; i += 4) {
    photoRgba[i] = 80
    photoRgba[i + 1] = 100
    photoRgba[i + 2] = 120
    photoRgba[i + 3] = 255
  }
  const photoRes = cleanDiagramPixelsAndGetTrim(photoRgba, 20, 20)
  assert.equal(photoRes.cleanedApplied, false)
  assert.equal(photoRgba[0], 80)
})

test("sanitizers remove duplicate ASCII matrix art and minipage diagram_placeholder from image questions", () => {
  const brokenStem =
    "Consider the following reaction.\n" +
    "\\begin{matrix} \\ce{O} \\\\ \\Vert \\\\ \\ce{C - N - CH2 - CH2 - CH2 - CH - CH3} \\\\ \\quad\\quad\\vert \\end{matrix} " +
    "\\xrightarrow[(ii) \\text{ NaOH(aq.), } \\Delta]{(i) \\text{ NaBH}_4\\text{/MeOH}} \\xrightarrow{(iii) \\text{ H}_3\\text{O}^+} \\text{ (P)}\n" +
    "The major product (P) formed is :"

  const cleanStem = sanitizeExtractedQuestionText(brokenStem, true)
  assert.equal(cleanStem.includes("\\begin{matrix}"), false)
  assert.equal(cleanStem.includes("\\xrightarrow"), false)
  assert.ok(cleanStem.includes("Consider the following reaction."))
  assert.ok(cleanStem.includes("The major product (P) formed is :"))

  // Legitimate 2x2 math determinant with an attached geometry figure should NOT be stripped
  const validMathStem = "Find determinant $\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}$ for triangle ABC."
  assert.equal(sanitizeExtractedQuestionText(validMathStem, true), validMathStem)

  const fakeOpt =
    "\\begin{minipage}{6cm}\\centering\\includegraphics[width=5.5cm]{diagram_placeholder}\\end{minipage}"
  const q17 = normalizeImportedBankItem(
    {
      questionNumber: 17,
      subject: "Chemistry",
      questionText: brokenStem,
      diagramPageIndex: 0,
      diagramBox: [145, 55, 305, 520],
      optionDiagramPageIndex: 0,
      optionDiagramBoxes: [
        [345, 85, 445, 380],
        [460, 85, 560, 380],
        [575, 85, 680, 580],
        [695, 85, 795, 640],
      ],
      options: [fakeOpt, fakeOpt, fakeOpt, fakeOpt],
      correctAnswer: "",
    },
    { examTargets: ["JEE_MAIN"], subject: "AUTO", pyqYear: 2026, isPYQ: true },
    { "17": "C" }
  )

  assert.ok(q17)
  assert.equal(q17.questionText.includes("\\begin{matrix}"), false)
  assert.deepEqual(q17.options, ["Option A", "Option B", "Option C", "Option D"])
  assert.equal(q17.correctAnswer, "Option C")

  // Only Option C (index 2) may highlight green, never all 4 options
  assert.equal(isBankOptionMarkedCorrect(q17, q17.options[0], 0), false)
  assert.equal(isBankOptionMarkedCorrect(q17, q17.options[1], 1), false)
  assert.equal(isBankOptionMarkedCorrect(q17, q17.options[2], 2), true)
  assert.equal(isBankOptionMarkedCorrect(q17, q17.options[3], 3), false)

  // Standalone sanitizer check preserves genuine non-placeholder text options even if an option also has a diagram
  assert.equal(sanitizeExtractedOptionText(fakeOpt, 1, true), "Option B")
  assert.equal(sanitizeExtractedOptionText("45 N", 0, false), "45 N")
})

test("normalizeImportedBankItem enforces lockChapter and non-PYQ chapter practice mode cleanly", () => {
  const lockedPractice = normalizeImportedBankItem(
    {
      questionNumber: 1,
      subject: "Physics",
      chapter: "Work, Energy and Power", // AI mis-guessed chapter should be overridden when locked
      classLevel: "12",
      pyqYear: 2026, // Must not stamp a year when Admin chose Chapter Practice (isPYQ: false)
      questionText: "A block of mass 5 kg rests on a horizontal frictionless table. Find normal force.",
      options: ["10 N", "25 N", "49 N", "98 N"],
      correctAnswer: "C",
    },
    {
      examTargets: ["NEET", "JEE_MAIN", "MHT_CET"],
      subject: "Physics",
      classLevel: "11",
      chapter: "Laws of Motion",
      lockChapter: true,
      isPYQ: false,
      pyqYear: null,
    }
  )

  assert.ok(lockedPractice)
  assert.equal(lockedPractice.chapter, "Laws of Motion")
  assert.equal(lockedPractice.classLevel, "11")
  assert.equal(lockedPractice.isPYQ, false)
  assert.equal(lockedPractice.pyqYear, null)
  assert.equal(lockedPractice.correctAnswer, "49 N")
})

test("parseAnswerKeyDetailsFromText extracts continuation pages past Q135 with subject carry-over", () => {
  const letters = ["A", "B", "C", "D"]
  const buildRangeRows = (start: number, end: number) => {
    const rows: string[] = []
    for (let q = start; q <= end; q += 5) {
      const cells: string[] = []
      for (let k = q; k < Math.min(end + 1, q + 5); k++) {
        cells.push(`${k}. ${letters[(k - 1) % 4]}`)
      }
      rows.push(cells.join(" "))
    }
    return rows.join("\n")
  }

  const page28 = [
    "Answer Key",
    "Chemistry",
    buildRangeRows(1, 50),
    "Mathematics",
    buildRangeRows(51, 100),
    "Physics",
    buildRangeRows(101, 135),
    "Keep practising on the ExamGOAL app",
  ].join("\n")

  // Continuation page has NO repeated "Answer Key" or "Physics" heading
  const page29 = [
    "136. D 137. C 138. B 139. D 140. B",
    "141. A 142. D 143. D 144. A 145. C",
    "146. D 147. A 148. A 149. A 150. C",
    "For numerical answers given as a range, any value within the range is correct.",
    "Keep practising on the ExamGOAL app",
  ].join("\n")

  const page30Promo = "From first chapter to exam day.\nKeep practising on the ExamGOAL app"

  const details = parseAnswerKeyDetailsFromText([page28, page29, page30Promo].join("\f"))

  assert.equal(Object.keys(details.answerKeyMap).length, 150)
  assert.equal(details.answerKeyMap["135"], "C")
  assert.equal(details.answerKeyMap["136"], "D")
  assert.equal(details.answerKeyMap["145"], "C")
  assert.equal(details.answerKeyMap["150"], "C")
  assert.equal(details.subjectByQuestion["1"], "Chemistry")
  assert.equal(details.subjectByQuestion["51"], "Mathematics")
  assert.equal(details.subjectByQuestion["101"], "Physics")
  assert.equal(details.subjectByQuestion["136"], "Physics")
  assert.equal(details.subjectByQuestion["150"], "Physics")

  // Also verify tiny continuation tail (only 2 answers on overflow page) is captured cleanly
  const tinyTailDetails = parseAnswerKeyDetailsFromText(
    [
      "Answer Key\nChemistry\n1. A 2. B 3. C\nKeep practising on the ExamGOAL app",
      "136. D 137. B",
    ].join("\f")
  )
  assert.equal(tinyTailDetails.answerKeyMap["136"], "D")
  assert.equal(tinyTailDetails.answerKeyMap["137"], "B")
  assert.equal(tinyTailDetails.subjectByQuestion["137"], "Chemistry")
})

test("buildSmartPdfExtractionWindows avoids redundant overlaps on clean pages and bridges split questions", () => {
  const cleanPage2 = "ExamGOAL\nQ1. First question?\n(A) 1 (B) 2 (C) 3 (D) 4\nOpen solution"
  const cleanPage3 = "ExamGOAL\nQ2. Second question?\n(A) 1 (B) 2 (C) 3 (D) 4\nOpen solution"
  const splitStartPage4 = "ExamGOAL\nQ3. Partial stem only?\n(A) First option\nOpen solution"
  const splitContPage5 = "ExamGOAL\n(B) Second option\n(C) Third option\n(D) Fourth option\nQ4. Next question?"
  const cleanPage6 = "ExamGOAL\nPhysics 50 questions\nQ5. Start physics?\n(A) 1 (B) 2 (C) 3 (D) 4"

  assert.equal(doesPageBoundarySplitQuestion(cleanPage2, cleanPage3), false)
  assert.equal(doesPageBoundarySplitQuestion(splitStartPage4, splitContPage5), true)

  // Clean pages 2,3,4,5 (say pages 1..4) -> 2 compact batches [[1,2],[3,4]] instead of 3+ overlapping batches
  const cleanTexts = [cleanPage2, cleanPage3, cleanPage2, cleanPage3]
  assert.deepEqual(buildSmartPdfExtractionWindows([1, 2, 3, 4], cleanTexts), [
    [1, 2],
    [3, 4],
  ])

  // When page 2 splits into page 3 (across batch boundary), a [2,3] bridge window is automatically inserted
  const splitTexts = [cleanPage2, splitStartPage4, splitContPage5, cleanPage6]
  assert.deepEqual(buildSmartPdfExtractionWindows([1, 2, 3, 4], splitTexts), [
    [1, 2],
    [2, 3],
    [3, 4],
  ])
})

test("sanitizeExtractedQuestionText handles long reaction lines in linear time without ReDoS", () => {
  const repeatedReaction = `\\xrightarrow{cat} ${"\\text{a}\\ce{b}\\quad".repeat(35)} :`
  const startMs = Date.now()
  const out = sanitizeExtractedQuestionText(repeatedReaction, true)
  const elapsedMs = Date.now() - startMs

  assert.ok(elapsedMs < 200, `Expected linear-time sanitize (<200ms), got ${elapsedMs}ms`)
  assert.ok(out.includes("\\xrightarrow{cat}"))

  // Standalone reaction-only line is still removed when paired with a diagram image
  const stripped = sanitizeExtractedQuestionText(
    "Consider the reaction :\n$$ \\ce{A} \\xrightarrow{\\text{NaBH4}} \\ce{B} $$\nThe major product is :",
    true
  )
  assert.ok(!stripped.includes("\\xrightarrow"))
  assert.ok(stripped.includes("Consider the reaction :"))
  assert.ok(stripped.includes("The major product is :"))

  // Long matrix block with trailing text also completes immediately
  const matrixInput = `\\begin{matrix} ${"\\text{a}\\ce{b}\\quad".repeat(30)} \\end{matrix} \\xrightarrow{heat} \\text{P}`
  const matStart = Date.now()
  const matOut = sanitizeExtractedQuestionText(matrixInput, true)
  assert.ok(Date.now() - matStart < 200)
  assert.ok(matOut.includes("Refer to the diagram below"))
})

test("mergeExtractedBankQuestions keeps repeated Q numbers across subjects/chapters and merges overlap copies", () => {
  const phyQ1 = {
    questionNumber: 1,
    subject: "Physics",
    classLevel: "12",
    chapter: "Electrostatics",
    questionFormat: "mcq_single",
    questionText: "Two point charges of 4 microcoulomb and 9 microcoulomb are placed 10 cm apart in air.",
    options: ["2 cm", "4 cm", "6 cm", "8 cm"],
    correctAnswer: "4 cm",
  }
  const chemQ1 = {
    questionNumber: 1,
    subject: "Chemistry",
    classLevel: "12",
    chapter: "Solutions",
    questionFormat: "mcq_single",
    questionText: "The molarity of an aqueous solution containing 4 g of NaOH dissolved in 500 mL water is :",
    options: ["0.1 M", "0.2 M", "0.4 M", "0.5 M"],
    correctAnswer: "0.2 M",
  }
  const mathQ12Numbered = {
    questionNumber: 12,
    subject: "Mathematics",
    classLevel: "12",
    chapter: "Definite Integration",
    questionFormat: "mcq_single",
    questionText: "Evaluate the definite integral of \\frac{1}{2} sin x dx from 0 to pi.",
    options: ["1", "2"],
    correctAnswer: "1",
  }
  const mathQ12UnnumberedOverlap = {
    subject: "Mathematics",
    classLevel: "12",
    chapter: "Definite Integration",
    questionFormat: "mcq_single",
    questionText: "Evaluate the definite integral of 1/2 sin x dx from 0 to pi.",
    options: ["1", "2", "0", "-1"],
    correctAnswer: "1",
  }
  const diagQ17 = {
    questionNumber: 17,
    subject: "Chemistry",
    classLevel: "12",
    chapter: "Aldehydes, Ketones and Carboxylic Acids",
    questionFormat: "diagram",
    questionText: "Consider the following reaction :",
    questionImage: "data:image/jpeg;base64,AAA17",
    options: ["Option A", "Option B", "Option C", "Option D"],
    correctAnswer: "Option A",
  }
  const diagQ17OverlapNoImg = {
    questionNumber: 17,
    subject: "Chemistry",
    classLevel: "12",
    chapter: "Aldehydes, Ketones and Carboxylic Acids",
    questionFormat: "diagram",
    questionText: "Consider the following reaction :",
    options: ["Option A", "Option B", "Option C", "Option D"],
    correctAnswer: "Option A",
  }
  const diagQ23 = {
    questionNumber: 23,
    subject: "Chemistry",
    classLevel: "12",
    chapter: "Aldehydes, Ketones and Carboxylic Acids",
    questionFormat: "diagram",
    questionText: "Consider the following reaction :",
    questionImage: "data:image/jpeg;base64,BBB23",
    options: ["Option A", "Option B", "Option C", "Option D"],
    correctAnswer: "Option B",
  }

  const merged = mergeExtractedBankQuestions<MergeableBankQuestion>(
    [phyQ1, chemQ1, mathQ12Numbered, mathQ12UnnumberedOverlap, diagQ17, diagQ17OverlapNoImg, diagQ23],
    { "1": "D" },
    { "1": "Mathematics" }
  )

  // Expected 5 distinct questions: Physics Q1, Chemistry Q1, Maths Q12, Chemistry Q17, Chemistry Q23
  assert.equal(merged.length, 5)
  const q1s = merged.filter((q) => q.questionNumber === 1)
  assert.equal(q1s.length, 2)
  assert.equal(q1s[0].subject, "Physics")
  assert.equal(q1s[0].correctAnswer, "4 cm") // NOT corrupted by collided key "1": "D"
  assert.equal(q1s[1].subject, "Chemistry")
  assert.equal(q1s[1].correctAnswer, "0.2 M")

  const q12s = merged.filter((q) => q.questionNumber === 12)
  assert.equal(q12s.length, 1)
  assert.equal(q12s[0].options.length, 4) // Kept complete 4-option copy

  const q17s = merged.filter((q) => q.questionNumber === 17)
  assert.equal(q17s.length, 1)
  assert.equal(q17s[0].questionImage, "data:image/jpeg;base64,AAA17")

  const q23s = merged.filter((q) => q.questionNumber === 23)
  assert.equal(q23s.length, 1)

  // Sequential keyed paper (1..10) merges same-number overlap even when LaTeX phrasing differs slightly
  const seqKeyMap: Record<string, string> = {}
  const seqSubMap: Record<string, string> = {}
  for (let i = 1; i <= 10; i++) {
    seqKeyMap[String(i)] = "A"
    seqSubMap[String(i)] = "Mathematics"
  }
  const mathQ7PassA: MergeableBankQuestion = {
    questionNumber: 7,
    subject: "Mathematics",
    classLevel: "12",
    chapter: "Definite Integration",
    questionFormat: "mcq_single",
    questionText: "Let f(x) = \\int_0^x sin t dt then value equals :",
    options: ["0", "1", "2", "3"],
    correctAnswer: "1",
  }
  const mathQ7PassB: MergeableBankQuestion = {
    questionNumber: 7,
    subject: "Mathematics",
    classLevel: "12",
    chapter: "Definite Integration",
    questionFormat: "mcq_single",
    questionText: "If $f(x) = \\int_{0}^{x} \\sin(t)\\,dt$, find $f'(\\pi/2)$.",
    options: ["0", "1", "2", "3"],
    correctAnswer: "1",
  }
  const seqMerged = mergeExtractedBankQuestions([mathQ7PassA, mathQ7PassB], seqKeyMap, seqSubMap)
  assert.equal(seqMerged.length, 1)
  assert.equal(seqMerged[0].questionNumber, 7)
})

test("JSON structured import preserves item metadata, aligns chapter aliases/grades, and marks empty answers Pending Review", () => {
  const jsonDefaults = {
    examTargets: ["NEET"],
    subject: "AUTO",
    isPYQ: true,
    pyqYear: 2024,
    pyqReference: "Stale Modal Filename",
    preferItemMetadata: true,
  }

  const missingAns = normalizeImportedBankItem(
    {
      questionNumber: 78,
      examTargets: ["MHT_CET"],
      subject: "Mathematics",
      classLevel: "12",
      chapter: "Relations and Functions",
      isPYQ: true,
      pyqYear: 2025,
      pyqReference: "MHT CET 2025 25th April Evening Shift",
      questionText: "Find the value of the improper integral over the symmetric interval.",
      options: ["8/3", "-8/3", "2/3", "-2/3"],
      correctAnswer: "",
      marks: 2,
      negativeMark: 0,
      answerNeedsReview: true,
      explanation: "Key says Scan QR.",
    },
    jsonDefaults
  )

  assert.ok(missingAns)
  assert.equal(missingAns.correctAnswer, "Pending Review")
  assert.equal(missingAns.answerNeedsReview, true)
  assert.deepEqual(missingAns.examTargets, ["MHT_CET"])
  assert.equal(missingAns.pyqYear, 2025)
  assert.equal(missingAns.pyqReference, "MHT CET 2025 25th April Evening Shift")
  assert.equal(missingAns.marks, 2)
  assert.equal(missingAns.negativeMark, 0)
  assert.equal(missingAns.chapter, "Functions")
  assert.equal(missingAns.classLevel, "11")
  assert.equal(isBankOptionMarkedCorrect(missingAns, "8/3", 0), false)

  const chemAlias = normalizeImportedBankItem(
    {
      questionNumber: 31,
      subject: "Chemistry",
      chapter: "Elements of Groups 1 and 2",
      questionText: "Colour of alkaline earth metals in liquid ammonia?",
      options: ["Crimson red", "Orange", "Deep blue black", "Faint green"],
      correctAnswer: "C",
      marks: 1,
      negativeMark: 0,
    },
    jsonDefaults
  )
  assert.ok(chemAlias)
  assert.equal(chemAlias.chapter, "Elements of Group 1 and 2")
  assert.equal(chemAlias.classLevel, "11")
  assert.equal(chemAlias.correctAnswer, "Deep blue black")

  const phyAlias = normalizeImportedBankItem(
    {
      questionNumber: 115,
      subject: "Physics",
      chapter: "Work, Energy and Power",
      questionText: "Calculate work done and power for constant force vector.",
      options: ["20 J, 10 W", "15 J, 7.5 W", "13 J, 6.5 W", "10 J, 5 W"],
      correctAnswer: "B",
      marks: 1,
      negativeMark: 0,
    },
    jsonDefaults
  )
  assert.ok(phyAlias)
  assert.equal(phyAlias.chapter, "Laws of Motion")
  assert.equal(phyAlias.classLevel, "11")

  const probGrade = normalizeImportedBankItem(
    {
      questionNumber: 52,
      subject: "Mathematics",
      chapter: "Probability",
      classLevel: "12",
      questionText: "Find conditional probability that patient has disease d2.",
      options: ["1/4", "1/2", "1/5", "1/7"],
      correctAnswer: "A",
      marks: 2,
      negativeMark: 0,
    },
    jsonDefaults
  )
  assert.ok(probGrade)
  assert.equal(probGrade.chapter, "Probability")
  assert.equal(probGrade.classLevel, "11")
})

test("parseAnswerKeyDetailsFromText keeps valid keys on rows containing multiple Scan QR, Bonus, or Dropped markers", () => {
  const pages = [
    `Answer Key
Mathematics
76. A 77. C 78. Scan QR 79. B 80. C
91. Scan QR 92. A 93. C 94. A 95. Scan QR
96. D 97. Bonus 98. B 99. Dropped 100. A
Physics
136. A 137. C 138. Scan QR 139. C 140. D`,
  ].join("\f")

  const { answerKeyMap, subjectByQuestion } = parseAnswerKeyDetailsFromText(pages)
  assert.equal(answerKeyMap["76"], "A")
  assert.equal(answerKeyMap["77"], "C")
  assert.equal(answerKeyMap["78"], undefined)
  assert.equal(answerKeyMap["79"], "B")
  assert.equal(answerKeyMap["80"], "C")
  assert.equal(answerKeyMap["91"], undefined)
  assert.equal(answerKeyMap["92"], "A")
  assert.equal(answerKeyMap["93"], "C")
  assert.equal(answerKeyMap["94"], "A")
  assert.equal(answerKeyMap["95"], undefined)
  assert.equal(answerKeyMap["96"], "D")
  assert.equal(answerKeyMap["97"], undefined)
  assert.equal(answerKeyMap["98"], "B")
  assert.equal(answerKeyMap["99"], undefined)
  assert.equal(answerKeyMap["100"], "A")
  assert.equal(answerKeyMap["136"], "A")
  assert.equal(answerKeyMap["137"], "C")
  assert.equal(answerKeyMap["138"], undefined)
  assert.equal(answerKeyMap["139"], "C")
  assert.equal(answerKeyMap["140"], "D")
  assert.equal(subjectByQuestion["92"], "Mathematics")
  assert.equal(subjectByQuestion["139"], "Physics")
})

test("MHT CET PCM and MHT CET PCB normalize, detect metadata, and isolate paper ownership cleanly", () => {
  assert.equal(normalizeExamTargetValue("MHT CET PCM"), "MHT_CET")
  assert.equal(normalizeExamTargetValue("MHT-CET"), "MHT_CET")
  assert.equal(normalizeExamTargetValue("MHT CET PCB"), "MHT_CET_PCB")
  assert.equal(normalizeExamTargetValue("MHT_CET_PCB"), "MHT_CET_PCB")

  assert.equal(extractPaperMetaFromText("MHT CET PCB 2025 10th April Shift 1.pdf").examTarget, "MHT_CET_PCB")
  assert.equal(extractPaperMetaFromText("MHT CET 2025 25th April Evening Shift.pdf").examTarget, "MHT_CET")

  assert.equal(doesShiftReferenceBelongToExam("MHT_CET", "MHT CET 2025 25th April Evening Shift"), true)
  assert.equal(doesShiftReferenceBelongToExam("MHT_CET_PCB", "MHT CET 2025 25th April Evening Shift"), false)
  assert.equal(doesShiftReferenceBelongToExam("MHT_CET_PCB", "MHT CET PCB 2025 Shift 1"), true)
  assert.equal(doesShiftReferenceBelongToExam("MHT_CET", "MHT CET PCB 2025 Shift 1"), false)
})

test("normalizeImportedBankItem preserves multiple correct answers (including options with commas) and upgrades format to mcq_multi", () => {
  const defaults = {
    examTargets: ["MHT_CET"],
    subject: "Physics",
    isPYQ: true,
    pyqYear: 2025,
    pyqReference: "MHT CET 2025 Shift 1",
    preferItemMetadata: true,
  }

  const multiText = normalizeImportedBankItem(
    {
      questionNumber: 12,
      subject: "Physics",
      chapter: "Current Electricity",
      questionFormat: "mcq_single",
      questionText: "Find the valid pairs of (resistance, current).",
      options: ["(1.5, 12)", "(2.0, 8)", "(3.0, 6)", "(4.0, 2)"],
      correctAnswer: ["(1.5, 12)", "(3.0, 6)"],
      marks: 2,
      negativeMark: 0,
    },
    defaults
  )
  assert.ok(multiText)
  assert.equal(multiText.questionFormat, "mcq_multi")
  assert.equal(multiText.type, "mcq_multi")
  assert.deepEqual(multiText.correctAnswer, ["(1.5, 12)", "(3.0, 6)"])
  assert.equal(isBankOptionMarkedCorrect(multiText, multiText.options[0], 0), true)
  assert.equal(isBankOptionMarkedCorrect(multiText, multiText.options[1], 1), false)
  assert.equal(isBankOptionMarkedCorrect(multiText, multiText.options[2], 2), true)
  assert.equal(isBankOptionMarkedCorrect(multiText, multiText.options[3], 3), false)

  const multiDiagram = normalizeImportedBankItem(
    {
      questionNumber: 15,
      subject: "Chemistry",
      chapter: "Aldehydes, Ketones and Carboxylic Acids",
      questionFormat: "diagram",
      questionText: "Which of the following structures match?",
      questionImage: "data:image/png;base64,abc123",
      options: ["Option A", "Option B", "Option C", "Option D"],
      optionImages: ["data:image/png;base64,o1", "data:image/png;base64,o2", "data:image/png;base64,o3", "data:image/png;base64,o4"],
      correctAnswer: ["Option B", "Option D"],
      marks: 1,
      negativeMark: 0,
    },
    defaults
  )
  assert.ok(multiDiagram)
  assert.equal(multiDiagram.questionFormat, "mcq_multi")
  assert.equal(multiDiagram.type, "mcq_multi")
  assert.equal(multiDiagram.questionImage, "data:image/png;base64,abc123")
  assert.equal(multiDiagram.optionImages?.length, 4)
  assert.equal(isBankOptionMarkedCorrect(multiDiagram, multiDiagram.options[1], 1), true)
  assert.equal(isBankOptionMarkedCorrect(multiDiagram, multiDiagram.options[3], 3), true)
  assert.equal(isBankOptionMarkedCorrect(multiDiagram, multiDiagram.options[0], 0), false)
})

test("extractMetadataFromJsonPayload handles wrapped paper objects, array schemas, and bare arrays", () => {
  const wrapped = extractMetadataFromJsonPayload(
    {
      exam: "JEE Main",
      year: 2020,
      mode: "Online",
      date: "8th January",
      shift: "Evening Slot",
      sourcePdf: "JEE Main 2020 (Online) 8th January Evening Slot Question Paper with Answer Key.pdf",
      questions: [
        {
          questionNumber: 1,
          subject: "Chemistry",
          questionText: "Sample chemistry question",
          options: ["A", "B", "C", "D"],
          correctAnswer: "A",
          source: "JEE Main 2020 (Online) 8th January Evening Slot",
        },
        {
          questionNumber: 2,
          subject: "Physics",
          questionText: "Sample physics question",
          options: ["A", "B", "C", "D"],
          correctAnswer: "",
        },
      ],
    },
    "JEE_Main_2020_8th_January_Evening_Slot.json"
  )
  assert.equal(wrapped.questions.length, 2)
  assert.deepEqual(wrapped.examTargets, ["JEE_MAIN"])
  assert.deepEqual(wrapped.subjects, ["Chemistry", "Physics"])
  assert.equal(wrapped.isPYQ, true)
  assert.equal(wrapped.pyqYear, 2020)
  assert.equal(wrapped.pyqReference, "JEE Main 2020 (Online) 8th January Evening Slot")
  assert.equal(wrapped.hasEmbeddedReference, true)
  assert.equal(wrapped.needsReview, 1)

  const itemArray = extractMetadataFromJsonPayload(
    [
      {
        examTargets: ["MHT_CET_PCB"],
        subject: "Biology",
        isPYQ: true,
        pyqYear: 2025,
        pyqReference: "MHT CET (PCB) 2025 Shift 1",
        questionText: "Sample bio question",
        options: ["1", "2", "3", "4"],
        correctAnswer: ["1", "3"],
      },
    ],
    "upload.json"
  )
  assert.deepEqual(itemArray.examTargets, ["MHT_CET_PCB"])
  assert.equal(itemArray.isPYQ, true)
  assert.equal(itemArray.pyqYear, 2025)
  assert.equal(itemArray.pyqReference, "MHT CET (PCB) 2025 Shift 1")
  assert.equal(itemArray.needsReview, 0)

  const bareArray = extractMetadataFromJsonPayload(
    [{ questionText: "Bare question", options: ["1", "2", "3", "4"], correctAnswer: "1" }],
    "practice.json"
  )
  assert.deepEqual(bareArray.examTargets, [])
  assert.equal(bareArray.isPYQ, null)
  assert.equal(bareArray.pyqYear, null)
  assert.equal(bareArray.hasEmbeddedReference, false)

  const practiceWrapped = extractMetadataFromJsonPayload(
    {
      isPYQ: false,
      questions: [{ questionText: "Practice Q", options: ["1", "2", "3", "4"], correctAnswer: "2" }],
    },
    "chapter.json"
  )
  assert.equal(practiceWrapped.isPYQ, false)
})

test("selectBalancedQuestionsFromList preserves subject proportions and excludes duplicates across papers", () => {
  const makeItems = (sub: string, count: number, prefix: string) =>
    Array.from({ length: count }, (_, idx) => ({
      id: `${prefix}-${sub}-${idx + 1}`,
      subject: sub,
      questionNumber: idx + 1,
    }))

  const uniformPaper = [
    ...makeItems("Physics", 50, "p1"),
    ...makeItems("Chemistry", 50, "p1"),
    ...makeItems("Mathematics", 50, "p1"),
  ]
  const picked30 = selectBalancedQuestionsFromList(uniformPaper, 30, { shuffle: false })
  assert.equal(picked30.length, 30)
  assert.equal(picked30.filter((q) => q.subject === "Physics").length, 10)
  assert.equal(picked30.filter((q) => q.subject === "Chemistry").length, 10)
  assert.equal(picked30.filter((q) => q.subject === "Mathematics").length, 10)

  const mhtCetPaper = [
    ...makeItems("Physics", 50, "c1"),
    ...makeItems("Chemistry", 50, "c1"),
    ...makeItems("Mathematics", 100, "c1"),
  ]
  const picked20 = selectBalancedQuestionsFromList(mhtCetPaper, 20, { shuffle: false })
  assert.equal(picked20.length, 20)
  assert.equal(picked20.filter((q) => q.subject === "Physics").length, 5)
  assert.equal(picked20.filter((q) => q.subject === "Chemistry").length, 5)
  assert.equal(picked20.filter((q) => q.subject === "Mathematics").length, 10)

  const smallPaper = [
    { id: "dup", subject: "Physics", questionNumber: 1 },
    { id: "u1", subject: "Physics", questionNumber: 2 },
    { id: "u2", subject: "Chemistry", questionNumber: 3 },
  ]
  const pickedNoDup = selectBalancedQuestionsFromList(smallPaper, 2, {
    shuffle: false,
    excludeKeys: new Set(["dup"]),
    keyFn: (q) => q.id,
  })
  assert.equal(pickedNoDup.length, 2)
  assert.ok(!pickedNoDup.some((q) => q.id === "dup"))
})

test("selectSubjectCountQuestionsFromList picks exact per-subject counts, respects zero, and skips duplicates", () => {
  const makeItems = (sub: string, count: number, prefix: string) =>
    Array.from({ length: count }, (_, idx) => ({
      id: `${prefix}-${sub}-${idx + 1}`,
      subject: sub,
      questionNumber: idx + 1,
    }))

  const paper = [
    ...makeItems("Physics", 50, "p1"),
    ...makeItems("Chemistry", 50, "p1"),
    ...makeItems("Mathematics", 50, "p1"),
  ]
  const picked = selectSubjectCountQuestionsFromList(
    paper,
    { Physics: 12, Chemistry: 0, Mathematics: 25 },
    { shuffle: false }
  )
  assert.equal(picked.length, 37)
  assert.equal(picked.filter((q) => q.subject === "Physics").length, 12)
  assert.equal(picked.filter((q) => q.subject === "Chemistry").length, 0)
  assert.equal(picked.filter((q) => q.subject === "Mathematics").length, 25)

  const clamped = selectSubjectCountQuestionsFromList(
    [
      { id: "dup", subject: "Physics", questionNumber: 1 },
      { id: "p2", subject: "Physics", questionNumber: 2 },
      { id: "c1", subject: "Chemistry", questionNumber: 3 },
    ],
    { Physics: 5, Chemistry: 1 },
    { shuffle: false, excludeKeys: new Set(["dup"]), keyFn: (q) => q.id }
  )
  assert.equal(clamped.length, 2)
  assert.ok(!clamped.some((q) => q.id === "dup"))
  assert.equal(clamped.filter((q) => q.subject === "Physics").length, 1)
  assert.equal(clamped.filter((q) => q.subject === "Chemistry").length, 1)
})

test("distributeCombinedSubjectCountsAcrossPapers splits totals proportionally across papers within capacity", () => {
  const papers = [
    { id: "p1", subjectMax: { Physics: 50, Chemistry: 50, Mathematics: 50 } },
    { id: "p2", subjectMax: { Physics: 25, Chemistry: 50, Mathematics: 50 } },
  ]
  const dist = distributeCombinedSubjectCountsAcrossPapers(papers, {
    Physics: 60,
    Chemistry: 30,
    Mathematics: 0,
  })
  assert.equal(dist.p1.Physics + dist.p2.Physics, 60)
  assert.ok(dist.p1.Physics <= 50 && dist.p2.Physics <= 25)
  assert.equal(dist.p1.Physics, 40)
  assert.equal(dist.p2.Physics, 20)
  assert.equal(dist.p1.Chemistry, 15)
  assert.equal(dist.p2.Chemistry, 15)
  assert.equal(dist.p1.Mathematics, 0)
  assert.equal(dist.p2.Mathematics, 0)
})
