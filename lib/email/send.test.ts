import { describe, expect, it, vi } from "vitest";
import { DEFAULT_FROM, sendEmail } from "@/lib/email/send";

const mail = { to: "a@example.com", subject: "Hi", html: "<p>Hi</p>", text: "Hi" };

describe("sendEmail", () => {
  it("skips quietly without a key", async () => {
    const fetcher = vi.fn();
    const result = await sendEmail(mail, {}, fetcher as unknown as typeof fetch);
    expect(result).toEqual({ ok: false, skipped: true, reason: "RESEND_API_KEY not set" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("posts to Resend with the sender and the operator's reply-to address", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ id: "msg_1" }), { status: 200 }));
    const result = await sendEmail(
      mail,
      { RESEND_API_KEY: "re_test", OPERATOR_EMAIL: "kontakt@priberi.me" },
      fetcher as unknown as typeof fetch
    );
    expect(result).toEqual({ ok: true, id: "msg_1" });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_test");
    const body = JSON.parse(String(init.body));
    expect(body.from).toBe(DEFAULT_FROM);
    expect(body.reply_to).toBe("kontakt@priberi.me");
    expect(body.to).toEqual(["a@example.com"]);
  });

  it("reports the provider's message on failure, never the key", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ message: "domain not verified" }), { status: 403 }));
    const result = await sendEmail(mail, { RESEND_API_KEY: "re_secret" }, fetcher as unknown as typeof fetch);
    expect(result).toEqual({ ok: false, status: 403, error: "domain not verified" });
    expect(JSON.stringify(result)).not.toContain("re_secret");
  });
});
