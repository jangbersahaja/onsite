import { user } from "@/db/schema";
import { employmentToday } from "@/lib/employment-rules";
import { and, eq, lt, or, type SQL } from "drizzle-orm";

/** Drizzle condition matching rows that currently have employment access. */
export function employmentAccessCondition(today = employmentToday()): SQL {
  return or(
    eq(user.employmentStatus, "active"),
    and(eq(user.employmentStatus, "on_leave"), lt(user.leaveEndsOn, today)),
  ) as SQL;
}
