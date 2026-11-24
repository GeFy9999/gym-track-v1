import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { randomUUID } from "crypto";
import jwt from "jsonwebtoken";
import type { AddressInfo } from "net";
import type { Server } from "http";
import { app } from "../app.js";
import { prisma } from "../prisma.js";
import { endDueRivalries, evaluateRivalProgress } from "../services/rivalService.js";

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

async function makeUser(name: string, weightUnit = "lb") {
  const user = await prisma.user.create({
    data: { email: `rival_${randomUUID()}@example.com`, password: "x", name, weightUnit },
  });
  return { user, token: jwt.sign({ userId: user.id }, process.env.JWT_SECRET!) };
}

async function befriend(a: string, b: string) {
  const [userAId, userBId] = a < b ? [a, b] : [b, a];
  await prisma.friendship.create({ data: { userAId, userBId } });
}

let groupId: string;
let benchId: string;
let squatId: string;
let curlId: string;

beforeAll(async () => {
  groupId = (await prisma.muscleGroup.create({ data: { name: `RivalGroup_${Date.now()}` } })).id;
  const make = async (name: string) =>
    (await prisma.exercise.create({ data: { name, muscleGroupId: groupId } })).id;
  benchId = await make("Rival Bench");
  squatId = await make("Rival Squat");
  curlId = await make("Rival Curl");
});

async function lift(userId: string, exerciseId: string, weight: number, unit = "lb") {
  const session = await prisma.session.create({ data: { userId, muscleGroup: "x" } });
  const se = await prisma.sessionExercise.create({ data: { sessionId: session.id, exerciseId } });
  await prisma.set.create({ data: { sessionExerciseId: se.id, weight, reps: 5, unit } });
}

async function rivals(endsAt?: string) {
  const a = await makeUser("Alex");
  const b = await makeUser("Sam");
  await befriend(a.user.id, b.user.id);
  const created = await request(app)
    .post("/api/rivals")
    .set(auth(a.token))
    .send({ friendId: b.user.id, ...(endsAt ? { endsAt } : {}) });
  return { a, b, created };
}

describe("rivalries", () => {
  it("only between friends, one at a time, with a sensible end date", async () => {
    const a = await makeUser("A");
    const stranger = await makeUser("S");
    expect(
      (await request(app).post("/api/rivals").set(auth(a.token)).send({ friendId: stranger.user.id }))
        .status,
    ).toBe(404);

    const { a: x, b: y, created } = await rivals();
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ status: "pending", awaitingMe: false, rival: { name: "Sam" } });
    // Already one between them, from either side.
    expect(
      (await request(app).post("/api/rivals").set(auth(y.token)).send({ friendId: x.user.id })).status,
    ).toBe(409);

    const c = await makeUser("C");
    await befriend(x.user.id, c.user.id);
    const past = new Date(Date.now() - 1000).toISOString();
    expect(
      (await request(app).post("/api/rivals").set(auth(x.token)).send({ friendId: c.user.id, endsAt: past }))
        .status,
    ).toBe(400);
  });

  it("is accepted by the opponent only, then compares common exercises", async () => {
    const { a, b, created } = await rivals();
    // Alex logs in lb, Sam in kg: compared in the same unit.
    await prisma.user.update({ where: { id: b.user.id }, data: { weightUnit: "kg" } });
    await lift(a.user.id, benchId, 225);
    await lift(b.user.id, benchId, 100, "kg"); // 220.5 lb
    await lift(a.user.id, squatId, 300);
    await lift(b.user.id, squatId, 150, "kg"); // 330.7 lb
    await lift(a.user.id, curlId, 80); // Sam never did it: not common

    const id = created.body.id;
    const pendingForB = await request(app).get(`/api/rivals/${id}`).set(auth(b.token));
    expect(pendingForB.body.awaitingMe).toBe(true);
    expect((await request(app).post(`/api/rivals/${id}/accept`).set(auth(a.token))).status).toBe(404);
    const accepted = await request(app).post(`/api/rivals/${id}/accept`).set(auth(b.token));
    expect(accepted.status).toBe(200);
    expect(accepted.body.status).toBe("active");

    const fromA = (await request(app).get(`/api/rivals/${id}`).set(auth(a.token))).body;
    expect(fromA.score).toEqual({ me: 1, rival: 1 });
    expect(fromA.unit).toBe("lb");
    const bench = fromA.exercises.find((e: { exerciseId: string }) => e.exerciseId === benchId);
    expect(bench).toMatchObject({ mine: 225, theirs: 220.5, leader: "me" });
    expect(fromA.exercises.map((e: { exerciseId: string }) => e.exerciseId)).not.toContain(curlId);

    // Sam sees the same battle from the other side, in kg.
    const fromB = (await request(app).get(`/api/rivals/${id}`).set(auth(b.token))).body;
    const benchB = fromB.exercises.find((e: { exerciseId: string }) => e.exerciseId === benchId);
    expect(benchB).toMatchObject({ mine: 100, theirs: 102, leader: "rival" });

    // Nobody else sees it.
    const stranger = await makeUser("X");
    expect((await request(app).get(`/api/rivals/${id}`).set(auth(stranger.token))).status).toBe(404);
  });

  it("can be declined, ended early, or end on its date", async () => {
    const one = await rivals();
    expect(
      (await request(app).post(`/api/rivals/${one.created.body.id}/decline`).set(auth(one.b.token))).status,
    ).toBe(204);
    expect(await prisma.rivalry.findUnique({ where: { id: one.created.body.id } })).toBeNull();

    const two = await rivals();
    await request(app).post(`/api/rivals/${two.created.body.id}/accept`).set(auth(two.b.token));
    const ended = await request(app).post(`/api/rivals/${two.created.body.id}/end`).set(auth(two.a.token));
    expect(ended.body.status).toBe("ended");

    const soon = new Date(Date.now() + 60_000).toISOString();
    const three = await rivals(soon);
    await request(app).post(`/api/rivals/${three.created.body.id}/accept`).set(auth(three.b.token));
    await prisma.rivalry.update({
      where: { id: three.created.body.id },
      data: { endsAt: new Date(Date.now() - 1000) },
    });
    expect(await endDueRivalries()).toBeGreaterThanOrEqual(1);
    expect((await prisma.rivalry.findUnique({ where: { id: three.created.body.id } }))!.status).toBe("ended");
  });
});

