"use client";

import dynamic from "next/dynamic";
import { TutorSkeleton } from "./tutor-skeleton";

const TutorClient = dynamic(() => import("./tutor-client"), {
  ssr: false,
  loading: () => <TutorSkeleton />,
});

export default function TutorPage() {
  return <TutorClient />;
}
