import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { caseLibrary, defaultCaseId, type CaseDefinition } from "@/data/case-library";
import { getDb } from "@/db";
import { caseVersions } from "@/db/schema";

const text = z.string().trim().min(1).max(10000);
const id = z.string().regex(/^[A-Za-z0-9_-]{2,64}$/);
export const caseSchema = z.object({
  id, course: text, title: text, shortTitle: text, category: text, instructor: text, version: text,
  difficulty: z.enum(["基础", "进阶", "危重症"]), duration: text, targetLearners: text,
  status: z.enum(["published", "guided_review"]), mode: z.enum(["正式训练", "医学审核中·引导训练"]),
  description: text, objectives: z.array(text).min(1).max(30), reviewIssues: z.array(text).max(50),
  source: z.object({ file: text, sha256: z.string().regex(/^[a-f0-9]{64}$/), method: text }),
  disclaimer: text,
  stages: z.array(z.object({
    id, order: z.number().int().positive(), title: text, caseText: text,
    questions: z.array(z.object({
      id, order: z.number().int().positive(), question: text, standardAnswer: text,
      coreRequirements: text, hint: text, source: text,
      rubric: z.object({ criteria: z.array(z.object({ label: text, any: z.array(text).min(1).max(30) })).min(1).max(30), critical: z.array(text).max(30).optional() }).optional(),
    })).min(1).max(50),
  })).min(1).max(30),
}).superRefine((value, context) => {
  const ids = [value.id, ...value.stages.flatMap((stage, i) => {
    if (stage.order !== i + 1 || stage.questions.some((question, j) => question.order !== j + 1)) context.addIssue({ code: "custom", message: "阶段和题目 order 必须按数组顺序从 1 连续编号。" });
    return [stage.id, ...stage.questions.map((question) => question.id)];
  })];
  if (new Set(ids).size !== ids.length) context.addIssue({ code: "custom", message: "病例内的阶段和题目 ID 不得重复。" });
  const legacyQuestions = caseLibrary.find((item) => item.id === defaultCaseId)!.stages.flatMap((stage) => stage.questions);
  if (value.stages.some((stage) => stage.questions.some((question) => {
    if (question.rubric) return false;
    const legacy = value.id === defaultCaseId ? legacyQuestions.find((item) => item.id === question.id) : null;
    return !legacy || legacy.question !== question.question || legacy.standardAnswer !== question.standardAnswer || legacy.coreRequirements !== question.coreRequirements;
  }))) context.addIssue({ code: "custom", message: "新增或修改的题目必须提供评分 rubric；只有未改变的原发布题目可沿用旧规则。" });
});

export const questionsFor = (definition: CaseDefinition) => definition.stages.flatMap((stage) =>
  stage.questions.map((question) => ({ ...question, stageId: stage.id, stageTitle: stage.title, caseText: stage.caseText })),
);

export function caseSummary(definition: CaseDefinition) {
  const { stages, ...metadata } = definition;
  return { ...metadata, stages: stages.map(({ id, order, title, questions }) => ({ id, order, title, questionCount: questions.length })), totalQuestions: questionsFor(definition).length };
}

export async function loadCases() {
  const versions = await getDb().select().from(caseVersions).orderBy(desc(caseVersions.revision));
  const latest = new Map<string, typeof versions[number]>();
  for (const version of versions) if (!latest.has(version.caseId)) latest.set(version.caseId, version);
  const builtIns = caseLibrary.map((definition) => {
    const row = latest.get(definition.id);
    return { definition: row?.definition ?? definition, enabled: row?.enabled ?? true, revision: row?.revision ?? 0 };
  });
  return [...builtIns, ...[...latest.values()].filter((row) => !caseLibrary.some((definition) => definition.id === row.caseId)).map((row) => ({ definition: row.definition, enabled: row.enabled, revision: row.revision }))];
}

export async function loadCase(caseId: string) {
  return (await loadCases()).find((item) => item.definition.id === caseId) ?? null;
}

// Legacy sessions always retain the original published sepsis content, not a later teacher edit.
export function sessionDefinition(session: { caseSnapshot: CaseDefinition | null; caseId: string }) {
  const definition = session.caseSnapshot ?? caseLibrary.find((item) => item.id === session.caseId);
  if (!definition) throw new Error("病例快照不存在");
  return definition;
}

export async function caseAudit(caseId: string) {
  return getDb().select().from(caseVersions).where(eq(caseVersions.caseId, caseId)).orderBy(desc(caseVersions.revision));
}
