# 麻醉临境｜川北医学院临床麻醉学（扣子编程版）

标准 Vite + React + Node 工程，适配扣子编程的预览与部署流程；不依赖 Next.js、Cloudflare Worker 或 D1，数据保存在内置 SQLite 文件中，导入后无需配置数据库即可登录使用。

## 运行

```bash
pnpm install
pnpm dev        # http://localhost:5000
```

生产构建与启动：

```bash
pnpm build
pnpm start
```

## 演示账号

- 学生：`student_demo` / `Student@2026`
- 教师：`teacher_demo` / `Teacher@2026`

## 当前病例

四个病例均为医学审核中的指定研发预览，仅 `student_demo` 可进入：

- `HEM_SHOCK_001`：创伤失血性休克患者围术期麻醉管理
- `TENSION_PTX_SIM_001`：腹腔镜术中围术期气胸危机处理
- `LAST_SIM_001`：局麻药全身毒性危机识别与处置
- `FULL_STOMACH_RSI_SIM_001`：急诊剖宫产饱胃快速顺序诱导

每个病例使用六阶段流程：病例版本快照 + 当前资料 + 必需操作 + 强制判断依据 + 最多两轮 AI 助教反馈 + 状态变化 + 阶段确认 + 训练报告。软件不能替代医学教师审核，详见 `AGENTS.md`。
