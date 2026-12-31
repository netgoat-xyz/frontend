import { describe, expect, test, afterEach } from "bun:test";
import {
  checkRateLimit,
  extractClientIp,
  getTrustedIpHeaders,
  normalizeClientIpHeader,
  resetRateLimitStore,
} from "./rate-limit";

afterEach(() => {
  delete process.env.TRUSTED_IP_HEADERS;
  resetRateLimitStore();
});

describe("getTrustedIpHeaders", () => {
  test("defaults to the edge-set client IP header", () => {
    expect(getTrustedIpHeaders()).toEqual(["x-netgoat-cip"]);
  });

  test("uses the operator allow-list and drops invalid names", () => {
    process.env.TRUSTED_IP_HEADERS = " CF-Connecting-IP , x-netgoat-cip, bad header, ;";
    expect(getTrustedIpHeaders()).toEqual(["cf-connecting-ip", "x-netgoat-cip"]);
  });
});

describe("normalizeClientIpHeader", () => {
  test("accepts IPv4, IPv6 and IPv4-mapped IPv6", () => {
    expect(normalizeClientIpHeader("203.0.113.5")).toBe("203.0.113.5");
    expect(normalizeClientIpHeader(" 2001:DB8::1 ")).toBe("2001:db8::1");
    expect(normalizeClientIpHeader("::ffff:203.0.113.5")).toBe("203.0.113.5");
  });

  test("rejects junk, control characters and oversized values", () => {
    expect(normalizeClientIpHeader("")).toBeNull();
    expect(normalizeClientIpHeader("unknown")).toBeNull();
    expect(normalizeClientIpHeader("203.0.113.5\r\nX: y")).toBeNull();
    expect(normalizeClientIpHeader("9".repeat(129))).toBeNull();
    expect(normalizeClientIpHeader("::ffff:999.1.1.1")).toBeNull();
  });
});

describe("extractClientIp", () => {
  test("uses only the trusted header and ignores spoofable forwarding headers", () => {
    expect(
      extractClientIp({
        "x-forwarded-for": "198.51.100.1",
        "x-real-ip": "198.51.100.2",
      }),
    ).toBe("unknown");

    expect(
      extractClientIp({
        "x-netgoat-cip": "203.0.113.9",
        "x-forwarded-for": "198.51.100.1",
      }),
    ).toBe("203.0.113.9");
  });

  test("falls back to unknown when the trusted header is not an IP", () => {
    expect(extractClientIp({ "x-netgoat-cip": "attacker-controlled" })).toBe("unknown");
    expect(extractClientIp({ "x-netgoat-cip": "203.0.113.9, 198.51.100.1" })).toBe(
      "203.0.113.9",
    );
  });

  test("supports web Headers instances", () => {
    const headers = new Headers({ "x-netgoat-cip": "2001:db8::5" });
    expect(extractClientIp(headers)).toBe("2001:db8::5");
  });
});

describe("checkRateLimit", () => {
  test("allows up to the limit then rejects until the window resets", () => {
    const first = checkRateLimit("k", { limit: 2, windowMs: 1000, now: 1000 });
    const second = checkRateLimit("k", { limit: 2, windowMs: 1000, now: 1100 });
    const third = checkRateLimit("k", { limit: 2, windowMs: 1000, now: 1200 });
    const nextWindow = checkRateLimit("k", { limit: 2, windowMs: 1000, now: 2001 });

    expect(first.allowed).toBe(true);
    expect(second.allowed).toBe(true);
    expect(third.allowed).toBe(false);
    expect(third.retryAfterSeconds).toBe(1);
    expect(nextWindow.allowed).toBe(true);
  });
});
