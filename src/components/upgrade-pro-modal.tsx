"use client";

import type { ProFeature } from "@/lib/pro";

export interface UpgradeProModalProps {
  open?: boolean;
  onClose?: () => void;
  defaultFeature?: ProFeature;
}

/**
 * Plans and subscriptions have been completely removed.
 * All features are free and un-gated.
 */
export function UpgradeProModal() {
  return null;
}

export function UpgradeProModalHost() {
  return null;
}
