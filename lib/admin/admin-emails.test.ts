import { describe, expect, it } from "vitest";
import { adminEmails, isAdminUser } from "@/lib/admin/admin-emails";

const env = { ADMIN_EMAILS: " Kontakt@Priberi.me, second@example.com;bad " };

describe("admin access", () => {
  it("reads a comma or semicolon separated list, lower case, ignoring junk", () => {
    expect([...adminEmails(env)]).toEqual(["kontakt@priberi.me", "second@example.com"]);
    expect(adminEmails({}).size).toBe(0);
  });

  it("needs a listed address that the person has confirmed", () => {
    expect(isAdminUser({ email: "kontakt@priberi.me", emailVerified: true }, env)).toBe(true);
    expect(isAdminUser({ email: "KONTAKT@priberi.me ", emailVerified: true }, env)).toBe(true);
    expect(isAdminUser({ email: "kontakt@priberi.me", emailVerified: false }, env)).toBe(false);
    expect(isAdminUser({ email: "someone@example.com", emailVerified: true }, env)).toBe(false);
    expect(isAdminUser(null, env)).toBe(false);
    expect(isAdminUser({ email: "kontakt@priberi.me", emailVerified: true }, {})).toBe(false);
  });
});
