import { randomInt } from "crypto";
import { prisma } from "../prisma.js";

// Friends: codes, requests, friendships, and what a friend may see.

export const MAX_FRIENDS = 200;

// No 0/O, 1/I/L: easy to read out loud and type from a screenshot.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 8;

const newCode = () =>
  Array.from(
    { length: CODE_LENGTH },
    () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
  ).join("");

// "abcd-2345", " ABCD 2345 " → "ABCD2345": what people type or paste.
export const normalizeCode = (raw: string) =>
  raw.toUpperCase().replace(/[^A-Z0-9]/g, "");

export async function getOrCreateFriendCode(userId: string): Promise<string> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { friendCode: true },
  });
  if (user?.friendCode) return user.friendCode;
  // A clash is astronomically unlikely; retry anyway rather than fail.
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newCode();
    try {
      await prisma.user.update({ where: { id: userId }, data: { friendCode: code } });
      return code;
    } catch {
      // Unique constraint: try another one.
    }
  }
  throw new Error("Impossible de créer un code ami");
}

// One row per pair, the smaller id first.
const pair = (a: string, b: string) =>
  a < b ? { userAId: a, userBId: b } : { userAId: b, userBId: a };

export async function areFriends(a: string, b: string): Promise<boolean> {
  if (a === b) return false;
  const row = await prisma.friendship.findUnique({
    where: { userAId_userBId: pair(a, b) },
    select: { id: true },
  });
  return !!row;
}

export async function friendIdsOf(userId: string): Promise<string[]> {
  const rows = await prisma.friendship.findMany({
    where: { OR: [{ userAId: userId }, { userBId: userId }] },
    select: { userAId: true, userBId: true },
  });
  return rows.map((r) => (r.userAId === userId ? r.userBId : r.userAId));
}

// What the app shows of another user in lists: never their email.
export type PublicUser = { id: string; name: string; avatarUrl: string | null };

export const avatarUrl = (userId: string, updatedAt: Date | null | undefined) =>
  updatedAt ? `/users/${userId}/avatar?v=${updatedAt.getTime()}` : null;

const publicUserSelect = {
  id: true,
  name: true,
  avatar: { select: { updatedAt: true } },
} as const;

const toPublicUser = (u: {
  id: string;
  name: string;
  avatar: { updatedAt: Date } | null;
}): PublicUser => ({
  id: u.id,
  name: u.name,
  avatarUrl: avatarUrl(u.id, u.avatar?.updatedAt),
});

export async function findByCode(code: string): Promise<PublicUser | null> {
  const normalized = normalizeCode(code);
  if (normalized.length !== CODE_LENGTH) return null;
  const user = await prisma.user.findUnique({
    where: { friendCode: normalized },
    select: publicUserSelect,
  });
  return user ? toPublicUser(user) : null;
}

export type RequestResult =
  | { status: "requested"; user: PublicUser }
  | { status: "friends"; user: PublicUser }
  | { error: "not_found" | "self" | "already_friends" | "too_many_friends" };

// A request to whoever owns `code`. If they had already asked us, that's a
// yes from both sides: straight to friends.
export async function requestByCode(
  fromId: string,
  code: string,
): Promise<RequestResult> {
  const target = await findByCode(code);
  if (!target) return { error: "not_found" };
  if (target.id === fromId) return { error: "self" };
  if (await areFriends(fromId, target.id)) return { error: "already_friends" };

  const theirs = await prisma.friendRequest.findUnique({
    where: { fromId_toId: { fromId: target.id, toId: fromId } },
  });
  if (theirs) {
    const made = await makeFriends(fromId, target.id);
    if (!made) return { error: "too_many_friends" };
    return { status: "friends", user: target };
  }

  if ((await friendIdsOf(fromId)).length >= MAX_FRIENDS) {
    return { error: "too_many_friends" };
  }
  await prisma.friendRequest.upsert({
    where: { fromId_toId: { fromId, toId: target.id } },
    update: {},
    create: { fromId, toId: target.id },
  });
  return { status: "requested", user: target };
}

// Friends from now on, and every request between them (either way) gone.
// false when either already has the maximum number of friends.
async function makeFriends(a: string, b: string): Promise<boolean> {
  const [countA, countB] = await Promise.all([
    friendIdsOf(a).then((ids) => ids.length),
    friendIdsOf(b).then((ids) => ids.length),
  ]);
  if (countA >= MAX_FRIENDS || countB >= MAX_FRIENDS) return false;
  await prisma.$transaction([
    prisma.friendship.upsert({
      where: { userAId_userBId: pair(a, b) },
      update: {},
      create: pair(a, b),
    }),
    prisma.friendRequest.deleteMany({
      where: {
        OR: [
          { fromId: a, toId: b },
          { fromId: b, toId: a },
        ],
      },
    }),
  ]);
  return true;
}

