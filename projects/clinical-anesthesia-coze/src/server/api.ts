import type { IncomingMessage, ServerResponse } from "node:http";
import * as answer from "./routes/answer/route";
import * as authLogin from "./routes/auth/login/route";
import * as authLogout from "./routes/auth/logout/route";
import * as authMe from "./routes/auth/me/route";
import * as cases from "./routes/cases/route";
import * as health from "./routes/health/route";
import * as reset from "./routes/reset/route";
import * as session from "./routes/session/route";
import * as simulationAction from "./routes/simulation/action/route";
import * as simulationCases from "./routes/simulation/cases/route";
import * as simulationCoach from "./routes/simulation/coach/route";
import * as simulationReport from "./routes/simulation/report/route";
import * as simulationSession from "./routes/simulation/session/route";
import * as simulationTeacher from "./routes/simulation/teacher/route";
import * as studentAnalytics from "./routes/student/analytics/route";
import * as teacherCases from "./routes/teacher/cases/route";
import * as teacherOverview from "./routes/teacher/overview/route";

type Handler = (request: Request) => Promise<Response> | Response;
type RouteModule = Partial<Record<"GET" | "POST", Handler>>;

const routes: Record<string, RouteModule> = {
  "/api/answer": answer,
  "/api/auth/login": authLogin,
  "/api/auth/logout": authLogout,
  "/api/auth/me": authMe,
  "/api/cases": cases,
  "/api/health": health,
  "/api/reset": reset,
  "/api/session": session,
  "/api/simulation/action": simulationAction,
  "/api/simulation/cases": simulationCases,
  "/api/simulation/coach": simulationCoach,
  "/api/simulation/report": simulationReport,
  "/api/simulation/session": simulationSession,
  "/api/simulation/teacher": simulationTeacher,
  "/api/student/analytics": studentAnalytics,
  "/api/teacher/cases": teacherCases,
  "/api/teacher/overview": teacherOverview,
};

// Cookies inside the Coze preview iframe can be dropped by the browser, so every
// cookie the API sets is mirrored into a response header and accepted back as a request header.
const HEADER_COOKIES: Record<string, string> = {
  nsmc_auth: "x-auth-token",
  nsmc_case_session: "x-case-session",
};

function firstHeader(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function isHttps(req: IncomingMessage) {
  const proto = firstHeader(req.headers["x-forwarded-proto"])?.split(",")[0]?.trim();
  return proto === "https" || Boolean((req.socket as { encrypted?: boolean }).encrypted);
}

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function toWebRequest(req: IncomingMessage, https: boolean) {
  const host = firstHeader(req.headers["x-forwarded-host"]) ?? req.headers.host ?? "localhost";
  const url = new URL(req.url ?? "/", `${https ? "https" : "http"}://${host}`);
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) value.forEach((item) => headers.append(key, item));
    else headers.set(key, value);
  }
  const cookieParts = (headers.get("cookie") ?? "").split(";").map((part) => part.trim()).filter(Boolean);
  const cookieNames = new Set(cookieParts.map((part) => part.split("=")[0]));
  for (const [cookie, header] of Object.entries(HEADER_COOKIES)) {
    const value = headers.get(header);
    if (value && !cookieNames.has(cookie)) cookieParts.push(`${cookie}=${encodeURIComponent(value)}`);
  }
  if (cookieParts.length) headers.set("cookie", cookieParts.join("; "));
  const method = (req.method ?? "GET").toUpperCase();
  const body = method === "GET" || method === "HEAD" ? undefined : await readBody(req);
  return new Request(url, { method, headers, body: body?.length ? new Uint8Array(body) : undefined });
}

async function sendWebResponse(res: ServerResponse, response: Response, https: boolean) {
  const setCookies = response.headers.getSetCookie();
  response.headers.forEach((value, key) => {
    if (key !== "set-cookie") res.setHeader(key, value);
  });
  if (setCookies.length) {
    res.setHeader("set-cookie", setCookies.map((cookie) => (https ? cookie : cookie.replace(/;\s*Secure/gi, ""))));
    for (const cookie of setCookies) {
      const [pair] = cookie.split(";");
      const [name, ...rest] = pair.trim().split("=");
      const header = HEADER_COOKIES[name];
      if (!header) continue;
      const cleared = /max-age=0/i.test(cookie);
      res.setHeader(header, cleared ? "" : decodeURIComponent(rest.join("=")));
    }
  }
  res.statusCode = response.status;
  res.end(Buffer.from(await response.arrayBuffer()));
}

export async function handleApi(req: IncomingMessage, res: ServerResponse) {
  const https = isHttps(req);
  const pathname = new URL(req.url ?? "/", "http://localhost").pathname.replace(/\/+$/, "");
  const route = routes[pathname];
  if (!route) {
    res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: "接口不存在。" }));
    return;
  }
  const method = (req.method ?? "GET").toUpperCase() as "GET" | "POST";
  const handler = route[method];
  if (!handler) {
    res.writeHead(405, { "Content-Type": "application/json; charset=utf-8", Allow: Object.keys(route).join(", ") });
    res.end(JSON.stringify({ error: "请求方法不支持。" }));
    return;
  }
  const response = await handler(await toWebRequest(req, https));
  await sendWebResponse(res, response, https);
}
