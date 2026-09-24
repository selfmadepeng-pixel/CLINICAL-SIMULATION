import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { CaseDefinition } from "@/data/case-library";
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

export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
  caseId: text("case_id").notNull().default("SEPSIS_IE_001"),
  caseSnapshot: text("case_snapshot", { mode: "json" }).$type<CaseDefinition>(),
  currentQuestion: integer("current_question").notNull().default(0),
  completed: integer("completed", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, (table) => [index("idx_sessions_user_case").on(table.userId, table.caseId, table.createdAt)]);

export const caseVersions = sqliteTable("case_versions", {
  id: text("id").primaryKey(),
  caseId: text("case_id").notNull(),
  revision: integer("revision").notNull(),
  definition: text("definition", { mode: "json" }).$type<CaseDefinition>().notNull(),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  action: text("action").notNull(),
  reviewerId: text("reviewer_id").notNull().references(() => users.id),
  reviewNote: text("review_note").notNull(),
  createdAt: integer("created_at").notNull(),
}, (table) => [uniqueIndex("idx_case_versions_revision").on(table.caseId, table.revision)]);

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

export const answers = sqliteTable("answers", {
  id: text("id").primaryKey(),
  sessionId: text("session_id").notNull().references(() => sessions.id, { onDelete: "cascade" }),
  questionId: text("question_id").notNull(),
  attempt: integer("attempt").notNull(),
  response: text("response").notNull(),
  score: integer("score").notNull(),
  feedback: text("feedback").notNull(),
  engine: text("engine").notNull().default("teacher-rubric-v1"),
  createdAt: integer("created_at").notNull(),
}, (table) => [
  uniqueIndex("idx_answers_session_question_attempt").on(table.sessionId, table.questionId, table.attempt),
  index("idx_answers_session_created").on(table.sessionId, table.createdAt),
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
