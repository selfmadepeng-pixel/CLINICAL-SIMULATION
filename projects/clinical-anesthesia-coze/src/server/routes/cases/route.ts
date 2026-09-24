import { desc, eq } from "drizzle-orm";
import { readAuthUser } from "@/lib/auth";
import { caseSummary, loadCases, questionsFor, sessionDefinition } from "@/lib/cases";
import { getDb } from "@/db";
import { answers, sessions } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await readAuthUser(request);
    if (!user) return Response.json({ error: "请先登录。" }, { status: 401 });
    const library = await loadCases();
    const rows = user.role === "student" ? await getDb().select().from(sessions).where(eq(sessions.userId, user.id)).orderBy(desc(sessions.createdAt)) : [];
    const history = rows.length ? await getDb().select().from(answers).innerJoin(sessions, eq(answers.sessionId, sessions.id)).where(eq(sessions.userId, user.id)) : [];
    const trainingSessions = rows.map((row) => {
      const definition = sessionDefinition(row);
      const entries = history.filter((entry) => entry.answers.sessionId === row.id).map((entry) => entry.answers);
      const best = new Map<string, number>();
      for (const entry of entries) best.set(entry.questionId, Math.max(best.get(entry.questionId) ?? 0, entry.score));
      return { id: row.id, caseId: row.caseId, title: definition.title, version: definition.version, mode: definition.mode, createdAt: row.createdAt, completed: row.completed, completedCount: row.currentQuestion, totalQuestions: questionsFor(definition).length, answerCount: entries.length, bestScore: [...best.values()].reduce((sum, score) => sum + score, 0), masteryRate: best.size ? Math.round([...best.values()].filter((score) => score >= 2).length / best.size * 100) : null };
    });
    return Response.json({ cases: library.filter((item) => user.role === "teacher" || item.enabled).map((item) => ({ ...caseSummary(item.definition), enabled: item.enabled, revision: item.revision })), trainingSessions }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("case_library_failed", error);
    return Response.json({ error: "病例库暂时无法加载。" }, { status: 503 });
  }
}
