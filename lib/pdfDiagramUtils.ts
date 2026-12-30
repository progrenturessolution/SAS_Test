export type NormalizedBox = [number, number, number, number] // [ymin, xmin, ymax, xmax] in 0..1000

export interface PdfTextLineBox {
  text: string
  ymin: number
  xmin: number
  ymax: number
  xmax: number
  isProseOrBoilerplate: boolean
}

export interface PdfEmbeddedImageBox {
  ymin: number
  xmin: number
  ymax: number
  xmax: number
}

export interface RefinedDiagramBoxResult {
  box: NormalizedBox
  snappedToEmbedded: boolean
}

export interface DiagramTrimBox {
  x: number
  y: number
  w: number
  h: number
}

export interface DiagramCleanResult {
  cleanedApplied: boolean
  coreInkCount: number
  trimBox: DiagramTrimBox | null
}

const SHORT_SCIENTIFIC_TOKENS = new Set([
  "ohm",
  "mol",
  "atm",
  "bar",
  "cal",
  "amp",
  "volt",
  "sin",
  "cos",
  "tan",
  "cot",
  "sec",
  "csc",
  "log",
  "exp",
  "lim",
  "max",
  "min",
  "anhyd",
  "dil",
  "conc",
  "alc",
  "fig",
  "deg",
])

/**
 * Distinguishes prose sentences, option markers, question prefixes, and PDF watermarks/promos
 * from short schematic/circuit/chemical diagram labels.
 */
export function isBoilerplateOrProseLine(text: string, widthNorm = 0): boolean {
  const trimmed = String(text || "").replace(/\s+/g, " ").trim()
  if (!trimmed) return false

  if (
    /examgoal|examside|open\s+solution|keep\s+practising|google\s+play|app\s+store|download\s+on\s+the|page\s+\d+\s*\/\s*\d+|mcq\s*\(/i.test(
      trimmed
    )
  ) {
    return true
  }

  if (/^(?:Q(?:uestion)?\.?\s*)\d{1,3}\.?$/i.test(trimmed)) return true
  if (/^(?:Q(?:uestion)?\.?\s*)?\d{1,3}\s*[.)]\s+\S+/i.test(trimmed)) return true
  if (/^\(?[A-Da-d]\)(?:\s+\S+)?$/.test(trimmed)) return true

  const wordTokens = trimmed.match(/[A-Za-z]{3,}/g) || []
  const proseWords = wordTokens.filter((w) => !SHORT_SCIENTIFIC_TOKENS.has(w.toLowerCase()))

  if (proseWords.length >= 3) return true
  if (trimmed.length >= 24 && proseWords.length >= 2) return true
  if (widthNorm >= 240 && proseWords.length >= 2) return true
  return false
}

function clampNorm(val: number): number {
  return Math.max(0, Math.min(1000, Number.isFinite(val) ? val : 0))
}

function boxesOverlapArea(a: NormalizedBox, b: NormalizedBox): number {
  const iy1 = Math.max(a[0], b[0])
  const ix1 = Math.max(a[1], b[1])
  const iy2 = Math.min(a[2], b[2])
  const ix2 = Math.min(a[3], b[3])
  if (iy2 <= iy1 || ix2 <= ix1) return 0
  return (iy2 - iy1) * (ix2 - ix1)
}

/**
 * Refines a visual AI bounding box by snapping to clean embedded PDF image XObjects when available
 * and clamping crop boundaries clear of overlapping prose/option/boilerplate text lines.
 */
