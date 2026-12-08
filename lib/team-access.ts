import { outletMemberships, outlets, user } from "@/db/schema";
import { getDb } from "@/lib/db";
import { outletPhotoUrl } from "@/lib/outlet-photo";
import { canManageTargetAccess, type TeamActor } from "@/lib/team-access-rules";
import { and, eq, inArray } from "drizzle-orm";

export {
  canGrantBackoffice,
  canManageTargetAccess,
} from "@/lib/team-access-rules";
export type { TeamActor, TeamTarget } from "@/lib/team-access-rules";

/** Loads a team member the actor may manage, or null when they may not manage them. */
export async function loadManageableTarget(
  actor: TeamActor & { outletIds: string[] },
  userId: string,
) {
  const db = getDb();
  const [target] = await db
    .select({
      id: user.id,
      accountType: user.accountType,
      canAccessClock: user.canAccessClock,
      canAccessBackoffice: user.canAccessBackoffice,
      employmentStatus: user.employmentStatus,
      leaveEndsOn: user.leaveEndsOn,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!target) return null;

  let sharesOutlet = actor.isSuperAdmin;
  if (!actor.isSuperAdmin) {
    const sharedOutlets = await db
      .select({ outletId: outletMemberships.outletId })
      .from(outletMemberships)
      .where(
        and(
          eq(outletMemberships.userId, target.id),
          eq(outletMemberships.isActive, true),
          inArray(outletMemberships.outletId, actor.outletIds),
        ),
      )
      .limit(1);
    sharesOutlet = sharedOutlets.length > 0;
  }

  return canManageTargetAccess(actor, target, sharesOutlet) ? target : null;
}

export async function getTeamAccess(userId: string) {
  const db = getDb();
  const [actor] = await db
    .select({
      accountType: user.accountType,
      canAccessBackoffice: user.canAccessBackoffice,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);

  if (!actor || !actor.canAccessBackoffice) return null;

  const isSuperAdmin = actor.accountType === "super_admin";
  const rows = isSuperAdmin
    ? await db
        .select({
          id: outlets.id,
          name: outlets.name,
          address: outlets.address,
          latitude: outlets.latitude,
          longitude: outlets.longitude,
          radiusMeters: outlets.radiusMeters,
          timezone: outlets.timezone,
          imagePath: outlets.imagePath,
        })
        .from(outlets)
        .where(eq(outlets.isActive, true))
    : await db
        .select({
          id: outlets.id,
          name: outlets.name,
          address: outlets.address,
          latitude: outlets.latitude,
          longitude: outlets.longitude,
          radiusMeters: outlets.radiusMeters,
          timezone: outlets.timezone,
          imagePath: outlets.imagePath,
        })
        .from(outletMemberships)
        .innerJoin(outlets, eq(outletMemberships.outletId, outlets.id))
        .where(
          and(
            eq(outletMemberships.userId, userId),
            eq(outletMemberships.isActive, true),
            eq(outlets.isActive, true),
          ),
        );
  const manageableOutlets = rows.map(({ imagePath, ...outlet }) => ({
    ...outlet,
    imageUrl: outletPhotoUrl(outlet.id, imagePath),
  }));

  return {
    isSuperAdmin,
    outlets: manageableOutlets,
    outletIds: manageableOutlets.map((outlet) => outlet.id),
  };
}
