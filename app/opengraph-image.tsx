import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { productName, productTagline } from "@/lib/constants/brand";
import { catalog } from "@/lib/i18n/locale";
import { resolveSiteUrl } from "@/lib/site/site-url";

/**
 * The picture shown when a link to the app is shared (Viber, WhatsApp,
 * Facebook, X). Built once at build time, in Bulgarian (the first language
 * of the app); Liberation Sans covers Cyrillic.
 */
const NAME = productName("bg");
const TAGLINE = productTagline("bg");
export const alt = `${NAME} — ${TAGLINE}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const fontDir = join(process.cwd(), "public/fonts");
const [bold, regular, icon] = await Promise.all([
  readFile(join(fontDir, "LiberationSans-Bold.ttf")),
  readFile(join(fontDir, "LiberationSans-Regular.ttf")),
  readFile(join(process.cwd(), "public/icons/icon-512x512.png"), "base64"),
]);

const seo = catalog("bg").seo;
const FEATURES = [seo.ogBorders, seo.ogVignettes, seo.ogFuel, seo.ogStays, seo.ogWeather];

function siteHost(): string {
  try {
    return new URL(resolveSiteUrl()).host;
  } catch {
    return "";
  }
}

export default async function Image() {
  const host = siteHost();
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          background: "linear-gradient(135deg, #0b0f14 0%, #0f1b2d 55%, #14336a 100%)",
          fontFamily: "Liberation Sans",
          color: "#f8fafc",
        }}
      >
        {/* A road from the bottom left to the top right, with three stops. */}
        <svg
          width="560"
          height="630"
          viewBox="0 0 560 630"
          style={{ position: "absolute", right: 0, top: 0 }}
        >
          <path
            d="M 40 660 C 160 520 120 420 260 360 C 400 300 380 170 540 -20"
            fill="none"
            stroke="#1f2f47"
            strokeWidth="78"
            strokeLinecap="round"
          />
          <path
            d="M 40 660 C 160 520 120 420 260 360 C 400 300 380 170 540 -20"
            fill="none"
            stroke="#e2e8f0"
            strokeOpacity="0.55"
            strokeWidth="6"
            strokeDasharray="26 22"
          />
          <circle cx="132" cy="520" r="20" fill="#22c55e" stroke="#0b0f14" strokeWidth="6" />
          <circle cx="262" cy="359" r="22" fill="#f59e0b" stroke="#0b0f14" strokeWidth="6" />
          <circle cx="447" cy="140" r="24" fill="#33ccff" stroke="#0b0f14" strokeWidth="6" />
        </svg>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "64px 0 56px 80px",
            width: 920,
            height: "100%",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", alignItems: "center" }}>
              <img
                src={`data:image/png;base64,${icon}`}
                width={104}
                height={104}
                alt=""
                style={{ borderRadius: 26 }}
              />
              <div
                style={{
                  marginLeft: 30,
                  fontSize: 80,
                  fontWeight: 700,
                  letterSpacing: -1,
                }}
              >
                {NAME}
              </div>
            </div>
            <div
              style={{
                marginTop: 28,
                fontSize: 40,
                lineHeight: 1.25,
                color: "#cbd5e1",
                maxWidth: 820,
              }}
            >
              {TAGLINE}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            {/* Narrow enough that no chip sits on the road drawn on the right. */}
            <div style={{ display: "flex", flexWrap: "wrap", maxWidth: 700 }}>
              {FEATURES.map((label) => (
                <div
                  key={label}
                  style={{
                    display: "flex",
                    marginRight: 14,
                    marginBottom: 14,
                    padding: "10px 22px",
                    borderRadius: 999,
                    border: "2px solid rgba(148, 163, 184, 0.35)",
                    background: "rgba(15, 23, 42, 0.55)",
                    fontSize: 26,
                    color: "#e2e8f0",
                  }}
                >
                  {label}
                </div>
              ))}
            </div>
            {host ? (
              <div style={{ marginTop: 14, fontSize: 24, color: "#94a3b8" }}>{host}</div>
            ) : null}
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Liberation Sans", data: bold, style: "normal", weight: 700 },
        { name: "Liberation Sans", data: regular, style: "normal", weight: 400 },
      ],
    }
  );
}
