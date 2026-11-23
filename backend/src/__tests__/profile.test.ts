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
      recordsSource: "heaviest",
    });
    expect(res.body.records.map((r: { name: string; weight: number }) => [r.name, r.weight])).toEqual([
      ["Profile Squat", 140],
      ["Profile Bench", 100],
      ["Profile Curl", 35],
    ]);
    expect(res.body).not.toHaveProperty("email");

    // Records carry their muscle group, here and in the Stats records.
    const group = (await prisma.muscleGroup.findUnique({ where: { id: groupId } }))!.name;
    expect(res.body.records[0].muscleGroup).toBe(group);
    const statsRecords = await request(app)
      .get("/api/sessions/me/records")
      .set("Authorization", `Bearer ${token}`);
    expect(statsRecords.body.find((r: { exerciseId: string }) => r.exerciseId === squatId))
      .toMatchObject({ weight: 140, muscleGroup: group });
  });

  it("shows the exercises the user follows for records, in that order", async () => {
    const { token, user } = await registerUser();
    await logWorkout(user.id, new Date(), [[benchId, 80], [squatId, 120], [curlId, 25]]);
    await prisma.trackedExercise.create({ data: { userId: user.id, exerciseId: curlId } });
    await prisma.trackedExercise.create({ data: { userId: user.id, exerciseId: benchId } });

    const res = await getProfile(token);
    expect(res.body.recordsSource).toBe("tracked");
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
    expect(res.body.charts).toEqual([]);
  });

  it("adds, lists and removes progress charts", async () => {
    const { token, user } = await registerUser();
    const auth = { Authorization: `Bearer ${token}` };
    const old = new Date();
    old.setDate(old.getDate() - 200);
    await logWorkout(user.id, old, [[benchId, 60]]);
    await logWorkout(user.id, new Date(Date.now() - 86400000), [[benchId, 70], [squatId, 100]]);
    await logWorkout(user.id, new Date(), [[benchId, 75], [squatId, 110]]);

    // Options: exercises lifted with a weight, most done first.
    const options = await request(app).get("/api/profile/chart-options").set(auth);
    expect(options.body.map((o: { exerciseId: string }) => o.exerciseId)).toEqual([
      benchId,
      squatId,
    ]);

    const add = await request(app)
      .post("/api/profile/charts")
      .set(auth)
      .send({ exerciseId: benchId });
    expect(add.status).toBe(201);
    const chart = add.body.charts[0];
    expect(chart).toMatchObject({ exerciseId: benchId, name: "Profile Bench" });
    // Free plan: the 200-day-old point isn't sent, only counted.
    expect(chart.points.map((p: { weight: number }) => p.weight)).toEqual([70, 75]);
    expect(chart.lockedCount).toBe(1);

    // Adding it again changes nothing.
    const again = await request(app)
      .post("/api/profile/charts")
      .set(auth)
      .send({ exerciseId: benchId });
    expect(again.status).toBe(200);
    expect(again.body.charts).toHaveLength(1);

    await request(app).post("/api/profile/charts").set(auth).send({ exerciseId: squatId });
    const profile = await getProfile(token);
    expect(profile.body.charts.map((c: { exerciseId: string }) => c.exerciseId)).toEqual([
      benchId,
      squatId,
    ]);

    const del = await request(app).delete(`/api/profile/charts/${benchId}`).set(auth);
    expect(del.status).toBe(200);
    expect(del.body.charts.map((c: { exerciseId: string }) => c.exerciseId)).toEqual([squatId]);
  });

  it("shows Pro users their whole chart", async () => {
    const { token, user } = await registerUser();
    await prisma.user.update({ where: { id: user.id }, data: { isPro: true } });
    const old = new Date();
    old.setDate(old.getDate() - 200);
    await logWorkout(user.id, old, [[curlId, 20]]);
    await logWorkout(user.id, new Date(), [[curlId, 30]]);
    const res = await request(app)
      .post("/api/profile/charts")
      .set("Authorization", `Bearer ${token}`)
      .send({ exerciseId: curlId });
    expect(res.body.charts[0].points).toHaveLength(2);
    expect(res.body.charts[0].lockedCount).toBe(0);
  });

  it("refuses unknown or other people's custom exercises, and more than 6 charts", async () => {
    const owner = await registerUser();
    const { token } = await registerUser();
    const auth = { Authorization: `Bearer ${token}` };
    const theirs = await prisma.exercise.create({
      data: { name: "Their Move", muscleGroupId: groupId, isCustom: true, userId: owner.user.id },
    });
    expect(
      (await request(app).post("/api/profile/charts").set(auth).send({ exerciseId: theirs.id }))
        .status,
    ).toBe(404);
    expect((await request(app).post("/api/profile/charts").set(auth).send({})).status).toBe(400);

    const ids = [];
    for (let i = 0; i < 7; i++) {
      ids.push(
        (await prisma.exercise.create({ data: { name: `Chart Ex ${i}`, muscleGroupId: groupId } })).id,
      );
    }
    for (const id of ids.slice(0, 6)) {
      expect(
        (await request(app).post("/api/profile/charts").set(auth).send({ exerciseId: id })).status,
      ).toBe(201);
    }
    expect(
      (await request(app).post("/api/profile/charts").set(auth).send({ exerciseId: ids[6] })).status,
    ).toBe(400);
  });

  it("requires authentication", async () => {
    expect((await request(app).get("/api/profile/me")).status).toBe(401);
  });
});