export function refineDiagramBox(
  rawBox: NormalizedBox,
  opts?: {
    textLines?: PdfTextLineBox[]
    embeddedImages?: PdfEmbeddedImageBox[]
  }
): RefinedDiagramBoxResult {
  let ymin = clampNorm(rawBox[0])
  let xmin = clampNorm(rawBox[1])
  let ymax = clampNorm(rawBox[2])
  let xmax = clampNorm(rawBox[3])

  if (ymax - ymin < 15 || xmax - xmin < 15) {
    return { box: [ymin, xmin, ymax, xmax], snappedToEmbedded: false }
  }

  let working: NormalizedBox = [ymin, xmin, ymax, xmax]
  let snappedToEmbedded = false
  const textLines = Array.isArray(opts?.textLines) ? opts.textLines : []
  const embeddedImages = Array.isArray(opts?.embeddedImages) ? opts.embeddedImages : []

  if (embeddedImages.length > 0) {
    const rawArea = (ymax - ymin) * (xmax - xmin)
    const matchedImgs: NormalizedBox[] = []

    for (const img of embeddedImages) {
      const imgBox: NormalizedBox = [
        clampNorm(img.ymin),
        clampNorm(img.xmin),
        clampNorm(img.ymax),
        clampNorm(img.xmax),
      ]
      const imgH = imgBox[2] - imgBox[0]
      const imgW = imgBox[3] - imgBox[1]
      if (imgH < 18 || imgW < 18) continue

      const imgArea = imgH * imgW
      const interArea = boxesOverlapArea(working, imgBox)
      if (interArea <= 0) continue

      const iy1 = Math.max(working[0], imgBox[0])
      const iy2 = Math.min(working[2], imgBox[2])
      const ix1 = Math.max(working[1], imgBox[1])
      const ix2 = Math.min(working[3], imgBox[3])
      const vertCov = (iy2 - iy1) / imgH
      const horizCov = (ix2 - ix1) / imgW
      const imgCov = interArea / imgArea
      const rawCov = interArea / rawArea

      if ((imgCov >= 0.45 && vertCov >= 0.5 && horizCov >= 0.45) || (rawCov >= 0.5 && vertCov >= 0.35)) {
        matchedImgs.push(imgBox)
      }
    }

    if (matchedImgs.length > 0) {
      const unionBox: NormalizedBox = [
        Math.min(...matchedImgs.map((b) => b[0])),
        Math.min(...matchedImgs.map((b) => b[1])),
        Math.max(...matchedImgs.map((b) => b[2])),
        Math.max(...matchedImgs.map((b) => b[3])),
      ]
      const unionArea = (unionBox[2] - unionBox[0]) * (unionBox[3] - unionBox[1])

      // Preserve hybrid vector+image diagrams that place non-prose reagent/arrow text outside the PNG
      const hasExternalDiagramLabels = textLines.some((line) => {
        if (line.isProseOrBoilerplate) return false
        const insideRaw =
          boxesOverlapArea(working, [line.ymin, line.xmin, line.ymax, line.xmax]) > 0
        if (!insideRaw) return false
        const cx = (line.xmin + line.xmax) / 2
        const cy = (line.ymin + line.ymax) / 2
        const insideUnion =
          cx >= unionBox[1] - 4 &&
          cx <= unionBox[3] + 4 &&
          cy >= unionBox[0] - 4 &&
          cy <= unionBox[2] + 4
        return !insideUnion
      })

      if (!hasExternalDiagramLabels && unionArea / rawArea >= 0.25) {
        working = unionBox
        snappedToEmbedded = true
      }
    }
  }

  // Clamp edges away from nearby question prose, option prefixes, or QR/footer boilerplate
  if (textLines.length > 0) {
    let [wy1, wx1, wy2, wx2] = working
    const boxH = wy2 - wy1
    const boxW = wx2 - wx1
    const topBandMax = wy1 + Math.min(boxH * 0.36, 40)
    const botBandMin = wy2 - Math.min(boxH * 0.36, 40)
    const leftBandMax = wx1 + Math.min(boxW * 0.24, 60)
    const rightBandMin = wx2 - Math.min(boxW * 0.28, 120)

    // Pass 1: clamp top/bottom edges before narrowing left/right so margin labels like (B) still guard bottom overflow
    for (const line of textLines) {
      if (!line.isProseOrBoilerplate) continue
      const horizOverlap = Math.min(line.xmax, wx2) - Math.max(line.xmin, wx1) > 4
      if (!horizOverlap) continue

      if (line.ymax <= topBandMax && line.ymax > wy1 - 8) {
        const nextY1 = Math.max(wy1, line.ymax + 2)
        if (wy2 - nextY1 >= 20) wy1 = nextY1
      } else if (line.ymin >= botBandMin && line.ymin < wy2 + 8) {
        const nextY2 = Math.min(wy2, line.ymin - 2)
        if (nextY2 - wy1 >= 20) wy2 = nextY2
      }
    }

    // Pass 2: clamp left/right edges against leading (A)-(D) labels or right-side QR/solution captions
    for (const line of textLines) {
      if (!line.isProseOrBoilerplate) continue
      const vertOverlap = Math.min(line.ymax, wy2) - Math.max(line.ymin, wy1) > 3
      if (!vertOverlap) continue

      if (line.xmax <= leftBandMax && line.xmax > wx1 - 6) {
        const nextX1 = Math.max(wx1, line.xmax + 3)
        if (wx2 - nextX1 >= 20) wx1 = nextX1
      } else if (line.xmin >= rightBandMin && line.xmin < wx2 + 6) {
        const nextX2 = Math.min(wx2, line.xmin - 3)
        if (nextX2 - wx1 >= 20) wx2 = nextX2
      }
    }

    working = [clampNorm(wy1), clampNorm(wx1), clampNorm(wy2), clampNorm(wx2)]
  }

  return {
    box: working,
    snappedToEmbedded,
  }
}

