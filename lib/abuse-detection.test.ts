import { describe, expect, test } from "bun:test";

import {
  ABUSE_DETECTION_LIMITS,
  ABUSE_SIGNAL_WEIGHTS,
  defaultAbuseDetectionConfig,
  normalizeAbuseDetectionConfig,
  parseAllowlistEntry,
  parseAllowlistLines,
  validateAbuseDetectionConfig,
} from "@/lib/abuse-detection";

describe("defaultAbuseDetectionConfig", () => {
  test("matches the wire defaults shared with the stream server and agent", () => {
    expect(defaultAbuseDetectionConfig()).toEqual({
      enabled: true,
      window_seconds: 60,
      threshold: 20,
      block_seconds: 300,
      max_block_seconds: 3600,
      repeat_offense_seconds: 1800,
      max_tracked_clients: 4096,
      allowlist: [],
    });
  });

  test("publishes the fixed signal weights the agent scores with", () => {
    expect(
      Object.fromEntries(
        ABUSE_SIGNAL_WEIGHTS.map(({ signal, weight }) => [signal, weight]),
      ),
    ).toEqual({
      suspicious_path: 5,
      honeypot: 15,
      attack: 8,
      auth_failure: 4,
      rate_limit: 6,
      forbidden: 2,
      not_found: 1,
      challenge_failure: 3,
    });
  });
});

describe("parseAllowlistLines", () => {
  test("trims entries and drops blank lines", () => {
    expect(parseAllowlistLines(" 127.0.0.1 \n\n 10.0.0.0/8\r\n")).toEqual([
      "127.0.0.1",
      "10.0.0.0/8",
    ]);
    expect(parseAllowlistLines("   \n\t")).toEqual([]);
  });
});

describe("parseAllowlistEntry", () => {
  test("canonicalizes addresses and masks CIDR prefixes", () => {
    expect(parseAllowlistEntry(" 127.0.0.1 ")).toEqual({
      value: "127.0.0.1",
      key: "127.0.0.1/32",
    });
    expect(parseAllowlistEntry("10.1.2.3/8")?.value).toBe("10.0.0.0/8");
    expect(parseAllowlistEntry("2001:0DB8::1")?.value).toBe("2001:db8::1");
    expect(parseAllowlistEntry("2001:0db8::1/32")?.value).toBe("2001:db8::/32");
    expect(parseAllowlistEntry("2001:db8:ffff::dead/32")?.key).toBe(
      parseAllowlistEntry("2001:db8::/32")?.key,
    );
    expect(parseAllowlistEntry("::ffff:198.51.100.7")?.value).toBe("198.51.100.7");
    expect(parseAllowlistEntry("::ffff:198.51.100.0/120")?.value).toBe(
      "198.51.100.0/24",
    );
  });

  test("rejects malformed, out-of-range and unsafe entries", () => {
    expect(parseAllowlistEntry("")).toBeNull();
    expect(parseAllowlistEntry("not-an-ip")).toBeNull();
    expect(parseAllowlistEntry("10.0.0.0/33")).toBeNull();
    expect(parseAllowlistEntry("2001:db8::/129")).toBeNull();
    expect(parseAllowlistEntry("::ffff:198.51.100.0/64")).toBeNull();
    expect(parseAllowlistEntry("fe80::1%eth0")).toBeNull();
    expect(parseAllowlistEntry("10.0.0.1\r\nX: y")).toBeNull();
    expect(parseAllowlistEntry(42)).toBeNull();
  });
});

