import { describe, expect, it } from "vitest";
import { limitOr429 } from "@/lib/server/rate-limit";

describe("limitOr429", () => {
  it("lets the first calls through and answers 429 with Retry-After after the limit", () => {
    const req = { headers: new Headers({ "x-forwarded-for": "203.0.113.9" }) };
    expect(limitOr429(req, "t-route", 2)).toBeNull();
    expect(limitOr429(req, "t-route", 2)).toBeNull();
    const blocked = limitOr429(req, "t-route", 2);
    expect(blocked?.status).toBe(429);
    expect(Number(blocked?.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("counts each client and each route separately", () => {
    const a = { headers: new Headers({ "x-forwarded-for": "203.0.113.10" }) };
    const b = { headers: new Headers({ "x-forwarded-for": "203.0.113.11" }) };
    expect(limitOr429(a, "t-sep", 1)).toBeNull();
    expect(limitOr429(b, "t-sep", 1)).toBeNull();
    expect(limitOr429(a, "t-other", 1)).toBeNull();
  });
});
