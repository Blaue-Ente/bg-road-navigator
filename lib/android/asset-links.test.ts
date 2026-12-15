import { describe, expect, it } from "vitest";
import {
  androidAssetLinks,
  androidFingerprints,
  normalizeFingerprint,
} from "@/lib/android/asset-links";

// Dummy fingerprints, not real keys.
const A = "14:6D:E9:83:C5:73:06:50:D8:EE:B9:95:2F:34:FC:64:16:A0:83:42:E6:1D:BE:A8:8A:04:96:B2:3F:CF:44:E5";
const B_HEX = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const B = "01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF";

describe("normalizeFingerprint", () => {
  it("accepts the colon form and bare hex, in any case", () => {
    expect(normalizeFingerprint(A.toLowerCase())).toBe(A);
    expect(normalizeFingerprint(` ${B_HEX} `)).toBe(B);
  });

  it("rejects anything that is not a SHA-256", () => {
    expect(normalizeFingerprint("AB:CD")).toBeNull();
    expect(normalizeFingerprint(`${B_HEX}00`)).toBeNull();
    expect(normalizeFingerprint("zz".repeat(32))).toBeNull();
  });
});

describe("androidAssetLinks", () => {
  it("is empty until the package and a fingerprint are set", () => {
    expect(androidAssetLinks({})).toEqual([]);
    expect(androidAssetLinks({ ANDROID_PACKAGE_NAME: "com.example.app" })).toEqual([]);
    expect(androidAssetLinks({ ANDROID_SHA256_CERT_FINGERPRINTS: A })).toEqual([]);
  });

  it("ignores a package name Android would refuse", () => {
    for (const name of ["app", "1com.example", "com..example", "com.example-app"]) {
      expect(
        androidAssetLinks({ ANDROID_PACKAGE_NAME: name, ANDROID_SHA256_CERT_FINGERPRINTS: A })
      ).toEqual([]);
    }
  });

  it("lists every valid key once, in Google's format", () => {
    const env = {
      ANDROID_PACKAGE_NAME: " com.iyveris.bgnavigator ",
      ANDROID_SHA256_CERT_FINGERPRINTS: `${A}, ${B_HEX}\n${A.toLowerCase()} not-a-key`,
    };
    expect(androidFingerprints(env)).toEqual([A, B]);
    expect(androidAssetLinks(env)).toEqual([
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: "com.iyveris.bgnavigator",
          sha256_cert_fingerprints: [A, B],
        },
      },
    ]);
  });
});
