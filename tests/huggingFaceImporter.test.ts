import test from "node:test"
import assert from "node:assert/strict"
import { doesShiftReferenceBelongToExam } from "../lib/questionBank"
import { parseHfDatasetIdentifier } from "../lib/huggingFacePresets"
import { getHfCatalogEntriesForExam, HF_SHIFT_CATALOG, formatRuhAiShiftLabel } from "../lib/hfShiftCatalog"
import {
  cleanHfMathText,
  latexTabularToMarkdown,
  mapCurriculumChapterToRuhAiSlugs,
  mapHfRowToBankItem,
  parseSaarthiAdv2015Questions,
  parseSaarthiMarkdownQuestions,
  splitInlineOptionsFromStem,
} from "../lib/huggingFaceImporter"

test("parseHfDatasetIdentifier accepts owner/repo strings and Hugging Face dataset URLs", () => {
  assert.equal(parseHfDatasetIdentifier("PhysicsWallahAI/JEE-Main-2025-Math"), "PhysicsWallahAI/JEE-Main-2025-Math")
  assert.equal(
    parseHfDatasetIdentifier("https://huggingface.co/datasets/propar2750/jee-advanced/viewer/default/test"),
    "propar2750/jee-advanced"
  )
  assert.equal(parseHfDatasetIdentifier("https://evil.example.com/datasets/a/b"), null)
  assert.equal(parseHfDatasetIdentifier("invalid-single-token"), null)
})

test("cleanHfMathText fixes encoding artifacts, strips KrutiDev garble, and converts LaTeX tabular to Markdown", () => {
  const dirty = "Equilibrium at 25ÂºC\n\\begin{center}\\begin{tabular}{cc}\\hline $\\lambda$ & $V_0$ \\\\ \\hline 0.3 & 2.0 \\\\ \\hline\\end{tabular}\\end{center}"
  const cleaned = cleanHfMathText(dirty)
  assert.ok(cleaned.includes("25°C"))
  assert.ok(cleaned.includes("| $\\lambda$ | $V_0$ |"))
  assert.ok(cleaned.includes("| 0.3 | 2.0 |"))
  assert.ok(!cleaned.includes("\\begin{tabular}"))

  const tabularOnly = latexTabularToMarkdown("\\begin{tabular}{ll} A & B \\\\ 1 & 2 \\end{tabular}")
  assert.equal(tabularOnly, "| A | B |\n| --- | --- |\n| 1 | 2 |")

  const inline = splitInlineOptionsFromStem(
    "Find $a_6$ of the G.P.:\n\n(1) 628  \n(2) 812  \n(3) 526  \n(4) 784"
  )
  assert.equal(inline.stem, "Find $a_6$ of the G.P.:")
  assert.deepEqual(inline.options, ["628", "812", "526", "784"])
  assert.equal(inline.letterFormat, "numeric")
})

