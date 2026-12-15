import { describe, it, expect, vi, beforeAll } from "vitest";
import request from "supertest";
import { app } from "../app.js";
import { prisma } from "../prisma.js";
import { normalizeMetrics } from "../controllers/exerciseCardioMetricsController.js";
import { registerUser } from "./helpers.js";

vi.mock("resend", () => ({
  Resend: class {
    emails = { send: vi.fn().mockResolvedValue({}) };
  },
}));

describe("cardio metrics", () => {
  let exerciseId: string;
  let groupName: string;

  beforeAll(async () => {
    groupName = `CardioMetrics_${Date.now()}`;
    const group = await prisma.muscleGroup.create({ data: { name: groupName } });
    const exercise = await prisma.exercise.create({
      data: { name: "Running", muscleGroupId: group.id, trackingType: "TIME" },
    });
    exerciseId = exercise.id;
  });

  it("orders metrics and brings distance and time with the pace", () => {
    expect(normalizeMetrics(["PACE"])).toEqual(["DISTANCE", "TIME", "PACE"]);
    expect(normalizeMetrics(["TIME", "COUNT", "TIME"])).toEqual(["COUNT", "TIME"]);
    expect(normalizeMetrics([])).toBeNull();
    expect(normalizeMetrics(["SPEED"])).toBeNull();
    expect(normalizeMetrics(["STEPS", "TIME", "FLOORS"])).toEqual(["TIME", "FLOORS", "STEPS"]);
    expect(normalizeMetrics("TIME")).toBeNull();
  });

  it("saves, lists and resets a user's choice", async () => {
    const user = await registerUser();
    const auth = { Authorization: `Bearer ${user.token}` };

    const saved = await request(app)
      .put("/api/exercise-cardio-metrics")
      .set(auth)
      .send({ exerciseId, metrics: ["TIME", "PACE"] });
    expect(saved.status).toBe(200);
    expect(saved.body.metrics).toEqual(["DISTANCE", "TIME", "PACE"]);

    const listed = await request(app).get("/api/exercise-cardio-metrics").set(auth);
    expect(listed.body).toEqual([
      { exerciseId, metrics: ["DISTANCE", "TIME", "PACE"] },
    ]);

    const bad = await request(app)
      .put("/api/exercise-cardio-metrics")
      .set(auth)
      .send({ exerciseId, metrics: [] });
    expect(bad.status).toBe(400);

    const reset = await request(app)
      .put("/api/exercise-cardio-metrics")
      .set(auth)
      .send({ exerciseId, metrics: null });
    expect(reset.status).toBe(200);
    const after = await request(app).get("/api/exercise-cardio-metrics").set(auth);
    expect(after.body).toEqual([]);
  });

  it("stores a set's distance and sends the exercise's group with the session", async () => {
    const user = await registerUser();
    const auth = { Authorization: `Bearer ${user.token}` };
    const session = await request(app).post("/api/sessions").set(auth).send({ muscleGroup: "Cardio" });
    const se = await request(app)
      .post("/api/session-exercises")
      .set(auth)
      .send({ sessionId: session.body.id, exerciseId });

    const created = await request(app)
      .post("/api/sets")
      .set(auth)
      .send({ sessionExerciseId: se.body.id, weight: 0, reps: 0, distance: 5.2564, durationSeconds: 1500 });
    expect(created.status).toBe(201);
    expect(created.body.distance).toBe(5.256);

    const updated = await request(app)
      .patch(`/api/sets/${created.body.id}`)
      .set(auth)
      .send({ distance: 5000 });
    expect(updated.body.distance).toBe(1000);

    const climbed = await request(app)
      .patch(`/api/sets/${created.body.id}`)
      .set(auth)
      .send({ floors: 42.6, steps: -5 });
    expect(climbed.body.floors).toBe(43);
    expect(climbed.body.steps).toBe(0);

    const read = await request(app).get(`/api/sessions/${session.body.id}`).set(auth);
    expect(read.body.sessionExercises[0].exercise.muscleGroup.name).toBe(groupName);
    expect(read.body.sessionExercises[0].sets[0].distance).toBe(1000);
  });
});

describe("distance unit", () => {
  it("follows the weight unit until chosen, then keeps the choice", async () => {
    const user = await registerUser();
    const auth = { Authorization: `Bearer ${user.token}` };

    await request(app).patch("/api/auth/weight-unit").set(auth).send({ weightUnit: "lb" });
    let me = await request(app).get("/api/auth/me").set(auth);
    expect(me.body.user.distanceUnit).toBe("mi");

    const bad = await request(app).patch("/api/auth/distance-unit").set(auth).send({ distanceUnit: "yd" });
    expect(bad.status).toBe(400);

    const ok = await request(app).patch("/api/auth/distance-unit").set(auth).send({ distanceUnit: "km" });
    expect(ok.status).toBe(200);
    me = await request(app).get("/api/auth/me").set(auth);
    expect(me.body.user.distanceUnit).toBe("km");
  });
});
