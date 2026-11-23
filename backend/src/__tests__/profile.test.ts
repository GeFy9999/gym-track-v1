import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import { app } from "../app.js";
import { prisma } from "../prisma.js";
import { registerUser } from "./helpers.js";

let groupId: string;
let benchId: string;
let squatId: string;
let curlId: string;

beforeAll(async () => {
  const group = await prisma.muscleGroup.create({
    data: { name: `ProfileGroup_${Date.now()}` },
  });
  groupId = group.id;
  const make = async (name: string) =>
    (await prisma.exercise.create({ data: { name, muscleGroupId: groupId } })).id;
  benchId = await make("Profile Bench");
  squatId = await make("Profile Squat");
  curlId = await make("Profile Curl");
});

// A finished session on `date` with one set per [exerciseId, weight].
async function logWorkout(
  userId: string,
  date: Date,
  sets: [string, number][],
  completed = true,
) {
  const session = await prisma.session.create({
    data: { userId, muscleGroup: "x", completed, date },
  });
  for (const [exerciseId, weight] of sets) {
    const se = await prisma.sessionExercise.create({
      data: { sessionId: session.id, exerciseId },
    });
    await prisma.set.create({
      data: { sessionExerciseId: se.id, weight, reps: 5, completed: true },
    });
  }
}

const getProfile = (token: string) =>
  request(app).get("/api/profile/me").set("Authorization", `Bearer ${token}`);

describe("profile", () => {
  it("shows the user's stats and heaviest lifts, nothing private", async () => {
    const { token, user } = await registerUser({ name: "Alex" });
    const today = new Date();
    // Two groups the same day are one workout.
    await logWorkout(user.id, today, [[benchId, 100]]);
    await logWorkout(user.id, today, [[squatId, 140]]);
    const lastWeek = new Date(today);
    lastWeek.setDate(today.getDate() - 7);
    await logWorkout(user.id, lastWeek, [[curlId, 30], [benchId, 90]]);
    // Not finished: not a workout yet (its sets still count as records).
    await logWorkout(user.id, today, [[curlId, 35]], false);

    const res = await getProfile(token);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: user.id,
      name: "Alex",
      isPro: false,
      stats: { workouts: 2, weekStreak: 2, records: 3 },
    });
    expect(res.body.records.map((r: { name: string; weight: number }) => [r.name, r.weight])).toEqual([
      ["Profile Squat", 140],
      ["Profile Bench", 100],
      ["Profile Curl", 35],
    ]);
    expect(res.body).not.toHaveProperty("email");
  });

  it("shows the exercises the user follows for records, in that order", async () => {
    const { token, user } = await registerUser();
    await logWorkout(user.id, new Date(), [[benchId, 80], [squatId, 120], [curlId, 25]]);
    await prisma.trackedExercise.create({ data: { userId: user.id, exerciseId: curlId } });
    await prisma.trackedExercise.create({ data: { userId: user.id, exerciseId: benchId } });

    const res = await getProfile(token);
    expect(res.body.records.map((r: { name: string }) => r.name)).toEqual([
      "Profile Curl",
      "Profile Bench",
    ]);
  });

  it("starts empty for a new account", async () => {
    const { token } = await registerUser();
    const res = await getProfile(token);
    expect(res.body.stats).toEqual({ workouts: 0, weekStreak: 0, records: 0 });
    expect(res.body.records).toEqual([]);
  });

  it("requires authentication", async () => {
    expect((await request(app).get("/api/profile/me")).status).toBe(401);
  });
});
