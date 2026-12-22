import { count } from "drizzle-orm";
import { getDb } from "@/db";
import { simulationSessions } from "@/db/schema";
import { simulationCases } from "@/data/simulation-case";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [row] = await getDb().select({ count: count() }).from(simulationSessions);
    return Response.json({ ok: true, storage: "sqlite", engine: "simulation-case.v1", sessions: row.count, cases: simulationCases.length });
  } catch (error) {
    console.error("health_check_failed", error);
    return Response.json({ ok: false, storage: "unavailable" }, { status: 503 });
  }
}
