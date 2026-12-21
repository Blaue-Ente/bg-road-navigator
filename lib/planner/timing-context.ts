import { AsyncLocalStorage } from "node:async_hooks";
import {
  CAR_TIMING,
  setTimingProvider,
  type TimingRules,
} from "@/lib/planner/timing-rules";

const store = new AsyncLocalStorage<TimingRules>();
setTimingProvider(() => store.getStore() ?? CAR_TIMING);

/** Runs `fn` (and everything it awaits) with these stop and rest times. */
export function withTimingRules<T>(rules: TimingRules, fn: () => T): T {
  return store.run(rules, fn);
}
