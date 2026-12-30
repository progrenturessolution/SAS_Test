"use client"

import {
  buildSmartPdfExtractionWindows,
  cleanDiagramPixelsAndGetTrim,
  isBoilerplateOrProseLine,
  refineDiagramBox,
  type NormalizedBox,
  type PdfEmbeddedImageBox,
  type PdfTextLineBox,
} from "@/lib/pdfDiagramUtils"
import {
  detectSubjectHeadingFromLine,
  extractPaperMetaFromText,
  mergeExtractedBankQuestions,
  parseAnswerKeyDetailsFromText,
  type MergeableBankQuestion,
} from "@/lib/questionBankClientUtils"

export interface ExtractedPreviewQuestion extends MergeableBankQuestion {
  examTargets: string[]
  topic?: string
  isPYQ: boolean
  pyqYear: number | null
  pyqReference: string
  type: string
  difficulty: "easy" | "medium" | "hard"
  diagramPageIndex?: number
  diagramBox?: [number, number, number, number]
  optionImages?: string[]
  optionDiagramPageIndex?: number
  optionDiagramBoxes?: Array<[number, number, number, number] | null>
  explanation: string
  marks: number
  negativeMark: number
  alreadyExists?: boolean
}

export interface PdfExtractProgress {
  phase: "reading" | "answer_key" | "extracting" | "merging"
  completed: number
  total: number
  message: string
}

export interface PdfClientExtractOptions {
  file: File
  uploadScope: "subject_wise" | "full_set"
  examTargets: string[]
  subject: string
  classLevel?: string
  chapter?: string
  lockChapter?: boolean
  isPYQ: boolean
  pyqYear?: number | null
  pyqReference?: string
  difficulty: "easy" | "medium" | "hard"
  parseEndpoint?: string
  onProgress?: (progress: PdfExtractProgress) => void
}

export interface PdfClientExtractResult {
  questions: ExtractedPreviewQuestion[]
  duplicateCount: number
  detectedMeta: ReturnType<typeof extractPaperMetaFromText>
  answerKeyCount: number
  extractionMethod: string
  failedBatchCount: number
  lastError?: string
  recoveredCount?: number
  missingQuestionNumbers?: number[]
}

interface TextItemLike {
  str?: string
  transform?: number[]
}

async function extractPageTextGroupedByLines(page: any): Promise<string> {
  const content = await page.getTextContent()
  const items = (Array.isArray(content?.items) ? content.items : []) as TextItemLike[]
  if (items.length === 0) return ""

  const rows: Array<{ y: number; chunks: Array<{ x: number; text: string }> }> = []

  for (const item of items) {
    const str = String(item?.str || "").replace(/\s+/g, " ").trim()
    if (!str) continue
    const x = Number(item?.transform?.[4] ?? 0)
    const y = Number(item?.transform?.[5] ?? 0)

    let targetRow = rows.find((r) => Math.abs(r.y - y) <= 4.5)
    if (!targetRow) {
      targetRow = { y, chunks: [] }
      rows.push(targetRow)
    }
    targetRow.chunks.push({ x, text: str })
  }

  rows.sort((a, b) => b.y - a.y)
  return rows
    .map((r) =>
      r.chunks
        .sort((a, b) => a.x - b.x)
        .map((c) => c.text)
        .join(" ")
        .trim()
    )
    .filter(Boolean)
    .join("\n")
}

function hasMultipleMcqOptions(text: string): boolean {
  const matches = text.match(/(?:^|\s)\(([A-Da-d])\)\s+\S/gm) || []
  if (matches.length < 2) return false
  const letters = new Set(matches.map((m) => m.replace(/[^A-Da-d]/g, "").toUpperCase()))
  return letters.size >= 2
}

function isLikelyPromoOrCoverPage(
  pageNum: number,
  numPages: number,
  text: string,
  isScannedPdf = false
): boolean {
  if (numPages < 3 || isScannedPdf) return false
  const trimmed = text.trim()
  if (!trimmed) return false
  const hasOptions = hasMultipleMcqOptions(trimmed)
  const numberedStems = trimmed.match(/^\s*(?:Q(?:uestion)?\.?\s*)?\d{1,3}\s*[.)]\s+\S+/gm) || []
  const hasAnswerKeyWord = /\banswer\s*key\b/i.test(trimmed)

  if (hasAnswerKeyWord || hasOptions) return false

  const isPromoText =
    /keep\s+practising\s+on|download\s+the\s+examgoal|google\s+play|app\s+store|scan\s+the\s+qr\s+code\s+to\s+open\s+online|thank\s+you\s+for\s+downloading/i.test(
      trimmed
    )

  if (pageNum === 1 && trimmed.length >= 20 && numberedStems.length === 0) return true
  if (isPromoText && numberedStems.length <= 1) return true
  if (pageNum === numPages && trimmed.length >= 20 && numberedStems.length === 0 && !hasOptions) return true
  return false
}

function isLikelyAnswerKeyPage(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed) return false
  const hasOptions = hasMultipleMcqOptions(trimmed)
  if (hasOptions) return false
  const { answerKeyMap } = parseAnswerKeyDetailsFromText(trimmed)
  if (Object.keys(answerKeyMap).length >= 6) return true
  return /\banswer\s*key\b/i.test(trimmed) && !hasOptions
}

function isLikelyContinuationAnswerKeyPage(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed) return false
  if (hasMultipleMcqOptions(trimmed)) return false
  const { answerKeyMap } = parseAnswerKeyDetailsFromText(`Answer Key\n${trimmed}`)
  return Object.keys(answerKeyMap).length >= 1
}

function mulPdfMatrix(m1: number[], m2: number[]): number[] {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ]
}

function applyPdfMatrix(m: number[], x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
}

