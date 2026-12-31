import { describe, expect, test } from "bun:test";
import http from "node:http";
import type { AddressInfo } from "node:net";
import {
  createAdmissionGate,
  createGuardedListener,
  createPageCache,
  createTokenBucketLimiter,
  createTrustTable,
  normalizeClientIp,
  pageCacheKey,
  resolveClientIp,
} from "../server-guard.mjs";

function listen(server: http.Server): Promise<number> {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve((server.address() as AddressInfo).port);
    });
  });
}

function close(server: http.Server): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()));
}

describe("normalizeClientIp", () => {
  test("normalizes mapped IPv6 and bracketed addresses", () => {
    expect(normalizeClientIp("::ffff:203.0.113.5")).toBe("203.0.113.5");
    expect(normalizeClientIp("[2001:db8::1]")).toBe("2001:db8::1");
    expect(normalizeClientIp("not-an-ip")).toBe("");
    expect(normalizeClientIp("")).toBe("");
  });
});

describe("trusted proxy resolution", () => {
  test("trusts configured proxies only", () => {
    const trust = createTrustTable(["127.0.0.0/8", "10.0.0.0/8"]);
    expect(trust.isTrusted("127.0.0.1")).toBe(true);
    expect(trust.isTrusted("10.1.2.3")).toBe(true);
    expect(trust.isTrusted("203.0.113.5")).toBe(false);
  });

  test("defaults to loopback only", () => {
    const trust = createTrustTable();
    expect(trust.isTrusted("127.0.0.1")).toBe(true);
    expect(trust.isTrusted("172.17.0.1")).toBe(false);
    expect(trust.isTrusted("10.0.0.1")).toBe(false);
  });

  test("accepts the forwarded client IP only from a trusted hop", () => {
    const trusted = createTrustTable(["10.0.0.0/8"]);
    expect(
      resolveClientIp(
        {
          socket: { remoteAddress: "10.0.0.2" },
          headers: { "x-netgoat-cip": "203.0.113.5" },
        },
        trusted.isTrusted,
      ),
    ).toBe("203.0.113.5");

    expect(
      resolveClientIp(
        {
          socket: { remoteAddress: "203.0.113.5" },
          headers: { "x-netgoat-cip": "198.51.100.9" },
        },
        trusted.isTrusted,
      ),
    ).toBe("203.0.113.5");
  });
});

