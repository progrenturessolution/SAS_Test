import { NextResponse } from "next/server"

const ALLOWED_DATASETS = new Set([
  "geekyrakshit/indian-entrance-exams-benchmark",
  "geekyrakshit/indian-exam-questions",
  "propar2750/jee-advanced",
])

interface CachedRowFigures {
  urls: string[]
  expiresAt: number
}

const rowFigureCache = new Map<string, CachedRowFigures>()
const ROW_URL_TTL_MS = 60 * 60 * 1000 // 1 hour (HF signed URLs live ~72h; always refresh cleanly well ahead)

function buildRowCacheKey(dataset: string, config: string, split: string, rowIndex: number): string {
  return `${dataset}::${config}::${split}::${rowIndex}`
}

function getHfHeaders(): HeadersInit {
  const token = process.env.HF_TOKEN || process.env.HUGGINGFACE_TOKEN || ""
  return token ? { Authorization: `Bearer ${token}` } : {}
}

function detectImageMimeType(buf: Buffer, headerMime?: string | null): string {
  if (headerMime && headerMime.startsWith("image/")) return headerMime
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg"
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return "image/png"
  }
  if (buf.length >= 4 && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return "image/gif"
  if (buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
    return "image/webp"
  }
  return "image/jpeg"
}

function extractFigureUrlsFromRow(row: Record<string, unknown>): string[] {
  const urls: string[] = []
  const candidates = [row.figures, row.images, row.question_images]
  for (const list of candidates) {
    if (!Array.isArray(list)) continue
    for (const entry of list) {
      if (typeof entry === "string" && /^https?:\/\//i.test(entry)) {
        urls.push(entry)
      } else if (entry && typeof entry === "object" && typeof (entry as any).src === "string") {
        urls.push(String((entry as any).src))
      }
    }
    if (urls.length > 0) break
  }
  return urls
}

async function resolveSignedFigureUrl(
  dataset: string,
  config: string,
  split: string,
  rowIndex: number,
  figIndex: number
): Promise<string | null> {
  const now = Date.now()
  const key = buildRowCacheKey(dataset, config, split, rowIndex)
  const cached = rowFigureCache.get(key)
  if (cached && cached.expiresAt > now) {
    return cached.urls[figIndex] || null
  }

  // Batch-fetch 100 rows aligned to page boundary so loading an entire exam paper needs <=2 HF JSON calls
  const batchOffset = Math.floor(rowIndex / 100) * 100
  const apiUrl = `https://datasets-server.huggingface.co/rows?dataset=${encodeURIComponent(
    dataset
  )}&config=${encodeURIComponent(config)}&split=${encodeURIComponent(split)}&offset=${batchOffset}&length=100`

  const res = await fetch(apiUrl, {
    headers: getHfHeaders(),
    signal: AbortSignal.timeout(15_000),
  })
  if (!res.ok) return null

  const json = await res.json().catch(() => null)
  const rows = Array.isArray(json?.rows) ? json.rows : []
  if (rowFigureCache.size > 4000) rowFigureCache.clear()

  for (let i = 0; i < rows.length; i++) {
    const rObj = rows[i]
    const actualIdx = typeof rObj?.row_idx === "number" ? rObj.row_idx : batchOffset + i
    const rowData = (rObj?.row && typeof rObj.row === "object" ? rObj.row : {}) as Record<string, unknown>
    const urls = extractFigureUrlsFromRow(rowData)
    rowFigureCache.set(buildRowCacheKey(dataset, config, split, actualIdx), {
      urls,
      expiresAt: now + ROW_URL_TTL_MS,
    })
  }

  return rowFigureCache.get(key)?.urls[figIndex] || null
}

// GET /api/question-bank/hf-figure?dataset=...&config=...&split=...&row=0&fig=0
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const dataset = String(searchParams.get("dataset") || "").trim()
    const config = String(searchParams.get("config") || "default").trim()
    const split = String(searchParams.get("split") || "validation").trim()
    const rowIndex = Number.parseInt(String(searchParams.get("row") || "0"), 10)
    const figIndex = Number.parseInt(String(searchParams.get("fig") || "0"), 10)

    if (!ALLOWED_DATASETS.has(dataset)) {
      return NextResponse.json({ error: "Unsupported dataset" }, { status: 400 })
    }
    if (!config || !split || !Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex > 20000) {
      return NextResponse.json({ error: "Invalid figure parameters" }, { status: 400 })
    }
    if (!Number.isInteger(figIndex) || figIndex < 0 || figIndex > 20) {
      return NextResponse.json({ error: "Invalid figure index" }, { status: 400 })
    }

    const signedUrl = await resolveSignedFigureUrl(dataset, config, split, rowIndex, figIndex)
    if (!signedUrl) {
      return NextResponse.json({ error: "Figure not found" }, { status: 404 })
    }

    let imgRes = await fetch(signedUrl, { signal: AbortSignal.timeout(15_000) })
    if (imgRes.status === 403 || imgRes.status === 401) {
      // Clear cached entry if signed URL expired early, then re-resolve once
      rowFigureCache.delete(buildRowCacheKey(dataset, config, split, rowIndex))
      const refreshedUrl = await resolveSignedFigureUrl(dataset, config, split, rowIndex, figIndex)
      if (refreshedUrl) {
        imgRes = await fetch(refreshedUrl, { signal: AbortSignal.timeout(15_000) })
      }
    }

    if (!imgRes.ok) {
      return NextResponse.json({ error: "Failed to load figure asset" }, { status: 502 })
    }

    const bytes = Buffer.from(await imgRes.arrayBuffer())
    const contentType = detectImageMimeType(bytes, imgRes.headers.get("content-type"))

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      },
    })
  } catch (err) {
    console.error("[HF Figure Proxy] Error:", err)
    return NextResponse.json({ error: "Unable to load figure" }, { status: 500 })
  }
}

