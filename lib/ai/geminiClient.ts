import {
  DEFAULT_GEMINI_MODELS,
  getGeminiApiKeys,
  hasAnyHealthyKeyModel,
  isGeminiKeyModelCoolingDown,
  isPermanentGeminiKeyError,
  markGeminiKeyDisabled,
  markGeminiKeyModelRateLimited,
  markGeminiModelOverloaded,
  sortGeminiModelsByHealth,
} from "../gemini"
import { robustJsonParse } from "../jsonRepair"

export interface GeminiClientRequest {
  systemInstruction?: string
  userPrompt: string
  temperature?: number
  maxOutputTokens?: number
  responseMimeType?: string
  responseJsonSchema?: Record<string, unknown>
  preferredModel?: string
  timeoutMs?: number
  maxAttemptsPerKeyModel?: number
  fastThinking?: boolean
  hedgeDelayMs?: number
}

export interface GeminiClientResponse {
  text: string
  modelUsed: string
  finishReason: string
  usage?: {
    promptTokenCount?: number
    candidatesTokenCount?: number
    totalTokenCount?: number
  }
  attempts: number
}

export type GeminiTransportFn = (params: {
  model: string
  apiKey: string
  payload: Record<string, unknown>
  timeoutMs: number
  signal?: AbortSignal
}) => Promise<{ status: number; bodyText: string }>

let mockTransport: GeminiTransportFn | null = null
let geminiClientKeyCursor = 0

/**
 * Allows automated tests to inject deterministic mocked Gemini API responses
 * without making network calls or consuming Gemini API quota.
 */
export function setGeminiMockTransport(fn: GeminiTransportFn | null): void {
  mockTransport = fn
}

export function sanitizeErrorMessage(msg: string): string {
  return String(msg || "").replace(/AIza[0-9A-Za-z\-_]{10,}/g, "[REDACTED_KEY]").replace(/([?&]key=)[^&\s]+/gi, "$1[REDACTED]")
}

function defaultHttpTransport(): GeminiTransportFn {
  return async ({ model, apiKey, payload, timeoutMs, signal }) => {
    const controller = new AbortController()
    let abortedByTimeout = false
    const onExternalAbort = () => controller.abort()
    if (signal) {
      if (signal.aborted) {
        controller.abort()
      } else {
        signal.addEventListener("abort", onExternalAbort, { once: true })
      }
    }
    const timer = setTimeout(() => {
      abortedByTimeout = true
      controller.abort()
    }, timeoutMs)
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      })
      const bodyText = await response.text()
      return { status: response.status, bodyText }
    } catch (err) {
      if (signal?.aborted && !abortedByTimeout) {
        throw Object.assign(new Error("Request superseded by faster response"), { name: "SupersededAbortError" })
      }
      throw err
    } finally {
      clearTimeout(timer)
      if (signal) {
        signal.removeEventListener("abort", onExternalAbort)
      }
    }
  }
}

function buildThinkingConfigForModel(model: string): Record<string, unknown> | undefined {
  const lower = String(model || "").toLowerCase()
  if (lower.includes("gemini-3") || /3\.\d+/.test(lower)) {
    return { thinkingLevel: "minimal", includeThoughts: false }
  }
  if (lower.includes("2.5") || lower.includes("flash-lite-latest")) {
    return { thinkingBudget: 0 }
  }
  return undefined
}

