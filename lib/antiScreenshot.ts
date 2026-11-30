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

  // Windows Snipping Tool (Win+Shift+S), Game Bar capture (Win+Shift+R / Win+Alt+R),
  // and macOS screen capture shortcuts (Cmd+Shift+3/4/5/6)
  if (
    (metaHeld && shiftHeld && ["s", "r", "3", "4", "5", "6"].includes(lowerKey)) ||
    (metaHeld && altHeld && lowerKey === "r")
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

