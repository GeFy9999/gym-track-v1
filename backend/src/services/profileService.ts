import { prisma } from "../prisma.js";
import {
  getUserExerciseHistory,
  getUserPersonalRecords,
  getWeekStreak,
} from "./sessionsService.js";
import { freeHistoryCutoff } from "../utils/freeHistory.js";

// What a profile page shows: who it is and their training at a glance.
// Built for the signed-in user today; friends' profiles (social) will
// reuse it, so it holds nothing private (no email, no billing).

const MAX_RECORDS = 6;
export const MAX_CHARTS = 6;

export type ProfileRecord = {
  exerciseId: string;
  name: string;
  muscleGroup: string;
  weight: number;
};

export type ProfileChartData = {
  exerciseId: string;
  name: string;
  muscleGroup: string;
  // Heaviest working set of each session with this exercise, oldest first.
  points: { date: string; weight: number }[];
  // Free plan: older points exist but aren't sent (last 90 days only, as on
  // the exercise page) — just how many, for a locked section.
  lockedCount: number;
};

export type Profile = {
  id: string;
  name: string;
  memberSince: Date;
  isPro: boolean;
  weightUnit: string;
  stats: {
    // Days with at least one finished session that had sets.
    workouts: number;
    // Weeks in a row with a workout (sessionsService.getWeekStreak).
    weekStreak: number;
    // Exercises with a recorded best weight.
    records: number;
  };
  // The exercises the user follows for records (the trophy on an
  // exercise), with their best weight; their heaviest lifts when they
  // follow none.
  records: ProfileRecord[];
  // Where `records` come from: the followed exercises, or (none followed)
  // the heaviest lifts.
  recordsSource: "tracked" | "heaviest";
  // Progress charts the user picked, in the order they added them.
  charts: ProfileChartData[];
};

export async function buildProfile(userId: string): Promise<Profile | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      createdAt: true,
      isPro: true,
      weightUnit: true,
    },
  });
  if (!user) return null;

  const [finished, weekStreak, allRecords, tracked, charts] = await Promise.all([
    prisma.session.findMany({
      where: {
        userId,
        completed: true,
        sessionExercises: { some: { sets: { some: {} } } },
      },
      select: { date: true },
    }),
    getWeekStreak(userId),
    getUserPersonalRecords(userId),
    prisma.trackedExercise.findMany({
      where: { userId },
      orderBy: { createdAt: "asc" },
      select: { exerciseId: true },
    }),
    buildCharts(userId, user.isPro),
  ]);

  // Several muscle groups trained the same day are one workout.
  const workouts = new Set(
    finished.map((s) => s.date.toISOString().slice(0, 10)),
  ).size;

  const withWeight = allRecords.filter((r) => r.weight > 0);
  const byExercise = new Map(withWeight.map((r) => [r.exerciseId, r]));
  const picked =
    tracked.length > 0
      ? tracked
          .map((t) => byExercise.get(t.exerciseId))
          .filter((r) => r !== undefined)
      : [...withWeight].sort((a, b) => b.weight - a.weight);
  const shown = picked.slice(0, MAX_RECORDS);

  const groups = await prisma.exercise.findMany({
    where: { id: { in: shown.map((r) => r.exerciseId) } },
    select: { id: true, muscleGroup: { select: { name: true } } },
  });
  const groupOf = new Map(groups.map((g) => [g.id, g.muscleGroup.name]));

  return {
    id: user.id,
    name: user.name,
    memberSince: user.createdAt,
    isPro: user.isPro,
    weightUnit: user.weightUnit,
    stats: { workouts, weekStreak, records: withWeight.length },
    records: shown.map((r) => ({
      exerciseId: r.exerciseId,
      name: r.name,
      muscleGroup: groupOf.get(r.exerciseId) ?? "",
      weight: r.weight,
    })),
    recordsSource: tracked.length > 0 ? "tracked" : "heaviest",
    charts,
  };
}

async function buildCharts(
  userId: string,
  isPro: boolean,
): Promise<ProfileChartData[]> {
  const rows = await prisma.profileChart.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
    select: {
      exercise: {
        select: { id: true, name: true, muscleGroup: { select: { name: true } } },
      },
    },
  });
  const cutoff = freeHistoryCutoff().getTime();
  return Promise.all(
    rows.map(async ({ exercise }) => {
      const all = (await getUserExerciseHistory(userId, exercise.id)).records
        .weightOverTime;
      const points = isPro
        ? all
        : all.filter((p) => new Date(p.date).getTime() >= cutoff);
      return {
        exerciseId: exercise.id,
        name: exercise.name,
        muscleGroup: exercise.muscleGroup.name,
        points: points.map(({ date, weight }) => ({ date, weight })),
        lockedCount: all.length - points.length,
      };
    }),
  );
}

// The exercises a chart can be added for: those the user has lifted a
// weight on, most done first.
export async function chartOptions(userId: string) {
  const records = (await getUserPersonalRecords(userId)).filter(
    (r) => r.weight > 0,
  );
  const ids = records.map((r) => r.exerciseId);
  const [exercises, counts] = await Promise.all([
    prisma.exercise.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, muscleGroup: { select: { name: true } } },
    }),
    prisma.sessionExercise.groupBy({
      by: ["exerciseId"],
      where: { exerciseId: { in: ids }, session: { userId } },
      _count: { _all: true },
    }),
  ]);
  const countOf = new Map(counts.map((c) => [c.exerciseId, c._count._all]));
  return exercises
    .map((e) => ({
      exerciseId: e.id,
      name: e.name,
      muscleGroup: e.muscleGroup.name,
      sessions: countOf.get(e.id) ?? 0,
    }))
    .sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name));
}
