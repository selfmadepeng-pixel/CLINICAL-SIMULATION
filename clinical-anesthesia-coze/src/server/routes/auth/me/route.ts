import { readAuthUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await readAuthUser(request);
    if (!user) return Response.json({ error: "未登录" }, { status: 401 });
    return Response.json({ user }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("auth_session_load_failed", error);
    return Response.json({ error: "登录状态暂时无法读取。" }, { status: 503 });
  }
}
