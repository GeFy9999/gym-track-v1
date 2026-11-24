import { useEffect, useRef } from "react";
import { API_URL } from "./api";

// Live updates from the server (backend services/liveEvents.ts), read as a
// Server-Sent Events stream through fetch — so it can carry the usual
// Authorization header (EventSource can't, and a token in the URL would
// end up in logs). One connection for the whole app, opened while
// something listens, reopened after a drop or when the app comes back to
// the foreground.

export type LiveEventType = "profile" | "friends" | "rival" | "notice";
type Handler = (data: Record<string, unknown>) => void;

const handlers = new Map<LiveEventType, Set<Handler>>();
let controller: AbortController | null = null;
let retryTimer: number | undefined;
let retryDelay = 2000;
const MAX_RETRY_DELAY = 60_000;

const listenerCount = () =>
  [...handlers.values()].reduce((n, set) => n + set.size, 0);

function dispatch(block: string) {
  let type = "";
  let data = "";
  for (const line of block.split("\n")) {
    if (line.startsWith("event:")) type = line.slice(6).trim();
    else if (line.startsWith("data:")) data += line.slice(5).trim();
  }
  if (!type) return; // comments: ": ping"
  let parsed: Record<string, unknown> = {};
  try {
    parsed = data ? JSON.parse(data) : {};
  } catch {
    return;
  }
  for (const handler of handlers.get(type as LiveEventType) ?? []) handler(parsed);
}

async function connect() {
  const token = localStorage.getItem("token");
  if (!token || controller || listenerCount() === 0) return;
  if (document.visibilityState === "hidden") return;

  const current = new AbortController();
  controller = current;
  try {
    const res = await fetch(`${API_URL}/live`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: current.signal,
    });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    retryDelay = 2000;
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let end;
      while ((end = buffer.indexOf("\n\n")) !== -1) {
        dispatch(buffer.slice(0, end));
        buffer = buffer.slice(end + 2);
      }
    }
  } catch {
    // Dropped, offline, or closed on purpose: handled below.
  }
  if (controller !== current) return; // closed on purpose
  controller = null;
  scheduleRetry();
}

function scheduleRetry() {
  window.clearTimeout(retryTimer);
  if (listenerCount() === 0) return;
  retryTimer = window.setTimeout(() => void connect(), retryDelay);
  retryDelay = Math.min(retryDelay * 2, MAX_RETRY_DELAY);
}

function disconnect() {
  window.clearTimeout(retryTimer);
  const current = controller;
  controller = null;
  current?.abort();
}

if (typeof document !== "undefined") {
  // Phones kill background connections anyway: close in the background,
  // reopen in front (listeners refetch on their own when they come back).
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") disconnect();
    else {
      retryDelay = 2000;
      void connect();
    }
  });
  window.addEventListener("online", () => {
    retryDelay = 2000;
    if (!controller) void connect();
  });
}

export function subscribeLive(type: LiveEventType, handler: Handler) {
  const set = handlers.get(type) ?? new Set();
  set.add(handler);
  handlers.set(type, set);
  void connect();
  return () => {
    set.delete(handler);
    if (listenerCount() === 0) disconnect();
  };
}

// Calls `handler` on every `type` event while the component is mounted.
export function useLiveEvent(type: LiveEventType, handler: Handler) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => subscribeLive(type, (data) => latest.current(data)), [type]);
}
