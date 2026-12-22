## 项目概述

麻醉临境｜川北医学院临床麻醉学受控情境模拟平台。以病例版本快照、临床阶段、可执行动作、强制判断依据、最多两轮 AI 助教反馈和事件回放驱动训练，提供学生端（情境训练与复盘）和教师端（病例治理与审核、班级训练看板）。当前四个病例均为“医学审核中·指定研发预览”，软件不替代医学教师审核。

## 工作区结构

- **工作区根目录**：`/workspace/projects/`
- **技术项目根目录**：`/workspace/projects/clinical-anesthesia-coze/`
- **根 `.coze`**：`/workspace/projects/.coze`，`[subprojects].path = ["clinical-anesthesia-coze"]`
- **子项目 `.coze`**：`/workspace/projects/clinical-anesthesia-coze/.coze`
- `/workspace/projects/app` 是指向子项目的软链接

## 技术栈

- **框架**: React 19 + TypeScript 5.9
- **构建工具**: Vite 8（前端）+ esbuild（服务端打包为 `dist/server.mjs`）
- **样式**: Tailwind CSS 4 + shadcn/radix-ui 组件（`src/index.css`）
- **数据存储**: Node.js 24 内置 `node:sqlite` + `drizzle-orm`（sqlite-proxy 驱动），数据库文件 `.local-data/anesthesia.sqlite`，启动时自动建表并写入演示账号
- **API 层**: Vite dev server 中间件（开发/预览）与 Node http 服务（部署）共用 `src/server/api.ts`
- **包管理器**: pnpm
- **运行时**: Node.js 24

## 目录结构

```
clinical-anesthesia-coze/
├── .coze / .preview          # 平台配置（预览端口 5000）
├── index.html                # 入口 HTML
├── vite.config.ts            # Vite 配置（挂载 API 中间件，@ → src）
├── public/                   # favicon、登录与首页封面图
├── scripts/
│   ├── coze-preview-build.sh # 预览：安装依赖
│   ├── coze-preview-run.sh   # 预览：启动 Vite dev server（端口读 .preview）
│   ├── build.sh              # 部署：安装依赖 + vite build + 打包服务端
│   ├── build-server.mjs      # esbuild 打包 src/server/entry.ts
│   ├── run.sh                # 部署：node dist/server.mjs
│   └── test-simulation-engine.mjs
└── src/
    ├── main.tsx              # React 入口（安装 API token 桥）
    ├── App.tsx               # 主应用（登录、学生训练、教师看板）
    ├── index.css             # 全局样式
    ├── components/           # ui 基础组件（button/input/textarea，App.tsx 直接使用）
    ├── data/                 # 四个模拟病例定义（simulation-case.ts + additional-simulation-cases.ts）
    ├── db/                   # schema.ts（Drizzle 表定义）、bootstrap.ts（建表 SQL + 种子账号）、index.ts（SQLite 连接）
    ├── lib/                  # auth（认证）、simulation-engine（规则引擎）、simulation-state（会话持久化）、api-token-bridge、utils
    └── server/
        ├── api.ts            # 路由表 + Node ↔ Web Request/Response 适配
        ├── vite-plugin.ts    # 开发时挂载 /api/*
        ├── entry.ts          # 部署时的 http 服务（静态文件 + /api/*）
        └── routes/**/route.ts# 各接口实现（导出 GET/POST，入参 Request，返回 Response）
```

## API 路由

| 路由 | 方法 | 说明 |
|---|---|---|
| `/api/auth/login` | POST | 登录 |
| `/api/auth/me` | GET | 当前用户 |
| `/api/auth/logout` | POST | 退出 |
| `/api/simulation/cases` | GET | 可访问的模拟病例 |
| `/api/simulation/session` | GET/POST | 学生训练记录 / 打开或重开病例会话 |
| `/api/simulation/action` | POST | 执行操作卡或自由指令 |
| `/api/simulation/coach` | POST | 提交判断依据（最多两轮）或确认进入下一阶段 |
| `/api/simulation/report` | GET | 训练报告 |
| `/api/simulation/teacher` | GET | 教师训练看板 |
| `/api/health` | GET | 健康检查（模拟会话数、病例数） |

