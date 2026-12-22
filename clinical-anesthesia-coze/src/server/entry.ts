import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleApi } from "./api";

const DIST_DIR = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || process.env.DEPLOY_RUN_PORT || 5000);

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".map": "application/json",
};

function serveStatic(req: http.IncomingMessage, res: http.ServerResponse) {
  let requested: string;
  try {
    requested = decodeURIComponent((req.url ?? "/").split("?")[0]);
  } catch {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Bad Request");
    return;
  }
  let filePath = path.resolve(DIST_DIR, `.${requested}`);
  if (!filePath.startsWith(DIST_DIR + path.sep) || !path.extname(filePath) || !fs.existsSync(filePath) || filePath.endsWith("server.mjs")) {
    filePath = path.join(DIST_DIR, "index.html");
  }
  const ext = path.extname(filePath);
  fs.readFile(filePath, (error, data) => {
    if (error) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }
    // 只有 vite 产物 /assets/ 带内容哈希可长缓存；public/ 下的图片等同名文件会随部署更新。
    const cacheControl = ext === ".html" || !requested.startsWith("/assets/")
      ? "no-cache"
      : "public, max-age=31536000, immutable";
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      "Cache-Control": cacheControl,
    });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  if ((req.url ?? "").startsWith("/api/")) {
    handleApi(req, res).catch((error) => {
      console.error("[server] unhandled error:", error);
      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "服务器内部错误" }));
      }
    });
    return;
  }
  serveStatic(req, res);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`[server] listening on http://0.0.0.0:${PORT}`);
  console.log(`[server] dist dir: ${DIST_DIR}`);
});

process.on("SIGTERM", () => server.close(() => process.exit(0)));
