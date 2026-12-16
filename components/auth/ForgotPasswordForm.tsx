"use client";

import { useState } from "react";
import Link from "next/link";
import { AuthBrand } from "@/components/auth/AuthChrome";
import { useMessages } from "@/components/i18n/LocaleProvider";
import { authClient } from "@/lib/auth-client";

const INPUT =
  "w-full rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] px-3 py-2 text-[var(--waze-text)] focus:outline-none focus:ring-2 focus:ring-[var(--waze-accent)]";

export function ForgotPasswordForm() {
  const m = useMessages();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setState("sending");
    try {
      const { error } = await authClient.requestPasswordReset({
        email: email.trim(),
        redirectTo: "/reset-password",
      });
      // The answer is the same whether or not the address has an account.
      setState(error && error.status !== 400 ? "error" : "sent");
    } catch {
      setState("error");
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--waze-bg)] p-4">
      <div className="waze-panel w-full max-w-md p-6 text-[var(--waze-text)]">
        <AuthBrand />
        <h1 className="mb-2 text-center text-2xl font-bold text-[var(--waze-accent-text)]">
          {m.forgot.title}
        </h1>
        <p className="mb-6 text-center text-sm text-[var(--waze-text-muted)]">{m.forgot.body}</p>
        {state === "sent" ? (
          <p role="status" className="rounded-xl bg-[var(--waze-surface-elevated)] p-3 text-sm">
            {m.forgot.sent}
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="email">
                {m.login.email}
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                className={INPUT}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            {state === "error" && (
              <p className="text-sm text-[var(--waze-danger)]">{m.forgot.error}</p>
            )}
            <button
              type="submit"
              disabled={state === "sending"}
              className="min-h-11 w-full waze-btn-primary py-2.5 disabled:opacity-50"
            >
              {state === "sending" ? m.forgot.sending : m.forgot.submit}
            </button>
          </form>
        )}
        <p className="mt-5 text-center text-sm">
          <Link href="/login" className="text-[var(--waze-accent-text)] hover:underline">
            {m.forgot.back}
          </Link>
        </p>
      </div>
    </div>
  );
}
