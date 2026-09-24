import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { answers, sessions } from "@/db/schema";
import { loadCase, questionsFor, sessionDefinition } from "@/lib/cases";
import { grade } from "@/lib/grader";
import { readSessionId, setSessionCookie } from "@/lib/session";
import { buildState, findSession } from "@/lib/state";
import { requireRole } from "@/lib/auth";

const payloadSchema = z.object({
  sessionId: z.string().uuid(),
  questionId: z.string().min(3).max(64),
  response: z.string().trim().min(2, "请先填写答案").max(5000, "答案不能超过5000字"),
  clientRequestId: z.string().uuid(),
});

export async function POST(request: Request) {
  try {
    const user = await requireRole(request, "student");
    if (!user) return Response.json({ error: "请使用学生账号登录。" }, { status: 401 });
    const parsed = payloadSchema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "提交内容不完整" }, { status: 400 });
    const session = await findSession(parsed.data.sessionId);
    if (!session || session.userId !== user.id || readSessionId(request) !== session.id) return Response.json({ error: "训练会话已切换，请刷新后继续。" }, { status: 409 });

    const [duplicate] = await getDb().select().from(answers).where(eq(answers.id, parsed.data.clientRequestId)).limit(1);
    if (duplicate) {
      if (duplicate.sessionId !== session.id || duplicate.questionId !== parsed.data.questionId || duplicate.response !== parsed.data.response) return Response.json({ error: "提交标识已被使用。" }, { status: 409 });
      const question = questionsFor(sessionDefinition(session)).find((item) => item.id === duplicate.questionId)!;
      const evaluation = grade(question.id, duplicate.response, question);
      return Response.json({ result: { ...duplicate, advances: duplicate.score >= 2 || duplicate.attempt === 2, completed: session.completed, matched: evaluation.matched, missing: evaluation.missing, standardAnswer: duplicate.attempt === 2 && duplicate.score < 2 ? question.standardAnswer : null }, state: await buildState(session.id) });
    }
    if (session.completed) return Response.json({ error: "本轮病案讨论已经完成。" }, { status: 409 });
    if (!(await loadCase(session.caseId))?.enabled) return Response.json({ error: "病例已停用，不能继续作答；原记录仍可复盘。" }, { status: 403 });
    const definition = sessionDefinition(session);
    const allQuestions = questionsFor(definition);

    const expected = allQuestions[session.currentQuestion];
    if (!expected || parsed.data.questionId !== expected.id) return Response.json({ error: "题目状态已更新，请刷新后继续。" }, { status: 409 });
    const question = expected;
    if (!question) return Response.json({ error: "题目不存在。" }, { status: 404 });

    const previous = await getDb().select().from(answers).where(and(eq(answers.sessionId, session.id), eq(answers.questionId, expected.id)));
    const attempt = previous.length + 1;
    if (attempt > 2) return Response.json({ error: "本题已完成，请刷新后进入下一题。" }, { status: 409 });

    const evaluation = grade(expected.id, parsed.data.response, question);
    const advances = evaluation.score >= 2 || attempt === 2;
    const isLast = session.currentQuestion >= allQuestions.length - 1;
    const nextIndex = advances ? Math.min(session.currentQuestion + 1, allQuestions.length) : session.currentQuestion;
    const completed = advances && isLast;
    const feedback = `${evaluation.feedback}\n【训练性质】${definition.mode}；规则匹配评分不替代医学审核。\n【教材知识点关联】${question.source}\n【下一步】${advances ? (completed ? "全部题目已完成" : "本题已完成，进入下一题") : question.hint}`;
    const now = Date.now();
    const record = {
      id: parsed.data.clientRequestId,
      sessionId: session.id,
      questionId: expected.id,
      attempt,
      response: parsed.data.response,
      score: evaluation.score,
      feedback,
      engine: definition.status === "published" ? "teacher-rubric-v1" : "guided-rubric-v1",
      createdAt: now,
    };
    await getDb().batch([
      getDb().insert(answers).values(record),
      getDb().update(sessions).set({ currentQuestion: nextIndex, completed, updatedAt: now }).where(and(eq(sessions.id, session.id), eq(sessions.currentQuestion, session.currentQuestion))),
    ]);

    const headers = new Headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    setSessionCookie(headers, session.id);
    return new Response(JSON.stringify({
      result: { ...record, advances, completed, matched: evaluation.matched, missing: evaluation.missing, standardAnswer: attempt === 2 && evaluation.score < 2 ? question.standardAnswer : null },
      state: await buildState(session.id),
    }), { status: 200, headers });
  } catch (error) {
    console.error("answer_submit_failed", error);
    return Response.json({ error: "答案暂时无法保存，请保留文本后重试。" }, { status: 503 });
  }
}
