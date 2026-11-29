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

/**
 * Generates an instant, helpful admin auto-reply tailored to the query category
 * and issue keywords while keeping the ticket pending for human admin follow-up.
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

  const combined = `${params.subject || ""} ${params.message || ""}`.toLowerCase()
  const category = String(params.category || "general").toLowerCase()

  if (
    category === "quota_increase" ||
    /\b(quota|limit|seat|seats|capacity|max\s*exam|student\s*limit|increase)\b/.test(combined)
  ) {
    return (
      `Hello ${org}! We have received your quota/limit increase request. ` +
      `Our Platform Admin has been alerted and will review and update your organization limits shortly. ` +
      `We will confirm right here once applied.`
    )
  }

  if (
    category === "billing_fees" ||
    /\b(billing|payment|invoice|fee|fees|plan|renew|renewal|valid|validity|expir)\b/.test(combined)
  ) {
    return (
      `Hello ${org}! Thank you for reaching out regarding billing or plan validity. ` +
      `Our accounts team has received your ticket and will verify your subscription details and reply shortly.`
    )
  }

  if (category === "feature_request" || /\b(feature|custom|logo|theme|branding|add\s+option)\b/.test(combined)) {
    return (
      `Hello ${org}! Thanks for sharing your customization/feature request. ` +
      `We have logged this with our platform administrator and will get back to you soon with an update.`
    )
  }

  if (
    category === "technical_issue" ||
    /\b(issue|error|bug|problem|not\s*working|fail|slow|lag|login|result|score|marks|pdf|print|camera|exam)\b/.test(
      combined
    )
  ) {
    return (
      `Hello ${org}! We have received your technical issue report regarding "${String(params.subject || "your exam portal").trim()}". ` +
      `Our Platform Admin & support team are looking into it right away. ` +
      `If not already included, please reply with the Exam Title or affected candidate email/screenshot so we can resolve it faster.`
    )
  }

  return (
    `Hello ${org}! Thank you for contacting Progrentures Support Desk. ` +
    `Your message has been delivered to our Platform Administrator, and an admin will respond here shortly.`
  )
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

