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
  onProgress?: (progress: PdfExtractProgress) => void
}

export interface PdfClientExtractResult {
  questions: ExtractedPreviewQuestion[]
  duplicateCount: number
  detectedMeta: ReturnType<typeof extractPaperMetaFromText>
  answerKeyCount: number
  extractionMethod: string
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

function isLikelyPromoOrCoverPage(pageNum: number, numPages: number, text: string): boolean {
  if (numPages < 3) return false
  const trimmed = text.trim()
  const hasOptions = /(?:^|\s)\([A-Da-d]\)\s+\S/m.test(trimmed)
  const numberedStems = trimmed.match(/^\s*(?:Q(?:uestion)?\.?\s*)?\d{1,3}\s*[.)]\s+\S+/gm) || []
  const hasAnswerKeyWord = /\banswer\s*key\b/i.test(trimmed)

  if (hasAnswerKeyWord || hasOptions) return false

  const isPromoText =
    /keep\s+practising\s+on|download\s+the\s+examgoal|google\s+play|app\s+store|scan\s+the\s+qr\s+code\s+to\s+open\s+online|thank\s+you\s+for\s+downloading/i.test(
      trimmed
    )

  if (pageNum === 1 && numberedStems.length === 0) return true
  if (isPromoText && numberedStems.length <= 1) return true
  if (pageNum === numPages && numberedStems.length === 0 && !hasOptions) return true
  return false
}

function isLikelyAnswerKeyPage(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed) return false
  const hasOptions = /(?:^|\s)\([A-Da-d]\)\s+\S/m.test(trimmed)
  if (hasOptions) return false
  const { answerKeyMap } = parseAnswerKeyDetailsFromText(trimmed)
  if (Object.keys(answerKeyMap).length >= 6) return true
  return /\banswer\s*key\b/i.test(trimmed) && !hasOptions
}

function isLikelyContinuationAnswerKeyPage(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed) return false
  if (/(?:^|\s)\([A-Da-d]\)\s+\S/m.test(trimmed)) return false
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
    const cleanRes = cleanDiagramPixelsAndGetTrim(imgData.data, sw, sh, { snappedToEmbedded })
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

export async function extractQuestionsFromPdfInBrowser(
  opts: PdfClientExtractOptions
): Promise<PdfClientExtractResult> {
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
        const page = await pdfDoc.getPage(p)
        pageTexts[p - 1] = await extractPageTextGroupedByLines(page)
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
    const targetCropWidth = 1280
    const scale = Math.min(2.2, Math.max(1.2, targetCropWidth / Math.max(200, baseViewport.width)))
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

    await page.render({ canvas, viewport }).promise

    // Downscale slightly for Gemini Vision transport so uploads & vision latency stay fast while preserving crisp equations
    const maxAiW = 1024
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
        dataUrl = aiCanvas.toDataURL("image/jpeg", 0.78)
        aiCanvas.width = 0
        aiCanvas.height = 0
      }
    }
    if (!dataUrl) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.78)
    }

    // Extract PDF text/image geometry lazily only if Gemini detects a diagram on this page
    let cachedGeom: Promise<{ textLines: PdfTextLineBox[]; embeddedImages: PdfEmbeddedImageBox[] }> | null = null
    const ensureGeometry = () => {
      if (!cachedGeom) {
        cachedGeom = (async () => {
          try {
            const [tc, ops] = await Promise.all([page.getTextContent(), page.getOperatorList()])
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
        const res = await fetch("/api/admin/question-bank/parse", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            action: "extract_answer_key",
            pageImages: keyPagesRendered.map((r) => ({
              pageNumber: r.pageNumber,
              imageBase64: r.imageBase64,
              mimeType: r.mimeType,
            })),
          }),
        })
        if (res.ok) {
          const data = await res.json()
          if (data?.answerKeyMap && typeof data.answerKeyMap === "object") {
            Object.assign(answerKeyMap, data.answerKeyMap)
          }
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
    if (!isLikelyPromoOrCoverPage(p, numPages, t)) {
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

  // 5. Execute window visual extractions in parallel batches (concurrency = 6)
  const CONCURRENCY = 6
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
    slicePageNums: number[]
  ): Promise<{ questions: ExtractedPreviewQuestion[] | null; errMsg: string }> => {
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
      pageImages: renderedSlice.map((rp) => ({
        pageNumber: rp.pageNumber,
        imageBase64: rp.imageBase64,
        mimeType: rp.mimeType,
        pageTextHint: rp.pageTextHint,
      })),
    }

    let attemptErr = ""
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await fetch("/api/admin/question-bank/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(requestBody),
      })
      const parsedJson = await res.json().catch(() => ({}))
      if (res.ok) {
        return {
          questions: Array.isArray(parsedJson.questions) ? parsedJson.questions : [],
          errMsg: "",
        }
      }
      attemptErr = parsedJson?.error || `HTTP ${res.status}`
      if (res.status >= 400 && res.status < 429 && res.status !== 408) break
      await sleep(700 * (attempt + 1))
    }

    return { questions: null, errMsg: attemptErr || "Visual page extraction failed" }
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
  const runWorker = async () => {
    while (cursor < windows.length) {
      const winIdx = cursor++
      const winPages = windows[winIdx]

      try {
        const renderedPages = await Promise.all(winPages.map(acquireRenderedPage))
        const firstTry = await parsePagesSlice(renderedPages, winPages)
        const hasNumberedText = winPages.some((p) =>
          /(?:^|\n)\s*(?:Q(?:uestion)?\.?\s*)?\d{1,3}\s*[.)]/m.test(pageTexts[p - 1] || "")
        )

        if (firstTry.questions && (firstTry.questions.length > 0 || !hasNumberedText)) {
          await cropQuestionsForSlice(firstTry.questions, renderedPages)
        } else if (winPages.length > 1) {
          // Single-page recovery fallback if a 2-page batch failed or came back unexpectedly empty
          let anySingleOk = false
          for (let pi = 0; pi < winPages.length; pi++) {
            const singleRes = await parsePagesSlice([renderedPages[pi]], [winPages[pi]])
            if (singleRes.questions) {
              anySingleOk = true
              await cropQuestionsForSlice(singleRes.questions, [renderedPages[pi]])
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
        opts.onProgress?.({
          phase: "extracting",
          completed: completedWindows,
          total: totalWindows,
          message: `Fast extracting pages (${completedWindows}/${totalWindows} batches, ${allExtracted.length} found)...`,
        })
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, Math.max(1, totalWindows)) }, () => runWorker())
  )

  if (allExtracted.length === 0 && failedWindows === totalWindows) {
    throw new Error(lastErrorMsg || "Failed to extract questions visually from PDF.")
  }

  opts.onProgress?.({
    phase: "merging",
    completed: totalWindows,
    total: totalWindows,
    message: "Merging cross-page questions & Answer Key...",
  })

  const merged = mergeExtractedBankQuestions(
    allExtracted,
    answerKeyMap,
    opts.uploadScope === "full_set" ? subjectByQuestion : undefined
  )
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
  }
}
