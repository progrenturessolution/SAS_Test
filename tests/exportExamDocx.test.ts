import test from "node:test"
import assert from "node:assert/strict"
import { inflateRawSync } from "node:zlib"
import { buildExamDocxBytes } from "../lib/exportExamDocx"

function readZipEntryUtf8(zipBytes: Uint8Array, entryName: string): string {
  const buf = Buffer.from(zipBytes)
  let offset = 0
  while (offset + 30 < buf.length) {
    const sig = buf.readUInt32LE(offset)
    if (sig !== 0x04034b50) break
    const method = buf.readUInt16LE(offset + 8)
    const compSize = buf.readUInt32LE(offset + 18)
    const nameLen = buf.readUInt16LE(offset + 26)
    const extraLen = buf.readUInt16LE(offset + 28)
    const name = buf.subarray(offset + 30, offset + 30 + nameLen).toString("utf8")
    const dataStart = offset + 30 + nameLen + extraLen
    const dataEnd = dataStart + compSize
    if (name === entryName) {
      const slice = buf.subarray(dataStart, dataEnd)
      return method === 0 ? slice.toString("utf8") : inflateRawSync(slice).toString("utf8")
    }
    offset = dataEnd
  }
  throw new Error(`Entry ${entryName} not found in DOCX zip`)
}

test("buildExamDocxBytes generates valid editable DOCX with sections, topics, and native Word math", async () => {
  const questions = [
    {
      id: "q1",
      type: "fillblanks",
      questionFormat: "fib",
      chapter: "Bio",
      marks: 1,
      negativeMark: 0,
      questionText: "The powerhouse of the cell is ___.",
      correctAnswer: "Mitochondria",
      explanation: "Mitochondria produces ATP.",
    },
    {
      id: "q2",
      type: "mcq",
      questionFormat: "mcq_single",
      chapter: "Math",
      marks: 2,
      negativeMark: 0.5,
      questionText: "Centroid is $\\left( \\frac{x_1 + x_2 + x_3}{___}, \\frac{y_1 + y_2 + y_3}{___} \\right)$.",
      options: ["3", "2", "4", "1"],
      correctAnswer: "3",
      explanation: "Formula uses denominator $3$.",
    },
    {
      id: "q3",
      type: "mcq",
      questionFormat: "mcq_single",
      chapter: "Physics",
      marks: 2,
      negativeMark: 0.5,
      questionText: "Find $v = \\sqrt{u^2 + 2as}$ for $\\ce{H2SO4}$ setup.",
      options: ["$10\\text{ m/s}$", "$20\\text{ m/s}$", "$30\\text{ m/s}$", "$40\\text{ m/s}$"],
      correctAnswer: "$10\\text{ m/s}$",
      explanation: "Apply kinematic equation.",
    },
    {
      id: "q4",
      type: "diagram",
      questionFormat: "diagram",
      chapter: "Chemistry",
      marks: 2,
      negativeMark: 0,
      questionText: "Identify gas evolved in the figure.",
      options: ["$\\ce{H2}$", "$\\ce{O2}$", "$\\ce{CO2}$", "$\\ce{N2}$"],
      correctAnswer: "$\\ce{H2}$",
      explanation: "Hydrogen burns with a pop sound.",
    },
    {
      id: "q5",
      type: "truefalse",
      questionFormat: "true_false",
      chapter: "Physics",
      marks: 1,
      negativeMark: 0,
      questionText: "Speed is a scalar quantity.",
      correctAnswer: "True",
      explanation: "Speed has magnitude only.",
    },
  ]

  const bytes = await buildExamDocxBytes({
    questions,
    examTitle: "Scholarship Mock Examination",
    instituteName: "Test Academy",
    subject: "Science & Math",
    examTarget: "SCHOLARSHIP",
    grade: "10th",
    durationMinutes: 60,
    printMode: "teacher",
    showAnswerKeyGrid: true,
    paperLayoutMode: "by_format",
    formatOrder: ["mcq_single", "diagram", "true_false", "fib"],
    topicOrder: ["Physics", "Chemistry", "Math", "Bio"],
  })

  // Valid ZIP / DOCX magic header
  assert.equal(bytes[0], 0x50)
  assert.equal(bytes[1], 0x4b)
  assert.ok(bytes.length > 3000)

  const xml = readZipEntryUtf8(bytes, "word/document.xml")

  // Exact requested section order: MCQ -> Diagram -> True/False -> Fill in the Blanks
  const mcqPos = xml.indexOf("SECTION A — MCQ SECTION")
  const diagPos = xml.indexOf("SECTION B — DIAGRAM-BASED SECTION")
  const tfPos = xml.indexOf("SECTION C — TRUE / FALSE SECTION")
  const fibPos = xml.indexOf("SECTION D — FILL IN THE BLANKS SECTION")
  assert.ok(mcqPos > -1 && diagPos > mcqPos && tfPos > diagPos && fibPos > tfPos)

  // Inside MCQ section: Physics appears before Math
  const physInMcq = xml.indexOf("PHYSICS", mcqPos)
  const mathInMcq = xml.indexOf("MATH", mcqPos)
  assert.ok(physInMcq > mcqPos && mathInMcq > physInMcq && mathInMcq < diagPos)

  // Native Word OMML equations (fractions + radicals), NO double-wrapped OOXML tags, and Unicode mhchem (no raw \frac)
  assert.ok(xml.includes("<m:oMath>"))
  assert.ok(xml.includes("<m:f>"))
  assert.ok(xml.includes("<m:rad>"))
  assert.ok(!xml.includes("<m:num><m:num>"))
  assert.ok(!xml.includes("<m:den><m:den>"))
  assert.ok(!xml.includes("<m:deg><m:deg>"))
  assert.ok(xml.includes("H₂SO₄"))
  assert.ok(!xml.includes("\\frac{"))
  assert.ok(xml.includes("QUICK MASTER ANSWER KEY"))
})
