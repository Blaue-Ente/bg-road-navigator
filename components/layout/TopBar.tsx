"use client";

import Link from "next/link";
import { LogIn } from "lucide-react";
import { usePathname } from "next/navigation";
import { CloseIcon, MenuIcon } from "@/components/icons/NavIcons";
import { BrandMark } from "@/components/brand/BrandMark";
import { LocaleSwitcher } from "@/components/i18n/LocaleSwitcher";
import { useMessages } from "@/components/i18n/LocaleProvider";
import { useMenu } from "@/components/layout/MenuContext";
import { productName } from "@/lib/constants/brand";
import { useLocale } from "@/components/i18n/LocaleProvider";
import { useOperatorMode } from "@/lib/hooks/useOperatorMode";

interface TopBarProps {
  user: { id: string; email: string } | undefined;
}

export function TopBar({ user }: TopBarProps) {
  const pathname = usePathname();
  const { open, openMenu } = useMenu();
  const { enabled: operatorSetup } = useOperatorMode();
  const m = useMessages();
  const locale = useLocale();

  if (pathname === "/") return null;

  const titleByPath: Record<string, string> = {
    "/route": m.nav.route,
    "/borders": m.nav.borders,
    "/fuel": m.nav.fuel,
    "/emergency": m.nav.emergency,
    "/weather": m.nav.weather,
    "/community": m.nav.community,
    "/hotels": m.nav.hotels,
    "/tips": m.nav.tips,
    "/guide": m.countryGuide.short,
    "/profile": m.nav.profilePage,
    "/settings": m.nav.settings,
    "/trips": m.tripReport.title,
    "/offline": m.offline.title,
    "/admin": m.admin.title,
    "/plan/ai": m.aiPlan.title,
    "/vignettes": m.nav.vignettes,
    "/privacy": m.legal.privacy,
    "/terms": m.legal.terms,
    "/impressum": m.legal.impressum,
    "/about": m.about.navLabel,
    "/setup": operatorSetup ? m.nav.setup : m.nav.services,
  };

  const title =
    titleByPath[pathname] ??
    (pathname.startsWith("/borders/") ? m.nav.borders : productName(locale));

  return (
    <header className="sticky top-0 z-20 border-b border-[var(--waze-border)] bg-[var(--waze-surface)]">
      <div
        className="flex min-h-14 items-center gap-1 px-2"
        style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
      >
        <button
          type="button"
          onClick={openMenu}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--waze-text)]"
          aria-label={m.nav.openMenu}
          aria-expanded={open}
          aria-controls="app-menu"
        >
          <MenuIcon size={20} />
        </button>

        <Link
          href="/"
          className="flex h-11 w-9 shrink-0 items-center justify-center rounded-xl max-[359px]:hidden"
          aria-label={m.brand.home}
        >
          <BrandMark size={26} nameClassName="sr-only" />
        </Link>

        <p className="min-w-0 flex-1 truncate text-base font-semibold text-[var(--waze-text)]">
          {title}
        </p>

        <LocaleSwitcher compact className="shrink-0" />

        {pathname !== "/login" && (
          <Link
            href="/"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--waze-text)]"
            aria-label={m.nav.closeToMap}
          >
            <CloseIcon size={20} />
          </Link>
        )}

        {user ? (
          <Link
            href="/profile"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--waze-accent)] text-sm font-bold text-white"
            aria-label={m.nav.profile}
          >
            {user.email.charAt(0).toUpperCase()}
          </Link>
        ) : (
          <Link
            href="/login"
            data-tap="sign-in"
            aria-label={m.nav.signIn}
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 px-2 text-sm font-medium text-[var(--waze-accent-text)] sm:px-3"
          >
            <LogIn className="h-5 w-5 sm:hidden" aria-hidden />
            <span className="max-sm:sr-only">{m.nav.signIn}</span>
          </Link>
        )}
      </div>
    </header>
  );
}