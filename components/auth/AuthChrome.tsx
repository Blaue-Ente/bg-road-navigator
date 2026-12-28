"use client";

import Image from "next/image";
import Link from "next/link";
import { LocaleSwitcher } from "@/components/i18n/LocaleSwitcher";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { productName } from "@/lib/constants/brand";

/** Logo and name on the sign-in and sign-up cards, with the language pill. */
export function AuthBrand() {
  const locale = useLocale();
  return (
    <div className="mb-5 flex items-center justify-between gap-3">
      <Link href="/" className="flex min-h-11 items-center gap-2.5 rounded-xl">
        <Image
          src="/icons/icon-192x192.png"
          unoptimized
          alt=""
          width={40}
          height={40}
          className="h-10 w-10 rounded-xl"
          priority
        />
        <span className="text-base font-bold tracking-tight text-[var(--waze-text)]">
          {productName(locale)}
        </span>
      </Link>
      <LocaleSwitcher compact />
    </div>
  );
}

/** "By continuing you accept the terms and the privacy policy", with links. */
export function LegalConsent() {
  const m = useMessages();
  const [before, rest = ""] = m.legal.accept.split("{terms}");
  const [middle, after = ""] = rest.split("{privacy}");
  const link = "font-medium text-[var(--waze-accent-text)] underline underline-offset-2";
  return (
    <p className="mt-4 text-center text-xs leading-relaxed text-[var(--waze-text-muted)]">
      {before}
      <Link href="/terms" className={link}>
        {m.legal.acceptTerms}
      </Link>
      {middle}
      <Link href="/privacy" className={link}>
        {m.legal.acceptPrivacy}
      </Link>
      {after}
    </p>
  );
}