describe("rival notifications", () => {
  let server: Server;
  let base: string;
  beforeAll(() => {
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((done) => server.close(() => done())));

  // Collects what reaches `token`'s live stream while `run` happens.
  async function streamDuring(token: string, run: () => Promise<unknown>) {
    const controller = new AbortController();
    const res = await fetch(`${base}/api/live`, { headers: auth(token), signal: controller.signal });
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    await reader.read();
    await run();
    let text = "";
    const until = Date.now() + 800;
    while (Date.now() < until) {
      const chunk = await Promise.race([
        reader.read(),
        new Promise<null>((r) => setTimeout(() => r(null), until - Date.now())),
      ]);
      if (!chunk || chunk.done) break;
      text += decoder.decode(chunk.value);
    }
    controller.abort();
    return text;
  }

  it("tells the rival when they're passed, then about new bests, never twice", async () => {
    const { a, b, created } = await rivals();
    await lift(a.user.id, benchId, 200);
    await lift(b.user.id, benchId, 210);
    await request(app).post(`/api/rivals/${created.body.id}/accept`).set(auth(b.token));

    // Alex goes past Sam: Sam hears "passed", by 15 lb.
    await lift(a.user.id, benchId, 225);
    const passed = await streamDuring(b.token, () => evaluateRivalProgress(a.user.id, benchId));
    expect(passed).toContain("event: rival");
    expect(passed).toContain('"kind":"passed"');
    expect(passed).toContain("15 lb");
    expect(passed).toContain("Rival Bench");

    // Same best again: nothing new to say.
    expect(await evaluateRivalProgress(a.user.id, benchId)).toBe(0);

    // A further best while already ahead: "reached".
    await lift(a.user.id, benchId, 235);
    const reached = await streamDuring(b.token, () => evaluateRivalProgress(a.user.id, benchId));
    expect(reached).toContain('"kind":"reached"');
    expect(reached).toContain("235 lb");
  });

  it("says nothing about exercises only one of them does", async () => {
    const { a, b, created } = await rivals();
    await request(app).post(`/api/rivals/${created.body.id}/accept`).set(auth(b.token));
    await lift(a.user.id, curlId, 90);
    expect(await evaluateRivalProgress(a.user.id, curlId)).toBe(0);
  });
});

describe("push tokens", () => {
  it("registers and forgets a phone's token", async () => {
    const { user, token } = await makeUser("P");
    const fcm = `fcm_${randomUUID()}`;
    expect(
      (await request(app).post("/api/push/token").set(auth(token)).send({ token: fcm, platform: "android" }))
        .status,
    ).toBe(204);
    expect(await prisma.pushToken.findUnique({ where: { token: fcm } })).toMatchObject({ userId: user.id });
    await request(app).delete("/api/push/token").set(auth(token)).send({ token: fcm });
    expect(await prisma.pushToken.findUnique({ where: { token: fcm } })).toBeNull();
  });
});
