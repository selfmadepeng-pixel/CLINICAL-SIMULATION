import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { simulationEvents, simulationSessions } from "@/db/schema";
import { getSimulationCase, simulationCases } from "@/data/simulation-case";
import {
  advanceSimulationNode,
  applySimulationAction,
  getNode,
  initialRuntime,
  reportSummary,
  submitCoachResponse,
  visibleVitals,
  type SimulationCaseDefinition,
  type SimulationEvent,
} from "@/lib/simulation-engine";

export type SimulationUser = { id: string; username: string; role: "student" | "teacher" };

export function canAccessSimulationCase(definition: SimulationCaseDefinition, user: SimulationUser) {
  if (user.role === "teacher") return true;
  if (definition.studentAccess === "published" && definition.reviewStatus === "published") return true;
  return definition.studentAccess === "designated_preview" && definition.previewUsers.includes(user.username);
}

export function publicCaseMetadata(definition: SimulationCaseDefinition, includeReview = false) {
  return {
    schemaVersion: definition.schemaVersion,
    id: definition.id,
    version: definition.version,
    contentHash: includeReview ? definition.contentHash : undefined,
    title: definition.title,
    shortTitle: definition.shortTitle,
    course: definition.course,
    audience: definition.audience,
    duration: definition.duration,
    difficulty: definition.difficulty,
    mode: definition.mode,
    reviewStatus: definition.reviewStatus,
    studentAccess: definition.studentAccess,
    description: definition.description,
    objectives: definition.objectives,
    phases: definition.phases,
    disclaimer: definition.disclaimer,
    sources: includeReview ? definition.sources : definition.sources.map(({ title, role }) => ({ title, role })),
    reviewBlockers: includeReview ? definition.reviewBlockers : definition.reviewBlockers.map(({ id, severity, field }) => ({ id, severity, field })),
  };
}

export function availableSimulationCases(user: SimulationUser) {
  return simulationCases.filter((item) => canAccessSimulationCase(item, user)).map((item) => publicCaseMetadata(item, user.role === "teacher"));
}

export async function findSimulationSession(sessionId: string) {
  const [session] = await getDb().select().from(simulationSessions).where(eq(simulationSessions.id, sessionId)).limit(1);
  return session ?? null;
}

export async function latestSimulationSession(userId: string) {
  const [session] = await getDb().select().from(simulationSessions).where(eq(simulationSessions.userId, userId)).orderBy(desc(simulationSessions.updatedAt)).limit(1);
  return session ?? null;
}

export async function latestActiveSimulationSession(userId: string, caseId?: string) {
  const conditions = [eq(simulationSessions.userId, userId), eq(simulationSessions.status, "active")];
  if (caseId) conditions.push(eq(simulationSessions.caseId, caseId));
  const [session] = await getDb().select().from(simulationSessions).where(and(...conditions)).orderBy(desc(simulationSessions.updatedAt)).limit(1);
  return session ?? null;
}

export async function createSimulationSession(user: SimulationUser, caseId: string) {
  const definition = getSimulationCase(caseId);
  if (!definition || !canAccessSimulationCase(definition, user)) throw new Error("当前账号无权进入该病例。");
  const now = Date.now();
  const id = crypto.randomUUID();
  await getDb().insert(simulationSessions).values({
    id,
    userId: user.id,
    caseId: definition.id,
    caseVersion: definition.version,
    caseSnapshot: definition,
    runtimeState: initialRuntime(definition),
    status: "active",
    createdAt: now,
    updatedAt: now,
  });
  return id;
}

async function publicEvents(sessionId: string) {
  const rows = await getDb().select().from(simulationEvents).where(eq(simulationEvents.sessionId, sessionId)).orderBy(asc(simulationEvents.sequence));
  return rows.map((row) => row.payload as unknown as SimulationEvent);
}

export async function buildSimulationSnapshot(sessionId: string, user: SimulationUser) {
  const session = await findSimulationSession(sessionId);
  if (!session || (user.role !== "teacher" && session.userId !== user.id)) throw new Error("训练会话不存在。");
  const definition = session.caseSnapshot;
  const state = session.runtimeState;
  const node = getNode(definition, state.nodeId);
  const evidenceById = new Map(node.hiddenEvidence.map((item) => [item.id, item]));
  const discoveredEvidence = state.discoveredEvidence.map((id) => evidenceById.get(id)).filter(Boolean);
  const events = await publicEvents(session.id);
  const coachAttempts = state.coachAttempts?.[node.id] ?? [];
  const coachCompleted = coachAttempts.some((attempt) => attempt.completed);
  const requiredActionsCompleted = node.requiredActionIds.every((id) => state.completedActions.includes(id));
  return {
    session: {
      id: session.id,
      caseId: session.caseId,
      caseVersion: session.caseVersion,
      stateVersion: state.stateVersion,
      eventSeq: state.eventSeq,
      virtualTime: state.virtualTime,
      status: state.status,
      progress: { completed: state.completedNodes.length, total: definition.nodes.length },
    },
    case: publicCaseMetadata(definition, user.role === "teacher"),
    current: state.status === "completed" ? null : {
      id: node.id,
      phaseId: node.phaseId,
      phaseTitle: node.phaseTitle,
      title: node.title,
      scene: node.scene,
      task: node.task,
      teaching: node.teaching,
      coach: {
        prompt: node.teaching?.prompt ?? "请说明你对当前问题的判断依据，以及准备优先采取的行动。",
        turnLimit: 2,
        remainingTurns: coachCompleted ? 0 : Math.max(0, 2 - coachAttempts.length),
        available: requiredActionsCompleted,
        completed: coachCompleted,
        attempts: coachAttempts,
      },
      publicFacts: node.publicFacts,
      discoveredEvidence,
      vitals: visibleVitals(definition, state),
      actions: node.actions.map(({ id, label, category, description, durationMinutes }) => ({ id, label, category, description, durationMinutes, required: node.requiredActionIds.includes(id), completed: state.completedActions.includes(id) })),
    },
    recentEvents: events,
    report: state.status === "completed" ? reportSummary(definition, state) : null,
  };
}

