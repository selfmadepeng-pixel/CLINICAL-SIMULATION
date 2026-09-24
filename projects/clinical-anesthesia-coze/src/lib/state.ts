import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { answers, sessions } from "@/db/schema";
import { caseSummary, loadCase, questionsFor, sessionDefinition } from "@/lib/cases";
import { defaultCaseId } from "@/data/case-library";

export async function createSession(userId: string, caseId = defaultCaseId, sessionId = crypto.randomUUID()) {
  const item = await loadCase(caseId);
  if (!item?.enabled) throw new Error("病例不存在或已停用");
  const now = Date.now();
  await getDb().insert(sessions).values({ id: sessionId, userId, caseId, caseSnapshot: item.definition, currentQuestion: 0, completed: false, createdAt: now, updatedAt: now });
  return sessionId;
}

export async function findSession(sessionId: string | null) {
  if (!sessionId) return null;
  const [session] = await getDb().select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);
  return session ?? null;
}

export async function getOrCreateSession(sessionId: string | null, userId: string, caseId?: string) {
  const existing = await findSession(sessionId);
  if (existing?.userId === userId && (!caseId || existing.caseId === caseId)) return { sessionId: existing.id, created: false };
  const [userSession] = await getDb().select().from(sessions).where(and(eq(sessions.userId, userId), caseId ? eq(sessions.caseId, caseId) : undefined)).orderBy(desc(sessions.createdAt)).limit(1);
  if (userSession) return { sessionId: userSession.id, created: true };
  const id = await createSession(userId, caseId);
  return { sessionId: id, created: true };
}

export async function selectedSession(request: Request, userId: string, cookieId: string | null) {
  const url = new URL(request.url);
  const explicitId = url.searchParams.get("sessionId");
  const requested = await findSession(explicitId ?? cookieId);
  if (explicitId) return requested?.userId === userId ? requested : null;
  if (requested?.userId === userId) return requested;
  const [latest] = await getDb().select().from(sessions).where(eq(sessions.userId, userId)).orderBy(desc(sessions.createdAt)).limit(1);
  return latest ?? null;
}

export async function buildState(sessionId: string) {
  const session = await findSession(sessionId);
  if (!session) throw new Error("学习会话不存在");
  const definition = sessionDefinition(session);
  const allQuestions = questionsFor(definition);
  const history = await getDb().select().from(answers).where(eq(answers.sessionId, sessionId)).orderBy(asc(answers.createdAt));
  const best = new Map<string, number>();
  for (const answer of history) best.set(answer.questionId, Math.max(best.get(answer.questionId) ?? 0, answer.score));
  const availability = await loadCase(session.caseId);
  const current = allQuestions[session.currentQuestion] ?? null;
  const currentAttempts = current ? history.filter((answer) => answer.questionId === current.id).length : 0;
  return {
    course: { ...caseSummary(definition), enabled: availability?.enabled ?? false },
    session: {
      id: session.id,
      caseId: session.caseId,
      trainingMode: definition.mode,
      currentIndex: session.currentQuestion,
      completed: session.completed,
      completedCount: session.currentQuestion,
      totalScore: [...best.values()].reduce((sum, score) => sum + score, 0),
      maxScore: allQuestions.length * 3,
      masteredQuestions: [...best.values()].filter((score) => score >= 2).length,
      masteryRate: best.size ? Math.round([...best.values()].filter((score) => score >= 2).length / best.size * 100) : null,
      answerCount: history.length,
    },
    current: current ? { ...current, standardAnswer: undefined, rubric: undefined, attempt: currentAttempts + 1 } : null,
    history: history.map((answer) => ({
      id: answer.id,
      questionId: answer.questionId,
      attempt: answer.attempt,
      response: answer.response,
      score: answer.score,
      feedback: answer.feedback,
      engine: answer.engine,
      createdAt: answer.createdAt,
    })),
  };
}
