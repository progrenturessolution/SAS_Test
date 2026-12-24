import { NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { HF_DATASET_PRESETS, parseHfDatasetIdentifier } from "@/lib/huggingFacePresets"
import {
  fetchHfDatasetSplits,
  fetchHfRowsBatch,
  mapHfRowToBankItem,
} from "@/lib/huggingFaceImporter"
import { normalizeExamTargetsList, type NormalizedBankQuestionInput } from "@/lib/questionBank"
import { insertNormalizedBankItems } from "@/lib/questionBankService"

async function assertSuperAdmin(req: Request) {
  const session = await getSession(req)
  const isSuperAdmin = Boolean(session && !session.instituteId && (session.role === "super_admin" || session.role === "admin"))
  if (!session) {
    return { ok: false as const, status: 401, error: "Unauthorized" }
  }
  if (!isSuperAdmin) {
    return { ok: false as const, status: 403, error: "Only Super Admin can sync Hugging Face Question Bank datasets." }
  }
  return { ok: true as const, session }
}

export async function GET(req: Request) {
  const auth = await assertSuperAdmin(req)
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status })
  }

  return NextResponse.json({
    success: true,
    hasEnvToken: Boolean(process.env.HF_TOKEN),
    presets: HF_DATASET_PRESETS,
  })
}

export async function POST(req: Request) {
  try {
    const auth = await assertSuperAdmin(req)
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const body = await req.json()
    const action = String(body?.action || "sync_batch")
    const dataset = parseHfDatasetIdentifier(String(body?.dataset || ""))
    if (!dataset) {
      return NextResponse.json(
        { error: "Provide a valid Hugging Face dataset ID (e.g. PhysicsWallahAI/JEE-Main-2025-Math) or dataset URL." },
        { status: 400 }
      )
    }

    const hfToken = typeof body?.hfToken === "string" ? body.hfToken.trim() : undefined
    const presetMeta = HF_DATASET_PRESETS.find((p) => p.id.toLowerCase() === dataset.toLowerCase())
    const examTargets = normalizeExamTargetsList(
      body?.examTargets || presetMeta?.defaultExamTargets || ["JEE_MAIN"]
    )
    const skipImageQuestions = body?.skipImageQuestions !== false
    const defaultSubject = typeof body?.defaultSubject === "string" ? body.defaultSubject : "AUTO"
    const rawYear = Number(body?.defaultPyqYear || 0)
    const defaultPyqYear = rawYear >= 1999 && rawYear <= 2026 ? Math.round(rawYear) : null
    const isPYQ = body?.isPYQ !== false

    if (action === "inspect") {
      const { splits } = await fetchHfDatasetSplits(dataset, hfToken)

      const enrichedSplits: Array<{
        config: string
        split: string
        numRowsTotal: number
        unavailableError?: string
      }> = []

      let sampleQuestions: NormalizedBankQuestionInput[] = []

      for (const sp of splits.slice(0, 8)) {
        try {
          const batch = await fetchHfRowsBatch({
            dataset,
            config: sp.config,
            split: sp.split,
            offset: 0,
            length: sampleQuestions.length < 4 ? 6 : 1,
            hfToken,
          })
          enrichedSplits.push({
            config: sp.config,
            split: sp.split,
            numRowsTotal: batch.numRowsTotal,
          })
          if (sampleQuestions.length < 4) {
            for (const row of batch.rows) {
              const mapped = mapHfRowToBankItem(row, {
                dataset,
                config: sp.config,
                split: sp.split,
                examTargets,
                defaultSubject,
                defaultPyqYear,
                isPYQ,
                skipImageQuestions,
              })
              if (mapped.item) {
                sampleQuestions.push(mapped.item)
                if (sampleQuestions.length >= 4) break
              }
            }
          }
        } catch (spErr: any) {
          enrichedSplits.push({
            config: sp.config,
            split: sp.split,
            numRowsTotal: 0,
            unavailableError: spErr?.message || "Split unavailable",
          })
        }
      }

      const readableSplits = enrichedSplits.filter((s) => s.numRowsTotal > 0)
      const totalRows = readableSplits.reduce((sum, s) => sum + s.numRowsTotal, 0)

      return NextResponse.json({
        success: true,
        dataset,
        preset: presetMeta || null,
        splits: enrichedSplits,
        totalRows,
        sampleQuestions,
        hasEnvToken: Boolean(process.env.HF_TOKEN),
      })
    }

    if (action === "sync_batch") {
      const config = String(body?.config || "default").trim()
      const split = String(body?.split || "train").trim()
      const offset = Math.max(0, Math.round(Number(body?.offset || 0)))
      const length = Math.min(100, Math.max(1, Math.round(Number(body?.length || 100))))

      const batch = await fetchHfRowsBatch({
        dataset,
        config,
        split,
        offset,
        length,
        hfToken,
      })

      const validItems: NormalizedBankQuestionInput[] = []
      let skippedImages = 0
      let skippedInvalid = 0

      for (const row of batch.rows) {
        const res = mapHfRowToBankItem(row, {
          dataset,
          config,
          split,
          examTargets,
          defaultSubject,
          defaultPyqYear,
          isPYQ,
          skipImageQuestions,
        })
        if (res.item) {
          validItems.push(res.item)
        } else if (res.skippedReason === "image") {
          skippedImages += 1
        } else {
          skippedInvalid += 1
        }
      }

      const saveRes = await insertNormalizedBankItems({
        items: validItems,
        uploadedBy: String(auth.session.id || auth.session.email || "super_admin"),
      })

      const nextOffset = offset + batch.rows.length
      const hasMore = batch.rows.length > 0 && nextOffset < batch.numRowsTotal

      return NextResponse.json({
        success: true,
        dataset,
        config,
        split,
        fetchedCount: batch.rows.length,
        validCount: validItems.length,
        insertedCount: saveRes.insertedCount,
        skippedDuplicates: saveRes.skippedDuplicates,
        skippedImages,
        skippedInvalid,
        numRowsTotal: batch.numRowsTotal,
        nextOffset,
        hasMore,
      })
    }

    return NextResponse.json({ error: `Unsupported action "${action}"` }, { status: 400 })
  } catch (err: any) {
    console.error("[QuestionBank][HuggingFace] Error:", err)
    return NextResponse.json(
      { error: err?.message || "Failed to sync Hugging Face dataset" },
      { status: 500 }
    )
  }
}

