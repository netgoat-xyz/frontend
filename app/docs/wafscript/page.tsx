import type { Metadata } from "next";
import Link from "next/link";

import { SiteFooter } from "@/components/marketing/site-footer";
import { SiteHeader } from "@/components/marketing/site-header";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "WAF rules (WAFL)",
  description:
    "Write WAFL 1.0 WAF rules, understand request fields and operators, and learn how the edge agent evaluates policies.",
  path: "/docs/wafscript",
  type: "article",
});

const examples = [
  'request.path starts_with "/admin"',
  'request.method == "POST" and request.path starts_with "/api"',
  'request.query["q"] matches "(?i)union\\s+select"',
].join("\n");

function Section({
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

export default function WafScriptDocsPage() {
  return (
    <div data-marketing className="relative min-h-svh">
      <div data-marketing-top aria-hidden className="absolute inset-x-0 top-0 h-px" />
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl px-5 py-16 md:px-6 md:py-24">
        <p className="font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
          Documentation
        </p>
        <h1 className="mt-3 text-balance font-heading text-[clamp(2rem,4.5vw,2.75rem)] font-semibold leading-[1.08] tracking-[-0.03em]">
          WAF rules (WAFL)
        </h1>
        <div className="mt-10 flex flex-col gap-8 text-[15px] leading-[1.7] text-foreground/90">
          <p>
            NetGoat WAF rules use <strong>WAFL 1.0</strong> (Web Application
            Firewall Language), a declarative, three-valued policy language
            evaluated natively by the Go edge agent. The full language reference
            and schema live in <code>vendor/wafl/README.md</code> and{" "}
            <code>vendor/wafl/schema/</code>.
          </p>

          <Section heading="Write a rule">
            <p>
              In the UI provide a boolean WAFL expression, an action (BLOCK,
              LOG, ALLOW, or CHALLENGE), and an optional priority. The stream
              server validates the expression and publishes the original WAFL
              unchanged to the agent, which compiles the active rules into a
              policy on load and reload.
            </p>
            <pre className="overflow-x-auto rounded-lg border bg-muted/50 p-4 font-mono text-sm leading-[1.6]">
              <code>{examples}</code>
            </pre>
          </Section>

          <Section heading="Request fields">
            <ul className="flex list-disc flex-col gap-1.5 pl-5 marker:text-muted-foreground">
              <li>
                <code>request.method</code>, <code>request.path</code>,{" "}
                <code>request.host</code>, <code>request.scheme</code>
              </li>
              <li>
                <code>request.query[&quot;name&quot;]</code>,{" "}
                <code>request.headers[&quot;Name&quot;]</code>
              </li>
              <li>
                <code>request.body</code> (inspected on demand, capped at 256
                KiB), <code>request.size</code>
              </li>
              <li>
                <code>client.ip</code>, <code>tls.version</code>,{" "}
                <code>request.id</code>, <code>request.timestamp</code>
              </li>
            </ul>
          </Section>

          <Section heading="Operators">
            <ul className="flex list-disc flex-col gap-1.5 pl-5 marker:text-muted-foreground">
              <li>
                Logical: <code>and</code>, <code>or</code>, <code>not</code>{" "}
                (three-valued: only <code>true</code> matches a rule)
              </li>
              <li>
                Comparison: <code>==</code>, <code>!=</code>, <code>&lt;</code>,{" "}
                <code>&lt;=</code>, <code>&gt;</code>, <code>&gt;=</code>
              </li>
              <li>
                String: <code>contains</code>, <code>starts_with</code>,{" "}
                <code>ends_with</code>, <code>matches</code>
              </li>
              <li>
                Membership: <code>in</code>, <code>not in</code> (CIDR or named
                datasets)
              </li>
            </ul>
            <p>
              <code>matches</code> patterns are string literals analyzed for
              unsafe constructs and compiled with Go&apos;s RE2{" "}
              <code>regexp</code> engine.
            </p>
          </Section>

          <Section heading="Evaluation order">
            <ol className="flex list-decimal flex-col gap-1.5 pl-5 marker:text-muted-foreground">
              <li>Rules run by descending priority, then ascending rule ID.</li>
              <li>
                <code>allow</code>, <code>block</code>, <code>challenge</code>,
                and <code>redirect</code> stop evaluation.
              </li>
              <li>
                <code>log</code> and <code>rate_limit</code> continue to the next
                rule.
              </li>
              <li>
                Invalid rules reject the whole policy reload; the previous
                policy stays active.
              </li>
            </ol>
            <p>
              The Rules page shows <strong>average eval time</strong> per rule
              after the agent has reported samples.
            </p>
          </Section>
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
