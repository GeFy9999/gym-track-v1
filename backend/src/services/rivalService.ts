import { prisma } from "../prisma.js";
import { areFriends, avatarUrl } from "./socialService.js";
import { notifyUsers } from "./liveEvents.js";
import { sendPush } from "./push.js";

// Rivalries: two friends compared, exercise by exercise, on the ones they
// both do (best working-set weight). Each is told when the other reaches a
// new best on one of those exercises — or passes them.

const KG_PER_LB = 0.45359237;
const toKg = (weight: number, unit: string) =>
  unit === "kg" ? weight : weight * KG_PER_LB;
const fromKg = (kg: number, unit: string) => {
  const value = unit === "kg" ? kg : kg / KG_PER_LB;
  return Math.round(value * 2) / 2;
};
// Below this, two bests are the same (unit round trips).
const EPSILON_KG = 0.05;

// Writes of a set fire several requests in a row (typing the weight,
// ticking it): progress is looked at once things settle.
const CHECK_DELAY_MS = 15_000;

export const MAX_RIVALRY_DAYS = 365;

// Best weight (kg) per exercise for a user, working sets only.
export async function bestsKg(
  userId: string,
  exerciseIds?: string[],
): Promise<Map<string, number>> {
  const sets = await prisma.set.findMany({
    where: {
      type: { not: "warmup" },
      weight: { gt: 0 },
      sessionExercise: {
        session: { userId },
        ...(exerciseIds ? { exerciseId: { in: exerciseIds } } : {}),
      },
    },
    select: { weight: true, unit: true, sessionExercise: { select: { exerciseId: true } } },
  });
  const best = new Map<string, number>();
  for (const s of sets) {
    const id = s.sessionExercise.exerciseId;
    const kg = toKg(s.weight, s.unit);
    if (kg > (best.get(id) ?? 0)) best.set(id, kg);
  }
  return best;
}

type UserLite = {
  id: string;
  name: string;
  language: string;
  weightUnit: string;
  avatar: { updatedAt: Date } | null;
};
const userSelect = {
  id: true,
  name: true,
  language: true,
  weightUnit: true,
  avatar: { select: { updatedAt: true } },
} as const;

const publicOf = (u: UserLite) => ({
  id: u.id,
  name: u.name,
  avatarUrl: avatarUrl(u.id, u.avatar?.updatedAt),
});

// ---- Notifications --------------------------------------------------------

const TEXT = {
  fr: {
    challengeTitle: "Nouveau défi ⚔️",
    challengeBody: (n: string) => `${n} te défie en rivalité ! Accepte pour comparer vos records.`,
    acceptedTitle: "Défi accepté ⚔️",
    acceptedBody: (n: string) => `${n} a accepté ton défi. Que le meilleur gagne !`,
    passedTitle: "Ton rival te dépasse ! 😤",
    passedBody: (n: string, d: string, ex: string) => `${n} t'a dépassé de ${d} sur ${ex}.`,
    reachedTitle: "Ton rival progresse 📈",
    reachedBody: (n: string, w: string, ex: string) => `${n} a atteint ${w} sur ${ex}.`,
    endedTitle: "Défi terminé 🏁",
    endedWon: (n: string) => `Tu as gagné ton défi contre ${n} ! 🏆`,
    endedLost: (n: string) => `${n} a gagné votre défi. Revanche ?`,
    endedTie: (n: string) => `Égalité parfaite avec ${n}.`,
  },
  en: {
    challengeTitle: "New challenge ⚔️",
    challengeBody: (n: string) => `${n} challenges you to a rivalry! Accept to compare your records.`,
    acceptedTitle: "Challenge accepted ⚔️",
    acceptedBody: (n: string) => `${n} accepted your challenge. May the best one win!`,
    passedTitle: "Your rival passed you! 😤",
    passedBody: (n: string, d: string, ex: string) => `${n} beat you by ${d} on ${ex}.`,
    reachedTitle: "Your rival is improving 📈",
    reachedBody: (n: string, w: string, ex: string) => `${n} reached ${w} on ${ex}.`,
    endedTitle: "Challenge over 🏁",
    endedWon: (n: string) => `You won your challenge against ${n}! 🏆`,
    endedLost: (n: string) => `${n} won your challenge. Rematch?`,
    endedTie: (n: string) => `A perfect tie with ${n}.`,
  },
};
const textFor = (u: { language: string }) => (u.language === "en" ? TEXT.en : TEXT.fr);

