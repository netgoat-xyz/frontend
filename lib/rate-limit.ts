import { isIP } from "node:net";

type HeaderSource =
  | { get(name: string): string | null | undefined }
  | Record<string, string | string[] | undefined>;

type RateLimitBucket = {
  count: number;
  resetAt: number;
};

type RateLimitGlobal = typeof globalThis & {
  __NETGOAT_RATE_LIMIT_STORE__?: Map<string, RateLimitBucket>;
};

const MAX_STORED_KEYS = 20_000;

export function getTrustedIpHeaders(): string[] {
  const configured = process.env.TRUSTED_IP_HEADERS;
  const raw = configured && configured.trim() ? configured : "x-netgoat-cip";
  const headers = raw
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter((value) => /^[a-z0-9-]+$/.test(value));

  return headers.length > 0 ? Array.from(new Set(headers)) : ["x-netgoat-cip"];
}

function readHeader(source: HeaderSource, name: string): string | null {
  if (typeof (source as { get?: unknown }).get === "function") {
    const value = (source as { get(name: string): string | null | undefined }).get(name);
    return typeof value === "string" ? value : null;
  }

  for (const [key, value] of Object.entries(source as Record<string, unknown>)) {
    if (key.toLowerCase() !== name) continue;
    if (typeof value === "string") return value;
    if (Array.isArray(value)) {
      const first = value.find((entry) => typeof entry === "string");
      return typeof first === "string" ? first : null;
    }
  }

  return null;
}

/**
 * Normalise a header-supplied address into a stable bucket key. Returns null
 * for non-IP junk so an invalid trusted header cannot create arbitrary buckets
 * or split one client across spellings (for example IPv4-mapped IPv6).
 */
export function normalizeClientIpHeader(raw: string): string | null {
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.length > 128 ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
    return null;
  }

  const lower = trimmed.toLowerCase();
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(lower);
  const mappedIp = mapped?.[1];
  if (mappedIp) {
    const octets = mappedIp.split(".").map((part) => Number(part));
    if (octets.length === 4 && octets.every((part) => part >= 0 && part <= 255)) {
      return mappedIp;
    }
    return null;
  }

  const family = isIP(lower);
  if (family === 4) return lower;
  if (family === 6) return lower;
  return null;
}

/**
 * Extracts a client IP from only the operator-configured trusted headers.
 * Defaults to the edge-set `x-netgoat-cip` header so clients cannot evade rate
 * limits by spoofing X-Forwarded-For. Falls back to "unknown" (a shared bucket)
 * when the trusted header is absent or not a valid IP.
 */
export function extractClientIp(headers: HeaderSource): string {
  for (const headerName of getTrustedIpHeaders()) {
    const value = readHeader(headers, headerName);
    if (!value) continue;
    const candidate = value.split(",")[0]?.trim() || "";
    const normalized = normalizeClientIpHeader(candidate);
    if (normalized) return normalized;
  }

  return "unknown";
}

function getStore(): Map<string, RateLimitBucket> {
  const globalStore = globalThis as RateLimitGlobal;
  if (!globalStore.__NETGOAT_RATE_LIMIT_STORE__) {
    globalStore.__NETGOAT_RATE_LIMIT_STORE__ = new Map();
  }
  return globalStore.__NETGOAT_RATE_LIMIT_STORE__;
}

function cleanupStore(store: Map<string, RateLimitBucket>, now: number) {
  for (const [key, bucket] of store) {
    if (bucket.resetAt <= now) {
      store.delete(key);
    }
  }

  while (store.size > MAX_STORED_KEYS) {
    const oldestKey = store.keys().next().value;
    if (oldestKey === undefined) break;
    store.delete(oldestKey);
  }
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  resetAt: number;
}

export function checkRateLimit(
  key: string,
  options: { limit: number; windowMs: number; now?: number },
): RateLimitResult {
  const now = options.now ?? Date.now();
  const windowMs = Math.max(1, options.windowMs);
  const limit = Math.max(1, options.limit);
  const store = getStore();

  if (store.size > MAX_STORED_KEYS) {
    cleanupStore(store, now);
  }

  let bucket = store.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    store.set(key, bucket);
  }

  bucket.count += 1;
  const allowed = bucket.count <= limit;
  const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));

  return {
    allowed,
    limit,
    remaining: Math.max(0, limit - bucket.count),
    retryAfterSeconds,
    resetAt: bucket.resetAt,
  };
}

export function resetRateLimitStore() {
  getStore().clear();
}
