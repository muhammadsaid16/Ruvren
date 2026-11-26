import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Terms of Use",
  description:
    "Plain-language terms of use for Ruvren: your content stays yours, fair use, local data responsibility, and no guarantees.",
};

export default function TermsPage() {
  return <LegalPage page="terms" />;
}
