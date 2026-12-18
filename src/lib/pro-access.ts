type UserAccessData = Record<string, unknown>;

export function hasLifetimeEbookAccess(userData: UserAccessData | null | undefined) {
  return userData?.isLifetimeMember === true ||
    userData?.subscriptionPlan === "lifetime" ||
    userData?.subscription_plan === "lifetime";
}

function toTimestamp(value: unknown): number | null {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
  if (value && typeof value === "object" && "toDate" in value) {
    const toDate = (value as { toDate?: () => Date }).toDate;
    if (typeof toDate === "function") {
      const date = toDate();
      return date instanceof Date ? date.getTime() : null;
    }
  }
  return null;
}

export function hasEbookProBonus(userData: UserAccessData | null | undefined, now = Date.now()) {
  return (toTimestamp(userData?.ebookProBonusUntil) ?? 0) > now;
}
