"use client"

import { Clock, Camera, CheckCircle2, Calculator, FileText } from "lucide-react"
import { useEffect, useRef, useState, type MutableRefObject } from "react"
import { ProcrentureLogo } from "@/components/exam/BrandLogo"
import {
  acquireCameraStreamWithTimeout,
  ensureFaceDetectionCdnPreconnect,
  getFaceDetectionCdnUrl,
  isLiveVideoStream,
  preloadFaceDetectionModule,
  releaseProctoringSession,
  type ProctoringDetectorLike,
  type ProctoringSessionHandle,
} from "@/lib/proctoringSession"

const waitForIdleFrameOrDelay = (delayMs: number) =>
  new Promise<void>((resolve) => {
    if (typeof window !== "undefined" && typeof (window as any).requestIdleCallback === "function") {
      ;(window as any).requestIdleCallback(() => resolve(), { timeout: delayMs })
      return
    }
    setTimeout(resolve, delayMs)
  })

export { ProcrentureLogo }

// ─── Exam Header ──────────────────────────────────────────────────────────────

interface ExamHeaderProps {
  title: string
  section: string
  timeLeft: number
  duration: number
  sectionTimeLeft?: number
  sectionDuration?: number
  timingMode?: "combined" | "section_wise" | "grouped"
  studentName: string
  rollNo: string
  onSubmit?: () => void
  onToggleCalculator?: () => void
  onToggleInstructions?: () => void
  warningCount?: number
  maxWarnings?: number
  endTimeLabel?: string
  instituteLogo?: string | null
  instituteName?: string
  themeColor?: string
}

