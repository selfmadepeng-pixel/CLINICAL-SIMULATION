import { count } from "drizzle-orm";
import { getDb } from "@/db";
import { sessions } from "@/db/schema";
import caseData from "@/data/case-data.json";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [row] = await getDb().select({ count: count() }).from(sessions);
    return Response.json({ ok: true, storage: "sqlite", grading: "teacher-rubric-v1", sessions: row.count, sourceSha256: caseData.source.sha256 });
  } catch (error) {
    console.error("health_check_failed", error);
    return Response.json({ ok: false, storage: "unavailable" }, { status: 503 });
  }
}
