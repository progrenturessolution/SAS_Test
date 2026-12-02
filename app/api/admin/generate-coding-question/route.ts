import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { assertTeamFeaturePermission } from "@/lib/teamAuth"
import { canManageExamsSession, isTeamMemberSession } from "@/lib/tenantScope"
import { robustJsonParse } from "@/lib/jsonRepair"
import { generateContentWithKeyRotation, getGeminiApiKeys } from "@/lib/gemini"
import {
  STUDIO_LANGUAGES,
  cleanCodingProblemText,
  cleanConstraintItem,
  normalizeCodingLangKey,
  normalizeTemplateMap,
} from "@/lib/codingProblem"

function buildLangSignatureGuidance(langKeys: string[]): string {
  const hints: Record<string, string> = {
    python: `"python": string — class Solution with def solve(self, <exact_problem_params>): and pass / minimal body`,
    java: `"java": string — public class Solution with public <ExactReturnType> solve(<ExactTypedParams>)`,
    javascript: `"javascript": string — class Solution { solve(<exact_problem_params>) { ... } }`,
    cpp: `"cpp": string — include headers, using namespace std;, class Solution { public: <ExactReturnType> solve(<ExactTypedParams>) { ... } };`,
    go: `"go": string — package main, type Solution struct{}, func (s *Solution) Solve(<exactTypedParams>) <ExactReturnType> { ... }`,
    rust: `"rust": string — struct Solution; impl Solution { pub fn solve(<exactTypedParams>) -> <ExactReturnType> { ... } }`,
  }
  return langKeys
    .map((k) => hints[k])
    .filter(Boolean)
    .join("\n    ")
}

