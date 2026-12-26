import { createHash, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { extname, join, normalize } from "node:path";
import { WebSocket, WebSocketServer } from "ws";
import { RuleError } from "../shared/game.ts";
import type { Pusher } from "../shared/push.ts";
import { createService, HttpError, type Body } from "../shared/service.ts";
import { Store } from "./store.ts";

export interface Options {
  dataDir: string;
  webDir: string;
  hostPassword: string;
  pusher: Pusher;
}

export interface App {
  server: Server;
  /** Closes every connection too. Phones and the projector reconnect once a new server is up. */
  stop: () => Promise<void>;
}

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
};

const same = (a: string, b: string) =>
  timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

/** The nearest proxy adds the last entry, so earlier ones can't be trusted. */
const clientAddress = (req: IncomingMessage) =>
  String(req.headers["x-forwarded-for"] ?? "").split(",").at(-1)!.trim() || (req.socket.remoteAddress ?? "");

export function createApp({ dataDir, webDir, hostPassword, pusher }: Options): App {
  const store = new Store(dataDir);
  const service = createService({ games: store.games, save: (game) => store.save(game), hostPassword, same, pusher });

  // --- HTTP ---

  async function readBody(req: IncomingMessage): Promise<Body> {
    if (req.method !== "POST") return {};
    if (!req.headers["content-type"]?.startsWith("application/json")) throw new HttpError(415, "Send JSON.");
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req as AsyncIterable<Buffer>) {
      size += chunk.length;
      if (size > 16_384) throw new HttpError(413, "That request is too large.");
      chunks.push(chunk);
    }
    try {
      const value: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (value && typeof value === "object" && !Array.isArray(value)) return value as Body;
    } catch {}
    throw new HttpError(400, "That isn't valid JSON.");
  }

  async function serveFile(path: string, res: ServerResponse): Promise<void> {
    const isPage = extname(path) === "";
    const file = isPage ? "index.html" : normalize(path);
    try {
      const data = await readFile(join(webDir, file));
      res.writeHead(200, {
        "content-type": TYPES[extname(file)] ?? "application/octet-stream",
        "cache-control": file.startsWith("/assets/")
          ? "public, max-age=31536000, immutable"
          : file.startsWith("/graphics/")
            ? "public, max-age=86400"
            : "no-cache",
        "x-content-type-options": "nosniff",
        "referrer-policy": "no-referrer",
      });
      res.end(data);
    } catch {
      res.writeHead(404).end("Not found");
    }
  }

  const server = createServer(async (req, res) => {
    const path = URL.parse(req.url ?? "/", "http://localhost")?.pathname ?? "/";
    if (!path.startsWith("/api/")) return serveFile(path, res);
    const reply = (status: number, value: unknown) =>
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(value));
    try {
      reply(200, service.api(req.method ?? "GET", path, await readBody(req), clientAddress(req)));
    } catch (error) {
      if (error instanceof HttpError) reply(error.status, { error: error.message });
      else if (error instanceof RuleError) reply(409, { error: error.message });
      else {
        console.error(error);
        reply(500, { error: "Something went wrong on the server." });
      }
    }
  });

  // --- Live updates ---

  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  const alive = new WeakSet<WebSocket>();
  server.on("upgrade", (req, socket, head) => {
    const url = URL.parse(req.url ?? "/", "http://localhost");
    const code = url?.searchParams.get("code")?.toUpperCase() ?? "";
    if (url?.pathname !== "/ws" || !store.games.has(code)) {
      socket.end("HTTP/1.1 404 Not Found\r\n\r\n");
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      alive.add(ws);
      ws.on("pong", () => alive.add(ws));
      ws.on("error", () => ws.terminate());
      const connection = service.connect(code, ws)!;
      ws.on("close", () => connection.close());
      ws.on("message", (data) => connection.identify(String(data)));
    });
  });
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.delete(ws)) ws.terminate();
      else {
        ws.ping();
        // Browsers can't see protocol pings, and phones use these to notice a dead connection.
        ws.send('{"ping":true}');
      }
    }
  }, 25_000);

  const clock = setInterval(service.tick, 1000);

  const stop = () =>
    new Promise<void>((done) => {
      clearInterval(heartbeat);
      clearInterval(clock);
      server.close(() => done());
      server.closeAllConnections();
      // The server doesn't count these as its own, and would wait for them forever.
      for (const ws of wss.clients) ws.terminate();
    });

  return { server, stop };
}
