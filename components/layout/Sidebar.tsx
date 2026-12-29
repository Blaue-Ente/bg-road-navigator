"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ComponentType } from "react";
import {
  BorderIcon,
  CloseIcon,
  CommunityIcon,
  EmergencyIcon,
  FuelIcon,
  GuideIcon,
  MapIcon,
  RestIcon,
  RouteIcon,
  SettingsIcon,
  TipsIcon,
  TripReportIcon,
  OfflineIcon,
  UserIcon,
  VignetteIcon,
  WeatherNavIcon,
} from "@/components/icons/NavIcons";
import { BrandMark } from "@/components/brand/BrandMark";
import { LocaleSwitcher } from "@/components/i18n/LocaleSwitcher";
import { useMessages } from "@/components/i18n/LocaleProvider";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { useMenu } from "@/components/layout/MenuContext";
import { useIsAdmin } from "@/lib/hooks/useIsAdmin";
import { useOperatorMode } from "@/lib/hooks/useOperatorMode";
import { usePresence } from "@/lib/hooks/usePresence";

export function Sidebar() {
  const { open, closeMenu } = useMenu();
  const { enabled: isOperator } = useOperatorMode();
  const isAdmin = useIsAdmin();
  const pathname = usePathname();
  const closeRef = useRef<HTMLButtonElement>(null);
  const m = useMessages();

  const primaryItems = [
    { href: "/", label: m.nav.map, Icon: MapIcon },
    { href: "/route", label: m.nav.route, Icon: RouteIcon },
    { href: "/borders", label: m.nav.borders, Icon: BorderIcon },
  ] as const;

  const moreItems = [
    { href: "/fuel", label: m.nav.fuel, Icon: FuelIcon },
    { href: "/vignettes", label: m.nav.vignettes, Icon: VignetteIcon },
    { href: "/emergency", label: m.nav.emergency, Icon: EmergencyIcon },
    { href: "/community", label: m.nav.community, Icon: CommunityIcon },
    { href: "/weather", label: m.nav.weather, Icon: WeatherNavIcon },
    { href: "/hotels", label: m.nav.hotels, Icon: RestIcon },
    { href: "/tips", label: m.nav.tips, Icon: TipsIcon },
    { href: "/guide", label: m.countryGuide.title, Icon: GuideIcon },
    { href: "/trips", label: m.tripReport.title, Icon: TripReportIcon },
    { href: "/offline", label: m.offline.title, Icon: OfflineIcon },
    { href: "/profile", label: m.nav.profilePage, Icon: UserIcon },
    { href: "/settings", label: m.nav.settings, Icon: SettingsIcon },
  ] as const;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeMenu();
    };
    window.addEventListener("keydown", onKey);
    closeRef.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open, closeMenu]);

  const presence = usePresence(open, 250);
  if (!presence.mounted) return null;

  return (
    <>
      <button
        type="button"
        data-state={presence.state}
        className="motion-backdrop fixed inset-0 z-50 bg-black/50"
        onClick={closeMenu}
        tabIndex={open ? 0 : -1}
        aria-label={m.nav.close}
      />
      <aside
        id="app-menu"
        role="dialog"
        aria-modal="true"
        aria-labelledby="app-menu-title"
        data-state={presence.state}
        inert={!open}
        className="motion-menu fixed z-50 overflow-y-auto border-[var(--waze-border)] bg-[var(--waze-surface)] p-5 shadow-2xl max-md:inset-x-0 max-md:bottom-0 max-md:max-h-[85svh] max-md:rounded-t-3xl max-md:border-t max-md:pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] md:inset-y-0 md:left-0 md:w-[380px] md:border-r"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <Link
            href="/"
            onClick={closeMenu}
            className="flex min-h-11 min-w-0 flex-col justify-center rounded-xl"
            aria-label={m.brand.home}
          >
            <h2 id="app-menu-title" className="min-w-0">
              <BrandMark size={36} nameClassName="text-xl" />
            </h2>
            <span className="mt-0.5 pl-11 text-xs text-[var(--waze-text-muted)]">
              {m.brand.tagline}
            </span>
          </Link>
          <button
            ref={closeRef}
            type="button"
            onClick={closeMenu}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--waze-surface-elevated)] text-[var(--waze-text-secondary)]"
            aria-label={m.nav.closeMenu}
          >
            <CloseIcon size={20} />
          </button>
        </div>

        <p className="mb-4 text-sm leading-relaxed text-[var(--waze-text-secondary)]">
          {m.nav.moreBlurb}
        </p>

        <div className="mb-4">
          <LocaleSwitcher className="w-full [&_select]:w-full" />
        </div>

        <nav className="grid gap-1">
          <div className="mb-2 hidden md:grid">
            {primaryItems.map((item) => (
              <MenuLink
                key={item.href}
                href={item.href}
                label={item.label}
                Icon={item.Icon}
                active={pathname === item.href}
                onNavigate={closeMenu}
              />
            ))}
          </div>
          {moreItems.map((item) => (
            <MenuLink
              key={item.href}
              href={item.href}
              label={item.label}
              Icon={item.Icon}
              active={pathname === item.href}
              onNavigate={closeMenu}
            />
          ))}
          {isOperator && (
            <MenuLink
              href="/setup"
              label={m.nav.setup}
              Icon={SettingsIcon}
              active={pathname === "/setup"}
              onNavigate={closeMenu}
            />
          )}
          {isAdmin && (
            <MenuLink
              href="/admin"
              label={m.nav.admin}
              Icon={UserIcon}
              active={pathname === "/admin"}
              onNavigate={closeMenu}
            />
          )}
          <ThemeToggle />
        </nav>

        <p className="mt-4 flex flex-wrap items-center justify-center gap-x-1 border-t border-[var(--waze-border)] pt-3 text-xs text-[var(--waze-text-muted)]">
          <Link
            href="/about"
            onClick={closeMenu}
            className="inline-flex min-h-11 items-center px-2 hover:text-[var(--waze-text)]"
          >
            {m.about.navLabel}
          </Link>
          <span aria-hidden>·</span>
          <Link
            href="/privacy"
            onClick={closeMenu}
            className="inline-flex min-h-11 items-center px-2 hover:text-[var(--waze-text)]"
          >
            {m.legal.privacy}
          </Link>
          <span aria-hidden>·</span>
          <Link
            href="/terms"
            onClick={closeMenu}
            className="inline-flex min-h-11 items-center px-2 hover:text-[var(--waze-text)]"
          >
            {m.legal.terms}
          </Link>
          <span aria-hidden>·</span>
          <Link
            href="/impressum"
            onClick={closeMenu}
            className="inline-flex min-h-11 items-center px-2 hover:text-[var(--waze-text)]"
          >
            {m.legal.impressum}
          </Link>
        </p>
      </aside>
    </>
  );
}

function MenuLink({
  href,
  label,
  Icon,
  active,
  onNavigate,
}: {
  href: string;
  label: string;
  Icon: ComponentType<{ className?: string; size?: number }>;
  active: boolean;
  onNavigate: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      className={`flex min-h-12 items-center gap-3 rounded-2xl px-4 py-3 text-sm ${
        active
          ? "bg-[var(--waze-accent)] text-white"
          : "text-[var(--waze-text)] hover:bg-[var(--waze-surface-elevated)]"
      }`}
    >
      <Icon size={20} />
      <span className="font-medium">{label}</span>
    </Link>
  );
}