async function tell(
  to: UserLite,
  rivalryId: string,
  kind: string,
  title: string,
  body: string,
) {
  notifyUsers([to.id], "rival", { rivalryId, kind, title, body });
  await sendPush(to.id, { title, body, url: `/rivals/${rivalryId}` });
}

// ---- Lifecycle ------------------------------------------------------------

const activeBetween = (a: string, b: string) => ({
  status: { in: ["pending", "active"] },
  OR: [
    { challengerId: a, opponentId: b },
    { challengerId: b, opponentId: a },
  ],
});

export type CreateResult =
  | { id: string }
  | { error: "not_friends" | "already" | "invalid_end" };

export async function createRivalry(
  challengerId: string,
  opponentId: string,
  endsAt: Date | null,
): Promise<CreateResult> {
  if (!(await areFriends(challengerId, opponentId))) return { error: "not_friends" };
  if (endsAt) {
    const now = Date.now();
    if (
      endsAt.getTime() <= now ||
      endsAt.getTime() > now + MAX_RIVALRY_DAYS * 24 * 60 * 60 * 1000
    ) {
      return { error: "invalid_end" };
    }
  }
  const existing = await prisma.rivalry.findFirst({
    where: activeBetween(challengerId, opponentId),
  });
  if (existing) return { error: "already" };

  const rivalry = await prisma.rivalry.create({
    data: { challengerId, opponentId, endsAt },
    select: { id: true, challenger: { select: userSelect }, opponent: { select: userSelect } },
  });
  const t = textFor(rivalry.opponent);
  await tell(
    rivalry.opponent,
    rivalry.id,
    "challenge",
    t.challengeTitle,
    t.challengeBody(rivalry.challenger.name),
  );
  notifyUsers([challengerId], "rival", { rivalryId: rivalry.id, kind: "created" });
  return { id: rivalry.id };
}

// The bests both start from: progress is counted from here.
async function snapshot(rivalryId: string, userIds: string[]) {
  const rows = [];
  for (const userId of userIds) {
    for (const [exerciseId, bestKg] of await bestsKg(userId)) {
      rows.push({ rivalryId, userId, exerciseId, bestKg });
    }
  }
  if (rows.length) await prisma.rivalBest.createMany({ data: rows });
}

export async function acceptRivalry(userId: string, id: string) {
  const rivalry = await prisma.rivalry.findFirst({
    where: { id, opponentId: userId, status: "pending" },
    select: { id: true, challenger: { select: userSelect }, opponent: { select: userSelect } },
  });
  if (!rivalry) return false;
  await prisma.rivalry.update({
    where: { id },
    data: { status: "active", startedAt: new Date() },
  });
  await snapshot(id, [rivalry.challenger.id, rivalry.opponent.id]);
  const t = textFor(rivalry.challenger);
  await tell(rivalry.challenger, id, "accepted", t.acceptedTitle, t.acceptedBody(rivalry.opponent.name));
  notifyUsers([userId], "rival", { rivalryId: id, kind: "accepted" });
  return true;
}

// Declining (the opponent) or withdrawing (the challenger) a pending one.
export async function declineRivalry(userId: string, id: string) {
  const rivalry = await prisma.rivalry.findFirst({
    where: { id, status: "pending", OR: [{ opponentId: userId }, { challengerId: userId }] },
  });
  if (!rivalry) return false;
  await prisma.rivalry.delete({ where: { id } });
  notifyUsers([rivalry.challengerId, rivalry.opponentId], "rival", { rivalryId: id, kind: "declined" });
  return true;
}

// Ending an active one early (either of them), or when its time is up.
async function finish(id: string, notify: boolean) {
  const rivalry = await prisma.rivalry.update({
    where: { id },
    data: { status: "ended", endedAt: new Date() },
    select: { id: true, challenger: { select: userSelect }, opponent: { select: userSelect } },
  });
  if (!notify) return;
  const { score } = await compare(rivalry.challenger, rivalry.opponent);
  for (const [me, them, mine, theirs] of [
    [rivalry.challenger, rivalry.opponent, score.challenger, score.opponent],
    [rivalry.opponent, rivalry.challenger, score.opponent, score.challenger],
  ] as const) {
    const t = textFor(me);
    const body =
      mine > theirs ? t.endedWon(them.name) : mine < theirs ? t.endedLost(them.name) : t.endedTie(them.name);
    await tell(me, id, "ended", t.endedTitle, body);
  }
}

