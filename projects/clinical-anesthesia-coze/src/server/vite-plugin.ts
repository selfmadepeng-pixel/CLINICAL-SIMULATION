import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin, ViteDevServer } from "vite";

type ApiModule = typeof import("./api");

function apiMiddleware(load: () => Promise<ApiModule>) {
  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (!(req.url ?? "").startsWith("/api/")) return next();
    load()
      .then(({ handleApi }) => handleApi(req, res))
      .catch((error) => {
        console.error("[coze-api] unhandled error:", error);
        if (!res.headersSent) {
          res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
          res.end(JSON.stringify({ error: "服务器内部错误" }));
        }
      });
  };
}

export function cozeApiPlugin(): Plugin {
  return {
    name: "coze-api",
    configureServer(server: ViteDevServer) {
      // ssrLoadModule resolves the "@/" alias and picks up server edits without a restart.
      server.middlewares.use(apiMiddleware(() => server.ssrLoadModule("/src/server/api.ts") as Promise<ApiModule>));
    },
  };
}
