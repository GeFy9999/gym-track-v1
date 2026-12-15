import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import { app } from "../app.js";
import { prisma } from "../prisma.js";
import { registerUser } from "./helpers.js";

// The test database has no imported catalog: create the exercises of the
// "chest-hypertrophy" ready-made preset (by ExerciseDB id), minus most of
// them — the hub must cope with exercises missing from the catalog.
let benchId: string;
let inclineId: string;

beforeAll(async () => {
  const chest = await prisma.muscleGroup.upsert({
    where: { name: "Chest" },
    update: {},
    create: { name: "Chest" },
  });
  benchId = (
    await prisma.exercise.create({
      data: { name: "Barbell Bench Press", muscleGroupId: chest.id, exerciseDbId: "0025" },
    })
  ).id;
  inclineId = (
    await prisma.exercise.create({
      data: {
        name: "Dumbbell Incline Bench Press",
        muscleGroupId: chest.id,
        exerciseDbId: "0314",
      },
    })
  ).id;
});

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

describe("preset hub", () => {
  it("lists only the ready-made presets whose exercises exist", async () => {
    const { token } = await registerUser();
    const res = await request(app).get("/api/preset-hub").set(auth(token));
    expect(res.status).toBe(200);
    const chest = res.body.find((p: { key: string }) => p.key === "chest-hypertrophy");
    expect(chest).toMatchObject({
      muscleGroup: "Chest",
      goal: "hypertrophy",
      sets: 4,
      reps: "8-12",
      addedPresetId: null,
    });
    expect(chest.exercises.map((e: { id: string }) => e.id)).toEqual([benchId, inclineId]);
    // Only one of its exercises exists: not offered.
    expect(res.body.find((p: { key: string }) => p.key === "chest-strength")).toBeUndefined();
  });

  it("adds a copy to the user's presets once, then removes it", async () => {
    const { token } = await registerUser();
    const add = await request(app)
      .post("/api/preset-hub/chest-hypertrophy")
      .set(auth(token))
      .send({ name: "Pecs Hypertrophie" });
    expect(add.status).toBe(201);
    expect(add.body).toMatchObject({ name: "Pecs Hypertrophie", muscleGroup: "Chest" });
    expect(add.body.exercises.map((e: { id: string }) => e.id)).toEqual([benchId, inclineId]);

    const again = await request(app)
      .post("/api/preset-hub/chest-hypertrophy")
      .set(auth(token))
      .send({ name: "Pecs Hypertrophie" });
    expect(again.status).toBe(200);
    expect(again.body.id).toBe(add.body.id);

    const mine = await request(app)
      .get("/api/exercise-presets")
      .query({ muscleGroup: "Chest" })
      .set(auth(token));
    expect(mine.body).toHaveLength(1);

    const hub = await request(app).get("/api/preset-hub").set(auth(token));
    expect(
      hub.body.find((p: { key: string }) => p.key === "chest-hypertrophy").addedPresetId,
    ).toBe(add.body.id);

    const del = await request(app)
      .delete("/api/preset-hub/chest-hypertrophy")
      .set(auth(token));
    expect(del.status).toBe(204);
    const after = await request(app)
      .get("/api/exercise-presets")
      .query({ muscleGroup: "Chest" })
      .set(auth(token));
    expect(after.body).toHaveLength(0);
  });

  it("only touches the user's own copy", async () => {
    const a = await registerUser();
    const b = await registerUser();
    await request(app)
      .post("/api/preset-hub/chest-hypertrophy")
      .set(auth(a.token))
      .send({ name: "Mine" });
    const del = await request(app)
      .delete("/api/preset-hub/chest-hypertrophy")
      .set(auth(b.token));
    expect(del.status).toBe(404);
    const stillThere = await request(app)
      .get("/api/exercise-presets")
      .set(auth(a.token));
    expect(stillThere.body).toHaveLength(1);
  });

  it("rejects unknown presets and missing names", async () => {
    const { token } = await registerUser();
    const unknown = await request(app)
      .post("/api/preset-hub/nope")
      .set(auth(token))
      .send({ name: "x" });
    expect(unknown.status).toBe(404);
    const noName = await request(app)
      .post("/api/preset-hub/chest-hypertrophy")
      .set(auth(token))
      .send({});
    expect(noName.status).toBe(400);
  });

  it("offers cardio presets with their own timed scheme", async () => {
    const cardio = await prisma.muscleGroup.upsert({
      where: { name: "Cardio" },
      update: {},
      create: { name: "Cardio" },
    });
    for (const [name, exerciseDbId] of [
      ["Treadmill Running", "0684"],
      ["Incline Treadmill Walking", "3666"],
    ]) {
      await prisma.exercise.create({
        data: { name: name!, muscleGroupId: cardio.id, exerciseDbId: exerciseDbId!, trackingType: "TIME" },
      });
    }
    const { token } = await registerUser();
    const res = await request(app).get("/api/preset-hub").set(auth(token));
    expect(res.body.find((p: { key: string }) => p.key === "cardio-endurance")).toMatchObject({
      muscleGroup: "Cardio",
      goal: "endurance",
      sets: 1,
      reps: "20-30 min",
      restSeconds: 0,
    });
  });

  it("requires authentication", async () => {
    const res = await request(app).get("/api/preset-hub");
    expect(res.status).toBe(401);
  });
});
