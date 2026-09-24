import { clearAuthCookie, revokeAuthSession } from "@/lib/auth";

export async function POST(request: Request) {
  try {
    await revokeAuthSession(request);
    const headers = new Headers({ "Content-Type": "application/json; charset=utf-8" });
    clearAuthCookie(headers);
    headers.append("Set-Cookie", "nsmc_case_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
  } catch (error) {
    console.error("logout_failed", error);
    return Response.json({ error: "退出失败，请重试。" }, { status: 503 });
  }
}
