import type { NextConfig } from "next";
import { SECURITY_HEADERS } from "./lib/server/security-headers";

/**
 * Traffic-flow tiles come through our own route (/api/traffic/flow), so the
 * TomTom key stays on the server. The page only learns whether the layer
 * exists: NEXT_PUBLIC_TRAFFIC_FLOW is "1" when any tiles key is set.
 */
const flowOn = Boolean(
  (
    process.env.TOMTOM_TILES_KEY ||
    process.env.NEXT_PUBLIC_TOMTOM_TILES_KEY ||
    process.env.NEXT_TOMTOM_TILES_KEY ||
    ""
  ).trim()
);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  env: { NEXT_PUBLIC_TRAFFIC_FLOW: flowOn ? "1" : "" },
  allowedDevOrigins: ["127.0.0.1"],
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "maps.googleapis.com" },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      { protocol: "https", hostname: "images.windy.com" },
      { protocol: "https", hostname: "webcams.windy.com" },
    ],
  },
  async redirects() {
    return [
      // The old production host moves to priberi.me with the same path and query (308).
      // Next lowercases the Host header, drops the port and anchors this regex, so only
      // this exact host matches (preview and branch *.vercel.app URLs do not). Redirects
      // run before /public files and proxy.ts, so icons, sw.js, manifest and /api/* move too.
      {
        source: "/:path*",
        has: [{ type: "host", value: "bg-road-navigator\\.vercel\\.app" }],
        destination: "https://priberi.me/:path*",
        permanent: true,
      },
      // Promachon is the Greek side of Kulata; the two rows were merged into "kulata".
      { source: "/borders/promachon", destination: "/borders/kulata", permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: SECURITY_HEADERS,
      },
    ];
  },
};

export default nextConfig;
