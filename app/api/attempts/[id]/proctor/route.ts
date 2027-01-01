import { NextResponse } from "next/server"
import connectDB from "@/lib/mongodb"
import Attempt from "@/models/Attempt"
import Exam from "@/models/Exam"
import { formatWarningAutoSubmitReason } from "@/lib/antiScreenshot"

// POST /api/attempts/[id]/proctor - log a proctoring event
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await connectDB()
    const { id } = await params
    const body = await req.json()
    const eventType = body?.event?.type || body?.type
    const eventDetails = body?.event?.details ?? body?.details
    const incrementWarning = body?.incrementWarning !== false

    if (!eventType || typeof eventType !== "string") {
      return NextResponse.json({ error: "Missing proctoring event type" }, { status: 400 })
    }

    const cleanDetails = typeof eventDetails === "string" ? eventDetails : ""
    const update: Record<string, unknown> = {
      $push: {
        "proctoring.events": {
          type: eventType,
          details: cleanDetails,
          timestamp: new Date(),
        },
      },
    }
    if (incrementWarning) {
      update.$inc = { "proctoring.warnings": 1 }
    }

    const attempt = await Attempt.findByIdAndUpdate(
      id,
      update,
      { returnDocument: "after" }
    )

    if (!attempt) return NextResponse.json({ error: "Not found" }, { status: 404 })

    const exam = (await Exam.findById(attempt.examId)
      .select("settings.proctoring proctoring")
      .lean()) as any
    const maxWarnings = Math.min(
      50,
      Math.max(
        1,
        Math.round(
          Number(exam?.settings?.proctoring?.maxWarnings ?? exam?.proctoring?.maxWarnings ?? 3)
        )
      )
    )

    const currentWarnings = Number(attempt.proctoring?.warnings || 0)
    const shouldAutoSubmit = incrementWarning && currentWarnings >= maxWarnings
    let autoSubmitReason = attempt.proctoring?.autoSubmitReason || ""

    if (shouldAutoSubmit && !autoSubmitReason) {
      autoSubmitReason = formatWarningAutoSubmitReason(
        eventType,
        currentWarnings,
        maxWarnings,
        cleanDetails
      )
      await Attempt.findByIdAndUpdate(id, {
        $set: {
          "proctoring.autoSubmitted": true,
          "proctoring.autoSubmitReason": autoSubmitReason,
        },
      })
    }

    return NextResponse.json({
      warnings: currentWarnings,
      maxWarnings,
      shouldAutoSubmit,
      autoSubmitReason: autoSubmitReason || undefined,
    })
  } catch (error) {
    console.error("[v0] Proctor event error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
