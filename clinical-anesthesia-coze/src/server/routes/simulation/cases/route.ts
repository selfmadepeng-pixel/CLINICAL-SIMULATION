import { readAuthUser } from "@/lib/auth";
import { availableSimulationCases } from "@/lib/simulation-state";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const user = await readAuthUser(request);
    if (!user) return Response.json({ error: "请先登录。" }, { status: 401 });
    return Response.json({ cases: availableSimulationCases(user) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("simulation_cases_failed", error);
    return Response.json({ error: "模拟病例暂时无法加载。" }, { status: 503 });
  }
}
