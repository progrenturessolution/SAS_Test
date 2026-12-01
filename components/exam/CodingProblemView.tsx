"use client"

import React from "react"
import { cleanConstraintItem, parseLeetCodeProblemBlocks } from "@/lib/codingProblem"

interface VisibleTestCase {
  input: string
  expectedOutput: string
  hidden?: boolean
}

interface CodingProblemViewProps {
  questionText: string
  constraints?: string[]
  testCases?: VisibleTestCase[]
  questionImage?: string
  timeLimit?: number
  memoryLimit?: number
  emptyPlaceholder?: string
}

function renderInlineFormatted(text: string): React.ReactNode[] {
  // Split on inline code `...` and **bold** spans cleanly
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g)
  return tokens.map((token, idx) => {
    if (!token) return null
    if (token.startsWith("`") && token.endsWith("`") && token.length >= 2) {
      return (
        <code
          key={idx}
          className="mx-0.5 rounded-md border border-slate-200/80 bg-slate-100 px-1.5 py-0.5 font-mono text-[12px] font-medium text-[#1e293b]"
        >
          {token.slice(1, -1)}
        </code>
      )
    }
    if (token.startsWith("**") && token.endsWith("**") && token.length >= 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      )
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>
  })
}

export function CodingProblemView({
  questionText,
  constraints = [],
  testCases = [],
  questionImage,
  timeLimit,
  memoryLimit,
  emptyPlaceholder = "Your problem statement will appear here for candidates.",
}: CodingProblemViewProps) {
  const blocks = parseLeetCodeProblemBlocks(questionText || "")
  const visibleCases = (Array.isArray(testCases) ? testCases : []).filter((tc) => !tc.hidden)
  const cleanConstraints = (Array.isArray(constraints) ? constraints : [])
    .map(cleanConstraintItem)
    .filter(Boolean)

  return (
    <div className="space-y-4">
      {blocks.length === 0 ? (
        <p className="text-sm text-slate-400 italic">{emptyPlaceholder}</p>
      ) : (
        <div className="space-y-3">
          {blocks.map((block, idx) => {
            if (block.type === "title") {
              return (
                <h3 key={idx} className="text-base sm:text-[17px] font-bold text-[#1e293b] tracking-tight">
                  {block.text}
                </h3>
              )
            }
            if (block.type === "heading") {
              return (
                <h4 key={idx} className="text-xs font-bold uppercase tracking-wider text-slate-500 pt-1">
                  {block.text}
                </h4>
              )
            }
            if (block.type === "bullets") {
              return (
                <ul key={idx} className="list-disc pl-5 space-y-1.5 text-[13.5px] leading-relaxed text-[#334155]">
                  {block.items.map((item, itemIdx) => (
                    <li key={itemIdx}>{renderInlineFormatted(item)}</li>
                  ))}
                </ul>
              )
            }
            if (block.type === "code") {
              return (
                <pre
                  key={idx}
                  className="rounded-xl border border-slate-200 bg-slate-900 p-3 font-mono text-xs text-slate-100 overflow-x-auto leading-relaxed"
                >
                  <code>{block.code}</code>
                </pre>
              )
            }
            if (block.type === "example") {
              return (
                <div
                  key={idx}
                  className="rounded-r-xl border-l-2 border-slate-300 bg-[#f8fafc] pl-3.5 pr-3 py-2.5 space-y-1"
                >
                  {block.heading && (
                    <p className="text-xs font-bold text-[#1e293b]">{block.heading}</p>
                  )}
                  <div className="space-y-1 font-mono text-xs text-[#334155]">
                    {block.lines.map((line, lineIdx) => (
                      <div key={lineIdx} className="leading-relaxed">
                        {renderInlineFormatted(line)}
                      </div>
                    ))}
                  </div>
                </div>
              )
            }
            return (
              <p key={idx} className="text-[13.5px] leading-[1.7] text-[#334155]">
                {renderInlineFormatted(block.text)}
              </p>
            )
          })}
        </div>
      )}

      {questionImage?.trim() && (
        <div className="rounded-xl border border-[#cbd5e1] bg-[#F5F6FA] p-2.5">
          <img
            src={questionImage}
            alt="Problem diagram"
            className="max-h-48 w-auto mx-auto rounded-lg object-contain"
          />
        </div>
      )}

      {visibleCases.length > 0 && (
        <div className="space-y-2.5 pt-1">
          {visibleCases.map((tc, idx) => (
            <div
              key={idx}
              className="rounded-r-xl border border-slate-200/80 border-l-[3px] border-l-[#324158] bg-[#f8fafc] px-3.5 py-2.5 space-y-1.5"
            >
              <p className="text-xs font-bold text-[#1e293b]">Example {idx + 1}:</p>
              <div className="font-mono text-xs text-[#334155] space-y-1">
                <div className="flex items-start gap-1.5">
                  <span className="font-bold text-slate-600 shrink-0">Input:</span>
                  <span className="whitespace-pre-wrap break-all">{tc.input || "(empty)"}</span>
                </div>
                <div className="flex items-start gap-1.5">
                  <span className="font-bold text-slate-600 shrink-0">Output:</span>
                  <span className="whitespace-pre-wrap break-all">{tc.expectedOutput || "(empty)"}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {cleanConstraints.length > 0 && (
        <div className="pt-1 space-y-2">
          <p className="text-xs font-bold text-[#1e293b]">Constraints:</p>
          <ul className="space-y-1.5 pl-1">
            {cleanConstraints.map((c, idx) => (
              <li key={idx} className="flex items-start gap-2 text-xs text-[#334155]">
                <span className="text-slate-400 mt-0.5">•</span>
                <code className="rounded bg-slate-100 border border-slate-200/70 px-1.5 py-0.5 font-mono text-[11.5px] text-[#1e293b]">
                  {c}
                </code>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(timeLimit || memoryLimit) && (
        <div className="flex items-center gap-4 pt-1 text-[11px] font-medium text-slate-400">
          {timeLimit && <span>Time Limit: {timeLimit}s</span>}
          {memoryLimit && <span>Memory: {memoryLimit} MB</span>}
        </div>
      )}
    </div>
  )
}

