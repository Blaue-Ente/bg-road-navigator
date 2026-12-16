import { describe, expect, it } from "vitest";
import { unsubscribeToken, unsubscribeUrl, verifyUnsubscribeToken } from "@/lib/email/unsubscribe";

const env = { BETTER_AUTH_SECRET: "test-secret-that-is-long-enough" };

describe("unsubscribe links", () => {
  it("accepts only the token made for that reader", () => {
    const token = unsubscribeToken("user-1", env);
    expect(token).toHaveLength(32);
    expect(verifyUnsubscribeToken("user-1", token, env)).toBe(true);
    expect(verifyUnsubscribeToken("user-2", token, env)).toBe(false);
    expect(verifyUnsubscribeToken("user-1", token.slice(0, 31), env)).toBe(false);
    expect(verifyUnsubscribeToken("user-1", token, { BETTER_AUTH_SECRET: "another-secret" })).toBe(false);
  });

  it("refuses everything without a secret", () => {
    expect(verifyUnsubscribeToken("user-1", "x".repeat(32), {})).toBe(false);
  });

  it("builds a link to the unsubscribe route", () => {
    const url = new URL(unsubscribeUrl("https://priberi.me", "user-1", env));
    expect(url.pathname).toBe("/api/email/unsubscribe");
    expect(url.searchParams.get("u")).toBe("user-1");
    expect(verifyUnsubscribeToken("user-1", url.searchParams.get("t") ?? "", env)).toBe(true);
  });
});
