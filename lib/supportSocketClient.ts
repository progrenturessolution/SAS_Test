"use client"

import { io, type Socket } from "socket.io-client"
import { SUPPORT_SOCKET_PATH } from "./supportSocketShared"

let sharedSocket: Socket | null = null
let refCount = 0

function createConfiguredSocket(): Socket {
  return io({
    path: SUPPORT_SOCKET_PATH,
    transports: ["websocket", "polling"],
    withCredentials: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 800,
    reconnectionDelayMax: 6000,
    timeout: 10000,
    autoConnect: true,
  })
}

export function acquireSupportSocket(): Socket | null {
  if (typeof window === "undefined") return null
  if (!sharedSocket) {
    sharedSocket = createConfiguredSocket()
  } else if (sharedSocket.disconnected) {
    sharedSocket.connect()
  }
  refCount += 1
  return sharedSocket
}

export function releaseSupportSocket(): void {
  refCount = Math.max(0, refCount - 1)
  if (refCount === 0 && sharedSocket) {
    try {
      sharedSocket.removeAllListeners()
      sharedSocket.disconnect()
    } catch {
      // Ignore disconnect errors on teardown
    }
    sharedSocket = null
  }
}

export function getExistingSupportSocket(): Socket | null {
  return sharedSocket
}

