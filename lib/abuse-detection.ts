/**
 * Behavioral abuse-detection configuration published to edge agents through
 * `Settings.agentConfig.abuse_detection`.
 *
 * Field names and limits are a wire contract shared with the stream server and
 * edge agent. Everything here is non-secret — the settings document is
 * readable by agents by design. Signal categories and their weights are
 * compiled into the agent; only numeric thresholds and the allowlist are
 * operator-configurable.
 */

export const ABUSE_DETECTION_LIMITS = {
  windowSeconds: { min: 5, max: 3600, default: 60 },
  threshold: { min: 1, max: 1000, default: 20 },
  blockSeconds: { min: 1, max: 86400, default: 300 },
  maxBlockSeconds: { min: 1, max: 604800, default: 3600 },
  repeatOffenseSeconds: { min: 60, max: 604800, default: 1800 },
  maxTrackedClients: { min: 1, max: 1_000_000, default: 4096 },
  maxAllowlistEntries: 64,
  maxAllowlistEntryLength: 128,
} as const;

/** Fixed per-outcome score contributions applied by edge agents. */
export const ABUSE_SIGNAL_WEIGHTS = [
  { signal: "suspicious_path", label: "Suspicious path probe", weight: 5 },
  { signal: "honeypot", label: "Honeypot triggered", weight: 15 },
  { signal: "attack", label: "WAF, Koda or GoatAI block", weight: 8 },
  { signal: "auth_failure", label: "Authentication failure", weight: 4 },
  { signal: "rate_limit", label: "Rate limit rejection", weight: 6 },
  { signal: "forbidden", label: "Forbidden response", weight: 2 },
  { signal: "not_found", label: "Unresolved route", weight: 1 },
  { signal: "challenge_failure", label: "Challenge verification failure", weight: 3 },
] as const;

export type AbuseDetectionConfig = {
  enabled: boolean;
  window_seconds: number;
  threshold: number;
  block_seconds: number;
  max_block_seconds: number;
  repeat_offense_seconds: number;
  max_tracked_clients: number;
  allowlist: string[];
};

