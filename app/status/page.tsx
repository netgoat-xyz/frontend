import type { Metadata } from "next";
import { unstable_cache } from "next/cache";

import { SiteFooter } from "@/components/marketing/site-footer";
import { SiteHeader } from "@/components/marketing/site-header";
import { Reveal } from "@/components/marketing/reveal";
import { derivePlatformState, getRecentIncidents } from "@/lib/data/incidents";
import type { IncidentView } from "@/lib/data/incidents";
import { pageMetadata } from "@/lib/seo";
import { cn } from "@/lib/utils";

export const metadata: Metadata = pageMetadata({
  title: "Status",
  description: "Current and recent NetGoat platform incidents.",
  path: "/status",
});

// Reads live incidents on each request; relying on ISR would attempt a
// database connection during `next build` (which has no Mongo in Docker).
export const dynamic = "force-dynamic";

// Anonymous viewers all hit the same read; keep it off Mongo for 30 s at a
// time (lazily, on the first request, so builds never need a database).
const getCachedIncidents = unstable_cache(
  () => getRecentIncidents(10),
  ["public-status-incidents"],
  { revalidate: 30, tags: ["public-status"] },
);

const STATE_COPY = {
  operational: {
    label: "All systems operational",
    dot: "bg-success",
    text: "text-success",
  },
  degraded: {
    label: "Degraded performance",
    dot: "bg-warning",
    text: "text-warning",
  },
  outage: {
    label: "Service outage",
    dot: "bg-destructive",
    text: "text-destructive",
  },
} as const;

function IncidentRow({ incident }: { incident: IncidentView }) {
  return (
    <li className="border-b border-border/60 py-5 last:border-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-heading text-sm font-semibold tracking-tight">
          {incident.title}
        </h3>
        <div className="flex items-center gap-2 text-[11px]">
          <span
            className={cn(
              "inline-flex items-center rounded-full px-2 py-0.5 font-medium",
              incident.active
                ? "bg-warning/10 text-warning"
                : "bg-success/10 text-success",
            )}
          >
            {incident.active ? "Active" : "Resolved"}
          </span>
          <span className="text-muted-foreground capitalize">
            {incident.status} · {incident.severity}
          </span>
        </div>
      </div>
      <p className="mt-2 text-sm leading-[1.6] text-muted-foreground">
        {incident.description}
      </p>
      <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-muted-foreground">
        <span>
          Started{" "}
          {new Date(incident.createdAt).toLocaleString("en-US", {
            dateStyle: "medium",
            timeStyle: "short",
          })}
        </span>
        {incident.resolvedAt ? (
          <span>
            Resolved{" "}
            {new Date(incident.resolvedAt).toLocaleString("en-US", {
              dateStyle: "medium",
              timeStyle: "short",
            })}
          </span>
        ) : null}
      </div>
    </li>
  );
}

export default async function StatusPage() {
  let incidents: IncidentView[] = [];
  let unavailable = false;

  try {
    incidents = await getCachedIncidents();
  } catch (error) {
    console.error("[status] Failed to load incidents:", error);
    unavailable = true;
  }

  const state = unavailable
    ? "degraded"
    : derivePlatformState(incidents);
  const copy = STATE_COPY[state];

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
          Status
        </p>
        <h1 className="mt-3 text-balance font-heading text-[clamp(2rem,4.5vw,2.75rem)] font-semibold leading-[1.08] tracking-[-0.03em]">
          Platform status
        </h1>
        <p className="mt-3 max-w-md text-sm leading-[1.6] text-muted-foreground">
          Live operational state and the incident history for this NetGoat
          deployment.
        </p>

        <Reveal className="mt-10">
          <section className="flex items-center gap-3 rounded-2xl border bg-card px-5 py-4">
            <span
              aria-hidden
              className={cn("size-2.5 shrink-0 rounded-full", copy.dot)}
            />
            <div>
              <h2 className={cn("font-heading text-base font-semibold", copy.text)}>
                {unavailable ? "Incident feed unavailable" : copy.label}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {unavailable
                  ? "The status feed could not be read. The panel itself may still be serving traffic."
                  : "Derived from open incidents in this deployment."}
              </p>
            </div>
          </section>
        </Reveal>

        <section className="mt-10">
          <h2 className="font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
            Recent incidents
          </h2>
          {incidents.length > 0 ? (
            <ul className="mt-4 rounded-2xl border bg-card px-5 py-2">
              {incidents.map((incident) => (
                <IncidentRow key={incident.id} incident={incident} />
              ))}
            </ul>
          ) : (
            <p className="mt-4 rounded-2xl border bg-card px-5 py-6 text-sm text-muted-foreground">
              {unavailable
                ? "No incident data available right now."
                : "No incidents reported. Everything has been running normally."}
            </p>
          )}
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
