import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  ImageRun,
  Math as DocxMath,
  MathCurlyBrackets,
  MathFraction,
  MathRadical,
  MathRoundBrackets,
  MathRun,
  MathSquareBrackets,
  MathSubScript,
  MathSubSuperScript,
  MathSuperScript,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
  type MathComponent,
  type ParagraphChild,
} from "docx"
import {
  normalizeCompareText,
  normalizeFormatInput,
  resolveMultiOptionAnswers,
  resolveSingleOptionAnswer,
} from "@/lib/ai/canonicalSchema"
import { normalizeMathContent } from "@/lib/mathFormat"
import {
  groupQuestionsForPaper,
  type PaperLayoutMode,
} from "@/lib/otherExamTopics"

export interface DocxExamQuestion {
  id?: string
  type?: string
  questionFormat?: string
  questionText: string
  questionImage?: string
  codeSnippet?: string
  codeLanguage?: string
  difficulty?: string
  marks?: number
  negativeMark?: number
  options?: string[]
  optionImages?: string[]
  correctAnswer: string | string[]
  blanks?: Array<{ id?: number; label?: string; answer: string; alsoAccept?: string[] }>
  modelAnswer?: string
  rubric?: string[]
  wordLimit?: number
  explanation?: string
  chapter?: string
  sectionName?: string
  customFormatLabel?: string
  pyqReference?: string
}

export interface ExportExamDocxOptions {
  questions: DocxExamQuestion[]
  examTitle: string
  instituteName: string
  subject: string
  examTarget: string
  grade: string
  durationMinutes?: number
  printMode: "student" | "teacher"
  showAnswerKeyGrid?: boolean
  paperLayoutMode?: PaperLayoutMode
  formatOrder?: string[]
  topicOrder?: string[]
  customSectionOrder?: string[]
  customRowOrder?: string[]
  imageResolver?: (src: string, maxWidthPx: number) => Promise<ResolvedDocxImage | null>
}

export interface ResolvedDocxImage {
  data: Uint8Array
  width: number
  height: number
  type: "png" | "jpg"
}

const FONT_FAMILY = "Calibri"
const CONTENT_WIDTH_DXA = 10034 // A4 width (11906) - left/right margins (936 * 2)

const LATEX_SYMBOLS: Record<string, string> = {
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  epsilon: "ε",
  varepsilon: "ε",
  zeta: "ζ",
  eta: "η",
  theta: "θ",
  vartheta: "θ",
  iota: "ι",
  kappa: "κ",
  lambda: "λ",
  mu: "μ",
  nu: "ν",
  xi: "ξ",
  pi: "π",
  rho: "ρ",
  sigma: "σ",
  tau: "τ",
  upsilon: "υ",
  phi: "φ",
  varphi: "φ",
  chi: "χ",
  psi: "ψ",
  omega: "ω",
  Gamma: "Γ",
  Delta: "Δ",
  Theta: "Θ",
  Lambda: "Λ",
  Xi: "Ξ",
  Pi: "Π",
  Sigma: "Σ",
  Phi: "Φ",
  Psi: "Ψ",
  Omega: "Ω",
  times: "×",
  div: "÷",
  pm: "±",
  mp: "∓",
  cdot: "·",
  bullet: "•",
  circ: "°",
  degree: "°",
  leq: "≤",
  le: "≤",
  geq: "≥",
  ge: "≥",
  neq: "≠",
  ne: "≠",
  approx: "≈",
  equiv: "≡",
  propto: "∝",
  sim: "∼",
  infty: "∞",
  rightarrow: "→",
  to: "→",
  leftarrow: "←",
  leftrightarrow: "↔",
  Rightarrow: "⇒",
  Leftarrow: "⇐",
  Leftrightarrow: "⇔",
  rightleftharpoons: "⇌",
  uparrow: "↑",
  downarrow: "↓",
  in: "∈",
  notin: "∉",
  subset: "⊂",
  subseteq: "⊆",
  supset: "⊃",
  supseteq: "⊇",
  cup: "∪",
  cap: "∩",
  emptyset: "∅",
  forall: "∀",
  exists: "∃",
  therefore: "∴",
  because: "∵",
  perp: "⊥",
  parallel: "∥",
  angle: "∠",
  triangle: "△",
  partial: "∂",
  nabla: "∇",
  sum: "∑",
  prod: "∏",
  int: "∫",
  oint: "∮",
  cdots: "⋯",
  ldots: "…",
  dots: "…",
  quad: "  ",
  qquad: "    ",
  AA: "Å",
  hbar: "ℏ",
  ell: "ℓ",
}

const KNOWN_MATH_FUNCS = new Set([
  "sin",
  "cos",
  "tan",
  "cot",
  "sec",
  "csc",
  "arcsin",
  "arccos",
  "arctan",
  "sinh",
  "cosh",
  "tanh",
  "log",
  "ln",
  "exp",
  "lim",
  "max",
  "min",
  "det",
  "gcd",
  "lcm",
  "mod",
])

function readBalancedGroup(
  src: string,
  start: number,
  openChar: string,
  closeChar: string
): { content: string; end: number } | null {
  if (src[start] !== openChar) return null
  let depth = 0
  for (let i = start; i < src.length; i++) {
    if (src[i] === "\\") {
      i += 1
      continue
    }
    if (src[i] === openChar) depth += 1
    else if (src[i] === closeChar) {
      depth -= 1
      if (depth === 0) {
        return { content: src.slice(start + 1, i), end: i + 1 }
      }
    }
  }
  return null
}

function toUnicodeSub(str: string): string {
  const map: Record<string, string> = {
    "0": "₀",
    "1": "₁",
    "2": "₂",
    "3": "₃",
    "4": "₄",
    "5": "₅",
    "6": "₆",
    "7": "₇",
    "8": "₈",
    "9": "₉",
    "+": "₊",
    "-": "₋",
    "=": "₌",
    "(": "₍",
    ")": "₎",
  }
  return str
    .split("")
    .map((ch) => map[ch] ?? ch)
    .join("")
}

function toUnicodeSup(str: string): string {
  const map: Record<string, string> = {
    "0": "⁰",
    "1": "¹",
    "2": "²",
    "3": "³",
    "4": "⁴",
    "5": "⁵",
    "6": "⁶",
    "7": "⁷",
    "8": "⁸",
    "9": "⁹",
    "+": "⁺",
    "-": "⁻",
    "=": "⁼",
    "(": "⁽",
    ")": "⁾",
    n: "ⁿ",
  }
  return str
    .split("")
    .map((ch) => map[ch] ?? ch)
    .join("")
}

/**
 * Converts mhchem notation like `\ce{2H2O + O2 -> 2H2O2}` or `\ce{SO4^{2-}}`
 * into clean Unicode editable text (`2H₂O + O₂ → 2H₂O₂`, `SO₄²⁻`).
 */
