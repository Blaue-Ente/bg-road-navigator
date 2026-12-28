"use client";

import { BottomNav } from "@/components/layout/BottomNav";
import { TopBar } from "@/components/layout/TopBar";
import { Sidebar } from "@/components/layout/Sidebar";
import { OfflineBanner } from "@/components/layout/OfflineBanner";
import { LocaleOffer } from "@/components/i18n/LocaleOffer";
import { AuthGuard } from "@/components/auth/AuthGuard";
import { MenuProvider } from "@/components/layout/MenuContext";
import { MapHost } from "@/components/map/MapHost";
import { HistoryRecorder } from "@/components/profile/HistoryRecorder";
import { OfflineKeeper } from "@/components/offline/OfflineKeeper";
import { TripReportRescue } from "@/components/trip/TripReportRescue";
import { PlanDetailSheet } from "@/components/plan/PlanDetailSheet";
import { isReadingRoute } from "@/lib/constants/reading-routes";
import { useUserStore } from "@/lib/stores/user.store";
import { usePathname } from "next/navigation";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const user = useUserStore((s) => s.session?.user);
  const pathname = usePathname();
  const isMap = pathname === "/";
  const isReading = isReadingRoute(pathname);

  return (
    <AuthGuard>
      <MenuProvider>
        <div className="relative h-[100dvh] overflow-hidden bg-[var(--map-canvas)]">
          {!isReading && <MapHost />}
          <main
            id="main-content"
            className={
              isMap
                ? "pointer-events-none absolute inset-0 z-10"
                : isReading
                  ? "absolute top-0 left-0 z-10 h-full w-full overflow-y-auto bg-[var(--waze-bg)] pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:pb-0"
                  : "absolute top-0 left-0 z-10 w-full overflow-y-auto bg-[var(--waze-bg)] bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-0 md:w-[380px] md:border-r md:border-[var(--waze-border)]"
            }
          >
            {!isMap && <TopBar user={user} />}
            {children}
          </main>
          {!isMap && !isReading && (
            // Floats above the bottom bar instead of pushing the page down
            // when it appears after hydration (no layout shift).
            <div className="pointer-events-none fixed inset-x-0 z-20 bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] px-3 md:bottom-4 md:left-0 md:right-auto md:w-[380px]">
              <LocaleOffer placement="app" />
            </div>
          )}
          <BottomNav />
          <PlanDetailSheet />
          <HistoryRecorder />
          <TripReportRescue />
          <OfflineKeeper />
          <Sidebar />
          <OfflineBanner />
        </div>
      </MenuProvider>
    </AuthGuard>
  );
}