describe("token bucket and admission gate", () => {
  test("allows the burst then rejects with retry-after", () => {
    const limiter = createTokenBucketLimiter({ maxPerMinute: 60, burst: 2 });
    expect(limiter.take("ip", 1000).allowed).toBe(true);
    expect(limiter.take("ip", 1000).allowed).toBe(true);
    const denied = limiter.take("ip", 1000);
    expect(denied.allowed).toBe(false);
    expect(denied.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(limiter.take("ip", 2000).allowed).toBe(true);
  });

  test("rejects excess in-flight work and releases slots", () => {
    const gate = createAdmissionGate(2);
    const first = gate.enter();
    const second = gate.enter();
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(gate.enter()).toBeNull();
    first?.();
    first?.(); // idempotent
    expect(gate.active).toBe(1);
    const third = gate.enter();
    expect(third).not.toBeNull();
    second?.();
    third?.();
    expect(gate.active).toBe(0);
  });
});

describe("page cache", () => {
  test("expires entries and evicts least recently used", () => {
    let now = 0;
    const cache = createPageCache({ ttlMs: 100, maxEntries: 2, now: () => now });
    const entry = { body: Buffer.from("ok"), contentType: "text/html" };
    cache.set("a", entry);
    cache.set("b", entry);
    expect(cache.get("a")).not.toBeNull();
    cache.set("c", entry); // evicts b (a was refreshed)
    expect(cache.get("b")).toBeNull();
    expect(cache.get("c")).not.toBeNull();
    now = 101;
    expect(cache.get("a")).toBeNull();
  });

  test("only caches anonymous public HTML GETs", () => {
    const paths = ["/"];
    expect(pageCacheKey({ method: "GET", url: "/", headers: {} }, paths)).toBeTruthy();
    expect(
      pageCacheKey(
        { method: "GET", url: "/", headers: { cookie: "NEXT_THEME=dark" } },
        paths,
      ),
    ).toBeNull();
    expect(
      pageCacheKey(
        { method: "GET", url: "/", headers: { cookie: "better-auth.session_token=x" } },
        paths,
      ),
    ).toBeNull();
    expect(pageCacheKey({ method: "POST", url: "/", headers: {} }, paths)).toBeNull();
    expect(
      pageCacheKey({ method: "GET", url: "/", headers: { rsc: "1" } }, paths),
    ).toBeNull();
    expect(
      pageCacheKey({ method: "GET", url: "/", headers: { accept: "application/json" } }, paths),
    ).toBeNull();
    expect(pageCacheKey({ method: "GET", url: "/blog", headers: {} }, paths)).toBeNull();
  });

  test("serves a cached anonymous home page and skips authenticated requests", async () => {
    let hits = 0;
    const guarded = createGuardedListener(
      (req: http.IncomingMessage, res: http.ServerResponse) => {
        hits += 1;
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(`<html>${hits}</html>`);
      },
      {
        trustedProxies: ["127.0.0.0/8"],
        ratePerMinute: 60_000,
        burst: 100,
        maxInflight: 4,
      },
    );
    const server = http.createServer(guarded);
    const port = await listen(server);

    const first = await fetch(`http://127.0.0.1:${port}/`);
    expect(first.headers.get("x-netgoat-cache")).toBeNull();
    expect(await first.text()).toBe("<html>1</html>");

    const second = await fetch(`http://127.0.0.1:${port}/`);
    expect(second.headers.get("x-netgoat-cache")).toBe("HIT");
    expect(await second.text()).toBe("<html>1</html>");
    expect(hits).toBe(1);

    const authenticated = await fetch(`http://127.0.0.1:${port}/`, {
      headers: { cookie: "better-auth.session_token=abc" },
    });
    expect(authenticated.headers.get("x-netgoat-cache")).toBeNull();
    expect(await authenticated.text()).toBe("<html>2</html>");
    await close(server);
  });
});

describe("guarded listener", () => {
  test("stamps the socket address when the peer is not trusted", async () => {
    const observed: string[] = [];
    const guarded = createGuardedListener(
      (req: http.IncomingMessage, res: http.ServerResponse) => {
        observed.push(String(req.headers["x-netgoat-cip"] ?? ""));
        res.end("ok");
      },
      { trustedProxies: [], ratePerMinute: 60_000, burst: 100, maxInflight: 4 },
    );
    const server = http.createServer(guarded);
    const port = await listen(server);
    const response = await fetch(`http://127.0.0.1:${port}/`, {
      headers: { "x-netgoat-cip": "203.0.113.99" },
    });
    expect(response.status).toBe(200);
    expect(observed[0]).toBe("127.0.0.1");
    await close(server);
  });

  test("honours the forwarded header from a trusted peer", async () => {
    const observed: string[] = [];
    const guarded = createGuardedListener(
      (req: http.IncomingMessage, res: http.ServerResponse) => {
        observed.push(String(req.headers["x-netgoat-cip"] ?? ""));
        res.end("ok");
      },
      { trustedProxies: ["127.0.0.0/8"], ratePerMinute: 60_000, burst: 100, maxInflight: 4 },
    );
    const server = http.createServer(guarded);
    const port = await listen(server);
    await fetch(`http://127.0.0.1:${port}/`, {
      headers: { "x-netgoat-cip": "203.0.113.42" },
    });
    expect(observed[0]).toBe("203.0.113.42");
    await close(server);
  });

  test("rate limits, sheds load and keeps health checks open", async () => {
    const guarded = createGuardedListener(
      (_req: http.IncomingMessage, res: http.ServerResponse) => {
        res.end("ok");
      },
      { trustedProxies: ["127.0.0.0/8"], ratePerMinute: 60, burst: 1, maxInflight: 1 },
    );
    const server = http.createServer(guarded);
    const port = await listen(server);

    const first = await fetch(`http://127.0.0.1:${port}/`, {
      headers: { "x-netgoat-cip": "203.0.113.7" },
    });
    expect(first.status).toBe(200);

    const limited = await fetch(`http://127.0.0.1:${port}/`, {
      headers: { "x-netgoat-cip": "203.0.113.7" },
    });
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();

    // Health check is exempt even from the same exhausted bucket.
    const health = await fetch(`http://127.0.0.1:${port}/api/health`, {
      headers: { "x-netgoat-cip": "203.0.113.7" },
    });
    expect(health.status).toBe(200);
    await close(server);
  });
});
