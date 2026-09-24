import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { simulationEvents, simulationSessions, users } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { availableSimulationCases } from "@/lib/simulation-state";
import { reportSummary, type SimulationEvent } from "@/lib/simulation-engine";

export const dynamic = "force-dynamic";

function average(values: number[]) {
  return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
}

export async function GET(request: Request) {
  try {
    const teacher = await requireRole(request, "teacher");
    if (!teacher) return Response.json({ error: "仅教师账号可访问。" }, { status: 403 });
    const rows = await getDb()
      .select({ session: simulationSessions, username: users.username, displayName: users.displayName })
      .from(simulationSessions)
      .innerJoin(users, eq(simulationSessions.userId, users.id))
      .orderBy(desc(simulationSessions.updatedAt));

    const eventRows = await getDb().select().from(simulationEvents).orderBy(desc(simulationEvents.createdAt), desc(simulationEvents.sequence));
    const eventsBySession = new Map<string, SimulationEvent[]>();
    for (const row of eventRows) {
      const events = eventsBySession.get(row.sessionId) ?? [];
      if (events.length < 8) events.push(row.payload as unknown as SimulationEvent);
      eventsBySession.set(row.sessionId, events);
    }

    const now = Date.now();
    const sessions = rows.map(({ session, username, displayName }) => {
      const definition = session.caseSnapshot;
      const state = session.runtimeState;
      const node = definition.nodes.find((item) => item.id === state.nodeId) ?? null;
      const recentEvents = eventsBySession.get(session.id) ?? [];
      const lastEvent = recentEvents[0] ?? null;
      const completed = state.completedNodes.length;
      const total = definition.nodes.length;
      const stalled = session.status === "active" && now - session.updatedAt >= 15 * 60 * 1000;
      const report = session.status === "completed" ? reportSummary(definition, state) : null;

      return {
        id: session.id,
        caseId: session.caseId,
        caseVersion: session.caseVersion,
        title: definition.title,
        username,
        displayName,
        status: session.status,
        completed,
        total,
        progressRate: total ? Math.round(completed / total * 100) : 0,
        eventSeq: state.eventSeq,
        virtualTime: state.virtualTime,
        currentPhaseId: node?.phaseId ?? null,
        currentPhaseTitle: node?.phaseTitle ?? "训练已完成",
        currentTask: node?.title ?? "查看复盘报告",
        safetyFailureCount: state.safetyFailures.length,
        coverageIssueCount: state.coverageIssues.length,
        stalled,
        requiresAttention: session.status === "paused_review" || stalled || state.safetyFailures.length > 0,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        lastEvent,
        recentEvents,
        report,
      };
    });

    const cases = availableSimulationCases(teacher);
    const completedReports = sessions.flatMap((item) => item.report ? [item.report] : []);
    const safetyTypeMap = new Map<string, { gateId: string; label: string; count: number }>();
    for (const { session } of rows) {
      for (const failure of session.runtimeState.safetyFailures) {
        const current = safetyTypeMap.get(failure.gateId);
        safetyTypeMap.set(failure.gateId, current
          ? { ...current, count: current.count + 1 }
          : { gateId: failure.gateId, label: failure.label, count: 1 });
      }
    }

    const phaseMap = new Map<string, { id: string; title: string; reached: number; completed: number }>();
    for (const { session } of rows) {
      const currentNode = session.caseSnapshot.nodes.find((node) => node.id === session.runtimeState.nodeId);
      for (const phase of session.caseSnapshot.phases) {
        const phaseNodeIds = session.caseSnapshot.nodes.filter((node) => node.phaseId === phase.id).map((node) => node.id);
        const completed = phaseNodeIds.some((id) => session.runtimeState.completedNodes.includes(id));
        const reached = completed || currentNode?.phaseId === phase.id;
        const key = `${session.caseId}:${phase.id}`;
        const current = phaseMap.get(key) ?? { id: phase.id, title: phase.title, reached: 0, completed: 0 };
        if (reached) current.reached += 1;
        if (completed) current.completed += 1;
        phaseMap.set(key, current);
      }
    }

    const caseStats = cases.map((item) => ({
      caseId: item.id,
      title: item.shortTitle,
      sessions: sessions.filter((session) => session.caseId === item.id).length,
      active: sessions.filter((session) => session.caseId === item.id && session.status === "active").length,
      completed: sessions.filter((session) => session.caseId === item.id && session.status === "completed").length,
    }));

    return Response.json({
      generatedAt: now,
      cases,
      totals: {
        sessions: sessions.length,
        active: sessions.filter((item) => item.status === "active").length,
        paused: sessions.filter((item) => item.status === "paused_review").length,
        completed: sessions.filter((item) => item.status === "completed").length,
        attention: sessions.filter((item) => item.requiresAttention).length,
        stalled: sessions.filter((item) => item.stalled).length,
        uniqueStudents: new Set(sessions.map((item) => item.username)).size,
        averageProgress: average(sessions.map((item) => item.progressRate)),
        averageVirtualTime: average(sessions.filter((item) => item.status === "completed").map((item) => item.virtualTime)),
        averageCoverage: average(completedReports.map((item) => item.coverage)),
        safetyEvents: rows.reduce((sum, item) => sum + item.session.runtimeState.safetyFailures.length, 0),
        affectedStudents: new Set(rows.filter((item) => item.session.runtimeState.safetyFailures.length).map((item) => item.username)).size,
        reviewBlockers: cases.reduce((sum, item) => sum + item.reviewBlockers.length, 0),
        publishedCases: cases.filter((item) => item.reviewStatus === "published").length,
        inReviewCases: cases.filter((item) => item.reviewStatus === "in_review").length,
      },
      sessions,
      safetyTypes: [...safetyTypeMap.values()].sort((a, b) => b.count - a.count),
      phaseStats: [...phaseMap.values()],
      caseStats,
      coverageDistribution: [
        { id: "under60", label: "<60", count: completedReports.filter((item) => item.coverage < 60).length },
        { id: "60to79", label: "60–79", count: completedReports.filter((item) => item.coverage >= 60 && item.coverage < 80).length },
        { id: "80plus", label: "≥80", count: completedReports.filter((item) => item.coverage >= 80).length },
      ],
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("simulation_teacher_overview_failed", error);
    return Response.json({ error: "教师审核数据暂时无法加载。" }, { status: 503 });
  }
}
