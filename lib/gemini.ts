/**
 * Gemini API Key Pool and Failover Manager
 * 
 * Supports multiple Gemini API keys from .env:
 * - GEMINI_API_KEY
 * - GEMINI_API_KEY_2
 * - GEMINI_API_KEY_3
 * - GEMINI_API_KEY_4
 * - GEMINI_API_KEY_5
 * 
 * Features:
 * 1. Round-Robin Load Balancing across all configured keys.
 * 2. Automatic Failover: If a key hits 429 (Rate Limit), quota exhausted, or 403,
 *    it automatically switches to the next available key in the pool.
 * 3. Model Fallback: Tries gemini-3.5-flash-lite, then gemini-3.8-flash.
 * 4. 20-second AbortController timeout to prevent hanging.
 */

// Live verified Gemini models (in order of speed and stability, no 2.5 models per user request)
export const DEFAULT_GEMINI_MODELS = [
  "gemini-flash-lite-latest",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
]

// In-memory set of permanently disabled or deleted keys
const disabledKeysSet = new Set<string>()
// Short-lived in-memory cooldown for models returning global 503/404 overload
const overloadedModelsUntil = new Map<string, number>()
// Per-(apiKey, model) cooldown when a specific free key hits temporary 429 RPM/TPM limits
const rateLimitedKeyModelUntil = new Map<string, number>()
// Models that returned 400 for thinkingConfig so we never waste a retry on them
const unsupportedThinkingModels = new Set<string>()

export function buildGeminiThinkingConfig(model: string): Record<string, unknown> | undefined {
  const lower = String(model || "").toLowerCase()
  if (lower.includes("gemini-3") || /3\.\d+/.test(lower)) {
    return { thinkingLevel: "minimal", includeThoughts: false }
  }
  if (lower.includes("2.5") || lower.includes("flash-lite-latest")) {
    return { thinkingBudget: 0 }
  }
  return undefined
}

export function isPermanentGeminiKeyError(status: number, message: string): boolean {
  const lower = String(message || "").toLowerCase()
  return (
    status === 401 ||
    (status === 403 &&
      (lower.includes("free tier") ||
        lower.includes("billing") ||
        lower.includes("permission") ||
        lower.includes("disabled") ||
        lower.includes("suspended") ||
        lower.includes("deleted") ||
        lower.includes("api_key"))) ||
    lower.includes("deleted") ||
    lower.includes("disabled") ||
    lower.includes("suspended") ||
    lower.includes("permission denied") ||
    lower.includes("service account") ||
    lower.includes("free tier is not available")
  )
}

export function markGeminiKeyDisabled(apiKey: string): void {
  if (!apiKey) return
  // Never blacklist the final remaining key so transient gateway issues cannot brick single-key setups
  if (getGeminiApiKeys().length <= 1) return
  disabledKeysSet.add(apiKey)
}

export function markGeminiModelOverloaded(model: string, cooldownMs = 60_000): void {
  if (!model) return
  overloadedModelsUntil.set(model, Date.now() + cooldownMs)
}

export function markGeminiKeyModelRateLimited(
  apiKey: string,
  model: string,
  cooldownMs = 25_000
): void {
  if (!apiKey || !model) return
  rateLimitedKeyModelUntil.set(`${apiKey}::${model}`, Date.now() + cooldownMs)
}

export function isGeminiKeyModelCoolingDown(apiKey: string, model: string): boolean {
  const compositeKey = `${apiKey}::${model}`
  const until = rateLimitedKeyModelUntil.get(compositeKey)
  if (!until) return false
  if (until <= Date.now()) {
    rateLimitedKeyModelUntil.delete(compositeKey)
    return false
  }
  return true
}

export function hasAnyHealthyKeyModel(keys: string[], models: string[]): boolean {
  for (const model of models) {
    for (const apiKey of keys) {
      if (!isGeminiKeyModelCoolingDown(apiKey, model)) return true
    }
  }
  return false
}

export function sortGeminiModelsByHealth(models: string[]): string[] {
  const now = Date.now()
  const healthy: string[] = []
  const cooled: string[] = []
  for (const m of models) {
    const until = overloadedModelsUntil.get(m)
    if (until && until > now) {
      cooled.push(m)
    } else {
      if (until) overloadedModelsUntil.delete(m)
      healthy.push(m)
    }
  }
  return [...healthy, ...cooled]
}

