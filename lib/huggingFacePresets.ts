export interface HfDatasetPreset {
  id: string
  title: string
  license: "MIT" | "Apache-2.0" | "CC-BY-4.0"
  attributionRequired: boolean
  attributionText: string
  defaultExamTargets: string[]
  subjects: string[]
  yearCoverage: string
  approxRows: number
  textOnlySafe: boolean
  summary: string
}

export const HF_DATASET_PRESETS: HfDatasetPreset[] = [
  {
    id: "CK0607/2025-Jee-Mains-Question",
    title: "JEE Main 2025 (All 3 Subjects — Shifts)",
    license: "Apache-2.0",
    attributionRequired: false,
    attributionText: "CK0607/2025-Jee-Mains-Question (Apache-2.0)",
    defaultExamTargets: ["JEE_MAIN"],
    subjects: ["Physics", "Chemistry", "Mathematics"],
    yearCoverage: "2025",
    approxRows: 250,
    textOnlySafe: true,
    summary: "Clean text + LaTeX questions with shift names across Physics, Chemistry & Mathematics.",
  },
  {
    id: "PhysicsWallahAI/JEE-Main-2025-Math",
    title: "JEE Main 2025 Math (Jan & Apr Sessions)",
    license: "Apache-2.0",
    attributionRequired: false,
    attributionText: "PhysicsWallahAI/JEE-Main-2025-Math (Apache-2.0)",
    defaultExamTargets: ["JEE_MAIN"],
    subjects: ["Mathematics"],
    yearCoverage: "2025",
    approxRows: 450,
    textOnlySafe: true,
    summary: "Official Jan & Apr 2025 JEE Main Mathematics MCQ + Numerical problems in pure LaTeX.",
  },
  {
    id: "propar2750/jee-advanced",
    title: "JEE Advanced Multi-Year Archive",
    license: "MIT",
    attributionRequired: false,
    attributionText: "propar2750/jee-advanced (MIT)",
    defaultExamTargets: ["JEE_ADVANCED"],
    subjects: ["Physics", "Chemistry", "Mathematics"],
    yearCoverage: "2017–2026",
    approxRows: 1056,
    textOnlySafe: true,
    summary: "Structured Paper 1 & 2 Single/Multi-correct, Numerical ranges & Match-List questions (skips diagram rows cleanly).",
  },
  {
    id: "daman1209arora/jeebench",
    title: "JEEBench (JEE Advanced Multi-Subject)",
    license: "MIT",
    attributionRequired: false,
    attributionText: "daman1209arora/jeebench (MIT)",
    defaultExamTargets: ["JEE_ADVANCED"],
    subjects: ["Physics", "Chemistry", "Mathematics"],
    yearCoverage: "2016–2023",
    approxRows: 515,
    textOnlySafe: true,
    summary: "Pure text + LaTeX JEE Advanced questions (Single/Multi-MCQ & Integer) with paper metadata.",
  },
  {
    id: "soughed/jee-main-questions",
    title: "JEE Main Subject Bank (Chem / Math / Phy)",
    license: "CC-BY-4.0",
    attributionRequired: true,
    attributionText: "Source: soughed/jee-main-questions (CC-BY-4.0)",
    defaultExamTargets: ["JEE_MAIN"],
    subjects: ["Physics", "Chemistry", "Mathematics"],
    yearCoverage: "Multi-Year",
    approxRows: 2300,
    textOnlySafe: true,
    summary: "Large multi-subject JEE Main collection with topics & solutions; automatically filters out diagram-dependent & OCR-garbled rows.",
  },
]

export function parseHfDatasetIdentifier(rawInput: string): string | null {
  const trimmed = String(rawInput || "").trim()
  if (!trimmed) return null

  let candidate = trimmed
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed)
      if (!url.hostname.toLowerCase().includes("huggingface.co")) return null
      const parts = url.pathname.split("/").filter(Boolean)
      const dsIdx = parts[0] === "datasets" ? 1 : 0
      if (parts.length < dsIdx + 2) return null
      candidate = `${parts[dsIdx]}/${parts[dsIdx + 1]}`
    } catch {
      return null
    }
  }

  candidate = candidate.replace(/^\/+|\/+$/g, "")
  if (!/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(candidate)) return null
  return candidate
}

