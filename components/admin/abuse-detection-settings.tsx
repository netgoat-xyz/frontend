"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { Alert02Icon, FloppyDiskIcon } from "@hugeicons/core-free-icons";
import { useState } from "react";

import { updateAbuseDetectionAction } from "@/actions/admin-settings";
import { FormError } from "@/components/auth/auth-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toastManager } from "@/components/ui/toast";
import {
  ABUSE_DETECTION_LIMITS,
  ABUSE_SIGNAL_WEIGHTS,
  parseAllowlistLines,
  validateAbuseDetectionConfig,
  type AbuseDetectionConfig,
} from "@/lib/abuse-detection";

type NumericKey = Exclude<keyof AbuseDetectionConfig, "enabled" | "allowlist">;

const NUMBER_FIELDS: Array<{
  key: NumericKey;
  label: string;
  description: string;
  min: number;
  max: number;
}> = [
  {
    key: "window_seconds",
    label: "Scoring window (seconds)",
    description: "Sliding window over which signal scores accumulate.",
    ...ABUSE_DETECTION_LIMITS.windowSeconds,
  },
  {
    key: "threshold",
    label: "Block threshold",
    description: "Weighted score that triggers a temporary block.",
    ...ABUSE_DETECTION_LIMITS.threshold,
  },
  {
    key: "block_seconds",
    label: "Initial block duration (seconds)",
    description: "Retry-After duration for a first offense.",
    ...ABUSE_DETECTION_LIMITS.blockSeconds,
  },
  {
    key: "max_block_seconds",
    label: "Maximum block duration (seconds)",
    description: "Ceiling for repeat-offense escalation; at least the initial block.",
    ...ABUSE_DETECTION_LIMITS.maxBlockSeconds,
  },
  {
    key: "repeat_offense_seconds",
    label: "Repeat-offense window (seconds)",
    description: "Offenses inside this period double the next block duration.",
    ...ABUSE_DETECTION_LIMITS.repeatOffenseSeconds,
  },
  {
    key: "max_tracked_clients",
    label: "Maximum tracked clients",
    description: "Bounded LRU capacity for per-client score state.",
    ...ABUSE_DETECTION_LIMITS.maxTrackedClients,
  },
];

/**
 * Behavioral abuse-detection policy editor. Saves to
 * `Settings.agentConfig.abuse_detection`, which the stream server and edge
 * agents normalize with the same limits.
 */
export function AbuseDetectionSettings({
  initialConfig,
}: {
  initialConfig: AbuseDetectionConfig;
}) {
  const [config, setConfig] = useState<AbuseDetectionConfig>(initialConfig);
  const [allowlistText, setAllowlistText] = useState(
    initialConfig.allowlist.join("\n"),
  );
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const draft: AbuseDetectionConfig = {
    ...config,
    allowlist: parseAllowlistLines(allowlistText),
  };
  const validationErrors = validateAbuseDetectionConfig(draft);

  async function save() {
    setSaving(true);
    setServerError(null);

    const result = await updateAbuseDetectionAction(draft);
    setSaving(false);

    if (!result.ok) {
      setServerError(result.error);
      return;
    }

    setConfig(result.data);
    setAllowlistText(result.data.allowlist.join("\n"));
    toastManager.add({
      type: "success",
      title: "Abuse detection saved",
      description:
        "Connected agents will receive this policy on their next snapshot.",
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader className="flex-row items-start justify-between gap-4">
          <div>
            <CardTitle>Abuse detection</CardTitle>
            <CardDescription>
              Weighted behavioral scoring per client IP. When a client’s score
              crosses the threshold inside the scoring window, the edge agent
              blocks it with 429 and Retry-After.
            </CardDescription>
          </div>
          <div className="flex h-9 items-center gap-2">
            <Switch
              checked={config.enabled}
              onCheckedChange={(enabled) => setConfig({ ...config, enabled })}
              aria-label="Enable abuse detection"
            />
            <span className="text-sm">
              {config.enabled ? "Enabled" : "Disabled"}
            </span>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">
              Threshold {config.threshold}
            </Badge>
            <Badge variant="outline">
              Block {config.block_seconds}s
            </Badge>
            <Badge variant="outline">
              Max {config.max_block_seconds}s
            </Badge>
            <Badge variant="outline">
              {draft.allowlist.length} allowlisted
            </Badge>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {NUMBER_FIELDS.map((field) => (
              <Field key={field.key}>
                <FieldLabel htmlFor={`abuse-${field.key}`}>
                  {field.label}
                </FieldLabel>
                <Input
                  id={`abuse-${field.key}`}
                  type="number"
                  min={field.min}
                  max={field.max}
                  step={1}
                  value={config[field.key]}
                  onChange={(event) =>
                    setConfig((current) => ({
                      ...current,
                      [field.key]: Number.parseInt(
                        event.target.value || "0",
                        10,
                      ),
                    }))
                  }
                />
                <FieldDescription>
                  {field.description} ({field.min}–{field.max})
                </FieldDescription>
              </Field>
            ))}
          </div>

          <Field>
            <FieldLabel htmlFor="abuse-allowlist">Allowlist</FieldLabel>
            <Textarea
              id="abuse-allowlist"
              value={allowlistText}
              rows={4}
              placeholder={"127.0.0.1\n10.0.0.0/8\n2001:db8::/32"}
              onChange={(event) => setAllowlistText(event.target.value)}
              className="font-mono text-xs"
            />
            <FieldDescription>
              One IPv4 or IPv6 address or CIDR prefix per line. Allowlisted
              clients bypass tracking and blocking. Up to{" "}
              {ABUSE_DETECTION_LIMITS.maxAllowlistEntries} entries; invalid or
              duplicate entries block saving.
            </FieldDescription>
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Signal weights</CardTitle>
          <CardDescription>
            Fixed score contributions compiled into the edge agent; not
            configurable per deployment.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-2 sm:grid-cols-2">
            {ABUSE_SIGNAL_WEIGHTS.map((signal) => (
              <li
                key={signal.signal}
                className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm"
              >
                <span>{signal.label}</span>
                <Badge variant="outline">+{signal.weight}</Badge>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {validationErrors.length > 0 ? (
        <div className="border-destructive/30 bg-destructive/5 text-destructive flex flex-col gap-1 rounded-xl border p-4 text-sm">
          <span className="flex items-center gap-2 font-medium">
            <HugeiconsIcon icon={Alert02Icon} className="size-4" />
            Fix these before saving
          </span>
          <ul className="list-inside list-disc">
            {validationErrors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <FormError message={serverError} />

      <div>
        <Button
          disabled={saving || validationErrors.length > 0}
          onClick={save}
        >
          {saving ? (
            <Spinner className="size-4" />
          ) : (
            <HugeiconsIcon icon={FloppyDiskIcon} />
          )}
          Save abuse detection
        </Button>
      </div>
    </div>
  );
}
