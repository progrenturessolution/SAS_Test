export const STUDIO_LANGUAGES = ["Python", "Java", "C++", "JavaScript", "Go", "Rust"] as const

export type StudioLanguage = (typeof STUDIO_LANGUAGES)[number]

export const CODING_OUTPUT_LANGUAGES = [
  { value: "python", label: "Python" },
  { value: "cpp", label: "C++" },
  { value: "c", label: "C" },
  { value: "java", label: "Java" },
  { value: "javascript", label: "JavaScript" },
  { value: "typescript", label: "TypeScript" },
  { value: "sql", label: "SQL" },
  { value: "pseudocode", label: "Pseudocode" },
] as const

export type CodingOutputLanguageValue = (typeof CODING_OUTPUT_LANGUAGES)[number]["value"]

export function normalizeCodingOutputLanguage(lang?: string): string {
  const lower = String(lang || "").trim().toLowerCase()
  if (!lower) return "python"
  if (lower === "c++" || lower === "cpp" || lower === "cxx") return "cpp"
  if (lower === "py" || lower === "python3" || lower === "python 3") return "python"
  if (lower === "js" || lower === "node" || lower === "nodejs") return "javascript"
  if (lower === "ts") return "typescript"
  if (lower === "pseudo" || lower === "pseudo-code") return "pseudocode"
  return lower
}

export function getCodingOutputLanguageLabel(lang?: string): string {
  const key = normalizeCodingOutputLanguage(lang)
  return CODING_OUTPUT_LANGUAGES.find((entry) => entry.value === key)?.label || (lang ? lang.trim() : "Python")
}

export const NEUTRAL_STARTER_TEMPLATES: Record<string, string> = {
  python: "class Solution:\n    def solve(self, *args):\n        # Write your solution here\n        pass\n",
  javascript: "class Solution {\n    solve(...args) {\n        // Write your solution here\n    }\n}\n",
  java: "public class Solution {\n    public int solve() {\n        // Write your solution here\n        return 0;\n    }\n}",
  cpp: "#include <iostream>\n#include <vector>\n#include <string>\nusing namespace std;\n\nclass Solution {\npublic:\n    int solve() {\n        // Write your solution here\n        return 0;\n    }\n};",
  go: "package main\n\ntype Solution struct{}\n\nfunc (s *Solution) Solve() int {\n    // Write your solution here\n    return 0\n}",
  rust: "struct Solution;\n\nimpl Solution {\n    pub fn solve() -> i32 {\n        // Write your solution here\n        0\n    }\n}",
}

export const NEUTRAL_DRIVER_TEMPLATES: Record<string, string> = {
  python:
    "if __name__ == '__main__':\n    import sys, json, inspect\n    sol = Solution()\n    lines = [l.strip() for l in sys.stdin if l.strip()]\n    if lines:\n        sig = inspect.signature(sol.solve)\n        params = [p for p in sig.parameters.values() if p.kind in (inspect.Parameter.POSITIONAL_OR_KEYWORD, inspect.Parameter.POSITIONAL_ONLY)]\n        has_varargs = any(p.kind == inspect.Parameter.VAR_POSITIONAL for p in sig.parameters.values())\n        args = []\n        for l in lines:\n            try: args.append(json.loads(l))\n            except Exception: args.append(l)\n        res = sol.solve(*args) if (has_varargs or len(args) == len(params)) else sol.solve(args[0])\n        print(json.dumps(res))",
  javascript:
    "const readline = require('readline');\nconst rl = readline.createInterface({ input: process.stdin });\nconst sol = new Solution();\nconst lines = [];\nrl.on('line', (l) => { if (l.trim()) lines.push(l.trim()); });\nrl.on('close', () => {\n    if (!lines.length) return;\n    const args = lines.map(l => { try { return JSON.parse(l); } catch { return isNaN(Number(l)) ? l : Number(l); } });\n    console.log(JSON.stringify(sol.solve(...args)));\n});",
  java:
    "import java.util.*;\npublic class Main {\n    public static void main(String[] args) {\n        Solution sol = new Solution();\n        System.out.println(sol.solve());\n    }\n}",
  cpp:
    "#include <iostream>\n#include <string>\nint main() {\n    Solution sol;\n    std::cout << sol.solve() << std::endl;\n    return 0;\n}",
  go:
    "package main\nimport \"fmt\"\nfunc main() {\n    sol := Solution{}\n    fmt.Println(sol.Solve())\n}",
  rust:
    "fn main() {\n    println!(\"{}\", Solution::solve());\n}",
}

