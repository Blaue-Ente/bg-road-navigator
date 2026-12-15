import { Client } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import { databaseUrl, normalizeDatabaseUrl } from "@/lib/db/connection-url";

// Dummy address in the shape Neon gives out; no real host or password.
const NEON =
  "postgresql://app_user:npg_dummy@ep-dummy-123.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("normalizeDatabaseUrl", () => {
  it("names the certificate check pg already does", () => {
    expect(normalizeDatabaseUrl(NEON)).toBe(
      "postgresql://app_user:npg_dummy@ep-dummy-123.eu-central-1.aws.neon.tech/neondb?sslmode=verify-full&channel_binding=require"
    );
  });

  it("covers every mode pg treats as verify-full, wherever it sits", () => {
    expect(normalizeDatabaseUrl("postgres://h/db?sslmode=prefer")).toBe(
      "postgres://h/db?sslmode=verify-full"
    );
    expect(normalizeDatabaseUrl("postgres://h/db?a=1&sslmode=verify-ca")).toBe(
      "postgres://h/db?a=1&sslmode=verify-full"
    );
    expect(normalizeDatabaseUrl("postgres://h/db?sslmode=require#x")).toBe(
      "postgres://h/db?sslmode=verify-full#x"
    );
  });

  it("leaves other modes, other settings and plain addresses alone", () => {
    for (const url of [
      "postgres://h/db?sslmode=verify-full",
      "postgres://h/db?sslmode=disable",
      "postgres://h/db?sslmode=no-verify",
      "postgres://localhost:5432/db",
      "postgres://h/db?xsslmode=require",
      "postgres://h/db?sslmode=requireX",
    ]) {
      expect(normalizeDatabaseUrl(url)).toBe(url);
    }
  });

  it("keeps an address that chose libpq rules", () => {
    const url = "postgres://h/db?uselibpqcompat=true&sslmode=require";
    expect(normalizeDatabaseUrl(url)).toBe(url);
  });

  it("drops spaces and line breaks around a pasted value", () => {
    expect(normalizeDatabaseUrl(`  ${NEON}\n`)).toBe(normalizeDatabaseUrl(NEON));
  });

  it("gives pg the same TLS settings without the warning", () => {
    const warn = vi.spyOn(process, "emitWarning").mockImplementation(() => undefined);
    const fixed = new Client({ connectionString: normalizeDatabaseUrl(NEON) });
    expect(warn).not.toHaveBeenCalled();
    const original = new Client({ connectionString: NEON });
    expect(fixed.ssl).toEqual(original.ssl);
    expect(fixed.ssl).toBeTruthy();
  });
});

describe("databaseUrl", () => {
  it("is undefined when the setting is missing or blank", () => {
    expect(databaseUrl({})).toBeUndefined();
    expect(databaseUrl({ DATABASE_URL: "  " })).toBeUndefined();
  });

  it("returns the normalized address", () => {
    expect(databaseUrl({ DATABASE_URL: NEON })).toBe(normalizeDatabaseUrl(NEON));
  });
});
