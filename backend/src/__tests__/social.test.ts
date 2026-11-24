import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import sharp from "sharp";
import type { AddressInfo } from "net";
import type { Server } from "http";
import { app } from "../app.js";
import { prisma } from "../prisma.js";
import { randomUUID } from "crypto";
import jwt from "jsonwebtoken";

// Accounts made straight in the database: this file needs many, more than
// the signup route's rate limit lets through.
async function registerUser({ name = "Test User" }: { name?: string } = {}) {
  const user = await prisma.user.create({
    data: { email: `social_${randomUUID()}@example.com`, password: "x", name },
  });
  const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET!);
  return { user, token };
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

let groupId: string;
let benchId: string;

beforeAll(async () => {
  groupId = (
    await prisma.muscleGroup.create({ data: { name: `SocialGroup_${Date.now()}` } })
  ).id;
  benchId = (
    await prisma.exercise.create({ data: { name: "Social Bench", muscleGroupId: groupId } })
  ).id;
});

const codeOf = async (token: string) =>
  (await request(app).get("/api/friends/code").set(auth(token))).body.code as string;

const sendRequest = (token: string, code: string) =>
  request(app).post("/api/friends/requests").set(auth(token)).send({ code });

async function makeFriends() {
  const a = await registerUser({ name: "Alice" });
  const b = await registerUser({ name: "Bob" });
  await sendRequest(a.token, await codeOf(b.token));
  const incoming = (await request(app).get("/api/friends").set(auth(b.token))).body.incoming;
  await request(app)
    .post(`/api/friends/requests/${incoming[0].id}/accept`)
    .set(auth(b.token));
  return { a, b };
}

describe("friend codes and requests", () => {
  it("gives each user a stable 8-character code", async () => {
    const { token } = await registerUser();
    const code = await codeOf(token);
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(await codeOf(token)).toBe(code);
  });

  it("looks a code up however it's typed", async () => {
    const owner = await registerUser({ name: "Owner" });
    const { token } = await registerUser();
    const code = await codeOf(owner.token);
    const typed = `${code.slice(0, 4).toLowerCase()}-${code.slice(4)}`;
    const res = await request(app).get(`/api/friends/lookup/${typed}`).set(auth(token));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: owner.user.id, name: "Owner", isSelf: false });
    expect(res.body).not.toHaveProperty("email");
  });

  it("sends, lists and accepts a request", async () => {
    const a = await registerUser({ name: "Alice" });
    const b = await registerUser({ name: "Bob" });
    const sent = await sendRequest(a.token, await codeOf(b.token));
    expect(sent.status).toBe(201);
    expect(sent.body).toMatchObject({ status: "requested", user: { name: "Bob" } });

    const aList = (await request(app).get("/api/friends").set(auth(a.token))).body;
    expect(aList.outgoing.map((r: { user: { id: string } }) => r.user.id)).toEqual([b.user.id]);
    const bList = (await request(app).get("/api/friends").set(auth(b.token))).body;
    expect(bList.incoming.map((r: { user: { id: string } }) => r.user.id)).toEqual([a.user.id]);

    // Only the recipient can accept.
    expect(
      (await request(app).post(`/api/friends/requests/${bList.incoming[0].id}/accept`).set(auth(a.token)))
        .status,
    ).toBe(404);
    const accepted = await request(app)
      .post(`/api/friends/requests/${bList.incoming[0].id}/accept`)
      .set(auth(b.token));
    expect(accepted.status).toBe(200);

    const after = (await request(app).get("/api/friends").set(auth(a.token))).body;
    expect(after.friends.map((f: { id: string }) => f.id)).toEqual([b.user.id]);
    expect(after.outgoing).toEqual([]);
  });

  it("makes friends at once when both asked each other", async () => {
    const a = await registerUser();
    const b = await registerUser();
    await sendRequest(a.token, await codeOf(b.token));
    const back = await sendRequest(b.token, await codeOf(a.token));
    expect(back.status).toBe(200);
    expect(back.body.status).toBe("friends");
    const list = (await request(app).get("/api/friends").set(auth(b.token))).body;
    expect(list.friends).toHaveLength(1);
    expect(list.incoming).toEqual([]);
  });

  it("refuses unknown codes, your own code, and existing friends", async () => {
    const { a, b } = await makeFriends();
    expect((await sendRequest(a.token, "ZZZZZZZZ")).status).toBe(404);
    expect((await sendRequest(a.token, await codeOf(a.token))).status).toBe(400);
    expect((await sendRequest(a.token, await codeOf(b.token))).status).toBe(409);
  });

  it("declines and cancels requests", async () => {
    const a = await registerUser();
    const b = await registerUser();
    const c = await registerUser();
    await sendRequest(a.token, await codeOf(b.token));
    await sendRequest(a.token, await codeOf(c.token));
    const toB = (await request(app).get("/api/friends").set(auth(b.token))).body.incoming[0];
    const toC = (await request(app).get("/api/friends").set(auth(a.token))).body.outgoing.find(
      (r: { user: { id: string } }) => r.user.id === c.user.id,
    );
    // A stranger can't touch it.
    expect((await request(app).delete(`/api/friends/requests/${toB.id}`).set(auth(c.token))).status).toBe(404);
    expect((await request(app).delete(`/api/friends/requests/${toB.id}`).set(auth(b.token))).status).toBe(204);
    expect((await request(app).delete(`/api/friends/requests/${toC.id}`).set(auth(a.token))).status).toBe(204);
    const list = (await request(app).get("/api/friends").set(auth(a.token))).body;
    expect(list.outgoing).toEqual([]);
  });
});

