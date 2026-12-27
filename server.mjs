import http from "node:http"
import fs from "node:fs"
import path from "node:path"
import { createRequire } from "node:module"
import next from "next"
import { Server as SocketIOServer } from "socket.io"
import { jwtVerify } from "jose"

const require = createRequire(import.meta.url)

const SUPPORT_SOCKET_PATH = "/api/socket/io"
const SUPPORT_ADMIN_ROOM = "support:admins"
const COOKIE_NAME = "admin_token"

const dev = !process.argv.includes("--production") && process.env.NODE_ENV !== "production"
const hostname = process.env.HOSTNAME || "0.0.0.0"
const port = Number.parseInt(process.env.PORT || "3000", 10) || 3000

function parseAdminToken(req) {
  const authHeader = req.headers?.authorization
  if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim()
  }

  const cookieHeader = req.headers?.cookie
  if (typeof cookieHeader === "string") {
    const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]*)`))
    if (match) {
      return decodeURIComponent(match[1])
    }
  }
  return ""
}

function resolveSocketIdentity(payload) {
  if (!payload || typeof payload !== "object") return null

  const role = typeof payload.role === "string" ? payload.role : ""
  const instituteId = typeof payload.instituteId === "string" ? payload.instituteId.trim() : ""
  const instituteName = typeof payload.instituteName === "string" ? payload.instituteName.trim() : ""
  const instituteCode = typeof payload.instituteCode === "string" ? payload.instituteCode.trim() : ""

  const isSuperAdmin = !instituteId && (role === "super_admin" || role === "admin")
  const isInstitute = Boolean(
    instituteId &&
      role !== "department" &&
      role !== "team_member" &&
      (role === "institute" || role === "coaching_institute" || role === "admin" || Boolean(instituteName))
  )

  if (!isSuperAdmin && !isInstitute) return null

  return {
    userId: String(payload.id || payload.sub || ""),
    name: typeof payload.name === "string" && payload.name.trim() ? payload.name.trim() : "Support User",
    email: typeof payload.email === "string" ? payload.email : "",
    role,
    instituteId,
    instituteName: instituteName || "Organization",
    instituteCode,
    isSuperAdmin,
    isInstitute,
  }
}

function computePresenceSnapshot(io) {
  const rooms = io.sockets.adapter.rooms
  const adminRoom = rooms.get(SUPPORT_ADMIN_ROOM)
  const adminOnlineCount = adminRoom ? adminRoom.size : 0
  const onlineInstituteIds = []

  for (const [roomName, members] of rooms.entries()) {
    if (roomName.startsWith("support:institute:") && members && members.size > 0) {
      onlineInstituteIds.push(roomName.slice("support:institute:".length))
    }
  }

  return { adminOnlineCount, onlineInstituteIds }
}

// Detect if native SWC binary is blocked (e.g. Windows Application Control) and fall back to installed WASM + Webpack
let useTurbopack = dev
if (dev) {
  let nativeSwcAvailable = true
  try {
    require("@next/swc-win32-x64-msvc")
  } catch {
    nativeSwcAvailable = false
  }
  if (!nativeSwcAvailable) {
    const wasmDir = path.join(process.cwd(), "node_modules", "@next", "swc-wasm-nodejs")
    if (fs.existsSync(path.join(wasmDir, "wasm.js"))) {
      if (!process.env.NEXT_TEST_WASM_DIR) {
        process.env.NEXT_TEST_WASM_DIR = wasmDir
      }
      useTurbopack = false
      console.warn("> Native SWC unavailable; using @next/swc-wasm-nodejs + webpack fallback.")
    }
  }
}

const app = next({
  dev,
  hostname: hostname === "0.0.0.0" ? "localhost" : hostname,
  port,
  turbopack: useTurbopack,
  ...(dev && !useTurbopack ? { webpack: true } : {}),
})

const handle = app.getRequestHandler()

app
  .prepare()
  .then(() => {
    const jwtSecret = new TextEncoder().encode(
      process.env.AUTH_SECRET || "progrentures-auth-secret-change-in-production"
    )

    // Keep NextCustomServer from registering an unfiltered upgrade handler before Socket.IO routing is checked;
    // in NextCustomServer, `app.upgradeHandler` exposes router-server's dev HMR + proxy upgrade handler (unlike `getUpgradeHandler()`).
    app.didWebSocketSetup = true
    const nextUpgradeHandler =
      app.upgradeHandler || (typeof app.getUpgradeHandler === "function" ? app.getUpgradeHandler() : null)

    const httpServer = http.createServer((req, res) => {
      if (req.url && req.url.startsWith(SUPPORT_SOCKET_PATH)) {
        return
      }
      Promise.resolve(handle(req, res)).catch((err) => {
        console.error("Request handler error:", err)
        if (!res.headersSent) {
          res.statusCode = 500
          res.end("Internal Server Error")
        }
      })
    })

    const io = new SocketIOServer(httpServer, {
      path: SUPPORT_SOCKET_PATH,
      addTrailingSlash: false,
      transports: ["websocket", "polling"],
      pingInterval: 25000,
      pingTimeout: 20000,
      maxHttpBufferSize: 1e6,
    })

    globalThis.__sasSupportSocketIO = io

    io.use(async (socket, nextAuth) => {
      try {
        const token = parseAdminToken(socket.request)
        if (!token) {
          return nextAuth(new Error("Unauthorized"))
        }
        const { payload } = await jwtVerify(token, jwtSecret)
        const identity = resolveSocketIdentity(payload)
        if (!identity) {
          return nextAuth(new Error("Unauthorized"))
        }
        socket.data.identity = identity
        return nextAuth()
      } catch {
        return nextAuth(new Error("Unauthorized"))
      }
    })

    const emitPresence = () => {
      const snapshot = computePresenceSnapshot(io)
      io.to(SUPPORT_ADMIN_ROOM).emit("support:presence", snapshot)
      for (const instId of snapshot.onlineInstituteIds) {
        io.to(`support:institute:${instId}`).emit("support:presence", snapshot)
      }
    }

    io.on("connection", (socket) => {
      const identity = socket.data.identity
      if (!identity) {
        socket.disconnect(true)
        return
      }

      if (identity.isSuperAdmin) {
        socket.join(SUPPORT_ADMIN_ROOM)
      } else if (identity.instituteId) {
        socket.join(`support:institute:${identity.instituteId}`)
      }

      emitPresence()

      socket.on("support:typing", (payload) => {
        if (!payload || typeof payload !== "object") return
        const isTyping = Boolean(payload.isTyping)
        const queryId = typeof payload.queryId === "string" ? payload.queryId.slice(0, 64) : undefined
        const timestamp = Date.now()

        if (identity.isInstitute && identity.instituteId) {
          const eventPayload = {
            threadId: identity.instituteId,
            queryId,
            senderRole: "institute",
            senderName: identity.instituteName || identity.name || "Organization",
            isTyping,
            timestamp,
          }
          io.to(SUPPORT_ADMIN_ROOM).emit("support:typing", eventPayload)
          return
        }

        if (identity.isSuperAdmin) {
          const targetThreadId = typeof payload.threadId === "string" ? payload.threadId.trim() : ""
          if (!targetThreadId) return
          socket.data.activeTypingTarget = isTyping ? targetThreadId : ""
          const eventPayload = {
            threadId: targetThreadId,
            queryId,
            senderRole: "admin",
            senderName: "Progrentures Support Desk",
            isTyping,
            timestamp,
          }
          io.to(`support:institute:${targetThreadId}`).emit("support:typing", eventPayload)
          socket.to(SUPPORT_ADMIN_ROOM).emit("support:typing", eventPayload)
        }
      })

      // Lightweight client-initiated nudge fallback if an API worker could not access globalThis directly
      socket.on("support:sync-nudge", (payload) => {
        if (!payload || typeof payload !== "object") return
        if (identity.isInstitute && identity.instituteId) {
          io.to(SUPPORT_ADMIN_ROOM).emit("support:sync-nudge", {
            threadId: identity.instituteId,
            senderRole: "institute",
            autoReplied: Boolean(payload.autoReplied),
          })
          return
        }
        if (identity.isSuperAdmin && typeof payload.threadId === "string" && payload.threadId.trim()) {
          io.to(`support:institute:${payload.threadId.trim()}`).emit("support:sync-nudge", {
            threadId: payload.threadId.trim(),
            senderRole: "admin",
          })
        }
      })

      socket.on("disconnect", () => {
        if (identity.isInstitute && identity.instituteId) {
          io.to(SUPPORT_ADMIN_ROOM).emit("support:typing", {
            threadId: identity.instituteId,
            senderRole: "institute",
            senderName: identity.instituteName || identity.name || "Organization",
            isTyping: false,
            timestamp: Date.now(),
          })
        } else if (identity.isSuperAdmin && socket.data.activeTypingTarget) {
          const targetThreadId = socket.data.activeTypingTarget
          const clearPayload = {
            threadId: targetThreadId,
            senderRole: "admin",
            senderName: "Progrentures Support Desk",
            isTyping: false,
            timestamp: Date.now(),
          }
          io.to(`support:institute:${targetThreadId}`).emit("support:typing", clearPayload)
          socket.to(SUPPORT_ADMIN_ROOM).emit("support:typing", clearPayload)
        }
        emitPresence()
      })
    })

    httpServer.on("upgrade", (req, socket, head) => {
      if (req.url && req.url.startsWith(SUPPORT_SOCKET_PATH)) {
        return
      }
      if (typeof nextUpgradeHandler === "function") {
        Promise.resolve(nextUpgradeHandler(req, socket, head)).catch(() => {
          socket.destroy()
        })
      }
    })

    const shutdown = () => {
      io.close(() => {
        httpServer.close(() => process.exit(0))
      })
    }
    process.on("SIGINT", shutdown)
    process.on("SIGTERM", shutdown)

    httpServer.listen(port, hostname, () => {
      const displayHost = hostname === "0.0.0.0" ? "localhost" : hostname
      console.log(`> Ready on http://${displayHost}:${port} (${dev ? "dev" : "production"} + Socket.IO)`)
    })
  })
  .catch((err) => {
    console.error("Failed to start server:", err)
    process.exit(1)
  })
