import type { NextFunction, Response } from "express";
import type { AuthRequest } from "../middleware/authMiddleware.js";
import { friendIdsOf } from "./socialService.js";

// Live updates to the app over Server-Sent Events (GET /api/live): a friend's
// profile page refreshes as they train, friend requests show up at once.
// In memory: the API runs as a single process.

export type LiveEventType =
  // Someone's profile data changed (a set, a finished workout, their
  // picture or charts…): data { userId }.
  | "profile"
  // Friends or friend requests changed for this user.
  | "friends"
  // A rivalry changed or a rival progressed: data { rivalryId, kind,
  // title?, body? } (title/body: what the push notification said).
  | "rival"
  // A piece of news to show (services/notify.ts): data { kind, title,
  // body, url }.
  | "notice";

const connections = new Map<string, Set<Response>>();

const HEARTBEAT_MS = 25_000;
// Logging a set fires several requests in a row: one update per burst.
const PROFILE_DEBOUNCE_MS = 1500;

export function openLiveStream(req: AuthRequest, res: Response) {
  const userId = req.userId!;
  res.status(200).set({
    "Content-Type": "text/event-stream",
    // no-transform: compression() leaves the stream alone (it would
    // otherwise hold events back in its buffer).
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    // Reverse proxies (nginx) mustn't buffer it either.
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();
  res.write(": connected\n\n");

  const set = connections.get(userId) ?? new Set();
  set.add(res);
  connections.set(userId, set);

  // Keeps idle connections from being cut by proxies and mobile networks.
  const heartbeat = setInterval(() => res.write(": ping\n\n"), HEARTBEAT_MS);

  req.on("close", () => {
    clearInterval(heartbeat);
    set.delete(res);
    if (set.size === 0) connections.delete(userId);
  });
}

export function notifyUsers(
  userIds: string[],
  type: LiveEventType,
  data: object = {},
) {
  const payload = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const id of new Set(userIds)) {
    for (const res of connections.get(id) ?? []) res.write(payload);
  }
}

const pending = new Map<string, NodeJS.Timeout>();

// Tells the user and their friends that the user's profile changed.
export function notifyProfileChanged(userId: string) {
  clearTimeout(pending.get(userId));
  pending.set(
    userId,
    setTimeout(() => {
      pending.delete(userId);
      friendIdsOf(userId)
        .then((friends) => notifyUsers([userId, ...friends], "profile", { userId }))
        .catch((err) => console.error("[live] notify failed", err));
    }, PROFILE_DEBOUNCE_MS).unref(),
  );
}

// Mounted on the routes whose writes change what a profile shows: after
// any successful write by a signed-in user, their friends are told.
export function notifyProfileOnWrite(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) {
  if (req.method !== "GET") {
    res.on("finish", () => {
      if (req.userId && res.statusCode < 400) notifyProfileChanged(req.userId);
    });
  }
  next();
}

// Tests: nothing left pending between files.
export function resetLiveEvents() {
  for (const t of pending.values()) clearTimeout(t);
  pending.clear();
  connections.clear();
}
