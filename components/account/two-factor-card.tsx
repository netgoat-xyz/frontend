"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import {
  Copy01Icon,
  ShieldKeyIcon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";

import { FormError } from "@/components/auth/auth-card";
import { OtpInput } from "@/components/auth/otp-input";
import { CopyButton } from "@/components/dashboard/copy-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toastManager } from "@/components/ui/toast";
import { authClient } from "@/lib/auth-client";
import {
  formatTotpSecret,
  getTwoFactorErrorMessage,
  totpSecretFromUri,
} from "@/lib/two-factor";

type Panel = "idle" | "password" | "setup" | "regenerate" | "disable";
type PendingAction = "enable" | "verify" | "regenerate" | "disable" | null;

const PASSWORD_PANEL_COPY: Record<
  "password" | "regenerate" | "disable",
  { title: string; description: string; action: string; pending: PendingAction }
> = {
  password: {
    title: "Confirm your password",
    description:
      "We'll ask for your password before showing the authenticator setup key and backup codes.",
    action: "Continue setup",
    pending: "enable",
  },
  regenerate: {
    title: "Regenerate backup codes",
    description:
      "This replaces your existing backup codes immediately. The old codes stop working.",
    action: "Generate new codes",
    pending: "regenerate",
  },
  disable: {
    title: "Disable two-factor authentication",
    description:
      "Your account will be protected by your password alone until you enable two-factor authentication again.",
    action: "Disable two-factor",
    pending: "disable",
  },
};

function CopyAllButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard access can be denied; the codes remain selectable.
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="xs"
      onClick={copy}
      aria-label={copied ? `Copied ${label}` : `Copy ${label}`}
    >
      <HugeiconsIcon
        icon={copied ? Tick02Icon : Copy01Icon}
        className={copied ? "text-success" : undefined}
      />
      {copied ? "Copied" : "Copy all"}
    </Button>
  );
}

