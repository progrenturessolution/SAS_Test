import { useEffect, useRef, useCallback, useState } from "react"
import { formatWarningAutoSubmitReason, shouldCountProctoringStrike } from "@/lib/antiScreenshot"

export interface ProctoringEvent {
  type: "tab-switch" | "face-not-detected" | "fullscreen-exit" | "multiple-faces" | "no-face" | "screenshot-attempt"
  timestamp: Date
  details?: string
}

export interface ProctoringState {
  warnings: number
  events: ProctoringEvent[]
  autoSubmitted: boolean
  autoSubmitReason?: string
  isFullscreen: boolean
}

export function isCompactMobileBrowser(): boolean {
  if (typeof window === "undefined") return false
  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : ""
  const coarse = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches
  return window.innerWidth < 768 || coarse || /Mobi|Android|iPhone|iPad|iPod/i.test(ua)
}

interface UseProctoringOptions {
  attemptId: string | null
  maxWarnings: number
  enableFaceDetection: boolean
  enableTabSwitch: boolean
  enableFullscreen: boolean
  onAutoSubmit: (reason?: string) => void
  onWarning: (type: string, count: number, meta?: { nonPunitive?: boolean }) => void
  initialWarnings?: number
  isActive?: boolean
}

export function useProctoring({
  attemptId,
  maxWarnings,
  enableFaceDetection,
  enableTabSwitch,
  enableFullscreen,
  onAutoSubmit,
  onWarning,
  initialWarnings = 0,
  isActive = true,
}: UseProctoringOptions) {
  const safeMaxWarnings = Math.min(50, Math.max(1, Math.round(Number(maxWarnings) || 3)))
  const [state, setState] = useState<ProctoringState>({
    warnings: initialWarnings,
    events: [],
    autoSubmitted: false,
    autoSubmitReason: "",
    isFullscreen: true,
  })

  const stateRef = useRef(state)
  stateRef.current = state
  const warningsRef = useRef(initialWarnings)
  const autoSubmittedRef = useRef(false)
  const lastEventAtByTypeRef = useRef<Record<string, number>>({})
  const lastPunitiveAtRef = useRef<number>(0)
  const lastScreenshotAtRef = useRef<number>(0)
  const tabHiddenOrBlurredRef = useRef(false)
  const gracePeriodEndRef = useRef<number>(Date.now() + 2000)
  const autoSubmitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onAutoSubmitRef = useRef(onAutoSubmit)
  onAutoSubmitRef.current = onAutoSubmit
  const onWarningRef = useRef(onWarning)
  onWarningRef.current = onWarning

  // Keep local warning count synced if initialWarnings loads asynchronously on reload
  useEffect(() => {
    if (typeof initialWarnings === "number" && initialWarnings > warningsRef.current) {
      warningsRef.current = initialWarnings
      setState((prev) => ({ ...prev, warnings: Math.max(prev.warnings, initialWarnings) }))
    }
  }, [initialWarnings])

  // Brief 2s settle window when proctoring activates (never blocks explicit screenshot attempts)
  useEffect(() => {
    if (isActive) {
      gracePeriodEndRef.current = Date.now() + 2000
      tabHiddenOrBlurredRef.current = false
    }
  }, [isActive])

  useEffect(() => {
    return () => {
      if (autoSubmitTimerRef.current) clearTimeout(autoSubmitTimerRef.current)
    }
  }, [])

  const triggerAutoSubmit = useCallback((reason: string, finalWarnings: number) => {
    if (autoSubmittedRef.current) return
    autoSubmittedRef.current = true
    warningsRef.current = Math.max(warningsRef.current, finalWarnings)
    setState((prev) => ({
      ...prev,
      warnings: Math.max(prev.warnings, finalWarnings),
      autoSubmitted: true,
      autoSubmitReason: reason,
    }))
    if (autoSubmitTimerRef.current) clearTimeout(autoSubmitTimerRef.current)
    autoSubmitTimerRef.current = setTimeout(() => {
      onAutoSubmitRef.current(reason)
    }, 1800)
  }, [])

  // Log event to DB and update local state
  const logEvent = useCallback(
    async (
      type: ProctoringEvent["type"],
      details?: string,
      options?: { nonPunitive?: boolean }
    ) => {
      if (autoSubmittedRef.current) return

      const now = Date.now()
      const isMobile = isCompactMobileBrowser()
      // On mobile phones, incoming calls, screen lock/sleep, OS banners, and brief post-unlock camera settle
      // must NEVER increment auto-submit strike counts or force exam auto-submission.
      const nonPunitive = Boolean(
        options?.nonPunitive ||
          (isMobile && (type === "tab-switch" || type === "fullscreen-exit" || type === "no-face"))
      )

      // Ignore transient startup / resume-from-lock violations during grace window, except explicit screenshot attempts
      if (type !== "screenshot-attempt" && now < gracePeriodEndRef.current) return

      // Smart per-type cooldown so rapid duplicate OS events don't flood event history
      const cooldownMs =
        type === "screenshot-attempt" ? 2500 : type === "tab-switch" ? 2500 : 8000
      const lastForType = lastEventAtByTypeRef.current[type] || 0
      if (now - lastForType < cooldownMs) return
      lastEventAtByTypeRef.current[type] = now

      // Cross-type strike deduplication so 1 action (e.g. Win+Shift+S causing both screenshot-attempt
      // and window.blur/tab-switch 150ms later) NEVER double-increments warnings (2nd action != 3rd strike).
      const countsAsStrike = shouldCountProctoringStrike({
        type,
        nowMs: now,
        lastPunitiveAtMs: lastPunitiveAtRef.current,
        lastScreenshotAtMs: lastScreenshotAtRef.current,
        nonPunitive,
      })

      if (type === "screenshot-attempt") {
        lastScreenshotAtRef.current = now
      }
      if (countsAsStrike) {
        lastPunitiveAtRef.current = now
      }

      const effectiveNonPunitive = nonPunitive || !countsAsStrike
      const event: ProctoringEvent = { type, timestamp: new Date(), details }
      const nextWarnings = effectiveNonPunitive ? warningsRef.current : warningsRef.current + 1
      warningsRef.current = nextWarnings

      setState((prev) => ({
        ...prev,
        warnings: Math.max(prev.warnings, nextWarnings),
        events: [...prev.events, event],
      }))

      // Only trigger warning modal/toast when a real strike occurred (or explicit non-punitive mobile pause)
      if (!effectiveNonPunitive || nonPunitive) {
        onWarningRef.current(type, nextWarnings, { nonPunitive })
      }

      const clientReason =
        !effectiveNonPunitive && nextWarnings >= safeMaxWarnings
          ? formatWarningAutoSubmitReason(type, nextWarnings, safeMaxWarnings, details)
          : ""

      if (clientReason) {
        triggerAutoSubmit(clientReason, nextWarnings)
      }

      if (attemptId) {
        try {
          const res = await fetch(`/api/attempts/${attemptId}/proctor`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ event, warnings: nextWarnings, incrementWarning: !effectiveNonPunitive }),
          })
          if (res.ok) {
            const data = await res.json().catch(() => null)
            const serverWarnings = Number(data?.warnings ?? 0)
            if (serverWarnings > warningsRef.current) {
              warningsRef.current = serverWarnings
              setState((prev) => ({ ...prev, warnings: Math.max(prev.warnings, serverWarnings) }))
            }
            if (!effectiveNonPunitive && data?.shouldAutoSubmit && !autoSubmittedRef.current) {
              const reason =
                (typeof data.autoSubmitReason === "string" && data.autoSubmitReason.trim()) ||
                formatWarningAutoSubmitReason(type, serverWarnings || nextWarnings, safeMaxWarnings, details)
              triggerAutoSubmit(reason, serverWarnings || nextWarnings)
            }
          }
        } catch {
          // Non-fatal: local state & retry on submit preserve consistency
        }
      }
    },
    [attemptId, safeMaxWarnings, triggerAutoSubmit]
  )

  // Tab switch / visibility change & Desktop Window Blur
  useEffect(() => {
    if (!enableTabSwitch || !isActive) return

    const isMobile = isCompactMobileBrowser()
    let blurTimer: ReturnType<typeof setTimeout> | null = null

    const handleVisibility = () => {
      if (document.hidden) {
        if (tabHiddenOrBlurredRef.current) return
        tabHiddenOrBlurredRef.current = true
        if (isCompactMobileBrowser()) {
          void logEvent(
            "tab-switch",
            "Mobile call, notification, or screen lock paused exam view",
            { nonPunitive: true }
          )
        } else {
          void logEvent("tab-switch", "Window hidden (switched tab or minimized)")
        }
      } else {
        tabHiddenOrBlurredRef.current = false
        // Grant a brief recovery grace window on mobile after phone call / screen unlock
        if (isCompactMobileBrowser()) {
          gracePeriodEndRef.current = Math.max(gracePeriodEndRef.current, Date.now() + 8000)
        }
      }
    }

    const handleBlur = () => {
      // On mobile phones, incoming call banners, notification shades, permission dialogs,
      // and lock previews constantly fire blur without changing tabs — never penalize blur on mobile.
      if (isCompactMobileBrowser()) return
      if (blurTimer) clearTimeout(blurTimer)
      blurTimer = setTimeout(() => {
        if (!document.hidden && !document.hasFocus() && !tabHiddenOrBlurredRef.current) {
          tabHiddenOrBlurredRef.current = true
          void logEvent("tab-switch", "Window lost focus (clicked outside or Alt+Tab)")
        }
      }, 150)
    }

    const handleFocus = () => {
      if (blurTimer) {
        clearTimeout(blurTimer)
        blurTimer = null
      }
      if (!document.hidden) {
        tabHiddenOrBlurredRef.current = false
      }
    }

    document.addEventListener("visibilitychange", handleVisibility)
    if (!isMobile) {
      window.addEventListener("blur", handleBlur)
      window.addEventListener("focus", handleFocus)
    }

    return () => {
      if (blurTimer) clearTimeout(blurTimer)
      document.removeEventListener("visibilitychange", handleVisibility)
      if (!isMobile) {
        window.removeEventListener("blur", handleBlur)
        window.removeEventListener("focus", handleFocus)
      }
    }
  }, [enableTabSwitch, logEvent, isActive])

  // Fullscreen exit
  useEffect(() => {
    if (!enableFullscreen || !isActive) return
    const handleFullscreen = () => {
      setState((prev) => ({ ...prev, isFullscreen: !!document.fullscreenElement }))
    }
    document.addEventListener("fullscreenchange", handleFullscreen)

    // Initial check
    handleFullscreen()

    return () => document.removeEventListener("fullscreenchange", handleFullscreen)
  }, [enableFullscreen, isActive])

  // Request fullscreen on mount
  const requestFullscreen = useCallback(() => {
    if (enableFullscreen && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => { })
    }
  }, [enableFullscreen])

  return { state, logEvent, requestFullscreen }
}