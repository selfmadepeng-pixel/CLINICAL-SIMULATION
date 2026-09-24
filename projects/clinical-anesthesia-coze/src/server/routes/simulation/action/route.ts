import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { submitSimulationAction } from "@/lib/simulation-state";

const actionSchema = z.object({
  sessionId: z.string().uuid(),
  requestId: z.string().uuid(),
  expectedStateVersion: z.number().int().nonnegative(),
  actionId: z.string().trim().min(2).max(100).optional(),
  freeText: z.string().trim().min(2).max(1000).optional(),
}).refine((value) => Boolean(value.actionId) !== Boolean(value.freeText), {
  message: "请选择一个操作，或提交一条明确的自由指令。",
});

export async function POST(request: Request) {
  try {
    const user = await requireRole(request, "student");
    if (!user) return Response.json({ error: "请使用学生账号登录。" }, { status: 401 });
    const parsed = actionSchema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "操作参数无效。" }, { status: 400 });
    return Response.json(await submitSimulationAction({ user, ...parsed.data }), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("simulation_action_failed", error);
    const code = error instanceof Error && "code" in error ? (error as Error & { code?: string }).code : undefined;
    const message = error instanceof Error ? error.message : "操作暂时无法执行。";
    const status = code === "STATE_CONFLICT" ? 409 : message.includes("不存在") ? 404 : message.includes("已经") || message.includes("不在") || message.includes("结束") ? 422 : 503;
    return Response.json({ error: message }, { status });
  }
}
