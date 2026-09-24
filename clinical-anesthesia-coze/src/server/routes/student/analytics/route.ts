import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { answers } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { caseSummary, questionsFor, sessionDefinition } from "@/lib/cases";
import { defaultCaseId, caseLibrary } from "@/data/case-library";
import { selectedSession } from "@/lib/state";
import { readSessionId } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const student = await requireRole(request, "student");
    if (!student) return Response.json({ error: "请使用学生账号登录。" }, { status: 401 });

    const session = await selectedSession(request, student.id, readSessionId(request));
    if (!session && new URL(request.url).searchParams.has("sessionId")) return Response.json({ error: "训练记录不存在。" }, { status: 404 });
    const definition = session ? sessionDefinition(session) : caseLibrary.find((item) => item.id === defaultCaseId)!;
    const allQuestions = questionsFor(definition);
    const history = session
      ? await getDb().select().from(answers).where(eq(answers.sessionId, session.id)).orderBy(asc(answers.createdAt))
      : [];
    const course = caseSummary(definition);
    const bestByQuestion = new Map<string, number>();
    for (const answer of history) bestByQuestion.set(answer.questionId, Math.max(bestByQuestion.get(answer.questionId) ?? 0, answer.score));

    const attemptedQuestions = bestByQuestion.size;
    const masteredQuestions = [...bestByQuestion.values()].filter((score) => score >= 2).length;
    const bestScore = [...bestByQuestion.values()].reduce((sum, score) => sum + score, 0);
    const firstAttempts = history.filter((answer) => answer.attempt === 1);
    const firstPasses = firstAttempts.filter((answer) => answer.score >= 2).length;

    const stages = course.stages.map((stage, stageIndex) => {
      const questionIds = allQuestions.filter((question) => question.stageId === stage.id).map((question) => question.id);
      const stageAnswers = history.filter((answer) => questionIds.includes(answer.questionId));
      const stageScores = questionIds.map((id) => bestByQuestion.get(id)).filter((score): score is number => score !== undefined);
      const stageStart = course.stages.slice(0, stageIndex).reduce((sum, item) => sum + item.questionCount, 0);
      const completedQuestions = Math.min(Math.max((session?.currentQuestion ?? 0) - stageStart, 0), stage.questionCount);
      const stageBestScore = stageScores.reduce((sum, score) => sum + score, 0);
      return {
        id: stage.id,
        title: stage.title,
        questionCount: stage.questionCount,
        completedQuestions,
        attempts: stageAnswers.length,
        bestScore: stageBestScore,
        maxScore: stage.questionCount * 3,
        completionRate: Math.round(completedQuestions / stage.questionCount * 100),
        masteryRate: stageScores.length ? Math.round(stageScores.filter((score) => score >= 2).length / stageScores.length * 100) : null,
      };
    });

    const reviewQuestions = allQuestions
      .filter((question) => (bestByQuestion.get(question.id) ?? 3) < 2)
      .map((question) => ({ id: question.id, stageId: question.stageId, question: question.question, bestScore: bestByQuestion.get(question.id) ?? 0 }));

    const questionReviews = allQuestions.flatMap((question) => {
      const entries = history.filter((answer) => answer.questionId === question.id);
      if (!entries.length) return [];
      const firstScore = entries[0].score;
      const bestQuestionScore = Math.max(...entries.map((entry) => entry.score));
      const latest = entries.at(-1)!;
      return [{
        id: question.id,
        stageId: question.stageId,
        stageTitle: question.stageTitle,
        question: question.question,
        coreRequirements: question.coreRequirements,
        attempts: entries.length,
        firstScore,
        bestScore: bestQuestionScore,
        lastScore: latest.score,
        improved: bestQuestionScore > firstScore,
        latestFeedback: latest.feedback,
        lastAnsweredAt: latest.createdAt,
        entries: entries.map((entry) => ({ id: entry.id, attempt: entry.attempt, score: entry.score, response: entry.response, feedback: entry.feedback, createdAt: entry.createdAt })),
      }];
    }).sort((a, b) => b.lastAnsweredAt - a.lastAnsweredAt);

    const attemptedStages = stages.filter((stage) => stage.attempts > 0);
    const stageRank = (stage: (typeof stages)[number]) => stage.masteryRate ?? -1;
    const strongestStage = attemptedStages.length ? [...attemptedStages].sort((a, b) => stageRank(b) - stageRank(a))[0] : null;
    const weakestStage = attemptedStages.length ? [...attemptedStages].sort((a, b) => stageRank(a) - stageRank(b))[0] : null;
    const retryCount = history.filter((answer) => answer.attempt > 1).length;
    const improvedQuestions = questionReviews.filter((question) => question.improved).length;
    const completedQuestions = session?.currentQuestion ?? 0;
    const nextAction = !attemptedQuestions
      ? "从第一阶段开始作答，完成后系统会生成个人复盘。"
      : reviewQuestions.length
        ? `优先回顾 ${reviewQuestions.slice(0, 3).map((question) => question.id).join("、")}，结合教师反馈补齐判断依据。`
        : completedQuestions < course.totalQuestions
          ? `已作答题目均达标，继续完成第 ${completedQuestions + 1} 题。`
          : "全部题目已经达标，可按阶段复盘临床判断路径。";

    return Response.json({
      generatedAt: Date.now(),
      case: { id: definition.id, title: definition.title, version: definition.version, mode: definition.mode, status: definition.status, reviewIssues: definition.reviewIssues },
      sessionId: session?.id ?? null,
      source: { storage: "SQLite", binding: "DB", engine: definition.status === "published" ? "teacher-rubric-v1" : "guided-rubric-v1" },
      summary: {
        completedQuestions: session?.currentQuestion ?? 0,
        totalQuestions: course.totalQuestions,
        completionRate: Math.round((session?.currentQuestion ?? 0) / course.totalQuestions * 100),
        attemptedQuestions,
        masteredQuestions,
        masteryRate: attemptedQuestions ? Math.round(masteredQuestions / attemptedQuestions * 100) : null,
        firstPassRate: firstAttempts.length ? Math.round(firstPasses / firstAttempts.length * 100) : null,
        bestScore,
        maxScore: course.totalQuestions * 3,
        attempts: history.length,
      },
      stages,
      scoreTrend: history.map((answer, index) => ({
        index: index + 1,
        questionId: answer.questionId,
        attempt: answer.attempt,
        score: answer.score,
        createdAt: answer.createdAt,
      })),
      reviewQuestions,
      review: {
        retryCount,
        improvedQuestions,
        strongestStage: strongestStage ? { id: strongestStage.id, title: strongestStage.title, masteryRate: strongestStage.masteryRate } : null,
        weakestStage: weakestStage ? { id: weakestStage.id, title: weakestStage.title, masteryRate: weakestStage.masteryRate } : null,
        nextAction,
      },
      questionReviews,
      recentAnswers: history.slice(-6).reverse().map((answer) => ({
        id: answer.id,
        questionId: answer.questionId,
        attempt: answer.attempt,
        score: answer.score,
        createdAt: answer.createdAt,
      })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("student_analytics_failed", error);
    return Response.json({ error: "学情数据暂时无法加载。" }, { status: 503 });
  }
}
