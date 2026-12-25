import { useCallback, useEffect, useState } from "preact/hooks";
import type { PublicGame } from "../../shared/game.ts";

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function call<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: body ? "POST" : "GET",
      ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
  }
  const value = await res.json().catch(() => ({ error: "The server didn't answer properly. Try again." }));
  if (!res.ok) throw new ApiError(res.status, value.error);
  return value as T;
}

const read = (key: string) => localStorage.getItem(key);
const write = (key: string, value: string | null) =>
  value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value);

export interface Seat {
  token: string;
  id: string;
}
export const getSeat = (code: string): Seat | null => JSON.parse(read(`seat:${code}`) ?? "null");
export function setSeat(code: string, seat: Seat | null) {
  write(`seat:${code}`, seat && JSON.stringify(seat));
  write("lastGame", seat && code);
}
export const getLastGame = () => read("lastGame");
export const getHostToken = (code: string) => read(`host:${code}`);
export const setHostToken = (code: string, token: string) => write(`host:${code}`, token);

/** Keeps a live copy of the game, reconnecting whenever the connection drops or the phone wakes. */
export function useGame(code: string) {
  const [game, setGame] = useState<PublicGame | null>(null);
  const [online, setOnline] = useState(true);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let socket: WebSocket | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    function connect() {
      clearTimeout(timer);
      const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?code=${code}`);
      socket = ws;
      ws.onmessage = (event) => {
        setGame(JSON.parse(event.data));
        setOnline(true);
      };
      ws.onclose = () => {
        if (stopped || socket !== ws) return;
        setOnline(false);
        timer = setTimeout(connect, 1500 + Math.random() * 1500);
        call(`/games/${code}`).catch((e) => {
          if (e instanceof ApiError && e.status === 404) setMissing(true);
        });
      };
    }
    function wake() {
      if (document.visibilityState !== "visible") return;
      const old = socket;
      connect();
      old?.close();
    }
    connect();
    document.addEventListener("visibilitychange", wake);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      socket?.close();
    };
  }, [code]);

  return { game, online, missing };
}

/** Runs one action at a time and keeps its error message for display. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = useCallback(async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await action();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, run };
}

export function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    const request = async () => {
      if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      lock = await navigator.wakeLock.request("screen").catch(() => undefined);
    };
    void request();
    document.addEventListener("visibilitychange", request);
    return () => {
      document.removeEventListener("visibilitychange", request);
      void lock?.release();
    };
  }, []);
}
