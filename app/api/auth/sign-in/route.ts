import { authLoginAttempts, user } from "@/db/schema";
import { hasServerConfiguration } from "@/lib/app-config";
import { recordAudit } from "@/lib/audit";
import { createSession, sessionCookie } from "@/lib/auth-instance";
import { getDb } from "@/lib/db";
import { hasEmploymentAccess } from "@/lib/employment-rules";
import { localeCookie } from "@/lib/i18n/config";
import { verifyPassword } from "@/lib/password";
import { eq, sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import { z } from "zod";

const signInSchema = z
  .object({
    identifier: z.string().trim().min(1).max(254),
    password: z.string().min(1).max(128),
  })
  .strict();

export async function POST(request: Request) {
  if (!hasServerConfiguration()) {
    return Response.json(
      { error: "Authentication is not configured.", code: "auth_unconfigured" },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "Request body must be valid JSON.", code: "invalid_json" },
      { status: 400 },
    );
  }

  const parsed = signInSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        error: "Username/email and password are required.",
        code: "invalid_sign_in",
      },
      { status: 400 },
    );
  }

  const identifier = parsed.data.identifier.toLowerCase();
  const clientAddress =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const attemptKey = createHash("sha256")
    .update(`${identifier}:${clientAddress}`)
    .digest("hex");
  const db = getDb();
  const now = new Date();
  const [attempt] = await db
    .select()
    .from(authLoginAttempts)
    .where(eq(authLoginAttempts.key, attemptKey))
    .limit(1);

  if (attempt?.blockedUntil && attempt.blockedUntil > now) {
    return Response.json(
      {
        error: "Too many sign-in attempts. Try again later.",
        code: "too_many_attempts",
      },
      { status: 429 },
    );
  }

  const [account] = await db
    .select({
      id: user.id,
      name: user.name,
      username: user.username,
      email: user.email,
      passwordHash: user.passwordHash,
      accountType: user.accountType,
      canAccessClock: user.canAccessClock,
      canAccessBackoffice: user.canAccessBackoffice,
      approvalStatus: user.approvalStatus,
      employmentStatus: user.employmentStatus,
      leaveEndsOn: user.leaveEndsOn,
      locale: user.locale,
    })
    .from(user)
    .where(
      sql`lower(${user.email}) = ${identifier} OR lower(${user.username}) = ${identifier}`,
    )
    .limit(1);

  const passwordMatches = account?.passwordHash
    ? await verifyPassword(parsed.data.password, account.passwordHash)
    : false;
  if (!account || !passwordMatches) {
    const windowExpired =
      !attempt ||
      now.getTime() - attempt.windowStartedAt.getTime() > 15 * 60_000;
    const failedAttempts = windowExpired ? 1 : attempt.failedAttempts + 1;
    await db
      .insert(authLoginAttempts)
      .values({
        key: attemptKey,
        failedAttempts,
        windowStartedAt: windowExpired ? now : attempt.windowStartedAt,
        blockedUntil:
          failedAttempts >= 5 ? new Date(now.getTime() + 15 * 60_000) : null,
      })
      .onConflictDoUpdate({
        target: authLoginAttempts.key,
        set: {
          failedAttempts,
          windowStartedAt: windowExpired ? now : attempt.windowStartedAt,
          blockedUntil:
            failedAttempts >= 5 ? new Date(now.getTime() + 15 * 60_000) : null,
        },
      });
    return Response.json(
      {
        error: "Username/email or password was not recognized.",
        code: "invalid_credentials",
      },
      { status: 401 },
    );
  }

  await db
    .delete(authLoginAttempts)
    .where(eq(authLoginAttempts.key, attemptKey));

  // Registrations stay pending until a manager approves them. No session is
  // created for a pending account.
  if (account.approvalStatus !== "approved") {
    return Response.json(
      {
        error:
          "Your account is waiting for admin approval. Please contact your manager/supervisor to approve for registration.",
        code: "pending_approval",
      },
      { status: 403 },
    );
  }

  if (!hasEmploymentAccess(account)) {
    return Response.json(
      {
        error:
          "Your account is currently inactive or on leave. Please contact your manager/supervisor.",
        code: "employment_inactive",
      },
      { status: 403 },
    );
  }

  const newSession = await createSession(account.id);
  await recordAudit(db, {
    actorId: account.id,
    action: "sign_in",
    entityType: "user",
    entityId: account.id,
  });

  const headers = new Headers({
    "Cache-Control": "no-store",
    "Set-Cookie": sessionCookie(newSession.token),
  });
  // Apply the saved language to this browser so the first render matches.
  if (account.locale)
    headers.append("Set-Cookie", localeCookie(account.locale));

  return Response.json(
    {
      user: {
        id: account.id,
        name: account.name,
        username: account.username,
        email: account.email,
        accountType: account.accountType,
        canAccessClock: account.canAccessClock,
        canAccessBackoffice: account.canAccessBackoffice,
        locale: account.locale,
      },
    },
    { headers },
  );
}
