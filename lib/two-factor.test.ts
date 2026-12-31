import { describe, expect, test } from "bun:test";

import {
  formatTotpSecret,
  getTwoFactorErrorMessage,
  isCompleteBackupCode,
  normalizeBackupCode,
  totpSecretFromUri,
} from "@/lib/two-factor";

describe("two-factor helpers", () => {
  test("extracts and groups the TOTP secret", () => {
    const uri =
      "otpauth://totp/NetGoat:ada@example.com?secret=JBSWY3DPEHPK3PXP&issuer=NetGoat";
    expect(totpSecretFromUri(uri)).toBe("JBSWY3DPEHPK3PXP");
    expect(formatTotpSecret("JBSWY3DPEHPK3PXP")).toBe("JBSW Y3DP EHPK 3PXP");
    expect(totpSecretFromUri("not a uri")).toBeNull();
  });

  test("normalizes and validates backup codes without changing case", () => {
    expect(normalizeBackupCode(" ab12c-de34f ")).toBe("ab12c-de34f");
    expect(normalizeBackupCode(" Z9kLm-AbCdE ")).toBe("Z9kLm-AbCdE");
    expect(isCompleteBackupCode("ab12c-de34f")).toBe(true);
    expect(isCompleteBackupCode("AB12C-DE34F")).toBe(true);
    expect(isCompleteBackupCode("AB12C")).toBe(false);
  });

  test("prefers actionable messages for known error codes", () => {
    expect(
      getTwoFactorErrorMessage({ code: "INVALID_TWO_FACTOR_COOKIE" }),
    ).toContain("expired");
    expect(
      getTwoFactorErrorMessage({ code: "UNKNOWN", message: "Server said no" }),
    ).toBe("Server said no");
    expect(getTwoFactorErrorMessage(null)).toBe("Unable to verify that code.");
  });
});
