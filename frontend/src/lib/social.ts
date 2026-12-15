import { API_URL } from "./api";

// Where the web app lives: invitation links open there (and in the app
// once Android App Links are set up for it).
const WEB_APP_URL = (
  (import.meta.env.VITE_WEB_APP_URL as string | undefined) || "https://gymstrack.com"
).replace(/\/$/, "");

// "ABCD2345" → "ABCD-2345": easier to read out and type.
export const formatFriendCode = (code: string) =>
  code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;

export const friendLink = (code: string) => `${WEB_APP_URL}/friend/${code}`;

// Kept through sign-in when an invitation link is opened signed out.
export const PENDING_FRIEND_CODE_KEY = "pendingFriendCode";

export type PublicUser = { id: string; name: string; avatarUrl: string | null };

export type FriendRequestResult =
  | { ok: true; status: "requested" | "friends"; user: PublicUser }
  | {
      ok: false;
      error:
        | "not_found"
        | "self"
        | "already_friends"
        | "too_many_friends"
        | "rate_limited"
        | "generic";
    };

export async function sendFriendRequest(code: string): Promise<FriendRequestResult> {
  try {
    const res = await fetch(`${API_URL}/friends/requests`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${localStorage.getItem("token")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ code }),
    });
    if (res.status === 429) return { ok: false, error: "rate_limited" };
    const body = await res.json().catch(() => null);
    if (res.ok) return { ok: true, status: body.status, user: body.user };
    const known = ["not_found", "self", "already_friends", "too_many_friends"];
    return { ok: false, error: known.includes(body?.error) ? body.error : "generic" };
  } catch {
    return { ok: false, error: "generic" };
  }
}
