"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMessages } from "@/components/i18n/LocaleProvider";
import { useCommunityStore } from "@/lib/stores/community.store";
import { useUserStore } from "@/lib/stores/user.store";

/**
 * A signal from the road: for the place the driver is at, so the list of
 * signals opens at once and nobody has to aim at a moving map.
 */
export function TripReportButton({
  position,
}: {
  position: { lng: number; lat: number } | null;
}) {
  const m = useMessages();
  const router = useRouter();
  const signedIn = useUserStore((state) => state.session != null);
  const beginDrop = useCommunityStore((state) => state.beginDrop);
  const label = signedIn ? m.trip.reportHere : m.community.msg0c0014ddab;
  return (
    <button
      type="button"
      data-trip-report
      aria-label={label}
      title={label}
      onClick={() => {
        if (!signedIn) {
          router.push("/login");
          return;
        }
        beginDrop(position ? { lng: position.lng, lat: position.lat } : null);
      }}
      className={`pointer-events-auto grid h-14 w-14 shrink-0 place-items-center rounded-full shadow-lg transition active:scale-[0.97] ${
        signedIn
          ? "bg-[var(--waze-accent)] text-white"
          : "border border-[var(--waze-border)] bg-[var(--waze-surface)] text-[var(--waze-accent-text)]"
      }`}
    >
      <Plus className="h-6 w-6" strokeWidth={2} aria-hidden />
    </button>
  );
}
