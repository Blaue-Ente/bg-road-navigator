import { Pool } from "pg";
import { databaseUrl } from "@/lib/db/connection-url";

/**
 * A pool that survives Neon going to sleep. Neon closes idle connections when
 * it suspends; pg reports that as an `error` event on the pool, and without a
 * listener Node treats it as an uncaught exception. pg has already dropped the
 * closed connection by then, and the next query opens a new one.
 */
export function createPool(): Pool {
  const pool = new Pool({ connectionString: databaseUrl() });
  pool.on("error", (error) => {
    console.warn("Idle database connection closed:", error.message);
  });
  return pool;
}
