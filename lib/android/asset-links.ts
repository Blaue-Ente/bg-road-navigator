/**
 * Digital Asset Links for the Android app (a Trusted Web Activity in
 * `android/`). Chrome opens the site full screen, without the address bar,
 * only when /.well-known/assetlinks.json names the app's package and the
 * SHA-256 of the key that signed it. With Play App Signing that is the
 * "App signing key certificate" in Play Console (Test and release > App
 * integrity); the upload key's fingerprint can be listed too.
 *
 * Settings (not secret): ANDROID_PACKAGE_NAME and
 * ANDROID_SHA256_CERT_FINGERPRINTS (comma or space separated).
 */
export interface AssetLink {
  relation: string[];
  target: {
    namespace: "android_app";
    package_name: string;
    sha256_cert_fingerprints: string[];
  };
}

const PACKAGE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/;

/** "ab:cd:..." or 64 hex digits -> "AB:CD:..."; anything else -> null. */
export function normalizeFingerprint(raw: string): string | null {
  const hex = raw.trim().replace(/:/g, "").toUpperCase();
  if (!/^[0-9A-F]{64}$/.test(hex)) return null;
  return hex.match(/../g)!.join(":");
}

export function androidPackageName(
  env: Record<string, string | undefined> = process.env
): string | null {
  const name = env.ANDROID_PACKAGE_NAME?.trim() ?? "";
  return PACKAGE.test(name) ? name : null;
}

export function androidFingerprints(
  env: Record<string, string | undefined> = process.env
): string[] {
  const parts = (env.ANDROID_SHA256_CERT_FINGERPRINTS ?? "").split(/[\s,;]+/);
  const valid = parts
    .map(normalizeFingerprint)
    .filter((value): value is string => value !== null);
  return [...new Set(valid)];
}

/** The assetlinks.json body; empty until both settings are valid. */
export function androidAssetLinks(
  env: Record<string, string | undefined> = process.env
): AssetLink[] {
  const packageName = androidPackageName(env);
  const fingerprints = androidFingerprints(env);
  if (!packageName || fingerprints.length === 0) return [];
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: packageName,
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ];
}
