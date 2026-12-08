import { sql } from "drizzle-orm";
import {
  AnyPgColumn,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const accountTypeEnum = pgEnum("account_type", ["super_admin", "user"]);
export const correctionEventEnum = pgEnum("correction_event", [
  "clock_in",
  "clock_out",
  "break_update",
  "break_add",
  "break_delete",
]);
export const correctionStatusEnum = pgEnum("correction_status", [
  "reconciliation",
  "approved",
  "rejected",
]);
export const manualShiftRequestStatusEnum = pgEnum(
  "manual_shift_request_status",
  ["pending", "approved", "rejected"],
);
export const punchSourceEnum = pgEnum("punch_source", ["gps", "manual"]);
export const staffDeviceStatusEnum = pgEnum("staff_device_status", [
  "pending",
  "active",
  "revoked",
]);
export const userApprovalStatusEnum = pgEnum("user_approval_status", [
  "pending",
  "approved",
]);
export const userEmploymentStatusEnum = pgEnum("user_employment_status", [
  "active",
  "on_leave",
  "inactive",
]);
export const userLocaleEnum = pgEnum("user_locale", ["en", "ms", "id"]);
export const scheduledShiftStatusEnum = pgEnum("scheduled_shift_status", [
  "draft",
  "published",
]);

export const user = pgTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    username: text("username").notNull(),
    // Optional staff code used to match CSV timesheet imports.
    staffCode: text("staff_code"),
    email: text("email").notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    profilePhotoPath: text("profile_photo_path"),
    accountType: accountTypeEnum("account_type").notNull().default("user"),
    canAccessClock: boolean("can_access_clock").notNull().default(true),
    canAccessBackoffice: boolean("can_access_backoffice")
      .notNull()
      .default(false),
    // "on_leave" suspends access until the day after leaveEndsOn.
    employmentStatus: userEmploymentStatusEnum("employment_status")
      .notNull()
      .default("active"),
    leaveEndsOn: date("leave_ends_on", { mode: "string" }),
    // Null until the user picks a language (shows the one-time prompt).
    locale: userLocaleEnum("locale"),
    approvalStatus: userApprovalStatusEnum("approval_status")
      .notNull()
      .default("approved"),
    registrationOutletId: uuid("registration_outlet_id").references(
      () => outlets.id,
      { onDelete: "set null" },
    ),
    approvedBy: text("approved_by").references((): AnyPgColumn => user.id, {
      onDelete: "set null",
    }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("user_username_lower_uq").on(sql`lower(${table.username})`),
    uniqueIndex("user_email_lower_uq").on(sql`lower(${table.email})`),
    uniqueIndex("user_staff_code_lower_uq")
      .on(sql`lower(${table.staffCode})`)
      .where(sql`${table.staffCode} is not null`),
  ],
);

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    tokenHash: text("token_hash").unique(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [index("session_user_id_idx").on(table.userId)],
);

export const staffDeviceEnrollments = pgTable(
  "staff_device_enrollments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    pinHash: text("pin_hash"),
    deviceName: text("device_name"),
    status: staffDeviceStatusEnum("status").notNull().default("pending"),
    approvedBy: text("approved_by").references(() => user.id, {
      onDelete: "set null",
    }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("staff_device_one_pending_per_user_uq")
      .on(table.userId)
      .where(sql`${table.status} = 'pending'`),
    index("staff_device_user_idx").on(table.userId),
  ],
);

export const outlets = pgTable("outlets", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  address: text("address").notNull(),
  latitude: doublePrecision("latitude").notNull(),
  longitude: doublePrecision("longitude").notNull(),
  radiusMeters: integer("radius_meters").notNull().default(100),
  timezone: text("timezone").notNull(),
  imagePath: text("image_path"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const outletStorehubConnections = pgTable(
  "outlet_storehub_connections",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    outletId: uuid("outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "cascade" }),
    storeName: text("store_name").notNull(),
    posStoreId: text("pos_store_id").notNull(),
    tokenCiphertext: text("token_ciphertext").notNull(),
    tokenIv: text("token_iv").notNull(),
    tokenTag: text("token_tag").notNull(),
    keyVersion: integer("key_version").notNull().default(1),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
    updatedBy: text("updated_by").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("outlet_storehub_connections_outlet_uq").on(table.outletId),
    uniqueIndex("outlet_storehub_connections_store_uq").on(
      table.storeName,
      table.posStoreId,
    ),
  ],
);

export const outletMemberships = pgTable(
  "outlet_memberships",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    outletId: uuid("outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "cascade" }),
    notificationsEnabled: boolean("notifications_enabled")
      .notNull()
      .default(false),
    assignedBy: text("assigned_by").references(() => user.id, {
      onDelete: "set null",
    }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("outlet_memberships_user_outlet_uq").on(
      table.userId,
      table.outletId,
    ),
    index("outlet_memberships_outlet_idx").on(table.outletId),
    index("outlet_memberships_user_idx").on(table.userId),
  ],
);

export const registrationLinks = pgTable(
  "registration_links",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    outletId: uuid("outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("registration_links_one_active_per_outlet_uq")
      .on(table.outletId)
      .where(sql`${table.revokedAt} IS NULL`),
  ],
);

export const superAdminOutletNotifications = pgTable(
  "super_admin_outlet_notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    outletId: uuid("outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "cascade" }),
    notificationsEnabled: boolean("notifications_enabled")
      .notNull()
      .default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("super_admin_outlet_notifications_user_outlet_uq").on(
      table.userId,
      table.outletId,
    ),
  ],
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("push_subscriptions_user_idx").on(table.userId)],
);