export async function endRivalry(userId: string, id: string) {
  const rivalry = await prisma.rivalry.findFirst({
    where: { id, status: "active", OR: [{ opponentId: userId }, { challengerId: userId }] },
  });
  if (!rivalry) return false;
  await finish(id, true);
  return true;
}

// Rivalries whose end date went by: ended, both told who won.
export async function endDueRivalries(now = new Date()) {
  const due = await prisma.rivalry.findMany({
    where: { status: "active", endsAt: { lte: now } },
    select: { id: true },
  });
  for (const { id } of due) await finish(id, true);
  return due.length;
}

export function startRivalrySchedule() {
  const run = () =>
    endDueRivalries().catch((err) => console.error("[rivals] end run failed", err));
  setTimeout(run, 90_000).unref();
  setInterval(run, 15 * 60 * 1000).unref();
}

// ---- Reading --------------------------------------------------------------

async function compare(a: UserLite, b: UserLite) {
  const [bestA, bestB] = await Promise.all([bestsKg(a.id), bestsKg(b.id)]);
  const common = [...bestA.keys()].filter((id) => bestB.has(id));
  const exercises = await prisma.exercise.findMany({
    where: { id: { in: common } },
    select: { id: true, name: true, muscleGroup: { select: { name: true } } },
  });
  const score = { challenger: 0, opponent: 0 };
  const rows = exercises.map((e) => {
    const ka = bestA.get(e.id)!;
    const kb = bestB.get(e.id)!;
    const leader =
      Math.abs(ka - kb) < EPSILON_KG ? "tie" : ka > kb ? "challenger" : "opponent";
    if (leader === "challenger") score.challenger++;
    if (leader === "opponent") score.opponent++;
    return { exerciseId: e.id, name: e.name, muscleGroup: e.muscleGroup.name, aKg: ka, bKg: kb, leader };
  });
  return { rows, score };
}

const rivalryInclude = {
  challenger: { select: userSelect },
  opponent: { select: userSelect },
} as const;

type RivalryRow = {
  id: string;
  status: string;
  endsAt: Date | null;
  startedAt: Date | null;
  endedAt: Date | null;
  createdAt: Date;
  challengerId: string;
  challenger: UserLite;
  opponent: UserLite;
};

async function expireIfDue(r: RivalryRow): Promise<RivalryRow> {
  if (r.status === "active" && r.endsAt && r.endsAt <= new Date()) {
    await finish(r.id, true);
    return { ...r, status: "ended", endedAt: new Date() };
  }
  return r;
}

// Seen from `viewerId`: "me" on the left, the rival on the right, weights
// in the viewer's unit.
async function view(r: RivalryRow, viewerId: string, withExercises: boolean) {
  const iAmChallenger = r.challengerId === viewerId;
  const me = iAmChallenger ? r.challenger : r.opponent;
  const rival = iAmChallenger ? r.opponent : r.challenger;
  const base = {
    id: r.id,
    status: r.status,
    // Pending: whether it's waiting on me.
    awaitingMe: r.status === "pending" && !iAmChallenger,
    endsAt: r.endsAt,
    startedAt: r.startedAt,
    endedAt: r.endedAt,
    createdAt: r.createdAt,
    me: publicOf(me),
    rival: publicOf(rival),
    unit: me.weightUnit,
  };
  if (r.status === "pending" && !withExercises) return { ...base, score: { me: 0, rival: 0 } };

  const { rows, score } = await compare(r.challenger, r.opponent);
  const mineKey = iAmChallenger ? "challenger" : "opponent";
  const result = {
    ...base,
    score: {
      me: iAmChallenger ? score.challenger : score.opponent,
      rival: iAmChallenger ? score.opponent : score.challenger,
    },
  };
  if (!withExercises) return result;
  return {
    ...result,
    exercises: rows
      .map((row) => {
        const myKg = iAmChallenger ? row.aKg : row.bKg;
        const theirKg = iAmChallenger ? row.bKg : row.aKg;
        return {
          exerciseId: row.exerciseId,
          name: row.name,
          muscleGroup: row.muscleGroup,
          mine: fromKg(myKg, me.weightUnit),
          theirs: fromKg(theirKg, me.weightUnit),
          leader: row.leader === "tie" ? "tie" : row.leader === mineKey ? "me" : "rival",
        };
      })
      // Closest battles first.
      .sort(
        (x, y) =>
          Math.abs(x.mine - x.theirs) / Math.max(x.mine, x.theirs) -
          Math.abs(y.mine - y.theirs) / Math.max(y.mine, y.theirs),
      ),
  };
}

