"use client";

import { useEffect, useState, useCallback, startTransition } from "react";
import {
  getAiDailyUsage,
  recordAiUsage as recordUsageHelper,
  getAiRemainingUses,
  canUseAiFeature,
  hasBYOKActive,
  type ProFeature,
  type ProPlanId,
} from "@/lib/pro";

export function useProTier() {
  const [hasKey, setHasKey] = useState(false);
  const [aiGenerationsUsed, setAiGenerationsUsed] = useState(0);
  const [isHydrated, setIsHydrated] = useState(false);

  // Sync state with localStorage & cross-tab events
  const sync = useCallback(() => {
    startTransition(() => {
      setHasKey(hasBYOKActive());
      setAiGenerationsUsed(getAiDailyUsage());
    });
  }, []);

  useEffect(() => {
    sync();
    startTransition(() => {
      setIsHydrated(true);
    });

    const onProUpdated = () => sync();
    const onAiUpdated = () => sync();
    const onByokUpdated = () => sync();
    const onStorage = (e: StorageEvent) => {
      if (e.key?.startsWith("ruvren:")) sync();
    };

    window.addEventListener("ruvren:pro_updated", onProUpdated);
    window.addEventListener("ruvren:ai_usage_updated", onAiUpdated);
    window.addEventListener("ruvren:byok_updated", onByokUpdated);
    window.addEventListener("storage", onStorage);

    return () => {
      window.removeEventListener("ruvren:pro_updated", onProUpdated);
      window.removeEventListener("ruvren:ai_usage_updated", onAiUpdated);
      window.removeEventListener("ruvren:byok_updated", onByokUpdated);
      window.removeEventListener("storage", onStorage);
    };
  }, [sync]);

  const canAccess = useCallback(
    (feature: ProFeature): boolean => {
      if (feature === "ai") return canUseAiFeature();
      return true;
    },
    []
  );

  const activatePro = useCallback((selectedPlan?: ProPlanId) => {
    void selectedPlan;
  }, []);
  const triggerGracePeriod = useCallback((selectedPlan?: ProPlanId) => {
    void selectedPlan;
  }, []);
  const deactivatePro = useCallback(() => {}, []);

  const recordAiUsage = useCallback(() => {
    const updated = recordUsageHelper();
    setAiGenerationsUsed(updated);
    return updated;
  }, []);

  const openUpgradeModal = useCallback((feature?: ProFeature) => {
    void feature;
  }, []);

  return {
    isHydrated,
    isPro: true,
    isGrace: false,
    plan: null as ProPlanId | null,
    hasKey,
    aiGenerationsUsed,
    aiGenerationsRemaining: getAiRemainingUses(),
    canUseAi: canUseAiFeature(),
    canAccess,
    activatePro,
    triggerGracePeriod,
    deactivatePro,
    recordAiUsage,
    openUpgradeModal,
  };
}
