import { afterEach, describe, expect, test } from "bun:test";

import { absoluteUrl, pageMetadata, serializeJsonLd, siteUrl } from "./seo";

const originalSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
const originalAuthUrl = process.env.BETTER_AUTH_URL;

afterEach(() => {
  if (originalSiteUrl === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
  else process.env.NEXT_PUBLIC_SITE_URL = originalSiteUrl;
  if (originalAuthUrl === undefined) delete process.env.BETTER_AUTH_URL;
  else process.env.BETTER_AUTH_URL = originalAuthUrl;
});

describe("seo URLs", () => {
  test("normalises the canonical origin and base path", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://netgoat.xyz/panel/";
    expect(siteUrl()).toBe("https://netgoat.xyz/panel");
    expect(absoluteUrl("/")).toBe("https://netgoat.xyz/panel/");
    expect(absoluteUrl("/privacy")).toBe("https://netgoat.xyz/panel/privacy");
  });

  test("falls back to BETTER_AUTH_URL then localhost", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    delete process.env.BETTER_AUTH_URL;
    expect(siteUrl()).toBe("http://localhost:3002");

    process.env.BETTER_AUTH_URL = "https://panel.example.com";
    expect(siteUrl()).toBe("https://panel.example.com");
  });

  test("ignores non-http origins", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "data:text/plain,oops";
    expect(siteUrl()).toBe("http://localhost:3002");
  });
});

describe("pageMetadata", () => {
  test("builds complete canonical and social metadata", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://netgoat.xyz";
    const metadata = pageMetadata({
      title: "Privacy Policy",
      description: "How data is handled.",
      path: "/privacy",
    });

    expect(metadata.title).toBe("Privacy Policy");
    expect(metadata.alternates).toEqual({
      canonical: "https://netgoat.xyz/privacy",
    });
    expect(metadata.robots).toBeUndefined();
    expect(metadata.openGraph).toMatchObject({
      url: "https://netgoat.xyz/privacy",
      title: "Privacy Policy | NetGoat",
      images: [
        {
          url: "/og.jpg",
          width: 1200,
          height: 630,
        },
      ],
    });
    expect(metadata.twitter).toMatchObject({
      card: "summary_large_image",
      title: "Privacy Policy | NetGoat",
    });
  });

  test("marks noindex pages and drops canonical", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://netgoat.xyz";
    const metadata = pageMetadata({
      title: "Sign in",
      description: "Sign in.",
      path: "/auth/login",
      noindex: true,
    });

    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(metadata.alternates).toBeUndefined();
  });
});

describe("serializeJsonLd", () => {
  test("escapes script-closing sequences", () => {
    const serialized = serializeJsonLd({ name: "</script><script>alert(1)</script>" });
    expect(serialized).not.toContain("</script>");
    expect(serialized).toContain("\\u003c/script>");
  });
});
