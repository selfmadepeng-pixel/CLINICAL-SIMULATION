import { readSessionId, setSessionCookie } from "@/lib/session";
import { buildState, createSession, findSession } from "@/lib/state";
import { z } from "zod";
import { requireRole } from "@/lib/auth";

export async function POST(request: Request) {
  try {
    const user = await requireRole(request, "student");
    if (!user) return Response.json({ error: "请使用学生账号登录。" }, { status: 401 });
    const parsed = z.object({ sessionId: z.string().uuid() }).safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "训练会话参数无效。" }, { status: 400 });
    const session = await findSession(readSessionId(request));
    if (!session || session.userId !== user.id || session.id !== parsed.data.sessionId) return Response.json({ error: "没有可重开的学习记录。" }, { status: 404 });
    const id = await createSession(user.id, session.caseId);
    const headers = new Headers({ "Cache-Control": "no-store" });
    setSessionCookie(headers, id);
    return Response.json(await buildState(id), { headers });
  } catch (error) {
    console.error("session_reset_failed", error);
    return Response.json({ error: "学习记录暂时无法重置。" }, { status: 503 });
  }
}
