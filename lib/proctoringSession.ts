export type ProctoringCameraStatus = "loading" | "active" | "denied" | "error"

export interface ProctoringDetectorLike {
  onResults?: (listener: (results: any) => void) => void
  setOptions?: (options: Record<string, any>) => void
  initialize?: () => Promise<void>
  send?: (inputs: { image: any }) => Promise<void>
  close?: () => Promise<void> | void
}

export interface ProctoringSessionHandle {
  stream: MediaStream | null
  detector: ProctoringDetectorLike | null
  detectorInitPromise: Promise<ProctoringDetectorLike | null> | null
  onResultsHandler: ((results: any) => void) | null
}

let cachedFaceDetectionModulePromise: Promise<any> | null = null

export function createProctoringSessionHandle(): ProctoringSessionHandle {
  return {
    stream: null,
    detector: null,
    detectorInitPromise: null,
    onResultsHandler: null,
  }
}

export function getFaceDetectionCdnUrl(file: string): string {
  return `https://cdn.jsdelivr.net/npm/@mediapipe/face_detection/${file}`
}

/**
 * Checks whether a captured MediaStream still has at least one live video track
 * so Setup -> Start Exam transitions reuse the already-open camera without re-locking hardware.
 */
export function isLiveVideoStream(stream: MediaStream | null | undefined): stream is MediaStream {
  if (!stream || typeof stream.getVideoTracks !== "function") return false
  return stream.getVideoTracks().some((track) => track && track.readyState === "live")
}

/**
 * Releases all tracks and MediaPipe resources owned by a proctoring session handle.
 */
export function releaseProctoringSession(session: ProctoringSessionHandle | null | undefined): void {
  if (!session) return
  if (session.stream) {
    try {
      session.stream.getTracks().forEach((track) => {
        try {
          track.stop()
        } catch {
          // Ignore track stop errors during teardown
        }
      })
    } catch {
      // Ignore stream cleanup errors
    }
    session.stream = null
  }
  if (session.detector) {
    try {
      session.detector.close?.()
    } catch {
      // Ignore detector close errors during teardown
    }
    session.detector = null
  }
  session.detectorInitPromise = null
  session.onResultsHandler = null
}

/**
 * Adds preconnect hints for MediaPipe WASM/TFLite CDN assets once so mobile TLS handshake completes ahead of time.
 */
export function ensureFaceDetectionCdnPreconnect(): void {
  if (typeof document === "undefined" || !document.head) return
  const cdnOrigin = "https://cdn.jsdelivr.net"
  if (!document.head.querySelector(`link[rel="preconnect"][href="${cdnOrigin}"]`)) {
    const preconnect = document.createElement("link")
    preconnect.rel = "preconnect"
    preconnect.href = cdnOrigin
    preconnect.crossOrigin = "anonymous"
    document.head.appendChild(preconnect)
  }
  if (!document.head.querySelector(`link[rel="dns-prefetch"][href="${cdnOrigin}"]`)) {
    const dnsPrefetch = document.createElement("link")
    dnsPrefetch.rel = "dns-prefetch"
    dnsPrefetch.href = cdnOrigin
    document.head.appendChild(dnsPrefetch)
  }
}

/**
 * Caches dynamic import of `@mediapipe/face_detection` in module scope so JS chunks load at most once.
 */
export function preloadFaceDetectionModule(): Promise<any> {
  if (!cachedFaceDetectionModulePromise) {
    cachedFaceDetectionModulePromise = import("@mediapipe/face_detection").catch((err) => {
      cachedFaceDetectionModulePromise = null
      throw err
    })
  }
  return cachedFaceDetectionModulePromise
}

export interface AcquireCameraOptions {
  getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>
  primaryConstraints: MediaStreamConstraints
  fallbackConstraints?: MediaStreamConstraints
  timeoutMs?: number
  isCancelled?: () => boolean
}

function stopStreamSafe(stream: MediaStream | null | undefined): void {
  if (!stream || typeof stream.getTracks !== "function") return
  stream.getTracks().forEach((track) => {
    try {
      track.stop()
    } catch {
      // Ignore track stop errors
    }
  })
}

/**
 * Acquires a webcam stream with automatic constraint fallback and a hard timeout guard
 * so mobile browsers never spin endlessly or leak camera locks if a late promise resolves after unmount.
 */
export async function acquireCameraStreamWithTimeout({
  getUserMedia,
  primaryConstraints,
  fallbackConstraints = { video: true, audio: false },
  timeoutMs = 12000,
  isCancelled,
}: AcquireCameraOptions): Promise<MediaStream> {
  const tryConstraints = async (constraints: MediaStreamConstraints): Promise<MediaStream> => {
    const stream = await getUserMedia(constraints)
    if (isCancelled?.()) {
      stopStreamSafe(stream)
      throw Object.assign(new Error("Camera request cancelled"), { name: "AbortError" })
    }
    return stream
  }

  let timedOut = false
  let timeoutId: ReturnType<typeof setTimeout> | null = null

  const acquirePromise = (async () => {
    try {
      return await tryConstraints(primaryConstraints)
    } catch (err) {
      if (timedOut || isCancelled?.()) throw err
      const e = err as { name?: string }
      if (
        e?.name === "OverconstrainedError" ||
        e?.name === "ConstraintNotSatisfiedError" ||
        e?.name === "NotFoundError"
      ) {
        return tryConstraints(fallbackConstraints)
      }
      throw err
    }
  })().then(
    (stream) => {
      if (timedOut || isCancelled?.()) {
        stopStreamSafe(stream)
      }
      return stream
    },
    (err) => {
      throw err
    }
  )

  const timeoutPromise = new Promise<MediaStream>((_, reject) => {
    timeoutId = setTimeout(() => {
      timedOut = true
      reject(Object.assign(new Error("Camera initialization timed out"), { name: "TimeoutError" }))
    }, timeoutMs)
  })

  try {
    return await Promise.race([acquirePromise, timeoutPromise])
  } finally {
    if (timeoutId) clearTimeout(timeoutId)
  }
}