export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    email: text("email").notNull(),
    accountType: accountTypeEnum("account_type").notNull().default("user"),
    canAccessClock: boolean("can_access_clock").notNull().default(true),
    canAccessBackoffice: boolean("can_access_backoffice")
      .notNull()
      .default(false),
    tokenHash: text("token_hash").notNull().unique(),
    invitedBy: text("invited_by")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("invitations_email_idx").on(table.email)],
);

export const invitationOutlets = pgTable(
  "invitation_outlets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    invitationId: uuid("invitation_id")
      .notNull()
      .references(() => invitations.id, { onDelete: "cascade" }),
    outletId: uuid("outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "cascade" }),
  },
  (table) => [
    uniqueIndex("invitation_outlets_invitation_outlet_uq").on(
      table.invitationId,
      table.outletId,
    ),
    index("invitation_outlets_outlet_idx").on(table.outletId),
  ],
);

export const passwordResetTokens = pgTable(
  "password_reset_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("password_reset_user_idx").on(table.userId)],
);

export const authLoginAttempts = pgTable("auth_login_attempts", {
  key: text("key").primaryKey(),
  failedAttempts: integer("failed_attempts").notNull().default(0),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  blockedUntil: timestamp("blocked_until", { withTimezone: true }),
});

export const workSessions = pgTable(
  "work_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    outletId: uuid("outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "restrict" }),
    timezone: text("timezone").notNull().default("UTC"),
    clockInAt: timestamp("clock_in_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    clockInLatitude: doublePrecision("clock_in_latitude"),
    clockInLongitude: doublePrecision("clock_in_longitude"),
    clockInAccuracy: doublePrecision("clock_in_accuracy"),
    clockInSource: punchSourceEnum("clock_in_source").notNull().default("gps"),
    clockOutAt: timestamp("clock_out_at", { withTimezone: true }),
    clockOutLatitude: doublePrecision("clock_out_latitude"),
    clockOutLongitude: doublePrecision("clock_out_longitude"),
    clockOutAccuracy: doublePrecision("clock_out_accuracy"),
    clockOutSource: punchSourceEnum("clock_out_source"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("work_sessions_one_open_per_user_uq")
      .on(table.userId)
      .where(sql`${table.clockOutAt} IS NULL`),
    index("work_sessions_user_clock_in_idx").on(table.userId, table.clockInAt),
    index("work_sessions_outlet_clock_in_idx").on(
      table.outletId,
      table.clockInAt,
    ),
  ],
);

export const workBreaks = pgTable(
  "work_breaks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workSessionId: uuid("work_session_id")
      .notNull()
      .references(() => workSessions.id, { onDelete: "cascade" }),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "work_breaks_end_after_start_chk",
      sql`${table.endedAt} IS NULL OR ${table.endedAt} > ${table.startedAt}`,
    ),
    uniqueIndex("work_breaks_one_open_per_session_uq")
      .on(table.workSessionId)
      .where(sql`${table.endedAt} IS NULL`),
    index("work_breaks_session_started_idx").on(
      table.workSessionId,
      table.startedAt,
    ),
  ],
);

