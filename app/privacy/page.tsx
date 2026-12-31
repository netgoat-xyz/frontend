import type { Metadata } from "next";

import { LegalPage, LegalSection } from "@/components/marketing/legal-page";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Privacy Policy",
  description:
    "How NetGoat handles account, operational and session data on a self-hosted instance.",
  path: "/privacy",
  type: "article",
});

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="March 2026">
      <LegalSection heading="1. GNU AGPL v3 & your privacy">
        <p>
          NetGoat is free software governed by the GNU Affero General Public
          License (AGPL) v3.0. Because the underlying source code is fully
          transparent, how your data is collected and processed is auditable by
          anyone.
        </p>
        <p>
          As decentralized, self-hostable software, your data privacy largely
          depends on the entity hosting the NetGoat instance you connect to.
          The core software is designed such that:
        </p>
      </LegalSection>

      <LegalSection heading="2. Transparent data processing">
        <p>
          Any data you provide — such as email addresses during sign-up, OAuth
          profile identifiers, or domain routing settings — is collected
          strictly for the operational functionality of the software. Because
          the source is public under the AGPLv3, there are no hidden trackers
          or proprietary background routines collecting your data against your
          will.
        </p>
        <p>The core application only collects:</p>
        <ul className="flex list-disc flex-col gap-1.5 pl-5 marker:text-muted-foreground">
          <li>
            <strong>Account details:</strong> necessary for identification,
            like emails, passwords, or linked OAuth data (GitHub, GitLab,
            Discord).
          </li>
          <li>
            <strong>Technical operations:</strong> IP addresses and system logs
            are processed for security, reverse proxying, and analytical
            telemetry specific to the host.
          </li>
        </ul>
      </LegalSection>

      <LegalSection heading="3. Cookies and session management">
        <p>
          NetGoat uses standard functional cookies purely to maintain secure
          sessions across your browser and the server. There are no proprietary
          marketing trackers bundled in the core distribution.
        </p>
      </LegalSection>

      <LegalSection heading="4. Your rights and data control">
        <p>
          We process your personal information to deliver this network service
          based on legitimate operational interest and your clear consent. You
          retain the right to request deletion or export of your account data.
        </p>
      </LegalSection>

      <LegalSection heading="5. Instance-specific policies">
        <p>
          If you are accessing an instance of NetGoat operated by a third-party
          host, that host may enforce their own administrative privacy
          practices. Please contact the administrator of your specific instance
          for data deletion requests, or deploy the AGPLv3-licensed software
          yourself to retain complete sovereignty over your data.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
