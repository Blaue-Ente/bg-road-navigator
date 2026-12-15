/**
 * The database address as node-postgres should read it.
 *
 * pg 8 treats `sslmode=prefer`, `require` and `verify-ca` as `verify-full`
 * (it checks the server certificate and its name) and prints a SECURITY
 * WARNING on every cold start, which Vercel lists as a runtime error. pg 9
 * gives those modes the weaker libpq meaning. Neon hands out
 * `sslmode=require` addresses, so we name the check we already get:
 * `verify-full`. Nothing else in the address changes. An address that chose
 * libpq rules (`uselibpqcompat=true`) is left as it is.
 */
const ALIASED_SSL_MODE = /([?&])sslmode=(?:prefer|require|verify-ca)(?=[&#]|$)/g;
const LIBPQ_COMPAT = /[?&]uselibpqcompat=true(?=[&#]|$)/;

export function normalizeDatabaseUrl(raw: string): string {
  const url = raw.trim();
  if (LIBPQ_COMPAT.test(url)) return url;
  return url.replace(ALIASED_SSL_MODE, "$1sslmode=verify-full");
}

/** `DATABASE_URL`, trimmed and normalized; undefined when it is not set. */
export function databaseUrl(
  env: Record<string, string | undefined> = process.env
): string | undefined {
  const raw = env.DATABASE_URL?.trim();
  return raw ? normalizeDatabaseUrl(raw) : undefined;
}