export function normalizeCodingLangKey(lang: string): string {
  const lower = String(lang || "").trim().toLowerCase()
  if (lower === "c++" || lower === "cpp" || lower === "cxx") return "cpp"
  if (lower === "python" || lower === "python 3" || lower === "python3" || lower === "py") return "python"
  if (lower === "javascript" || lower === "js" || lower === "node" || lower === "nodejs") return "javascript"
  if (lower === "typescript" || lower === "ts") return "typescript"
  if (lower === "java") return "java"
  if (lower === "go" || lower === "golang") return "go"
  if (lower === "rust" || lower === "rs") return "rust"
  return lower || "python"
}

export function normalizeTemplateMap(input?: Record<string, unknown> | null): Record<string, string> {
  const out: Record<string, string> = {}
  if (!input || typeof input !== "object") return out
  for (const [k, v] of Object.entries(input)) {
    if (typeof v === "string" && v.trim()) {
      out[normalizeCodingLangKey(k)] = v.replace(/\r\n/g, "\n").trimEnd()
    }
  }
  return out
}

export function getTemplateForLanguage(
  codeTemplates: Record<string, string> | undefined,
  fallbackSingleTemplate: string | undefined,
  language: string,
  defaults: Record<string, string> = NEUTRAL_STARTER_TEMPLATES
): string {
  const key = normalizeCodingLangKey(language)
  if (codeTemplates && typeof codeTemplates === "object") {
    if (typeof codeTemplates[key] === "string" && codeTemplates[key].trim()) {
      return codeTemplates[key]
    }
    for (const [k, v] of Object.entries(codeTemplates)) {
      if (normalizeCodingLangKey(k) === key && typeof v === "string" && v.trim()) {
        return v
      }
    }
  }
  if (key === "python" && fallbackSingleTemplate && fallbackSingleTemplate.trim()) {
    return fallbackSingleTemplate
  }
  return defaults[key] || fallbackSingleTemplate || ""
}

/**
 * Strips raw Markdown noise (such as `##`, `###`, redundant top labels, and optionally duplicated
 * trailing Examples/Constraints blocks when structured cards already render them) so the stored
 * coding problem statement reads cleanly like LeetCode.
 */
