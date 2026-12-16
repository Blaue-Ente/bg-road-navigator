import { betterAuth } from "better-auth";
import { Pool } from "pg";
import {
  accountLinking,
  buildSocialProviders,
  resolveAuthBaseUrl,
  resolveTrustedOrigins,
} from "@/lib/auth/config";
import { rememberLocale } from "@/lib/email/preferences";
import { requestLocale } from "@/lib/i18n/request-locale";
import { runAfterResponse } from "@/lib/server/background";
import { databaseUrl } from "@/lib/db/connection-url";
import { ensureProfile } from "@/lib/db/profiles";
import {
  sendPasswordChangedMail,
  sendResetMail,
  sendVerificationMail,
  sendWelcomeMail,
} from "@/lib/email/account-mail";

const socialProviders = buildSocialProviders();

export const auth = betterAuth({
  database: new Pool({ connectionString: databaseUrl() }),
  baseURL: resolveAuthBaseUrl(),
  trustedOrigins: resolveTrustedOrigins(),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    // A link in the e-mail; nothing blocks sign-in while the address is unconfirmed.
    requireEmailVerification: false,
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }, request) => {
      // Not awaited: the answer must not reveal (by its timing) whether the address exists.
      runAfterResponse(() => sendResetMail(user, url, request), "reset mail");
    },
    onPasswordReset: async ({ user }, request) => {
      await sendPasswordChangedMail(user, request);
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    expiresIn: 60 * 60 * 24,
    sendVerificationEmail: async ({ user, url }, request) => {
      runAfterResponse(() => sendVerificationMail(user, url, request), "verify mail");
    },
    afterEmailVerification: async (user, request) => {
      await sendWelcomeMail(user, request);
    },
  },
  account: { accountLinking },
  ...(Object.keys(socialProviders).length > 0 ? { socialProviders } : {}),
  databaseHooks: {
    user: {
      create: {
        after: async (created, context) => {
          // Google and Apple accounts arrive already confirmed and never pass
          // the verification link, so they get the welcome e-mail here.
          if (created.emailVerified) {
            runAfterResponse(() => sendWelcomeMail(created, context?.request ?? undefined), "welcome mail");
          }
          try {
            await ensureProfile({
              userId: created.id,
              displayName: created.name,
              email: created.email,
              avatarUrl: created.image,
            });
            if (context?.request) await rememberLocale(created.id, requestLocale(context.request));
          } catch (error) {
            console.error("Profile seed failed:", error);
          }
        },
      },
    },
  },
  ...(process.env.NODE_ENV === "development"
    ? {
        advanced: {
          defaultCookieAttributes: {
            sameSite: "none" as const,
            secure: true,
          },
        },
      }
    : {}),
});