test("mapHfRowToBankItem accurately maps PhysicsWallahAI, CK0607, daman1209arora, propar2750, and soughed schemas", () => {
  // 1. PhysicsWallahAI/JEE-Main-2025-Math MCQ + Numerical
  const pwMcq = mapHfRowToBankItem(
    {
      question: "Let $f:[1,\\infty) \\to [2,\\infty)$ with $\\int_1^x f(t)dt = 5xf(x)-x^5-9$. Find $f(3)$.",
      answer: "32",
      question_type: 1,
      options: ["18", "32", "22", "26"],
      correct_options: [1],
    },
    { dataset: "PhysicsWallahAI/JEE-Main-2025-Math", config: "apr", split: "test", examTargets: ["JEE_MAIN"] }
  )
  assert.ok(pwMcq.item)
  assert.equal(pwMcq.item.subject, "Mathematics")
  assert.equal(pwMcq.item.pyqYear, 2025)
  assert.equal(pwMcq.item.correctAnswer, "32")
  assert.equal(pwMcq.item.chapter, "Definite Integration")

  // 2. CK0607/2025-Jee-Mains-Question inline options
  const ck = mapHfRowToBankItem(
    {
      "Shift Name": "JEE Main 2025 (22 Jan Shift 1)",
      Subject: "Mathematics",
      "Question Number": 1,
      "Question Text": "Let $a_1, a_2, a_3$ be a G.P. Find $a_6$:\n\n(1) 628  \n(2) 812  \n(3) 526  \n(4) 784",
      "Correct Option": 4,
    },
    { dataset: "CK0607/2025-Jee-Mains-Question", config: "default", split: "train", examTargets: ["JEE_MAIN"] }
  )
  assert.ok(ck.item)
  assert.equal(ck.item.options.length, 4)
  assert.equal(ck.item.correctAnswer, "784")
  assert.equal(ck.item.pyqYear, 2025)

  // 3. daman1209arora/jeebench MCQ(multiple)
  const jb = mapHfRowToBankItem(
    {
      description: "JEE Adv 2016 Paper 1",
      index: 6,
      subject: "phy",
      type: "MCQ(multiple)",
      question: "For hydrogen-like atoms with $n \\gg 1$, which statements are true?\n\n(A) Radius independent of Z\n\n(B) Radius varies as 1/n\n\n(C) Energy varies as 1/n^3\n\n(D) Angular momentum varies as 1/n",
      gold: "ABD",
    },
    { dataset: "daman1209arora/jeebench", config: "default", split: "test", examTargets: ["JEE_ADVANCED"] }
  )
  assert.ok(jb.item)
  assert.equal(jb.item.subject, "Physics")
  assert.equal(jb.item.pyqYear, 2016)
  assert.equal(jb.item.questionFormat, "mcq_multi")
  assert.deepEqual(jb.item.correctAnswer, [
    "Radius independent of Z",
    "Radius varies as 1/n",
    "Angular momentum varies as 1/n",
  ])

  // 4. propar2750/jee-advanced numerical range & image skip
  const proparNum = mapHfRowToBankItem(
    {
      year: 2025,
      paper: 2,
      subject: "Chemistry",
      q_number: 13,
      type: "numerical",
      question_text: "Calculate the osmotic molar mass $X \\times 10^4$ g/mol. The value of $X$ is ______.",
      images: [],
      options: null,
      correct_answer: '{"kind": "range", "min": 2.4, "max": 2.55}',
      answer_raw: "[2.4 to 2.55]",
    },
    { dataset: "propar2750/jee-advanced", config: "default", split: "test", examTargets: ["JEE_ADVANCED"] }
  )
  assert.ok(proparNum.item)
  assert.equal(proparNum.item.questionFormat, "fib")
  assert.equal(proparNum.item.pyqYear, 2025)
  assert.equal(proparNum.item.chapter, "Solutions")
  assert.ok(proparNum.item.blanks?.[0]?.alsoAccept?.includes("2.4"))
  assert.ok(proparNum.item.blanks?.[0]?.alsoAccept?.includes("2.55"))

  const proparImg = mapHfRowToBankItem(
    {
      year: 2022,
      subject: "Physics",
      question_text: "Find force from the circuit diagram.",
      images: ["img1.png"],
      options: null,
      correct_answer: "5",
    },
    { dataset: "propar2750/jee-advanced", examTargets: ["JEE_ADVANCED"], skipImageQuestions: true }
  )
  assert.equal(proparImg.item, null)
  assert.equal(proparImg.skippedReason, "image")

  // 5. soughed/jee-main-questions clean numerical + [IMAGE] skip
  const soughedClean = mapHfRowToBankItem(
    {
      question: "1 mole of ethyl alcohol and 1 mole of acetic acid react at 25ÂºC. Calculate equilibrium constant.",
      question_images: [],
      option_1: "",
      option_2: "",
      option_3: "",
      option_4: "",
      correct_option: null,
      numerical_answer: "4.0",
      subject: "Chemistry",
      topic: "Chemical Equilibrium",
      difficulty: "Easy",
      has_image: false,
      source_paper: "CH-24 Paper.docx",
    },
    { dataset: "soughed/jee-main-questions", config: "chemistry", split: "train", examTargets: ["JEE_MAIN"] }
  )
  assert.ok(soughedClean.item)
  assert.equal(soughedClean.item.questionFormat, "fib")
  assert.equal(soughedClean.item.correctAnswer, "4.0")
  assert.equal(soughedClean.item.chapter, "Chemical Equilibrium")
  assert.ok(soughedClean.item.questionText.includes("25°C"))

  const soughedImg = mapHfRowToBankItem(
    {
      question: "Find [IMAGE] current in the circuit.",
      question_images: ["images/image17.png"],
      option_1: "0.2",
      option_2: "0.4",
      option_3: "0.5",
      option_4: "0.25",
      correct_option: 1,
      has_image: true,
    },
    { dataset: "soughed/jee-main-questions", examTargets: ["JEE_MAIN"], skipImageQuestions: true }
  )
  assert.equal(soughedImg.item, null)
  assert.equal(soughedImg.skippedReason, "image")
})

