import { describe, expect, it } from "vitest";
import {
  passwordChangedMail,
  resetPasswordMail,
  verifyEmailMail,
  welcomeMail,
} from "@/lib/email/templates";

const base = { siteUrl: "https://priberi.me", name: "Ana" };

describe("account e-mails", () => {
  it("writes the reset mail in the reader's language with the link in both parts", () => {
    const url = "https://priberi.me/api/auth/reset-password/abc?callbackURL=%2Freset-password";
    const bg = resetPasswordMail({ ...base, locale: "bg", url });
    const en = resetPasswordMail({ ...base, locale: "en", url });
    expect(bg.subject).toContain("Priberi.me");
    expect(bg.subject).not.toBe(en.subject);
    expect(en.text).toContain(url);
    // The link is escaped in HTML (& becomes &amp; if present) and appears in the button.
    expect(en.html).toContain('href="https://priberi.me/api/auth/reset-password/abc?callbackURL=%2Freset-password"');
    expect(en.text).toContain("Hello Ana,");
  });

  it("escapes names so a crafted name cannot inject markup", () => {
    const mail = verifyEmailMail({ ...base, name: "<script>x</script>", locale: "en", url: "https://priberi.me/v" });
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).toContain("&lt;script&gt;");
  });

  it("greets without a name when there is none", () => {
    const mail = welcomeMail({ siteUrl: base.siteUrl, name: "  ", locale: "en" });
    expect(mail.text.split("\n")).toContain("Hello,");
    expect(mail.html).toContain("https://priberi.me/route");
  });

  it("tells the reader whom to contact when the password changed", () => {
    const mail = passwordChangedMail({ ...base, locale: "ro", contact: "kontakt@priberi.me" });
    expect(mail.text).toContain("kontakt@priberi.me");
    expect(mail.html).toContain("https://priberi.me/forgot-password");
  });

  it("has text in all four languages", () => {
    for (const locale of ["bg", "en", "tr", "ro"] as const) {
      const mail = welcomeMail({ ...base, locale });
      expect(mail.subject.length).toBeGreaterThan(5);
      expect(mail.html).toContain(`lang="${locale}"`);
    }
  });
});

describe("campaign mail", () => {
  it("splits paragraphs on blank lines and fills in the name", async () => {
    const { campaignParagraphs } = await import("@/lib/email/templates");
    expect(campaignParagraphs("Hi {name},\nline two\n\n\nSecond", "Ana")).toEqual(["Hi Ana, line two", "Second"]);
    expect(campaignParagraphs("Hi {name}!", null)).toEqual(["Hi !"]);
  });

  it("escapes the admin's text and adds the unsubscribe link only to news", async () => {
    const { campaignMail } = await import("@/lib/email/templates");
    const base = { locale: "en" as const, siteUrl: "https://priberi.me", name: "Ana", subject: "News for {name}", body: "<b>x</b>" };
    const news = campaignMail({ ...base, audience: "news", unsubscribeUrl: "https://priberi.me/api/email/unsubscribe?u=1&t=2" });
    expect(news.subject).toBe("News for Ana");
    expect(news.html).not.toContain("<b>x</b>");
    expect(news.html).toContain("&lt;b&gt;");
    expect(news.html).toContain("/api/email/unsubscribe");
    const service = campaignMail({ ...base, audience: "service" });
    expect(service.html).not.toContain("/api/email/unsubscribe");
  });
});
