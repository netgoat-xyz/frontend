"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { AuthCard, FormError } from "@/components/auth/auth-card";
import { OtpInput } from "@/components/auth/otp-input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toastManager } from "@/components/ui/toast";
import { authClient } from "@/lib/auth-client";
import {
  getTwoFactorErrorMessage,
  isCompleteBackupCode,
  normalizeBackupCode,
} from "@/lib/two-factor";

type ChallengeMethod = "totp" | "backup";

/**
 * Second-step sign-in challenge. Better Auth holds a short-lived signed
 * two-factor cookie from the password step and creates the real session only
 * after a valid authenticator or single-use backup code is submitted here.
 */
export function TwoFactorChallengeForm() {
  const router = useRouter();
  const [method, setMethod] = useState<ChallengeMethod>("totp");
  const [code, setCode] = useState("");
  const [trustDevice, setTrustDevice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const submission = method === "totp" ? code : normalizeBackupCode(code);
    if (method === "totp" && submission.length !== 6) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    if (method === "backup" && !isCompleteBackupCode(submission)) {
      setError("Enter a backup code in XXXXX-XXXXX format.");
      return;
    }

    setPending(true);
    setError(null);

    const { error: verifyError } =
      method === "totp"
        ? await authClient.twoFactor.verifyTotp({
            code: submission,
            trustDevice,
          })
        : await authClient.twoFactor.verifyBackupCode({
            code: submission,
            trustDevice,
          });

    if (verifyError) {
      setError(
        getTwoFactorErrorMessage(
          verifyError,
          method === "totp"
            ? "That authenticator code isn't valid."
            : "That backup code isn't valid.",
        ),
      );
      setCode("");
      setPending(false);
      return;
    }

    toastManager.add({
      type: "success",
      title: "Two-factor verification complete",
      description:
        method === "backup"
          ? "That backup code has been used and removed from your set."
          : "Welcome back.",
    });
    router.replace("/dashboard");
    router.refresh();
  }

  function switchMethod() {
    setMethod((current) => (current === "totp" ? "backup" : "totp"));
    setCode("");
    setError(null);
  }

  return (
    <AuthCard
      title="Two-factor verification"
      description={
        method === "totp"
          ? "Enter the 6-digit code from your authenticator app to finish signing in."
          : "Enter one of the single-use backup codes you saved when setting up two-factor authentication."
      }
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-5">
        {method === "totp" ? (
          <OtpInput
            value={code}
            onValueChange={setCode}
            disabled={pending}
            autoFocus
          />
        ) : (
          <Field>
            <FieldLabel htmlFor="two-factor-backup-code">
              Backup code
            </FieldLabel>
            <Input
              id="two-factor-backup-code"
              name="backup-code"
              autoComplete="one-time-code"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="XXXXX-XXXXX"
              className="font-mono tracking-wider"
              required
              value={code}
              disabled={pending}
              onChange={(event) =>
                setCode(normalizeBackupCode(event.target.value))
              }
            />
            <FieldDescription>
              Each code works once, is case-sensitive, and needs the hyphen.
            </FieldDescription>
          </Field>
        )}

        <label className="text-muted-foreground flex cursor-pointer items-center gap-2.5 text-sm">
          <Checkbox
            checked={trustDevice}
            onCheckedChange={(checked) => setTrustDevice(Boolean(checked))}
            disabled={pending}
          />
          Trust this device for 30 days
        </label>

        <FormError message={error} />

        <Button
          type="submit"
          size="lg"
          className="w-full"
          loading={pending}
          disabled={method === "totp" ? code.length !== 6 : !code}
        >
          Verify and sign in
        </Button>

        <button
          type="button"
          className="text-muted-foreground hover:text-foreground self-center text-xs underline-offset-4 hover:underline"
          onClick={switchMethod}
        >
          {method === "totp"
            ? "Use a backup code instead"
            : "Use an authenticator code instead"}
        </button>
      </form>

      <div className="text-muted-foreground text-center text-xs">
        Wrong account or lost your second factor?{" "}
        <Link
          href="/auth/login"
          className="text-foreground underline-offset-4 hover:underline"
        >
          Back to sign in
        </Link>
      </div>
    </AuthCard>
  );
}
