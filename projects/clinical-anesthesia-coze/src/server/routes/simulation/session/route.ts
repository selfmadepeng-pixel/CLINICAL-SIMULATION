import { z } from "zod";
import { requireRole } from "@/lib/auth";
import {
  buildSimulationSnapshot,
  createSimulationSession,
  findSimulationSession,
  latestActiveSimulationSession,
  latestSimulationSession,
  listSimulationSessions,
} from "@/lib/simulation-state";

export const dynamic = "force-dynamic";

const selectionSchema = z.object({
  caseId: z.string().trim().min(3).max(80),
  sessionId: z.string().uuid().optional(),
  restart: z.boolean().optional(),
});

export async function GET(request: Request) {
  try {
    const user = await requireRole(request, "student");
    if (!user) return Response.json({ error: "请使用学生账号登录。" }, { status: 401 });
    const requested = new URL(request.url).searchParams.get("sessionId");
    const session = requested ? await findSimulationSession(requested) : (await latestActiveSimulationSession(user.id)) ?? await latestSimulationSession(user.id);
    if (session && session.userId !== user.id) return Response.json({ error: "训练会话不存在。" }, { status: 404 });
    return Response.json({
      sessions: await listSimulationSessions(user.id),
      snapshot: session ? await buildSimulationSnapshot(session.id, user) : null,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("simulation_session_load_failed", error);
    return Response.json({ error: "模拟训练记录暂时无法加载。" }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireRole(request, "student");
    if (!user) return Response.json({ error: "请使用学生账号登录。" }, { status: 401 });
    const parsed = selectionSchema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "病例或训练会话参数无效。" }, { status: 400 });
    const input = parsed.data;
    let sessionId = input.sessionId;
    if (sessionId) {
      const session = await findSimulationSession(sessionId);
      if (!session || session.userId !== user.id || session.caseId !== input.caseId) return Response.json({ error: "训练记录不存在。" }, { status: 404 });
    } else if (!input.restart) {
      const active = await latestActiveSimulationSession(user.id, input.caseId);
      if (active) sessionId = active.id;
    }
    sessionId ??= await createSimulationSession(user, input.caseId);
    return Response.json({
      sessions: await listSimulationSessions(user.id),
      snapshot: await buildSimulationSnapshot(sessionId, user),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("simulation_session_open_failed", error);
    const message = error instanceof Error ? error.message : "训练会话暂时无法打开。";
    return Response.json({ error: message }, { status: message.includes("无权") ? 403 : 503 });
  }
}