function formatMhchemToUnicode(raw: string): string {
  let s = raw
    .trim()
    .replace(/<=>/g, " ⇌ ")
    .replace(/->/g, " → ")
    .replace(/<-/g, " ← ")
    .replace(/\^\{([^}]+)\}/g, (_, g: string) => toUnicodeSup(g))
    .replace(/\^([0-9+-]+)/g, (_, g: string) => toUnicodeSup(g))
    .replace(/_\{([^}]+)\}/g, (_, g: string) => toUnicodeSub(g))
    .replace(/\\text\{([^}]*)\}/g, "$1")
  // Subscript digits immediately following a letter or closing parenthesis
  s = s.replace(/([A-Za-z)\]])(\d+)/g, (_, prefix: string, digits: string) => {
    return `${prefix}${toUnicodeSub(digits)}`
  })
  // Trailing ionic charge like Fe3+ or SO42- (only single + / - or digits followed by +/-)
  s = s.replace(/([A-Za-z₀-₉)])([+-])(?=\s|$|[.,;)])/g, (_, p: string, sign: string) => {
    return `${p}${toUnicodeSup(sign)}`
  })
  return s.replace(/\s+/g, " ").trim()
}

function readScriptAtom(src: string, start: number): { content: string; end: number } {
  let i = start
  while (i < src.length && src[i] === " ") i += 1
  if (i >= src.length) return { content: "", end: i }
  if (src[i] === "{") {
    const grp = readBalancedGroup(src, i, "{", "}")
    if (grp) return grp
  }
  if (src[i] === "\\") {
    const cmd = src.slice(i).match(/^\\[a-zA-Z]+|^\\./)
    if (cmd) return { content: cmd[0], end: i + cmd[0].length }
  }
  return { content: src[i], end: i + 1 }
}

/**
 * Recursively converts LaTeX math into native editable Microsoft Word OMML
 * (`MathFraction`, `MathRadical`, `MathSubScript`, `MathSuperScript`, brackets, Unicode symbols).
 */
