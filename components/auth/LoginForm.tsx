"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SocialSignIn } from "@/components/auth/SocialSignIn";
import { AuthBrand, LegalConsent } from "@/components/auth/AuthChrome";
import { LocaleOffer } from "@/components/i18n/LocaleOffer";
import { useMessages } from "@/components/i18n/LocaleProvider";
import { authClient } from "@/lib/auth-client";
import type { SocialProviderId } from "@/lib/auth/config";
import { productName } from "@/lib/constants/brand";
import { useLocale } from "@/components/i18n/LocaleProvider";

export function LoginForm({ providers }: { providers: SocialProviderId[] }) {
  const m = useMessages();
  const locale = useLocale();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const { error: authError } = await authClient.signIn.email({
        email,
        password,
      });
      if (authError) {
        setError(m.login.badCredentials);
        return;
      }
      router.push("/");
      router.refresh();
      return;
    } catch {
      setError(m.login.error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--waze-bg)] p-4">
      <div className="waze-panel w-full max-w-md p-6 text-[var(--waze-text)]">
        <AuthBrand />
        <LocaleOffer placement="auth" />
        <h1 className="mb-2 text-center text-2xl font-bold text-[var(--waze-accent-text)]">
          {m.login.title}
        </h1>
        <p className="mb-6 text-center text-sm text-[var(--waze-text-muted)]">
          {productName(locale)} {m.login.subtitle}
        </p>
        <SocialSignIn providers={providers} />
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
              className="w-full rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] px-3 py-2 text-[var(--waze-text)] focus:outline-none focus:ring-2 focus:ring-[var(--waze-accent)]"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div>
            <label
              className="mb-1 block text-sm font-medium"
              htmlFor="password"
            >
              {m.login.password}
            </label>
            <input
              id="password"
              type="password"
              required
              autoComplete="current-password"
              className="w-full rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] px-3 py-2 text-[var(--waze-text)] focus:outline-none focus:ring-2 focus:ring-[var(--waze-accent)]"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <p className="-mt-2 text-right text-sm">
            <Link href="/forgot-password" className="text-[var(--waze-accent-text)] hover:underline">
              {m.login.forgot}
            </Link>
          </p>
          {error && <p className="text-sm text-[var(--waze-danger)]">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="min-h-11 w-full waze-btn-primary py-2.5 disabled:opacity-50"
          >
            {loading ? m.login.submitting : m.login.submit}
          </button>
        </form>
        <LegalConsent />
        <p className="mt-4 text-center text-sm text-[var(--waze-text-muted)]">
          {m.login.noAccount}{" "}
          <Link
            href="/register"
            className="text-[var(--waze-accent-text)] hover:underline"
          >
            {m.login.register}
          </Link>
        </p>
        <p className="mt-3 text-center text-xs text-[var(--waze-text-muted)]">
          <Link href="/" className="hover:text-[var(--waze-text-secondary)]">
            {m.login.continueGuest}
          </Link>
        </p>
      </div>
    </div>
  );
}