/**
 * Cleans faint semi-transparent/pastel watermarks (e.g. ExamGOAL tiled grid + diagonal overlay)
 * on white-background schematic diagrams while preserving foreground lines, symbols, and photos,
 * then computes a tight ink bounding box (and trims clipped top/bottom text slices when needed).
 */
export function cleanDiagramPixelsAndGetTrim(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  opts?: { snappedToEmbedded?: boolean; preserveWatermark?: boolean }
): DiagramCleanResult {
  if (!rgba || width < 4 || height < 4 || rgba.length < width * height * 4) {
    return { cleanedApplied: false, coreInkCount: 0, trimBox: null }
  }

  const totalPixels = width * height
  let brightCount = 0
  let coreInkCount = 0

  for (let i = 0; i < rgba.length; i += 4) {
    const r = rgba[i]
    const g = rgba[i + 1]
    const b = rgba[i + 2]
    const minC = r < g ? (r < b ? r : b) : g < b ? g : b
    const lum = 0.299 * r + 0.587 * g + 0.114 * b
    if (minC >= 190 && lum >= 198) {
      brightCount += 1
    } else if (minC <= 172) {
      coreInkCount += 1
    }
  }

  if (coreInkCount < 8) {
    return { cleanedApplied: false, coreInkCount, trimBox: null }
  }

  // Only scrub watermarks on light/white-background diagrams (never continuous-tone photos/dark figs)
  const shouldCleanWatermark = !opts?.preserveWatermark && brightCount / totalPixels >= 0.65
  if (shouldCleanWatermark) {
    for (let i = 0; i < rgba.length; i += 4) {
      const r = rgba[i]
      const g = rgba[i + 1]
      const b = rgba[i + 2]
      const minC = r < g ? (r < b ? r : b) : g < b ? g : b
      const lum = 0.299 * r + 0.587 * g + 0.114 * b

      if (minC >= 192 && lum >= 200) {
        rgba[i] = 255
        rgba[i + 1] = 255
        rgba[i + 2] = 255
      } else if (minC >= 172 && lum >= 186) {
        const fade = (minC - 172) / 20
        const w = fade * fade
        rgba[i] = Math.round(r + (255 - r) * w)
        rgba[i + 1] = Math.round(g + (255 - g) * w)
        rgba[i + 2] = Math.round(b + (255 - b) * w)
      }
      rgba[i + 3] = 255
    }
  }

  // Scan row ink density & tight foreground bounds
  const rowHasInk = new Uint8Array(height)
  const rowLeft = new Int32Array(height).fill(width)
  const rowRight = new Int32Array(height).fill(-1)
  const inkCutoff = shouldCleanWatermark ? 236 : 242

  for (let y = 0; y < height; y++) {
    const rowStart = y * width * 4
    let minX = width
    let maxX = -1
    let rowInk = 0
    for (let x = 0; x < width; x++) {
      const idx = rowStart + x * 4
      const r = rgba[idx]
      const g = rgba[idx + 1]
      const b = rgba[idx + 2]
      if (r < inkCutoff || g < inkCutoff || b < inkCutoff) {
        rowInk += 1
        if (x < minX) minX = x
        if (x > maxX) maxX = x
      }
    }
    if (rowInk >= 1) {
      rowHasInk[y] = 1
      rowLeft[y] = minX
      rowRight[y] = maxX
    }
  }

  let topBound = 0
  let bottomBound = height - 1

  // Strip narrow sliced text fragments touching the exact crop edge with a white gap before main diagram
  if (!opts?.snappedToEmbedded) {
    const maxEdgeBand = Math.min(24, Math.floor(height * 0.2))

    if (rowHasInk[0] === 1 || rowHasInk[1] === 1) {
      let y = rowHasInk[0] === 1 ? 0 : 1
      const fragStart = y
      while (y < maxEdgeBand && rowHasInk[y] === 1) y += 1
      const fragHeight = y - fragStart
      let gap = 0
      while (y + gap < height && rowHasInk[y + gap] === 0) gap += 1
      if (fragHeight >= 1 && fragHeight <= 20 && gap >= 4 && y + gap < height) {
        let mainLastInk = y + gap
        for (let my = y + gap; my < height; my++) {
          if (rowHasInk[my] === 1) mainLastInk = my
        }
        const mainSpan = mainLastInk - (y + gap) + 1
        if (mainSpan >= fragHeight * 2.2) {
          topBound = y + gap
        }
      }
    }

    if (rowHasInk[height - 1] === 1 || rowHasInk[height - 2] === 1) {
      let y = rowHasInk[height - 1] === 1 ? height - 1 : height - 2
      const fragEnd = y
      while (y > Math.max(topBound, height - 1 - maxEdgeBand) && rowHasInk[y] === 1) y -= 1
      const fragHeight = fragEnd - y
      let gap = 0
      while (y - gap >= topBound && rowHasInk[y - gap] === 0) gap += 1
      if (fragHeight >= 1 && fragHeight <= 20 && gap >= 4 && y - gap >= topBound) {
        let mainFirstInk = y - gap
        for (let my = y - gap; my >= topBound; my--) {
          if (rowHasInk[my] === 1) mainFirstInk = my
        }
        const mainSpan = y - gap - mainFirstInk + 1
        if (mainSpan >= fragHeight * 2.2) {
          bottomBound = y - gap
        }
      }
    }
  }

  let inkYmin = height
  let inkYmax = -1
  let inkXmin = width
  let inkXmax = -1

  for (let y = topBound; y <= bottomBound; y++) {
    if (rowHasInk[y] !== 1) continue
    if (y < inkYmin) inkYmin = y
    if (y > inkYmax) inkYmax = y
    if (rowLeft[y] < inkXmin) inkXmin = rowLeft[y]
    if (rowRight[y] > inkXmax) inkXmax = rowRight[y]
  }

  if (inkYmax < inkYmin || inkXmax < inkXmin) {
    return { cleanedApplied: shouldCleanWatermark, coreInkCount, trimBox: null }
  }

  const tw = inkXmax - inkXmin + 1
  const th = inkYmax - inkYmin + 1
  if (tw < 12 || th < 12) {
    return { cleanedApplied: shouldCleanWatermark, coreInkCount, trimBox: null }
  }

  return {
    cleanedApplied: shouldCleanWatermark,
    coreInkCount,
    trimBox: { x: inkXmin, y: inkYmin, w: tw, h: th },
  }
}

