"use client";

import { AdminPanel } from "@/components/admin/AdminPanel";
import { RequireAuth } from "@/components/auth/RequireAuth";
import { useMessages } from "@/components/i18n/LocaleProvider";
import { PageHeader } from "@/components/ui/PageHeader";

export default function AdminPage() {
  const m = useMessages();
  return (
    <div className="waze-page">
      <div className="mx-auto max-w-4xl space-y-4">
        <PageHeader title={m.admin.title} subtitle={m.admin.subtitle} />
        <RequireAuth>
          <AdminPanel />
        </RequireAuth>
      </div>
    </div>
  );
}
