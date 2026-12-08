export const employmentStatuses = ["active", "on_leave", "inactive"] as const;
export type EmploymentStatus = (typeof employmentStatuses)[number];

/** Staff share one business day, so leave end dates are calendar dates in this zone. */
export const employmentTimezone = "Asia/Singapore";

/** Days without a clock-in before an active staff member is flagged. */
export const staleClockInDays = 30;

/** Today's date as YYYY-MM-DD in the employment timezone. */
export function employmentToday(now = new Date()) {
  return now.toLocaleDateString("en-CA", { timeZone: employmentTimezone });
}

/**
 * Whether the account may sign in and use the app.
 * On leave covers through leaveEndsOn inclusive, then access returns automatically.
 */
export function hasEmploymentAccess(
  account: { employmentStatus: EmploymentStatus; leaveEndsOn: string | null },
  today = employmentToday(),
) {
  if (account.employmentStatus === "active") return true;
  if (account.employmentStatus === "on_leave")
    return account.leaveEndsOn !== null && account.leaveEndsOn < today;
  return false;
}

/** The status shown to managers: an expired leave reads as active. */
export function effectiveEmploymentStatus(
  account: { employmentStatus: EmploymentStatus; leaveEndsOn: string | null },
  today = employmentToday(),
): EmploymentStatus {
  if (hasEmploymentAccess(account, today)) return "active";
  return account.employmentStatus;
}

export function isClockInStale(lastClockInAt: Date | null, now = new Date()) {
  if (!lastClockInAt) return true;
  return (
    now.getTime() - lastClockInAt.getTime() > staleClockInDays * 86_400_000
  );
}
