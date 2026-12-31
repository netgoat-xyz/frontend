import Link from "next/link";

import { SiteFooter } from "@/components/marketing/site-footer";
import { SiteHeader } from "@/components/marketing/site-header";

/**
 * Shared chrome for the public legal pages (privacy, terms). Keeps the
 * marketing header/footer and typography consistent with the landing page.
 */
export function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: React.ReactNode;
}) {
  return (
    <div data-marketing className="relative min-h-svh">
      <div
        data-marketing-top
        aria-hidden
        className="absolute inset-x-0 top-0 h-px"
      />
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl px-5 py-16 md:px-6 md:py-24">
        <p className="font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
          Legal
        </p>
        <h1 className="mt-3 text-balance font-heading text-[clamp(2rem,4.5vw,2.75rem)] font-semibold leading-[1.08] tracking-[-0.03em]">
          {title}
        </h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Last updated {updated}
        </p>
        <div className="mt-10 flex flex-col gap-8 text-[15px] leading-[1.7] text-foreground/90">
          {children}
        </div>
        <p className="mt-12 border-t pt-6 text-sm text-muted-foreground">
          <Link
            href="/"
            className="underline underline-offset-4 transition-colors hover:text-foreground"
          >
            Back to home
          </Link>
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}

export function LegalSection({
  heading,
  children,
}: {
  heading: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-heading text-lg font-semibold tracking-tight">
        {heading}
      </h2>
      {children}
    </section>
  );
}
