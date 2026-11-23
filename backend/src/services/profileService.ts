import { prisma } from "../prisma.js";
import { getUserPersonalRecords, getWeekStreak } from "./sessionsService.js";

// What a profile page shows: who it is and their training at a glance.
// Built for the signed-in user today; friends' profiles (social) will
// reuse it, so it holds nothing private (no email, no billing).

const MAX_RECORDS = 6;

export type ProfileRecord = {
  exerciseId: string;
  name: string;
  muscleGroup: string;
  weight: number;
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

  const [finished, weekStreak, allRecords, tracked] = await Promise.all([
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
  };
}
