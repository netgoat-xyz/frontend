import { getErrorMessage } from "@/lib/utils";

const TWO_FACTOR_MESSAGES: Record<string, string> = {
  INVALID_CODE:
    "That code isn't valid. Check your authenticator app and try again.",
  INVALID_BACKUP_CODE:
    "That backup code isn't valid or has already been used.",
  INVALID_TWO_FACTOR_COOKIE:
    "Your verification session expired. Sign in again to continue.",
  TOTP_NOT_ENABLED:
    "Two-factor authentication isn't active yet. Finish setup from Account → Security.",
  TWO_FACTOR_NOT_ENABLED:
    "Two-factor authentication isn't enabled on this account.",
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE:
    "Too many incorrect codes. Sign in again to start a new challenge.",
  ACCOUNT_TEMPORARILY_LOCKED:
    "Too many failed attempts. Your account is temporarily locked — try again later.",
};

/** Maps Better Auth two-factor error codes to concise, actionable copy. */
export function getTwoFactorErrorMessage(
  error: unknown,
  fallback = "Unable to verify that code.",
): string {
  if (error && typeof error === "object") {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string" && TWO_FACTOR_MESSAGES[code]) {
      return TWO_FACTOR_MESSAGES[code];
    }
  }
  return getErrorMessage(error, fallback);
}

/** Extracts the Base32 secret from an `otpauth://` enrollment URI. */
export function totpSecretFromUri(uri: string): string | null {
  try {
    const parsed = new URL(uri);
    const secret = parsed.searchParams.get("secret")?.trim();
    return secret ? secret : null;
  } catch {
    return null;
  }
}

/** Groups a Base32 secret for easier manual entry without changing its value. */
export function formatTotpSecret(secret: string): string {
  return secret.replace(/\s+/g, "").replace(/(.{4})/g, "$1 ").trim();
}

/**
 * Normalizes user-entered backup codes for entry while preserving case.
 * Better Auth generates and compares `XXXXX-XXXXX` codes case-sensitively, so
 * forcing upper or lower case here would reject valid mixed-case codes.
 */
export function normalizeBackupCode(value: string): string {
  return value.replace(/[^A-Za-z0-9-]/g, "").slice(0, 11);
}

/** Returns true once a backup code has the generated length and hyphen. */
export function isCompleteBackupCode(value: string): boolean {
  return /^[A-Za-z0-9]{5}-[A-Za-z0-9]{5}$/.test(normalizeBackupCode(value));
}