test("HF_SHIFT_CATALOG covers every year 2015-2026 for JEE Main and JEE Advanced and aligns pyqReference", () => {
  const mainShifts = getHfCatalogEntriesForExam("JEE_MAIN")
  const advPapers = getHfCatalogEntriesForExam("JEE_ADVANCED")
  const neetPapers = getHfCatalogEntriesForExam("NEET")

  const allYears = Array.from({ length: 12 }, (_, idx) => 2015 + idx)
  for (const yr of allYears) {
    assert.ok(mainShifts.some((s) => s.year === yr), `JEE_MAIN missing year ${yr}`)
    assert.ok(advPapers.some((s) => s.year === yr), `JEE_ADVANCED missing year ${yr}`)
  }

  assert.equal(mainShifts.length, 173)
  assert.equal(advPapers.length, 24)
  assert.equal(neetPapers.length, 3)
  assert.equal(HF_SHIFT_CATALOG.length, 200)

  const adv2016 = mapHfRowToBankItem(
    {
      description: "JEE Adv 2016 Paper 1",
      subject: "phy",
      type: "Integer",
      question: "Calculate kinetic energy in eV for a hydrogen atom transition.",
      gold: "6",
    },
    { dataset: "daman1209arora/jeebench", examTargets: ["JEE_ADVANCED"] }
  )
  assert.ok(adv2016.item)
  assert.equal(adv2016.item.pyqReference, "JEE Advanced 2016 Paper 1")

  const adv2025 = mapHfRowToBankItem(
    {
      year: 2025,
      paper: 2,
      subject: "Chemistry",
      type: "numerical",
      question_text: "Calculate the enthalpy change of reaction in kJ mol$^{-1}$.",
      images: [],
      options: null,
      correct_answer: "42",
    },
    { dataset: "propar2750/jee-advanced", examTargets: ["JEE_ADVANCED"] }
  )
  assert.ok(adv2025.item)
  assert.equal(adv2025.item.pyqReference, "JEE Advanced 2025 Paper 2")

  const neetRejaSkipped = mapHfRowToBankItem(
    {
      image: {
        src: "https://huggingface.co/datasets/Reja1/jee-neet-benchmark/resolve/f67a7321af70f7dde75a6fb4cad22475a65d881d/images/NEET_2024_T3/NEET_2024_T3_001.png",
      },
      question_id: "N24T3001",
      exam_name: "NEET",
      exam_year: 2024,
      subject: "Botany",
      question_type: "MCQ_SINGLE_CORRECT",
      correct_answer: '["2"]',
    },
    { dataset: "Reja1/jee-neet-benchmark", examTargets: ["NEET"] }
  )
  assert.equal(neetRejaSkipped.item, null)
  assert.equal(neetRejaSkipped.skippedReason, "image")
})

