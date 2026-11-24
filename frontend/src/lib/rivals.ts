import { API_URL } from "./api";
import type { PublicUser } from "./social";

export type RivalrySummary = {
  id: string;
  status: "pending" | "active" | "ended";
  // Pending and waiting on the signed-in user's answer.
  awaitingMe: boolean;
  endsAt: string | null;
  startedAt: string | null;
  endedAt: string | null;
  createdAt: string;
  me: PublicUser;
  rival: PublicUser;
  unit: string;
  score: { me: number; rival: number };
};

export type RivalryDetail = RivalrySummary & {
  exercises?: {
    exerciseId: string;
    name: string;
    muscleGroup: string;
    mine: number;
    theirs: number;
    leader: "me" | "rival" | "tie";
  }[];
};

const headers = () => ({
  Authorization: `Bearer ${localStorage.getItem("token")}`,
  "Content-Type": "application/json",
});

export type ChallengeError = "not_friends" | "already" | "invalid_end" | "generic";

// endsAt null: no end date.
export async function challengeFriend(
  friendId: string,
  endsAt: Date | null,
): Promise<RivalryDetail | { error: ChallengeError }> {
  try {
    const res = await fetch(`${API_URL}/rivals`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ friendId, endsAt: endsAt?.toISOString() ?? null }),
    });
    const body = await res.json().catch(() => null);
    if (res.ok) return body;
    const known = ["not_friends", "already", "invalid_end"];
    return { error: known.includes(body?.error) ? body.error : "generic" };
  } catch {
    return { error: "generic" };
  }
}

// The rivalry afterwards, null when it's gone (declined), "error" on failure.
export async function rivalAction(
  id: string,
  action: "accept" | "decline" | "end",
): Promise<RivalryDetail | null | "error"> {
  try {
    const res = await fetch(`${API_URL}/rivals/${encodeURIComponent(id)}/${action}`, {
      method: "POST",
      headers: headers(),
    });
    if (res.status === 204) return null;
    if (!res.ok) return "error";
    return await res.json();
  } catch {
    return "error";
  }
}