export async function listRivalries(userId: string) {
  const rows = await prisma.rivalry.findMany({
    where: {
      OR: [{ challengerId: userId }, { opponentId: userId }],
      // Ended ones stay listed for a month.
      AND: [
        {
          OR: [
            { status: { in: ["pending", "active"] } },
            { endedAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } },
          ],
        },
      ],
    },
    orderBy: { createdAt: "desc" },
    include: rivalryInclude,
  });
  const fresh = await Promise.all(rows.map(expireIfDue));
  return Promise.all(fresh.map((r) => view(r, userId, false)));
}

export async function rivalryDetail(userId: string, id: string) {
  const row = await prisma.rivalry.findFirst({
    where: { id, OR: [{ challengerId: userId }, { opponentId: userId }] },
    include: rivalryInclude,
  });
  if (!row) return null;
  return view(await expireIfDue(row), userId, true);
}

// ---- Progress -------------------------------------------------------------

const pendingChecks = new Map<string, NodeJS.Timeout>();

// After a set is written: looked at once the user stops typing.
export function scheduleRivalCheck(userId: string, exerciseId: string) {
  const key = `${userId}:${exerciseId}`;
  clearTimeout(pendingChecks.get(key));
  pendingChecks.set(
    key,
    setTimeout(() => {
      pendingChecks.delete(key);
      evaluateRivalProgress(userId, exerciseId).catch((err) =>
        console.error("[rivals] check failed", err),
      );
    }, CHECK_DELAY_MS).unref(),
  );
}

// The user's best on `exerciseId` against what each active rival was last
// told: a new best is announced — as "passed you" when it overtakes them.
export async function evaluateRivalProgress(userId: string, exerciseId: string) {
  const current = (await bestsKg(userId, [exerciseId])).get(exerciseId);
  if (!current) return 0;

  const rivalries = await prisma.rivalry.findMany({
    where: {
      status: "active",
      OR: [{ challengerId: userId }, { opponentId: userId }],
      AND: [{ OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] }],
    },
    include: rivalryInclude,
  });
  if (rivalries.length === 0) return 0;

  const exercise = await prisma.exercise.findUnique({
    where: { id: exerciseId },
    select: { name: true },
  });
  let sent = 0;
  for (const r of rivalries) {
    const me = r.challengerId === userId ? r.challenger : r.opponent;
    const rival = r.challengerId === userId ? r.opponent : r.challenger;
    const rivalBest = (await bestsKg(rival.id, [exerciseId])).get(exerciseId);
    // Only the exercises they both do.
    if (!rivalBest) continue;

    const key = { rivalryId: r.id, userId, exerciseId };
    const announced =
      (await prisma.rivalBest.findUnique({ where: { rivalryId_userId_exerciseId: key } }))
        ?.bestKg ?? 0;
    if (current <= announced + EPSILON_KG) continue;

    await prisma.rivalBest.upsert({
      where: { rivalryId_userId_exerciseId: key },
      update: { bestKg: current },
      create: { ...key, bestKg: current },
    });

    const t = textFor(rival);
    const unit = rival.weightUnit;
    const name = exercise?.name ?? "";
    const passed = announced <= rivalBest + EPSILON_KG && current > rivalBest + EPSILON_KG;
    if (passed) {
      const diff = Math.max(0.5, fromKg(current - rivalBest, unit));
      await tell(rival, r.id, "passed", t.passedTitle, t.passedBody(me.name, `${diff} ${unit}`, name));
    } else {
      await tell(
        rival,
        r.id,
        "reached",
        t.reachedTitle,
        t.reachedBody(me.name, `${fromKg(current, unit)} ${unit}`, name),
      );
    }
    sent++;
  }
  return sent;
}

export function resetRivalChecks() {
  for (const t of pendingChecks.values()) clearTimeout(t);
  pendingChecks.clear();
}