export async function submitSimulationCoachTurn(args: {
  user: SimulationUser;
  sessionId: string;
  requestId: string;
  expectedStateVersion: number;
  response?: string;
  advance?: boolean;
}) {
  const session = await findSimulationSession(args.sessionId);
  if (!session || session.userId !== args.user.id) throw new Error("训练会话不存在。");
  const [duplicate] = await getDb().select().from(simulationEvents).where(and(eq(simulationEvents.sessionId, session.id), eq(simulationEvents.requestId, args.requestId))).limit(1);
  if (duplicate) return buildSimulationSnapshot(session.id, args.user);
  if (session.runtimeState.stateVersion !== args.expectedStateVersion) {
    const error = new Error("训练状态已更新，请同步后重试。") as Error & { code?: string };
    error.code = "STATE_CONFLICT";
    throw error;
  }

  const result = args.advance
    ? advanceSimulationNode(session.caseSnapshot, session.runtimeState)
    : submitCoachResponse(session.caseSnapshot, session.runtimeState, args.response ?? "");
  const eventRows = result.events.map((event, index) => ({
    id: crypto.randomUUID(),
    sessionId: session.id,
    requestId: index === 0 ? args.requestId : `${args.requestId}:${event.seq}`,
    sequence: event.seq,
    eventType: event.type,
    nodeId: event.nodeId,
    actionId: event.actionId ?? null,
    virtualTime: event.virtualTime,
    payload: event as unknown as Record<string, unknown>,
    createdAt: Date.now(),
  }));
  const [firstEvent, ...remainingEvents] = eventRows;
  if (!firstEvent) throw new Error("助教反馈没有生成事件。");
  const now = Date.now();
  const db = getDb();
  await db.batch([
    db.insert(simulationEvents).values(firstEvent),
    ...remainingEvents.map((row) => db.insert(simulationEvents).values(row)),
    db.update(simulationSessions).set({ runtimeState: result.state, status: result.state.status, updatedAt: now }).where(and(eq(simulationSessions.id, session.id), eq(simulationSessions.updatedAt, session.updatedAt))),
  ]);
  return buildSimulationSnapshot(session.id, args.user);
}

export async function submitSimulationAction(args: {
  user: SimulationUser;
  sessionId: string;
  requestId: string;
  expectedStateVersion: number;
  actionId?: string;
  freeText?: string;
}) {
  const session = await findSimulationSession(args.sessionId);
  if (!session || session.userId !== args.user.id) throw new Error("训练会话不存在。");
  const [duplicate] = await getDb().select().from(simulationEvents).where(and(eq(simulationEvents.sessionId, session.id), eq(simulationEvents.requestId, args.requestId))).limit(1);
  if (duplicate) return buildSimulationSnapshot(session.id, args.user);
  if (session.runtimeState.stateVersion !== args.expectedStateVersion) {
    const error = new Error("训练状态已更新，请同步后重试。") as Error & { code?: string };
    error.code = "STATE_CONFLICT";
    throw error;
  }
  const result = applySimulationAction(session.caseSnapshot, session.runtimeState, { actionId: args.actionId, freeText: args.freeText });
  const now = Date.now();
  const eventRows = result.events.map((event, index) => ({
    id: crypto.randomUUID(),
    sessionId: session.id,
    requestId: index === 0 ? args.requestId : `${args.requestId}:${event.seq}`,
    sequence: event.seq,
    eventType: event.type,
    nodeId: event.nodeId,
    actionId: event.actionId,
    virtualTime: event.virtualTime,
    payload: event as unknown as Record<string, unknown>,
    createdAt: now,
  }));
  const [firstEvent, ...remainingEvents] = eventRows;
  if (!firstEvent) throw new Error("模拟动作没有生成事件。");
  const db = getDb();
  await getDb().batch([
    db.insert(simulationEvents).values(firstEvent),
    ...remainingEvents.map((row) => db.insert(simulationEvents).values(row)),
    db.update(simulationSessions).set({ runtimeState: result.state, status: result.state.status, updatedAt: now }).where(and(eq(simulationSessions.id, session.id), eq(simulationSessions.updatedAt, session.updatedAt))),
  ]);
  return { ...(await buildSimulationSnapshot(session.id, args.user)), clarification: result.clarification ?? null };
}

export async function listSimulationSessions(userId: string) {
  const rows = await getDb().select().from(simulationSessions).where(eq(simulationSessions.userId, userId)).orderBy(desc(simulationSessions.updatedAt));
  return rows.map((row) => ({
    id: row.id,
    caseId: row.caseId,
    caseVersion: row.caseVersion,
    title: row.caseSnapshot.title,
    status: row.status,
    completed: row.runtimeState.completedNodes.length,
    total: row.caseSnapshot.nodes.length,
    updatedAt: row.updatedAt,
  }));
}
