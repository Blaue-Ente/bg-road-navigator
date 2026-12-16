/**
 * The account e-mails (confirm address, new password, password changed,
 * welcome) in the reader's language. Plain table layout with inline styles,
 * which is what mail programs render reliably; every e-mail also has a text
 * part. Words come from the message catalogs (`email.*`).
 */
import { productName } from "@/lib/constants/brand";
import { formatTemplate } from "@/lib/i18n/format-template";
import { catalog, type Locale } from "@/lib/i18n/locale";
import { escapeHtml } from "@/lib/geo/escape-html";

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

interface Block {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  button?: { label: string; url: string };
  /** Small print under the button (e.g. "ignore this if it was not you"). */
  note?: string;
  /** Replaces the account footer line; `link` adds e.g. an unsubscribe link. */
  footer?: { text: string; link?: { label: string; url: string } };
}

const ACCENT = "#1E88E5";
const TEXT = "#0B0F14";
const MUTED = "#5B6573";

function greeting(locale: Locale, name: string | null | undefined): string {
  const m = catalog(locale).email;
  const clean = name?.trim();
  return clean ? formatTemplate(m.greeting, { name: clean }) : m.greetingNoName;
}

function layout(locale: Locale, siteUrl: string, name: string | null | undefined, block: Block): {
  html: string;
  text: string;
} {
  const m = catalog(locale).email;
  const product = productName(locale);
  const hello = greeting(locale, name);
  const paragraphs = [hello, ...block.paragraphs];
  const footer = block.footer?.text ?? formatTemplate(m.footerAccount, { product });
  const footerLink = block.footer?.link;
  const signature = formatTemplate(m.signature, { product });
  const logo = `${siteUrl}/icons/icon-192x192.png`;

  const htmlParagraphs = paragraphs
    .map((p) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.55;color:${TEXT}">${escapeHtml(p)}</p>`)
    .join("");
  const htmlBullets = block.bullets?.length
    ? `<ul style="margin:0 0 16px;padding-left:20px;color:${TEXT};font-size:15px;line-height:1.6">${block.bullets
        .map((b) => `<li style="margin:0 0 6px">${escapeHtml(b)}</li>`)
        .join("")}</ul>`
    : "";
  const htmlButton = block.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 18px"><tr><td style="border-radius:999px;background:${ACCENT}"><a href="${escapeHtml(block.button.url)}" style="display:inline-block;padding:13px 26px;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:999px">${escapeHtml(block.button.label)}</a></td></tr></table>
<p style="margin:0 0 16px;font-size:13px;line-height:1.5;color:${MUTED}">${escapeHtml(m.linkFallback)}<br><a href="${escapeHtml(block.button.url)}" style="color:${ACCENT};word-break:break-all">${escapeHtml(block.button.url)}</a></p>`
    : "";
  const htmlNote = block.note
    ? `<p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:${MUTED}">${escapeHtml(block.note)}</p>`
    : "";

  const html = `<!doctype html>
<html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(block.heading)}</title></head>
<body style="margin:0;padding:0;background:#F3F5F8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3F5F8;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;padding:28px 24px">
<tr><td>
<a href="${escapeHtml(siteUrl)}" style="text-decoration:none;color:${TEXT}"><img src="${escapeHtml(logo)}" width="40" height="40" alt="" style="border-radius:11px;vertical-align:middle"> <span style="font-size:18px;font-weight:700;vertical-align:middle">${escapeHtml(product)}</span></a>
<h1 style="margin:22px 0 16px;font-size:22px;line-height:1.3;color:${TEXT}">${escapeHtml(block.heading)}</h1>
${htmlParagraphs}${htmlBullets}${htmlButton}${htmlNote}
<p style="margin:18px 0 0;font-size:15px;color:${TEXT}">${escapeHtml(signature)}</p>
</td></tr></table>
<p style="max-width:560px;margin:14px auto 0;font-size:12px;line-height:1.5;color:${MUTED}">${escapeHtml(footer)}${footerLink ? ` <a href="${escapeHtml(footerLink.url)}" style="color:${MUTED}">${escapeHtml(footerLink.label)}</a>` : ""}<br><a href="${escapeHtml(siteUrl)}" style="color:${MUTED}">${escapeHtml(siteUrl.replace(/^https?:\/\//, ""))}</a></p>
</td></tr></table>
</body></html>`;

  const textParts = [
    block.heading,
    "",
    ...paragraphs.flatMap((p) => [p, ""]),
    ...(block.bullets ?? []).map((b) => `- ${b}`),
    ...(block.bullets?.length ? [""] : []),
    ...(block.button ? [`${block.button.label}: ${block.button.url}`, ""] : []),
    ...(block.note ? [block.note, ""] : []),
    signature,
    "",
    "--",
    footer,
    ...(footerLink ? [`${footerLink.label}: ${footerLink.url}`] : []),
    siteUrl,
  ];
  return { html, text: textParts.join("\n") };
}

export interface AccountMailInput {
  locale: Locale;
  siteUrl: string;
  name?: string | null;
}

export function verifyEmailMail(input: AccountMailInput & { url: string }): RenderedEmail {
  const m = catalog(input.locale).email;
  const product = productName(input.locale);
  return {
    subject: formatTemplate(m.verifySubject, { product }),
    ...layout(input.locale, input.siteUrl, input.name, {
      heading: m.verifyHeading,
      paragraphs: [m.verifyBody],
      button: { label: m.verifyButton, url: input.url },
      note: m.verifyIgnore,
    }),
  };
}

export function resetPasswordMail(input: AccountMailInput & { url: string }): RenderedEmail {
  const m = catalog(input.locale).email;
  const product = productName(input.locale);
  return {
    subject: formatTemplate(m.resetSubject, { product }),
    ...layout(input.locale, input.siteUrl, input.name, {
      heading: m.resetHeading,
      paragraphs: [m.resetBody],
      button: { label: m.resetButton, url: input.url },
      note: m.resetIgnore,
    }),
  };
}

export function passwordChangedMail(input: AccountMailInput & { contact: string }): RenderedEmail {
  const m = catalog(input.locale).email;
  const product = productName(input.locale);
  return {
    subject: formatTemplate(m.changedSubject, { product }),
    ...layout(input.locale, input.siteUrl, input.name, {
      heading: m.changedHeading,
      paragraphs: [m.changedBody, formatTemplate(m.changedWarning, { contact: input.contact })],
      button: { label: catalog(input.locale).login.forgot, url: `${input.siteUrl}/forgot-password` },
    }),
  };
}

export function welcomeMail(input: AccountMailInput): RenderedEmail {
  const m = catalog(input.locale).email;
  const product = productName(input.locale);
  return {
    subject: formatTemplate(m.welcomeSubject, { product }),
    ...layout(input.locale, input.siteUrl, input.name, {
      heading: m.welcomeHeading,
      paragraphs: [formatTemplate(m.welcomeBody, { product })],
      bullets: [m.welcomeBorders, m.welcomePlan, m.welcomeCommunity],
      button: { label: m.welcomeButton, url: `${input.siteUrl}/route` },
      note: m.welcomeHelp,
    }),
  };
}

export interface CampaignMailInput extends AccountMailInput {
  subject: string;
  /** The admin's text; blank lines split paragraphs, `{name}` becomes the reader's name. */
  body: string;
  button?: { label: string; url: string } | null;
  audience: "news" | "service";
  /** Required for news, which the reader can stop with one click. */
  unsubscribeUrl?: string | null;
}

/** Turns the admin's text into paragraphs, with `{name}` filled in. */
export function campaignParagraphs(body: string, name: string | null | undefined): string[] {
  const reader = name?.trim() ?? "";
  return body
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((part) => part.replace(/\{name\}/g, reader).replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean);
}

export function campaignMail(input: CampaignMailInput): RenderedEmail {
  const m = catalog(input.locale).email;
  const product = productName(input.locale);
  const reader = input.name?.trim() ?? "";
  const subject = input.subject.replace(/\{name\}/g, reader).trim();
  const news = input.audience === "news";
  return {
    subject,
    ...layout(input.locale, input.siteUrl, input.name, {
      heading: subject,
      paragraphs: campaignParagraphs(input.body, input.name),
      button: input.button ?? undefined,
      footer: {
        text: formatTemplate(news ? m.newsFooter : m.serviceFooter, { product }),
        link: news && input.unsubscribeUrl ? { label: m.unsubscribe, url: input.unsubscribeUrl } : undefined,
      },
    }),
  };
}