export function cleanCodingProblemText(
  rawText: string,
  options: { stripTrailingExamples?: boolean; stripTrailingConstraints?: boolean; title?: string } = {}
): string {
  const { stripTrailingExamples = false, stripTrailingConstraints = false, title } = options
  if (!rawText || typeof rawText !== "string") return ""

  let lines = rawText.replace(/\r\n/g, "\n").split("\n")

  // Remove trailing duplicated sections if structured examples/constraints are separately supplied
  const cutHeadingPatterns: RegExp[] = []
  if (stripTrailingConstraints) {
    cutHeadingPatterns.push(/^(?:#{1,6}\s*|\*{1,2})?\s*constraints?\s*:?\*{0,2}\s*$/i)
  }
  if (stripTrailingExamples) {
    cutHeadingPatterns.push(/^(?:#{1,6}\s*|\*{1,2})?\s*examples?\s*:?\*{0,2}\s*$/i)
    cutHeadingPatterns.push(/^(?:#{1,6}\s*|\*{1,2})?\s*example\s+1\s*:?\*{0,2}\s*$/i)
    cutHeadingPatterns.push(/^(?:#{1,6}\s*|\*{1,2})?\s*sample\s+(?:input|examples?)\s*:?\*{0,2}\s*$/i)
  }

  if (cutHeadingPatterns.length > 0) {
    const cutIdx = lines.findIndex((line) => {
      const trimmed = line.trim()
      return cutHeadingPatterns.some((re) => re.test(trimmed))
    })
    if (cutIdx > 0) {
      lines = lines.slice(0, cutIdx)
    }
  }

  const cleaned: string[] = []
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]
    const trimmed = line.trim()

    // Skip generic boilerplate headers like "## Problem Statement" or "### Description"
    if (/^#{1,6}\s*(?:problem\s*(?:statement|description)|description)\s*:?\s*$/i.test(trimmed)) {
      continue
    }

    // Strip leading markdown heading hashes (`# Heading` -> `Heading`)
    if (/^#{1,6}\s+/.test(trimmed)) {
      line = trimmed.replace(/^#{1,6}\s+/, "").replace(/\*\*(.+?)\*\*/g, "$1")
    }

    // Avoid duplicating exact title prefix if already provided separately
    if (
      cleaned.length === 0 &&
      title &&
      line.trim().toLowerCase() === title.trim().toLowerCase()
    ) {
      // Keep clean title at top only once
      line = title.trim()
    }

    cleaned.push(line)
  }

  return cleaned
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

export function cleanConstraintItem(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(/^[-*•]\s*/, "")
    .replace(/^`(.+)`$/, "$1")
    .trim()
}

export type LeetCodeBlock =
  | { type: "title"; text: string }
  | { type: "heading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "bullets"; items: string[] }
  | { type: "code"; code: string; lang?: string }
  | { type: "example"; heading?: string; lines: string[] }

/**
 * Parses a raw or cleaned coding problem statement into structured LeetCode blocks
 * without leaking literal `##`, `###`, or unformatted markdown symbols.
 */
export function parseLeetCodeProblemBlocks(rawText: string): LeetCodeBlock[] {
  const normalized = cleanCodingProblemText(rawText)
  if (!normalized) return []

  const lines = normalized.split("\n")
  const blocks: LeetCodeBlock[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      i++
      continue
    }

    // Fenced code block ```...```
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim() || undefined
      i++
      const codeLines: string[] = []
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i])
        i++
      }
      if (i < lines.length && lines[i].trim().startsWith("```")) i++
      blocks.push({ type: "code", code: codeLines.join("\n"), lang })
      continue
    }

    // Standalone short heading (e.g. first line short title or "Follow-up:" / "Notes:")
    const cleanHeadingCandidate = trimmed.replace(/^#{1,6}\s+/, "").replace(/^\*\*(.+)\*\*$/, "$1").trim()
    if (
      blocks.length === 0 &&
      cleanHeadingCandidate.length > 0 &&
      cleanHeadingCandidate.length <= 72 &&
      !/[.!?]$/.test(cleanHeadingCandidate) &&
      i + 1 < lines.length &&
      lines[i + 1].trim() === ""
    ) {
      blocks.push({ type: "title", text: cleanHeadingCandidate })
      i++
      continue
    }

    if (/^(?:Example\s+\d+|Constraints?|Input Format|Output Format|Follow[- ]?up|Note|Notes)\s*:?$/i.test(cleanHeadingCandidate)) {
      if (/^Example\s+\d+/i.test(cleanHeadingCandidate)) {
        const exLines: string[] = []
        i++
        while (
          i < lines.length &&
          lines[i].trim() !== "" &&
          !/^(?:Example\s+\d+|Constraints?|Follow[- ]?up|Note|Notes)\s*:?$/i.test(
            lines[i].trim().replace(/^#{1,6}\s+/, "").replace(/\*\*/g, "")
          )
        ) {
          exLines.push(lines[i].trim().replace(/^[-*]\s*/, ""))
          i++
        }
        if (exLines.length > 0) {
          blocks.push({ type: "example", heading: cleanHeadingCandidate.replace(/:$/, ""), lines: exLines })
        } else {
          blocks.push({ type: "heading", text: cleanHeadingCandidate })
        }
        continue
      }
      blocks.push({ type: "heading", text: cleanHeadingCandidate.replace(/:$/, "") })
      i++
      continue
    }

    // Bullet list items (-, *, •)
    if (/^(?:[-*•]|\d+\.)\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^(?:[-*•]|\d+\.)\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^(?:[-*•]|\d+\.)\s+/, ""))
        i++
      }
      blocks.push({ type: "bullets", items })
      continue
    }

    // Inline Input:/Output:/Explanation: lines without a header
    if (/^(?:\*\*)?(?:Input|Output|Explanation)(?:\*\*)?\s*:/i.test(trimmed)) {
      const exLines: string[] = []
      while (i < lines.length && lines[i].trim() !== "" && /^(?:\*\*)?(?:Input|Output|Explanation)(?:\*\*)?\s*:/i.test(lines[i].trim())) {
        exLines.push(lines[i].trim())
        i++
      }
      blocks.push({ type: "example", lines: exLines })
      continue
    }

    // Normal paragraph (consume consecutive prose lines)
    const paraLines: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !lines[i].trim().startsWith("```") &&
      !/^(?:[-*•]|\d+\.)\s+/.test(lines[i].trim()) &&
      !/^(?:\*\*)?(?:Example\s+\d+|Constraints?|Input|Output|Explanation)(?:\*\*)?\s*:/i.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim().replace(/^#{1,6}\s+/, ""))
      i++
    }
    if (paraLines.length > 0) {
      blocks.push({ type: "paragraph", text: paraLines.join(" ") })
    } else {
      // Defensive advance: ensure unrecognized boundary lines always make forward progress
      blocks.push({ type: "paragraph", text: trimmed })
      i++
    }
  }

  return blocks
}