function BackupCodesPanel({
  codes,
  title,
  description,
  onDismiss,
}: {
  codes: string[];
  title: string;
  description?: string;
  onDismiss?: () => void;
}) {
  return (
    <div className="bg-muted/30 flex flex-col gap-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-sm font-medium">{title}</h3>
          {description ? (
            <p className="text-muted-foreground text-xs">{description}</p>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5">
          <CopyAllButton value={codes.join("\n")} label="all backup codes" />
          {onDismiss ? (
            <Button type="button" variant="ghost" size="xs" onClick={onDismiss}>
              Hide
            </Button>
          ) : null}
        </div>
      </div>

      <ul
        className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono text-sm"
        aria-label="Backup codes"
      >
        {codes.map((code, index) => (
          <li key={`${code}-${index}`}>
            <code className="text-foreground tracking-wide">{code}</code>
          </li>
        ))}
      </ul>

      <p className="text-muted-foreground text-xs">
        Store these somewhere safe. Each code works once and they won&apos;t be
        shown again after you leave this page.
      </p>
    </div>
  );
}

/**
 * Account security card for enrolling an authenticator app, verifying the
 * first code, rotating single-use backup codes, and disabling 2FA. Better Auth
 * stores the TOTP secret and backup codes encrypted, and only marks the user
 * enabled after the first valid code is confirmed.
 */
export function TwoFactorCard({
  initialEnabled,
}: {
  initialEnabled: boolean;
}) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [panel, setPanel] = useState<Panel>("idle");
  const [password, setPassword] = useState("");
  const [totpURI, setTotpURI] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingAction>(null);

  useEffect(() => {
    setEnabled(initialEnabled);
  }, [initialEnabled]);

  function openPanel(next: "password" | "regenerate" | "disable") {
    setPanel(next);
    setPassword("");
    setError(null);
  }

  function resetPanel() {
    setPanel("idle");
    setPassword("");
    setError(null);
  }

  function cancelSetup() {
    setPanel("idle");
    setPassword("");
    setTotpURI(null);
    setBackupCodes([]);
    setCode("");
    setError(null);
  }

  async function handlePasswordSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!password) {
      setError("Enter your account password to continue.");
      return;
    }

    if (panel === "password") {
      setPending("enable");
      setError(null);
      const { data, error: enableError } =
        await authClient.twoFactor.enable({ password });
      setPending(null);
      setPassword("");

      if (enableError || !data || data.method !== "totp") {
        setError(
          getTwoFactorErrorMessage(
            enableError,
            "Could not start two-factor setup.",
          ),
        );
        return;
      }

      setTotpURI(data.totpURI);
      setBackupCodes(data.backupCodes);
      setCode("");
      setPanel("setup");
      return;
    }

    if (panel === "regenerate") {
      setPending("regenerate");
      setError(null);
      const { data, error: regenerateError } =
        await authClient.twoFactor.generateBackupCodes({ password });
      setPending(null);
      setPassword("");

      if (regenerateError || !data) {
        setError(
          getTwoFactorErrorMessage(
            regenerateError,
            "Could not generate new backup codes.",
          ),
        );
        return;
      }

      setBackupCodes(data.backupCodes);
      setPanel("idle");
      toastManager.add({
        type: "success",
        title: "Backup codes regenerated",
        description: "Your previous backup codes no longer work.",
      });
      return;
    }

    if (panel === "disable") {
      setPending("disable");
      setError(null);
      const { error: disableError } = await authClient.twoFactor.disable({
        password,
      });
      setPending(null);
      setPassword("");

      if (disableError) {
        setError(
          getTwoFactorErrorMessage(
            disableError,
            "Could not disable two-factor authentication.",
          ),
        );
        return;
      }

      setEnabled(false);
      setPanel("idle");
      setBackupCodes([]);
      setCode("");
      toastManager.add({
        type: "success",
        title: "Two-factor authentication disabled",
        description: "Password sign-ins no longer require a second step.",
      });
      router.refresh();
    }
  }

  async function verifySetup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (code.length !== 6) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }

    setPending("verify");
    setError(null);
    const { error: verifyError } = await authClient.twoFactor.verifyTotp({
      code,
    });
    setPending(null);

    if (verifyError) {
      setError(
        getTwoFactorErrorMessage(
          verifyError,
          "That code isn't valid. Check your authenticator app and try again.",
        ),
      );
      setCode("");
      return;
    }

    setEnabled(true);
    setPanel("idle");
    setCode("");
    setTotpURI(null);
    setBackupCodes([]);
    toastManager.add({
      type: "success",
      title: "Two-factor authentication enabled",
      description:
        "Future password sign-ins will ask for a code from your authenticator app.",
    });
    router.refresh();
  }

  const badge = (
    <Badge variant={enabled ? "success" : "outline"}>
      {enabled ? "Enabled" : "Off"}
    </Badge>
  );

  const header = (
    <CardHeader>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <CardTitle className="flex items-center gap-2">
            <HugeiconsIcon icon={ShieldKeyIcon} className="size-4" />
            Two-factor authentication
          </CardTitle>
          <CardDescription>
            Require a code from your authenticator app in addition to your
            password when signing in.
          </CardDescription>
        </div>
        {badge}
      </div>
    </CardHeader>
  );

  if (panel === "setup" && totpURI) {
    const secret = totpSecretFromUri(totpURI);

    return (
      <Card>
        {header}
        <CardContent className="flex flex-col gap-6">
          <div className="grid gap-6 md:grid-cols-[auto_1fr] md:items-start">
            <div className="flex flex-col items-center gap-2">
              <div className="rounded-xl border bg-white p-3 shadow-xs">
                <QRCodeSVG
                  value={totpURI}
                  size={164}
                  level="M"
                  bgColor="#ffffff"
                  fgColor="#111111"
                  title="Authenticator setup QR code"
                />
              </div>
              <span className="text-muted-foreground text-xs">
                Scan with your authenticator app
              </span>
            </div>

            <div className="flex min-w-0 flex-col gap-3">
              <div className="flex flex-col gap-1">
                <h3 className="text-sm font-medium">
                  1. Add NetGoat to your authenticator
                </h3>
                <p className="text-muted-foreground text-xs">
                  Scan the QR code, or enter this setup key manually if your app
                  can&apos;t scan it.
                </p>
              </div>

              {secret ? (
                <div className="bg-muted/40 flex items-center justify-between gap-2 rounded-lg border px-3 py-2">
                  <code className="text-foreground font-mono text-sm tracking-wider break-all">
                    {formatTotpSecret(secret)}
                  </code>
                  <CopyButton value={secret} label="setup key" />
                </div>
              ) : null}

              <BackupCodesPanel
                codes={backupCodes}
                title="2. Save your backup codes"
                description="Use these if you lose access to your authenticator app."
              />
            </div>
          </div>

          <form onSubmit={verifySetup} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h3 className="text-sm font-medium">3. Verify the code</h3>
              <p className="text-muted-foreground text-xs">
                Enter the 6-digit code currently shown in your authenticator app
                to finish enabling two-factor authentication.
              </p>
            </div>

            <OtpInput
              value={code}
              onValueChange={setCode}
              disabled={pending !== null}
            />

            <FormError message={error} />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={cancelSetup}
                disabled={pending !== null}
              >
                Cancel setup
              </Button>
              <Button
                type="submit"
                loading={pending === "verify"}
                disabled={code.length !== 6 || pending !== null}
              >
                Verify and enable
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    );
  }

  if (panel === "password" || panel === "regenerate" || panel === "disable") {
    const copy = PASSWORD_PANEL_COPY[panel];

    return (
      <Card>
        {header}
        <form onSubmit={handlePasswordSubmit}>
          <CardContent className="flex flex-col gap-5">
            <div className="flex flex-col gap-1">
              <h3 className="text-sm font-medium">{copy.title}</h3>
              <p className="text-muted-foreground text-sm">
                {copy.description}
              </p>
            </div>

            <Field>
              <FieldLabel htmlFor="two-factor-password">
                Account password
              </FieldLabel>
              <Input
                id="two-factor-password"
                name="two-factor-password"
                type="password"
                autoComplete="current-password"
                required
                autoFocus
                value={password}
                disabled={pending !== null}
                onChange={(event) => setPassword(event.target.value)}
              />
              <FieldDescription>
                Required to change two-factor authentication settings.
              </FieldDescription>
            </Field>

            <FormError message={error} />
          </CardContent>
          <CardFooter className="justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={resetPanel}
              disabled={pending !== null}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant={panel === "disable" ? "destructive" : "default"}
              loading={pending === copy.pending}
              disabled={!password || pending !== null}
            >
              {copy.action}
            </Button>
          </CardFooter>
        </form>
      </Card>
    );
  }

  return (
    <Card>
      {header}
      <CardContent className="flex flex-col gap-5">
        <p className="text-muted-foreground text-sm">
          {enabled
            ? "Your account is protected with an authenticator app. Password sign-ins on new devices will ask for a 6-digit code."
            : "Add a second step to password sign-ins with any authenticator app. You'll get single-use backup codes in case you lose your device."}
        </p>

        {enabled && backupCodes.length > 0 ? (
          <BackupCodesPanel
            codes={backupCodes}
            title="New backup codes"
            description="Save these now. They replace every previous backup code."
            onDismiss={() => setBackupCodes([])}
          />
        ) : null}

        <FormError message={error} />
      </CardContent>
      <CardFooter className="flex-wrap justify-end gap-2">
        {enabled ? (
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => openPanel("regenerate")}
            >
              Regenerate backup codes
            </Button>
            <Button
              type="button"
              variant="destructive-outline"
              onClick={() => openPanel("disable")}
            >
              Disable two-factor
            </Button>
          </>
        ) : (
          <Button type="button" onClick={() => openPanel("password")}>
            Set up two-factor authentication
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}
