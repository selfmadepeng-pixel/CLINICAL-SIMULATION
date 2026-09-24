import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { submitSimulationCoachTurn } from "@/lib/simulation-state";

const coachSchema = z.object({
  sessionId: z.string().uuid(),
  requestId: z.string().uuid(),
  expectedStateVersion: z.number().int().nonnegative(),
  response: z.string().trim().min(2, "请写出判断依据后再提交。").max(1000).optional(),
  advance: z.literal(true).optional(),
}).refine((value) => Boolean(value.advance) !== Boolean(value.response), {
  message: "请提交判断依据，或确认进入下一阶段。",
});

export async function POST(request: Request) {
  try {
    const user = await requireRole(request, "student");
    if (!user) return Response.json({ error: "请使用学生账号登录。" }, { status: 401 });
    const parsed = coachSchema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "助教问答参数无效。" }, { status: 400 });
    return Response.json(await submitSimulationCoachTurn({ user, ...parsed.data }), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("simulation_coach_failed", error);
    const code = error instanceof Error && "code" in error ? (error as Error & { code?: string }).code : undefined;
    const message = error instanceof Error ? error.message : "助教反馈暂时无法生成。";
    const status = code === "STATE_CONFLICT" ? 409 : message.includes("不存在") ? 404 : message.includes("已结束") || message.includes("请先完成") ? 422 : 503;
    return Response.json({ error: message }, { status });
  }
}
