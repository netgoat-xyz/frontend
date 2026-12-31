import type { Metadata } from "next";

import { CtaBand } from "@/components/marketing/cta-band";
import { FeatureGrid } from "@/components/marketing/feature-grid";
import { Hero } from "@/components/marketing/hero";
import { HowItWorks } from "@/components/marketing/how-it-works";
import { IntegrationWall } from "@/components/marketing/integration-wall";
import { SelfHost } from "@/components/marketing/self-host";
import { SiteFooter } from "@/components/marketing/site-footer";
import { SiteHeader } from "@/components/marketing/site-header";
import {
  absoluteUrl,
  DISCORD_URL,
  GITHUB_URL,
  LICENSE_URL,
  OG_IMAGE,
  pageMetadata,
  serializeJsonLd,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_TITLE,
  siteUrl,
} from "@/lib/seo";

const TITLE = SITE_TITLE;
const DESCRIPTION = SITE_DESCRIPTION;

export const metadata: Metadata = pageMetadata({
  title: TITLE,
  description: DESCRIPTION,
  path: "/",
  absoluteTitle: true,
});

const SITE_ORIGIN = siteUrl();
const ORGANIZATION_ID = `${SITE_ORIGIN}/#organization`;
const WEBSITE_ID = `${SITE_ORIGIN}/#website`;
const SOFTWARE_ID = `${SITE_ORIGIN}/#software`;

const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": ORGANIZATION_ID,
      name: SITE_NAME,
      url: absoluteUrl("/"),
      logo: {
        "@type": "ImageObject",
        url: absoluteUrl("/icons/icon-512.png"),
        width: 512,
        height: 512,
      },
      sameAs: [GITHUB_URL, DISCORD_URL],
    },
    {
      "@type": "WebSite",
      "@id": WEBSITE_ID,
      url: absoluteUrl("/"),
      name: SITE_NAME,
      description: DESCRIPTION,
      inLanguage: "en",
      publisher: { "@id": ORGANIZATION_ID },
    },
    {
      "@type": "SoftwareApplication",
      "@id": SOFTWARE_ID,
      name: SITE_NAME,
      applicationCategory: "DeveloperApplication",
      operatingSystem: "Linux, macOS, Windows",
      description: DESCRIPTION,
      url: absoluteUrl("/"),
      image: absoluteUrl(OG_IMAGE.url),
      license: LICENSE_URL,
      isAccessibleForFree: true,
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD",
        url: absoluteUrl("/"),
      },
      featureList: [
        "Reverse proxy routes",
        "DNS record management",
        "Automatic TLS certificates",
        "Web application firewall (WAF)",
        "Live traffic analytics",
        "Team-scoped access control",
      ],
      publisher: { "@id": ORGANIZATION_ID },
      sameAs: [GITHUB_URL],
    },
  ],
};

export default function LandingPage() {
  return (
    <div data-marketing className="relative min-h-svh">
      <div
        data-marketing-top
        aria-hidden
        className="absolute inset-x-0 top-0 h-px"
      />
      <SiteHeader />
      <main>
        <Hero />
        <FeatureGrid />
        <HowItWorks />
        <SelfHost />
        <IntegrationWall />
        <CtaBand />
      </main>
      <SiteFooter />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(STRUCTURED_DATA) }}
      />
    </div>
  );
}
