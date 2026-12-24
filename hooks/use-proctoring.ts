import { useEffect, useRef, useCallback, useState } from "react"

export interface ProctoringEvent {
  type: "tab-switch" | "face-not-detected" | "fullscreen-exit" | "multiple-faces" | "no-face" | "screenshot-attempt"
  timestamp: Date
  details?: string
}

export interface ProctoringState {
  warnings: number
  events: ProctoringEvent[]
  autoSubmitted: boolean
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
  onAutoSubmit: () => void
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
  const [state, setState] = useState<ProctoringState>({
    warnings: initialWarnings,
    events: [],
    autoSubmitted: false,
    isFullscreen: true,
  })

  const stateRef = useRef(state)
  stateRef.current = state
  const autoSubmittedRef = useRef(false)
  const lastWarningTimeRef = useRef<number>(0)
  const gracePeriodEndRef = useRef<number>(Date.now() + 15000)

  // Reset 15s grace period whenever proctoring becomes active
  useEffect(() => {
    if (isActive) {
      gracePeriodEndRef.current = Date.now() + 15000
    }
  }, [isActive])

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

      // Enforce at least an 8-second cooldown between consecutive warnings to prevent instant multi-warning jumps
      if (now - lastWarningTimeRef.current < 8000) return
      lastWarningTimeRef.current = now

      const event: ProctoringEvent = { type, timestamp: new Date(), details }

      setState((prev) => {
        const newWarnings = nonPunitive ? prev.warnings : prev.warnings + 1
        const newEvents = [...prev.events, event]

        if (attemptId) {
          fetch(`/api/attempts/${attemptId}/proctor`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ event, warnings: newWarnings, incrementWarning: !nonPunitive }),
          }).catch(() => { })
        }

        onWarning(type, newWarnings, { nonPunitive })

        if (!nonPunitive && newWarnings >= maxWarnings && !autoSubmittedRef.current) {
          autoSubmittedRef.current = true
          setTimeout(() => onAutoSubmit(), 1500)
          return { warnings: newWarnings, events: newEvents, autoSubmitted: true, isFullscreen: prev.isFullscreen }
        }

        return { warnings: newWarnings, events: newEvents, autoSubmitted: false, isFullscreen: prev.isFullscreen }
      })
    },
    [attemptId, maxWarnings, onAutoSubmit, onWarning]
  )

  // Tab switch / visibility change & Desktop Window Blur
  useEffect(() => {
    if (!enableTabSwitch || !isActive) return

    const isMobile = isCompactMobileBrowser()
    let blurTimer: ReturnType<typeof setTimeout> | null = null

    const handleVisibility = () => {
      if (document.hidden) {
        if (isCompactMobileBrowser()) {
          logEvent(
            "tab-switch",
            "Mobile call, notification, or screen lock paused exam view",
            { nonPunitive: true }
          )
        } else {
          logEvent("tab-switch", "Window hidden (switched tab or minimized)")
        }
      } else {
        // Grant a clean recovery grace window when returning from a phone call or unlocking the screen
        gracePeriodEndRef.current = Math.max(
          gracePeriodEndRef.current,
          Date.now() + (isCompactMobileBrowser() ? 10000 : 3000)
        )
      }
    }

    const handleBlur = () => {
      // On mobile phones, incoming call banners, notification shades, permission dialogs,
      // and lock previews constantly fire blur without changing tabs — never penalize blur on mobile.
      if (isCompactMobileBrowser()) return
      if (blurTimer) clearTimeout(blurTimer)
      blurTimer = setTimeout(() => {
        if (!document.hidden && !document.hasFocus()) {
          logEvent("tab-switch", "Window lost focus (clicked outside or Alt+Tab)")
        }
      }, 150)
    }

    document.addEventListener("visibilitychange", handleVisibility)
    if (!isMobile) {
      window.addEventListener("blur", handleBlur)
    }

    return () => {
      if (blurTimer) clearTimeout(blurTimer)
      document.removeEventListener("visibilitychange", handleVisibility)
      if (!isMobile) {
        window.removeEventListener("blur", handleBlur)
      }
    }
  }, [enableTabSwitch, logEvent, isActive])

  // Fullscreen exit
  useEffect(() => {
    if (!enableFullscreen || !isActive) return
    const handleFullscreen = () => {
      setState(prev => ({ ...prev, isFullscreen: !!document.fullscreenElement }))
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