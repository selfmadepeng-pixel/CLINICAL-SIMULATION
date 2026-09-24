import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { answers, sessions, users } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { caseAudit, caseSummary, loadCase, questionsFor, sessionDefinition } from "@/lib/cases";
import { defaultCaseId } from "@/data/case-library";

export const dynamic = "force-dynamic";

const percent = (value: number, total: number) => total > 0 ? Math.round(value / total * 100) : 0;

export async function GET(request: Request) {
  try {
    const teacher = await requireRole(request, "teacher");
    if (!teacher) return Response.json({ error: "仅教师账号可访问。" }, { status: 403 });

    const db = getDb();
    const caseId = new URL(request.url).searchParams.get("caseId") ?? defaultCaseId;
    const item = await loadCase(caseId);
    if (!item) return Response.json({ error: "病例不存在。" }, { status: 404 });
    const [studentRows, sessionRows, answerRows] = await Promise.all([
      db.select({ id: users.id, username: users.username, displayName: users.displayName }).from(users).where(eq(users.role, "student")),
      db.select().from(sessions).where(eq(sessions.caseId, caseId)).orderBy(desc(sessions.createdAt)),
      db.select({ answer: answers }).from(answers).innerJoin(sessions, eq(answers.sessionId, sessions.id)).where(eq(sessions.caseId, caseId)).orderBy(desc(answers.createdAt)).then((rows) => rows.map((row) => row.answer)),
    ]);

    const definitions = new Map([item.definition, ...sessionRows.map(sessionDefinition), ...(await caseAudit(caseId)).map((row) => row.definition)].map((definition) => [definition.version, definition]));
    const requestedVersion = new URL(request.url).searchParams.get("version");
    const definition = definitions.get(requestedVersion ?? item.definition.version);
    if (!definition) return Response.json({ error: "病例版本不存在。" }, { status: 404 });
    const allQuestions = questionsFor(definition);
    const course = caseSummary(definition);
    const now = Date.now();
    const sevenDays = 7 * 24 * 60 * 60 * 1000;
    const sessionByUser = new Map<string | null, typeof sessionRows[number]>();
    for (const session of sessionRows) if (sessionDefinition(session).version === definition.version && !sessionByUser.has(session.userId)) sessionByUser.set(session.userId, session);
    const answersBySession = new Map<string, typeof answerRows>();
    for (const answer of answerRows) {
      const current = answersBySession.get(answer.sessionId) ?? [];
      current.push(answer);
      answersBySession.set(answer.sessionId, current);
    }

    const students = studentRows.map((student) => {
      const session = sessionByUser.get(student.id);
      const studentDefinition = session ? sessionDefinition(session) : definition;
      const studentQuestions = questionsFor(studentDefinition);
      const studentAnswers = session ? (answersBySession.get(session.id) ?? []) : [];
      const entriesByQuestion = new Map<string, typeof studentAnswers>();
      for (const answer of studentAnswers) {
        const current = entriesByQuestion.get(answer.questionId) ?? [];
        current.push(answer);
        entriesByQuestion.set(answer.questionId, current);
      }

      const questionSummaries = [...entriesByQuestion.entries()].map(([questionId, entries]) => {
        const question = studentQuestions.find((item) => item.id === questionId);
        const sortedEntries = [...entries].sort((a, b) => a.attempt - b.attempt || a.createdAt - b.createdAt);
        return {
          id: questionId,
          stageId: question?.stageId ?? "—",
          stageTitle: question?.stageTitle ?? "未匹配阶段",
          question: question?.question ?? questionId,
          attempts: sortedEntries.length,
          bestScore: Math.max(...sortedEntries.map((entry) => entry.score)),
          lastScore: sortedEntries.at(-1)?.score ?? 0,
          lastAnsweredAt: Math.max(...sortedEntries.map((entry) => entry.createdAt)),
          entries: sortedEntries.map((entry) => ({ id: entry.id, attempt: entry.attempt, score: entry.score, response: entry.response, feedback: entry.feedback, createdAt: entry.createdAt })),
        };
      }).sort((a, b) => b.lastAnsweredAt - a.lastAnsweredAt);

      const attemptedQuestions = questionSummaries.length;
      const masteredQuestions = questionSummaries.filter((question) => question.bestScore >= 2).length;
      const firstAttempts = studentAnswers.filter((answer) => answer.attempt === 1);
      const firstPasses = firstAttempts.filter((answer) => answer.score >= 2).length;
      const retries = studentAnswers.filter((answer) => answer.attempt > 1).length;
      const bestScore = questionSummaries.reduce((sum, question) => sum + question.bestScore, 0);
      const masteryRate = attemptedQuestions ? percent(masteredQuestions, attemptedQuestions) : null;
      const firstPassRate = firstAttempts.length ? percent(firstPasses, firstAttempts.length) : null;
      const completedCount = session?.currentQuestion ?? 0;
      const completed = session?.completed ?? false;
      const updatedAt = session?.updatedAt ?? null;
      const attentionReasons: string[] = [];
      if (!studentAnswers.length) attentionReasons.push("尚未开始");
      if (!completed && updatedAt && now - updatedAt > sevenDays) attentionReasons.push("学习停滞超过 7 天");
      if (attemptedQuestions >= 2 && masteryRate !== null && masteryRate < 60) attentionReasons.push("达标率低于 60%");
      if (retries >= 2) attentionReasons.push("二次作答较多");

      const stages = course.stages.map((stage) => {
        const stageQuestions = studentQuestions.filter((question) => question.stageId === stage.id);
        const stageSummaries = questionSummaries.filter((question) => question.stageId === stage.id);
        const stageMastered = stageSummaries.filter((question) => question.bestScore >= 2).length;
        const completedQuestions = stageQuestions.filter((question) => {
          const index = studentQuestions.findIndex((item) => item.id === question.id);
          return completed || completedCount > index;
        }).length;
        return { id: stage.id, title: stage.title, questionCount: stage.questionCount, completedQuestions, attemptedQuestions: stageSummaries.length, masteredQuestions: stageMastered, masteryRate: stageSummaries.length ? percent(stageMastered, stageSummaries.length) : null };
      });

      return {
        ...student,
        caseVersion: studentDefinition.version,
        trainingMode: studentDefinition.mode,
        sessionId: session?.id ?? null,
        completedCount,
        totalQuestions: studentQuestions.length,
        completed,
        answerCount: studentAnswers.length,
        attemptedQuestions,
        masteredQuestions,
        masteryRate,
        firstPassRate,
        retries,
        bestScore,
        maxScore: studentQuestions.length * 3,
        updatedAt,
        status: completed ? "completed" : !studentAnswers.length ? "not_started" : attentionReasons.length ? "attention" : "learning",
        attentionReasons,
        stages,
        questions: questionSummaries,
      };
    });

    const activeStudents = students.filter((student) => student.answerCount > 0);
    const completedStudents = students.filter((student) => student.completed);
    const totalCompletedQuestionSlots = students.reduce((sum, student) => sum + student.completedCount, 0);

    const stageDiagnostics = course.stages.map((stage) => {
      const rows = students.map((student) => student.stages.find((item) => item.id === stage.id)!);
      const attemptedQuestions = rows.reduce((sum, item) => sum + item.attemptedQuestions, 0);
      const masteredQuestions = rows.reduce((sum, item) => sum + item.masteredQuestions, 0);
      const completedQuestionSlots = rows.reduce((sum, item) => sum + item.completedQuestions, 0);
      const totalQuestionSlots = students.length * stage.questionCount;
      return { id: stage.id, title: stage.title, questionCount: stage.questionCount, studentsStarted: rows.filter((item) => item.attemptedQuestions > 0).length, completedQuestionSlots, totalQuestionSlots, completionRate: percent(completedQuestionSlots, totalQuestionSlots), attemptedQuestions, masteredQuestions, masteryRate: attemptedQuestions ? percent(masteredQuestions, attemptedQuestions) : null };
    });

    const questionDiagnostics = allQuestions.map((question) => {
      const records = students.map((student) => student.questions.find((item) => item.id === question.id)).filter((record): record is NonNullable<typeof record> => Boolean(record));
      const studentsAttempted = records.length;
      const attempts = records.reduce((sum, record) => sum + record.attempts, 0);
      const mastered = records.filter((record) => record.bestScore >= 2).length;
      const firstPasses = records.filter((record) => (record.entries.find((entry) => entry.attempt === 1)?.score ?? 0) >= 2).length;
      const retryingStudents = records.filter((record) => record.attempts > 1).length;
      const totalBestScore = records.reduce((sum, record) => sum + record.bestScore, 0);
      return { id: question.id, stageId: question.stageId, stageTitle: question.stageTitle, question: question.question, studentsAttempted, attempts, firstPassRate: studentsAttempted ? percent(firstPasses, studentsAttempted) : null, masteryRate: studentsAttempted ? percent(mastered, studentsAttempted) : null, retryRate: studentsAttempted ? percent(retryingStudents, studentsAttempted) : null, averageBestScore: studentsAttempted ? Math.round(totalBestScore / studentsAttempted * 10) / 10 : null };
    });

    const scoreDistribution = [
      { label: "未开始", count: students.filter((student) => !student.answerCount).length },
      { label: "低于 60%", count: activeStudents.filter((student) => student.bestScore / student.maxScore < 0.6).length },
      { label: "60%–79%", count: activeStudents.filter((student) => student.bestScore / student.maxScore >= 0.6 && student.bestScore / student.maxScore < 0.8).length },
      { label: "80% 及以上", count: activeStudents.filter((student) => student.bestScore / student.maxScore >= 0.8).length },
    ];

    return Response.json({
      generatedAt: now,
      case: { id: caseId, title: definition.title, version: definition.version, mode: definition.mode },
      availableVersions: [...definitions.values()].map((entry) => ({ version: entry.version, mode: entry.mode })),
      statisticsScope: "每名学生在所选病例及版本中的最新训练会话；历次会话保留用于复盘。医学审核中成绩仅为引导训练指标。",
      source: { storage: "SQLite", binding: "DB", engine: definition.status === "published" ? "teacher-rubric-v1" : "guided-rubric-v1" },
      course: { title: `${course.course} · ${course.title}`, version: course.version, totalQuestions: course.totalQuestions, stages: course.stages },
      totals: { students: students.length, activeStudents: activeStudents.length, completedStudents: completedStudents.length, answers: students.reduce((sum, student) => sum + student.answerCount, 0), classCompletionRate: percent(completedStudents.length, students.length), averageProgress: percent(totalCompletedQuestionSlots, students.reduce((sum, student) => sum + student.totalQuestions, 0)), averageBestScore: activeStudents.length ? Math.round(activeStudents.reduce((sum, student) => sum + student.bestScore, 0) / activeStudents.length * 10) / 10 : null, maxScore: allQuestions.length * 3 },
      students,
      stages: stageDiagnostics,
      questions: questionDiagnostics,
      scoreDistribution,
      attentionStudents: students.filter((student) => student.attentionReasons.length > 0).map((student) => ({ studentId: student.id, displayName: student.displayName, username: student.username, reasons: student.attentionReasons, completedCount: student.completedCount, totalQuestions: student.totalQuestions, masteryRate: student.masteryRate, updatedAt: student.updatedAt })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("teacher_overview_failed", error);
    return Response.json({ error: "教学数据暂时无法加载。" }, { status: 503 });
  }
}
