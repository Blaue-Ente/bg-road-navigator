"use client";

import { useQuery } from "@tanstack/react-query";
import { useUserStore } from "@/lib/stores/user.store";

/** True when the signed-in person passes the server's admin check (`/api/admin/me`). */
export function useIsAdmin(): boolean {
  const userId = useUserStore((state) => state.session?.user?.id ?? null);
  const { data } = useQuery({
    queryKey: ["admin-me", userId],
    enabled: Boolean(userId),
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: async () => {
      const response = await fetch("/api/admin/me", { cache: "no-store" });
      return response.ok;
    },
  });
  return Boolean(userId && data);
}
