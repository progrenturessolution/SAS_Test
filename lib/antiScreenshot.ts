export type CaptureShortcutKind = "screenshot-key" | "print" | "save-page" | "devtools"

export interface CaptureKeyEventLike {
  key?: string
  code?: string
  keyCode?: number
  ctrlKey?: boolean
  metaKey?: boolean
  shiftKey?: boolean
  altKey?: boolean
  getModifierState?: (keyArg: string) => boolean
}

export function classifyCaptureShortcut(e: CaptureKeyEventLike): CaptureShortcutKind | null {
  const key = e.key || ""
  const lowerKey = key.toLowerCase()
  const code = e.code || ""
  const metaHeld = Boolean(e.metaKey || e.getModifierState?.("Meta") || e.getModifierState?.("OS"))
  const ctrlHeld = Boolean(e.ctrlKey)
  const shiftHeld = Boolean(e.shiftKey)
  const altHeld = Boolean(e.altKey)

  // Hardware/OS PrintScreen key (desktop Windows/Linux keyboards)
  if (key === "PrintScreen" || code === "PrintScreen" || e.keyCode === 44) {
    return "screenshot-key"
  }

  // Windows Snipping Tool (Win+Shift+S), Edge Web Capture (Ctrl+Shift+S), Game Bar capture (Win+Shift+R / Win+Alt+R),
  // and macOS screen capture shortcuts (Cmd+Shift+3/4/5/6)
  const isCaptureCode =
    ["KeyS", "KeyR", "Digit3", "Digit4", "Digit5", "Digit6"].includes(code)
  if (
    (metaHeld && shiftHeld && (["s", "r", "3", "4", "5", "6"].includes(lowerKey) || isCaptureCode)) ||
    (metaHeld && altHeld && (lowerKey === "r" || code === "KeyR")) ||
    (ctrlHeld && shiftHeld && !altHeld && (lowerKey === "s" || code === "KeyS"))
  ) {
    return "screenshot-key"
  }

  // Browser Print / Save-as-PDF (Ctrl+P / Cmd+P)
  if ((ctrlHeld || metaHeld) && !altHeld && lowerKey === "p") {
    return "print"
  }

  // Browser Save HTML (Ctrl+S / Cmd+S)
  if ((ctrlHeld || metaHeld) && !shiftHeld && !altHeld && lowerKey === "s") {
    return "save-page"
  }

  // DevTools & View Source inspection shortcuts
  if (key === "F12" || code === "F12" || e.keyCode === 123) {
    return "devtools"
  }

  if (
    ((ctrlHeld || metaHeld) && shiftHeld && ["i", "j", "c", "k"].includes(lowerKey)) ||
    (metaHeld && altHeld && ["i", "j", "c"].includes(lowerKey)) ||
    ((ctrlHeld || metaHeld) && !shiftHeld && !altHeld && lowerKey === "u")
  ) {
    return "devtools"
  }

  return null
}

export function formatProctoringEventLabel(type?: string | null): string {
  switch (type) {
    case "tab-switch":
      return "Tab switch detected"
    case "screenshot-attempt":
      return "Screenshot attempt detected"
    case "fullscreen-exit":
      return "Fullscreen exit detected"
    case "multiple-faces":
      return "Multiple faces detected"
    case "no-face":
    case "face-not-detected":
      return "No face detected"
    default:
      return "Proctoring violation detected"
  }
}

export function formatWarningAutoSubmitReason(
  type: string | null | undefined,
  warnings: number,
  maxWarnings: number,
  details?: string
): string {
  const label = formatProctoringEventLabel(type)
  const safeMax = Math.max(1, Math.round(Number(maxWarnings) || 3))
  const safeWarnings = Math.max(safeMax, Math.round(Number(warnings) || safeMax))
  const cleanDetail = typeof details === "string" ? details.trim() : ""
  return cleanDetail
    ? `Auto-submitted: Warning limit reached (${safeWarnings}/${safeMax}) — ${label} (${cleanDetail})`
    : `Auto-submitted: Warning limit reached (${safeWarnings}/${safeMax}) — ${label}`
}

export function shouldCountProctoringStrike(params: {
  type: string
  nowMs: number
  lastPunitiveAtMs: number
  lastScreenshotAtMs: number
  nonPunitive?: boolean
  globalCooldownMs?: number
  postScreenshotFocusSuppressMs?: number
}): boolean {
  if (params.nonPunitive) return false
  const globalCooldown = params.globalCooldownMs ?? 3500
  const postScreenshotSuppress = params.postScreenshotFocusSuppressMs ?? 5000

  // Suppress window blur / tab-switch / fullscreen-exit strikes triggered by OS screenshot overlays
  // immediately following a screenshot shortcut (prevents 1 Win+Shift+S from counting as 2 warnings).
  if (
    (params.type === "tab-switch" || params.type === "fullscreen-exit") &&
    params.lastScreenshotAtMs > 0 &&
    params.nowMs - params.lastScreenshotAtMs < postScreenshotSuppress
  ) {
    return false
  }

  // Global cross-type cooldown so simultaneous events (e.g. screenshot + blur, tab-switch + no-face)
  // never double-increment the warning counter for a single student action.
  if (params.lastPunitiveAtMs > 0 && params.nowMs - params.lastPunitiveAtMs < globalCooldown) {
    return false
  }

  return true
}

export function isMultiTouchCaptureGesture(touchCount: number): boolean {
  return Number.isFinite(touchCount) && touchCount >= 3
}

export async function wipeClipboardOnCapture(
  clipboard?: { writeText?: (text: string) => Promise<void> } | null
): Promise<boolean> {
  if (!clipboard?.writeText) return false
  try {
    await clipboard.writeText("Screenshots and copying are disabled during this exam.")
    return true
  } catch {
    return false
  }
}

