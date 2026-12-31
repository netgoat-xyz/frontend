import type { Metadata } from "next";

/**
 * Shared SEO constants and metadata builders.
 *
 * Kept independent of `lib/env.ts` so metadata routes (`robots.ts`,
 * `sitemap.ts`, `manifest.ts`) and static pages can render during `next build`
 * without requiring the runtime database/auth secrets.
 */
export const SITE_NAME = "NetGoat";
export const SITE_URL_FALLBACK = "http://localhost:3002";

export const SITE_TITLE =
  "NetGoat — reverse proxy, DNS, TLS and WAF in one panel you own";
export const SITE_DESCRIPTION =
  "A self-hosted edge panel: reverse proxy routes, DNS records, automatic TLS, a readable WAF and live traffic analytics. Run it on your own hardware.";

export const SITE_KEYWORDS = [
  "NetGoat",
  "reverse proxy",
  "self-hosted",
  "DNS management",
  "automatic TLS",
  "SSL certificates",
  "WAF",
  "web application firewall",
  "traffic analytics",
];

export const GITHUB_URL = "https://github.com/netgoat-xyz/netgoat";
export const DISCORD_URL = "https://discord.gg/3aJ7MdJsZV";
export const LICENSE_URL = "https://www.gnu.org/licenses/agpl-3.0.html";

export const OG_IMAGE = {
  url: "/og.jpg",
  type: "image/jpeg",
  width: 1200,
  height: 630,
  alt: "NetGoat — calm networking with the internet",
} as const;

export const APPLE_ICON = {
  url: "/apple-icon.png",
  width: 180,
  height: 180,
} as const;

/**
 * Canonical public origin of this deployment. Falls back to the local dev
 * port when `NEXT_PUBLIC_SITE_URL` / `BETTER_AUTH_URL` are not set so builds
 * never fail on missing deployment configuration.
 */
export function siteUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL ??
    process.env.BETTER_AUTH_URL ??
    SITE_URL_FALLBACK;

  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return SITE_URL_FALLBACK;
    }
    const basePath = url.pathname.replace(/\/+$/, "");
    return `${url.origin}${basePath}`;
  } catch {
    return SITE_URL_FALLBACK;
  }
}

/** Join a root-relative path onto the canonical public origin. */
export function absoluteUrl(path = "/"): string {
  const base = siteUrl();
  if (!path || path === "/") return `${base}/`;
  return `${base}/${path.replace(/^\/+/, "")}`;
}

type PageMetadataOptions = {
  title: string;
  description: string;
  path: `/${string}`;
  /** Use the title verbatim instead of applying the root title template. */
  absoluteTitle?: boolean;
  type?: "website" | "article";
  noindex?: boolean;
};

/**
 * Builds a complete metadata object for a page. Next.js shallow-merges nested
 * fields like `openGraph` and `twitter`, so every public page supplies the
 * full social card rather than inheriting a partial object from the root.
 */
export function pageMetadata({
  title,
  description,
  path,
  absoluteTitle = false,
  type = "website",
  noindex = false,
}: PageMetadataOptions): Metadata {
  const canonical = absoluteUrl(path);
  const socialTitle = absoluteTitle ? title : `${title} | ${SITE_NAME}`;
  const image = {
    url: OG_IMAGE.url,
    type: OG_IMAGE.type,
    width: OG_IMAGE.width,
    height: OG_IMAGE.height,
    alt: OG_IMAGE.alt,
  };

  const base = {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    openGraph: {
      type,
      url: canonical,
      siteName: SITE_NAME,
      locale: "en_US",
      title: socialTitle,
      description,
      images: [image],
    },
    twitter: {
      card: "summary_large_image" as const,
      title: socialTitle,
      description,
      images: [image],
    },
  };

  if (noindex) {
    return { ...base, robots: { index: false, follow: false } };
  }

  return { ...base, alternates: { canonical } };
}

/** Escape a JSON-LD payload before embedding it in a `<script>` tag. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