export function parseLatexToMathComponents(input: string): MathComponent[] {
  const cleaned = input
    .trim()
    .replace(/_{2,}/g, "_____")
    .replace(/\\\\'/g, "'")
    .replace(/\\displaystyle\s*/g, "")

  const out: MathComponent[] = []
  let textBuf = ""

  const flushText = () => {
    if (textBuf) {
      out.push(new MathRun(textBuf))
      textBuf = ""
    }
  }

  const pushWithScripts = (baseNode: MathComponent, cursor: number): number => {
    let i = cursor
    let subStr: string | null = null
    let supStr: string | null = null

    while (i < cleaned.length) {
      let j = i
      while (j < cleaned.length && cleaned[j] === " ") j += 1
      const ch = cleaned[j]
      if (ch === "_" && subStr === null) {
        if (cleaned.slice(j).startsWith("__")) break
        const atom = readScriptAtom(cleaned, j + 1)
        subStr = atom.content
        i = atom.end
      } else if (ch === "^" && supStr === null) {
        const atom = readScriptAtom(cleaned, j + 1)
        supStr = atom.content
        i = atom.end
      } else {
        break
      }
    }

    if (subStr !== null && supStr !== null) {
      out.push(
        new MathSubSuperScript({
          children: [baseNode],
          subScript: parseLatexToMathComponents(subStr),
          superScript: parseLatexToMathComponents(supStr),
        })
      )
    } else if (subStr !== null) {
      out.push(
        new MathSubScript({
          children: [baseNode],
          subScript: parseLatexToMathComponents(subStr),
        })
      )
    } else if (supStr !== null) {
      // Render `^\circ` cleanly as degree symbol
      if (supStr.trim() === "\\circ" || supStr.trim() === "°") {
        out.push(baseNode, new MathRun("°"))
      } else {
        out.push(
          new MathSuperScript({
            children: [baseNode],
            superScript: parseLatexToMathComponents(supStr),
          })
        )
      }
    } else {
      out.push(baseNode)
    }
    return i
  }

  let i = 0
  while (i < cleaned.length) {
    const ch = cleaned[i]

    // Detect consecutive blank underscores inside math (e.g. "_____")
    if (ch === "_" && cleaned.slice(i, i + 2) === "__") {
      const m = cleaned.slice(i).match(/^_+/)
      textBuf += "_____"
      i += m ? m[0].length : 2
      continue
    }

    // \left ... \right delimiters
    if (cleaned.startsWith("\\left", i)) {
      let j = i + 5
      while (j < cleaned.length && cleaned[j] === " ") j += 1
      let openDelim = cleaned[j] || ""
      if (openDelim === "\\") {
        const esc = cleaned.slice(j).match(/^\\[{}()\[\]|.]/)
        openDelim = esc ? esc[0] : cleaned.slice(j, j + 2)
        j += openDelim.length
      } else {
        j += 1
      }

      // Find matching \right with nesting depth
      let depth = 1
      let k = j
      let closeDelim = ""
      let rightEnd = -1
      while (k < cleaned.length) {
        if (cleaned.startsWith("\\left", k)) {
          depth += 1
          k += 5
          continue
        }
        if (cleaned.startsWith("\\right", k)) {
          depth -= 1
          if (depth === 0) {
            let r = k + 6
            while (r < cleaned.length && cleaned[r] === " ") r += 1
            if (cleaned[r] === "\\") {
              const esc = cleaned.slice(r).match(/^\\[{}()\[\]|.]/)
              closeDelim = esc ? esc[0] : cleaned.slice(r, r + 2)
              r += closeDelim.length
            } else if (r < cleaned.length) {
              closeDelim = cleaned[r]
              r += 1
            }
            rightEnd = r
            break
          }
          k += 6
          continue
        }
        k += 1
      }

      if (rightEnd > -1) {
        flushText()
        const inner = parseLatexToMathComponents(cleaned.slice(j, k))
        let bracketNode: MathComponent
        if (openDelim === "(" && closeDelim === ")") {
          bracketNode = new MathRoundBrackets({ children: inner })
        } else if (openDelim === "[" && closeDelim === "]") {
          bracketNode = new MathSquareBrackets({ children: inner })
        } else if ((openDelim === "\\{" || openDelim === "{") && (closeDelim === "\\}" || closeDelim === "}")) {
          bracketNode = new MathCurlyBrackets({ children: inner })
        } else {
          const leftTxt = openDelim === "." ? "" : openDelim.replace(/^\\/, "")
          const rightTxt = closeDelim === "." ? "" : closeDelim.replace(/^\\/, "")
          if (leftTxt) out.push(new MathRun(leftTxt))
          out.push(...inner)
          if (rightTxt) out.push(new MathRun(rightTxt))
          i = rightEnd
          continue
        }
        i = pushWithScripts(bracketNode, rightEnd)
        continue
      }
    }

    // Backslash commands
    if (ch === "\\") {
      if (cleaned[i + 1] === "," || cleaned[i + 1] === ";" || cleaned[i + 1] === " " || cleaned[i + 1] === "!") {
        textBuf += cleaned[i + 1] === "!" ? "" : " "
        i += 2
        continue
      }
      if ("{}$%&#_".includes(cleaned[i + 1] || "")) {
        textBuf += cleaned[i + 1]
        i += 2
        continue
      }
      if (cleaned[i + 1] === "\\") {
        textBuf += " "
        i += 2
        continue
      }

      const cmdMatch = cleaned.slice(i).match(/^\\([a-zA-Z]+)/)
      if (!cmdMatch) {
        textBuf += ch
        i += 1
        continue
      }
      const cmd = cmdMatch[1]
      let afterCmd = i + cmdMatch[0].length
      while (afterCmd < cleaned.length && cleaned[afterCmd] === " ") afterCmd += 1

      if (cmd === "frac" || cmd === "dfrac" || cmd === "tfrac") {
        const num = readBalancedGroup(cleaned, afterCmd, "{", "}")
        if (num) {
          let denStart = num.end
          while (denStart < cleaned.length && cleaned[denStart] === " ") denStart += 1
          const den = readBalancedGroup(cleaned, denStart, "{", "}")
          if (den) {
            flushText()
            const fracNode = new MathFraction({
              numerator: parseLatexToMathComponents(num.content),
              denominator: parseLatexToMathComponents(den.content),
            })
            i = pushWithScripts(fracNode, den.end)
            continue
          }
        }
      }

      if (cmd === "sqrt") {
        let degGrp: { content: string; end: number } | null = null
        let radStart = afterCmd
        if (cleaned[radStart] === "[") {
          degGrp = readBalancedGroup(cleaned, radStart, "[", "]")
          if (degGrp) {
            radStart = degGrp.end
            while (radStart < cleaned.length && cleaned[radStart] === " ") radStart += 1
          }
        }
        const rad = readBalancedGroup(cleaned, radStart, "{", "}")
        if (rad) {
          flushText()
          const radNode = new MathRadical({
            degree: degGrp ? parseLatexToMathComponents(degGrp.content) : undefined,
            children: parseLatexToMathComponents(rad.content),
          })
          i = pushWithScripts(radNode, rad.end)
          continue
        }
      }

      if (cmd === "ce") {
        const grp = readBalancedGroup(cleaned, afterCmd, "{", "}")
        if (grp) {
          textBuf += formatMhchemToUnicode(grp.content)
          i = grp.end
          continue
        }
      }

      if (["text", "textbf", "textit", "textrm", "mathrm", "mathbf", "mathit", "mathsf", "operatorname", "vec", "hat", "bar", "overline", "underline"].includes(cmd)) {
        const grp = readBalancedGroup(cleaned, afterCmd, "{", "}")
        if (grp) {
          if (cmd === "vec") textBuf += `${grp.content}⃗`
          else if (cmd === "hat") textBuf += `${grp.content}̂`
          else if (cmd === "bar" || cmd === "overline") textBuf += `${grp.content}̄`
          else textBuf += formatMhchemPlainCheck(grp.content)
          i = grp.end
          continue
        }
      }

      if (cmd === "overset" || cmd === "underset") {
        const first = readBalancedGroup(cleaned, afterCmd, "{", "}")
        if (first) {
          let secondStart = first.end
          while (secondStart < cleaned.length && cleaned[secondStart] === " ") secondStart += 1
          const second = readBalancedGroup(cleaned, secondStart, "{", "}")
          if (second) {
            flushText()
            const base = parseLatexToMathComponents(second.content)
            const note = parseLatexToMathComponents(first.content)
            out.push(...base, new MathRun(" ("), ...note, new MathRun(")"))
            i = second.end
            continue
          }
        }
      }

      if (LATEX_SYMBOLS[cmd]) {
        const sym = LATEX_SYMBOLS[cmd]
        // Check if symbol has immediate subscript/superscript
        const nextCh = cleaned[afterCmd]
        if (nextCh === "_" || nextCh === "^") {
          flushText()
          i = pushWithScripts(new MathRun(sym), afterCmd)
          continue
        }
        textBuf += sym
        i = afterCmd
        continue
      }

      if (KNOWN_MATH_FUNCS.has(cmd)) {
        textBuf += cmd
        i = afterCmd
        continue
      }

      if (cmd === "left" || cmd === "right") {
        i = afterCmd
        continue
      }

      // Unknown LaTeX command: keep clean readable command word without raw backslash
      textBuf += cmd
      i = afterCmd
      continue
    }

    // Immediate subscript or superscript attached to preceding character/identifier
    if ((ch === "_" || ch === "^") && cleaned.slice(i, i + 2) !== "__") {
      // Split off the trailing single token from textBuf to serve as base
      const tokenMatch = textBuf.match(/([A-Za-z0-9\u0391-\u03C9]+)$/)
      let baseText = ""
      if (tokenMatch) {
        baseText = tokenMatch[1]
        textBuf = textBuf.slice(0, textBuf.length - baseText.length)
      }
      flushText()
      i = pushWithScripts(new MathRun(baseText || " "), i)
      continue
    }

    textBuf += ch
    i += 1
  }

  flushText()
  return out.length > 0 ? out : [new MathRun("")]
}

function formatMhchemPlainCheck(raw: string): string {
  return raw
    .replace(/\\circ/g, "°")
    .replace(/\\mu/g, "μ")
    .replace(/\\Omega/g, "Ω")
    .replace(/\\AA/g, "Å")
    .replace(/\\,/g, " ")
}

function appendProseWithMarkdown(
  target: ParagraphChild[],
  prose: string,
  baseOpts: { bold?: boolean; italics?: boolean; color?: string; size?: number }
) {
  if (!prose) return
  if (!prose.includes("*")) {
    target.push(
      new TextRun({
        text: prose,
        font: FONT_FAMILY,
        size: baseOpts.size ?? 20,
        bold: baseOpts.bold,
        italics: baseOpts.italics,
        color: baseOpts.color ?? "1E293B",
      })
    )
    return
  }
  const parts = prose.split(/(\*\*[^*\n]+?\*\*|(?<!\*)\*[^*\n]{1,60}?\*(?!\*))/g)
  for (const part of parts) {
    if (!part) continue
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      target.push(
        new TextRun({
          text: part.slice(2, -2),
          font: FONT_FAMILY,
          size: baseOpts.size ?? 20,
          bold: true,
          italics: baseOpts.italics,
          color: baseOpts.color ?? "1E293B",
        })
      )
    } else if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      target.push(
        new TextRun({
          text: part.slice(1, -1),
          font: FONT_FAMILY,
          size: baseOpts.size ?? 20,
          bold: baseOpts.bold,
          italics: true,
          color: baseOpts.color ?? "1E293B",
        })
      )
    } else {
      target.push(
        new TextRun({
          text: part.replace(/\*\*/g, ""),
          font: FONT_FAMILY,
          size: baseOpts.size ?? 20,
          bold: baseOpts.bold,
          italics: baseOpts.italics,
          color: baseOpts.color ?? "1E293B",
        })
      )
    }
  }
}

const MATH_SPLIT_RE = /(\$\$[\s\S]+?\$\$|\\ce\{[^}]+\}|\$[^$\n]+\$)/g

