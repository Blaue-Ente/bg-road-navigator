"use client";

import { useMessages } from "@/components/i18n/LocaleProvider";
import { AuthBrand, LegalConsent } from "@/components/auth/AuthChrome";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SocialSignIn } from "@/components/auth/SocialSignIn";
import { authClient } from "@/lib/auth-client";
import type { SocialProviderId } from "@/lib/auth/config";

export function RegisterForm({
  providers,
}: {
  providers: SocialProviderId[];
}) {
  const m = useMessages();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const { error: authError } = await authClient.signUp.email({
        email,
        password,
        name: username,
        // Where the confirmation link in the e-mail lands.
        callbackURL: "/profile?verified=1",
      });
      if (authError) {
        setError(
          m.auth.msg64062f44f2
        );
        return;
      }
      router.push("/");
      router.refresh();
      return;
    } catch {
      setError(m.auth.msg56015753d5);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--waze-bg)] p-4">
      <div className="waze-panel w-full max-w-md p-6 text-[var(--waze-text)]">
        <AuthBrand />
        <h1 className="mb-2 text-center text-2xl font-bold text-[var(--waze-accent-text)]">{m.login.register}</h1>
        <p className="mb-6 text-center text-sm text-[var(--waze-text-muted)]">{m.auth.msg36938c2e8c}</p>
        <SocialSignIn providers={providers} />
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              className="mb-1 block text-sm font-medium"
              htmlFor="username"
            >{m.auth.msgc1232bca30}</label>
            <input
              id="username"
              type="text"
              required
              autoComplete="nickname"
              className="w-full rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] px-3 py-2 text-[var(--waze-text)] focus:outline-none focus:ring-2 focus:ring-[var(--waze-accent)]"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium" htmlFor="email">{m.login.email}</label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              className="w-full rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] px-3 py-2 text-[var(--waze-text)] focus:outline-none focus:ring-2 focus:ring-[var(--waze-accent)]"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div>
            <label
              className="mb-1 block text-sm font-medium"
              htmlFor="password"
            >{m.login.password}</label>
            <input
              id="password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              className="w-full rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] px-3 py-2 text-[var(--waze-text)] focus:outline-none focus:ring-2 focus:ring-[var(--waze-accent)]"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <span className="mt-1 block text-xs text-[var(--waze-text-muted)]">{m.auth.msg500fa3a599}</span>
          </div>
          {error && <p className="text-sm text-[var(--waze-danger)]">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="min-h-11 w-full waze-btn-primary py-2.5 disabled:opacity-50"
          >
            {loading ? m.auth.msg65ffff5a3d : m.auth.msgef8878e064}
          </button>
        </form>
        <LegalConsent />
        <p className="mt-4 text-center text-sm text-[var(--waze-text-muted)]">
          {m.auth.hasAccount}{" "}
          <Link
            href="/login"
            className="text-[var(--waze-accent-text)] hover:underline"
          >{m.login.title}</Link>
        </p>
        <p className="mt-3 text-center text-xs text-[var(--waze-text-muted)]">
          <Link href="/" className="hover:text-[var(--waze-text-secondary)]">{m.auth.msgace9ec1f67}</Link>
        </p>
      </div>
    </div>
  );
}
