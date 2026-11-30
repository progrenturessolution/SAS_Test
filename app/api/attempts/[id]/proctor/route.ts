import { NextResponse } from "next/server"
import connectDB from "@/lib/mongodb"
import Attempt from "@/models/Attempt"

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

    const update: Record<string, unknown> = {
      $push: {
        "proctoring.events": {
          type: eventType,
          details: typeof eventDetails === "string" ? eventDetails : "",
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

    return NextResponse.json({
      warnings: attempt.proctoring.warnings,
      shouldAutoSubmit: false, // checked client-side against maxWarnings
    })
  } catch (error) {
    console.error("[v0] Proctor event error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
