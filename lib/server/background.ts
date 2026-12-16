import { after } from "next/server";

/**
 * Runs a task after the response is sent (Next `after`, which keeps a Vercel
 * function alive until it finishes). Outside a request, e.g. in a test or a
 * script, it simply starts the task. Errors are logged, never thrown.
 */
export function runAfterResponse(task: () => Promise<unknown>, label = "background task"): void {
  const safe = async () => {
    try {
      await task();
    } catch (error) {
      console.error(`[${label}] failed:`, error);
    }
  };
  try {
    after(safe);
  } catch {
    void safe();
  }
}