export const correctionRequests = pgTable(
  "correction_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestedBy: text("requested_by")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    outletId: uuid("outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "restrict" }),
    timezone: text("timezone").notNull().default("UTC"),
    workSessionId: uuid("work_session_id").references(() => workSessions.id, {
      onDelete: "set null",
    }),
    event: correctionEventEnum("event").notNull(),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull(),
    workBreakId: uuid("work_break_id").references(() => workBreaks.id, {
      onDelete: "set null",
    }),
    breakStartedAt: timestamp("break_started_at", { withTimezone: true }),
    breakEndedAt: timestamp("break_ended_at", { withTimezone: true }),
    // Curated staff-fault category (see lib/correction-reasons.ts). Null for legacy rows.
    reasonCode: text("reason_code"),
    reason: text("reason").notNull(),
    status: correctionStatusEnum("status").notNull().default("reconciliation"),
    appliedAt: timestamp("applied_at", { withTimezone: true }),
    reconciledBy: text("reconciled_by").references(() => user.id, {
      onDelete: "set null",
    }),
    reconciledAt: timestamp("reconciled_at", { withTimezone: true }),
    reviewedBy: text("reviewed_by").references(() => user.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewReason: text("review_reason"),
    // Values replaced when the correction was applied, used to restore them on reject.
    previousValues: jsonb("previous_values"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("correction_requests_outlet_status_idx").on(
      table.outletId,
      table.status,
    ),
    index("correction_requests_requester_idx").on(table.requestedBy),
  ],
);

export const manualShiftRequests = pgTable(
  "manual_shift_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestedBy: text("requested_by")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    outletId: uuid("outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "restrict" }),
    timezone: text("timezone").notNull().default("UTC"),
    clockInAt: timestamp("clock_in_at", { withTimezone: true }).notNull(),
    clockOutAt: timestamp("clock_out_at", { withTimezone: true }).notNull(),
    // [{ startedAt, endedAt }] ISO strings, one entry per break.
    breaks: jsonb("breaks").notNull().default([]),
    reasonCode: text("reason_code"),
    reason: text("reason").notNull(),
    status: manualShiftRequestStatusEnum("status").notNull().default("pending"),
    reviewedBy: text("reviewed_by").references(() => user.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewReason: text("review_reason"),
    // Set once approved and the real shift has been created.
    workSessionId: uuid("work_session_id").references(() => workSessions.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("manual_shift_requests_outlet_status_idx").on(
      table.outletId,
      table.status,
    ),
    index("manual_shift_requests_requester_idx").on(table.requestedBy),
  ],
);

export const shiftTemplates = pgTable(
  "shift_templates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    outletId: uuid("outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // Short label shown on compact roster cells, e.g. "AM".
    code: text("code").notNull(),
    // Outlet-local wall-clock times (HH:MM). An end at or before the start ends next day.
    startTime: text("start_time").notNull(),
    endTime: text("end_time").notNull(),
    breakMinutes: integer("break_minutes").notNull().default(0),
    color: text("color").notNull().default("violet"),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("shift_templates_outlet_idx").on(table.outletId)],
);

export const scheduledShifts = pgTable(
  "scheduled_shifts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    outletId: uuid("outlet_id")
      .notNull()
      .references(() => outlets.id, { onDelete: "cascade" }),
    // Outlet-local calendar date the shift starts on (YYYY-MM-DD).
    shiftDate: text("shift_date").notNull(),
    startAt: timestamp("start_at", { withTimezone: true }).notNull(),
    endAt: timestamp("end_at", { withTimezone: true }).notNull(),
    breakMinutes: integer("break_minutes").notNull().default(0),
    templateId: uuid("template_id").references(() => shiftTemplates.id, {
      onDelete: "set null",
    }),
    note: text("note"),
    status: scheduledShiftStatusEnum("status").notNull().default("draft"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdBy: text("created_by").references(() => user.id, {
      onDelete: "set null",
    }),
    updatedBy: text("updated_by").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "scheduled_shifts_end_after_start_chk",
      sql`${table.endAt} > ${table.startAt}`,
    ),
    index("scheduled_shifts_outlet_date_idx").on(
      table.outletId,
      table.shiftDate,
    ),
    index("scheduled_shifts_user_start_idx").on(table.userId, table.startAt),
  ],
);

export const auditEvents = pgTable(
  "audit_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorId: text("actor_id").references(() => user.id, {
      onDelete: "set null",
    }),
    actorName: text("actor_name"),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    outletId: uuid("outlet_id").references(() => outlets.id, {
      onDelete: "set null",
    }),
    previousValues: jsonb("previous_values"),
    newValues: jsonb("new_values"),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("audit_events_entity_idx").on(table.entityType, table.entityId),
    index("audit_events_actor_created_idx").on(table.actorId, table.createdAt),
    index("audit_events_outlet_created_idx").on(
      table.outletId,
      table.createdAt,
    ),
  ],
);
