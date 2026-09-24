import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { createAuthSession, setAuthCookie, verifyPassword } from "@/lib/auth";

const loginSchema = z.object({
  username: z.string().trim().min(3).max(64),
  password: z.string().min(6).max(128),
});

export async function POST(request: Request) {
  try {
    const parsed = loginSchema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "请输入有效的账号和密码。" }, { status: 400 });
    const [user] = await getDb().select().from(users).where(eq(users.username, parsed.data.username)).limit(1);
    if (!user || !(await verifyPassword(parsed.data.password, user.passwordSalt, user.passwordHash))) {
      return Response.json({ error: "账号或密码错误。" }, { status: 401 });
    }

    const headers = new Headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    setAuthCookie(headers, await createAuthSession(user.id));
    return new Response(JSON.stringify({ user: { id: user.id, username: user.username, displayName: user.displayName, role: user.role } }), { status: 200, headers });
  } catch (error) {
    console.error("login_failed", error);
    return Response.json({ error: "登录服务暂时不可用，请稍后重试。" }, { status: 503 });
  }
}
