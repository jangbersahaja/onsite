import { user } from "@/db/schema";
import { hasServerConfiguration } from "@/lib/app-config";
import { recordAudit } from "@/lib/audit";
import { getAuth } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  canGrantBackoffice,
  getTeamAccess,
  loadManageableTarget,
} from "@/lib/team-access";
import { eq } from "drizzle-orm";
import { z } from "zod";

const accessSchema = z
  .object({
    userId: z.string().min(1).max(200),
    canAccessClock: z.boolean(),
    canAccessBackoffice: z.boolean(),
  })
  .strict();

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
    const parsed = accessSchema.safeParse(body);
    if (!parsed.success)
      return Response.json(
        { error: "App access details are invalid." },
        { status: 400 },
      );
    if (!parsed.data.canAccessClock && !parsed.data.canAccessBackoffice)
      return Response.json(
        { error: "At least one app access grant is required." },
        { status: 400 },
      );
    if (parsed.data.userId === session.user.id)
      return Response.json(
        { error: "You cannot change your own app access." },
        { status: 403 },
      );
    if (
      parsed.data.canAccessBackoffice &&
      !canGrantBackoffice({
        id: session.user.id,
        isSuperAdmin: access.isSuperAdmin,
      })
    )
      return Response.json(
        { error: "Only a super admin can grant Backoffice access." },
        { status: 403 },
      );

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
        { error: "You cannot change access for this team member." },
        { status: 403 },
      );

    if (
      target.canAccessClock === parsed.data.canAccessClock &&
      target.canAccessBackoffice === parsed.data.canAccessBackoffice
    ) {
      return Response.json({ success: true });
    }

    const db = getDb();
    await db.transaction(async (tx) => {
      await tx
        .update(user)
        .set({
          canAccessClock: parsed.data.canAccessClock,
          canAccessBackoffice: parsed.data.canAccessBackoffice,
          updatedAt: new Date(),
        })
        .where(eq(user.id, target.id));
      await recordAudit(tx, {
        actorId: session.user.id,
        action: "team_member_app_access_updated",
        entityType: "user",
        entityId: target.id,
        previousValues: {
          canAccessClock: target.canAccessClock,
          canAccessBackoffice: target.canAccessBackoffice,
        },
        newValues: {
          canAccessClock: parsed.data.canAccessClock,
          canAccessBackoffice: parsed.data.canAccessBackoffice,
        },
      });
    });

    return Response.json({ success: true });
  } catch {
    return Response.json(
      { error: "Could not update app access." },
      { status: 500 },
    );
  }
}