describe("what friends can see", () => {
  it("shows a friend's profile, never a stranger's", async () => {
    const { a, b } = await makeFriends();
    const stranger = await registerUser();

    const friendProfile = await request(app).get(`/api/profile/${b.user.id}`).set(auth(a.token));
    expect(friendProfile.status).toBe(200);
    expect(friendProfile.body).toMatchObject({ id: b.user.id, name: "Bob" });
    expect(friendProfile.body).not.toHaveProperty("email");

    expect(
      (await request(app).get(`/api/profile/${b.user.id}`).set(auth(stranger.token))).status,
    ).toBe(404);

    // Unfriending closes it again.
    expect((await request(app).delete(`/api/friends/${b.user.id}`).set(auth(a.token))).status).toBe(204);
    expect((await request(app).get(`/api/profile/${b.user.id}`).set(auth(a.token))).status).toBe(404);
  });

  it("lists friends' best weight on an exercise", async () => {
    const { a, b } = await makeFriends();
    const session = await prisma.session.create({
      data: { userId: b.user.id, muscleGroup: "x", completed: true },
    });
    const se = await prisma.sessionExercise.create({
      data: { sessionId: session.id, exerciseId: benchId },
    });
    await prisma.set.createMany({
      data: [
        { sessionExerciseId: se.id, weight: 100, reps: 5, unit: "kg" },
        { sessionExerciseId: se.id, weight: 140, reps: 5, unit: "kg", type: "warmup" },
      ],
    });

    const res = await request(app)
      .get("/api/friends/records")
      .query({ exerciseIds: benchId })
      .set(auth(a.token));
    expect(res.body).toEqual([
      {
        exerciseId: benchId,
        friends: [
          { id: b.user.id, name: "Bob", avatarUrl: null, weight: 100, unit: "kg" },
        ],
      },
    ]);
  });

  it("forgets friendships when an account is deleted", async () => {
    const { a, b } = await makeFriends();
    await request(app).delete("/api/auth/delete-account").set(auth(b.token));
    const list = (await request(app).get("/api/friends").set(auth(a.token))).body;
    expect(list.friends).toEqual([]);
  });
});

