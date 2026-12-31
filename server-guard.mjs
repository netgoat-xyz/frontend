// Request-boundary guard for the standalone NetGoat panel.
//
// It runs before Next.js handles a request and provides four things the
// upstream image cannot do safely on its own:
//
// 1. A non-spoofable client address header (`x-netgoat-cip`). Better Auth and
//    the API rate limiters trust that header, so without this an attacker can
//    either omit it (disabling auth rate limiting entirely) or rotate fake
//    values per request. The header is only honoured when the direct socket
//    peer is a configured proxy; otherwise it is overwritten from the socket.
// 2. Bounded admission control. Next.js SSR is CPU-heavy; without a cap a
//    burst of a few hundred concurrent requests queues for seconds and pins
//    memory. Excess requests are rejected immediately with Retry-After.
// 3. A small anonymous response cache for the public home page so a flood of
//    cookie-less page loads does not re-run React SSR for every request.
// 4. Defensive HTTP server timeouts that stop slow header/body clients.
import http from "node:http";
import { BlockList, isIP } from "node:net";

// Only loopback is trusted by default. Operators whose edge proxy runs on a
// separate host/network must list that address range explicitly (Compose pins
// the internal bridge subnet and sets PANEL_TRUSTED_PROXY_CIDRS).
const DEFAULT_TRUSTED_PROXY_CIDRS = ["127.0.0.0/8", "::1/128"];

const HEALTH_PATH = "/api/health";
const CLIENT_IP_HEADER = "x-netgoat-cip";
const MAX_TRACKED_CLIENTS = 20_000;
const DEFAULT_CACHEABLE_PATHS = ["/"];
const DEFAULT_PAGE_CACHE_TTL_MS = 30_000;
const DEFAULT_PAGE_CACHE_MAX_BYTES = 1024 * 1024;
const DEFAULT_PAGE_CACHE_MAX_ENTRIES = 32;

/** Trim and canonicalise an address; returns "" when it is not an IP literal. */
export function normalizeClientIp(raw) {
  if (typeof raw !== "string") return "";
  let value = raw.trim().toLowerCase();
  if (!value) return "";
  if (value.startsWith("[") && value.endsWith("]")) {
    value = value.slice(1, -1);
  }
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(value);
  if (mapped && isIP(mapped[1]) === 4) return mapped[1];
  return isIP(value) ? value : "";
}

/** Build a trusted-proxy matcher from a comma-separated list of IPs/CIDRs. */
export function createTrustTable(rawList = DEFAULT_TRUSTED_PROXY_CIDRS) {
  const list = new BlockList();
  const entries = Array.isArray(rawList)
    ? rawList
    : String(rawList || "")
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean);

  for (const entry of entries) {
    const [address, prefixRaw] = entry.split("/");
    const normalized = normalizeClientIp(address);
    if (!normalized) continue;
    const family = isIP(normalized);
    const maxPrefix = family === 4 ? 32 : 128;
    const prefix = prefixRaw === undefined ? maxPrefix : Number(prefixRaw);
    if (!Number.isInteger(prefix) || prefix < 0 || prefix > maxPrefix) continue;
    if (family === 4) {
      list.addSubnet(normalized, prefix, "ipv4");
    } else {
      list.addSubnet(normalized, prefix, "ipv6");
    }
  }

  return {
    isTrusted(ip) {
      const normalized = normalizeClientIp(ip);
      if (!normalized) return false;
      const family = isIP(normalized);
      return list.check(normalized, family === 4 ? "ipv4" : "ipv6");
    },
  };
}

/**
 * Resolve the client address for a request. A forwarded value is accepted
 * only from a trusted proxy hop and only when it is a valid IP literal.
 */
export function resolveClientIp(req, isTrustedProxy) {
  const socketIp = normalizeClientIp(req?.socket?.remoteAddress || "");
  const forwardedRaw = req?.headers?.[CLIENT_IP_HEADER];
  const forwarded = Array.isArray(forwardedRaw) ? forwardedRaw[0] : forwardedRaw;
  if (socketIp && isTrustedProxy(socketIp)) {
    const candidate = normalizeClientIp(String(forwarded ?? "").split(",")[0] || "");
    if (candidate) return candidate;
  }
  return socketIp || "unknown";
}

