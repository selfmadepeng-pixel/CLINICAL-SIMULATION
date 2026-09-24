import { buildState, createSession, findSession, getOrCreateSession } from "@/lib/state";
import { readSessionId, setSessionCookie } from "@/lib/session";
import { requireRole } from "@/lib/auth";
import { loadCase } from "@/lib/cases";
import { z } from "zod";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await requireRole(request, "student");
    if (!user) return Response.json({ error: "请使用学生账号登录。" }, { status: 401 });
    const session = await getOrCreateSession(readSessionId(request), user.id);
    const headers = new Headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    if (session.created) setSessionCookie(headers, session.sessionId);
    return new Response(JSON.stringify(await buildState(session.sessionId)), { status: 200, headers });
  } catch (error) {
    console.error("session_load_failed", error);
    return Response.json({ error: "学习记录暂时无法加载，请稍后重试。" }, { status: 503 });
  }
}

const selectionSchema = z.object({ caseId: z.string().min(3).max(64), restart: z.boolean().optional(), sessionId: z.string().uuid().optional() });

export async function POST(request: Request) {
  try {
    const user = await requireRole(request, "student");
    if (!user) return Response.json({ error: "请使用学生账号登录。" }, { status: 401 });
    const parsed = selectionSchema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "病例选择参数无效。" }, { status: 400 });
    const item = await loadCase(parsed.data.caseId);
    if (!item?.enabled) return Response.json({ error: "病例不存在或已停用。" }, { status: 404 });
    let sessionId: string;
    if (parsed.data.sessionId) {
      const session = await findSession(parsed.data.sessionId);
      if (!session || session.userId !== user.id || session.caseId !== parsed.data.caseId) return Response.json({ error: "训练记录不存在。" }, { status: 404 });
      sessionId = session.id;
    } else {
      sessionId = parsed.data.restart ? await createSession(user.id, item.definition.id) : (await getOrCreateSession(null, user.id, item.definition.id)).sessionId;
    }
    const headers = new Headers({ "Cache-Control": "no-store" });
    setSessionCookie(headers, sessionId);
    return Response.json(await buildState(sessionId), { headers });
  } catch (error) {
    console.error("case_selection_failed", error);
    return Response.json({ error: "训练会话暂时无法打开。" }, { status: 503 });
  }
}