describe("normalizeAbuseDetectionConfig", () => {
  test("clamps numeric bounds and keeps max block above block duration", () => {
    const config = normalizeAbuseDetectionConfig({
      window_seconds: 1,
      threshold: 5000,
      block_seconds: 100000,
      max_block_seconds: 10,
      repeat_offense_seconds: 1,
      max_tracked_clients: 0,
    });

    expect(config.window_seconds).toBe(ABUSE_DETECTION_LIMITS.windowSeconds.min);
    expect(config.threshold).toBe(ABUSE_DETECTION_LIMITS.threshold.max);
    expect(config.block_seconds).toBe(ABUSE_DETECTION_LIMITS.blockSeconds.max);
    expect(config.max_block_seconds).toBe(ABUSE_DETECTION_LIMITS.blockSeconds.max);
    expect(config.repeat_offense_seconds).toBe(
      ABUSE_DETECTION_LIMITS.repeatOffenseSeconds.min,
    );
    expect(config.max_tracked_clients).toBe(ABUSE_DETECTION_LIMITS.maxTrackedClients.min);
    expect(config.enabled).toBe(true);

    const coerced = normalizeAbuseDetectionConfig({
      block_seconds: 600,
      max_block_seconds: 120,
    });
    expect(coerced.max_block_seconds).toBe(600);
  });

  test("keeps an explicit disable and falls back for non-objects", () => {
    expect(normalizeAbuseDetectionConfig({ enabled: false }).enabled).toBe(false);
    expect(normalizeAbuseDetectionConfig(null)).toEqual(
      defaultAbuseDetectionConfig(),
    );
    expect(normalizeAbuseDetectionConfig([1, 2, 3])).toEqual(
      defaultAbuseDetectionConfig(),
    );
  });

  test("publishes only valid, deduplicated, bounded allowlist entries", () => {
    const config = normalizeAbuseDetectionConfig({
      allowlist: [
        "127.0.0.1",
        " 10.0.0.1/8 ",
        "10.0.0.0/8",
        "2001:db8::1",
        "2001:0db8::1",
        "::ffff:198.51.100.7",
        "::ffff:198.51.100.0/120",
        "::ffff:198.51.100.0/64",
        "fe80::1%eth0",
        "10.0.0.0/99",
        "not-an-ip",
        42,
      ],
    });

    expect(config.allowlist).toEqual([
      "127.0.0.1",
      "10.0.0.0/8",
      "2001:db8::1",
      "198.51.100.7",
      "198.51.100.0/24",
    ]);

    const many = normalizeAbuseDetectionConfig({
      allowlist: Array.from(
        { length: ABUSE_DETECTION_LIMITS.maxAllowlistEntries + 5 },
        (_, index) => `198.51.100.${index + 1}`,
      ),
    });
    expect(many.allowlist).toHaveLength(ABUSE_DETECTION_LIMITS.maxAllowlistEntries);
    expect(many.allowlist[0]).toBe("198.51.100.1");
    expect(many.allowlist[ABUSE_DETECTION_LIMITS.maxAllowlistEntries - 1]).toBe(
      "198.51.100.64",
    );
  });
});

describe("validateAbuseDetectionConfig", () => {
  test("accepts a normalized configuration", () => {
    expect(validateAbuseDetectionConfig(defaultAbuseDetectionConfig())).toEqual([]);
  });

  test("reports out-of-range, non-integer and inconsistent durations", () => {
    const errors = validateAbuseDetectionConfig({
      ...defaultAbuseDetectionConfig(),
      enabled: "yes",
      threshold: 1.5,
      window_seconds: 1,
      block_seconds: 600,
      max_block_seconds: 120,
    });

    expect(errors).toContain("`enabled` must be a boolean.");
    expect(errors.some((error) => error.includes("Block threshold"))).toBe(true);
    expect(errors.some((error) => error.includes("Scoring window"))).toBe(true);
    expect(errors).toContain(
      "Maximum block duration must be at least the initial block duration.",
    );
  });

  test("reports invalid, duplicate, empty and oversized allowlists", () => {
    const invalid = validateAbuseDetectionConfig({
      ...defaultAbuseDetectionConfig(),
      allowlist: ["127.0.0.1", "127.0.0.1", "not-an-ip", ""],
    });
    expect(invalid).toContain("Allowlist entry 2 duplicates another allowlist entry.");
    expect(
      invalid.some((error) => error.includes("is not a valid IPv4 or IPv6")),
    ).toBe(true);
    expect(invalid).toContain("Allowlist entry 4 cannot be empty.");

    const tooMany = validateAbuseDetectionConfig({
      ...defaultAbuseDetectionConfig(),
      allowlist: Array.from(
        { length: ABUSE_DETECTION_LIMITS.maxAllowlistEntries + 1 },
        (_, index) => `198.51.100.${(index % 250) + 1}`,
      ),
    });
    expect(
      tooMany.some((error) => error.includes("At most 64 allowlist entries")),
    ).toBe(true);
  });
});