旧文字病例链路（`/api/cases`、`/api/session`、`/api/answer`、`/api/reset`、`/api/student/analytics`、`/api/teacher/cases`、`/api/teacher/overview`）已于 2026-12 随精简删除，其前端组件、`lib/cases|course|grader|session|state`、`data/case-data.json|case-library.ts` 与 `sessions`/`answers`/`case_versions` 三表一并移除；老库中残留的旧表无代码访问，可手工 DROP。教师端「医学审核」为只读展示，审核状态来自病例定义的 `reviewStatus` 静态字段，无写库入口。

新增接口：在 `src/server/routes/` 下新建 `route.ts` 并在 `src/server/api.ts` 的 `routes` 表中登记。

## 演示账号

- 学生：`student_demo` / `Student@2026`
- 教师：`teacher_demo` / `Teacher@2026`

## 运行与预览

- 开发预览：`pnpm dev`（端口 5000）
- 构建：`pnpm build`（tsc 类型检查 + vite build + esbuild 打包服务端）
- 生产启动：`pnpm start`（`node dist/server.mjs`，端口读 `PORT`/`DEPLOY_RUN_PORT`，默认 5000）
- 引擎回归：`pnpm test`

## 用户偏好与长期约束

- 不使用 Next.js、Vinext、React Server Components、Cloudflare Worker 或 D1
- 不自行补全未审核的药物剂量、目标参数或侵入性处置方向；教师端必须显示来源、版本与发布阻断项
- 保持现有页面和交互可运行，后续迭代不破坏 UI

## 常见问题和预防

- **登录依赖 token 桥**：服务端设置 `nsmc_auth` Cookie 时，会同时通过 `x-auth-token` 响应头下发；前端 `src/lib/api-token-bridge.ts` 存入 localStorage 并在后续 `/api/*` 请求头中回传。这样预览 iframe 拦截第三方 Cookie 时仍能保持登录。不要移除这一机制
- 非 https 请求会自动去掉 Cookie 的 `Secure` 属性（见 `src/server/api.ts`）
- **数据库表结构两处同步**：修改 `src/db/schema.ts` 时必须同步 `src/db/bootstrap.ts` 中的建表 SQL（均使用 `IF NOT EXISTS`，已存在的表需要手写 `ALTER TABLE`）
- 数据目录可用环境变量 `DATA_DIR` 覆盖；删除 `.local-data/` 即可重置全部训练数据（演示账号会自动重建）
- **数据目录只读回退**：`openSqlite()`（`src/db/index.ts`）按顺序尝试 `DATA_DIR`/`.local-data` 与系统临时目录（`os.tmpdir()/anesthesia-local-data`），首个可写路径生效。部署容器对应用目录只读时曾导致登录 503「登录服务暂时不可用」，靠此回退兜底；临时目录数据随容器重启丢失
- 部署环境若为无状态容器，重新部署会清空 `.local-data`；如需长期保存，可改为挂载持久目录并设置 `DATA_DIR`
- `node:sqlite` 在 Node 24 会打印 ExperimentalWarning，属正常现象
- **请求体上限**：`src/server/api.ts` 的 `readBody` 限制 64KB，超限返回 413；新增接口若需更大 body 需同步调整
- **静态缓存约定**（`src/server/entry.ts`）：仅 `/assets/` 下带内容哈希的 vite 产物长缓存（immutable），`public/` 图片与 html 均 `no-cache`，否则同名图片更新后客户端拿不到新图；`decodeURIComponent` 已兜底返回 400，畸形 URL 不会再打垮进程
- **模拟会话并发**：状态更新靠 `(session_id, sequence)`、`(session_id, request_id)` 唯一索引兜底幂等与冲突回滚；`expectedStateVersion` 不匹配返回 409，`updatedAt` 条件仅为辅助，未校验影响行数
- **口令散列**：单轮 SHA-256(salt:password)，种子账号 hash 硬编码在 `bootstrap.ts`；若升级为 scrypt/argon2 需同步替换种子 hash 并迁移存量用户