function extractTextLineBoxesFromItems(items: any[], viewport: any): PdfTextLineBox[] {
  if (!Array.isArray(items) || !viewport?.width || !viewport?.height) return []
  const chunks: Array<{ yc: number; ymin: number; xmin: number; ymax: number; xmax: number; text: string }> = []

  for (const item of items) {
    const str = String(item?.str || "").replace(/\s+/g, " ").trim()
    if (!str || !Array.isArray(item?.transform) || item.transform.length < 6) continue

    const tr = item.transform as number[]
    const scaleMag = Math.hypot(tr[0], tr[3])
    const skewMag = Math.hypot(tr[1], tr[2])
    // Skip diagonal/rotated watermarks rendered across the middle of the page
    if (scaleMag > 0 && skewMag > scaleMag * 0.25) continue

    const tx = Number(tr[4])
    const ty = Number(tr[5])
    const h = Number(item.height) || Math.hypot(tr[2], tr[3]) || 10
    const w = Math.max(2, Number(item.width) || 4)

    const [vx1, vy1] = viewport.convertToViewportPoint(tx, ty - h * 0.28)
    const [vx2, vy2] = viewport.convertToViewportPoint(tx + w, ty + h * 0.88)

    const ymin = Math.max(0, Math.min(1000, (Math.min(vy1, vy2) / viewport.height) * 1000))
    const ymax = Math.max(0, Math.min(1000, (Math.max(vy1, vy2) / viewport.height) * 1000))
    const xmin = Math.max(0, Math.min(1000, (Math.min(vx1, vx2) / viewport.width) * 1000))
    const xmax = Math.max(0, Math.min(1000, (Math.max(vx1, vx2) / viewport.width) * 1000))
    if (ymax <= ymin || xmax <= xmin) continue

    chunks.push({
      yc: (ymin + ymax) / 2,
      ymin,
      xmin,
      ymax,
      xmax,
      text: str,
    })
  }

  const lines: Array<{ yc: number; ymin: number; xmin: number; ymax: number; xmax: number; parts: Array<{ x: number; text: string }> }> = []
  for (const ch of chunks) {
    let target = lines.find((l) => Math.abs(l.yc - ch.yc) <= 7)
    if (!target) {
      target = { yc: ch.yc, ymin: ch.ymin, xmin: ch.xmin, ymax: ch.ymax, xmax: ch.xmax, parts: [] }
      lines.push(target)
    } else {
      target.ymin = Math.min(target.ymin, ch.ymin)
      target.xmin = Math.min(target.xmin, ch.xmin)
      target.ymax = Math.max(target.ymax, ch.ymax)
      target.xmax = Math.max(target.xmax, ch.xmax)
    }
    target.parts.push({ x: ch.xmin, text: ch.text })
  }

  return lines
    .map((l) => {
      const text = l.parts
        .sort((a, b) => a.x - b.x)
        .map((p) => p.text)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim()
      return {
        text,
        ymin: l.ymin,
        xmin: l.xmin,
        ymax: l.ymax,
        xmax: l.xmax,
        isProseOrBoilerplate: isBoilerplateOrProseLine(text, l.xmax - l.xmin),
      }
    })
    .filter((l) => Boolean(l.text))
}

function extractEmbeddedImageBoxes(ops: any, viewport: any, OPS: any): PdfEmbeddedImageBox[] {
  if (!ops?.fnArray || !ops?.argsArray || !viewport?.transform || !viewport?.width || !viewport?.height || !OPS) {
    return []
  }

  let ctm: number[] = [...(viewport.transform as number[])]
  const stack: number[][] = []
  const boxes: PdfEmbeddedImageBox[] = []

  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i]
    const args = ops.argsArray[i]

    if (fn === OPS.save) {
      stack.push([...ctm])
    } else if (fn === OPS.restore) {
      if (stack.length > 0) ctm = stack.pop()!
    } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
      ctm = mulPdfMatrix(ctm, args)
    } else if (fn === OPS.paintFormXObjectBegin) {
      stack.push([...ctm])
      if (Array.isArray(args?.[0]) && args[0].length >= 6) {
        ctm = mulPdfMatrix(ctm, args[0])
      }
    } else if (fn === OPS.paintFormXObjectEnd) {
      if (stack.length > 0) ctm = stack.pop()!
    } else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject) {
      const corners = [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ].map(([x, y]) => applyPdfMatrix(ctm, x, y))

      const xs = corners.map((c) => c[0])
      const ys = corners.map((c) => c[1])
      const ymin = Math.max(0, Math.min(1000, (Math.min(...ys) / viewport.height) * 1000))
      const xmin = Math.max(0, Math.min(1000, (Math.min(...xs) / viewport.width) * 1000))
      const ymax = Math.max(0, Math.min(1000, (Math.max(...ys) / viewport.height) * 1000))
      const xmax = Math.max(0, Math.min(1000, (Math.max(...xs) / viewport.width) * 1000))

      const bw = xmax - xmin
      const bh = ymax - ymin
      const areaFrac = (bw * bh) / 1_000_000

      // Exclude full-page scans, tiny app logos/icons, header logos, QR blocks, and bottom promo badges
      if (bw < 22 || bh < 20 || areaFrac >= 0.7) continue
      if (ymax < 110 && xmax < 260) continue
      if (ymin > 40 && ymax < 240 && xmin > 780 && bw < 190) continue
      if (ymin > 880) continue

      boxes.push({ ymin, xmin, ymax, xmax })
    }
  }

  return boxes
}

