"use client"

import React, { memo } from "react"
import katex from "katex"
import "katex/dist/katex.min.css"
import "katex/contrib/mhchem"
import { MATH_DELIMITED_REGEX, normalizeMathContent } from "@/lib/mathFormat"

interface MathRendererProps {
  content: string
  className?: string
}

const MATH_REGEX = MATH_DELIMITED_REGEX

function isStandaloneFormula(value: string): boolean {
  return /^[-+]?\\(?:ce|frac|sqrt|dfrac|tfrac|binom|text|mathrm|mathbf|vec|hat|bar|sin|cos|tan|log|ln|lim|sum|int|prod|left|right|times|cdot|pm|leq?|geq?|neq|approx|infty|alpha|beta|gamma|delta|Delta|epsilon|varepsilon|theta|Theta|lambda|Lambda|mu|pi|rho|sigma|phi|Phi|omega|Omega|rightarrow|leftarrow|rightleftharpoons|xrightarrow|xleftarrow|begin\{(?:bmatrix|pmatrix|vmatrix|Vmatrix|matrix|cases))\b/.test(
    value.trim()
  )
}

const formulaCache = new Map<string, string>()

function renderFormula(formula: string, displayMode: boolean): string {
  // KaTeX rejects consecutive underscores (___) as double subscript errors and prints raw red text.
  // Convert fill-in-the-blank markers inside math expressions into crisp underline blanks.
  const trimmed = formula
    .trim()
    .replace(/_{2,}/g, "\\underline{\\hspace{1.4em}}")
    .replace(/\\\\'/g, "'")
  const cacheKey = `${displayMode ? "d" : "i"}:${trimmed}`
  const cached = formulaCache.get(cacheKey)
  if (cached) return cached

  let html: string
  try {
    html = katex.renderToString(trimmed, {
      displayMode,
      throwOnError: false,
      strict: "ignore",
      trust: true,
    })
  } catch {
    html = trimmed
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;")
  }

  if (formulaCache.size > 800) formulaCache.clear()
  formulaCache.set(cacheKey, html)
  return html
}

export const MathRenderer = memo(function MathRenderer({ content, className = "" }: MathRendererProps) {
  if (!content) return null

  const normalized = normalizeMathContent(content)
  const parts = normalized.split(MATH_REGEX)

  return (
    <div className={`leading-relaxed text-sm ${className}`}>
      {parts.map((part, index) => {
        if (!part) return null

        // Display math: $$ ... $$
        if (part.startsWith("$$") && part.endsWith("$$")) {
          return (
            <div
              key={index}
              className="my-3 overflow-x-auto rounded-xl bg-slate-50/80 border border-slate-200/60 px-4 py-2 text-center shadow-2xs dark:bg-white/5"
              dangerouslySetInnerHTML={{
                __html: renderFormula(part.slice(2, -2), true),
              }}
            />
          )
        }

        // Inline chemistry: \ce{ ... }
        if (part.startsWith("\\ce{") && part.endsWith("}")) {
          return (
            <span
              key={index}
              className="inline text-slate-900 dark:text-slate-100 align-baseline"
              dangerouslySetInnerHTML={{
                __html: renderFormula(part, false),
              }}
            />
          )
        }

        // Inline math: $ ... $
        if (part.startsWith("$") && part.endsWith("$")) {
          const innerMath = part.slice(1, -1)
          const isMatrixOrEnv = /\\begin\{(?:bmatrix|pmatrix|vmatrix|Vmatrix|matrix|smallmatrix|cases|aligned|array)\}/.test(
            innerMath
          )

          if (isMatrixOrEnv) {
            return (
              <span
                key={index}
                className="mx-1 inline-flex items-center overflow-x-auto max-w-full rounded-lg border border-slate-200/80 bg-slate-50/90 px-2 py-1 text-slate-900 align-middle shadow-2xs dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-100"
                dangerouslySetInnerHTML={{
                  __html: renderFormula(innerMath, false),
                }}
              />
            )
          }

          return (
            <span
              key={index}
              className="inline text-slate-900 dark:text-slate-100 align-baseline"
              dangerouslySetInnerHTML={{
                __html: renderFormula(innerMath, false),
              }}
            />
          )
        }

        // Raw matrix or environment without dollar signs
        if (
          /^\\begin\{(?:bmatrix|pmatrix|vmatrix|Vmatrix|matrix|smallmatrix|cases|aligned|array)\}/.test(
            part.trim()
          )
        ) {
          return (
            <div
              key={index}
              className="my-3 overflow-x-auto rounded-xl bg-slate-50/90 border border-slate-200/80 px-4 py-2.5 text-center shadow-2xs dark:border-slate-800 dark:bg-slate-900/60"
              dangerouslySetInnerHTML={{
                __html: renderFormula(part, true),
              }}
            />
          )
        }

        if (isStandaloneFormula(part)) {
          return (
            <span
              key={index}
              className="inline text-slate-900 dark:text-slate-100 align-baseline"
              dangerouslySetInnerHTML={{
                __html: renderFormula(part, false),
              }}
            />
          )
        }

        return renderTextWithOptionalTable(part, index)
      })}
    </div>
  )
})

function isAllowedInlineImageUrl(url: string): boolean {
  const trimmed = url.trim()
  if (trimmed.startsWith("/api/question-bank/hf-figure?")) return true
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) return true
  try {
    const parsed = new URL(trimmed)
    return (
      parsed.protocol === "https:" &&
      (parsed.hostname === "huggingface.co" ||
        parsed.hostname === "datasets-server.huggingface.co" ||
        parsed.hostname.endsWith(".huggingface.co"))
    )
  } catch {
    return false
  }
}

function renderInlineMarkdownBold(text: string, keyPrefix: string): React.ReactNode {
  if (!text.includes("*")) return text

  const parts = text.split(/(\*\*[^*\n]+?\*\*|(?<!\*)\*[^*\n]{1,60}?\*(?!\*))/g)
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      )
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={`${keyPrefix}-i-${idx}`} className="italic">
          {part.slice(1, -1)}
        </em>
      )
    }
    const cleaned = part.replace(/\*\*/g, "")
    return cleaned ? <React.Fragment key={`${keyPrefix}-t-${idx}`}>{cleaned}</React.Fragment> : null
  })
}

