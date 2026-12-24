import { useCallback, useEffect, useRef, useState } from "react"
import { classifyCaptureShortcut, wipeClipboardOnCapture } from "@/lib/antiScreenshot"

export type PrivacyShieldReason = "screenshot-key" | "print" | "devtools" | "focus-loss" | null

interface UseAntiScreenshotOptions {
  enabled: boolean
  suppressFocusShield?: boolean
  onCaptureAttempt?: (kind: "screenshot-key" | "print" | "devtools", details: string) => void
  onActionBlocked?: (message: string) => void
}

export function useAntiScreenshot({
  enabled,
  suppressFocusShield = false,
  onCaptureAttempt,
  onActionBlocked,
}: UseAntiScreenshotOptions) {
  const [shieldReason, setShieldReason] = useState<PrivacyShieldReason>(null)
  const [cooldownSeconds, setCooldownSeconds] = useState(0)
  const [captureAttempts, setCaptureAttempts] = useState(0)

  const shieldReasonRef = useRef<PrivacyShieldReason>(null)
  shieldReasonRef.current = shieldReason
  const suppressFocusRef = useRef(suppressFocusShield)
  suppressFocusRef.current = suppressFocusShield
  const onCaptureRef = useRef(onCaptureAttempt)
  onCaptureRef.current = onCaptureAttempt
  const onBlockedRef = useRef(onActionBlocked)
  onBlockedRef.current = onActionBlocked
  const lastCaptureEventAtRef = useRef(0)
  const focusReturnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const triggerExplicitShield = useCallback(
    (kind: "screenshot-key" | "print" | "devtools", details: string, toastMessage: string) => {
      const now = Date.now()
      setShieldReason(kind)
      setCooldownSeconds((prev) => Math.max(prev, 2))
      if (now - lastCaptureEventAtRef.current > 1200) {
        lastCaptureEventAtRef.current = now
        setCaptureAttempts((prev) => prev + 1)
        onBlockedRef.current?.(toastMessage)
        onCaptureRef.current?.(kind, details)
      }
    },
    []
  )

  const dismissShield = useCallback(() => {
    if (cooldownSeconds > 0) return
    setShieldReason(null)
  }, [cooldownSeconds])

  // Countdown lock when explicit capture key/print attempt triggered
  useEffect(() => {
    if (cooldownSeconds <= 0) return
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => Math.max(0, prev - 1))
    }, 1000)
    return () => clearInterval(timer)
  }, [cooldownSeconds])

  // Toggle body class for print-blocking CSS and iOS/Android touch-callout lockdown
  useEffect(() => {
    if (!enabled) {
      document.body.classList.remove("exam-capture-protected")
      setShieldReason(null)
      setCooldownSeconds(0)
      return
    }
    document.body.classList.add("exam-capture-protected")
    return () => {
      document.body.classList.remove("exam-capture-protected")
    }
  }, [enabled])

  // Keyboard capture/print/devtools shortcuts & PrintScreen clipboard wipe
  useEffect(() => {
    if (!enabled) return

    const handleKey = (e: KeyboardEvent, phase: "keydown" | "keyup") => {
      const kind = classifyCaptureShortcut(e)
      if (!kind) return

      e.preventDefault()
      e.stopPropagation()

      if (kind === "screenshot-key") {
        void wipeClipboardOnCapture(typeof navigator !== "undefined" ? navigator.clipboard : null)
        triggerExplicitShield(
          "screenshot-key",
          `Screenshot capture shortcut blocked (${e.key || e.code || "PrintScreen"})`,
          "Screenshots are disabled during the exam"
        )
        return
      }

      if (phase === "keydown") {
        if (kind === "print") {
          triggerExplicitShield(
            "print",
            "Print / Save-as-PDF shortcut blocked during exam",
            "Printing and saving as PDF are disabled during the exam"
          )
        } else if (kind === "devtools") {
          triggerExplicitShield(
            "devtools",
            `Developer tools / source shortcut blocked (${e.key || "Shortcut"})`,
            "Developer tools are disabled during the exam"
          )
        } else if (kind === "save-page") {
          onBlockedRef.current?.("Saving exam pages is disabled during the exam")
        }
      }
    }

    const onKeyDown = (e: KeyboardEvent) => handleKey(e, "keydown")
    const onKeyUp = (e: KeyboardEvent) => handleKey(e, "keyup")

    const handleBeforePrint = () => {
      triggerExplicitShield(
        "print",
        "Browser print dialog triggered during exam",
        "Printing is disabled during the exam"
      )
    }

    const handleVisibilityOrBlur = () => {
      if (focusReturnTimerRef.current) {
        clearTimeout(focusReturnTimerRef.current)
        focusReturnTimerRef.current = null
      }
      if (suppressFocusRef.current) return
      if (document.hidden || !document.hasFocus()) {
        setShieldReason((prev) => prev || "focus-loss")
      }
    }

    const handleFocusReturn = () => {
      if (focusReturnTimerRef.current) clearTimeout(focusReturnTimerRef.current)
      focusReturnTimerRef.current = setTimeout(() => {
        const isCompact =
          typeof window !== "undefined" &&
          (window.innerWidth < 768 || /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || ""))
        if (
          !document.hidden &&
          (document.hasFocus() || isCompact) &&
          shieldReasonRef.current === "focus-loss"
        ) {
          setShieldReason(null)
        }
      }, 250)
    }

    const handleVisibilityChange = () => {
      if (document.hidden) handleVisibilityOrBlur()
      else handleFocusReturn()
    }

    window.addEventListener("keydown", onKeyDown, true)
    window.addEventListener("keyup", onKeyUp, true)
    window.addEventListener("beforeprint", handleBeforePrint)
    window.addEventListener("blur", handleVisibilityOrBlur)
    window.addEventListener("focus", handleFocusReturn)
    document.addEventListener("visibilitychange", handleVisibilityChange)

    return () => {
      if (focusReturnTimerRef.current) clearTimeout(focusReturnTimerRef.current)
      window.removeEventListener("keydown", onKeyDown, true)
      window.removeEventListener("keyup", onKeyUp, true)
      window.removeEventListener("beforeprint", handleBeforePrint)
      window.removeEventListener("blur", handleVisibilityOrBlur)
      window.removeEventListener("focus", handleFocusReturn)
      document.removeEventListener("visibilitychange", handleVisibilityChange)
    }
  }, [enabled, triggerExplicitShield])

  return {
    shieldReason,
    cooldownSeconds,
    captureAttempts,
    dismissShield,
  }
}