const PAGE_BOILERPLATE_LINE_RE =
  /^(?:examgoal|p\s*y\s*q\s*p\s*d\s*f|physics|chemistry|mathematics|maths|biology|keep\s+practising|chapter-wise\s+pyqs|google\s+play|app\s+store|get\s+it\s+on|download\s+on)/i

/**
 * Checks whether a question splits across `pageAText -> pageBText` so sliding overlap windows
 * are only added when a page boundary actually breaks mid-question.
 */
export function doesPageBoundarySplitQuestion(pageAText: string, pageBText: string): boolean {
  const aLines = String(pageAText || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
  const bLines = String(pageBText || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)

  if (aLines.length === 0 || bLines.length === 0) return true

  // Ignore top header/subject lines on Page B to inspect the first content block
  const bContentLines = bLines.filter((l) => !PAGE_BOILERPLATE_LINE_RE.test(l) && !/^\d+\s+questions$/i.test(l))
  if (bContentLines.length > 0) {
    const startIdx = /^(?:part|section|subject)\b/i.test(bContentLines[0]) ? 1 : 0
    const inspectLines = bContentLines.slice(startIdx, startIdx + 2)
    const firstNonEmpty = inspectLines[0] || ""
    const startsWithQuestionNum = /^(?:Q(?:uestion)?\.?\s*)\d{1,3}\s*[.)]|^\d{1,3}\s*[.)]\s+\S/i.test(firstNonEmpty)
    const startsWithOption = /^\([A-Da-d]\)(?:\s|$)/.test(firstNonEmpty)
    // If Page B opens directly with options or mid-sentence text before any numbered question, it broke from Page A
    if (!startsWithQuestionNum || startsWithOption) {
      return true
    }
  }

  // Inspect whether Page A's final question appears complete (has (D) or Open solution after last Q#)
  let lastQIdx = -1
  for (let i = aLines.length - 1; i >= 0; i--) {
    if (/^(?:Q(?:uestion)?\.?\s*)\d{1,3}\s*[.)]|^\d{1,3}\s*[.)]\s+\S/i.test(aLines[i])) {
      lastQIdx = i
      break
    }
  }
  if (lastQIdx >= 0) {
    const tail = aLines.slice(lastQIdx).join("\n")
    const hasPartialOptions = /\([A-Ca-c]\)/.test(tail) && !/\([Dd4]\)/.test(tail)
    if (hasPartialOptions) return true
  }

  return false
}

/**
 * Groups pages into compact 2-page extraction batches without duplicate overlaps on clean page breaks,
 * inserting a bridging 2-page window only where a question splits across adjacent batches.
 */
export function buildSmartPdfExtractionWindows(
  targetPages: number[],
  pageTexts: string[]
): number[][] {
  if (targetPages.length <= 2) {
    return targetPages.length > 0 ? [[...targetPages]] : []
  }

  const windows: number[][] = []
  for (let i = 0; i < targetPages.length; i += 2) {
    const pair = targetPages.slice(i, i + 2)
    windows.push(pair)

    const nextPage = targetPages[i + 2]
    if (pair.length === 2 && nextPage !== undefined) {
      const lastInPair = pair[pair.length - 1]
      const pageAText = pageTexts[lastInPair - 1] || ""
      const pageBText = pageTexts[nextPage - 1] || ""
      if (doesPageBoundarySplitQuestion(pageAText, pageBText)) {
        windows.push([lastInPair, nextPage])
      }
    }
  }

  return windows
}