export function ExamHeader({
  title,
  section,
  timeLeft,
  duration,
  sectionTimeLeft,
  sectionDuration,
  timingMode,
  studentName,
  rollNo,
  onSubmit,
  onToggleCalculator,
  onToggleInstructions,
  warningCount = 0,
  maxWarnings = 3,
  endTimeLabel,
  instituteLogo,
  instituteName,
  themeColor,
}: ExamHeaderProps) {
  const hours = Math.floor(timeLeft / 3600)
  const mins = Math.floor((timeLeft % 3600) / 60).toString().padStart(2, "0")
  const secs = (timeLeft % 60).toString().padStart(2, "0")
  const timeFormatted = hours > 0 ? `${hours}:${mins}:${secs}` : `${mins}:${secs}`

  const isSectionWise = (timingMode === "section_wise" || timingMode === "grouped") && sectionTimeLeft !== undefined
  const activeSecs = isSectionWise ? Math.max(0, sectionTimeLeft!) : timeLeft
  const activeHours = Math.floor(activeSecs / 3600)
  const activeMins = Math.floor((activeSecs % 3600) / 60).toString().padStart(2, "0")
  const activeSecsRem = (activeSecs % 60).toString().padStart(2, "0")
  const activeFormatted =
    activeHours > 0 ? `${activeHours}:${activeMins}:${activeSecsRem}` : `${activeMins}:${activeSecsRem}`

  const urgentThreshold = isSectionWise
    ? Math.max(30, (sectionDuration || duration) * 0.2)
    : duration * 0.25
  const isUrgent = activeSecs <= urgentThreshold
  const timerColor = isUrgent ? "text-red-600" : "text-foreground"
  const timerBorder = isUrgent ? "border-red-500 bg-red-50 animate-pulse" : "border-gray-200 bg-white"
  const timerIconColor = isUrgent ? "text-red-600" : "text-primary"
  
  const initials = studentName.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2)

  return (
    <header className="bg-white border-b border-gray-200 px-2 sm:px-6 py-1.5 sm:py-3 flex items-center justify-between gap-1.5 sm:gap-3 shrink-0 h-14 sm:h-20 relative select-none overflow-hidden">
      {/* Left section: Logo and Title */}
      <div className="flex flex-1 items-center gap-1.5 sm:gap-3 min-w-0 lg:max-w-[30%]">
        {instituteLogo ? (
          <div className="flex shrink-0 items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={instituteLogo}
              alt={instituteName || "Institute Logo"}
              className="h-6 sm:h-9 max-w-[68px] sm:max-w-[160px] shrink-0 object-contain"
            />
          </div>
        ) : instituteName ? (
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <div
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-white font-bold text-xs shrink-0 shadow-xs"
              style={{ backgroundColor: themeColor || "#2D3A4A" }}
            >
              {instituteName.charAt(0).toUpperCase()}
            </div>
            <span className="hidden min-[440px]:inline text-xs sm:text-sm font-bold text-gray-800 truncate max-w-[84px] sm:max-w-[180px]">
              {instituteName}
            </span>
          </div>
        ) : (
          <>
            <div className="sm:hidden shrink-0">
              <ProcrentureLogo small />
            </div>
            <div className="hidden sm:block shrink-0">
              <ProcrentureLogo />
            </div>
          </>
        )}
        <div className="hidden lg:block h-8 border-l border-gray-200 mx-1 shrink-0" />
        <div className="hidden lg:block min-w-0 flex-1">
          <p className="text-xs sm:text-sm font-bold text-foreground truncate">{title}</p>
          <p className="text-[10px] sm:text-xs text-gray-400 truncate">{section}</p>
        </div>
      </div>

      {/* Center section: Timer Block (in-flow on mobile/tablet so it never overlaps right buttons; centered on desktop) */}
      <div className={`flex items-center gap-1.5 sm:gap-2.5 px-2 sm:px-4 py-1 sm:py-1.5 rounded-lg sm:rounded-xl border-2 transition-all duration-500 ${timerBorder} shrink-0 shadow-xs lg:absolute lg:left-1/2 lg:-translate-x-1/2 lg:z-10`}>
        <Clock className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${timerIconColor} shrink-0`} />
        <div className="text-center">
          <p className="hidden sm:block text-[7px] sm:text-[9px] text-gray-400 font-bold uppercase tracking-widest leading-none mb-0.5 truncate max-w-[160px]">
            {isSectionWise
              ? `${section} Timer`
              : endTimeLabel
                ? `Time Left · Closes ${endTimeLabel}`
                : "Time Left"}
          </p>
          <p className={`text-xs sm:text-2xl font-black tabular-nums leading-none ${timerColor}`}>
            {activeFormatted}
          </p>
        </div>
        {isSectionWise && (
          <div className="hidden md:flex flex-col border-l border-gray-200 pl-2.5 text-left">
            <span className="text-[8px] font-bold uppercase tracking-wider text-gray-400 leading-none mb-0.5">
              Total Left
            </span>
            <span className="text-xs font-bold tabular-nums text-[#324158] leading-none">
              {timeFormatted}
            </span>
          </div>
        )}
      </div>

      {/* Right section: Profile and Stats */}
      <div className="flex items-center gap-1 sm:gap-2.5 shrink-0 min-w-0">
        {onToggleInstructions && (
          <button
            type="button"
            onClick={onToggleInstructions}
            className="flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg sm:rounded-xl border border-gray-200 bg-white hover:bg-gray-50 active:bg-gray-100 text-[#324158] text-xs font-bold shadow-2xs transition-colors cursor-pointer shrink-0 touch-manipulation"
            title="View Exam Instructions"
            aria-label="View Exam Instructions"
          >
            <FileText className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#324158]" />
            <span className="hidden xl:inline">Instructions</span>
          </button>
        )}
        {onToggleCalculator && (
          <button
            type="button"
            onClick={onToggleCalculator}
            className="flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg sm:rounded-xl border border-gray-200 bg-white hover:bg-gray-50 active:bg-gray-100 text-[#324158] text-xs font-bold shadow-2xs transition-colors cursor-pointer shrink-0 touch-manipulation"
            title="Open Calculator"
            aria-label="Open Calculator"
          >
            <Calculator className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#324158]" />
            <span className="hidden xl:inline">Calculator</span>
          </button>
        )}
        {onSubmit && (
          <button
            type="button"
            onClick={onSubmit}
            className="hidden sm:flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-bold text-xs shadow-xs transition-all cursor-pointer shrink-0 touch-manipulation"
          >
            <CheckCircle2 size={14} className="shrink-0" />
            <span>Submit Exam</span>
          </button>
        )}
        {warningCount > 0 && (
          <div className="hidden sm:flex items-center gap-1.5 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg">
            <span className="text-xs text-amber-700 font-semibold">Warnings: {warningCount}/{maxWarnings}</span>
          </div>
        )}
        <div className="hidden min-[380px]:flex text-right flex-col items-end max-w-[54px] sm:max-w-[110px] lg:max-w-[150px] min-w-0">
          <p className="text-[10px] sm:text-sm font-bold text-foreground leading-tight truncate max-w-full hover:text-primary transition-colors cursor-default" title={studentName}>
            {studentName}
          </p>
          <div className="flex items-center gap-1 text-[8px] sm:text-xs text-gray-400 font-medium max-w-full">
            <span className="hidden sm:inline shrink-0">Roll No:</span>
            <span className="truncate">{rollNo}</span>
          </div>
        </div>
        <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-full bg-primary flex items-center justify-center shrink-0 shadow-sm border border-gray-200 group relative">
          <span className="text-white text-[9px] sm:text-xs font-bold">{initials}</span>
          {/* Simple Mobile Warning indicator */}
          {warningCount > 0 && (
            <div className="sm:hidden absolute -top-1 -right-1 w-3.5 h-3.5 bg-amber-500 rounded-full border-2 border-white flex items-center justify-center shadow-xs" title={`${warningCount} Warning${warningCount > 1 ? 's' : ''}`}>
               <span className="text-[7px] text-white font-black">{warningCount}</span>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}

// ─── Proctoring Camera (real getUserMedia + face detection) ───────────────────

interface ProctoringCameraProps {
  onFaceEvent?: (event: "no-face" | "multiple-faces" | "face-ok") => void
  onCameraStatusChange?: (status: "loading" | "active" | "denied" | "error") => void
  sessionRef?: MutableRefObject<ProctoringSessionHandle | null>
  preserveSessionOnUnmount?: boolean
}

export function ProctoringCamera({
  onFaceEvent,
  onCameraStatusChange,
  sessionRef,
  preserveSessionOnUnmount = false,
}: ProctoringCameraProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const detectorRef = useRef<any>(null)
  const checkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastFaceCountRef = useRef<number>(-1)
  const lastReportTimeRef = useRef<number>(0)
  const cameraReadyTimeRef = useRef<number>(0)
  const inFlightRef = useRef<boolean>(false)
  const consecutiveNoFaceRef = useRef<number>(0)
  const onFaceEventRef = useRef<ProctoringCameraProps["onFaceEvent"]>(onFaceEvent)

  const [camStatus, setCamStatus] = useState<"loading" | "active" | "denied" | "error">("loading")
  const [faceStatus, setFaceStatus] = useState<"detecting" | "ok" | "none" | "multiple">("detecting")

  const REPORT_INTERVAL = 8000
  const GRACE_PERIOD = 10000
  const SAMPLE_WIDTH = 192
  const SAMPLE_HEIGHT = 144

  useEffect(() => {
    onFaceEventRef.current = onFaceEvent
  }, [onFaceEvent])

  useEffect(() => {
    onCameraStatusChange?.(camStatus)
  }, [camStatus, onCameraStatusChange])

  useEffect(() => {
    let cancelled = false
    let activeStream: MediaStream | null = null

    const clearScheduledCheck = () => {
      if (checkTimerRef.current) {
        clearTimeout(checkTimerRef.current)
        checkTimerRef.current = null
      }
    }

    const setup = async () => {
      try {
        const video = videoRef.current
        const canvas = canvasRef.current
        if (!video || !canvas) return

        setCamStatus("loading")
        setFaceStatus("detecting")

        const overlayCtx = canvas.getContext("2d")
        if (!overlayCtx) return

        const isCompactDevice =
          typeof window !== "undefined" &&
          (window.innerWidth < 768 || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent || ""))

        const session = sessionRef?.current
        const reusedExistingStream = isLiveVideoStream(session?.stream)

        if (reusedExistingStream && session?.stream) {
          activeStream = session.stream
        } else {
          if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
            throw Object.assign(new Error("Camera API unavailable in this browser"), {
              name: "NotSupportedError",
            })
          }

          ensureFaceDetectionCdnPreconnect()

          // Acquire lightweight camera stream with timeout guard so mobile browsers never spin forever
          const primaryConstraints: MediaStreamConstraints = {
            video: {
              width: { ideal: isCompactDevice ? 320 : 480, max: 640 },
              height: { ideal: isCompactDevice ? 240 : 360, max: 480 },
              frameRate: { ideal: 15, max: 20 },
              facingMode: "user",
            },
            audio: false,
          }

          activeStream = await acquireCameraStreamWithTimeout({
            getUserMedia: (constraints) => navigator.mediaDevices.getUserMedia(constraints),
            primaryConstraints,
            fallbackConstraints: { video: true, audio: false },
            timeoutMs: 12000,
            isCancelled: () => cancelled,
          })

          if (session && activeStream) {
            session.stream = activeStream
          }
        }

        if (cancelled || !activeStream) {
          if (!preserveSessionOnUnmount && activeStream) {
            activeStream.getTracks().forEach((track) => track.stop())
          }
          return
        }

        video.srcObject = activeStream
        video.muted = true
        video.playsInline = true

        await Promise.race([
          video.play().catch(() => {
            // Autoplay promise rejection handled gracefully via readyState checks
          }),
          new Promise<void>((resolve) => setTimeout(resolve, 1200)),
        ])

        if (cancelled) {
          if (!preserveSessionOnUnmount) {
            activeStream.getTracks().forEach((track) => track.stop())
          }
          return
        }

        const resizeOverlay = () => {
          const w = video.videoWidth || 320
          const h = video.videoHeight || 240
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w
            canvas.height = h
          }
        }

        if (video.readyState >= 2) resizeOverlay()
        else video.addEventListener("loadedmetadata", resizeOverlay, { once: true })

        setCamStatus("active")
        cameraReadyTimeRef.current = Date.now()

        // Create tiny offscreen canvas for ML sampling (192x144 uses >10x fewer pixels than 640x480)
        if (!sampleCanvasRef.current && typeof document !== "undefined") {
          const offscreen = document.createElement("canvas")
          offscreen.width = SAMPLE_WIDTH
          offscreen.height = SAMPLE_HEIGHT
          sampleCanvasRef.current = offscreen
        }

        const handleResults = (results: any) => {
          if (cancelled) return

          const detections = results?.detections ?? []
          const faces = detections.length
          const now = Date.now()

          // Draw only transparent face bounding box overlays (video renders natively on GPU at 0 JS cost)
          overlayCtx.clearRect(0, 0, canvas.width, canvas.height)
          if (faces > 0) {
            overlayCtx.strokeStyle = faces > 1 ? "#FF0000" : "#10B981"
            overlayCtx.lineWidth = 2.5
            detections.forEach((detection: any) => {
              const b = detection.boundingBox
              if (!b) return
              const x = (b.xCenter - b.width / 2) * canvas.width
              const y = (b.yCenter - b.height / 2) * canvas.height
              const w = b.width * canvas.width
              const h = b.height * canvas.height
              overlayCtx.strokeRect(x, y, w, h)
            })
          }

          if (lastFaceCountRef.current !== faces) {
            if (faces === 0) setFaceStatus("none")
            else setFaceStatus(faces > 1 ? "multiple" : "ok")
            lastFaceCountRef.current = faces
          }

          if (now - cameraReadyTimeRef.current >= GRACE_PERIOD) {
            if (faces === 0) {
              consecutiveNoFaceRef.current += 1
              // Require >= 4 consecutive throttled checks (~7-8s continuous absence) + cooldown before warning
              if (consecutiveNoFaceRef.current >= 4 && now - lastReportTimeRef.current >= REPORT_INTERVAL) {
                onFaceEventRef.current?.("no-face")
                lastReportTimeRef.current = now
              }
            } else if (faces > 1) {
              consecutiveNoFaceRef.current = 0
              if (now - lastReportTimeRef.current >= REPORT_INTERVAL) {
                onFaceEventRef.current?.("multiple-faces")
                lastReportTimeRef.current = now
              }
            } else {
              consecutiveNoFaceRef.current = 0
              if (now - lastReportTimeRef.current >= REPORT_INTERVAL) {
                onFaceEventRef.current?.("face-ok")
                lastReportTimeRef.current = now
              }
            }
          }
        }

        if (session) {
          session.onResultsHandler = handleResults
        }

        let detector: ProctoringDetectorLike | null = session?.detector ?? null
        const hadWarmDetector = Boolean(detector)

        if (!detector) {
          if (session?.detectorInitPromise) {
            detector = await session.detectorInitPromise
          } else {
            // Defer heavy MediaPipe WASM initialization briefly after camera preview paints on mobile
            if (!reusedExistingStream) {
              await waitForIdleFrameOrDelay(isCompactDevice ? 650 : 250)
              if (cancelled && !session) return
            }

            const initDetector = async (): Promise<ProctoringDetectorLike | null> => {
              const faceDetection = await preloadFaceDetectionModule()
              if (!session && cancelled) return null
              if (session && !isLiveVideoStream(session.stream)) return null

              const instance: ProctoringDetectorLike = new (faceDetection as any).FaceDetection({
                locateFile: getFaceDetectionCdnUrl,
              })
              instance.setOptions?.({
                model: "short",
                minDetectionConfidence: 0.65,
              })
              instance.onResults?.((res: any) => {
                if (session) {
                  session.onResultsHandler?.(res)
                } else {
                  handleResults(res)
                }
              })

              if (typeof instance.initialize === "function") {
                let wasmTimer: ReturnType<typeof setTimeout> | null = null
                try {
                  await Promise.race([
                    instance.initialize(),
                    new Promise<void>((_, reject) => {
                      wasmTimer = setTimeout(() => reject(new Error("FaceDetection WASM init timed out")), 15000)
                    }),
                  ])
                } finally {
                  if (wasmTimer) clearTimeout(wasmTimer)
                }
              }

              return instance
            }

            const initPromise = initDetector()
            if (session) session.detectorInitPromise = initPromise
            try {
              detector = await initPromise
              if (session) {
                if (isLiveVideoStream(session.stream) && detector) {
                  session.detector = detector
                } else {
                  await detector?.close?.()
                  detector = null
                }
              }
            } catch {
              if (session) session.detectorInitPromise = null
              // Keep live webcam active cleanly even if CDN WASM download fails on restricted mobile networks
              return
            }
          }
        }

        if (cancelled || !detector) return
        if (!session) {
          detector.onResults?.(handleResults)
        }

        detectorRef.current = detector

        // Throttled adaptive inference loop (~1.8s on mobile, ~1.2s on desktop) instead of 60 FPS RAF loop
        const baseIntervalMs = isCompactDevice ? 1800 : 1200

        const scheduleNextCheck = (delayMs: number) => {
          clearScheduledCheck()
          if (cancelled) return
          checkTimerRef.current = setTimeout(() => {
            void runDetectionCheck()
          }, delayMs)
        }

        const runDetectionCheck = async () => {
          if (cancelled) return

          if (document.hidden) {
            scheduleNextCheck(baseIntervalMs)
            return
          }

          const vw = video.videoWidth
          const vh = video.videoHeight
          let nextDelay = baseIntervalMs

          if (video.readyState >= 2 && vw > 0 && vh > 0 && detectorRef.current && !inFlightRef.current) {
            resizeOverlay()
            const sampleCanvas = sampleCanvasRef.current
            const sampleCtx = sampleCanvas?.getContext("2d")
            if (sampleCanvas && sampleCtx) {
              const maxSampleDim = 224
              const scale = Math.min(1, maxSampleDim / Math.max(vw, vh))
              const sw = Math.max(96, Math.round(vw * scale))
              const sh = Math.max(96, Math.round(vh * scale))
              if (sampleCanvas.width !== sw || sampleCanvas.height !== sh) {
                sampleCanvas.width = sw
                sampleCanvas.height = sh
              }
              inFlightRef.current = true
              const tStart = performance.now()
              try {
                sampleCtx.drawImage(video, 0, 0, sw, sh)
                await (detectorRef.current as any).send({ image: sampleCanvas })
              } catch {
                // Keep interval running smoothly if a single frame drops
              } finally {
                inFlightRef.current = false
                const elapsed = performance.now() - tStart
                // Keep >= 85% CPU idle headroom on low-end mobile devices
                nextDelay = Math.max(baseIntervalMs, Math.min(4000, Math.round(elapsed * 6)))
              }
            }
          }

          scheduleNextCheck(nextDelay)
        }

        const handleVisibilityChange = () => {
          if (!document.hidden && !cancelled) {
            // Grant a clean face-realignment grace window & resume mobile video after phone calls or screen locks
            consecutiveNoFaceRef.current = 0
            cameraReadyTimeRef.current = Date.now()
            video.play().catch(() => {})
            scheduleNextCheck(800)
          }
        }
        document.addEventListener("visibilitychange", handleVisibilityChange)

        // Start check quickly when reusing warm detector, or after short settle delay on cold init
        scheduleNextCheck(hadWarmDetector ? 300 : 600)

        return () => {
          document.removeEventListener("visibilitychange", handleVisibilityChange)
        }
      } catch (err) {
        if (cancelled) return
        const e = err as { name?: string }
        setCamStatus(e?.name === "NotAllowedError" || e?.name === "PermissionDeniedError" ? "denied" : "error")
      }
    }

    let cleanupVisibility: (() => void) | undefined
    void setup().then((cleanupFn) => {
      if (typeof cleanupFn === "function") cleanupVisibility = cleanupFn
    })

    return () => {
      cancelled = true
      clearScheduledCheck()
      cleanupVisibility?.()
      const session = sessionRef?.current
      if (session) {
        session.onResultsHandler = null
      }
      const video = videoRef.current
      const streamToStop = activeStream || (video?.srcObject as MediaStream | null)
      if (video) {
        video.srcObject = null
      }
      sampleCanvasRef.current = null
      if (preserveSessionOnUnmount && session) {
        return
      }
      if (session) {
        releaseProctoringSession(session)
        detectorRef.current = null
        return
      }
      if (detectorRef.current) {
        try {
          detectorRef.current.close?.()
        } catch {
          // Ignore close errors during unmount
        }
        detectorRef.current = null
      }
      if (streamToStop) {
        streamToStop.getTracks().forEach((track) => track.stop())
      }
    }
  }, [sessionRef, preserveSessionOnUnmount])

  const faceColor =
    faceStatus === "ok"
      ? "#10B981"
      : faceStatus === "multiple"
        ? "#F59E0B"
        : "#ef4444"

  const statusText =
    camStatus === "loading"
      ? "Starting camera..."
      : camStatus === "denied"
        ? "Camera access denied"
        : camStatus === "error"
          ? "Camera error"
          : faceStatus === "detecting"
            ? "Detecting face..."
            : faceStatus === "ok"
              ? "Camera Active - Face Detected"
              : faceStatus === "multiple"
                ? "Multiple Faces Detected!"
                : "Face Not Detected!"

  return (
    <div className="mb-3">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-1.5">
          <Camera className="w-3.5 h-3.5 text-gray-600" />
          <span className="text-[10px] font-bold text-gray-600 uppercase tracking-wider">Proctoring Camera</span>
        </div>
        <div className="flex items-center gap-1">
          <span className={`w-1.5 h-1.5 rounded-full ${camStatus === "active" ? "bg-red-500 animate-pulse" : "bg-gray-400"}`} />
          <span className={`text-[10px] font-semibold ${camStatus === "active" ? "text-red-500" : "text-gray-400"}`}>
            {camStatus === "active" ? "REC" : "OFF"}
          </span>
        </div>
      </div>
      <div className="bg-[#0e1117] rounded-xl overflow-hidden aspect-video relative flex items-center justify-center">
        {/* Live hardware-composited video feed + lightweight transparent bounding overlay */}
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-200 ${camStatus === "active" ? "opacity-90" : "opacity-0"}`}
        />
        <canvas
          ref={canvasRef}
          width={320}
          height={240}
          className={`absolute inset-0 w-full h-full object-cover rounded-xl pointer-events-none ${camStatus === "active" ? "opacity-100" : "opacity-0"}`}
        />

        {/* Face detection overlay circle */}
        {camStatus === "active" && (
          <div
            className="relative z-10 w-16 h-16 rounded-full border-2 border-dashed flex items-center justify-center transition-colors duration-500"
            style={{ borderColor: faceColor }}
          >
            <div
              className="w-10 h-10 rounded-full transition-colors duration-500"
              style={{ backgroundColor: faceStatus === "ok" ? "transparent" : "rgba(100,100,100,0.4)" }}
            />
          </div>
        )}

        {/* Status messages for non-active states */}
        {camStatus !== "active" && (
          <div className="flex flex-col items-center gap-2 z-10">
            <Camera className="w-8 h-8 text-gray-600" />
            <p className="text-[10px] text-gray-400 text-center px-3">{statusText}</p>
          </div>
        )}

        {/* Status label at bottom */}
        <p
          className="absolute bottom-2 left-0 right-0 text-center text-[9px] z-20 font-semibold transition-colors duration-300"
          style={{ color: camStatus === "active" ? faceColor : "#9ca3af" }}
        >
          {statusText}
        </p>

        {/* Multiple faces warning badge */}
        {faceStatus === "multiple" && (
          <div className="absolute top-2 left-0 right-0 flex justify-center z-20">
            <span className="bg-amber-500 text-white text-[9px] font-bold px-2 py-0.5 rounded-full animate-pulse">
              MULTIPLE FACES DETECTED
            </span>
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Section Tabs ─────────────────────────────────────────────────────────────

export type QuestionStatus = "answered" | "not-answered" | "review" | "not-visited"

export const statusColorMap: Record<QuestionStatus, string> = {
  answered: "bg-primary text-white",
  "not-answered": "bg-primary/15 text-primary",
  review: "bg-[#F59E0B] text-white",
  "not-visited": "bg-gray-100 text-gray-400",
}