function cropDiagramFromCanvas(
  sourceCanvas: HTMLCanvasElement,
  rawBox: [number, number, number, number],
  pageMeta?: { textLines?: PdfTextLineBox[]; embeddedImages?: PdfEmbeddedImageBox[] }
): string | undefined {
  if (!sourceCanvas.width || !sourceCanvas.height) return undefined
  const [rawYmin, rawXmin, rawYmax, rawXmax] = rawBox
  const initBox: NormalizedBox = [
    Math.max(0, Math.min(1000, Number(rawYmin))),
    Math.max(0, Math.min(1000, Number(rawXmin))),
    Math.max(0, Math.min(1000, Number(rawYmax))),
    Math.max(0, Math.min(1000, Number(rawXmax))),
  ]

  if (initBox[2] - initBox[0] < 20 || initBox[3] - initBox[1] < 20) return undefined

  const { box: refinedBox, snappedToEmbedded } = refineDiagramBox(initBox, pageMeta)
  const [ymin, xmin, ymax, xmax] = refinedBox
  if (ymax - ymin < 18 || xmax - xmin < 18) return undefined

  const pad = snappedToEmbedded ? 0 : 2
  const sx = Math.max(0, Math.floor((xmin / 1000) * sourceCanvas.width) - pad)
  const sy = Math.max(0, Math.floor((ymin / 1000) * sourceCanvas.height) - pad)
  const ex = Math.min(sourceCanvas.width, Math.ceil((xmax / 1000) * sourceCanvas.width) + pad)
  const ey = Math.min(sourceCanvas.height, Math.ceil((ymax / 1000) * sourceCanvas.height) + pad)

  const sw = ex - sx
  const sh = ey - sy
  if (sw < 28 || sh < 28) return undefined
  if ((sw * sh) / (sourceCanvas.width * sourceCanvas.height) > 0.88) return undefined

  // Clean at native sourceCanvas resolution before any scaling so anti-aliased strokes remain crisp
  const workCanvas = document.createElement("canvas")
  workCanvas.width = sw
  workCanvas.height = sh
  const workCtx = workCanvas.getContext("2d")
  if (!workCtx) return undefined

  workCtx.fillStyle = "#ffffff"
  workCtx.fillRect(0, 0, sw, sh)
  workCtx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, sw, sh)

  let trimBox = { x: 0, y: 0, w: sw, h: sh }
  let cleanedApplied = false

  try {
    const imgData = workCtx.getImageData(0, 0, sw, sh)
    const cleanRes = cleanDiagramPixelsAndGetTrim(imgData.data, sw, sh, {
      snappedToEmbedded,
      preserveWatermark: true,
    })
    if (!cleanRes.trimBox || cleanRes.coreInkCount < 8) {
      workCanvas.width = 0
      workCanvas.height = 0
      return undefined
    }
    cleanedApplied = cleanRes.cleanedApplied
    trimBox = cleanRes.trimBox
    if (cleanedApplied) {
      workCtx.putImageData(imgData, 0, 0)
    }
  } catch {
    // Fallback to raw crop if getImageData fails
  }

  const maxContentW = 800
  const scale = trimBox.w > maxContentW ? maxContentW / trimBox.w : 1
  const scaledW = Math.max(1, Math.round(trimBox.w * scale))
  const scaledH = Math.max(1, Math.round(trimBox.h * scale))
  const outPad = 10

  const outCanvas = document.createElement("canvas")
  outCanvas.width = scaledW + outPad * 2
  outCanvas.height = scaledH + outPad * 2
  const outCtx = outCanvas.getContext("2d")
  if (!outCtx) {
    workCanvas.width = 0
    workCanvas.height = 0
    return undefined
  }

  outCtx.fillStyle = "#ffffff"
  outCtx.fillRect(0, 0, outCanvas.width, outCanvas.height)
  outCtx.drawImage(workCanvas, trimBox.x, trimBox.y, trimBox.w, trimBox.h, outPad, outPad, scaledW, scaledH)

  let dataUrl = ""
  if (cleanedApplied) {
    const pngUrl = outCanvas.toDataURL("image/png")
    if (pngUrl.length <= 95_000) {
      dataUrl = pngUrl
    }
  }
  if (!dataUrl) {
    dataUrl = outCanvas.toDataURL("image/jpeg", 0.9)
  }

  workCanvas.width = 0
  workCanvas.height = 0
  outCanvas.width = 0
  outCanvas.height = 0
  return dataUrl
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function withPromiseTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutMessage: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

