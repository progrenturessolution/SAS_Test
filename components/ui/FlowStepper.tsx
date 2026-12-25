"use client"

import { Fragment } from "react"
import { Check } from "lucide-react"

export interface FlowStepItem {
  step: number
  label: string
}

export interface FlowStepperProps {
  steps: FlowStepItem[]
  currentStep: number
  onStepClick?: (step: number) => void
  canClickStep?: (step: number) => boolean
  maxWidthClassName?: string
  className?: string
}

export function FlowStepper({
  steps,
  currentStep,
  onStepClick,
  canClickStep,
  maxWidthClassName,
  className = "",
}: FlowStepperProps) {
  const defaultMaxW =
    steps.length <= 3 ? "max-w-2xl" : steps.length <= 6 ? "max-w-5xl" : "max-w-6xl"
  const resolvedMaxW = maxWidthClassName || defaultMaxW
  const needsMobileScroll = steps.length > 4

  return (
    <nav
      aria-label="Exam Creation Steps"
      className={`mb-4 sm:mb-5 pt-0.5 pb-1 ${needsMobileScroll ? "overflow-x-auto md:overflow-visible [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : ""} ${className}`}
    >
      <div
        className={`mx-auto flex items-start justify-between ${resolvedMaxW} ${
          needsMobileScroll ? "min-w-[540px] md:min-w-0 px-2 md:px-0" : "w-full px-1 sm:px-4"
        }`}
      >
        {steps.map((s, index) => {
          const isCurrent = s.step === currentStep
          const isComplete = s.step < currentStep
          const isClickable = canClickStep ? canClickStep(s.step) : Boolean(onStepClick)

          return (
            <Fragment key={s.step}>
              <button
                type="button"
                disabled={!isClickable}
                onClick={() => {
                  if (isClickable && onStepClick) {
                    onStepClick(s.step)
                  }
                }}
                className={`group flex flex-col items-center shrink-0 focus:outline-none ${
                  needsMobileScroll ? "min-w-[60px] sm:min-w-[68px]" : "min-w-[68px] sm:min-w-[84px]"
                } ${isClickable ? "cursor-pointer" : "cursor-default"}`}
              >
                <span
                  className={`flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-full text-[11px] sm:text-xs transition-all ${
                    isCurrent
                      ? "bg-[#2D3A4A] text-white font-semibold shadow-2xs"
                      : isComplete
                        ? "bg-[#2D3A4A] text-white font-semibold"
                        : isClickable
                          ? "bg-white text-slate-400 border border-slate-200 font-medium group-hover:border-slate-300 group-hover:text-slate-600"
                          : "bg-white text-slate-400 border border-slate-200 font-medium"
                  }`}
                >
                  {isComplete ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : s.step}
                </span>

                <span
                  className={`mt-1.5 text-[9px] font-semibold uppercase tracking-[0.08em] leading-none transition-colors ${
                    isCurrent
                      ? "text-slate-700"
                      : isComplete
                        ? "text-slate-600"
                        : "text-slate-400"
                  }`}
                >
                  STEP {s.step}
                </span>

                <span
                  className={`mt-0.5 text-[11px] sm:text-xs leading-tight text-center whitespace-nowrap transition-colors ${
                    isCurrent
                      ? "text-slate-900 font-semibold"
                      : isComplete
                        ? "text-slate-700 font-medium"
                        : "text-slate-400 font-normal"
                  }`}
                >
                  {s.label}
                </span>
              </button>

              {index < steps.length - 1 && (
                <div className="flex-1 flex items-center pt-[14px] sm:pt-4 px-1.5 sm:px-3 min-w-[14px]">
                  <div
                    className={`h-px w-full transition-colors ${
                      isComplete ? "bg-[#2D3A4A]" : "bg-slate-200"
                    }`}
                  />
                </div>
              )}
            </Fragment>
          )
        })}
      </div>
    </nav>
  )
}
