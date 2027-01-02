import { useCallback, useEffect, useRef, useState } from "react"
import {
  classifyCaptureShortcut,
  isMultiTouchCaptureGesture,
  wipeClipboardOnCapture,
} from "@/lib/antiScreenshot"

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
      document.body.classList.add("exam-shield-blackout")
      setShieldReason(kind)
      setCooldownSeconds((prev) => Math.max(prev, 2))
      if (now - lastCaptureEventAtRef.current > 2500) {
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
    document.body.classList.remove("exam-shield-blackout")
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
      document.body.classList.remove("exam-capture-protected", "exam-shield-blackout")
      setShieldReason(null)
      setCooldownSeconds(0)
      return
    }
    document.body.classList.add("exam-capture-protected")
    return () => {
      document.body.classList.remove("exam-capture-protected", "exam-shield-blackout")
    }
  }, [enabled])

  // Keyboard capture/print/devtools shortcuts, instant Meta/OS blackout flash, PrintScreen wipe, and copy/contextmenu block
  useEffect(() => {
    if (!enabled) return
    let metaFlashTimer: ReturnType<typeof setTimeout> | null = null

    const isEditableTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false
      return Boolean(
        target.closest("input, textarea, [contenteditable='true'], .monaco-editor")
      )
    }

    const handleKey = (e: KeyboardEvent, phase: "keydown" | "keyup") => {
      // Pre-emptively black out the screen synchronously when Windows/Command key is pressed
      // so Snipping Tool (Win+Shift+S) or macOS capture captures a black frame instead of questions.
      if (phase === "keydown" && (e.key === "Meta" || e.key === "OS")) {
        document.body.classList.add("exam-shield-blackout")
        if (metaFlashTimer) clearTimeout(metaFlashTimer)
        metaFlashTimer = setTimeout(() => {
          if (!shieldReasonRef.current) {
            document.body.classList.remove("exam-shield-blackout")
          }
        }, 1400)
      } else if (phase === "keyup" && (e.key === "Meta" || e.key === "OS") && !shieldReasonRef.current) {
        if (metaFlashTimer) clearTimeout(metaFlashTimer)
        document.body.classList.remove("exam-shield-blackout")
      }

      const kind = classifyCaptureShortcut(e)
      if (!kind) return

      e.preventDefault()
      e.stopPropagation()

      if (kind === "screenshot-key") {
        document.body.classList.add("exam-shield-blackout")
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
        document.body.classList.add("exam-shield-blackout")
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
          document.body.classList.remove("exam-shield-blackout")
          setShieldReason(null)
        }
      }, 250)
    }

    const handleBlockClipboardOrContext = (e: Event) => {
      if (isEditableTarget(e.target)) return
      e.preventDefault()
    }

    const handleVisibilityChange = () => {
      if (document.hidden) handleVisibilityOrBlur()
      else handleFocusReturn()
    }

    const handlePageHide = () => {
      if (suppressFocusRef.current) return
      document.body.classList.add("exam-shield-blackout")
      setShieldReason((prev) => prev || "focus-loss")
    }

    const handlePageShow = () => {
      handleFocusReturn()
    }

    // Detect Android 3-finger swipe / palm multi-touch screenshot gestures synchronously
    // before the OS compositor captures the frame. Two-finger pinch/scroll stays allowed.
    const handleMultiTouchCapture = (e: TouchEvent) => {
      if (!isMultiTouchCaptureGesture(e.touches?.length || 0)) return
      e.preventDefault()
      e.stopPropagation()
      document.body.classList.add("exam-shield-blackout")
      void wipeClipboardOnCapture(typeof navigator !== "undefined" ? navigator.clipboard : null)
      triggerExplicitShield(
        "screenshot-key",
        `Multi-touch screenshot gesture blocked (${e.touches.length} fingers)`,
        "Screenshots are disabled during the exam"
      )
    }

    window.addEventListener("keydown", onKeyDown, true)
    window.addEventListener("keyup", onKeyUp, true)
    window.addEventListener("beforeprint", handleBeforePrint)
    window.addEventListener("blur", handleVisibilityOrBlur)
    window.addEventListener("focus", handleFocusReturn)
    window.addEventListener("pagehide", handlePageHide)
    window.addEventListener("pageshow", handlePageShow)
    window.addEventListener("touchstart", handleMultiTouchCapture, { capture: true, passive: false })
    window.addEventListener("touchmove", handleMultiTouchCapture, { capture: true, passive: false })
    document.addEventListener("visibilitychange", handleVisibilityChange)
    document.addEventListener("contextmenu", handleBlockClipboardOrContext)
    document.addEventListener("copy", handleBlockClipboardOrContext)
    document.addEventListener("cut", handleBlockClipboardOrContext)
    document.addEventListener("dragstart", handleBlockClipboardOrContext)

    return () => {
      if (metaFlashTimer) clearTimeout(metaFlashTimer)
      if (focusReturnTimerRef.current) clearTimeout(focusReturnTimerRef.current)
      document.body.classList.remove("exam-shield-blackout")
      window.removeEventListener("keydown", onKeyDown, true)
      window.removeEventListener("keyup", onKeyUp, true)
      window.removeEventListener("beforeprint", handleBeforePrint)
      window.removeEventListener("blur", handleVisibilityOrBlur)
      window.removeEventListener("focus", handleFocusReturn)
      window.removeEventListener("pagehide", handlePageHide)
      window.removeEventListener("pageshow", handlePageShow)
      window.removeEventListener("touchstart", handleMultiTouchCapture, true)
      window.removeEventListener("touchmove", handleMultiTouchCapture, true)
      document.removeEventListener("visibilitychange", handleVisibilityChange)
      document.removeEventListener("contextmenu", handleBlockClipboardOrContext)
      document.removeEventListener("copy", handleBlockClipboardOrContext)
      document.removeEventListener("cut", handleBlockClipboardOrContext)
      document.removeEventListener("dragstart", handleBlockClipboardOrContext)
    }
  }, [enabled, triggerExplicitShield])

  return {
    shieldReason,
    cooldownSeconds,
    captureAttempts,
    dismissShield,
  }
}
