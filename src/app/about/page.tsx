import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "About",
  description:
    "Ruvren is a distraction-free, privacy-first study workspace built around active recall: flashcards, notes, and exams without predatory paywalls.",
};

export default function AboutPage() {
  return <LegalPage page="about" />;
}