describe("profile picture", () => {
  it("stores a resized WebP and serves it", async () => {
    const { token, user } = await registerUser();
    const png = await sharp({
      create: { width: 900, height: 600, channels: 3, background: "#c9552c" },
    })
      .png()
      .toBuffer();
    const up = await request(app)
      .post("/api/profile/avatar")
      .set(auth(token))
      .send({ data: `data:image/png;base64,${png.toString("base64")}` });
    expect(up.status).toBe(200);
    expect(up.body.avatarUrl).toMatch(new RegExp(`^/users/${user.id}/avatar\\?v=\\d+$`));

    const img = await request(app).get(`/api/users/${user.id}/avatar`);
    expect(img.status).toBe(200);
    expect(img.headers["content-type"]).toBe("image/webp");
    const meta = await sharp(img.body).metadata();
    expect([meta.width, meta.height]).toEqual([320, 320]);

    const removed = await request(app).delete("/api/profile/avatar").set(auth(token));
    expect(removed.body.avatarUrl).toBeNull();
    expect((await request(app).get(`/api/users/${user.id}/avatar`)).status).toBe(404);
  });

  it("rejects what isn't an image", async () => {
    const { token } = await registerUser();
    const res = await request(app)
      .post("/api/profile/avatar")
      .set(auth(token))
      .send({ data: Buffer.from("not an image").toString("base64") });
    expect(res.status).toBe(400);
  });
});

describe("live updates", () => {
  let server: Server;
  let base: string;

  beforeAll(() => {
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((done) => server.close(() => done())));

  // Reads the stream until `pattern` shows up (or fails after `ms`).
  async function waitFor(token: string, trigger: () => Promise<unknown>, pattern: RegExp, ms = 5000) {
    const controller = new AbortController();
    const res = await fetch(`${base}/api/live`, {
      headers: auth(token),
      signal: controller.signal,
    });
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let text = "";
    await reader.read(); // ": connected"
    await trigger();
    const deadline = Date.now() + ms;
    try {
      while (!pattern.test(text)) {
        if (Date.now() > deadline) throw new Error(`no ${pattern} in: ${text}`);
        const { value, done } = await Promise.race([
          reader.read(),
          new Promise<{ value: undefined; done: true }>((r) =>
            setTimeout(() => r({ value: undefined, done: true }), deadline - Date.now()),
          ),
        ]);
        if (done && !value) continue;
        text += decoder.decode(value);
      }
    } finally {
      controller.abort();
    }
    return text;
  }

  it("tells the recipient about a friend request at once", async () => {
    const a = await registerUser();
    const b = await registerUser();
    const code = await codeOf(b.token);
    const text = await waitFor(b.token, () => sendRequest(a.token, code), /event: friends/);
    expect(text).toContain("event: friends");
  });

  it("sends a notice for a new request, and one when it's accepted", async () => {
    const a = await registerUser({ name: "Alice" });
    const b = await registerUser({ name: "Bob" });
    const code = await codeOf(b.token);
    const toB = await waitFor(b.token, () => sendRequest(a.token, code), /event: notice/);
    expect(toB).toContain("Alice veut être ton ami");
    expect(toB).toContain('"url":"/friends"');

    const incoming = (await request(app).get("/api/friends").set(auth(b.token))).body.incoming;
    const toA = await waitFor(
      a.token,
      () => request(app).post(`/api/friends/requests/${incoming[0].id}/accept`).set(auth(b.token)),
      /event: notice/,
    );
    expect(toA).toContain("Bob a accepté ta demande");
    expect(toA).toContain(`"url":"/friends/${b.user.id}"`);
  });

  it("tells friends when someone's profile changes", async () => {
    const { a, b } = await makeFriends();
    const text = await waitFor(
      a.token,
      () => request(app).post("/api/tracked-exercises").set(auth(b.token)).send({ exerciseId: benchId }),
      /event: profile/,
    );
    expect(text).toContain(`"userId":"${b.user.id}"`);
  });

  it("requires sign-in", async () => {
    expect((await request(app).get("/api/live")).status).toBe(401);
  });
});
