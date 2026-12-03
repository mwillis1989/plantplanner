import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull().unique(),
    name: text("name"),
    avatarUrl: text("avatar_url"),
    newsletterOptIn: integer("newsletter_opt_in").notNull().default(0),
    newsletterUpdatedAt: text("newsletter_updated_at"),
    newsletterUnsubscribeToken: text("newsletter_unsubscribe_token").unique(),
    onboardingCompletedAt: text("onboarding_completed_at"),
    role: text("role").notNull().default("USER"),
    suspendedAt: text("suspended_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    lastSignInAt: text("last_sign_in_at"),
  },
  (table) => [
    uniqueIndex("idx_users_newsletter_unsubscribe_token").on(
      table.newsletterUnsubscribeToken,
    ),
  ],
);

export const oauthAccounts = sqliteTable(
  "oauth_accounts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("oauth_accounts_provider_account_unique").on(
      table.provider,
      table.providerAccountId,
    ),
    index("idx_oauth_accounts_user_id").on(table.userId),
  ],
);

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: text("expires_at").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_sessions_user_id").on(table.userId),
    index("idx_sessions_expires_at").on(table.expiresAt),
  ],
);

export const subscriptions = sqliteTable(
  "subscriptions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    stripeCustomerId: text("stripe_customer_id").notNull().unique(),
    stripeSubscriptionId: text("stripe_subscription_id").unique(),
    stripePriceId: text("stripe_price_id"),
    planId: text("plan_id").notNull().default("free"),
    status: text("status").notNull().default("incomplete"),
    interval: text("interval"),
    currentPeriodStart: text("current_period_start"),
    currentPeriodEnd: text("current_period_end"),
    cancelAtPeriodEnd: integer("cancel_at_period_end").notNull().default(0),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_subscriptions_stripe_customer_id").on(table.stripeCustomerId),
    index("idx_subscriptions_stripe_subscription_id").on(
      table.stripeSubscriptionId,
    ),
  ],
);

export const processedWebhookEvents = sqliteTable(
  "processed_webhook_events",
  {
    eventId: text("event_id").primaryKey(),
    eventType: text("event_type").notNull(),
    processedAt: text("processed_at").notNull(),
  },
  (table) => [
    index("idx_processed_webhook_events_processed_at").on(table.processedAt),
  ],
);

export const savedPlants = sqliteTable(
  "saved_plants",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    plantId: text("plant_id").notNull(),
    commonName: text("common_name").notNull(),
    latinName: text("latin_name"),
    category: text("category").notNull().default("garden"),
    nickname: text("nickname"),
    notes: text("notes"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("saved_plants_user_plant_unique").on(
      table.userId,
      table.plantId,
    ),
    index("idx_saved_plants_user_id").on(table.userId, table.updatedAt),
  ],
);

export const gardenBedDesigns = sqliteTable(
  "garden_bed_designs",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    width: real("width").notNull().default(4),
    length: real("length").notNull().default(8),
    unit: text("unit").notNull().default("ft"),
    layoutData: text("layout_data").notNull(),
    notes: text("notes"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_garden_bed_designs_user_id").on(table.userId, table.updatedAt),
  ],
);

export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: text("id").primaryKey(),
    actorUserId: text("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id"),
    metadataJson: text("metadata_json"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("idx_audit_logs_created_at").on(table.createdAt),
    index("idx_audit_logs_actor_user_id").on(table.actorUserId),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type OAuthAccountRow = typeof oauthAccounts.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;
export type SubscriptionRow = typeof subscriptions.$inferSelect;
export type ProcessedWebhookEventRow =
  typeof processedWebhookEvents.$inferSelect;
export type SavedPlantRow = typeof savedPlants.$inferSelect;
export type GardenBedDesignRow = typeof gardenBedDesigns.$inferSelect;
export type AuditLogRow = typeof auditLogs.$inferSelect;
