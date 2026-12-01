export const isPlatformAdmin = (user) => user?.platformRole === 'admin';

// Must match PLAN_LIMITS in server/src/core/constants/plans.js.
export const PLANS = [
  { value: 'free', label: 'Free' },
  { value: 'pro', label: 'Pro' },
  { value: 'enterprise', label: 'Enterprise' },
];

export const PLAN_LABELS = Object.fromEntries(PLANS.map((p) => [p.value, p.label]));

export const PAGE_SIZE = 20;