/**
 * Reads all configured Gemini API keys from process.env
 */
export function getGeminiApiKeys(): string[] {
  const keys: string[] = []

  // Primary key
  if (process.env.GEMINI_API_KEY?.trim()) {
    keys.push(process.env.GEMINI_API_KEY.trim())
  }

  // Secondary indexed keys GEMINI_API_KEY_1 .. GEMINI_API_KEY_10
  for (let i = 1; i <= 10; i++) {
    const key = process.env[`GEMINI_API_KEY_${i}`]?.trim()
    if (key && !keys.includes(key)) {
      keys.push(key)
    }
  }

  // Comma-separated GEMINI_API_KEYS (if configured)
  if (process.env.GEMINI_API_KEYS) {
    const split = process.env.GEMINI_API_KEYS.split(",")
      .map(k => k.trim())
      .filter(Boolean)
    for (const k of split) {
      if (!keys.includes(k)) keys.push(k)
    }
  }

  return keys.filter(k => !disabledKeysSet.has(k))
}

// Global round-robin index pointer (in-memory across server requests)
let currentKeyPointer = 0

export interface GeminiCallPayload {
  systemInstruction?: { role?: string; parts: Array<{ text: string }> }
  contents: Array<{
    role?: string
    parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>
  }>
  generationConfig?: {
    temperature?: number
    topP?: number
    topK?: number
    maxOutputTokens?: number
    responseMimeType?: string
    responseJsonSchema?: Record<string, unknown>
    thinkingConfig?: Record<string, unknown>
  }
}

function redactSecrets(msg: string): string {
  return String(msg || "")
    .replace(/AIza[0-9A-Za-z\-_]{10,}/g, "[REDACTED_KEY]")
    .replace(/([?&]key=)[^&\s]+/gi, "$1[REDACTED]")
}

export interface GeminiCallOptions {
  payload: GeminiCallPayload
  models?: string[]
  timeoutMs?: number
  fastThinking?: boolean
}

export interface GeminiCallResult {
  text: string
  usedKeyIndex: number
  totalKeys: number
  usedModel: string
}

/**
 * Execute Gemini generateContent with round-robin load balancing and instant failover.
 */
