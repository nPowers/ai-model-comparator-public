/**
 * Real-Time Streaming Support
 * WebSocket-based streaming for web clients (not available via REST API)
 */

import { Server as SocketIOServer } from "socket.io";
import { Server as HTTPServer } from "http";
import { isFeatureEnabled } from "./dbExtended";

let io: SocketIOServer | null = null;

/**
 * Initialize Socket.IO server
 */
export function initializeStreaming(httpServer: HTTPServer): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: "*", // Configure appropriately for production
      methods: ["GET", "POST"],
    },
    path: "/api/stream",
  });

  io.on("connection", (socket: any) => {
    console.log(`[Streaming] Client connected: ${socket.id}`);

    socket.on("disconnect", () => {
      console.log(`[Streaming] Client disconnected: ${socket.id}`);
    });

    // Handle streaming query requests
    socket.on("query:start", async (data: any) => {
      const { queryId, userId } = data;
      
      // Check if streaming is enabled
      const streamingEnabled = await isFeatureEnabled("streaming");
      if (!streamingEnabled) {
        socket.emit("query:error", {
          queryId,
          error: "Streaming feature is currently disabled",
        });
        return;
      }

      console.log(`[Streaming] Query started: ${queryId} for user ${userId}`);
      
      // Join room for this query
      socket.join(`query:${queryId}`);
    });

    socket.on("query:stop", (data: any) => {
      const { queryId } = data;
      socket.leave(`query:${queryId}`);
      console.log(`[Streaming] Query stopped: ${queryId}`);
    });
  });

  return io;
}

/**
 * Get Socket.IO instance
 */
export function getIO(): SocketIOServer | null {
  return io;
}

/**
 * Emit streaming update for a query
 */
export function emitQueryUpdate(queryId: number, event: string, data: any): void {
  if (!io) {
    console.warn("[Streaming] Socket.IO not initialized");
    return;
  }

  io.to(`query:${queryId}`).emit(event, {
    queryId,
    timestamp: Date.now(),
    ...data,
  });
}

/**
 * Emit model response chunk (streaming)
 */
export function emitResponseChunk(queryId: number, modelId: number, chunk: string): void {
  emitQueryUpdate(queryId, "response:chunk", {
    modelId,
    chunk,
  });
}

/**
 * Emit model response complete
 */
export function emitResponseComplete(queryId: number, modelId: number, response: any): void {
  emitQueryUpdate(queryId, "response:complete", {
    modelId,
    response,
  });
}

/**
 * Emit model response error
 */
export function emitResponseError(queryId: number, modelId: number, error: string): void {
  emitQueryUpdate(queryId, "response:error", {
    modelId,
    error,
  });
}

/**
 * Emit query complete (all models finished)
 */
export function emitQueryComplete(queryId: number, summary: any): void {
  emitQueryUpdate(queryId, "query:complete", {
    summary,
  });
}

/**
 * Check if streaming is available and enabled
 */
export async function isStreamingAvailable(): Promise<boolean> {
  if (!io) return false;
  return await isFeatureEnabled("streaming");
}