export function parseTextToWordElements(
  rawText: string,
  baseOpts: { bold?: boolean; italics?: boolean; color?: string; size?: number } = {}
): ParagraphChild[] {
  if (!rawText) return []
  const normalized = normalizeMathContent(String(rawText))
  const parts = normalized.split(MATH_SPLIT_RE)
  const children: ParagraphChild[] = []

  for (const part of parts) {
    if (!part) continue
    if (part.startsWith("$$") && part.endsWith("$$") && part.length > 4) {
      children.push(
        new DocxMath({
          children: parseLatexToMathComponents(part.slice(2, -2)),
        })
      )
    } else if (part.startsWith("\\ce{") && part.endsWith("}")) {
      children.push(
        new TextRun({
          text: formatMhchemToUnicode(part.slice(4, -1)),
          font: FONT_FAMILY,
          size: baseOpts.size ?? 20,
          bold: baseOpts.bold,
          color: baseOpts.color ?? "1E293B",
        })
      )
    } else if (part.startsWith("$") && part.endsWith("$") && part.length > 2) {
      children.push(
        new DocxMath({
          children: parseLatexToMathComponents(part.slice(1, -1)),
        })
      )
    } else {
      const lines = part.split(/\r?\n/)
      lines.forEach((line, idx) => {
        if (idx > 0) {
          children.push(new TextRun({ break: 1, font: FONT_FAMILY, size: baseOpts.size ?? 20 }))
        }
        appendProseWithMarkdown(children, line, baseOpts)
      })
    }
  }
  return children
}

function parseAssertionReasonClause(text: string): { assertion: string; reason: string } | null {
  if (!text) return null
  const cleanClause = (raw: string, labelRe: RegExp) => {
    const lines = raw
      .split(/\r?\n+/)
      .map((line) => line.replace(labelRe, "").trim())
      .filter(Boolean)
    const unique: string[] = []
    const seen = new Set<string>()
    for (const line of lines) {
      const key = line.toLowerCase().replace(/\s+/g, " ")
      if (!seen.has(key)) {
        seen.add(key)
        unique.push(line)
      }
    }
    return unique.join(" ")
  }
  const match = text.match(
    /(?:Assertion|Statement\s*1)\s*(?:\([Aa1]\))?\s*:\s*([\s\S]*?)(?:Reason|Statement\s*2)\s*(?:\([Rr2]\))?\s*:\s*([\s\S]*)$/i
  )
  if (match && match[1]?.trim() && match[2]?.trim()) {
    const assertion = cleanClause(
      match[1],
      /^(?:Assertion|Statement\s*1)\s*(?:\([Aa1]\))?\s*:\s*/i
    )
    const reason = cleanClause(
      match[2],
      /^(?:Reason|Statement\s*2)\s*(?:\([Rr2]\))?\s*:\s*/i
    )
    if (assertion && reason) return { assertion, reason }
  }
  return null
}

function getQuestionFormatKey(q: DocxExamQuestion): string {
  const canonical = normalizeFormatInput(q.questionFormat || q.type, q as any)
  return canonical === "mcq_single" ? "mcq" : canonical
}

function checkOptionIsCorrect(
  opt: string,
  index: number,
  correctAnswer: string | string[],
  isTF: boolean,
  allOptions?: string[]
): boolean {
  if (!correctAnswer) return false
  const opts = allOptions && allOptions.length > 0 ? allOptions : [opt]
  if (isTF) {
    const isFalse =
      String(correctAnswer).toLowerCase().includes("false") || correctAnswer === "Option B"
    return opt.trim().toLowerCase() === (isFalse ? "false" : "true")
  }
  if (Array.isArray(correctAnswer)) {
    const resolved = resolveMultiOptionAnswers(correctAnswer, opts) || []
    const normOpt = normalizeCompareText(opt)
    if (resolved.some((r) => normalizeCompareText(r) === normOpt)) return true
    const letter = ["A", "B", "C", "D"][index]
    return Boolean(letter && correctAnswer.some((c) => String(c).trim().toUpperCase() === letter))
  }
  const resolvedSingle = resolveSingleOptionAnswer(correctAnswer, opts)
  if (resolvedSingle && normalizeCompareText(resolvedSingle) === normalizeCompareText(opt)) {
    return true
  }
  if (normalizeCompareText(opt) === normalizeCompareText(String(correctAnswer))) return true
  const letter = ["A", "B", "C", "D"][index]
  if (String(correctAnswer).trim().toUpperCase() === letter) return true
  if (String(correctAnswer).trim().toLowerCase() === `option ${letter.toLowerCase()}`) return true
  return false
}

function getCorrectAnswerSummary(q: DocxExamQuestion): string {
  const qFormat = getQuestionFormatKey(q)
  if (qFormat === "coding") return "Test Cases"
  if (qFormat === "descriptive") return "Model Answer"
  if (qFormat === "fib") {
    if (Array.isArray(q.blanks) && q.blanks.length > 0) {
      return q.blanks
        .map((b, i) => (q.blanks!.length > 1 ? `(${i + 1}) ${b.answer}` : b.answer))
        .join(", ")
    }
    return Array.isArray(q.correctAnswer)
      ? q.correctAnswer.join(", ")
      : String(q.correctAnswer || "-")
  }
  if (Array.isArray(q.correctAnswer)) {
    const opts = q.options || []
    return q.correctAnswer
      .map((c) => {
        const idx = opts.findIndex(
          (o) => o.trim().toLowerCase() === String(c).trim().toLowerCase()
        )
        return idx !== -1
          ? `(${["A", "B", "C", "D"][idx]})`
          : `(${String(c).trim().toUpperCase()})`
      })
      .join(", ")
  }
  if (qFormat === "true_false") {
    const isFalse =
      String(q.correctAnswer).toLowerCase().includes("false") || q.correctAnswer === "Option B"
    return isFalse ? "False" : "True"
  }
  const opts = q.options || []
  for (let i = 0; i < opts.length; i++) {
    if (checkOptionIsCorrect(opts[i], i, q.correctAnswer, false, opts)) {
      return ["(A)", "(B)", "(C)", "(D)"][i] || `(${i + 1})`
    }
  }
  const trimmed = String(q.correctAnswer || "").trim().toUpperCase()
  if (["A", "B", "C", "D"].includes(trimmed)) return `(${trimmed})`
  if (trimmed.startsWith("OPTION ")) return `(${trimmed.replace("OPTION ", "")})`
  return q.correctAnswer ? `(${q.correctAnswer})` : "-"
}

function getFormatBadgeLabel(q: DocxExamQuestion): string {
  const fmt = getQuestionFormatKey(q)
  if (fmt === "true_false") return "True / False"
  if (fmt === "assertion" || parseAssertionReasonClause(q.questionText)) return "Assertion & Reason"
  if (fmt === "coding") return "Coding Challenge"
  if (fmt === "coding_mcq" || q.codeSnippet) {
    return q.codeLanguage ? `Coding Output (${q.codeLanguage.toUpperCase()})` : "Coding Output"
  }
  if (fmt === "mcq_multi") return "Multiple Correct MCQ"
  if (fmt === "descriptive") return "Descriptive"
  if (fmt === "diagram" || q.questionImage) return "Diagram / Visual"
  if (fmt === "fib") return "Fill in the Blank"
  return "MCQ"
}

/**
 * Rasterizes inline SVG or loads data URI / URL image to a crisp PNG Uint8Array
 * sized proportionally for Microsoft Word embedding.
 */
