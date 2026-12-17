import { describe, it, expect } from "vitest";
import request from "supertest";
import { randomUUID } from "crypto";
import { app } from "../app.js";

// Own file: the authLimiter counts per module registry (see rateLimit.test.ts).

// What the app gets in production: the visitor's address, then the load
// balancer's private one, added by the node's ingress.
const login = (forwardedFor: string) =>
  request(app)
    .post("/api/auth/login")
    .set("X-Forwarded-For", forwardedFor)
    .send({ email: `address_${randomUUID()}@example.com`, password: "whatever" });

describe("client address behind the proxies", () => {
  it("limits each visitor separately, and ignores addresses they made up", async () => {
    for (let i = 0; i < 10; i++) {
      expect((await login("203.0.113.7, 10.88.0.1")).status).not.toBe(429);
    }
    expect((await login("203.0.113.7, 10.88.0.1")).status).toBe(429);
    expect((await login("198.51.100.9, 203.0.113.7, 10.88.0.1")).status).toBe(429);
    expect((await login("203.0.113.8, 10.88.0.1")).status).not.toBe(429);
  });
});