function renderInlineMathAndBold(cell: string, keyPrefix: string): React.ReactNode {
  if (!cell) return ""
  const normalized = normalizeMathContent(cell)
  const parts = normalized.split(MATH_REGEX)
  return parts.map((part, idx) => {
    if (!part) return null
    if (part.startsWith("$$") && part.endsWith("$$")) {
      return (
        <span
          key={`${keyPrefix}-dm-${idx}`}
          dangerouslySetInnerHTML={{ __html: renderFormula(part.slice(2, -2), false) }}
        />
      )
    }
    if (part.startsWith("$") && part.endsWith("$")) {
      return (
        <span
          key={`${keyPrefix}-im-${idx}`}
          dangerouslySetInnerHTML={{ __html: renderFormula(part.slice(1, -1), false) }}
        />
      )
    }
    if (isStandaloneFormula(part)) {
      return (
        <span
          key={`${keyPrefix}-sf-${idx}`}
          dangerouslySetInnerHTML={{ __html: renderFormula(part, false) }}
        />
      )
    }
    return renderInlineMarkdownBold(part, `${keyPrefix}-p-${idx}`)
  })
}

function renderProseSegmentWithImages(prose: string, keyPrefix: string): React.ReactNode {
  const imgRegex = /(!\[[^\]]*\]\([^)\s]+\))/g
  if (!/!\[[^\]]*\]\([^)\s]+\)/.test(prose)) {
    return (
      <span key={keyPrefix} className="whitespace-pre-wrap">
        {renderInlineMarkdownBold(prose, keyPrefix)}
      </span>
    )
  }

  const segments = prose.split(imgRegex)
  return (
    <span key={keyPrefix} className="whitespace-pre-wrap">
      {segments.map((seg, idx) => {
        const m = seg.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/)
        if (m && isAllowedInlineImageUrl(m[2])) {
          return (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={`${keyPrefix}-img-${idx}`}
              src={m[2]}
              alt={m[1] || "Diagram"}
              loading="lazy"
              className="my-2 inline-block max-h-56 max-w-full rounded-lg border border-slate-200/80 bg-white p-1.5 object-contain align-middle shadow-2xs"
            />
          )
        }
        return seg ? (
          <React.Fragment key={`${keyPrefix}-seg-${idx}`}>
            {renderInlineMarkdownBold(seg, `${keyPrefix}-seg-${idx}`)}
          </React.Fragment>
        ) : null
      })}
    </span>
  )
}

function renderTextWithOptionalTable(text: string, keyPrefix: number): React.ReactNode {
  const lines = text.split("\n")
  const hasTable = lines.some(
    (line, idx) =>
      line.trim().startsWith("|") &&
      line.trim().endsWith("|") &&
      lines[idx + 1] &&
      /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/.test(lines[idx + 1])
  )

  if (!hasTable) {
    return renderProseSegmentWithImages(text, `${keyPrefix}-plain`)
  }

  const blocks: React.ReactNode[] = []
  let i = 0
  while (i < lines.length) {
    if (
      lines[i].trim().startsWith("|") &&
      lines[i].trim().endsWith("|") &&
      lines[i + 1] &&
      /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/.test(lines[i + 1])
    ) {
      const splitRow = (row: string) =>
        row
          .trim()
          .slice(1, -1)
          .split("|")
          .map((c) => c.trim())

      const headers = splitRow(lines[i])
      i += 2
      const rows: string[][] = []
      while (i < lines.length && lines[i].trim().startsWith("|") && lines[i].trim().endsWith("|")) {
        rows.push(splitRow(lines[i]))
        i++
      }
      blocks.push(
        <div key={`${keyPrefix}-tbl-${i}`} className="my-2 overflow-x-auto">
          <table className="min-w-full border-collapse border border-slate-300 text-xs">
            <thead className="bg-slate-100">
              <tr>
                {headers.map((h, hi) => (
                  <th key={hi} className="border border-slate-300 px-2.5 py-1.5 text-left font-semibold text-slate-800">
                    {renderInlineMathAndBold(h, `${keyPrefix}-th-${hi}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className="even:bg-slate-50/70">
                  {headers.map((_, ci) => (
                    <td key={ci} className="border border-slate-300 px-2.5 py-1.5 text-slate-700">
                      {renderInlineMathAndBold(r[ci] || "", `${keyPrefix}-td-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    } else {
      const proseLines: string[] = []
      while (
        i < lines.length &&
        !(
          lines[i].trim().startsWith("|") &&
          lines[i].trim().endsWith("|") &&
          lines[i + 1] &&
          /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/.test(lines[i + 1])
        )
      ) {
        proseLines.push(lines[i])
        i++
      }
      if (proseLines.length > 0) {
        blocks.push(
          renderProseSegmentWithImages(
            proseLines.join("\n") + (i < lines.length ? "\n" : ""),
            `${keyPrefix}-txt-${i}`
          )
        )
      }
    }
  }

  return <React.Fragment key={keyPrefix}>{blocks}</React.Fragment>
}
