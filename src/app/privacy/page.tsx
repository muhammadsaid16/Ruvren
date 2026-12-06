import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "Your notes and flashcards stay inside your browser's IndexedDB. Ruvren does not sell or profile your study data, and studying works offline.",
};

export default function PrivacyPage() {
  return <LegalPage page="privacy" />;
}