/** Token bucket keyed by client address with bounded memory. */
export function createTokenBucketLimiter(options = {}) {
  const maxPerMinute = Math.max(1, Math.trunc(options.maxPerMinute ?? 600));
  const burst = Math.max(1, Math.trunc(options.burst ?? 120));
  const ratePerMs = maxPerMinute / 60_000;
  const buckets = new Map();

  return {
    take(key, now = Date.now()) {
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { tokens: burst, last: now };
      } else {
        buckets.delete(key);
        const elapsed = Math.max(0, now - bucket.last);
        bucket.tokens = Math.min(burst, bucket.tokens + elapsed * ratePerMs);
        bucket.last = now;
      }
      buckets.set(key, bucket);

      if (buckets.size > MAX_TRACKED_CLIENTS) {
        const oldest = buckets.keys().next().value;
        if (oldest !== undefined) buckets.delete(oldest);
      }

      if (bucket.tokens >= 1) {
        bucket.tokens -= 1;
        return { allowed: true, retryAfterSeconds: 0 };
      }
      const missing = 1 - bucket.tokens;
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil(missing / ratePerMs / 1000)),
      };
    },
  };
}

/** Concurrency gate that rejects immediately rather than queueing work. */
export function createAdmissionGate(maxInflight) {
  const limit = Math.max(1, Math.trunc(maxInflight));
  let active = 0;
  return {
    get active() {
      return active;
    },
    enter() {
      if (active >= limit) return null;
      active += 1;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        active = Math.max(0, active - 1);
      };
    },
  };
}

/** Bounded in-memory cache for anonymous public HTML responses. */
export function createPageCache(options = {}) {
  const ttlMs = Math.max(1, Math.trunc(options.ttlMs ?? DEFAULT_PAGE_CACHE_TTL_MS));
  const maxBytes = Math.max(1, Math.trunc(options.maxBytes ?? DEFAULT_PAGE_CACHE_MAX_BYTES));
  const maxEntries = Math.max(1, Math.trunc(options.maxEntries ?? DEFAULT_PAGE_CACHE_MAX_ENTRIES));
  const now = options.now ?? Date.now;
  const entries = new Map();

  function prune(nowMs) {
    for (const [key, entry] of entries) {
      if (entry.expiresAt <= nowMs) entries.delete(key);
    }
  }

  return {
    get(key) {
      const nowMs = now();
      const entry = entries.get(key);
      if (!entry) return null;
      if (entry.expiresAt <= nowMs) {
        entries.delete(key);
        return null;
      }
      // Refresh recency (LRU eviction below).
      entries.delete(key);
      entries.set(key, entry);
      return entry;
    },
    set(key, entry) {
      if (!entry || entry.body.length > maxBytes) return;
      const nowMs = now();
      prune(nowMs);
      entries.delete(key);
      entries.set(key, { ...entry, expiresAt: nowMs + ttlMs });
      while (entries.size > maxEntries) {
        const oldest = entries.keys().next().value;
        if (oldest === undefined) break;
        entries.delete(oldest);
      }
    },
    get size() {
      return entries.size;
    },
  };
}

function parsePositiveInt(raw, fallback) {
  const value = Number.parseInt(String(raw ?? ""), 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function parseTrustedList(raw) {
  if (raw === undefined || raw === null) return DEFAULT_TRUSTED_PROXY_CIDRS;
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed === "none" || trimmed === "-") return [];
  return trimmed;
}

function parseCacheablePaths(raw) {
  if (raw === undefined || raw === null || !String(raw).trim()) {
    return DEFAULT_CACHEABLE_PATHS;
  }
  const paths = String(raw)
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.startsWith("/") && !entry.includes("?"));
  return paths.length > 0 ? paths : DEFAULT_CACHEABLE_PATHS;
}

