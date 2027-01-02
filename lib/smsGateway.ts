export interface SmsGatewaySendInput {
  apiKey: string
  deviceId?: string
  simSlotIndex?: number | null
  recipient: string
  message: string
  timeoutMs?: number
  fetchImpl?: typeof fetch
}

export interface SmsGatewaySendResult {
  ok: boolean
  error?: string
  providerMessageId?: string
}

/**
 * Normalize Indian mobile numbers (or valid E.164 numbers) for TextBee SMS delivery.
 * Returns null when the input is blank or clearly invalid.
 */
export function normalizeIndianPhone(raw: unknown): string | null {
  const str = String(raw ?? "").trim()
  if (!str) return null

  const hasPlus = str.startsWith("+")
  const digits = str.replace(/\D/g, "")
  if (!digits) return null

  // Plain 10-digit Indian mobile number
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `+91${digits}`
  }

  // Leading 0 + 10-digit Indian mobile number
  if (digits.length === 11 && digits.startsWith("0") && /^[6-9]/.test(digits.slice(1))) {
    return `+91${digits.slice(1)}`
  }

  // Country code 91 + 10-digit Indian mobile number
  if (digits.length === 12 && digits.startsWith("91") && /^[6-9]/.test(digits.slice(2))) {
    return `+${digits}`
  }

  // Other valid E.164 international format
  if (hasPlus && digits.length >= 10 && digits.length <= 15) {
    return `+${digits}`
  }

  return null
}

export function maskApiKey(key?: string | null): string {
  const trimmed = String(key || "").trim()
  if (!trimmed) return ""
  if (trimmed.length <= 4) return "••••"
  return `••••${trimmed.slice(-4)}`
}

export function buildParentResultMessage(params: {
  studentName: string
  examTitle: string
  score: number
  maxScore: number
  percentage: number
  passed: boolean
}): string {
  const name = params.studentName.trim() || "Student"
  const title = params.examTitle.trim() || "Exam"
  const statusLabel = params.passed ? "PASS" : "FAIL"
  return `Result: ${name} scored ${params.score}/${params.maxScore} (${params.percentage}%) - ${statusLabel} in "${title}".`
}

export function buildParentAbsentMessage(params: {
  studentName: string
  examTitle: string
}): string {
  const name = params.studentName.trim() || "Student"
  const title = params.examTitle.trim() || "Exam"
  return `Absent Alert: ${name} did not attempt the exam "${title}".`
}

export async function sendTextBeeSms({
  apiKey,
  deviceId,
  simSlotIndex,
  recipient,
  message,
  timeoutMs = 12000,
  fetchImpl = fetch,
}: SmsGatewaySendInput): Promise<SmsGatewaySendResult> {
  const cleanKey = String(apiKey || "").trim()
  if (!cleanKey) {
    return { ok: false, error: "SMS Gateway API key is missing." }
  }

  const normalizedRecipient = normalizeIndianPhone(recipient)
  if (!normalizedRecipient) {
    return { ok: false, error: "Invalid recipient mobile number." }
  }

  const payload: Record<string, unknown> = {
    recipients: [normalizedRecipient],
    message: String(message || "").trim(),
  }
  const cleanDeviceId = String(deviceId || "").trim()
  if (cleanDeviceId) payload.deviceId = cleanDeviceId
  if (simSlotIndex === 0 || simSlotIndex === 1) {
    payload.simSlotIndex = simSlotIndex
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const res = await fetchImpl("https://api.textbee.dev/api/v1/gateway/send-sms", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": cleanKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })

    const data = (await res.json().catch(() => null)) as any
    if (!res.ok) {
      const msg =
        data?.error ||
        data?.message ||
        `TextBee returned HTTP ${res.status}`
      return { ok: false, error: String(msg) }
    }

    const providerId =
      data?.data?._id ||
      data?.data?.smsBatchId ||
      data?.smsBatchId ||
      undefined
    return {
      ok: true,
      providerMessageId: providerId ? String(providerId) : undefined,
    }
  } catch (err: any) {
    if (err?.name === "AbortError") {
      return { ok: false, error: "SMS gateway timed out." }
    }
    return { ok: false, error: err?.message || "Failed to reach TextBee gateway." }
  } finally {
    clearTimeout(timer)
  }
}

export function buildSmsHref(recipient: string, message: string): string {
  const normalized = normalizeIndianPhone(recipient) || recipient.replace(/\s+/g, "")
  return `sms:${normalized}?body=${encodeURIComponent(message)}`
}

