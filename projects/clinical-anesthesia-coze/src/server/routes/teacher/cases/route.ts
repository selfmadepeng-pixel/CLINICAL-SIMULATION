import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { caseAudit, caseSchema, loadCase } from "@/lib/cases";
import { getDb } from "@/db";
import { caseVersions } from "@/db/schema";

export const dynamic = "force-dynamic";
const payload = z.object({
  caseId: z.string().min(3).max(64), revision: z.number().int().nonnegative(),
  action: z.enum(["save", "publish", "enable", "disable"]), definition: caseSchema.optional(),
  newCase: z.boolean().optional(),
  note: z.string().trim().min(10, "请填写至少 10 字的变更或医学审核说明。").max(10000),
  resolutions: z.array(z.string().trim().min(10)).max(50).optional(),
  checks: z.object({ laterality: z.literal(true), age: z.literal(true), drugs: z.literal(true), anesthesia: z.literal(true), sources: z.literal(true) }).optional(),
});

export async function GET(request: Request) {
  const teacher = await requireRole(request, "teacher");
  if (!teacher) return Response.json({ error: "仅教师账号可访问。" }, { status: 403 });
  const caseId = new URL(request.url).searchParams.get("caseId") ?? "";
  const item = await loadCase(caseId);
  if (!item) return Response.json({ error: "病例不存在。" }, { status: 404 });
  const audit = await caseAudit(caseId);
  return Response.json({ ...item, audit: audit.map(({ definition, ...row }) => ({ ...row, version: definition.version, status: definition.status })) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  try {
    const teacher = await requireRole(request, "teacher");
    if (!teacher) return Response.json({ error: "仅教师账号可管理和审核病例。" }, { status: 403 });
    const parsed = payload.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "病例数据无效。" }, { status: 400 });
    const input = parsed.data;
    const existing = await loadCase(input.caseId);
    if (input.newCase && existing) return Response.json({ error: "病例 ID 已存在，请使用新的 ID 或进入已有病例管理。" }, { status: 409 });
    if ((existing?.revision ?? 0) !== input.revision) return Response.json({ error: "病例版本已更新，请重新加载后编辑。" }, { status: 409 });
    if ((!existing && input.action !== "save") || (input.action === "save" && !input.definition)) return Response.json({ error: "请提供完整病例数据。" }, { status: 400 });
    let definition = input.definition ?? existing!.definition;
    if (definition.id !== input.caseId) return Response.json({ error: "不允许修改已有病例 ID。" }, { status: 400 });
    if (input.action !== "save" && input.definition) return Response.json({ error: "请先保存病例修改，再执行审核或停用操作。" }, { status: 400 });
    const revision = input.revision + 1;
    if (input.action === "save") {
      definition = { ...definition, status: "guided_review", mode: "医学审核中·引导训练", version: `v${revision}-review`, reviewIssues: [...new Set([...(existing?.definition.reviewIssues ?? []), ...definition.reviewIssues, "本版本新增或修改内容待审核：患侧、年龄、药物名称/剂量、麻醉方案及来源依据。"])] };
    }
    if (input.action === "publish") {
      if (!input.checks || input.resolutions?.length !== definition.reviewIssues.length) return Response.json({ error: "必须完成高风险字段核查，并逐项填写风险处理依据，才可正式发布。" }, { status: 400 });
      definition = { ...definition, status: "published", mode: "正式训练", version: `v${revision}-approved`, reviewIssues: [] };
    }
    await getDb().insert(caseVersions).values({ id: crypto.randomUUID(), caseId: input.caseId, revision, definition, enabled: input.action === "disable" ? false : input.action === "enable" ? true : existing?.enabled ?? true, action: input.action, reviewerId: teacher.id, reviewNote: JSON.stringify({ note: input.note, checks: input.checks, issues: existing?.definition.reviewIssues ?? [], resolutions: input.resolutions }), createdAt: Date.now() });
    return Response.json({ caseId: input.caseId, revision });
  } catch (error) {
    console.error("case_management_failed", error);
    return Response.json({ error: "病例未保存，可能存在并发版本修改，请刷新后重试。" }, { status: 409 });
  }
}
