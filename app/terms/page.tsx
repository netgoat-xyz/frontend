import type { Metadata } from "next";

import { LegalPage, LegalSection } from "@/components/marketing/legal-page";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Terms of Service",
  description:
    "Terms of service and AGPL-3.0 licensing for NetGoat and self-hosted instances.",
  path: "/terms",
  type: "article",
});

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service & Licensing" updated="March 2026">
      <LegalSection heading="1. Introduction">
        <p>
          By accessing or using NetGoat, you agree to be bound by these Terms.
          The software powering NetGoat is distributed under the GNU Affero
          General Public License (AGPL) v3.0.
        </p>
      </LegalSection>

      <LegalSection heading="2. License grant & open source">
        <p>
          The software powering this platform is Free Software. Under the GNU
          AGPL v3.0, you are free to use, study, modify, and distribute the
          original software source code. However, you must:
        </p>
        <ul className="flex list-disc flex-col gap-1.5 pl-5 marker:text-muted-foreground">
          <li>
            Provide a copy of the AGPLv3 when distributing the software or
            modifications.
          </li>
          <li>
            Make the complete source code available if you modify and run it as
            a network service.
          </li>
          <li>Retain all copyright and license notices.</li>
        </ul>
      </LegalSection>

      <LegalSection heading="3. Acceptable use">
        <p>
          You agree to use the service only for lawful purposes. You must not:
        </p>
        <ul className="flex list-disc flex-col gap-1.5 pl-5 marker:text-muted-foreground">
          <li>
            Use the platform in any way that violates applicable local,
            national, or international law.
          </li>
          <li>
            Engage in malicious activities, unauthorized access, or
            distribution of destructive code.
          </li>
        </ul>
      </LegalSection>

      <LegalSection heading="4. Disclaimer of warranty">
        <p className="text-sm">
          THERE IS NO WARRANTY FOR THE PROGRAM, TO THE EXTENT PERMITTED BY
          APPLICABLE LAW. EXCEPT WHEN OTHERWISE STATED IN WRITING THE COPYRIGHT
          HOLDERS AND/OR OTHER PARTIES PROVIDE THE PROGRAM &ldquo;AS IS&rdquo;
          WITHOUT WARRANTY OF ANY KIND, EITHER EXPRESSED OR IMPLIED, INCLUDING,
          BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND
          FITNESS FOR A PARTICULAR PURPOSE. THE ENTIRE RISK AS TO THE QUALITY
          AND PERFORMANCE OF THE PROGRAM IS WITH YOU. SHOULD THE PROGRAM PROVE
          DEFECTIVE, YOU ASSUME THE COST OF ALL NECESSARY SERVICING, REPAIR OR
          CORRECTION.
        </p>
      </LegalSection>

      <LegalSection heading="5. Limitation of liability">
        <p className="text-sm">
          IN NO EVENT UNLESS REQUIRED BY APPLICABLE LAW OR AGREED TO IN WRITING
          WILL ANY COPYRIGHT HOLDER, OR ANY OTHER PARTY WHO MODIFIES AND/OR
          CONVEYS THE PROGRAM AS PERMITTED ABOVE, BE LIABLE TO YOU FOR DAMAGES,
          INCLUDING ANY GENERAL, SPECIAL, INCIDENTAL OR CONSEQUENTIAL DAMAGES
          ARISING OUT OF THE USE OR INABILITY TO USE THE PROGRAM (INCLUDING BUT
          NOT LIMITED TO LOSS OF DATA OR DATA BEING RENDERED INACCURATE OR
          LOSSES SUSTAINED BY YOU OR THIRD PARTIES OR A FAILURE OF THE PROGRAM
          TO OPERATE WITH ANY OTHER PROGRAMS), EVEN IF SUCH HOLDER OR OTHER
          PARTY HAS BEEN ADVISED OF THE POSSIBILITY OF SUCH DAMAGES.
        </p>
      </LegalSection>

      <LegalSection heading="6. Contact">
        <p>
          For questions about the terms or our open-source AGPL license, please
          refer to the project repository or contact the administrators.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
