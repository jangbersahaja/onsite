import { user } from "@/db/schema";
import { hasServerConfiguration } from "@/lib/app-config";
import { recordAudit } from "@/lib/audit";
import { getAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { employmentStatuses, employmentToday } from "@/lib/employment-rules";
import { getTeamAccess, loadManageableTarget } from "@/lib/team-access";
import { eq } from "drizzle-orm";
import { z } from "zod";

const maxLeaveDays = 366 * 2;

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)));

const employmentSchema = z
  .object({
    userId: z.string().min(1).max(200),
    status: z.enum(employmentStatuses),
    leaveEndsOn: isoDate.nullable().optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.status !== "on_leave") {
      if (value.leaveEndsOn) {
        context.addIssue({
          code: "custom",
          path: ["leaveEndsOn"],
          message: "A leave end date only applies to people on leave.",
        });
      }
      return;
    }
    if (!value.leaveEndsOn) {
      context.addIssue({
        code: "custom",
        path: ["leaveEndsOn"],
        message: "Choose the last day of leave.",
      });
      return;
    }
    const today = employmentToday();
    const latest = new Date(`${today}T00:00:00Z`);
    latest.setUTCDate(latest.getUTCDate() + maxLeaveDays);
    if (
      value.leaveEndsOn < today ||
      value.leaveEndsOn > latest.toISOString().slice(0, 10)
    ) {
      context.addIssue({
        code: "custom",
        path: ["leaveEndsOn"],
        message: "Leave must end today or later, within two years.",
      });
    }
  });

export async function PATCH(request: Request) {
  if (!hasServerConfiguration()) {
    return Response.json(
      { error: "Authentication is not configured." },
      { status: 503 },
    );
  }

  try {
    const session = await getAuth().api.getSession({
      headers: request.headers,
    });
    if (!session)
      return Response.json({ error: "Sign in required." }, { status: 401 });

    const access = await getTeamAccess(session.user.id);
    if (!access)
      return Response.json({ error: "Team access denied." }, { status: 403 });

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return Response.json(
        { error: "Request body must be valid JSON." },
        { status: 400 },
      );
    }
    const parsed = employmentSchema.safeParse(body);
    if (!parsed.success)
      return Response.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Employment details are invalid.",
        },
        { status: 400 },
      );

    const leaveEndsOn =
      parsed.data.status === "on_leave"
        ? (parsed.data.leaveEndsOn ?? null)
        : null;

    const target = await loadManageableTarget(
      {
        id: session.user.id,
        isSuperAdmin: access.isSuperAdmin,
        outletIds: access.outletIds,
      },
      parsed.data.userId,
    );
    if (!target)
      return Response.json(
        { error: "You cannot change status for this team member." },
        { status: 403 },
      );

    if (
      target.employmentStatus === parsed.data.status &&
      target.leaveEndsOn === leaveEndsOn
    ) {
      return Response.json({ success: true });
    }

    const db = getDb();
    await db.transaction(async (tx) => {
      await tx
        .update(user)
        .set({
          employmentStatus: parsed.data.status,
          leaveEndsOn,
          updatedAt: new Date(),
        })
        .where(eq(user.id, target.id));
      await recordAudit(tx, {
        actorId: session.user.id,
        action: "team_member_employment_updated",
        entityType: "user",
        entityId: target.id,
        previousValues: {
          employmentStatus: target.employmentStatus,
          leaveEndsOn: target.leaveEndsOn,
        },
        newValues: {
          employmentStatus: parsed.data.status,
          leaveEndsOn,
        },
      });
    });

    return Response.json({ success: true });
  } catch {
    return Response.json(
      { error: "Could not update employment status." },
      { status: 500 },
    );
  }
}
