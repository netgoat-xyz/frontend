import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { TwoFactorChallengeForm } from "@/components/auth/two-factor-challenge-form";
import { getSessionUser } from "@/lib/auth-guards";

export const metadata: Metadata = {
  title: "Two-factor verification",
};

export default async function TwoFactorPage() {
  const user = await getSessionUser();
  if (user) redirect("/dashboard");

  return <TwoFactorChallengeForm />;
}