async function postJsonWithTimeout(
  url: string,
  body: unknown,
  timeoutMs: number
): Promise<{ ok: boolean; status: number; data: any; timedOut: boolean }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    const rawText = await res.text()
    let data: any = {}
    try {
      data = rawText ? JSON.parse(rawText) : {}
    } catch {
      data = {}
    }
    return { ok: res.ok, status: res.status, data, timedOut: false }
  } catch (err: any) {
    if (err?.name === "AbortError") {
      return {
        ok: false,
        status: 408,
        data: { error: `Request timed out after ${Math.round(timeoutMs / 1000)}s` },
        timedOut: true,
      }
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

export async function extractQuestionsFromPdfInBrowser(
  opts: PdfClientExtractOptions
): Promise<PdfClientExtractResult> {
  const parseEndpoint = opts.parseEndpoint || "/api/admin/question-bank/parse"
  opts.onProgress?.({
    phase: "reading",
    completed: 0,
    total: 1,
    message: "Loading PDF & inspecting pages...",
  })

  const pdfjs = await import("pdfjs-dist")
  if (pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs"
  }

  const arrayBuffer = await opts.file.arrayBuffer()
  const loadingTask = pdfjs.getDocument({ data: arrayBuffer })
  const pdfDoc = await loadingTask.promise
  const numPages = pdfDoc.numPages

  // Read page text in parallel chunks of 10 pages so PDF header/key detection finishes in milliseconds
  const pageTexts: string[] = new Array(numPages).fill("")
  for (let start = 1; start <= numPages; start += 10) {
    const end = Math.min(numPages, start + 9)
    const chunkIndices = Array.from({ length: end - start + 1 }, (_, idx) => start + idx)
    await Promise.all(
      chunkIndices.map(async (p) => {
        try {
          const page = await pdfDoc.getPage(p)
          pageTexts[p - 1] = await withPromiseTimeout(
            extractPageTextGroupedByLines(page),
            4_500,
            "Page text timeout"
          )
        } catch {
          pageTexts[p - 1] = ""
        }
      })
    )
  }

  const detectedMeta = extractPaperMetaFromText(
    `${opts.file.name}\n${pageTexts.slice(0, 3).join("\n")}`
  )
  const effectivePyqYear = opts.pyqYear ?? detectedMeta.pyqYear ?? null

  // 1. Parse Answer Key + section subjects from PDF text first
  const keyDetails = parseAnswerKeyDetailsFromText(pageTexts.join("\f"))
  const answerKeyMap: Record<string, string> = { ...keyDetails.answerKeyMap }
  const subjectByQuestion: Record<string, string> = { ...keyDetails.subjectByQuestion }

  const renderPageToCanvasAndJpeg = async (
    pageNum: number
  ): Promise<{
    pageNumber: number
    canvas: HTMLCanvasElement
    imageBase64: string
    mimeType: string
    pageTextHint: string
    ensureGeometry: () => Promise<{ textLines: PdfTextLineBox[]; embeddedImages: PdfEmbeddedImageBox[] }>
  }> => {
    const page = await pdfDoc.getPage(pageNum)
    const baseViewport = page.getViewport({ scale: 1 })
    const targetCropWidth = 1680
    const scale = Math.min(2.8, Math.max(1.5, targetCropWidth / Math.max(200, baseViewport.width)))
    const viewport = page.getViewport({ scale })

    const canvas = document.createElement("canvas")
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    const ctx = canvas.getContext("2d")
    if (!ctx) {
      throw new Error(`Could not allocate canvas for PDF page ${pageNum}`)
    }
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    await withPromiseTimeout(
      page.render({ canvas, viewport }).promise,
      15_000,
      `PDF page ${pageNum} render timed out`
    )

    // Keep high-resolution sharp strokes so thin '+' vs '-', subscripts, bars, and exponents remain crisp for Vision OCR
    const maxAiW = 1560
    let dataUrl = ""
    if (canvas.width > maxAiW) {
      const aiCanvas = document.createElement("canvas")
      aiCanvas.width = maxAiW
      aiCanvas.height = Math.max(1, Math.round((canvas.height * maxAiW) / canvas.width))
      const aiCtx = aiCanvas.getContext("2d")
      if (aiCtx) {
        aiCtx.fillStyle = "#ffffff"
        aiCtx.fillRect(0, 0, aiCanvas.width, aiCanvas.height)
        aiCtx.drawImage(canvas, 0, 0, aiCanvas.width, aiCanvas.height)
        dataUrl = aiCanvas.toDataURL("image/jpeg", 0.9)
        aiCanvas.width = 0
        aiCanvas.height = 0
      }
    }
    if (!dataUrl) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.9)
    }

    // Extract PDF text/image geometry lazily only if Gemini detects a diagram on this page
    let cachedGeom: Promise<{ textLines: PdfTextLineBox[]; embeddedImages: PdfEmbeddedImageBox[] }> | null = null
    const ensureGeometry = () => {
      if (!cachedGeom) {
        cachedGeom = (async () => {
          try {
            const [tc, ops] = await withPromiseTimeout(
              Promise.all([page.getTextContent(), page.getOperatorList()]),
              6_000,
              "Page geometry timeout"
            )
            return {
              textLines: extractTextLineBoxesFromItems(tc?.items || [], viewport),
              embeddedImages: extractEmbeddedImageBoxes(ops, viewport, pdfjs.OPS),
            }
          } catch {
            return { textLines: [], embeddedImages: [] }
          }
        })()
      }
      return cachedGeom
    }

    return {
      pageNumber: pageNum,
      canvas,
      imageBase64: dataUrl.split(",")[1] || "",
      mimeType: "image/jpeg",
      pageTextHint: pageTexts[pageNum - 1] || "",
      ensureGeometry,
    }
  }

  // 2. If scanned PDF had no selectable text Answer Key, check candidate key pages visually
  if (Object.keys(answerKeyMap).length === 0) {
    const candidateSet = new Set<number>()
    for (let p = 1; p <= numPages; p++) {
      if (/\banswer\s*key\b/i.test(pageTexts[p - 1] || "")) {
        candidateSet.add(p)
        // Include immediate non-MCQ continuation page(s) in case the scanned Answer Key wraps past Q135
        for (let nextP = p + 1; nextP <= Math.min(numPages, p + 2); nextP++) {
          const nextTxt = pageTexts[nextP - 1] || ""
          const hasMcqOptions = /(?:^|\s)\([A-Da-d]\)\s+\S/m.test(nextTxt)
          if (!hasMcqOptions && !isLikelyPromoOrCoverPage(nextP, numPages, nextTxt)) {
            candidateSet.add(nextP)
          } else {
            break
          }
        }
      }
    }
    const candidateKeyPages = Array.from(candidateSet).sort((a, b) => a - b)
    if (candidateKeyPages.length === 0 && numPages >= 4) {
      const totalChars = pageTexts.reduce((s, t) => s + t.trim().length, 0)
      if (totalChars < 500) {
        candidateKeyPages.push(numPages - 2, numPages - 1, numPages)
      }
    }

    if (candidateKeyPages.length > 0) {
      opts.onProgress?.({
        phase: "answer_key",
        completed: 0,
        total: candidateKeyPages.length,
        message: "Reading Answer Key pages visually...",
      })
      const keyPagesRendered = await Promise.all(
        candidateKeyPages.filter((p) => p >= 1 && p <= numPages).slice(0, 4).map(renderPageToCanvasAndJpeg)
      )
      try {
        const res = await postJsonWithTimeout(
          parseEndpoint,
          {
            action: "extract_answer_key",
            pageImages: keyPagesRendered.map((r) => ({
              pageNumber: r.pageNumber,
              imageBase64: r.imageBase64,
              mimeType: r.mimeType,
            })),
          },
          35_000
        )
        if (res.ok && res.data?.answerKeyMap && typeof res.data.answerKeyMap === "object") {
          Object.assign(answerKeyMap, res.data.answerKeyMap)
        }
      } finally {
        keyPagesRendered.forEach((r) => {
          r.canvas.width = 0
          r.canvas.height = 0
        })
      }
    }
  }

  // 3. Identify active subject headings per page & select actual question pages
  const totalDocTextChars = pageTexts.reduce((s, t) => s + t.trim().length, 0)
  const isScannedPdf = numPages >= 2 && totalDocTextChars / numPages < 80
  const pageSubjectHints: Record<number, string> = {}
  let runningSubject: string | null = opts.uploadScope === "full_set" ? null : opts.subject
  const questionPageNums: number[] = []
  let inAnswerKeyPages = false

  for (let p = 1; p <= numPages; p++) {
    const t = pageTexts[p - 1] || ""
    const lines = t.split("\n")
    const seenSubjectsOnPage: string[] = []
    for (const line of lines) {
      const h = detectSubjectHeadingFromLine(line)
      if (h) {
        runningSubject = h
        if (!seenSubjectsOnPage.includes(h)) seenSubjectsOnPage.push(h)
      }
    }
    // Also leverage question numbers on the page mapped from Answer Key sections
    const qMatches = t.match(/\bQ(?:uestion)?\.?\s*(\d{1,3})\b|^\s*(\d{1,3})\s*\./gm) || []
    for (const qm of qMatches.slice(0, 6)) {
      const numStr = qm.replace(/[^\d]/g, "")
      const mappedSub = subjectByQuestion[numStr]
      if (mappedSub && !seenSubjectsOnPage.includes(mappedSub)) {
        seenSubjectsOnPage.push(mappedSub)
        runningSubject = mappedSub
      }
    }

    if (seenSubjectsOnPage.length > 0) {
      pageSubjectHints[p] = seenSubjectsOnPage.join(", ")
    } else if (runningSubject) {
      pageSubjectHints[p] = runningSubject
    }

    if (isLikelyAnswerKeyPage(t)) {
      inAnswerKeyPages = true
      continue
    }
    if (inAnswerKeyPages && isLikelyContinuationAnswerKeyPage(t)) {
      continue
    }
    inAnswerKeyPages = false
    if (!isLikelyPromoOrCoverPage(p, numPages, t, isScannedPdf)) {
      questionPageNums.push(p)
    }
  }

  const targetPages =
    questionPageNums.length > 0
      ? questionPageNums
      : Array.from({ length: numPages }, (_, i) => i + 1)

  // 4. Build non-overlapping 2-page batches with automatic bridge overlap only where questions cross pages
  const windows = buildSmartPdfExtractionWindows(targetPages, pageTexts)

  // Track reference counts per page so rendered canvases can be freed immediately after their last window completes
  const remainingPageUses = new Map<number, number>()
  for (const win of windows) {
    for (const p of win) {
      remainingPageUses.set(p, (remainingPageUses.get(p) || 0) + 1)
    }
  }

  const renderCache = new Map<
    number,
    Promise<{
      pageNumber: number
      canvas: HTMLCanvasElement
      imageBase64: string
      mimeType: string
      pageTextHint: string
      ensureGeometry: () => Promise<{ textLines: PdfTextLineBox[]; embeddedImages: PdfEmbeddedImageBox[] }>
    }>
  >()

  const acquireRenderedPage = (pageNum: number) => {
    let existing = renderCache.get(pageNum)
    if (!existing) {
      existing = renderPageToCanvasAndJpeg(pageNum)
      renderCache.set(pageNum, existing)
    }
    return existing
  }

  const releaseRenderedPage = async (pageNum: number) => {
    const left = (remainingPageUses.get(pageNum) || 1) - 1
    remainingPageUses.set(pageNum, left)
    if (left <= 0) {
      const promise = renderCache.get(pageNum)
      renderCache.delete(pageNum)
      if (promise) {
        try {
          const resolved = await promise
          resolved.canvas.width = 0
          resolved.canvas.height = 0
        } catch {
          // Ignore failed render cleanup
        }
      }
    }
  }

  // 5. Execute window visual extractions in parallel batches (concurrency = 4 avoids free-tier RPM spikes at tail batches)
  const CONCURRENCY = 4
  const totalWindows = windows.length
  let completedWindows = 0
  let failedWindows = 0
  let lastErrorMsg = ""
  const allExtracted: ExtractedPreviewQuestion[] = []

  opts.onProgress?.({
    phase: "extracting",
    completed: 0,
    total: totalWindows,
    message: `Fast extracting pages (0/${totalWindows} batches)...`,
  })

  const parsePagesSlice = async (
    renderedSlice: Awaited<ReturnType<typeof renderPageToCanvasAndJpeg>>[],
    slicePageNums: number[],
    sliceOpts?: {
      maxAttempts?: number
      requestTimeoutMs?: number
      targetQuestionNumbers?: number[]
    }
  ): Promise<{
    questions: ExtractedPreviewQuestion[] | null
    errMsg: string
    timedOut?: boolean
    allKeysFailed?: boolean
    quotaExhausted?: boolean
    recitationBlocked?: boolean
  }> => {
    const maxAttempts = sliceOpts?.maxAttempts ?? 2
    const requestTimeoutMs = sliceOpts?.requestTimeoutMs ?? 32_000

    const sectionHints = Array.from(
      new Set(
        slicePageNums
          .map((p) => pageSubjectHints[p])
          .filter(Boolean)
          .flatMap((s) => s.split(",").map((x) => x.trim()))
      )
    )
    const sectionSubjectHint =
      opts.uploadScope === "full_set"
        ? sectionHints.join(", ") || undefined
        : opts.subject

    const requestBody = {
      uploadScope: opts.uploadScope,
      examTargets: opts.examTargets,
      subject: opts.uploadScope === "full_set" ? "AUTO" : opts.subject,
      classLevel: opts.uploadScope === "subject_wise" ? opts.classLevel : undefined,
      chapter: opts.uploadScope === "subject_wise" ? opts.chapter : undefined,
      lockChapter: opts.uploadScope === "subject_wise" ? Boolean(opts.lockChapter || opts.chapter) : false,
      isPYQ: opts.isPYQ,
      pyqYear: effectivePyqYear,
      pyqReference: opts.pyqReference?.trim() || undefined,
      difficulty: opts.difficulty,
      sourceFile: opts.file.name,
      answerKeyMap,
      sectionSubjectHint,
      ...(sliceOpts?.targetQuestionNumbers && sliceOpts.targetQuestionNumbers.length > 0
        ? { targetQuestionNumbers: sliceOpts.targetQuestionNumbers }
        : {}),
      pageImages: renderedSlice.map((rp) => ({
        pageNumber: rp.pageNumber,
        imageBase64: rp.imageBase64,
        mimeType: rp.mimeType,
        pageTextHint: rp.pageTextHint,
      })),
    }

    let attemptErr = ""
    let lastTimedOut = false
    let lastAllKeysFailed = false
    let lastQuotaExhausted = false
    let lastRecitationBlocked = false
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const res = await postJsonWithTimeout(parseEndpoint, requestBody, requestTimeoutMs)
        if (res.ok) {
          return {
            questions: Array.isArray(res.data?.questions) ? res.data.questions : [],
            errMsg: "",
          }
        }
        attemptErr = res.data?.error || `HTTP ${res.status}`
        const msgLooksLikeTimeout = /timeout|deadline|timed\s*out/i.test(attemptErr)
        lastRecitationBlocked = Boolean(res.data?.recitationBlocked || /RECITATION/i.test(attemptErr))
        lastTimedOut = Boolean(res.timedOut || res.status === 408 || res.status === 504 || msgLooksLikeTimeout)
        lastAllKeysFailed =
          !lastRecitationBlocked &&
          Boolean(res.data?.allKeysFailed || /Gemini API key\(s\) failed/i.test(attemptErr))
        lastQuotaExhausted = Boolean(
          res.status === 429 || /429|quota|resource_exhausted|rate/i.test(attemptErr)
        )
        // If a batch hit RECITATION, timed out, or failed non-quota all-keys, stop repeating the same heavy batch
        if (lastRecitationBlocked || lastTimedOut) break
        if (lastAllKeysFailed && !lastQuotaExhausted) break
        if (res.status >= 400 && res.status < 429) break
      } catch (err: any) {
        attemptErr = err?.message || "Network error during PDF visual extraction"
      }
      if (attempt + 1 < maxAttempts) {
        await sleep(lastQuotaExhausted ? 2_500 : 600 * (attempt + 1))
      }
    }

    return {
      questions: null,
      errMsg: attemptErr || "Visual page extraction failed",
      timedOut: lastTimedOut,
      allKeysFailed: lastAllKeysFailed,
      quotaExhausted: lastQuotaExhausted,
      recitationBlocked: lastRecitationBlocked,
    }
  }

  const cropQuestionsForSlice = async (
    batchQuestions: ExtractedPreviewQuestion[],
    renderedSlice: Awaited<ReturnType<typeof renderPageToCanvasAndJpeg>>[]
  ) => {
    for (const q of batchQuestions) {
      if (Array.isArray(q.diagramBox) && q.diagramBox.length === 4 && !q.questionImage) {
        const pageIdx =
          typeof q.diagramPageIndex === "number" &&
          q.diagramPageIndex >= 0 &&
          q.diagramPageIndex < renderedSlice.length
            ? q.diagramPageIndex
            : 0
        const targetPage = renderedSlice[pageIdx]
        if (targetPage?.canvas) {
          const pageMeta = await targetPage.ensureGeometry()
          const cropped = cropDiagramFromCanvas(targetPage.canvas, q.diagramBox, pageMeta)
          if (cropped) {
            q.questionImage = cropped
          }
        }
      }

      if (Array.isArray(q.optionDiagramBoxes) && q.optionDiagramBoxes.length > 0) {
        const optPageIdx =
          typeof q.optionDiagramPageIndex === "number" &&
          q.optionDiagramPageIndex >= 0 &&
          q.optionDiagramPageIndex < renderedSlice.length
            ? q.optionDiagramPageIndex
            : typeof q.diagramPageIndex === "number" &&
                q.diagramPageIndex >= 0 &&
                q.diagramPageIndex < renderedSlice.length
              ? q.diagramPageIndex
              : 0
        const optPage = renderedSlice[optPageIdx]
        if (optPage?.canvas) {
          const pageMeta = await optPage.ensureGeometry()
          const nextOptImgs = Array.isArray(q.optionImages) ? [...q.optionImages] : []
          for (let bi = 0; bi < Math.min(4, q.optionDiagramBoxes.length); bi++) {
            const box = q.optionDiagramBoxes[bi]
            if (!box || box.length !== 4 || nextOptImgs[bi]) continue
            const croppedOpt = cropDiagramFromCanvas(optPage.canvas, box, pageMeta)
            if (croppedOpt) nextOptImgs[bi] = croppedOpt
          }
          if (nextOptImgs.some(Boolean)) {
            q.optionImages = nextOptImgs
            const paddedOpts = Array.isArray(q.options) ? [...q.options] : []
            while (paddedOpts.length < Math.min(4, nextOptImgs.length)) {
              paddedOpts.push(`Option ${["A", "B", "C", "D"][paddedOpts.length] || paddedOpts.length + 1}`)
            }
            q.options = paddedOpts
          }
        }
      }

      allExtracted.push(q)
    }
  }

  let cursor = 0
  let lastProgressChangeAt = Date.now()
  const runWorker = async () => {
    while (cursor < windows.length) {
      const winIdx = cursor++
      const winPages = windows[winIdx]

      try {
        const renderedPages = await Promise.all(winPages.map(acquireRenderedPage))
        const firstTry = await parsePagesSlice(renderedPages, winPages, {
          maxAttempts: 2,
          requestTimeoutMs: winPages.length > 1 ? 52_000 : 42_000,
        })
        const hasNumberedText = winPages.some((p) =>
          /(?:^|\n)\s*(?:Q(?:uestion)?\.?\s*)?\d{1,3}\s*[.)]/m.test(pageTexts[p - 1] || "")
        )

        if (firstTry.questions && (firstTry.questions.length > 0 || !hasNumberedText)) {
          await cropQuestionsForSlice(firstTry.questions, renderedPages)
        } else if (firstTry.allKeysFailed && !firstTry.timedOut && !firstTry.recitationBlocked) {
          // Non-timeout/non-recitation all-keys failure (quota/invalid key/safety block): skip single-page bursts
          failedWindows += 1
          lastErrorMsg = firstTry.errMsg
        } else if (winPages.length > 1) {
          // Timed-out, recitation-blocked, or empty 2-page batch: split into parallel single pages
          const singleResults = await Promise.all(
            winPages.map((pageNum, pi) =>
              parsePagesSlice([renderedPages[pi]], [pageNum], {
                maxAttempts: 1,
                requestTimeoutMs: 40_000,
              }).then((singleRes) => ({ singleRes, pageIdx: pi }))
            )
          )
          let anySingleOk = false
          for (const { singleRes, pageIdx } of singleResults) {
            if (singleRes.questions) {
              anySingleOk = true
              await cropQuestionsForSlice(singleRes.questions, [renderedPages[pageIdx]])
            } else {
              lastErrorMsg = singleRes.errMsg
            }
          }
          if (!anySingleOk) {
            failedWindows += 1
          }
        } else {
          failedWindows += 1
          lastErrorMsg = firstTry.errMsg
        }
      } catch (err: any) {
        failedWindows += 1
        lastErrorMsg = err?.message || "PDF visual extraction error"
      } finally {
        await Promise.all(winPages.map(releaseRenderedPage))
        completedWindows += 1
        lastProgressChangeAt = Date.now()
        opts.onProgress?.({
          phase: "extracting",
          completed: completedWindows,
          total: totalWindows,
          message: `Fast extracting pages (${completedWindows}/${totalWindows} batches, ${allExtracted.length} found)...`,
        })
      }
    }
  }

  // Heartbeat keeps progress alive when only 1-2 heavy batches remain at the tail
  const heartbeat = setInterval(() => {
    if (completedWindows < totalWindows && Date.now() - lastProgressChangeAt >= 4_000) {
      const waitSec = Math.floor((Date.now() - lastProgressChangeAt) / 1000)
      opts.onProgress?.({
        phase: "extracting",
        completed: completedWindows,
        total: totalWindows,
        message: `Fast extracting pages (${completedWindows}/${totalWindows} batches, ${allExtracted.length} found · finishing remaining ${totalWindows - completedWindows} · ${waitSec}s)...`,
      })
    }
  }, 1_000)

  try {
    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, Math.max(1, totalWindows)) }, () => runWorker())
    )
  } finally {
    clearInterval(heartbeat)
  }

  if (allExtracted.length === 0 && failedWindows === totalWindows) {
    throw new Error(lastErrorMsg || "Failed to extract questions visually from PDF.")
  }

  opts.onProgress?.({
    phase: "merging",
    completed: totalWindows,
    total: totalWindows,
    message: "Merging cross-page questions & Answer Key...",
  })

  let merged = mergeExtractedBankQuestions(
    allExtracted,
    answerKeyMap,
    opts.uploadScope === "full_set" ? subjectByQuestion : undefined
  )

  // 6. Targeted gap recovery pass: detect any skipped question numbers (e.g. Q139-Q150 dropped by a dense/timed-out/blocked batch)
  //    using page text stems + Answer Key range, and re-extract those exact questions (splitting further to 1-2 Qs per call if needed).
  const pageByQuestionNumber = new Map<number, number>()
  const stemQuestionNumbers = new Set<number>()
  for (const p of targetPages) {
    const txt = (pageTexts[p - 1] || "").replace(/\u00a0/g, " ")
    const stemRe = /(?:^|\n|\s)Q(?:uestion)?\.?\s*(\d{1,3})\s*[.)]|(?:^|\n)\s*(\d{1,3})\s*\.\s+[A-Z]/gm
    let m: RegExpExecArray | null
    while ((m = stemRe.exec(txt)) !== null) {
      const qn = Number(m[1] || m[2])
      if (qn >= 1 && qn <= 300) {
        stemQuestionNumbers.add(qn)
        if (!pageByQuestionNumber.has(qn)) {
          pageByQuestionNumber.set(qn, p)
        }
      }
    }
  }

  const expectedNumSet = new Set<number>(stemQuestionNumbers)
  const keyNums = Object.keys(answerKeyMap)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 300)
  // Trust Answer Key numbering (and fill internal sequence gaps like Scan QR items) when substantial
  if (keyNums.length >= 10) {
    for (const kn of keyNums) expectedNumSet.add(kn)
    if (keyNums.length >= 20) {
      const minKey = Math.min(...keyNums)
      const maxKey = Math.max(...keyNums)
      if (minKey === 1 && maxKey <= 250 && maxKey - keyNums.length <= 20) {
        for (let n = 1; n <= maxKey; n++) expectedNumSet.add(n)
      }
    }
  }

  const expectedNumsSorted = Array.from(expectedNumSet).sort((a, b) => a - b)
  const getPresentNumbers = (list: ExtractedPreviewQuestion[]) =>
    new Set(
      list
        .map((q) => q.questionNumber)
        .filter((n): n is number => typeof n === "number" && n >= 1 && n <= 300)
    )

  const initialPresent = getPresentNumbers(merged)
  const missingNums = expectedNumsSorted.filter((n) => !initialPresent.has(n))
  let recoveredCount = 0

  if (missingNums.length > 0 && missingNums.length <= 80 && failedWindows < totalWindows) {
    const resolvePageForMissing = (qn: number): number | null => {
      const direct = pageByQuestionNumber.get(qn)
      if (direct) return direct
      for (let dist = 1; dist <= 8; dist++) {
        const prevP = pageByQuestionNumber.get(qn - dist)
        if (prevP) return prevP
        const nextP = pageByQuestionNumber.get(qn + dist)
        if (nextP) return nextP
      }
      return null
    }

    const missingByPage = new Map<number, number[]>()
    for (const qn of missingNums) {
      const pageNum = resolvePageForMissing(qn)
      if (!pageNum) continue
      const arr = missingByPage.get(pageNum) || []
      arr.push(qn)
      missingByPage.set(pageNum, arr)
    }

    const recoveryEntries = Array.from(missingByPage.entries())
      .sort((a, b) => a[0] - b[0])
      .slice(0, 16)

    if (recoveryEntries.length > 0) {
      const previewLabel = missingNums
        .slice(0, 8)
        .map((n) => `Q${n}`)
        .join(", ")
      opts.onProgress?.({
        phase: "extracting",
        completed: totalWindows,
        total: totalWindows,
        message: `Recovering ${missingNums.length} skipped question(s) (${previewLabel}${missingNums.length > 8 ? "..." : ""})...`,
      })

      const beforeCount = merged.length
      const targetPageSet = new Set(targetPages)
      let recCursor = 0
      const runRecoveryWorker = async () => {
        while (recCursor < recoveryEntries.length) {
          const [pageNum, qNums] = recoveryEntries[recCursor++]
          const nextPage = pageNum + 1
          const hasNextPage = targetPageSet.has(nextPage)
          const renderedPair: Awaited<ReturnType<typeof renderPageToCanvasAndJpeg>>[] = []
          try {
            const p1 = await renderPageToCanvasAndJpeg(pageNum)
            renderedPair.push(p1)

            // First try recovering all missing Q#s on this page in one focused request
            const recRes = await parsePagesSlice([p1], [pageNum], {
              maxAttempts: 2,
              requestTimeoutMs: 42_000,
              targetQuestionNumbers: qNums,
            })
            const foundOnTry1 = new Set<number>()
            if (recRes.questions && recRes.questions.length > 0) {
              for (const rq of recRes.questions) {
                if (typeof rq.questionNumber === "number") foundOnTry1.add(rq.questionNumber)
              }
              await cropQuestionsForSlice(recRes.questions, [p1])
            }

            // Any still-missing Q#s on this page -> retry individually (or with next page if likely split across break)
            const stillLeft = qNums.filter((n) => !foundOnTry1.has(n))
            if (stillLeft.length > 0 && stillLeft.length <= 10) {
              let p2: Awaited<ReturnType<typeof renderPageToCanvasAndJpeg>> | null = null
              if (hasNextPage) {
                try {
                  p2 = await renderPageToCanvasAndJpeg(nextPage)
                  renderedPair.push(p2)
                } catch {
                  p2 = null
                }
              }

              for (let i = 0; i < stillLeft.length; i += 2) {
                const subBatch = stillLeft.slice(i, i + 2)
                const subRes = await parsePagesSlice([p1], [pageNum], {
                  maxAttempts: 1,
                  requestTimeoutMs: 36_000,
                  targetQuestionNumbers: subBatch,
                })
                const subFound = new Set<number>()
                if (subRes.questions && subRes.questions.length > 0) {
                  for (const rq of subRes.questions) {
                    if (typeof rq.questionNumber === "number") subFound.add(rq.questionNumber)
                  }
                  await cropQuestionsForSlice(subRes.questions, [p1])
                }

                // If a single question still came back missing and spills across a page break, check [pageNum, pageNum + 1]
                const unrecovered = subBatch.filter((n) => !subFound.has(n))
                if (unrecovered.length > 0 && p2) {
                  const bridgeRes = await parsePagesSlice([p1, p2], [pageNum, nextPage], {
                    maxAttempts: 1,
                    requestTimeoutMs: 42_000,
                    targetQuestionNumbers: unrecovered,
                  })
                  if (bridgeRes.questions && bridgeRes.questions.length > 0) {
                    await cropQuestionsForSlice(bridgeRes.questions, [p1, p2])
                  }
                }
              }
            }
          } catch {
            // Best-effort gap recovery; keep all previously extracted questions intact
          } finally {
            for (const r of renderedPair) {
              if (r?.canvas) {
                r.canvas.width = 0
                r.canvas.height = 0
              }
            }
          }
        }
      }

      await Promise.all(
        Array.from({ length: Math.min(3, recoveryEntries.length) }, () => runRecoveryWorker())
      )

      merged = mergeExtractedBankQuestions(
        allExtracted,
        answerKeyMap,
        opts.uploadScope === "full_set" ? subjectByQuestion : undefined
      )
      recoveredCount = Math.max(0, merged.length - beforeCount)
    }
  }

  const finalPresent = getPresentNumbers(merged)
  const stillMissingNums =
    expectedNumsSorted.length > 0
      ? expectedNumsSorted.filter((n) => !finalPresent.has(n))
      : []

  const duplicateCount = merged.filter((q) => Boolean(q.alreadyExists)).length

  try {
    await loadingTask.destroy()
  } catch {
    // Ignore destroy errors
  }

  return {
    questions: merged,
    duplicateCount,
    detectedMeta,
    answerKeyCount: Object.keys(answerKeyMap).length,
    extractionMethod: `Visual PDF + Auto Answer-Key (${numPages} pages, ${Object.keys(answerKeyMap).length} keys merged)`,
    failedBatchCount: failedWindows,
    ...(recoveredCount > 0 ? { recoveredCount } : {}),
    ...(stillMissingNums.length > 0 ? { missingQuestionNumbers: stillMissingNums } : {}),
    ...(lastErrorMsg ? { lastError: lastErrorMsg } : {}),
  }
}
