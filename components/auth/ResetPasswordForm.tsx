"use client";

import { useState } from "react";
import Link from "next/link";
import { AuthBrand } from "@/components/auth/AuthChrome";
import { useMessages } from "@/components/i18n/LocaleProvider";
import { authClient } from "@/lib/auth-client";

const INPUT =
  "w-full rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] px-3 py-2 text-[var(--waze-text)] focus:outline-none focus:ring-2 focus:ring-[var(--waze-accent)]";
const MIN_LENGTH = 8;

/** The page the e-mail link lands on: `?token=…`, or `?error=…` when the token is bad. */
export function ResetPasswordForm({ token, linkError }: { token: string | null; linkError: boolean }) {
  const m = useMessages();
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "done" | "invalid">(
    !token || linkError ? "invalid" : "idle"
  );

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (password.length < MIN_LENGTH) return setError(m.reset.tooShort);
    if (password !== repeat) return setError(m.reset.mismatch);
    if (!token) return setState("invalid");
    setState("saving");
    try {
      const { error: resetError } = await authClient.resetPassword({ newPassword: password, token });
      if (resetError) {
        setState("invalid");
        return;
      }
      setState("done");
    } catch {
      setState("idle");
      setError(m.login.error);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--waze-bg)] p-4">
      <div className="waze-panel w-full max-w-md p-6 text-[var(--waze-text)]">
        <AuthBrand />
        <h1 className="mb-6 text-center text-2xl font-bold text-[var(--waze-accent-text)]">
          {m.reset.title}
        </h1>
        {state === "invalid" ? (
          <div className="space-y-4 text-center">
            <p className="text-sm text-[var(--waze-danger)]">{m.reset.invalid}</p>
            <Link href="/forgot-password" className="waze-btn-primary inline-flex min-h-11 items-center px-5">
              {m.reset.requestNew}
            </Link>
          </div>
        ) : state === "done" ? (
          <div className="space-y-4 text-center">
            <p role="status" className="text-sm">{m.reset.done}</p>
            <Link href="/login" className="waze-btn-primary inline-flex min-h-11 items-center px-5">
              {m.login.submit}
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="new-password">
                {m.reset.password}
              </label>
              <input
                id="new-password"
                type="password"
                required
                minLength={MIN_LENGTH}
                autoComplete="new-password"
                className={INPUT}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="repeat-password">
                {m.reset.confirm}
              </label>
              <input
                id="repeat-password"
                type="password"
                required
                autoComplete="new-password"
                className={INPUT}
                value={repeat}
                onChange={(event) => setRepeat(event.target.value)}
              />
            </div>
            {error && <p className="text-sm text-[var(--waze-danger)]">{error}</p>}
            <button
              type="submit"
              disabled={state === "saving"}
              className="min-h-11 w-full waze-btn-primary py-2.5 disabled:opacity-50"
            >
              {m.reset.submit}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
