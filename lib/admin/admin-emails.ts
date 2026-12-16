/** Pure part of the admin check (ADMIN_EMAILS + a confirmed address), kept apart for tests. */
type Env = Record<string, string | undefined>;

export function adminEmails(env: Env = process.env): Set<string> {
  return new Set(
    (env.ADMIN_EMAILS ?? "")
      .split(/[,;\s]+/)
      .map((email) => email.trim().toLowerCase())
      .filter((email) => email.includes("@"))
  );
}

export function isAdminUser(
  user: { email: string; emailVerified?: boolean | null } | null | undefined,
  env: Env = process.env
): boolean {
  if (!user?.emailVerified) return false;
  return adminEmails(env).has(user.email.trim().toLowerCase());
}
