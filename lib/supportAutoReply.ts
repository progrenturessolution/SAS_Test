export interface SupportAutoReplyConfig {
  enabled: boolean
  soundEnabled: boolean
  customMessage?: string
}

export const DEFAULT_SUPPORT_AUTO_REPLY_CONFIG: SupportAutoReplyConfig = {
  enabled: true,
  soundEnabled: true,
  customMessage: "",
}

export const AUTO_REPLY_SENDER_NAME = "Progrentures Support Desk (Auto-Reply)"

export const DEFAULT_SUPPORT_OPENING_MESSAGE =
  "Thank you for contacting Progrentures Support Desk!\n" +
  "We have received your message. Our team will review and connect with you shortly. Kindly wait while our support team gets back to you.\n" +
  "Thank you for your patience!"

/**
 * Returns the configured custom auto-reply message or the standard
 * Progrentures Support Desk opening acknowledgment while keeping the ticket pending.
 */
export function buildSupportAutoReplyMessage(params: {
  instituteName?: string
  category?: string
  subject?: string
  message?: string
  customMessage?: string
}): string {
  const org = (params.instituteName || "Team").trim()
  const custom = String(params.customMessage || "").trim()
  if (custom) {
    return custom
      .replace(/\{institute\}/gi, org)
      .replace(/\{subject\}/gi, String(params.subject || "your request").trim())
  }

  return DEFAULT_SUPPORT_OPENING_MESSAGE
}

/**
 * Prevents auto-reply spam during rapid consecutive chat messages while still
 * responding automatically on new tickets or follow-up messages after cooldown.
 */
export function shouldSendFollowUpAutoReply(
  replies: Array<{ isAutoReply?: boolean; createdAt?: string | Date }> | null | undefined,
  nowMs: number = Date.now(),
  cooldownMs: number = 60_000
): boolean {
  if (!Array.isArray(replies) || replies.length === 0) return true
  const lastAuto = [...replies].reverse().find((r) => Boolean(r?.isAutoReply))
  if (!lastAuto || !lastAuto.createdAt) return true
  const lastTs = new Date(lastAuto.createdAt).getTime()
  if (Number.isNaN(lastTs)) return true
  return nowMs - lastTs >= cooldownMs
}

