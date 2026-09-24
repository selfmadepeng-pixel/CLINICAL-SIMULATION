import { readAuthUser } from "@/lib/auth";
import { buildSimulationSnapshot } from "@/lib/simulation-state";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await readAuthUser(request);
    if (!user) return Response.json({ error: "请先登录。" }, { status: 401 });
    const sessionId = new URL(request.url).searchParams.get("sessionId");
    if (!sessionId) return Response.json({ error: "缺少训练会话标识。" }, { status: 400 });
    const snapshot = await buildSimulationSnapshot(sessionId, user);
    if (!snapshot.report) return Response.json({ error: "本轮训练尚未完成。" }, { status: 409 });
    return Response.json(snapshot, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("simulation_report_failed", error);
    const message = error instanceof Error ? error.message : "训练报告暂时无法读取。";
    return Response.json({ error: message }, { status: message.includes("不存在") ? 404 : 503 });
  }
}