export async function resolveBrowserImageForDocx(
  rawSrc: string,
  maxWidthPx: number
): Promise<ResolvedDocxImage | null> {
  if (typeof window === "undefined" || typeof document === "undefined") return null
  const src = String(rawSrc || "").trim()
  if (!src) return null

  const isInlineSvg = src.toLowerCase().startsWith("<svg")
  let imgSrc = src
  let revokeUrl = ""

  try {
    if (isInlineSvg) {
      const svgWithNs = src.includes("xmlns=")
        ? src
        : src.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"')
      const blob = new Blob([svgWithNs], { type: "image/svg+xml;charset=utf-8" })
      imgSrc = URL.createObjectURL(blob)
      revokeUrl = imgSrc
    }

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.crossOrigin = "anonymous"
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error("Image load failed"))
      el.src = imgSrc
    })

    // Determine natural aspect ratio safely (SVGs sometimes report 0 without viewBox width/height)
    let natW = img.naturalWidth || 420
    let natH = img.naturalHeight || 280
    if (isInlineSvg) {
      const vb = src.match(/viewBox\s*=\s*["']\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)\s*["']/i)
      if (vb) {
        natW = Math.max(10, parseFloat(vb[1]) || natW)
        natH = Math.max(10, parseFloat(vb[2]) || natH)
      }
    }

    const displayWidth = Math.min(maxWidthPx, Math.max(120, Math.round(natW)))
    const displayHeight = Math.max(40, Math.round((displayWidth * natH) / natW))

    const scale = 2
    const canvas = document.createElement("canvas")
    canvas.width = displayWidth * scale
    canvas.height = displayHeight * scale
    const ctx = canvas.getContext("2d")
    if (!ctx) return null
    ctx.fillStyle = "#FFFFFF"
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/png")
    )
    canvas.width = 0
    canvas.height = 0
    if (!blob) return null
    const buf = await blob.arrayBuffer()
    return {
      data: new Uint8Array(buf),
      width: displayWidth,
      height: displayHeight,
      type: "png",
    }
  } catch {
    return null
  } finally {
    if (revokeUrl) URL.revokeObjectURL(revokeUrl)
  }
}

function thinBorder(color = "CBD5E1", size = 4) {
  return {
    style: BorderStyle.SINGLE,
    size,
    color,
  }
}

function allBorders(color = "CBD5E1", size = 4) {
  return {
    top: thinBorder(color, size),
    bottom: thinBorder(color, size),
    left: thinBorder(color, size),
    right: thinBorder(color, size),
  }
}

const NO_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
}