export async function POST(req: Request) {
  try {
    const session = await getSession(req)
    const canGenerateCoding =
      session &&
      (["super_admin", "admin", "institute", "coaching_institute", "department", "team_member"].includes(session.role) ||
        Boolean(session.instituteId)) &&
      (isTeamMemberSession(session) || canManageExamsSession(session))
    if (!canGenerateCoding) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
    const teamCheck = await assertTeamFeaturePermission(session, "any_exam")
    if (!teamCheck.ok) {
      return NextResponse.json({ error: teamCheck.error }, { status: teamCheck.status })
    }

    const body = await req.json()
    const {
      prompt,
      mode = "full",
      languages = [...STUDIO_LANGUAGES],
      testCases: existingTestCases = [],
      constraints: existingConstraints = [],
    } = body || {}

    const rawPrompt = String(prompt || "").trim()
    if (!rawPrompt) {
      return NextResponse.json({ error: "Problem description or title is required" }, { status: 400 })
    }

    const keys = getGeminiApiKeys()
    if (keys.length === 0) {
      return NextResponse.json({ error: "No Gemini API keys configured in .env" }, { status: 500 })
    }

    const requestedLangNames =
      Array.isArray(languages) && languages.length > 0
        ? Array.from(new Set([...languages.map(String), ...STUDIO_LANGUAGES]))
        : [...STUDIO_LANGUAGES]

    const langKeys = Array.from(new Set(requestedLangNames.map(normalizeCodingLangKey)))
    const templateSchemaLines = buildLangSignatureGuidance(langKeys)

    if (mode === "templates_only") {
      const sampleCasesPreview = Array.isArray(existingTestCases)
        ? existingTestCases
            .slice(0, 3)
            .map((tc: any, idx: number) => `Case ${idx + 1}: input=${JSON.stringify(tc?.input || "")}, expectedOutput=${JSON.stringify(tc?.expectedOutput || "")}`)
            .join("\n")
        : ""
      const constraintsPreview = Array.isArray(existingConstraints) && existingConstraints.length > 0
        ? `Constraints: ${existingConstraints.join("; ")}`
        : ""

      const templatesInstruction = `
You are an expert LeetCode platform compiler & starter-code designer.
Analyze the coding Problem Statement (and optional Test Cases / Constraints) below and generate EXACT language starter templates ("codeTemplates") and Judge0 stdin/stdout driver wrappers ("driverCode") strictly tailored to THIS specific problem.

Return ONLY valid raw JSON (no markdown code fences) with this structure:
{
  "codeTemplates": {
    ${templateSchemaLines}
  },
  "driverCode": {
    "cpp": string (complete C++ main() reading stdin lines matching input format, calling Solution.solve(...), printing clean output),
    "go": string (valid Go imports + main() calling sol.Solve(...), printing clean output — NO duplicate package main unless cleanly structured),
    "rust": string (complete Rust fn main() reading stdin lines, calling Solution::solve(...), printing clean output)
  }
}

Strict Rules:
1. Inspect the problem carefully and infer exact parameter names, parameter count, parameter types, and return type. NEVER return unrelated Two Sum (nums, target) / [0, 1] boilerplate unless the problem actually is Two Sum!
2. Every language template MUST define class Solution with method named "solve" ("Solve" in Go).
3. Keep each starter method body empty / minimal placeholder comment only (do NOT leak the full algorithm solution).
4. Keep Java parameter types cleanly Judge0-compatible where possible (e.g. int, long, double, boolean, String, int[], long[], double[], String[], int[][], char[]).
5. Match stdin line order with Test Cases so "Test Run" compiles cleanly in Judge0.`

      let responseText = ""
      try {
        const result = await generateContentWithKeyRotation({
          payload: {
            contents: [
              {
                parts: [
                  {
                    text: `${templatesInstruction}\n\nProblem Statement:\n${rawPrompt}\n${sampleCasesPreview ? `\nSample Test Cases:\n${sampleCasesPreview}` : ""}\n${constraintsPreview}`,
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.15,
              responseMimeType: "application/json",
            },
          },
          timeoutMs: 25000,
        })
        responseText = result.text
      } catch (aiErr: any) {
        console.error("[GenerateCodingTemplates] Gemini error:", aiErr)
        return NextResponse.json({ error: aiErr?.message || "Failed to generate starter templates" }, { status: 502 })
      }

      if (!responseText) {
        return NextResponse.json({ error: "Empty response received from Gemini AI" }, { status: 502 })
      }

      const parsed: any = robustJsonParse(responseText) || {}
      return NextResponse.json({
        success: true,
        data: {
          codeTemplates: normalizeTemplateMap(parsed.codeTemplates),
          driverCode: normalizeTemplateMap(parsed.driverCode),
        },
      })
    }

    const systemInstruction = `
You are an expert programming exam problem designer creating authentic LeetCode-quality coding questions.
Given a user request or problem title, generate a complete coding problem.
Return ONLY valid raw JSON (no markdown fences, no extra text outside JSON).
JSON schema:
{
  "title": string (concise clean problem title without markdown # symbols),
  "difficulty": "easy" | "medium" | "hard",
  "questionText": string (clean LeetCode problem description paragraphs ONLY — DO NOT use #, ##, or ### headings, and DO NOT repeat Examples or Constraints inside questionText because testCases and constraints are separate fields),
  "constraints": string[] (clean expressions like "2 <= nums.length <= 10^4" without bullet prefixes),
  "codeTemplates": {
    ${templateSchemaLines}
  },
  "driverCode": {
    "cpp": string (complete C++ main() reading stdin lines matching testCases.input, calling Solution.solve(...), printing stdout matching testCases.expectedOutput),
    "go": string (valid Go imports + main() calling sol.Solve(...), printing stdout matching testCases.expectedOutput),
    "rust": string (complete Rust fn main() reading stdin lines, calling Solution::solve(...), printing stdout matching testCases.expectedOutput)
  },
  "testCases": [
    { "input": string, "expectedOutput": string, "hidden": boolean }
  ]
}

Critical Rules:
1. Format "questionText" cleanly like LeetCode: concise clear narrative explaining the goal, inputs, and return value. Use backticks like \`nums\` or \`target\` sparingly only for parameter/value names. NEVER include "##", "###", "####", "**Example", or "**Constraints" inside "questionText".
2. Provide accurate "codeTemplates" for ALL these keys: ${langKeys.join(", ")}.
3. Every starter template MUST match THIS specific problem's exact parameter names, types, and return type — NEVER generic Two Sum (nums, target) unless the problem asks for Two Sum! Keep only empty/minimal placeholder stubs (do NOT solve the problem in starter code).
4. Each template MUST use class named Solution and method named "solve" ("Solve" in Go).
5. In testCases, place each argument on its own line inside "input" (e.g. "[1,2,3]\\n4" or "\\"racecar\\""), provide at least 2 visible (hidden: false) and 2 hidden (hidden: true) test cases, and keep "expectedOutput" clean (e.g. "true", "false", "[0,1]", "5").
6. In Java, prefer standard types (int, long, double, boolean, String, int[], long[], double[], String[], int[][], char[]).`

    let responseText = ""
    try {
      const result = await generateContentWithKeyRotation({
        payload: {
          contents: [
            {
              parts: [{ text: `${systemInstruction}\n\nProblem Request: ${rawPrompt}` }],
            },
          ],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: "application/json",
          },
        },
        timeoutMs: 30000,
      })
      responseText = result.text
    } catch (aiErr: any) {
      console.error("[GenerateCodingQuestion] Gemini pool error:", aiErr)
      return NextResponse.json({ error: aiErr?.message || "Failed to generate from Gemini AI" }, { status: 502 })
    }

    if (!responseText) {
      return NextResponse.json({ error: "Empty response received from Gemini AI" }, { status: 502 })
    }

    const parsed: any = robustJsonParse(responseText) || {}
    const cleanedTitle = String(parsed.title || "").replace(/^#{1,6}\s+/, "").trim()
    const cleanedConstraints = Array.isArray(parsed.constraints)
      ? parsed.constraints.map(cleanConstraintItem).filter(Boolean)
      : []
    const cleanedTestCases = Array.isArray(parsed.testCases)
      ? parsed.testCases.map((tc: any) => ({
          input: String(tc?.input ?? ""),
          expectedOutput: String(tc?.expectedOutput ?? ""),
          hidden: Boolean(tc?.hidden),
        }))
      : []

    let cleanedBody = cleanCodingProblemText(String(parsed.questionText || ""), {
      stripTrailingExamples: cleanedTestCases.length > 0,
      stripTrailingConstraints: cleanedConstraints.length > 0,
      title: cleanedTitle,
    })

    if (cleanedTitle && cleanedBody && !cleanedBody.toLowerCase().startsWith(cleanedTitle.toLowerCase())) {
      cleanedBody = `${cleanedTitle}\n\n${cleanedBody}`
    } else if (cleanedTitle && !cleanedBody) {
      cleanedBody = cleanedTitle
    }

    return NextResponse.json({
      success: true,
      data: {
        title: cleanedTitle,
        difficulty: parsed.difficulty || "medium",
        questionText: cleanedBody,
        constraints: cleanedConstraints,
        codeTemplates: normalizeTemplateMap(parsed.codeTemplates),
        driverCode: normalizeTemplateMap(parsed.driverCode),
        testCases: cleanedTestCases,
      },
    })
  } catch (err: any) {
    console.error("[GenerateCodingQuestion] Error:", err)
    return NextResponse.json({ error: err?.message || "Internal server error" }, { status: 500 })
  }
}