export async function generateContentWithKeyRotation(
  options: GeminiCallOptions
): Promise<GeminiCallResult> {
  const keys = getGeminiApiKeys()
  if (keys.length === 0) {
    throw new Error("No Gemini API keys configured. Please add GEMINI_API_KEY in .env")
  }

  const baseModels = options.models && options.models.length > 0 ? options.models : DEFAULT_GEMINI_MODELS
  const models = sortGeminiModelsByHealth(baseModels)
  const timeoutMs = options.timeoutMs || 25000

  // Determine starting key using round-robin pointer
  const startIndex = currentKeyPointer % keys.length
  currentKeyPointer = (currentKeyPointer + 1) % keys.length

  let lastErrorMessage = ""

  // Iterate through all available keys starting from startIndex
  for (let attempt = 0; attempt < keys.length; attempt++) {
    const keyIndex = (startIndex + attempt) % keys.length
    const apiKey = keys[keyIndex]
    const maskedKey = apiKey.length > 12 
      ? `${apiKey.substring(0, 6)}...${apiKey.substring(apiKey.length - 4)}` 
      : "***"

    for (const model of models) {
      if (isGeminiKeyModelCoolingDown(apiKey, model) && hasAnyHealthyKeyModel(keys, models)) {
        continue
      }
      try {
        const executeCall = async (useFastThinking: boolean) => {
          const controller = new AbortController()
          const timeoutId = setTimeout(() => controller.abort(), timeoutMs)
          const tc =
            useFastThinking && !unsupportedThinkingModels.has(model.toLowerCase())
              ? buildGeminiThinkingConfig(model)
              : undefined
          const requestPayload: GeminiCallPayload =
            tc && options.payload.generationConfig
              ? {
                  ...options.payload,
                  generationConfig: {
                    ...options.payload.generationConfig,
                    thinkingConfig: tc,
                  },
                }
              : options.payload

          try {
            const response = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                signal: controller.signal,
                body: JSON.stringify(requestPayload),
              }
            )
            return response
          } finally {
            clearTimeout(timeoutId)
          }
        }

        let res = await executeCall(Boolean(options.fastThinking))
        if (!res.ok && res.status === 400 && options.fastThinking) {
          const errProbe = await res.json().catch(() => ({}))
          const probeMsg = redactSecrets(errProbe?.error?.message || "")
          if (/thinking|thinking_budget|thinking_level|includethoughts/i.test(probeMsg)) {
            unsupportedThinkingModels.add(model.toLowerCase())
            res = await executeCall(false)
          } else {
            lastErrorMessage = probeMsg || `HTTP ${res.status} ${res.statusText}`
            console.warn(`[GeminiPool] Key ${keyIndex + 1}/${keys.length} (${maskedKey}) on ${model} failed: ${lastErrorMessage}`)
            continue
          }
        }

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}))
          const errorMsg = redactSecrets(errData?.error?.message || `HTTP ${res.status} ${res.statusText}`)
          lastErrorMessage = errorMsg
          console.warn(`[GeminiPool] Key ${keyIndex + 1}/${keys.length} (${maskedKey}) on ${model} failed: ${errorMsg}`)

          // If key is permanently deleted, disabled, billing-blocked, or project suspended, blacklist it immediately
          if (isPermanentGeminiKeyError(res.status, errorMsg)) {
            console.warn(`[GeminiPool] Key ${keyIndex + 1} (${maskedKey}) is permanently invalid/disabled (${errorMsg}). Removing from active pool.`)
            markGeminiKeyDisabled(apiKey)
            break // Switch to next key immediately
          }

          // If rate limit (429), quota exceeded, or auth error on this key, switch to NEXT key
          const isKeyExhausted = 
            res.status === 429 ||
            res.status === 403 ||
            errorMsg.toLowerCase().includes("quota") ||
            errorMsg.toLowerCase().includes("resource_exhausted") ||
            errorMsg.toLowerCase().includes("api_key")

          if (isKeyExhausted) {
            markGeminiKeyModelRateLimited(apiKey, model, 25_000)
            console.warn(`[GeminiPool] Key ${keyIndex + 1} quota limit hit (${res.status}). Switching to next key in pool...`)
            break // Break model loop, proceed immediately to NEXT key in pool!
          }

          if (res.status === 404) {
            markGeminiModelOverloaded(model, 300_000)
          }

          if (res.status === 503 && errorMsg.toLowerCase().includes("demand")) {
            markGeminiModelOverloaded(model, 60_000)
          }

          // For 503 (high demand on specific model) or 500, try next fallback model on same key
          continue
        }

        const data = await res.json()
        const candidate = data.candidates?.[0]
        const text = String(candidate?.content?.parts?.map((p: any) => p?.text || "").join("") || "").trim()

        if (text) {
          console.log(`[GeminiPool] Successfully generated using Key ${keyIndex + 1}/${keys.length} (${model})`)
          // Update pointer to next key after success for balanced rotation
          currentKeyPointer = (keyIndex + 1) % keys.length
          return {
            text,
            usedKeyIndex: keyIndex + 1,
            totalKeys: keys.length,
            usedModel: model,
          }
        }
        const reason = candidate?.finishReason || data?.promptFeedback?.blockReason || "EMPTY_RESPONSE"
        lastErrorMessage = `Empty text from ${model} (${reason})`
        console.warn(`[GeminiPool] Key ${keyIndex + 1}/${keys.length} (${maskedKey}) on ${model}: ${lastErrorMessage}`)
      } catch (err: any) {
        const isTimeout = err?.name === "AbortError"
        if (isTimeout) {
          markGeminiKeyModelRateLimited(apiKey, model, 15_000)
        }
        lastErrorMessage = redactSecrets(
          isTimeout ? `Timeout after ${timeoutMs}ms` : (err?.message || "Network request failed")
        )
        console.warn(`[GeminiPool] Key ${keyIndex + 1}/${keys.length} (${model}) threw error: ${lastErrorMessage}`)
        
        // On timeout or network error, skip remaining models for this key to prevent cascading delays, switch to next key immediately
        break
      }
    }
  }

  throw new Error(`All ${keys.length} Gemini API key(s) failed. Last error: ${lastErrorMessage}`)
}