function buildPayload(
  req: GeminiClientRequest,
  opts: { includeSchema: boolean; includeThinking: boolean; model: string }
): Record<string, unknown> {
  const generationConfig: Record<string, unknown> = {
    temperature: req.temperature ?? 0.55,
    maxOutputTokens: req.maxOutputTokens ?? 16384,
    responseMimeType: req.responseMimeType ?? "application/json",
  }

  if (opts.includeSchema && req.responseJsonSchema) {
    generationConfig.responseJsonSchema = req.responseJsonSchema
  }

  if (opts.includeThinking && req.fastThinking) {
    const tc = buildThinkingConfigForModel(opts.model)
    if (tc) {
      generationConfig.thinkingConfig = tc
    }
  }

  const payload: Record<string, unknown> = {
    contents: [{ role: "user", parts: [{ text: req.userPrompt }] }],
    generationConfig,
  }

  if (req.systemInstruction && req.systemInstruction.trim()) {
    payload.systemInstruction = {
      parts: [{ text: req.systemInstruction }],
    }
  }

  return payload
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0 || mockTransport) return Promise.resolve()
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export async function callGeminiStructured(
  req: GeminiClientRequest,
  transportOverride?: GeminiTransportFn
): Promise<GeminiClientResponse> {
  const transport = transportOverride || mockTransport || defaultHttpTransport()
  const isMocked = Boolean(transportOverride || mockTransport)
  const keys = isMocked && getGeminiApiKeys().length === 0 ? ["mock-api-key"] : getGeminiApiKeys()

  if (keys.length === 0) {
    throw new Error("No Gemini API keys configured in environment variables")
  }

  const baseModels = req.preferredModel
    ? [req.preferredModel, ...DEFAULT_GEMINI_MODELS.filter((m) => m !== req.preferredModel)]
    : [...DEFAULT_GEMINI_MODELS]
  const models = isMocked ? baseModels : sortGeminiModelsByHealth(baseModels)

  const timeoutMs = req.timeoutMs ?? 20000
  const maxRetries = req.maxAttemptsPerKeyModel ?? (keys.length > 1 ? 1 : 2)
  const thinkingRejectedByModels = new Set<string>()
  const allowCooldownSkip = !isMocked && hasAnyHealthyKeyModel(keys, models)

  const startKeyIdx = geminiClientKeyCursor % keys.length
  geminiClientKeyCursor = (geminiClientKeyCursor + 1) % keys.length
  const orderedKeys = keys.map((_, offset) => keys[(startKeyIdx + offset) % keys.length])

  const executeSequence = async (
    keySequence: string[],
    externalSignal?: AbortSignal
  ): Promise<GeminiClientResponse> => {
    let totalAttempts = 0
    let lastError = "All Gemini API keys and fallback models failed"
    let schemaRejectedByModel = false

    modelLoop: for (const model of models) {
      for (const apiKey of keySequence) {
        if (externalSignal?.aborted) {
          throw new Error("Request superseded by faster response")
        }
        if (allowCooldownSkip && isGeminiKeyModelCoolingDown(apiKey, model)) {
          continue
        }

        for (let retry = 0; retry < maxRetries; retry++) {
          if (externalSignal?.aborted) {
            throw new Error("Request superseded by faster response")
          }
          totalAttempts++
          const payload = buildPayload(req, {
            includeSchema: !schemaRejectedByModel && Boolean(req.responseJsonSchema),
            includeThinking: !thinkingRejectedByModels.has(model),
            model,
          })

          try {
            const { status, bodyText } = await transport({
              model,
              apiKey,
              payload,
              timeoutMs,
              signal: externalSignal,
            })

            if (externalSignal?.aborted) {
              throw new Error("Request superseded by faster response")
            }

            if (status === 400) {
              const lowerBody = bodyText.toLowerCase()
              if (
                req.fastThinking &&
                !thinkingRejectedByModels.has(model) &&
                (lowerBody.includes("thinking") || lowerBody.includes("unknown name"))
              ) {
                thinkingRejectedByModels.add(model)
                retry--
                continue
              }
              if (!schemaRejectedByModel && req.responseJsonSchema) {
                // Some model/API versions reject complex responseJsonSchema syntax with 400
                schemaRejectedByModel = true
                retry--
                continue
              }
            }

            if (status === 429) {
              lastError = `HTTP ${status} (${model})`
              if (!isMocked) {
                markGeminiKeyModelRateLimited(apiKey, model, 25_000)
              }
              // Rotate immediately to a fresh key when rate-limited and multiple keys exist
              if (keySequence.length > 1) {
                break
              }
              const backoffMs = Math.min(2000, 300 * Math.pow(2, retry) + Math.floor(Math.random() * 120))
              await sleep(backoffMs)
              continue
            }

            if (status === 503 || status === 502 || status === 504) {
              lastError = sanitizeErrorMessage(`HTTP ${status} (${model}): ${bodyText.slice(0, 220)}`)
              // 503 "high demand" is usually model-wide: cool down this model and immediately switch to fallback model
              if (!isMocked) {
                markGeminiModelOverloaded(model, 60_000)
              }
              if (models.length > 1) {
                continue modelLoop
              }
              if (keySequence.length > 1) {
                break
              }
              const backoffMs = Math.min(1500, 250 * Math.pow(2, retry))
              await sleep(backoffMs)
              continue
            }

            if (status === 404) {
              lastError = sanitizeErrorMessage(`HTTP 404 (${model}): ${bodyText.slice(0, 220)}`)
              if (!isMocked) {
                markGeminiModelOverloaded(model, 300_000)
              }
              // Model unavailable on endpoint — skip remaining keys and jump straight to next fallback model
              continue modelLoop
            }

            if (status === 401 || status === 403) {
              lastError = sanitizeErrorMessage(`HTTP ${status} (${model}): ${bodyText.slice(0, 220)}`)
              if (!isMocked && isPermanentGeminiKeyError(status, bodyText)) {
                markGeminiKeyDisabled(apiKey)
              }
              break
            }

            if (status >= 400) {
              lastError = sanitizeErrorMessage(`HTTP ${status} (${model}): ${bodyText.slice(0, 220)}`)
              break
            }

            const parsed = JSON.parse(bodyText)
            const candidate = parsed?.candidates?.[0]
            const finishReason = String(candidate?.finishReason || "UNKNOWN")
            const text = String(candidate?.content?.parts?.map((p: any) => p?.text || "").join("") || "").trim()

            if (!text) {
              const blockReason = parsed?.promptFeedback?.blockReason || finishReason
              lastError = `Empty response from ${model} (finishReason=${blockReason})`
              if (
                keySequence.length > 1 ||
                finishReason === "SAFETY" ||
                finishReason === "PROHIBITED_CONTENT"
              ) {
                break // Rotate key/model right away instead of retrying on the same blocked node
              }
              continue
            }

            return {
              text,
              modelUsed: model,
              finishReason,
              usage: parsed?.usageMetadata,
              attempts: totalAttempts,
            }
          } catch (err) {
            if (externalSignal?.aborted || (err instanceof Error && err.name === "SupersededAbortError")) {
              throw new Error("Request superseded by faster response")
            }
            const msg = err instanceof Error ? err.message : String(err)
            const isTimeoutOrAbort =
              (err instanceof Error && err.name === "AbortError") ||
              /abort|timed?\s*out/i.test(msg)
            lastError = sanitizeErrorMessage(`${model}: ${isTimeoutOrAbort ? "Request timed out" : msg}`)
            // Immediately rotate & briefly cool stalled key/model instead of retrying the same hung connection
            if (isTimeoutOrAbort) {
              if (!isMocked) {
                markGeminiKeyModelRateLimited(apiKey, model, 15_000)
              }
              break
            }
            if (retry + 1 < maxRetries) {
              await sleep(250 * (retry + 1))
            }
          }
        }
      }
    }

    throw new Error(lastError)
  }

  const hedgeDelay = Number(req.hedgeDelayMs || 0)
  if (hedgeDelay <= 0 || orderedKeys.length < 2) {
    return executeSequence(orderedKeys)
  }

  return await new Promise<GeminiClientResponse>((resolve, reject) => {
    const primaryCtrl = new AbortController()
    const hedgeCtrl = new AbortController()
    let settled = false
    let hedgeStarted = false
    let pendingBranches = 1
    let lastErr: unknown = new Error("Gemini hedged request failed")

    const finishSuccess = (res: GeminiClientResponse, winner: "primary" | "hedge") => {
      if (settled) return
      settled = true
      clearTimeout(hedgeTimer)
      if (winner === "primary") {
        hedgeCtrl.abort()
      } else {
        primaryCtrl.abort()
      }
      resolve(res)
    }

    const finishError = (err: unknown) => {
      pendingBranches--
      if (settled) return
      lastErr = err
      if (!hedgeStarted || pendingBranches <= 0) {
        settled = true
        clearTimeout(hedgeTimer)
        reject(lastErr instanceof Error ? lastErr : new Error(String(lastErr)))
      }
    }

    const hedgeKeys = [...orderedKeys.slice(1), orderedKeys[0]]
    const hedgeTimer = setTimeout(() => {
      if (settled) return
      hedgeStarted = true
      pendingBranches++
      executeSequence(hedgeKeys, hedgeCtrl.signal).then(
        (res) => finishSuccess(res, "hedge"),
        finishError
      )
    }, hedgeDelay)

    executeSequence(orderedKeys, primaryCtrl.signal).then(
      (res) => finishSuccess(res, "primary"),
      finishError
    )
  })
}

export async function callGeminiJson<T = unknown>(
  req: GeminiClientRequest,
  transportOverride?: GeminiTransportFn
): Promise<{ data: T; meta: Omit<GeminiClientResponse, "text"> }> {
  const res = await callGeminiStructured(req, transportOverride)
  const data = robustJsonParse<T>(res.text)
  return {
    data,
    meta: {
      modelUsed: res.modelUsed,
      finishReason: res.finishReason,
      usage: res.usage,
      attempts: res.attempts,
    },
  }
}

