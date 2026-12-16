"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMessages } from "@/components/i18n/LocaleProvider";
import { authClient } from "@/lib/auth-client";
import { formatTemplate } from "@/lib/i18n/format-template";

/**
 * On the profile: thanks after the confirmation link (`?verified=1`), or a
 * quiet reminder with a "send again" button while the address is unconfirmed.
 * Nothing is blocked either way.
 */
export function EmailVerifyNotice() {
  const m = useMessages();
  const params = useSearchParams();
  const { data: session } = authClient.useSession();
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const user = session?.user;
  if (!user) return null;

  if (user.emailVerified) {
    if (params.get("verified") !== "1") return null;
    return (
      <p role="status" className="waze-panel p-3 text-sm text-[var(--waze-text)]">
        {m.verify.done}
      </p>
    );
  }

  const resend = async () => {
    setState("sending");
    try {
      const { error } = await authClient.sendVerificationEmail({
        email: user.email,
        callbackURL: "/profile?verified=1",
      });
      setState(error ? "failed" : "sent");
    } catch {
      setState("failed");
    }
  };

  return (
    <div className="waze-panel space-y-2 p-3 text-sm text-[var(--waze-text)]">
      <p>{m.verify.notice}</p>
      {state === "sent" ? (
        <p role="status" className="text-[var(--waze-text-secondary)]">
          {formatTemplate(m.verify.sent, { email: user.email })}
        </p>
      ) : (
        <button
          type="button"
          onClick={resend}
          disabled={state === "sending"}
          className="waze-btn-secondary min-h-11 px-4 disabled:opacity-50"
        >
          {m.verify.resend}
        </button>
      )}
      {state === "failed" && <p className="text-[var(--waze-danger)]">{m.verify.failed}</p>}
    </div>
  );
}
