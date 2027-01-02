import { NextResponse } from "next/server"
import connectDB from "@/lib/mongodb"
import Attempt from "@/models/Attempt"
import Exam from "@/models/Exam"
import { formatWarningAutoSubmitReason, shouldCountProctoringStrike } from "@/lib/antiScreenshot"

// POST /api/attempts/[id]/proctor - log a proctoring event
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await connectDB()
    const { id } = await params
    const body = await req.json()
    const eventType = body?.event?.type || body?.type
    const eventDetails = body?.event?.details ?? body?.details
    const requestedIncrement = body?.incrementWarning !== false

    if (!eventType || typeof eventType !== "string") {
      return NextResponse.json({ error: "Missing proctoring event type" }, { status: 400 })
    }

    const cleanDetails = typeof eventDetails === "string" ? eventDetails : ""
    const nowMs = Date.now()

    // Server-side defense-in-depth against concurrent double-strike bursts (e.g. screenshot-attempt + blur)
    let effectiveIncrement = requestedIncrement
    if (requestedIncrement) {
      const existing = (await Attempt.findById(id)
        .select("proctoring.events")
        .lean()) as any
      if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 })
      const events: any[] = Array.isArray(existing?.proctoring?.events) ? existing.proctoring.events : []
      let lastPunitiveAtMs = 0
      let lastScreenshotAtMs = 0
      for (let i = events.length - 1; i >= Math.max(0, events.length - 10); i--) {
        const ev = events[i]
        const ts = ev?.timestamp ? new Date(ev.timestamp).getTime() : 0
        if (!ts || Number.isNaN(ts)) continue
        const isMobilePause = String(ev?.details || "").includes("paused exam view")
        if (!lastPunitiveAtMs && !isMobilePause) lastPunitiveAtMs = ts
        if (!lastScreenshotAtMs && ev?.type === "screenshot-attempt") lastScreenshotAtMs = ts
      }
      effectiveIncrement = shouldCountProctoringStrike({
        type: eventType,
        nowMs,
        lastPunitiveAtMs,
        lastScreenshotAtMs,
        globalCooldownMs: 2000,
        postScreenshotFocusSuppressMs: 4500,
      })
    }

    const update: Record<string, unknown> = {
      $push: {
        "proctoring.events": {
          type: eventType,
          details: cleanDetails,
          timestamp: new Date(nowMs),
        },
      },
    }
    if (effectiveIncrement) {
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
    const shouldAutoSubmit = effectiveIncrement && currentWarnings >= maxWarnings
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
