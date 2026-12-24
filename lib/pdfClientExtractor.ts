"use client"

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
  isPYQ: boolean
  pyqYear?: number | null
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

function cropDiagramFromCanvas(
  sourceCanvas: HTMLCanvasElement,
  box: [number, number, number, number]
): string | undefined {
  if (!sourceCanvas.width || !sourceCanvas.height) return undefined
  const [rawYmin, rawXmin, rawYmax, rawXmax] = box
  const ymin = Math.max(0, Math.min(1000, Number(rawYmin)))
  const xmin = Math.max(0, Math.min(1000, Number(rawXmin)))
  const ymax = Math.max(0, Math.min(1000, Number(rawYmax)))
  const xmax = Math.max(0, Math.min(1000, Number(rawXmax)))

  if (ymax - ymin < 25 || xmax - xmin < 25) return undefined

  const pad = 10
  const sx = Math.max(0, Math.floor((xmin / 1000) * sourceCanvas.width) - pad)
  const sy = Math.max(0, Math.floor((ymin / 1000) * sourceCanvas.height) - pad)
  const ex = Math.min(sourceCanvas.width, Math.ceil((xmax / 1000) * sourceCanvas.width) + pad)
  const ey = Math.min(sourceCanvas.height, Math.ceil((ymax / 1000) * sourceCanvas.height) + pad)

  const sw = ex - sx
  const sh = ey - sy
  if (sw < 35 || sh < 35) return undefined
  if ((sw * sh) / (sourceCanvas.width * sourceCanvas.height) > 0.9) return undefined

  const maxOutW = 820
  const scale = sw > maxOutW ? maxOutW / sw : 1
  const outW = Math.max(1, Math.round(sw * scale))
  const outH = Math.max(1, Math.round(sh * scale))

  const cropCanvas = document.createElement("canvas")
  cropCanvas.width = outW
  cropCanvas.height = outH
  const ctx = cropCanvas.getContext("2d")
  if (!ctx) return undefined

  ctx.fillStyle = "#ffffff"
  ctx.fillRect(0, 0, outW, outH)
  ctx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, outW, outH)

  // Verify the cropped box contains actual visual ink rather than blank white background
  try {
    const sample = ctx.getImageData(0, 0, outW, outH).data
    let inkPixels = 0
    const step = Math.max(4, Math.floor((outW * outH) / 400) * 4)
    for (let i = 0; i < sample.length; i += step) {
      if (sample[i] < 242 || sample[i + 1] < 242 || sample[i + 2] < 242) {
        inkPixels += 1
        if (inkPixels >= 4) break
      }
    }
    if (inkPixels < 4) {
      cropCanvas.width = 0
      cropCanvas.height = 0
      return undefined
    }
  } catch {
    // Ignore pixel inspection error
  }

  const dataUrl = cropCanvas.toDataURL("image/jpeg", 0.88)
  cropCanvas.width = 0
  cropCanvas.height = 0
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

  const pageTexts: string[] = []
  for (let p = 1; p <= numPages; p++) {
    const page = await pdfDoc.getPage(p)
    const text = await extractPageTextGroupedByLines(page)
    pageTexts.push(text)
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
  ): Promise<{ pageNumber: number; canvas: HTMLCanvasElement; imageBase64: string; mimeType: string; pageTextHint: string }> => {
    const page = await pdfDoc.getPage(pageNum)
    const baseViewport = page.getViewport({ scale: 1 })
    const targetWidth = 1400
    const scale = Math.min(2.4, Math.max(1.25, targetWidth / Math.max(200, baseViewport.width)))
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
    const dataUrl = canvas.toDataURL("image/jpeg", 0.88)
    return {
      pageNumber: pageNum,
      canvas,
      imageBase64: dataUrl.split(",")[1] || "",
      mimeType: "image/jpeg",
      pageTextHint: pageTexts[pageNum - 1] || "",
    }
  }

  // 2. If scanned PDF had no selectable text Answer Key, check candidate key pages visually
  if (Object.keys(answerKeyMap).length === 0) {
    const candidateKeyPages: number[] = []
    for (let p = 1; p <= numPages; p++) {
      if (/\banswer\s*key\b/i.test(pageTexts[p - 1] || "")) {
        candidateKeyPages.push(p)
      }
    }
    if (candidateKeyPages.length === 0 && numPages >= 4) {
      const totalChars = pageTexts.reduce((s, t) => s + t.trim().length, 0)
      if (totalChars < 500) {
        candidateKeyPages.push(numPages - 1, numPages)
      }
    }

    if (candidateKeyPages.length > 0) {
      opts.onProgress?.({
        phase: "answer_key",
        completed: 0,
        total: candidateKeyPages.length,
        message: "Reading Answer Key pages visually...",
      })
      const keyPagesRendered = await Promise.all(candidateKeyPages.slice(0, 3).map(renderPageToCanvasAndJpeg))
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

    if (!isLikelyAnswerKeyPage(t) && !isLikelyPromoOrCoverPage(p, numPages, t)) {
      questionPageNums.push(p)
    }
  }

  const targetPages =
    questionPageNums.length > 0
      ? questionPageNums
      : Array.from({ length: numPages }, (_, i) => i + 1)

  // 4. Build sliding 3-page windows (step 2) so split cross-page questions are complete in at least one window
  const windows: number[][] = []
  if (targetPages.length <= 3) {
    windows.push([...targetPages])
  } else {
    for (let i = 0; i < targetPages.length; i += 2) {
      const win = targetPages.slice(i, i + 3)
      windows.push(win)
      if (i + 3 >= targetPages.length) break
    }
  }

  // Track reference counts per page so rendered canvases can be freed immediately after their last window completes
  const remainingPageUses = new Map<number, number>()
  for (const win of windows) {
    for (const p of win) {
      remainingPageUses.set(p, (remainingPageUses.get(p) || 0) + 1)
    }
  }

  const renderCache = new Map<
    number,
    Promise<{ pageNumber: number; canvas: HTMLCanvasElement; imageBase64: string; mimeType: string; pageTextHint: string }>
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

  // 5. Execute window visual extractions in parallel batches (concurrency = 4)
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
    message: `Visually extracting pages (0/${totalWindows} batches)...`,
  })

  let cursor = 0
  const runWorker = async () => {
    while (cursor < windows.length) {
      const winIdx = cursor++
      const winPages = windows[winIdx]

      try {
        const renderedPages = await Promise.all(winPages.map(acquireRenderedPage))

        const sectionHints = Array.from(
          new Set(
            winPages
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
          isPYQ: opts.isPYQ,
          pyqYear: effectivePyqYear,
          difficulty: opts.difficulty,
          sourceFile: opts.file.name,
          answerKeyMap,
          sectionSubjectHint,
          pageImages: renderedPages.map((rp) => ({
            pageNumber: rp.pageNumber,
            imageBase64: rp.imageBase64,
            mimeType: rp.mimeType,
            pageTextHint: rp.pageTextHint,
          })),
        }

        let resData: any = null
        let attemptErr = ""
        for (let attempt = 0; attempt < 2; attempt++) {
          const res = await fetch("/api/admin/question-bank/parse", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify(requestBody),
          })
          const parsedJson = await res.json().catch(() => ({}))
          if (res.ok) {
            resData = parsedJson
            break
          }
          attemptErr = parsedJson?.error || `HTTP ${res.status}`
          if (res.status >= 400 && res.status < 429 && res.status !== 408) break
          await sleep(1200)
        }

        if (!resData) {
          failedWindows += 1
          lastErrorMsg = attemptErr || "Visual page extraction failed"
        } else {
          const batchQuestions: ExtractedPreviewQuestion[] = Array.isArray(resData.questions)
            ? resData.questions
            : []

          for (const q of batchQuestions) {
            if (Array.isArray(q.diagramBox) && q.diagramBox.length === 4 && !q.questionImage) {
              const pageIdx =
                typeof q.diagramPageIndex === "number" &&
                q.diagramPageIndex >= 0 &&
                q.diagramPageIndex < renderedPages.length
                  ? q.diagramPageIndex
                  : 0
              const targetCanvas = renderedPages[pageIdx]?.canvas
              if (targetCanvas) {
                const cropped = cropDiagramFromCanvas(targetCanvas, q.diagramBox)
                if (cropped) {
                  q.questionImage = cropped
                }
              }
            }
            allExtracted.push(q)
          }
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
          message: `Visually extracting pages (${completedWindows}/${totalWindows} batches, ${allExtracted.length} found)...`,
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