export function defaultAbuseDetectionConfig(): AbuseDetectionConfig {
  return {
    enabled: true,
    window_seconds: ABUSE_DETECTION_LIMITS.windowSeconds.default,
    threshold: ABUSE_DETECTION_LIMITS.threshold.default,
    block_seconds: ABUSE_DETECTION_LIMITS.blockSeconds.default,
    max_block_seconds: ABUSE_DETECTION_LIMITS.maxBlockSeconds.default,
    repeat_offense_seconds: ABUSE_DETECTION_LIMITS.repeatOffenseSeconds.default,
    max_tracked_clients: ABUSE_DETECTION_LIMITS.maxTrackedClients.default,
    allowlist: [],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Clamps a finite number into a limit range, falling back to the default. */
function boundedInt(
  value: unknown,
  bounds: { min: number; max: number; default: number },
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return bounds.default;
  return Math.min(bounds.max, Math.max(bounds.min, Math.floor(value)));
}

function parseIPv4Bytes(address: string): number[] | null {
  const parts = address.split(".");
  if (parts.length !== 4) return null;
  const bytes: number[] = [];
  for (const part of parts) {
    if (!/^(0|[1-9]\d{0,2})$/.test(part)) return null;
    const value = Number(part);
    if (value > 255) return null;
    bytes.push(value);
  }
  return bytes;
}

function parseIPv6Bytes(address: string): number[] | null {
  let input = address;
  const lastColon = input.lastIndexOf(":");
  if (lastColon < 0) return null;
  const tail = input.slice(lastColon + 1);
  if (tail.includes(".")) {
    const embedded = parseIPv4Bytes(tail);
    if (!embedded) return null;
    const [a = 0, b = 0, c = 0, d = 0] = embedded;
    input = `${input.slice(0, lastColon + 1)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = input.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tailGroups = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  let groups: string[];
  if (halves.length === 2) {
    const missing = 8 - head.length - tailGroups.length;
    if (missing < 1) return null;
    groups = [...head, ...Array<string>(missing).fill("0"), ...tailGroups];
  } else {
    groups = head;
  }
  if (groups.length !== 8) return null;
  const bytes: number[] = [];
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
    const value = Number.parseInt(group, 16);
    bytes.push((value >> 8) & 255, value & 255);
  }
  return bytes;
}

function isIPv4MappedBytes(bytes: number[]): boolean {
  for (let index = 0; index < 10; index += 1) {
    if (bytes[index] !== 0) return false;
  }
  return bytes[10] === 0xff && bytes[11] === 0xff;
}

function maskIPv4(address: string, prefix: number): string {
  const [a = 0, b = 0, c = 0, d = 0] = address.split(".").map(Number);
  let value = (((a << 24) >>> 0) | (b << 16) | (c << 8) | d) >>> 0;
  if (prefix === 0) {
    value = 0;
  } else {
    value = (value & (0xffffffff << (32 - prefix))) >>> 0;
  }
  return [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255].join(".");
}

function maskIPv6Bytes(bytes: number[], prefix: number): number[] {
  const masked = bytes.slice();
  const fullBytes = Math.floor(prefix / 8);
  const remainingBits = prefix % 8;
  if (fullBytes < 16) {
    if (remainingBits > 0) {
      masked[fullBytes] =
        (masked[fullBytes] ?? 0) & ((0xff << (8 - remainingBits)) & 0xff);
    }
    for (let index = fullBytes + (remainingBits > 0 ? 1 : 0); index < 16; index += 1) {
      masked[index] = 0;
    }
  }
  return masked;
}

function formatIPv6(bytes: number[]): string {
  const groups: string[] = [];
  for (let index = 0; index < 16; index += 2) {
    groups.push((((bytes[index] ?? 0) << 8) | (bytes[index + 1] ?? 0)).toString(16));
  }
  let bestStart = -1;
  let bestLength = 0;
  for (let index = 0; index < 8; ) {
    if (groups[index] !== "0") {
      index += 1;
      continue;
    }
    let end = index;
    while (end < 8 && groups[end] === "0") end += 1;
    if (end - index > bestLength) {
      bestStart = index;
      bestLength = end - index;
    }
    index = end;
  }
  if (bestLength < 2) return groups.join(":");
  const left = groups.slice(0, bestStart).join(":");
  const right = groups.slice(bestStart + bestLength).join(":");
  return `${left}::${right}`;
}

function ipv6Key(bytes: number[]): string {
  return bytes.map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export type ParsedAllowlistEntry = {
  /** Canonical value safe to publish to agents. */
  value: string;
  /** Equivalence key used to reject duplicates. */
  key: string;
};

/**
 * Parses one IPv4/IPv6 address or CIDR prefix. IPv4-mapped IPv6 prefixes are
 * converted to their canonical IPv4 form, matching the Go agent's parser.
 * Returns null for anything malformed.
 */
export function parseAllowlistEntry(value: unknown): ParsedAllowlistEntry | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed || trimmed.length > ABUSE_DETECTION_LIMITS.maxAllowlistEntryLength) {
    return null;
  }
  if (/[\u0000-\u001f\u007f\s%]/.test(trimmed)) return null;

  const slash = trimmed.indexOf("/");
  if (slash !== -1) {
    if (trimmed.indexOf("/", slash + 1) !== -1) return null;
    const address = trimmed.slice(0, slash);
    const prefixText = trimmed.slice(slash + 1);
    if (!/^\d{1,3}$/.test(prefixText)) return null;
    const prefix = Number(prefixText);

    if (address.includes(":")) {
      const bytes = parseIPv6Bytes(address);
      if (!bytes) return null;
      if (isIPv4MappedBytes(bytes)) {
        if (prefix < 96 || prefix > 128) return null;
        const mappedPrefix = prefix - 96;
        const network = maskIPv4(bytes.slice(12).join("."), mappedPrefix);
        return { value: `${network}/${mappedPrefix}`, key: `${network}/${mappedPrefix}` };
      }
      if (prefix > 128) return null;
      const masked = maskIPv6Bytes(bytes, prefix);
      return {
        value: `${formatIPv6(masked)}/${prefix}`,
        key: `${ipv6Key(masked)}/${prefix}`,
      };
    }

    if (!parseIPv4Bytes(address) || prefix > 32) return null;
    const network = maskIPv4(address, prefix);
    return { value: `${network}/${prefix}`, key: `${network}/${prefix}` };
  }

  if (trimmed.includes(":")) {
    const bytes = parseIPv6Bytes(trimmed);
    if (!bytes) return null;
    if (isIPv4MappedBytes(bytes)) {
      const mapped = bytes.slice(12).join(".");
      return { value: mapped, key: `${mapped}/32` };
    }
    return { value: formatIPv6(bytes), key: `${ipv6Key(bytes)}/128` };
  }

  if (!parseIPv4Bytes(trimmed)) return null;
  return { value: trimmed, key: `${maskIPv4(trimmed, 32)}/32` };
}

/** Splits the allowlist textarea into non-empty trimmed entries. */
export function parseAllowlistLines(input: string): string[] {
  return input
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/**
 * Produces a safe configuration from arbitrary stored input: unknown keys are
 * dropped, numbers are clamped, invalid allowlist entries are discarded, and
 * duplicate entries are removed. The returned shape is always publishable.
 */
export function normalizeAbuseDetectionConfig(value: unknown): AbuseDetectionConfig {
  const defaults = defaultAbuseDetectionConfig();
  if (!isRecord(value)) return defaults;

  const blockSeconds = boundedInt(value.block_seconds, ABUSE_DETECTION_LIMITS.blockSeconds);
  const maxBlockSeconds = Math.max(
    blockSeconds,
    boundedInt(value.max_block_seconds, ABUSE_DETECTION_LIMITS.maxBlockSeconds),
  );

  const allowlist: string[] = [];
  const seen = new Set<string>();
  const candidates = Array.isArray(value.allowlist) ? value.allowlist : [];
  for (const candidate of candidates) {
    if (allowlist.length >= ABUSE_DETECTION_LIMITS.maxAllowlistEntries) break;
    const parsed = parseAllowlistEntry(candidate);
    if (!parsed || seen.has(parsed.key)) continue;
    seen.add(parsed.key);
    allowlist.push(parsed.value);
  }

  return {
    enabled:
      typeof value.enabled === "boolean" ? value.enabled : defaults.enabled,
    window_seconds: boundedInt(
      value.window_seconds,
      ABUSE_DETECTION_LIMITS.windowSeconds,
    ),
    threshold: boundedInt(value.threshold, ABUSE_DETECTION_LIMITS.threshold),
    block_seconds: blockSeconds,
    max_block_seconds: maxBlockSeconds,
    repeat_offense_seconds: boundedInt(
      value.repeat_offense_seconds,
      ABUSE_DETECTION_LIMITS.repeatOffenseSeconds,
    ),
    max_tracked_clients: boundedInt(
      value.max_tracked_clients,
      ABUSE_DETECTION_LIMITS.maxTrackedClients,
    ),
    allowlist,
  };
}

/**
 * Strict validation used before persisting operator input. Returns
 * human-readable problems; an empty array means the configuration can be
 * published to agents.
 */
export function validateAbuseDetectionConfig(value: unknown): string[] {
  if (!isRecord(value)) return ["Configuration must be an object."];
  const errors: string[] = [];

  if (typeof value.enabled !== "boolean") {
    errors.push("`enabled` must be a boolean.");
  }

  const numericFields: Array<{
    key: keyof AbuseDetectionConfig;
    label: string;
    bounds: { min: number; max: number };
  }> = [
    {
      key: "window_seconds",
      label: "Scoring window",
      bounds: ABUSE_DETECTION_LIMITS.windowSeconds,
    },
    {
      key: "threshold",
      label: "Block threshold",
      bounds: ABUSE_DETECTION_LIMITS.threshold,
    },
    {
      key: "block_seconds",
      label: "Initial block duration",
      bounds: ABUSE_DETECTION_LIMITS.blockSeconds,
    },
    {
      key: "max_block_seconds",
      label: "Maximum block duration",
      bounds: ABUSE_DETECTION_LIMITS.maxBlockSeconds,
    },
    {
      key: "repeat_offense_seconds",
      label: "Repeat-offense window",
      bounds: ABUSE_DETECTION_LIMITS.repeatOffenseSeconds,
    },
    {
      key: "max_tracked_clients",
      label: "Maximum tracked clients",
      bounds: ABUSE_DETECTION_LIMITS.maxTrackedClients,
    },
  ];

  for (const field of numericFields) {
    const raw = value[field.key];
    if (
      typeof raw !== "number" ||
      !Number.isInteger(raw) ||
      raw < field.bounds.min ||
      raw > field.bounds.max
    ) {
      errors.push(
        `${field.label} must be a whole number between ${field.bounds.min} and ${field.bounds.max}.`,
      );
    }
  }

  if (
    typeof value.block_seconds === "number" &&
    typeof value.max_block_seconds === "number" &&
    value.max_block_seconds < value.block_seconds
  ) {
    errors.push("Maximum block duration must be at least the initial block duration.");
  }

  if (!Array.isArray(value.allowlist)) {
    errors.push("`allowlist` must be an array.");
    return errors;
  }

  if (value.allowlist.length > ABUSE_DETECTION_LIMITS.maxAllowlistEntries) {
    errors.push(
      `At most ${ABUSE_DETECTION_LIMITS.maxAllowlistEntries} allowlist entries are supported.`,
    );
  }

  const seen = new Set<string>();
  value.allowlist.forEach((entry, index) => {
    const position = `Allowlist entry ${index + 1}`;
    if (typeof entry !== "string") {
      errors.push(`${position} must be a string.`);
      return;
    }
    const trimmed = entry.trim();
    if (!trimmed) {
      errors.push(`${position} cannot be empty.`);
      return;
    }
    if (trimmed.length > ABUSE_DETECTION_LIMITS.maxAllowlistEntryLength) {
      errors.push(
        `${position} is longer than ${ABUSE_DETECTION_LIMITS.maxAllowlistEntryLength} characters.`,
      );
      return;
    }
    const parsed = parseAllowlistEntry(trimmed);
    if (!parsed) {
      errors.push(
        `${position} (“${trimmed}”) is not a valid IPv4 or IPv6 address or CIDR prefix.`,
      );
      return;
    }
    if (seen.has(parsed.key)) {
      errors.push(`${position} duplicates another allowlist entry.`);
      return;
    }
    seen.add(parsed.key);
  });

  return errors;
}
