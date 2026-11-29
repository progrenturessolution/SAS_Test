"use client"

const SOUND_PREF_KEY = "progrentures-support-sound"

let sharedAudioCtx: AudioContext | null = null

export function getSupportSoundPreference(): boolean {
  if (typeof window === "undefined") return true
  try {
    const raw = window.localStorage.getItem(SOUND_PREF_KEY)
    return raw !== "off"
  } catch {
    return true
  }
}

export function setSupportSoundPreference(enabled: boolean): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(SOUND_PREF_KEY, enabled ? "on" : "off")
  } catch {
    // ignore storage errors
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) return null
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx()
  }
  if (sharedAudioCtx.state === "suspended") {
    void sharedAudioCtx.resume().catch(() => {})
  }
  return sharedAudioCtx
}

/**
 * Plays a clean synthesized notification chime via Web Audio API so support
 * auto-replies and incoming messages chime immediately with zero audio asset lag.
 */
export function playSupportNotificationSound(kind: "auto-reply" | "incoming" | "sent" = "incoming"): void {
  if (!getSupportSoundPreference()) return
  try {
    const ctx = getAudioContext()
    if (!ctx) return

    const now = ctx.currentTime
    const scheduleTone = (freq: number, startOffset: number, duration: number, peakGain: number) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = "sine"
      osc.frequency.setValueAtTime(freq, now + startOffset)

      gain.gain.setValueAtTime(0.0001, now + startOffset)
      gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration)

      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + startOffset)
      osc.stop(now + startOffset + duration + 0.02)
    }

    if (kind === "sent") {
      scheduleTone(523.25, 0, 0.09, 0.08) // soft C5 pop
      return
    }

    if (kind === "auto-reply") {
      // Pleasant rising 2-note chime (E5 -> A5)
      scheduleTone(659.25, 0, 0.14, 0.12)
      scheduleTone(880.0, 0.11, 0.22, 0.14)
      return
    }

    // Incoming admin / institute notification chime (G5 -> C6)
    scheduleTone(783.99, 0, 0.14, 0.12)
    scheduleTone(1046.5, 0.11, 0.22, 0.13)
  } catch {
    // Graceful no-op if browser blocks Web Audio before user gesture
  }
}

