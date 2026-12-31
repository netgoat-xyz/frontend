import path from "node:path";
import type { NextConfig } from "next";

// frontend-v2 can run either inside the NetGoat monorepo (bun workspaces, with
// node_modules hoisted to the repository root) or as a standalone checkout of
// netgoat-xyz/frontend. Next.js cannot infer a workspace root outside the app
// directory, so it is only overridden when explicitly requested.
const workspaceRoot = process.env.NEXT_TURBOPACK_ROOT
  ? path.resolve(process.env.NEXT_TURBOPACK_ROOT)
  : process.cwd();

const nextConfig: NextConfig = {
  // Emits .next/standalone for the container image in ./Dockerfile.
  output: "standalone",
  // The local WAFL package publishes TypeScript source as its entry point.
  transpilePackages: ["@netgoat/wafl"],
  turbopack: {
    root: workspaceRoot,
  },
  experimental: {
    // Enables forbidden()/unauthorized() route interrupts for auth gates.
    authInterrupts: true,
    // The largest legitimate upload is a 2 MB image plus multipart overhead.
    // Keep the proxy/route body cap close to that instead of Next's 10 MB
    // default so unauthenticated bodies cannot buffer more than necessary.
    proxyClientMaxBodySize: 6 * 1024 * 1024,
    serverActions: {
      bodySizeLimit: "6mb",
    },
  },
  async headers() {
    // Belt-and-braces alongside the page-level `robots` metadata: these
    // surfaces are private or session-scoped and must never be indexed.
    const noindex = [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];
    return [
      { source: "/api/:path*", headers: noindex },
      { source: "/auth/:path*", headers: noindex },
      { source: "/dashboard/:path*", headers: noindex },
      { source: "/dashboard", headers: noindex },
      { source: "/account/:path*", headers: noindex },
      { source: "/admin/:path*", headers: noindex },
      { source: "/banned", headers: noindex },
      { source: "/logout", headers: noindex },
    ];
  },
};

export default nextConfig;