function requestPath(req) {
  const url = typeof req?.url === "string" ? req.url : "/";
  const queryIndex = url.indexOf("?");
  return queryIndex === -1 ? url : url.slice(0, queryIndex);
}

function sendPlain(res, status, message, headers = {}) {
  if (res.headersSent || res.writableEnded) {
    res.end?.();
    return;
  }
  res.writeHead(status, {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "no-store",
    ...headers,
  });
  res.end(message);
}

/**
 * Compute a cache key for anonymous public HTML requests, or null when the
 * request must bypass the cache (authenticated, RSC/prefetch, non-HTML, etc.).
 */
export function pageCacheKey(req, cacheablePaths = DEFAULT_CACHEABLE_PATHS) {
  if (!req || req.method !== "GET") return null;
  const path = requestPath(req);
  if (!cacheablePaths.includes(path)) return null;
  const headers = req.headers || {};
  if (
    headers.rsc !== undefined ||
    headers["next-router-prefetch"] !== undefined ||
    headers["next-router-state-tree"] !== undefined ||
    headers["next-action"] !== undefined
  ) {
    return null;
  }
  const accept = String(headers.accept ?? "");
  if (accept && !accept.includes("text/html") && !accept.includes("*/*")) {
    return null;
  }
  // Any cookie means a potentially personalised request (session, theme,
  // locale); bypass the anonymous cache entirely rather than trying to
  // enumerate every cookie name and lets no attacker-controlled cookie split
  // the cache keyspace.
  if (headers.cookie !== undefined && String(headers.cookie).trim()) {
    return null;
  }
  const host = String(headers.host ?? "").slice(0, 128).toLowerCase();
  const encoding = String(headers["accept-encoding"] ?? "")
    .trim()
    .toLowerCase()
    .slice(0, 64);
  return `${host}|${encoding}|${path}`;
}

function captureForCache(res, entryKey, cache, maxBytes) {
  const chunks = [];
  let total = 0;
  let tooBig = false;

  const append = (chunk) => {
    if (chunk === undefined || chunk === null || tooBig) return;
    let buffer;
    if (Buffer.isBuffer(chunk)) {
      buffer = chunk;
    } else if (chunk instanceof Uint8Array) {
      buffer = Buffer.from(chunk);
    } else if (typeof chunk === "string") {
      buffer = Buffer.from(chunk);
    } else {
      tooBig = true;
      return;
    }
    if (total + buffer.length > maxBytes) {
      tooBig = true;
      return;
    }
    chunks.push(buffer);
    total += buffer.length;
  };

  const originalWrite = res.write;
  const originalEnd = res.end;
  res.write = function write(...args) {
    append(args[0]);
    return originalWrite.apply(this, args);
  };
  res.end = function end(...args) {
    if (typeof args[0] !== "function") append(args[0]);
    return originalEnd.apply(this, args);
  };

  res.once("finish", () => {
    if (tooBig || res.statusCode !== 200) return;
    const contentType = String(res.getHeader("content-type") ?? "");
    if (!contentType.toLowerCase().startsWith("text/html")) return;
    if (res.getHeader("set-cookie")) return;
    const contentEncoding = res.getHeader("content-encoding");
    cache.set(entryKey, {
      body: Buffer.concat(chunks),
      contentType,
      contentEncoding:
        typeof contentEncoding === "string" ? contentEncoding : undefined,
      contentLanguage:
        typeof res.getHeader("content-language") === "string"
          ? String(res.getHeader("content-language"))
          : undefined,
    });
  });
}

function sendCached(res, entry) {
  if (res.headersSent || res.writableEnded) return;
  const headers = {
    "content-type": entry.contentType,
    "content-length": String(entry.body.length),
    "cache-control": "private, no-store",
    "x-netgoat-cache": "HIT",
  };
  if (entry.contentEncoding) headers["content-encoding"] = entry.contentEncoding;
  if (entry.contentLanguage) headers["content-language"] = entry.contentLanguage;
  res.writeHead(200, headers);
  res.end(entry.body);
}

