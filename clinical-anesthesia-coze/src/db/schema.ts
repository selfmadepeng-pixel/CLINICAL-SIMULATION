import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { RuntimeState, SimulationCaseDefinition } from "@/lib/simulation-engine";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  username: text("username").notNull(),
  passwordHash: text("password_hash").notNull(),
  passwordSalt: text("password_salt").notNull(),
  displayName: text("display_name").notNull(),
  role: text("role", { enum: ["student", "teacher"] }).notNull(),
  createdAt: integer("created_at").notNull(),
}, (table) => [uniqueIndex("idx_users_username").on(table.username)]);

export const authSessions = sqliteTable("auth_sessions", {
  id: text("id").primaryKey(),
  tokenHash: text("token_hash").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: integer("expires_at").notNull(),
  createdAt: integer("created_at").notNull(),
}, (table) => [
  uniqueIndex("idx_auth_sessions_token_hash").on(table.tokenHash),
  index("idx_auth_sessions_user").on(table.userId),
]);

export const simulationSessions = sqliteTable("simulation_sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  caseId: text("case_id").notNull(),
  caseVersion: text("case_version").notNull(),
  caseSnapshot: text("case_snapshot", { mode: "json" }).$type<SimulationCaseDefinition>().notNull(),
  runtimeState: text("runtime_state", { mode: "json" }).$type<RuntimeState>().notNull(),
  status: text("status", { enum: ["active", "completed", "paused_review"] }).notNull().default("active"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, (table) => [
  index("idx_simulation_sessions_user_updated").on(table.userId, table.updatedAt),
  index("idx_simulation_sessions_case_version").on(table.caseId, table.caseVersion),
]);

export const simulationEvents = sqliteTable("simulation_events", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull().references(() => simulationSessions.id, { onDelete: "cascade" }),
  requestId: text("request_id").notNull(),
  sequence: integer("sequence").notNull(),
  eventType: text("event_type").notNull(),
  nodeId: text("node_id").notNull(),
  actionId: text("action_id"),
  virtualTime: integer("virtual_time").notNull(),
  payload: text("payload", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
  createdAt: integer("created_at").notNull(),
}, (table) => [
  uniqueIndex("idx_simulation_events_request").on(table.sessionId, table.requestId),
  uniqueIndex("idx_simulation_events_sequence").on(table.sessionId, table.sequence),
  index("idx_simulation_events_created").on(table.sessionId, table.createdAt),
]);
