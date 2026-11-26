export const PLAN_DURATIONS_DAYS = {
  monthly: 30,
  term: 150,
  semester: 150,
  annual: 365,
} as const;

export type PlanDurationKey = keyof typeof PLAN_DURATIONS_DAYS;

export function computePlanDurationDays(planId: string): number {
  if (planId === "annual") return PLAN_DURATIONS_DAYS.annual;
  if (planId === "term" || planId === "semester") return PLAN_DURATIONS_DAYS.semester;
  return PLAN_DURATIONS_DAYS.monthly;
}

export function calculatePlanExpiry(planId: string, startDate: Date | number = Date.now()): Date {
  const startMs = typeof startDate === "number" ? startDate : startDate.getTime();
  const days = computePlanDurationDays(planId);
  return new Date(startMs + days * 86_400_000);
}
