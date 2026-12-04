import { NextResponse } from "next/server"
import { executeCodingTests } from "@/lib/codingRunner"

export async function POST(req: Request) {
  try {
    const {
      code, language,
      testCases = [],
      timeLimit = 5,
      memoryLimit = 128,
      visibleOnly = false,
      driverCode = "",
    } = await req.json()

    if (!code || !language) {
      return NextResponse.json({ error: "code and language are required" }, { status: 400 })
    }

    if (!Array.isArray(testCases) || testCases.length === 0) {
      return NextResponse.json({ error: "No test cases provided" }, { status: 400 })
    }

    const results = await executeCodingTests({
      code,
      language,
      testCases,
      timeLimit,
      memoryLimit,
      visibleOnly,
      driverCode,
    })

    const totalPassed = results.filter((r) => r.passed).length
    const totalCases = results.length
    const allPassed = totalPassed === totalCases

    return NextResponse.json({ results, totalPassed, totalCases, allPassed })
  } catch (err) {
    console.error("[CodeTest] Error:", err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Code execution failed" },
      { status: 502 }
    )
  }
}
