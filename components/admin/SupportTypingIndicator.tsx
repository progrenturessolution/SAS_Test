"use client"

interface SupportTypingIndicatorProps {
  label?: string
  symbolOnly?: boolean
  className?: string
}

/**
 * WhatsApp-style green animated typing indicator ("typing...") or dots-only bubble symbol.
 */
export function SupportTypingIndicator({
  label = "typing",
  symbolOnly = false,
  className = "",
}: SupportTypingIndicatorProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 text-emerald-600 font-semibold ${className}`}
      aria-label={label || "typing"}
    >
      {!symbolOnly && label && <span>{label}</span>}
      <span
        className={`inline-flex items-center ${symbolOnly ? "gap-1.5 py-0.5" : "gap-0.5 pt-0.5"}`}
        aria-hidden="true"
      >
        <span
          className={`${symbolOnly ? "w-2 h-2" : "w-1 h-1"} rounded-full bg-emerald-500 animate-bounce [animation-delay:0ms]`}
        />
        <span
          className={`${symbolOnly ? "w-2 h-2" : "w-1 h-1"} rounded-full bg-emerald-500 animate-bounce [animation-delay:150ms]`}
        />
        <span
          className={`${symbolOnly ? "w-2 h-2" : "w-1 h-1"} rounded-full bg-emerald-500 animate-bounce [animation-delay:300ms]`}
        />
      </span>
    </span>
  )
}