// Accepting a request sent to `userId`. null when there's no such request.
export async function acceptRequest(
  userId: string,
  requestId: string,
): Promise<PublicUser | "too_many_friends" | null> {
  const request = await prisma.friendRequest.findFirst({
    where: { id: requestId, toId: userId },
    select: { fromId: true, from: { select: publicUserSelect } },
  });
  if (!request) return null;
  if (!(await makeFriends(userId, request.fromId))) return "too_many_friends";
  return toPublicUser(request.from);
}

// Declining (sent to us) or cancelling (sent by us).
export async function removeRequest(userId: string, requestId: string) {
  const result = await prisma.friendRequest.deleteMany({
    where: { id: requestId, OR: [{ toId: userId }, { fromId: userId }] },
  });
  return result.count > 0;
}

export async function unfriend(userId: string, friendId: string) {
  if (userId === friendId) return false;
  const result = await prisma.friendship.deleteMany({ where: pair(userId, friendId) });
  return result.count > 0;
}

export async function listFriends(userId: string) {
  const [friendships, incoming, outgoing] = await Promise.all([
    prisma.friendship.findMany({
      where: { OR: [{ userAId: userId }, { userBId: userId }] },
      orderBy: { createdAt: "desc" },
      select: {
        createdAt: true,
        userA: { select: publicUserSelect },
        userB: { select: publicUserSelect },
      },
    }),
    prisma.friendRequest.findMany({
      where: { toId: userId },
      orderBy: { createdAt: "desc" },
      select: { id: true, createdAt: true, from: { select: publicUserSelect } },
    }),
    prisma.friendRequest.findMany({
      where: { fromId: userId },
      orderBy: { createdAt: "desc" },
      select: { id: true, createdAt: true, to: { select: publicUserSelect } },
    }),
  ]);

  const friends = friendships.map((f) => ({
    ...toPublicUser(f.userA.id === userId ? f.userB : f.userA),
    since: f.createdAt,
  }));

  // When each friend last finished a workout, for the list.
  const last = await prisma.session.groupBy({
    by: ["userId"],
    where: { userId: { in: friends.map((f) => f.id) }, completed: true },
    _max: { date: true },
  });
  const lastOf = new Map(last.map((l) => [l.userId, l._max.date]));

  return {
    friends: friends.map((f) => ({ ...f, lastWorkoutAt: lastOf.get(f.id) ?? null })),
    incoming: incoming.map((r) => ({
      id: r.id,
      createdAt: r.createdAt,
      user: toPublicUser(r.from),
    })),
    outgoing: outgoing.map((r) => ({
      id: r.id,
      createdAt: r.createdAt,
      user: toPublicUser(r.to),
    })),
  };
}

// For a session's exercises: each friend's best weight on each, heaviest
// first. Only friends who did the exercise with a weight are listed.
export async function friendsRecords(userId: string, exerciseIds: string[]) {
  const friendIds = await friendIdsOf(userId);
  if (friendIds.length === 0 || exerciseIds.length === 0) return [];

  const sets = await prisma.set.findMany({
    where: {
      type: { not: "warmup" },
      weight: { gt: 0 },
      sessionExercise: {
        exerciseId: { in: exerciseIds },
        session: { userId: { in: friendIds } },
      },
    },
    select: {
      weight: true,
      unit: true,
      sessionExercise: {
        select: { exerciseId: true, session: { select: { userId: true } } },
      },
    },
  });

  // exerciseId → friendId → best
  const best = new Map<string, Map<string, { weight: number; unit: string }>>();
  for (const s of sets) {
    const exId = s.sessionExercise.exerciseId;
    const friendId = s.sessionExercise.session.userId;
    const perFriend = best.get(exId) ?? new Map();
    const current = perFriend.get(friendId);
    if (!current || s.weight > current.weight) {
      perFriend.set(friendId, { weight: s.weight, unit: s.unit });
    }
    best.set(exId, perFriend);
  }

  const users = await prisma.user.findMany({
    where: { id: { in: friendIds } },
    select: publicUserSelect,
  });
  const userOf = new Map(users.map((u) => [u.id, toPublicUser(u)]));

  return exerciseIds
    .filter((id) => best.has(id))
    .map((exerciseId) => ({
      exerciseId,
      friends: [...best.get(exerciseId)!.entries()]
        .map(([friendId, b]) => ({ ...userOf.get(friendId)!, ...b }))
        .sort((a, b) => b.weight - a.weight),
    }));
}