/**
 * Wrap a request listener with the client-IP stamp and admission controls.
 * Exported for tests; installServerGuard wires it into http.createServer.
 */
export function createGuardedListener(listener, options = {}) {
  const trust = createTrustTable(
    options.trustedProxies ??
      parseTrustedList(process.env.PANEL_TRUSTED_PROXY_CIDRS),
  );
  const now = options.now ?? (() => Date.now());
  const limiter = createTokenBucketLimiter({
    maxPerMinute:
      options.ratePerMinute ??
      parsePositiveInt(process.env.PANEL_RATE_LIMIT_PER_MINUTE, 600),
    burst:
      options.burst ??
      parsePositiveInt(process.env.PANEL_RATE_LIMIT_BURST, 120),
  });
  const gate = createAdmissionGate(
    options.maxInflight ??
      parsePositiveInt(process.env.PANEL_MAX_INFLIGHT, 64),
  );
  const cacheablePaths =
    options.cacheablePaths ??
    parseCacheablePaths(process.env.PANEL_CACHEABLE_PATHS);
  const cacheMaxBytes =
    options.pageCacheMaxBytes ??
    parsePositiveInt(
      process.env.PANEL_PAGE_CACHE_MAX_BYTES,
      DEFAULT_PAGE_CACHE_MAX_BYTES,
    );
  const cache =
    options.pageCache === false
      ? null
      : createPageCache({
          ttlMs:
            options.pageCacheTtlMs ??
            parsePositiveInt(process.env.PANEL_PAGE_CACHE_TTL_SECONDS, 30) *
              1000,
          maxBytes: cacheMaxBytes,
          now,
        });

  return function guardedListener(req, res) {
    if (req?.headers) {
      req.headers[CLIENT_IP_HEADER] = resolveClientIp(req, trust.isTrusted);
    }

    const path = requestPath(req);
    if (req?.method === "GET" && path === HEALTH_PATH) {
      return listener.call(this, req, res);
    }

    const clientIp = req?.headers?.[CLIENT_IP_HEADER] || "unknown";
    const limit = limiter.take(clientIp, now());
    if (!limit.allowed) {
      if (res?.setHeader) res.setHeader("retry-after", String(limit.retryAfterSeconds));
      sendPlain(res, 429, "Too Many Requests", {
        "retry-after": String(limit.retryAfterSeconds),
      });
      return;
    }

    const cacheKey = cache ? pageCacheKey(req, cacheablePaths) : null;
    if (cacheKey) {
      const hit = cache.get(cacheKey);
      if (hit) {
        sendCached(res, hit);
        return;
      }
    }

    const release = gate.enter();
    if (!release) {
      sendPlain(res, 503, "Service Unavailable", { "retry-after": "1" });
      return;
    }

    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      release();
    };
    res?.once?.("finish", done);
    res?.once?.("close", done);

    if (cacheKey && cache && res) {
      captureForCache(res, cacheKey, cache, cacheMaxBytes);
    }

    try {
      return listener.call(this, req, res);
    } catch (error) {
      done();
      throw error;
    }
  };
}

function configureServer(server) {
  try {
    server.headersTimeout = 20_000;
    server.requestTimeout = 30_000;
    server.keepAliveTimeout = 65_000;
    server.maxHeadersCount = 100;
  } catch {
    // Best effort on unexpected server implementations.
  }
}

/**
 * Monkeypatch http.createServer so Next's generated standalone server gets
 * the guard without a custom Next server (which conflicts with `output:
 * standalone`).
 */
export function installServerGuard() {
  if (http.createServer.__netgoatGuarded) return;

  const originalCreateServer = http.createServer;
  const guardedCreateServer = function (...args) {
    const listenerIndex = args.findIndex((arg) => typeof arg === "function");
    if (listenerIndex >= 0) {
      args[listenerIndex] = createGuardedListener(args[listenerIndex]);
    }
    const server = originalCreateServer.apply(this, args);
    configureServer(server);
    return server;
  };
  guardedCreateServer.__netgoatGuarded = true;
  http.createServer = guardedCreateServer;
}