export async function buildExamDocxBytes(options: ExportExamDocxOptions): Promise<Uint8Array> {
  const {
    questions,
    examTitle,
    instituteName,
    subject,
    examTarget,
    grade,
    durationMinutes = 60,
    printMode,
    showAnswerKeyGrid = true,
    paperLayoutMode,
    formatOrder,
    topicOrder,
    customSectionOrder,
    customRowOrder,
    imageResolver = resolveBrowserImageForDocx,
  } = options

  const isTeacher = printMode === "teacher"
  const cleanInstitute =
    instituteName && !instituteName.toLowerCase().includes("progrentures")
      ? instituteName.trim()
      : "COACHING INSTITUTE"
  const resolvedTitle =
    examTitle?.trim() || `${examTarget.replace(/_/g, " ").trim()} ${subject} Mock Examination`
  const gradeText = String(grade || "").trim()
  const gradeLabel =
    /^(1[0-2]|[1-9])(th)?$/i.test(gradeText) || gradeText.toLowerCase() === "both"
      ? "Grade / Class"
      : "Stage / Level"
  const gradeValue =
    gradeText.toLowerCase() === "both"
      ? "Class 11 & 12"
      : /^(1[0-2]|[1-9])(th)?$/i.test(gradeText)
        ? `Class ${gradeText}`
        : gradeText || "General"

  const sectionGroups = paperLayoutMode
    ? groupQuestionsForPaper(questions, {
        layoutMode: paperLayoutMode,
        formatOrder,
        topicOrder,
        customSectionOrder,
        customRowOrder,
        normalizeFormat: (q) => getQuestionFormatKey(q),
        fallbackTopic: subject || examTarget || "General",
      })
    : null

  const orderedQuestions = sectionGroups
    ? sectionGroups.flatMap((sec) => sec.subsections.flatMap((sub) => sub.questions))
    : questions
  const totalMarks = orderedQuestions.reduce((sum, q) => sum + (Number(q.marks) || 4), 0)
  const hasMultipleSectionHeaders =
    Boolean(sectionGroups) &&
    ((sectionGroups?.length || 0) > 1 || (sectionGroups?.[0]?.subsections.length || 0) > 1)

  // Pre-resolve all images in parallel batches
  const imageCache = new Map<string, ResolvedDocxImage | null>()
  const uniqueImages: Array<{ src: string; maxWidth: number }> = []
  const seenKeys = new Set<string>()
  for (const q of orderedQuestions) {
    if (q.questionImage?.trim()) {
      const k = `s::${q.questionImage.trim()}`
      if (!seenKeys.has(k)) {
        seenKeys.add(k)
        uniqueImages.push({ src: q.questionImage.trim(), maxWidth: 380 })
      }
    }
    if (Array.isArray(q.optionImages)) {
      for (const optImg of q.optionImages) {
        if (optImg?.trim()) {
          const k = `o::${optImg.trim()}`
          if (!seenKeys.has(k)) {
            seenKeys.add(k)
            uniqueImages.push({ src: optImg.trim(), maxWidth: 180 })
          }
        }
      }
    }
  }
  await Promise.all(
    uniqueImages.map(async (item) => {
      const resolved = await imageResolver(item.src, item.maxWidth)
      const cacheKey = `${item.maxWidth === 380 ? "s" : "o"}::${item.src}`
      imageCache.set(cacheKey, resolved)
    })
  )

  const docChildren: Array<Paragraph | Table> = []

  // ─── Exam Header ───
  docChildren.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40 },
      children: [
        new TextRun({
          text: cleanInstitute.toUpperCase(),
          bold: true,
          size: 32,
          font: FONT_FAMILY,
          color: "0F172A",
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40 },
      children: [
        new TextRun({
          text: `${examTarget.replace(/_/g, " ").trim().toUpperCase()} EXAMINATION PREPARATION & ASSESSMENT`,
          bold: true,
          size: 20,
          font: FONT_FAMILY,
          color: "334155",
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
      border: { bottom: thinBorder("0F172A", 12) },
      children: [
        new TextRun({
          text: resolvedTitle,
          bold: true,
          size: 24,
          font: FONT_FAMILY,
          color: "0F172A",
        }),
      ],
    })
  )

  if (isTeacher) {
    docChildren.push(
      new Table({
        width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
                borders: allBorders("059669", 6),
                shading: { type: ShadingType.CLEAR, fill: "ECFDF5" },
                margins: { top: 80, bottom: 80, left: 120, right: 120 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new TextRun({
                        text: "OFFICIAL TEACHER & COACHING COPY — ANSWER KEY & COMPLETE SOLUTIONS",
                        bold: true,
                        size: 18,
                        font: FONT_FAMILY,
                        color: "065F46",
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
      new Paragraph({ spacing: { after: 80 }, children: [] })
    )
  }

  // ─── Meta Info Strip ───
  const metaCell = (label: string, value: string, widthPct: number) =>
    new TableCell({
      width: { size: widthPct, type: WidthType.DXA },
      borders: allBorders("CBD5E1", 4),
      shading: { type: ShadingType.CLEAR, fill: "F8FAFC" },
      margins: { top: 70, bottom: 70, left: 100, right: 100 },
      children: [
        new Paragraph({
          children: [
            new TextRun({ text: `${label}: `, size: 18, color: "64748B", font: FONT_FAMILY }),
            new TextRun({ text: value, bold: true, size: 18, color: "0F172A", font: FONT_FAMILY }),
          ],
        }),
      ],
    })

  const metaColW = Math.floor(CONTENT_WIDTH_DXA / 4)
  docChildren.push(
    new Table({
      width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
      rows: [
        new TableRow({
          children: [
            metaCell("Subject", subject || "General", metaColW),
            metaCell(gradeLabel, gradeValue, metaColW),
            metaCell("Time Allowed", `${durationMinutes} Min`, metaColW),
            metaCell("Total Marks", `${totalMarks}`, CONTENT_WIDTH_DXA - metaColW * 3),
          ],
        }),
      ],
    }),
    new Paragraph({ spacing: { after: 90 }, children: [] })
  )

  // ─── Student Fill-in Box (Aspirant Copy) ───
  if (!isTeacher) {
    const halfW = Math.floor(CONTENT_WIDTH_DXA / 2)
    const thirdW = Math.floor(CONTENT_WIDTH_DXA / 3)
    const fillCell = (text: string, w: number, colSpan = 1) =>
      new TableCell({
        width: { size: w, type: WidthType.DXA },
        columnSpan: colSpan,
        borders: allBorders("CBD5E1", 4),
        margins: { top: 70, bottom: 70, left: 100, right: 100 },
        children: [
          new Paragraph({
            children: [
              new TextRun({ text, bold: true, size: 18, font: FONT_FAMILY, color: "1E293B" }),
            ],
          }),
        ],
      })

    docChildren.push(
      new Table({
        width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
        rows: [
          new TableRow({
            children: [
              fillCell("Aspirant Name: ____________________________", halfW),
              fillCell("Roll No / ID: __________________________", CONTENT_WIDTH_DXA - halfW),
            ],
          }),
          new TableRow({
            children: [
              fillCell("Batch: ___________________", thirdW),
              fillCell("Date: ____________________", thirdW),
              fillCell("Invigilator Sign: ____________", CONTENT_WIDTH_DXA - thirdW * 2),
            ],
          }),
        ],
      }),
      new Paragraph({ spacing: { after: 90 }, children: [] })
    )
  }

  // ─── General Instructions Box ───
  const instructionLines = [
    `1. This question paper contains ${orderedQuestions.length} questions. All questions are compulsory.`,
    "2. Each question carries marks as indicated. Wrong answers carry negative marking where applicable.",
    ...(isTeacher
      ? ["3. This reference guide contains the answer key and step-by-step derivations for faculty discussion."]
      : [
          "3. Darken or mark only one response for each objective question clearly.",
          "4. Use the blank space in margins for rough work.",
        ]),
  ]
  docChildren.push(
    new Table({
      width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
              borders: allBorders("CBD5E1", 4),
              shading: { type: ShadingType.CLEAR, fill: "F8FAFC" },
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: [
                new Paragraph({
                  spacing: { after: 40 },
                  children: [
                    new TextRun({
                      text: "GENERAL INSTRUCTIONS:",
                      bold: true,
                      size: 18,
                      font: FONT_FAMILY,
                      color: "0F172A",
                    }),
                  ],
                }),
                ...instructionLines.map(
                  (line) =>
                    new Paragraph({
                      spacing: { after: 20 },
                      children: [
                        new TextRun({ text: line, size: 17, font: FONT_FAMILY, color: "334155" }),
                      ],
                    })
                ),
              ],
            }),
          ],
        }),
      ],
    }),
    new Paragraph({ spacing: { after: 140 }, children: [] })
  )

  // ─── Teacher Copy: Quick Master Answer Key Grid ───
  if (isTeacher && showAnswerKeyGrid && orderedQuestions.length > 0) {
    docChildren.push(
      new Paragraph({
        spacing: { before: 60, after: 60 },
        children: [
          new TextRun({
            text: `QUICK MASTER ANSWER KEY (TOTAL: ${orderedQuestions.length} QUESTIONS)`,
            bold: true,
            size: 19,
            font: FONT_FAMILY,
            color: "065F46",
          }),
        ],
      })
    )
    const cols = 10
    const colW = Math.floor(CONTENT_WIDTH_DXA / cols)
    const gridRows: TableRow[] = []
    for (let r = 0; r < orderedQuestions.length; r += cols) {
      const cells: TableCell[] = []
      for (let c = 0; c < cols; c++) {
        const idx = r + c
        const q = orderedQuestions[idx]
        cells.push(
          new TableCell({
            width: { size: c === cols - 1 ? CONTENT_WIDTH_DXA - colW * (cols - 1) : colW, type: WidthType.DXA },
            borders: allBorders("6EE7B7", 4),
            shading: { type: ShadingType.CLEAR, fill: q ? "FFFFFF" : "F8FAFC" },
            margins: { top: 40, bottom: 40, left: 30, right: 30 },
            children: q
              ? [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new TextRun({ text: `Q.${idx + 1}`, size: 15, color: "64748B", font: FONT_FAMILY }),
                    ],
                  }),
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new TextRun({
                        text: getCorrectAnswerSummary(q),
                        bold: true,
                        size: 16,
                        color: "065F46",
                        font: FONT_FAMILY,
                      }),
                    ],
                  }),
                ]
              : [new Paragraph({ children: [] })],
          })
        )
      }
      gridRows.push(new TableRow({ children: cells }))
    }
    docChildren.push(
      new Table({
        width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
        rows: gridRows,
      }),
      new Paragraph({ spacing: { after: 180 }, children: [] })
    )
  }

  // ─── Helper to render one question block cleanly ───
  const appendQuestion = (q: DocxExamQuestion, qNumber: number) => {
    const qFmt = getQuestionFormatKey(q)
    const isTF = qFmt === "true_false"
    const isDescriptive = qFmt === "descriptive"
    const isCodingProblem = qFmt === "coding"
    const parsedAR = parseAssertionReasonClause(q.questionText)
    const badge = getFormatBadgeLabel(q)
    const marksText = `[+${q.marks || 4}${q.negativeMark ? `, -${q.negativeMark}` : ""}]`

    // Question Header line
    docChildren.push(
      new Paragraph({
        keepNext: true,
        spacing: { before: 140, after: 50 },
        children: [
          new TextRun({
            text: `Q${qNumber}. `,
            bold: true,
            size: 21,
            font: FONT_FAMILY,
            color: "0F172A",
          }),
          new TextRun({
            text: `[${badge}]`,
            bold: true,
            size: 17,
            font: FONT_FAMILY,
            color: "324158",
          }),
          ...(q.chapter
            ? [
                new TextRun({
                  text: `  (${q.chapter})`,
                  size: 17,
                  font: FONT_FAMILY,
                  color: "64748B",
                }),
              ]
            : []),
          new TextRun({
            text: `   ${marksText}`,
            bold: true,
            size: 17,
            font: FONT_FAMILY,
            color: "1E293B",
          }),
          ...(isTeacher && q.pyqReference
            ? [
                new TextRun({
                  text: `   • ${q.pyqReference}`,
                  size: 16,
                  font: FONT_FAMILY,
                  color: "065F46",
                }),
              ]
            : []),
        ],
      })
    )

    // Statement or Assertion/Reason Boxes
    if (parsedAR) {
      const arBox = (label: string, body: string) =>
        new Table({
          width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
                  borders: {
                    top: thinBorder("CBD5E1", 4),
                    bottom: thinBorder("CBD5E1", 4),
                    right: thinBorder("CBD5E1", 4),
                    left: thinBorder("324158", 18),
                  },
                  shading: { type: ShadingType.CLEAR, fill: "EAF0F8" },
                  margins: { top: 60, bottom: 60, left: 110, right: 100 },
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: `${label}: `,
                          bold: true,
                          size: 19,
                          font: FONT_FAMILY,
                          color: "324158",
                        }),
                        ...parseTextToWordElements(body, { size: 19, color: "0F172A" }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
          ],
        })
      docChildren.push(
        arBox("Assertion (A)", parsedAR.assertion),
        new Paragraph({ spacing: { after: 40 }, children: [] }),
        arBox("Reason (R)", parsedAR.reason),
        new Paragraph({ spacing: { after: 60 }, children: [] })
      )
    } else {
      docChildren.push(
        new Paragraph({
          spacing: { after: 70 },
          children: parseTextToWordElements(q.questionText, { size: 20, color: "0F172A" }),
        })
      )
    }

    // Code snippet block
    if (q.codeSnippet) {
      docChildren.push(
        new Table({
          width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
                  borders: allBorders("334155", 4),
                  shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
                  margins: { top: 70, bottom: 70, left: 120, right: 120 },
                  children: q.codeSnippet.split(/\r?\n/).map(
                    (codeLine) =>
                      new Paragraph({
                        spacing: { after: 10 },
                        children: [
                          new TextRun({
                            text: codeLine || " ",
                            font: "Consolas",
                            size: 17,
                            color: "0F172A",
                          }),
                        ],
                      })
                  ),
                }),
              ],
            }),
          ],
        }),
        new Paragraph({ spacing: { after: 60 }, children: [] })
      )
    }

    // Question diagram image
    if (q.questionImage?.trim()) {
      const resolved = imageCache.get(`s::${q.questionImage.trim()}`)
      if (resolved) {
        docChildren.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 40, after: 80 },
            children: [
              new ImageRun({
                type: resolved.type,
                data: resolved.data,
                transformation: { width: resolved.width, height: resolved.height },
              }),
            ],
          })
        )
      }
    }

    // Options A–D (2x2 grid matching PDF)
    const displayOptions = isTF ? ["True", "False"] : Array.isArray(q.options) ? q.options : []
    if (!isDescriptive && !isCodingProblem && qFmt !== "fib" && displayOptions.length > 0) {
      const halfW = Math.floor(CONTENT_WIDTH_DXA / 2)
      const optRows: TableRow[] = []
      for (let oi = 0; oi < displayOptions.length; oi += 2) {
        const pairCells: TableCell[] = []
        for (let k = 0; k < 2; k++) {
          const idx = oi + k
          const opt = displayOptions[idx]
          if (opt === undefined) {
            pairCells.push(
              new TableCell({
                width: { size: k === 1 ? CONTENT_WIDTH_DXA - halfW : halfW, type: WidthType.DXA },
                borders: NO_BORDERS,
                children: [new Paragraph({ children: [] })],
              })
            )
            continue
          }
          const letter = ["A", "B", "C", "D"][idx] || String(idx + 1)
          const isRight = isTeacher && checkOptionIsCorrect(opt, idx, q.correctAnswer, isTF, displayOptions)
          const optImg = q.optionImages?.[idx]?.trim()
            ? imageCache.get(`o::${q.optionImages[idx].trim()}`)
            : null

          const cellChildren: Paragraph[] = []
          if (optImg) {
            cellChildren.push(
              new Paragraph({
                spacing: { after: 30 },
                children: [
                  new ImageRun({
                    type: optImg.type,
                    data: optImg.data,
                    transformation: { width: optImg.width, height: optImg.height },
                  }),
                ],
              })
            )
          }
          cellChildren.push(
            new Paragraph({
              children: [
                new TextRun({
                  text: `(${letter}) `,
                  bold: true,
                  size: 19,
                  font: FONT_FAMILY,
                  color: isRight ? "065F46" : "1E293B",
                }),
                ...parseTextToWordElements(opt, {
                  size: 19,
                  bold: isRight,
                  color: isRight ? "065F46" : "1E293B",
                }),
                ...(isRight
                  ? [
                      new TextRun({
                        text: "   ✓ Correct",
                        bold: true,
                        size: 16,
                        font: FONT_FAMILY,
                        color: "059669",
                      }),
                    ]
                  : []),
              ],
            })
          )
          pairCells.push(
            new TableCell({
              width: { size: k === 1 ? CONTENT_WIDTH_DXA - halfW : halfW, type: WidthType.DXA },
              verticalAlign: VerticalAlign.CENTER,
              borders: allBorders(isRight ? "10B981" : "E2E8F0", 4),
              shading: { type: ShadingType.CLEAR, fill: isRight ? "ECFDF5" : "FFFFFF" },
              margins: { top: 55, bottom: 55, left: 95, right: 85 },
              children: cellChildren,
            })
          )
        }
        optRows.push(new TableRow({ children: pairCells }))
      }
      docChildren.push(
        new Table({
          width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
          rows: optRows,
        })
      )
    } else if (qFmt === "fib" && displayOptions.length > 0) {
      // Objective FIB with 4 choices
      const lineChildren: ParagraphChild[] = []
      displayOptions.forEach((opt, idx) => {
        const letter = ["A", "B", "C", "D"][idx] || String(idx + 1)
        const isRight = isTeacher && checkOptionIsCorrect(opt, idx, q.correctAnswer, false, displayOptions)
        lineChildren.push(
          new TextRun({
            text: `${idx > 0 ? "      " : ""}(${letter}) `,
            bold: true,
            size: 19,
            font: FONT_FAMILY,
            color: isRight ? "065F46" : "1E293B",
          }),
          ...parseTextToWordElements(opt, {
            size: 19,
            bold: isRight,
            color: isRight ? "065F46" : "1E293B",
          }),
          ...(isRight
            ? [new TextRun({ text: " ✓", bold: true, size: 17, color: "059669", font: FONT_FAMILY })]
            : [])
        )
      })
      docChildren.push(new Paragraph({ spacing: { after: 50 }, children: lineChildren }))
    } else if (isDescriptive) {
      if (isTeacher) {
        if (q.modelAnswer) {
          docChildren.push(
            new Paragraph({
              spacing: { before: 40, after: 30 },
              children: [
                new TextRun({
                  text: "Model Answer: ",
                  bold: true,
                  size: 18,
                  font: FONT_FAMILY,
                  color: "065F46",
                }),
                ...parseTextToWordElements(q.modelAnswer, { size: 18, color: "1E293B" }),
              ],
            })
          )
        }
        if (Array.isArray(q.rubric) && q.rubric.length > 0) {
          for (const item of q.rubric) {
            docChildren.push(
              new Paragraph({
                spacing: { after: 15 },
                indent: { left: 260 },
                children: [
                  new TextRun({ text: `• ${item}`, size: 17, font: FONT_FAMILY, color: "334155" }),
                ],
              })
            )
          }
        }
      } else {
        for (let ln = 0; ln < 4; ln++) {
          docChildren.push(
            new Paragraph({
              spacing: { after: 160 },
              border: { bottom: thinBorder("CBD5E1", 4) },
              children: [],
            })
          )
        }
      }
    }

    // Teacher Solution Box
    if (isTeacher && !isDescriptive && !isCodingProblem) {
      docChildren.push(
        new Paragraph({ spacing: { after: 30 }, children: [] }),
        new Table({
          width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
                  borders: {
                    top: thinBorder("CBD5E1", 4),
                    bottom: thinBorder("CBD5E1", 4),
                    right: thinBorder("CBD5E1", 4),
                    left: thinBorder("059669", 18),
                  },
                  shading: { type: ShadingType.CLEAR, fill: "F8FAFC" },
                  margins: { top: 55, bottom: 55, left: 110, right: 95 },
                  children: [
                    new Paragraph({
                      spacing: { after: 25 },
                      children: [
                        new TextRun({
                          text: `Correct Answer: ${getCorrectAnswerSummary(q)}   |   Step-by-Step Solution:`,
                          bold: true,
                          size: 17,
                          font: FONT_FAMILY,
                          color: "065F46",
                        }),
                      ],
                    }),
                    new Paragraph({
                      children: parseTextToWordElements(
                        q.explanation || "No explanation provided for this question.",
                        { size: 18, color: "334155" }
                      ),
                    }),
                  ],
                }),
              ],
            }),
          ],
        })
      )
    }

    // Subtle divider between questions
    docChildren.push(
      new Paragraph({
        spacing: { after: 60 },
        border: { bottom: thinBorder("E2E8F0", 4) },
        children: [],
      })
    )
  }

  // ─── Render Grouped Sections or Flat Sequence ───
  if (sectionGroups && hasMultipleSectionHeaders) {
    let runningNumber = 1
    sectionGroups.forEach((sec, secIdx) => {
      const secLetter = String.fromCharCode(65 + (secIdx % 26))
      docChildren.push(
        new Paragraph({ spacing: { before: secIdx > 0 ? 180 : 40, after: 0 }, children: [] }),
        new Table({
          width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: Math.round(CONTENT_WIDTH_DXA * 0.72), type: WidthType.DXA },
                  borders: {
                    top: thinBorder("0F172A", 8),
                    bottom: thinBorder("0F172A", 8),
                    left: thinBorder("0F172A", 8),
                    right: { style: BorderStyle.NONE, size: 0, color: "F1F5F9" },
                  },
                  shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
                  margins: { top: 80, bottom: 80, left: 120, right: 80 },
                  children: [
                    new Paragraph({
                      keepNext: true,
                      children: [
                        new TextRun({
                          text: /^(?:section|part)\b/i.test(sec.title.trim())
                            ? sec.title.toUpperCase()
                            : `SECTION ${secLetter} — ${sec.title.toUpperCase()}`,
                          bold: true,
                          size: 21,
                          font: FONT_FAMILY,
                          color: "0F172A",
                        }),
                      ],
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: CONTENT_WIDTH_DXA - Math.round(CONTENT_WIDTH_DXA * 0.72), type: WidthType.DXA },
                  borders: {
                    top: thinBorder("0F172A", 8),
                    bottom: thinBorder("0F172A", 8),
                    left: { style: BorderStyle.NONE, size: 0, color: "F1F5F9" },
                    right: thinBorder("0F172A", 8),
                  },
                  shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
                  verticalAlign: VerticalAlign.CENTER,
                  margins: { top: 80, bottom: 80, left: 60, right: 120 },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.RIGHT,
                      keepNext: true,
                      children: [
                        new TextRun({
                          text: `${sec.count} Question${sec.count === 1 ? "" : "s"} · ${sec.marks} Marks`,
                          bold: true,
                          size: 17,
                          font: FONT_FAMILY,
                          color: "334155",
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
          ],
        })
      )

      for (const sub of sec.subsections) {
        const showSubHeader =
          sec.subsections.length > 1 || Boolean(topicOrder && topicOrder.length > 1)
        if (showSubHeader) {
          docChildren.push(
            new Paragraph({
              keepNext: true,
              spacing: { before: 140, after: 40 },
              border: { bottom: thinBorder("94A3B8", 6) },
              children: [
                new TextRun({
                  text: sub.title.toUpperCase(),
                  bold: true,
                  size: 19,
                  font: FONT_FAMILY,
                  color: "1E293B",
                }),
                new TextRun({
                  text: `   (${sub.count} Q)`,
                  size: 17,
                  font: FONT_FAMILY,
                  color: "64748B",
                }),
              ],
            })
          )
        }
        for (const q of sub.questions) {
          appendQuestion(q, runningNumber)
          runningNumber += 1
        }
      }
    })
  } else {
    orderedQuestions.forEach((q, idx) => appendQuestion(q, idx + 1))
  }

  // ─── End Marker ───
  docChildren.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 220, after: 40 },
      children: [
        new TextRun({
          text: "*** END OF QUESTION PAPER ***",
          bold: true,
          size: 18,
          font: FONT_FAMILY,
          color: "475569",
        }),
      ],
    })
  )

  const doc = new Document({
    creator: cleanInstitute,
    title: resolvedTitle,
    description: `${isTeacher ? "Teacher Copy" : "Aspirant Copy"} — ${resolvedTitle}`,
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 }, // A4
            margin: { top: 864, bottom: 864, left: 936, right: 936 },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                border: { top: thinBorder("CBD5E1", 4) },
                spacing: { before: 60 },
                children: [
                  new TextRun({
                    text: `${cleanInstitute}  ·  ${resolvedTitle}  ·  Page `,
                    size: 15,
                    font: FONT_FAMILY,
                    color: "64748B",
                  }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    size: 15,
                    font: FONT_FAMILY,
                    color: "64748B",
                  }),
                  new TextRun({ text: " of ", size: 15, font: FONT_FAMILY, color: "64748B" }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    size: 15,
                    font: FONT_FAMILY,
                    color: "64748B",
                  }),
                ],
              }),
            ],
          }),
        },
        children: docChildren,
      },
    ],
  })

  const arrayBuffer = await Packer.toArrayBuffer(doc)
  return new Uint8Array(arrayBuffer)
}

export async function downloadExamDocx(options: ExportExamDocxOptions): Promise<string> {
  const bytes = await buildExamDocxBytes(options)
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  })
  const safeName = (options.examTitle || options.examTarget || "Exam_Paper")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60)
  const suffix = options.printMode === "teacher" ? "Teacher_Solutions" : "Aspirant_Copy"
  const filename = `${safeName || "Exam_Paper"}_${suffix}.docx`

  const url = URL.createObjectURL(blob)
  try {
    const a = document.createElement("a")
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return filename
}