test("ruh-ai, saarthiatu (2015 Adv & 2026 Main Markdown), and geekyrakshit adapters parse cleanly", () => {
  // 1. ruh-ai MCQ & Numerical + HTML math cleanup
  const ruhMcq = mapHfRowToBankItem(
    {
      subject: "chemistry",
      chapter: "alcohols-phenols-and-ethers",
      question: "During dehydration of alcohols with conc. H<sub>2</sub>SO<sub>4</sub><br/>at 10<sup>$$-$$4</sup> M, step 1 is:",
      options: '[{"identifier":"A","content":"carbocation"},{"identifier":"B","content":"water loss"},{"identifier":"C","content":"ester"},{"identifier":"D","content":"protonation"}]',
      correct_option: '["D"]',
      paper_id: "jee-main-2019-online-9th-april-morning-slot",
    },
    { dataset: "ruh-ai/grafite-jee-mains-qna-no-img", examTargets: ["JEE_MAIN"] }
  )
  assert.ok(ruhMcq.item)
  assert.equal(ruhMcq.item.subject, "Chemistry")
  assert.equal(ruhMcq.item.pyqYear, 2019)
  assert.equal(ruhMcq.item.pyqReference, formatRuhAiShiftLabel(2019, "jee-main-2019-online-9th-april-morning-slot"))
  assert.equal(ruhMcq.item.correctAnswer, "protonation")
  assert.ok(!ruhMcq.item.questionText.includes("<sub>"))
  assert.ok(!ruhMcq.item.questionText.includes("<br/>"))

  const ruhNum = mapHfRowToBankItem(
    {
      subject: "maths",
      chapter: "3d-geometry",
      question: "Find the shortest distance between the given skew lines in 3D space.",
      options: "[]",
      correct_option: null,
      answer: "26",
      paper_id: "jee-main-2015-offline",
    },
    { dataset: "ruh-ai/grafite-jee-mains-qna-no-img", examTargets: ["JEE_MAIN"] }
  )
  assert.ok(ruhNum.item)
  assert.equal(ruhNum.item.questionFormat, "fib")
  assert.equal(ruhNum.item.correctAnswer, "26")
  assert.equal(ruhNum.item.pyqYear, 2015)
  assert.equal(ruhNum.item.pyqReference, "JEE Main 2015 (Offline Paper)")

  // 2. geekyrakshit 0-based index & <image_1> guard
  const geekClean = mapHfRowToBankItem(
    {
      subject: "Physics",
      question: "The speed of light in vacuum is taken as unity for 6 min 40 s. Distance is:",
      options: ["(1) $3\\times 10^8$", "(2) 500", "(3) $3\\times 10^{10}$", "(4) 400"],
      correct_option: [3],
      solution: "t = 400 s",
    },
    {
      dataset: "geekyrakshit/indian-entrance-exams-benchmark",
      config: "neet2026-code11",
      split: "validation",
      examTargets: ["NEET"],
      defaultPyqYear: 2026,
      skipImageQuestions: true,
    }
  )
  assert.ok(geekClean.item)
  assert.deepEqual(geekClean.item.options, ["$3\\times 10^8$", "500", "$3\\times 10^{10}$", "400"])
  assert.equal(geekClean.item.correctAnswer, "400")

  const geekSkip = mapHfRowToBankItem(
    {
      subject: "Physics",
      question: "Find current in circuit:\n<image_1>",
      options: ["1", "2", "3", "4"],
      correct_option: [0],
      figures: [{ src: "https://datasets-server.huggingface.co/cached-assets/..." }],
    },
    {
      dataset: "geekyrakshit/indian-entrance-exams-benchmark",
      config: "reneet2026-code50",
      examTargets: ["NEET"],
      skipImageQuestions: true,
    }
  )
  assert.equal(geekSkip.item, null)

  // 2b. geekyrakshit Full Paper mode (skipImageQuestions: false) keeps single figure, multi-stem inline figures, optionImages & dropped official Qs
  const geekFullSingle = mapHfRowToBankItem(
    {
      question_number: 7,
      subject: "Physics",
      question: "Find current in circuit:\n<image_1>",
      options: ["1 A", "2 A", "3 A", "4 A"],
      correct_option: [1],
      figure_names: ["<image_1>"],
      figures: [{ src: "https://datasets-server.huggingface.co/cached-assets/..." }],
    },
    {
      dataset: "geekyrakshit/indian-entrance-exams-benchmark",
      config: "neet2025-code45",
      split: "validation",
      examTargets: ["NEET"],
      defaultPyqYear: 2025,
      skipImageQuestions: false,
      rowIndex: 6,
    }
  )
  assert.ok(geekFullSingle.item)
  assert.equal(geekFullSingle.item.questionNumber, 7)
  assert.ok(geekFullSingle.item.questionImage?.includes("/api/question-bank/hf-figure?"))
  assert.ok(!geekFullSingle.item.questionText.includes("<image_1>"))

  const geekFullOptImgs = mapHfRowToBankItem(
    {
      question_number: 49,
      subject: "Chemistry",
      question: "Predict product 'P'-\n<image_1>",
      options: ["<image_2>", "<image_3>", "<image_4>", "<image_5>"],
      correct_option: [2],
      figure_names: ["<image_1>", "<image_2>", "<image_3>", "<image_4>", "<image_5>"],
      figures: [{ src: "a" }, { src: "b" }, { src: "c" }, { src: "d" }, { src: "e" }],
    },
    {
      dataset: "geekyrakshit/indian-entrance-exams-benchmark",
      config: "neet2025-code45",
      split: "validation",
      examTargets: ["NEET"],
      defaultPyqYear: 2025,
      skipImageQuestions: false,
      rowIndex: 48,
    }
  )
  assert.ok(geekFullOptImgs.item)
  assert.ok(geekFullOptImgs.item.questionImage?.includes("fig=0"))
  assert.equal(geekFullOptImgs.item.optionImages?.length, 4)
  assert.ok(geekFullOptImgs.item.optionImages?.[0].includes("fig=1"))
  assert.equal(geekFullOptImgs.item.options[2], "Figure C")
  assert.equal(geekFullOptImgs.item.correctAnswer, "Figure C")

  const geekDropped = mapHfRowToBankItem(
    {
      question_number: 26,
      subject: "Physics",
      question: "One main scale division of a Vernier calliper equals 1 mm.",
      options: ["0.1", "0.2", "0.3", "0.4"],
      correct_option: [],
      answer_status: "dropped",
      solution: "None correct.",
    },
    {
      dataset: "geekyrakshit/indian-entrance-exams-benchmark",
      config: "reneet2026-code50",
      split: "validation",
      examTargets: ["NEET"],
      defaultPyqYear: 2026,
      skipImageQuestions: false,
      rowIndex: 25,
    }
  )
  assert.ok(geekDropped.item)
  assert.ok(geekDropped.item.explanation.includes("Dropped/Bonus"))

  // 3. saarthiatu/jee-pdfs JEE Main 2026 Markdown shift (pure text kept; diagram question skipped)
  const sampleMd = `
# MATHEMATICS
# SECTION-A
1. Domain of $f(x)$ when evaluated carefully equals:
(1) 1 (2) 3 (3) 5 (4) 2
Ans. [2]
Sol. By inspection option (2) works.

# SECTION-B
21. Value of $a + b$ equals:
Ans. [17]
Sol. Direct calculation.

# PHYSICS
1. Current through circuit shown below is:
![](images/abc123.jpg)
(1) 1 A (2) 2 A (3) 3 A (4) 4 A
# Ans.[4]
Sol. Using Ohm's law.
  `.trim()
  const mdParsed = parseSaarthiMarkdownQuestions(sampleMd, {
    dirPath: "FINAL_MAIN/JEE_Main_2026_21Jan_S1",
    year: 2026,
    label: "JEE Main 2026 (21 Jan Shift 1)",
  })
  assert.equal(mdParsed.length, 2)
  assert.equal(mdParsed[0].subject, "Mathematics")
  assert.equal(mdParsed[0].correctAnswer, "3")
  assert.equal(mdParsed[1].questionFormat, "fib")
  assert.equal(mdParsed[1].correctAnswer, "17")
  assert.ok(mdParsed.every((q) => !q.questionImage))

  // 4. saarthiatu/jee-pdfs JEE Advanced 2015 JSON (P1 Maths fix + multi-correct + skips image rows)
  const adv15Parsed = parseSaarthiAdv2015Questions(
    [
      {
        question_number: 41,
        subject: "CHEMISTRY", // Mislabeled in P1 Q41+
        question_text: "A fair coin is tossed repeatedly until two heads appear. Find probability $p$.",
        question_images: [],
        options: { A: "1/2", B: "1/4", C: "3/4", D: "1/8" },
        correct_answer: "A,C",
        solution_text: "Standard Markov chain.",
      },
      {
        question_number: 42,
        subject: "CHEMISTRY",
        question_text: "Refer to circuit diagram.\n![](images/coin99.jpg)",
        question_images: ["coin99.jpg"],
        options: { A: "1", B: "2", C: "3", D: "4" },
        correct_answer: "A",
        solution_text: "Visual scan skipped.",
      },
      {
        question_number: 1,
        subject: "PHYSICS",
        question_text: "If escape velocity $v_{esc} = v\\sqrt{N}$ for the spherical planet, find integer N.",
        question_images: [],
        options: {},
        correct_answer: "2",
        solution_text: "Energy conservation.",
      },
    ],
    { paper: 1, year: 2015, label: "JEE Advanced 2015 Paper 1" }
  )
  assert.equal(adv15Parsed.length, 2)
  assert.equal(adv15Parsed[0].subject, "Mathematics")
  assert.equal(adv15Parsed[0].questionFormat, "mcq_multi")
  assert.deepEqual(adv15Parsed[0].correctAnswer, ["1/2", "3/4"])
  assert.equal(adv15Parsed[1].questionFormat, "fib")
  assert.equal(adv15Parsed[1].correctAnswer, "2")
  assert.ok(adv15Parsed.every((q) => !q.questionImage))

  // 5. sweatSmile/neet-biology-qa choices + Biology chapter inference + ruh-ai slug mapping
  const bioRow = mapHfRowToBankItem(
    {
      question: "Which restriction enzyme from plasmid pBR322 cuts recombinant DNA at palindromic sites?",
      subject: "biology",
      choices: ["Taq polymerase", "EcoRI", "DNA ligase", "Primase"],
      answer: "B",
    },
    { dataset: "sweatSmile/neet-biology-qa", examTargets: ["NEET"] }
  )
  assert.ok(bioRow.item)
  assert.equal(bioRow.item.subject, "Biology")
  assert.equal(bioRow.item.chapter, "Biotechnology")
  assert.equal(bioRow.item.correctAnswer, "EcoRI")

  assert.deepEqual(mapCurriculumChapterToRuhAiSlugs("Physics", "AC Circuits"), ["alternating-current"])
  assert.deepEqual(mapCurriculumChapterToRuhAiSlugs("Physics", "Rotational Dynamics"), [
    "rotational-motion",
    "center-of-mass",
    "circular-motion",
  ])
  assert.deepEqual(mapCurriculumChapterToRuhAiSlugs("Mathematics", "Line and Plane"), ["3d-geometry"])

  assert.equal(doesShiftReferenceBelongToExam("MHT_CET", "JEE Main 2025 (22 Jan Shift 1)", "hf:CK0607/2025-Jee-Mains-Question"), false)
  assert.equal(doesShiftReferenceBelongToExam("JEE_ADVANCED", "JEE Main 2025 (22 Jan Shift 1)", "hf:CK0607/2025-Jee-Mains-Question"), false)
  assert.equal(doesShiftReferenceBelongToExam("NEET", "JEE Advanced 2026"), false)
  assert.equal(doesShiftReferenceBelongToExam("JEE_MAIN", "JEE Main 2025 (22 Jan Shift 1)", "hf:CK0607/2025-Jee-Mains-Question"), true)
  assert.equal(doesShiftReferenceBelongToExam("MHT_CET", "MHT-CET 2024 (10 May Shift 1)"), true)
})

