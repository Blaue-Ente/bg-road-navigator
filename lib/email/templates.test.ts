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
