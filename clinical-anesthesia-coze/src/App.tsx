import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookMarked,
  BookOpenCheck,
  Bot,
  BriefcaseMedical,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Eye,
  FileClock,
  FileSearch,
  GraduationCap,
  HeartPulse,
  History,
  Hospital,
  LayoutDashboard,
  ListTree,
  ListChecks,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  MessageSquareText,
  NotebookTabs,
  Pause,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Stethoscope,
  UserCheck,
  Users,
  Wifi,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

type AuthUser = { id: string; username: string; displayName: string; role: "student" | "teacher" };
type ReviewBlocker = { id: string; severity: "critical" | "high" | "medium"; field: string; issue?: string; requiredResolution?: string };
type CaseMeta = {
  schemaVersion: string;
  id: string;
  version: string;
  contentHash?: string;
  title: string;
  shortTitle: string;
  course: string;
  audience: string;
  duration: string;
  difficulty: string;
  mode: "guided" | "assessment";
  reviewStatus: string;
  studentAccess: string;
  description: string;
  objectives: string[];
  phases: Array<{ id: string; title: string }>;
  disclaimer: string;
  sources: Array<{ title: string; file?: string; sha256?: string; role: string }>;
  reviewBlockers: ReviewBlocker[];
};
type Vital = { label: string; value: string; trend: "stable" | "warning" | "critical" | "unknown" };
type SimulationEvent = {
  seq: number;
  type: "action_completed" | "node_completed" | "case_completed" | "clarification_required" | "coach_feedback" | "coach_answer_revealed";
  nodeId: string;
  actionId?: string;
  actionLabel?: string;
  virtualTime: number;
  feedback: string;
  visibleChanges: string[];
  revealedEvidence: string[];
  studentResponse?: string;
  coachTurn?: number;
  coachScore?: number;
  coachMaxScore?: number;
  referenceAnswer?: string;
};
type CoachAttempt = { turn: number; response: string; matchedActionIds: string[]; score: number; maxScore: number; feedback: string; completed: boolean; revealedAnswer: boolean; referenceAnswer?: string };
type SimulationSnapshot = {
  session: { id: string; caseId: string; caseVersion: string; stateVersion: number; eventSeq: number; virtualTime: number; status: "active" | "completed" | "paused_review"; progress: { completed: number; total: number } };
  case: CaseMeta;
  current: null | {
    id: string;
    phaseId: string;
    phaseTitle: string;
    title: string;
    scene: string;
    task: string;
    teaching?: {
      step: "observe" | "differentiate" | "decide" | "act" | "reassess" | "debrief";
      prompt: string;
      hint?: string;
      checkpoint?: string;
    };
    coach: null | { prompt: string; turnLimit: number; remainingTurns: number; available: boolean; completed: boolean; attempts: CoachAttempt[] };
    publicFacts: string[];
    discoveredEvidence: Array<{ id: string; label: string; value: string }>;
    vitals: Record<string, Vital>;
    actions: Array<{ id: string; label: string; category: string; description: string; durationMinutes: number; required: boolean; completed: boolean }>;
  };
  recentEvents: SimulationEvent[];
  report: null | { safetyStatus: string; points: number; applicable: number; coverage: number; coachPoints: number; coachApplicable: number; coachCoverage: number; overallScore: number; coachCompletedNodes: number; coachTotalNodes: number; coachTranscripts: Array<CoachAttempt & { nodeId: string; phaseTitle: string; prompt: string }>; completedPhases: number; totalPhases: number; safetyFailures: Array<{ eventSeq: number; gateId: string; label: string }>; coverageIssues: string[] };
};
type SessionSummary = { id: string; caseId: string; caseVersion: string; title: string; status: string; completed: number; total: number; updatedAt: number };
type StudentPayload = { sessions: SessionSummary[]; snapshot: SimulationSnapshot | null };
type TeacherSession = SessionSummary & {
  username: string;
  displayName: string;
  progressRate: number;
  eventSeq: number;
  virtualTime: number;
  currentPhaseId: string | null;
  currentPhaseTitle: string;
  currentTask: string;
  safetyFailureCount: number;
  coverageIssueCount: number;
  stalled: boolean;
  requiresAttention: boolean;
  createdAt: number;
  lastEvent: SimulationEvent | null;
  recentEvents: SimulationEvent[];
  report: SimulationSnapshot["report"];
};
type TeacherPayload = {
  generatedAt: number;
  cases: CaseMeta[];
  totals: {
    sessions: number;
    active: number;
    paused: number;
    completed: number;
    attention: number;
    stalled: number;
    uniqueStudents: number;
    averageProgress: number | null;
    averageVirtualTime: number | null;
    averageCoverage: number | null;
    safetyEvents: number;
    affectedStudents: number;
    reviewBlockers: number;
    publishedCases: number;
    inReviewCases: number;
  };
  sessions: TeacherSession[];
  safetyTypes: Array<{ gateId: string; label: string; count: number }>;
  phaseStats: Array<{ id: string; title: string; reached: number; completed: number }>;
  caseStats: Array<{ caseId: string; title: string; sessions: number; active: number; completed: number }>;
  coverageDistribution: Array<{ id: string; label: string; count: number }>;
};
type StudentView = "tasks" | "simulation" | "records" | "report";
type TeacherView = "dashboard" | "cases" | "review" | "monitor";

async function readJson<T>(response: Response): Promise<T> {
  const body = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(body.error ?? "请求失败");
  return body;
}

export default function Home() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch("/api/auth/me", { cache: "no-store" });
        if (response.ok) setUser((await readJson<{ user: AuthUser }>(response)).user);
      } catch {
        setError("登录状态暂时无法读取。");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function login(username: string, password: string) {
    setError("");
    const payload = await readJson<{ user: AuthUser }>(await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    }));
    setUser(payload.user);
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
  }

  if (loading) return <LoadingScreen />;
  if (!user) return <LoginScreen error={error} onLogin={login} />;
  if (user.role === "teacher") return <TeacherApp user={user} onLogout={logout} />;
  return <StudentApp user={user} onLogout={logout} />;
}

function StudentApp({ user, onLogout }: { user: AuthUser; onLogout: () => Promise<void> }) {
  const [cases, setCases] = useState<CaseMeta[]>([]);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [snapshot, setSnapshot] = useState<SimulationSnapshot | null>(null);
  const [view, setView] = useState<StudentView>("tasks");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [clarification, setClarification] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [casePayload, sessionPayload] = await Promise.all([
        readJson<{ cases: CaseMeta[] }>(await fetch("/api/simulation/cases", { cache: "no-store" })),
        readJson<StudentPayload>(await fetch("/api/simulation/session", { cache: "no-store" })),
      ]);
      setCases(casePayload.cases);
      setSessions(sessionPayload.sessions);
      setSnapshot(sessionPayload.snapshot);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "训练数据加载失败。");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      fetch("/api/simulation/cases", { cache: "no-store" }).then((response) => readJson<{ cases: CaseMeta[] }>(response)),
      fetch("/api/simulation/session", { cache: "no-store" }).then((response) => readJson<StudentPayload>(response)),
    ]).then(([casePayload, sessionPayload]) => {
      if (cancelled) return;
      setCases(casePayload.cases);
      setSessions(sessionPayload.sessions);
      setSnapshot(sessionPayload.snapshot);
    }).catch((reason: unknown) => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : "训练数据加载失败。");
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, []);

  async function openCase(caseId: string, options?: { restart?: boolean; sessionId?: string }) {
    setBusy(true);
    setError("");
    setClarification("");
    try {
      const payload = await readJson<StudentPayload>(await fetch("/api/simulation/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caseId, ...options }),
      }));
      setSessions(payload.sessions);
      setSnapshot(payload.snapshot);
      setView(payload.snapshot?.session.status === "completed" ? "report" : "simulation");
      requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "instant" }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "训练会话无法打开。");
    } finally {
      setBusy(false);
    }
  }

  async function submitAction(input: { actionId?: string; freeText?: string }) {
    if (!snapshot || busy) return;
    setBusy(true);
    setError("");
    setClarification("");
    try {
      const payload = await readJson<SimulationSnapshot & { clarification?: { message: string } | null }>(await fetch("/api/simulation/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: snapshot.session.id, requestId: crypto.randomUUID(), expectedStateVersion: snapshot.session.stateVersion, ...input }),
      }));
      setSnapshot(payload);
      if (payload.clarification) setClarification(payload.clarification.message);
      if (payload.session.status === "completed") {
        setView("report");
        const records = await readJson<StudentPayload>(await fetch("/api/simulation/session", { cache: "no-store" }));
        setSessions(records.sessions);
      }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "操作执行失败。";
      setError(message);
      if (message.includes("同步")) void load();
    } finally {
      setBusy(false);
    }
  }

  async function submitCoach(response: string) {
    if (!snapshot || busy) return;
    setBusy(true);
    setError("");
    try {
      const payload = await readJson<SimulationSnapshot>(await fetch("/api/simulation/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: snapshot.session.id, requestId: crypto.randomUUID(), expectedStateVersion: snapshot.session.stateVersion, response }),
      }));
      setSnapshot(payload);
      if (payload.session.status === "completed") {
        setView("report");
        const records = await readJson<StudentPayload>(await fetch("/api/simulation/session", { cache: "no-store" }));
        setSessions(records.sessions);
      }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "助教反馈生成失败。";
      setError(message);
      if (message.includes("同步")) void load();
    } finally {
      setBusy(false);
    }
  }

  async function advanceCoachStage() {
    if (!snapshot || busy) return;
    setBusy(true);
    setError("");
    try {
      const payload = await readJson<SimulationSnapshot>(await fetch("/api/simulation/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: snapshot.session.id, requestId: crypto.randomUUID(), expectedStateVersion: snapshot.session.stateVersion, advance: true }),
      }));
      setSnapshot(payload);
      if (payload.session.status === "completed") {
        setView("report");
        const records = await readJson<StudentPayload>(await fetch("/api/simulation/session", { cache: "no-store" }));
        setSessions(records.sessions);
      }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "暂时无法进入下一阶段。";
      setError(message);
      if (message.includes("同步")) void load();
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingScreen />;
  if (view === "simulation" && snapshot?.current) {
    return <SimulationWorkspace snapshot={snapshot} busy={busy} error={error} clarification={clarification} onBack={() => setView("tasks")} onAction={submitAction} onCoach={submitCoach} onAdvance={advanceCoachStage} />;
  }

  return <AppShell user={user} active={view} onNavigate={setView} onLogout={onLogout}>
    {error && <Notice tone="danger" title="当前操作未完成">{error}</Notice>}
    {view === "tasks" && <TaskCenter cases={cases} sessions={sessions} snapshot={snapshot} busy={busy} onOpen={openCase} />}
    {view === "records" && <TrainingRecords sessions={sessions} busy={busy} onOpen={openCase} />}
    {view === "report" && <TrainingReport snapshot={snapshot} onBack={() => setView("records")} onRestart={(caseId) => void openCase(caseId, { restart: true })} busy={busy} />}
  </AppShell>;
}

function TaskCenter({ cases, sessions, snapshot, busy, onOpen }: { cases: CaseMeta[]; sessions: SessionSummary[]; snapshot: SimulationSnapshot | null; busy: boolean; onOpen: (caseId: string, options?: { restart?: boolean; sessionId?: string }) => Promise<void> }) {
  const active = sessions.find((item) => item.status === "active");
  return <div className="app-content">
    <section className="task-hero">
      <div>
        <span className="eyebrow">CLINICAL SIMULATION</span>
        <h1>临床情境训练中心</h1>
        <p>通过观察、判断、操作、反馈和再评估推进病例。系统只呈现当前阶段已提供的信息，不补造医学参数。</p>
      </div>
      <div className="hero-status"><ShieldAlert /><span>研发预览</span><strong>医学参数未签审</strong></div>
    </section>

    {active && snapshot && <section className="resume-band">
      <div className="resume-icon"><Activity /></div>
      <div className="min-w-0 flex-1"><span>进行中的训练</span><h2>{snapshot.case.shortTitle}</h2><p>{snapshot.current?.phaseTitle ?? "等待生成报告"} · 已完成 {snapshot.session.progress.completed}/{snapshot.session.progress.total} 阶段</p></div>
      <Button className="h-11 bg-[#1f7a6d] hover:bg-[#17675d]" disabled={busy} onClick={() => void onOpen(active.caseId, { sessionId: active.id })}>继续训练<ArrowRight /></Button>
    </section>}

    <div className="section-heading"><div><span>可用任务</span><h2>病例训练</h2></div><p>{cases.length} 个病例可进入</p></div>
    <div className="case-grid">{cases.map((item) => {
      const latest = sessions.find((session) => session.caseId === item.id);
      return <article className="case-card" key={item.id}>
        <div className="case-card-scene"><Hospital /><span>{item.difficulty}</span><strong>{item.phases.length} 阶段</strong></div>
        <div className="case-card-body">
          <div className="status-row"><StatusBadge status={item.reviewStatus} /><span>{item.mode === "guided" ? "引导训练" : "正式考核"}</span></div>
          <h3>{item.title}</h3><p>{item.description}</p>
          <div className="case-facts"><span><Clock3 />{item.duration}</span><span><GraduationCap />{item.audience}</span></div>
          <div className="objective-list">{item.objectives.slice(0, 3).map((objective) => <span key={objective}><Check />{objective}</span>)}</div>
          <div className="case-card-footer"><small>{latest ? `最近进度 ${latest.completed}/${latest.total}` : "尚未开始"}</small><Button disabled={busy} onClick={() => void onOpen(item.id, latest?.status === "active" ? { sessionId: latest.id } : { restart: true })}>{latest?.status === "active" ? "继续" : "开始"}<Play /></Button></div>
        </div>
      </article>;
    })}</div>
    {cases.length === 0 && <EmptyState title="暂无可用病例" description="当前账号没有已发布或指定预览病例。" />}
  </div>;
}

function SimulationWorkspace({ snapshot, busy, error, clarification, onBack, onAction, onCoach, onAdvance }: { snapshot: SimulationSnapshot; busy: boolean; error: string; clarification: string; onBack: () => void; onAction: (input: { actionId?: string; freeText?: string }) => Promise<void>; onCoach: (response: string) => Promise<void>; onAdvance: () => Promise<void> }) {
  const [freeText, setFreeText] = useState("");
  const [coachText, setCoachText] = useState("");
  const [answerMode, setAnswerMode] = useState<"choices" | "reasoning">("choices");
  const [selectedAction, setSelectedAction] = useState<string | null>(null);
  const current = snapshot.current!;
  const previousNodeId = useRef(current.id);

  useEffect(() => {
    if (previousNodeId.current === current.id) return;
    previousNodeId.current = current.id;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const frame = window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [current.id]);

  const coach = current.coach;
  const latestCoachAttempt = coach?.attempts.at(-1);
  const requiredActionCount = current.actions.filter((item) => item.required).length;
  const completedRequiredActionCount = current.actions.filter((item) => item.required && item.completed).length;
  const actionGateCompleted = requiredActionCount === completedRequiredActionCount;
  const phaseIndex = snapshot.case.phases.findIndex((phase) => phase.id === current.phaseId);
  const isFinalPhase = phaseIndex === snapshot.case.phases.length - 1;
  const latest = snapshot.recentEvents.at(-1);
  const helpAction = current.actions.find((item) => item.id === "CALL_HELP" && !item.completed);
  const selectedActionItem = current.actions.find((item) => item.id === selectedAction) ?? null;
  const isPneumothorax = snapshot.case.id.includes("PTX");
  const reasoningSteps = [
    { id: "observe", label: "观察", detail: "读取趋势与情境" },
    { id: "differentiate", label: "鉴别", detail: "获取关键证据" },
    { id: "decide", label: "判断", detail: "提交诊断与依据" },
    { id: "act", label: "处置", detail: "执行优先行动" },
    { id: "reassess", label: "复评", detail: "确认反应与风险" },
    { id: "debrief", label: "复盘", detail: "整理推理链路" },
  ] as const;
  const currentTeachingStep = current.teaching?.step ?? "act";
  const actionGroups = current.actions
    .filter((item) => item.id !== helpAction?.id)
    .reduce<Array<{ category: string; items: typeof current.actions }>>((groups, item) => {
      const existing = groups.find((group) => group.category === item.category);
      if (existing) existing.items.push(item);
      else groups.push({ category: item.category, items: [item] });
      return groups;
    }, []);

  async function sendText() {
    const value = freeText.trim();
    if (!value) return;
    await onAction({ freeText: value });
    setFreeText("");
  }

  async function confirmSelectedAction() {
    if (!selectedAction) return;
    await onAction({ actionId: selectedAction });
    setSelectedAction(null);
  }

  async function sendCoachResponse() {
    const value = coachText.trim();
    if (!value || !coach || coach.completed) return;
    await onCoach(value);
    setCoachText("");
  }

  function scrollToCoach() {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("ai-coach-panel")?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
  }

  return <main className="simulation-shell">
    <header className="simulation-header">
      <Button variant="ghost" size="icon" onClick={onBack} aria-label="返回任务中心" className="text-slate-200 hover:bg-white/10 hover:text-white"><ArrowLeft /></Button>
      <div className="simulation-title"><HeartPulse /><span><strong>{snapshot.case.shortTitle}</strong><small>{current.phaseId} · {current.phaseTitle}</small></span></div>
      <div className="simulation-meta"><span><Clock3 />情境时间 {snapshot.session.virtualTime} 分钟</span><span className="preview-chip">研发预览</span></div>
    </header>

    <nav className="phase-rail" aria-label="病例阶段，可横向滚动查看" tabIndex={0}>
      {snapshot.case.phases.map((phase, index) => {
        const state = index < phaseIndex ? "complete" : index === phaseIndex ? "current" : "locked";
        return <div key={phase.id} className={`phase-step phase-${state}`}><span>{state === "complete" ? <Check /> : state === "locked" ? <LockKeyhole /> : index + 1}</span><div><small>{phase.id}</small><strong>{phase.title}</strong></div></div>;
      })}
    </nav>

    <div className="simulation-workspace">
      <aside className="clinical-context-panel">
        <section className="case-scene-image" role="img" aria-label="水彩风格手术室麻醉情境示意图">
          <div className="case-scene-scrim" />
          <div className="case-scene-label"><ScanLine /><span><small>当前观察重点</small><strong>{isPneumothorax ? "胸部、通气与循环" : "腹部、灌注与循环"}</strong></span></div>
          <div className="case-scene-phase"><span>{current.phaseId}</span><strong>{current.phaseTitle}</strong></div>
        </section>

        <section className="patient-status-card">
          <div className="context-section-heading">
            <div><span className="patient-heartbeat" aria-hidden="true"><HeartPulse /></span><span><small>患者状态</small><strong>生命体征与趋势</strong></span></div>
            <span className="ambient-ecg" aria-hidden="true">
              <span className="ambient-ecg-track">
                {[0, 1].map((segment) => (
                  <svg key={segment} viewBox="0 0 160 28" preserveAspectRatio="none">
                    <path d="M0 14H25L30 12L34 14H48L53 5L59 23L66 9L72 14H102L107 12L111 14H124L129 5L135 23L142 9L148 14H160" />
                  </svg>
                ))}
              </span>
            </span>
            <b>{snapshot.session.virtualTime}′</b>
          </div>
          <div className="patient-vitals" aria-label="当前生命体征摘要">
            {Object.entries(current.vitals).map(([key, vital]) => <div className={`patient-vital monitor-${vital.trend}`} key={key}><span>{vital.label}</span><strong>{vital.value}</strong><small>{vital.trend === "critical" ? "需优先处理" : vital.trend === "warning" ? "持续复评" : vital.trend === "unknown" ? "尚无数据" : "当前稳定"}</small></div>)}
          </div>
        </section>

        <section className="scene-brief-card">
          <div className="context-section-heading"><div><Stethoscope /><span><small>情境更新</small><strong>{current.title}</strong></span></div></div>
          <p>{current.scene}</p>
        </section>
      </aside>

      <section className="answer-workspace">
        <div className="answer-task-header">
          <div><span>当前任务</span><h1>{current.task}</h1><p>{current.teaching?.prompt ?? "选择当前最合理的行动，或提交你的临床判断。"}</p></div>
          <strong>{completedRequiredActionCount}/{requiredActionCount}<small>必需操作</small></strong>
        </div>

        <section className="reasoning-loop reasoning-loop-compact" aria-label="临床推理训练步骤">
          <ol>{reasoningSteps.map((step, index) => {
            const activeIndex = reasoningSteps.findIndex((item) => item.id === currentTeachingStep);
            const state = index < activeIndex ? "complete" : index === activeIndex ? "current" : "upcoming";
            return <li key={step.id} className={`reasoning-${state}`}><span>{state === "complete" ? <Check /> : index + 1}</span><div><strong>{step.label}</strong><small>{step.detail}</small></div></li>;
          })}</ol>
        </section>

        <div className="answer-mode-switch" role="tablist" aria-label="答题方式">
          <button type="button" role="tab" aria-selected={answerMode === "choices"} className={answerMode === "choices" ? "active" : ""} onClick={() => setAnswerMode("choices")}><ListChecks />操作选项</button>
          <button type="button" role="tab" aria-selected={answerMode === "reasoning"} className={answerMode === "reasoning" ? "active" : ""} onClick={() => setAnswerMode("reasoning")}><MessageSquareText />自由判断</button>
        </div>

        {answerMode === "choices" ? <div className="answer-choice-area">
          {helpAction && <button className="help-action" type="button" disabled={busy} onClick={() => void onAction({ actionId: helpAction.id })}><Siren /><span><strong>呼叫支援</strong><small>危机资源与团队协作</small></span><ChevronRight /></button>}
          <div className="action-groups">{actionGroups.map((group) => <section key={group.category} className="action-group"><div className="action-group-heading"><span>{categoryName(group.category)}</span><small>{group.items.filter((item) => item.completed).length}/{group.items.length}</small></div><div className="action-list">{group.items.map((item, index) => <button key={item.id} type="button" aria-pressed={selectedAction === item.id} className={`action-option action-${item.category} ${item.completed ? "action-complete" : ""} ${selectedAction === item.id ? "action-selected" : ""}`} disabled={busy || item.completed} onClick={() => setSelectedAction(item.id)}><span className="action-choice-marker">{item.completed ? <Check /> : index + 1}</span><span className="action-option-copy"><strong>{item.label}</strong><p>{item.description}</p><small><Clock3 />约 {item.durationMinutes} 分钟</small></span><ChevronRight className="action-chevron" /></button>)}</div></section>)}</div>
          <div className={`answer-submit-dock ${actionGateCompleted ? "answer-submit-reasoning" : ""}`}><div><span>{selectedActionItem ? "准备执行" : coach?.completed ? "阶段反馈已生成" : actionGateCompleted ? "操作门槛已完成" : "选择一个操作"}</span><strong>{selectedActionItem?.label ?? (coach?.completed ? "查看助教反馈并确认后进入下一阶段" : actionGateCompleted ? "请提交本节点的判断结论与依据" : "先比较选项，再提交本轮行动")}</strong></div>{actionGateCompleted && !selectedActionItem ? <Button disabled={busy} onClick={scrollToCoach}><MessageSquareText />{coach?.completed ? "查看并确认反馈" : "填写判断依据"}</Button> : <Button disabled={busy || !selectedActionItem} onClick={() => void confirmSelectedAction()}>{busy ? <LoaderCircle className="animate-spin" /> : <Send />}{busy ? "正在提交" : "确认执行"}</Button>}</div>
        </div> : <div className="free-command free-command-primary"><div><MessageSquareText /><span><strong>提交临床判断或明确指令</strong><small>写出动作与依据；无法映射到已审核动作时不会改变患者状态</small></span></div><Textarea value={freeText} onChange={(event) => setFreeText(event.target.value)} placeholder="例如：先手控通气评估阻力，并听诊双肺比较呼吸音，因为气道压升高且氧合下降需要区分回路、导管与患者因素。" disabled={busy} /><Button disabled={busy || freeText.trim().length < 2} onClick={() => void sendText()}>{busy ? <LoaderCircle className="animate-spin" /> : <Send />}提交判断</Button></div>}

        {(latest || error || clarification) && <section className="feedback-panel feedback-panel-primary">
          <div className="feedback-icon">{error ? <AlertTriangle /> : clarification ? <MessageSquareText /> : <CheckCircle2 />}</div>
          <div><span>{error ? "操作失败" : clarification ? "需要确认" : "行动反馈"}</span><p>{error || clarification || latest?.feedback}</p>{latest?.visibleChanges.length ? <small>{latest.visibleChanges.join(" · ")}</small> : null}</div>
        </section>}
      </section>

      <aside className="evidence-notebook">
        {coach && <section id="ai-coach-panel" className={`ai-coach-panel ${coach.available ? "coach-available" : "coach-locked"}`} aria-label="AI助教引导">
          <div className="ai-coach-heading"><span><Bot /></span><div><small>AI 助教 · 阶段推进门槛</small><strong>提交判断结论与依据</strong></div><b>{coach.completed ? "已完成" : coach.available ? `剩余 ${coach.remainingTurns} 轮` : "操作后解锁"}</b></div>
          <p className="ai-coach-question">{coach.prompt}</p>
          <div className="ai-coach-boundary"><ShieldCheck />仅依据当前病例规则反馈，不生成新的医学参数，也不代替临床教师审核。</div>
          <div className={`ai-coach-gate ${coach.available ? "gate-ready" : "gate-locked"}`}>{coach.available ? <CheckCircle2 /> : <LockKeyhole />}<span><strong>{coach.available ? "必需操作已完成" : `先完成必需操作 ${completedRequiredActionCount}/${requiredActionCount}`}</strong><small>{coach.available ? "提交本节点判断后才能进入下一阶段，最多两轮。" : "助教输入将在操作门槛完成后开放。"}</small></span></div>
          {coach.attempts.length > 0 && <div className="ai-coach-dialogue">{coach.attempts.map((attempt) => <article key={attempt.turn}>
            <div className="coach-student-message"><span>我的回答 · 第 {attempt.turn} 轮</span><p>{attempt.response}</p></div>
            <div className={`coach-feedback-message ${attempt.revealedAnswer ? "coach-revealed" : ""}`}><span><Bot />助教反馈 <b>{attempt.score}/{attempt.maxScore}</b></span><p>{attempt.feedback}</p></div>
          </article>)}</div>}
          {!coach.completed ? <div className="ai-coach-input"><Textarea value={coachText} onChange={(event) => setCoachText(event.target.value)} placeholder={coach.available ? "写出你的结论、关键证据、判断依据和下一步关注点……" : "完成本节点必需操作后开放"} disabled={busy || !coach.available} maxLength={1000} /><Button disabled={busy || !coach.available || coachText.trim().length < 2} onClick={() => void sendCoachResponse()}>{busy ? <LoaderCircle className="animate-spin" /> : <Send />}提交判断依据</Button></div> : <div className="ai-coach-complete"><CheckCircle2 /><span><strong>本节点推理反馈已生成</strong><small>先阅读反馈和参考要点，再确认进入下一阶段。</small></span></div>}
          {latestCoachAttempt?.revealedAnswer && latestCoachAttempt.referenceAnswer && <div className="ai-coach-reference"><BookOpenCheck /><div><span>当前病例参考判断与依据</span><p>{latestCoachAttempt.referenceAnswer}</p><small>参考要点来自当前病例已审核规则范围，不代表脱离情境的通用临床结论。</small></div></div>}
          {coach.completed && <Button className="ai-coach-advance" disabled={busy} onClick={() => void onAdvance()}>{busy ? <LoaderCircle className="animate-spin" /> : <ArrowRight />}{isFinalPhase ? "确认反馈，查看复盘" : "确认反馈，进入下一阶段"}</Button>}
        </section>}

        <div className="notebook-heading"><NotebookTabs /><div><span>证据笔记</span><strong>{current.discoveredEvidence.length} 条已获取</strong></div></div>

        <section className="evidence-section evidence-section-compact">{current.discoveredEvidence.length ? <div className="evidence-grid">{current.discoveredEvidence.map((evidence) => <article key={evidence.id}><span>{evidence.label}</span><p>{evidence.value}</p></article>)}</div> : <div className="empty-inline">完成评估、观察或沟通后，关键证据会归入这里。</div>}</section>

        <details className="notebook-details" open>
          <summary><FileSearch /><span>当前已知资料</span><b>{current.publicFacts.length}</b><ChevronRight /></summary>
          <div className="fact-list">{current.publicFacts.map((fact) => <div key={fact}><span /><p>{fact}</p></div>)}</div>
        </details>

        {current.teaching?.hint && <details className="coach-hint"><summary><MessageSquareText /><span><strong>申请教学提示</strong><small>按需展开，不提前泄露后续阶段</small></span><ChevronRight /></summary><p>{current.teaching.hint}</p></details>}

        <div className="notebook-checkpoint"><CheckCircle2 /><span><small>阶段检查点</small><strong>{current.teaching?.checkpoint ?? "完成当前任务后解锁下一阶段"}</strong></span></div>

        <details className="notebook-details timeline-drawer">
          <summary><ListTree /><span>事件记录</span><b>{snapshot.recentEvents.length}</b><ChevronRight /></summary>
          <EventTimeline events={snapshot.recentEvents} />
        </details>
      </aside>
    </div>
  </main>;
}

function EventTimeline({ events }: { events: SimulationEvent[] }) {
  return <section className="timeline-section"><div className="section-row"><h2><History />事件记录</h2><span>不可变回放</span></div>{events.length ? <ol>{[...events].reverse().map((event) => <li key={event.seq}><span>{event.seq}</span><div><strong>{event.actionLabel ?? eventTypeName(event.type)}</strong><p>{event.feedback}</p><small>情境时间 {event.virtualTime} 分钟</small></div></li>)}</ol> : <div className="empty-inline">尚未执行操作。</div>}</section>;
}

function TrainingRecords({ sessions, busy, onOpen }: { sessions: SessionSummary[]; busy: boolean; onOpen: (caseId: string, options?: { restart?: boolean; sessionId?: string }) => Promise<void> }) {
  return <div className="app-content"><div className="page-heading"><span>LEARNING HISTORY</span><h1>训练记录</h1><p>每一轮训练都保留病例版本快照和事件序列，可继续训练或查看完成报告。</p></div>
    {sessions.length ? <div className="record-list">{sessions.map((session) => <article key={session.id}><div className={`record-status ${session.status}`}><FileClock /></div><div className="min-w-0 flex-1"><div className="status-row"><StatusBadge status={session.status} /><span>{session.caseVersion}</span></div><h2>{session.title}</h2><p>阶段进度 {session.completed}/{session.total} · 更新于 {formatTime(session.updatedAt)}</p></div><Button variant="outline" disabled={busy} onClick={() => void onOpen(session.caseId, { sessionId: session.id })}>{session.status === "completed" ? "查看报告" : "继续训练"}<ChevronRight /></Button></article>)}</div> : <EmptyState title="还没有训练记录" description="从任务中心进入首个病例后，这里会保存训练与复盘入口。" />}
  </div>;
}

function TrainingReport({ snapshot, onBack, onRestart, busy }: { snapshot: SimulationSnapshot | null; onBack: () => void; onRestart: (caseId: string) => void; busy: boolean }) {
  if (!snapshot?.report) return <div className="app-content"><EmptyState title="暂无可查看的完整报告" description="完成一轮六阶段训练后，系统会生成事件回放和规则覆盖摘要。" /><Button variant="outline" className="mt-5" onClick={onBack}><ArrowLeft />返回训练记录</Button></div>;
  const report = snapshot.report;
  return <div className="app-content"><div className="report-header"><div><span>SIMULATION REPORT</span><h1>{snapshot.case.title}</h1><p>病例版本 {snapshot.session.caseVersion} · 情境用时 {snapshot.session.virtualTime} 分钟</p></div><StatusBadge status={report.safetyStatus} /></div>
    <Notice tone="warning" title="报告解释边界">以下分值来自病例已配置规则与助教关键词覆盖，不等同于临床正确性、正式课程成绩或医学教师签审。</Notice>
    <div className="report-score-hero"><div><span>训练综合分</span><strong>{report.overallScore}</strong><small>/ 100</small></div><p>{report.coachApplicable ? "操作规则覆盖占 70%，助教推理问答占 30%。" : "该历史会话按原操作规则覆盖度计分，不追溯加入助教分。"}安全事件单独展示，不被总分掩盖。</p></div>
    <div className="report-metrics"><div><span>阶段完成</span><strong>{report.completedPhases}/{report.totalPhases}</strong></div><div><span>操作覆盖</span><strong>{report.coverage}%</strong><small>{report.points}/{report.applicable} 点</small></div><div><span>推理问答</span><strong>{report.coachApplicable ? `${report.coachCoverage}%` : "未启用"}</strong><small>{report.coachApplicable ? `${report.coachCompletedNodes}/${report.coachTotalNodes} 节点` : "历史会话不追溯扣分"}</small></div><div><span>安全门禁</span><strong>{safetyName(report.safetyStatus)}</strong></div></div>
    <section className="report-coach-review"><div className="section-row"><h2><Bot />AI 助教问答复盘</h2><span>{report.coachTranscripts.length} 轮对话</span></div>{report.coachTranscripts.length ? <div className="coach-transcript-list">{report.coachTranscripts.map((entry) => <details key={`${entry.nodeId}-${entry.turn}`}><summary><span><small>{entry.phaseTitle} · 第 {entry.turn} 轮</small><strong>{entry.prompt}</strong></span><b>{entry.score}/{entry.maxScore}</b><ChevronRight /></summary><div><p><strong>学生判断：</strong>{entry.response}</p><p><strong>助教反馈：</strong>{entry.feedback}</p>{entry.revealedAnswer && <p className="reference-answer"><strong>系统展示参考要点：</strong>{entry.referenceAnswer}</p>}</div></details>)}</div> : <p className="empty-inline">{report.coachApplicable ? "本轮训练未提交助教问答。" : "该历史会话完成时尚未启用助教功能，不追溯计分。"}</p>}</section>
    <div className="report-grid"><section><h2><ShieldCheck />安全与遗漏</h2>{report.safetyFailures.length === 0 && report.coverageIssues.length === 0 ? <p className="empty-inline">当前规则未记录显式安全失败或片面处置。</p> : <div className="issue-list">{report.safetyFailures.map((item) => <div key={item.gateId}><AlertTriangle /><span><strong>{item.label}</strong><small>{item.gateId} · 事件 {item.eventSeq}</small></span></div>)}{report.coverageIssues.map((item) => <div key={item}><FileSearch /><span><strong>{item}</strong><small>需要结合事件序列复盘</small></span></div>)}</div>}</section><section><h2><History />行动回放</h2><EventTimeline events={snapshot.recentEvents} /></section></div>
    <div className="report-actions"><Button variant="outline" onClick={onBack}><ArrowLeft />返回记录</Button><Button disabled={busy} onClick={() => onRestart(snapshot.case.id)}><RotateCcw />开始新一轮</Button></div>
  </div>;
}

function AppShell({ user, active, onNavigate, onLogout, children }: { user: AuthUser; active: StudentView; onNavigate: (view: StudentView) => void; onLogout: () => Promise<void>; children: React.ReactNode }) {
  const nav: Array<{ id: StudentView; label: string; icon: React.ReactNode }> = [
    { id: "tasks", label: "任务中心", icon: <BookOpenCheck /> },
    { id: "records", label: "训练记录", icon: <History /> },
    { id: "report", label: "复盘报告", icon: <FileSearch /> },
  ];
  return <main className="app-shell"><header className="app-topbar"><button type="button" className="brand" onClick={() => onNavigate("tasks")}><span><HeartPulse /></span><div><strong>川北医学院临床麻醉学</strong><small>麻醉临境 · 学生端</small></div></button><div className="user-tools"><span className="mode-label">引导训练</span><span className="avatar">{user.displayName.slice(0, 1)}</span><Button variant="ghost" size="icon" onClick={() => void onLogout()} aria-label="退出登录" className="text-slate-300 hover:bg-white/10 hover:text-white"><LogOut /></Button></div></header><div className="app-layout"><aside className="app-sidebar"><nav>{nav.map((item) => <button key={item.id} type="button" className={active === item.id ? "active" : ""} onClick={() => onNavigate(item.id)}>{item.icon}<span>{item.label}</span></button>)}</nav><div className="sidebar-note"><ShieldAlert /><span>研发预览环境<br />不作为临床依据</span></div></aside><div className="app-main">{children}</div></div></main>;
}

function TeacherApp({ user, onLogout }: { user: AuthUser; onLogout: () => Promise<void> }) {
  const [data, setData] = useState<TeacherPayload | null>(null);
  const [active, setActive] = useState<TeacherView>("dashboard");
  const [selectedReviewCaseId, setSelectedReviewCaseId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async (quiet = false) => {
    if (!quiet) setRefreshing(true);
    setError("");
    try { setData(await readJson<TeacherPayload>(await fetch("/api/simulation/teacher", { cache: "no-store" }))); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "教师数据加载失败。"); }
    finally { setLoading(false); if (!quiet) setRefreshing(false); }
  }, []);
  useEffect(() => {
    let cancelled = false;
    void fetch("/api/simulation/teacher", { cache: "no-store" }).then((response) => readJson<TeacherPayload>(response))
      .then((payload) => { if (!cancelled) setData(payload); })
      .catch((reason: unknown) => { if (!cancelled) setError(reason instanceof Error ? reason.message : "教师数据加载失败。"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (active !== "monitor") return;
    const timer = window.setInterval(() => void load(true), 8_000);
    return () => window.clearInterval(timer);
  }, [active, load]);
  if (loading) return <LoadingScreen />;

  const headings: Record<TeacherView, { eyebrow: string; title: string; description: string }> = {
    dashboard: { eyebrow: "TEACHING OPERATIONS", title: "教学驾驶舱", description: "基于真实模拟事件查看训练进度、安全风险和待处理的医学审核事项。" },
    cases: { eyebrow: "CASE OPERATIONS", title: "病例管理", description: "统一查看学生权限、训练使用情况与发布状态。" },
    review: { eyebrow: "MEDICAL GOVERNANCE", title: "医学审核", description: "高风险字段必须完成来源核对和教师签审，软件不会自动批准医学内容。" },
    monitor: { eyebrow: "CLASSROOM LIVE", title: "课堂监控", description: "按真实事件序列跟踪进行中、需关注和已完成的模拟会话。" },
  };
  const heading = headings[active];
  const nav: Array<{ id: TeacherView; label: string; icon: React.ReactNode }> = [
    { id: "dashboard", label: "教学驾驶舱", icon: <LayoutDashboard /> },
    { id: "cases", label: "病例管理", icon: <BriefcaseMedical /> },
    { id: "review", label: "医学审核", icon: <ShieldCheck /> },
    { id: "monitor", label: "课堂监控", icon: <Radio /> },
  ];

  return <main className="teacher-shell"><header className="app-topbar"><button type="button" className="brand" onClick={() => setActive("dashboard")}><span><HeartPulse /></span><div><strong>川北医学院临床麻醉学</strong><small>麻醉临境 · 教师工作台</small></div></button><div className="user-tools"><span className="mode-label"><span className="mode-dot" />教学模式</span><span className="avatar">{user.displayName.slice(0, 1)}</span><Button variant="ghost" size="icon" onClick={() => void onLogout()} aria-label="退出登录" className="text-slate-300 hover:bg-white/10 hover:text-white"><LogOut /></Button></div></header><div className="teacher-layout-new"><aside className="teacher-sidebar-new"><nav>{nav.map((item) => <button key={item.id} type="button" className={active === item.id ? "active" : ""} onClick={() => setActive(item.id)}>{item.icon}<span>{item.label}</span>{item.id === "review" && data?.totals.reviewBlockers ? <small>{data.totals.reviewBlockers}</small> : null}{item.id === "monitor" && data?.totals.active ? <small>{data.totals.active}</small> : null}</button>)}</nav></aside><div className="teacher-main">
    <div className="teacher-heading"><div><span>{heading.eyebrow}</span><h1>{heading.title}</h1><p>{heading.description}</p></div><div className="teacher-heading-actions">{active === "monitor" && <span className="live-stamp"><Wifi />每 8 秒刷新</span>}<Button variant="outline" disabled={refreshing} onClick={() => void load()}>{refreshing ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}立即刷新</Button></div></div>
    {error && <Notice tone="danger" title="数据未加载">{error}</Notice>}
    {data && active === "dashboard" && <TeacherDashboard data={data} onNavigate={setActive} />}
    {data && active === "cases" && <CaseManagement data={data} onReview={(caseId) => { setSelectedReviewCaseId(caseId); setActive("review"); }} />}
    {data && active === "review" && <ReviewQueue data={data} selectedCaseId={selectedReviewCaseId} onSelect={setSelectedReviewCaseId} />}
    {data && active === "monitor" && <ClassroomMonitor data={data} />}
  </div></div></main>;
}

function TeacherDashboard({ data, onNavigate }: { data: TeacherPayload; onNavigate: (view: TeacherView) => void }) {
  const completionRate = data.totals.sessions ? Math.round(data.totals.completed / data.totals.sessions * 100) : 0;
  const activeSessions = data.sessions.filter((item) => item.status === "active").slice(0, 5);
  const recentCompleted = data.sessions.filter((item) => item.status === "completed").slice(0, 5);
  const maxDistribution = Math.max(1, ...data.coverageDistribution.map((item) => item.count));
  const phaseDenominator = Math.max(1, data.totals.sessions);

  return <div className="teacher-dashboard">
    <div className="dashboard-callout"><div><Radio /><span><strong>课堂监控</strong><small>{data.totals.active} 人正在训练 · {data.totals.attention} 个会话需关注</small></span></div><Button onClick={() => onNavigate("monitor")}><Eye />进入监控</Button></div>
    <section className="teacher-kpi-grid" aria-label="教学概览">
      <MetricCell icon={<UserCheck />} label="完成率" value={`${completionRate}%`} detail={`${data.totals.completed}/${data.totals.sessions} 个会话完成`} />
      <MetricCell icon={<BarChart3 />} label="平均规则覆盖度" value={formatNullable(data.totals.averageCoverage)} detail="仅已完成会话，不等同临床成绩" />
      <MetricCell icon={<Clock3 />} label="平均情境用时" value={data.totals.averageVirtualTime === null ? "—" : `${data.totals.averageVirtualTime}′`} detail="模拟引擎记录的虚拟时间" />
      <MetricCell icon={<ShieldAlert />} label="安全事件" value={String(data.totals.safetyEvents)} detail={`${data.totals.affectedStudents} 名学生受影响`} tone={data.totals.safetyEvents ? "danger" : "default"} />
    </section>

    <div className="teacher-ops-grid">
      <section className="teacher-panel teacher-live-panel"><PanelHeading icon={<Activity />} title="训练动态" meta={`${data.totals.active} 人进行中`} action={<button type="button" onClick={() => onNavigate("monitor")}>查看全部<ChevronRight /></button>} />
        <div className="teacher-live-columns"><div><h3>正在训练</h3>{activeSessions.length ? <div className="compact-session-list">{activeSessions.map((session) => <SessionDigest key={session.id} session={session} />)}</div> : <p className="teacher-empty-line">当前没有进行中的会话。</p>}</div><div><h3>最近完成</h3>{recentCompleted.length ? <div className="compact-session-list">{recentCompleted.map((session) => <SessionDigest key={session.id} session={session} />)}</div> : <p className="teacher-empty-line">当前没有已完成的会话。</p>}</div></div>
      </section>
      <section className="teacher-panel safety-overview"><PanelHeading icon={<ShieldAlert />} title="安全事件概览" />
        <div className="safety-numbers"><div><strong>{data.totals.safetyEvents}</strong><span>已记录事件</span></div><div><strong>{data.totals.attention}</strong><span>需关注会话</span></div><div><strong>{data.totals.affectedStudents}</strong><span>受影响学生</span></div></div>
        <h3>事件类型</h3>{data.safetyTypes.length ? <ul>{data.safetyTypes.map((item) => <li key={item.gateId}><span><i />{item.label}</span><strong>×{item.count}</strong></li>)}</ul> : <p className="teacher-empty-line">当前规则未记录显式安全失败。</p>}
      </section>
    </div>

    <section className="teacher-panel teaching-issues"><PanelHeading icon={<AlertCircle />} title="需要处理的教学问题" />
      <div><button type="button" onClick={() => onNavigate("monitor")}><Siren /><span><strong>需关注会话</strong><small>安全失败、审核暂停或 15 分钟无更新</small></span><b>{data.totals.attention}</b></button><button type="button" onClick={() => onNavigate("monitor")}><Pause /><span><strong>连接 / 进度异常</strong><small>当前进行中且 15 分钟无事件更新</small></span><b>{data.totals.stalled}</b></button><button type="button" onClick={() => onNavigate("review")}><ShieldCheck /><span><strong>病例与内容维护</strong><small>来源冲突、风险字段与发布检查</small></span><b>{data.totals.reviewBlockers}</b></button></div>
    </section>

    <div className="teacher-analysis-grid">
      <section className="teacher-panel"><PanelHeading icon={<ListChecks />} title="阶段推进概览" meta="按真实会话到达情况" />
        {data.phaseStats.length ? <div className="phase-progress-list">{data.phaseStats.map((phase, index) => <div key={`${phase.id}-${index}`}><div><span>{phase.title}</span><small>{phase.completed} 完成 / {phase.reached} 到达</small></div><div className="bar-track"><span style={{ width: `${Math.round(phase.reached / phaseDenominator * 100)}%` }} /></div></div>)}</div> : <p className="teacher-empty-line">暂无阶段数据。</p>}
      </section>
      <section className="teacher-panel"><PanelHeading icon={<BarChart3 />} title="规则覆盖分布" meta="已完成会话" />
        <div className="distribution-list">{data.coverageDistribution.map((bucket) => <div key={bucket.id}><span>{bucket.label}</span><div className="bar-track"><i style={{ width: `${Math.round(bucket.count / maxDistribution * 100)}%` }}>{bucket.count || ""}</i></div></div>)}</div><p className="metric-boundary">工程规则覆盖度仅反映已配置动作的命中情况，不代表临床能力评价。</p>
      </section>
    </div>
  </div>;
}

function MetricCell({ icon, label, value, detail, tone = "default" }: { icon: React.ReactNode; label: string; value: string; detail: string; tone?: "default" | "danger" }) {
  return <article className={`teacher-kpi ${tone === "danger" ? "teacher-kpi-danger" : ""}`}><div><span>{label}</span>{icon}</div><strong>{value}</strong><p>{detail}</p></article>;
}

function PanelHeading({ icon, title, meta, action }: { icon: React.ReactNode; title: string; meta?: string; action?: React.ReactNode }) {
  return <div className="teacher-panel-heading"><div>{icon}<h2>{title}</h2>{meta && <span>{meta}</span>}</div>{action}</div>;
}

function SessionDigest({ session }: { session: TeacherSession }) {
  return <article><span className="session-avatar">{session.displayName.slice(0, 1)}</span><div><strong>{session.displayName}</strong><small>{session.status === "completed" ? `覆盖度 ${session.report?.coverage ?? 0}%` : session.currentPhaseTitle}</small></div><b className={session.safetyFailureCount ? "danger-text" : ""}>{session.status === "completed" ? `${session.virtualTime}′` : `${session.progressRate}%`}</b></article>;
}

function CaseManagement({ data, onReview }: { data: TeacherPayload; onReview: (caseId: string) => void }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | "published" | "in_review">("all");
  const filtered = data.cases.filter((item) => {
    const matchesQuery = `${item.title}${item.shortTitle}${item.id}`.toLowerCase().includes(query.trim().toLowerCase());
    return matchesQuery && (status === "all" || item.reviewStatus === status);
  });
  const statsByCase = new Map(data.caseStats.map((item) => [item.caseId, item]));

  return <div>
    <div className="case-toolbar"><label><Search /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索病例名称或编号" aria-label="搜索病例" /></label><div className="case-status-filter" aria-label="病例状态筛选">{([['all', '全部'], ['published', '已发布'], ['in_review', '审核中']] as const).map(([id, label]) => <button key={id} type="button" className={status === id ? "active" : ""} onClick={() => setStatus(id)}>{label}</button>)}</div><span>{filtered.length} / {data.cases.length} 个病例</span></div>
    <Notice tone="warning" title="内容创建边界">当前病例来源仍需医学教师复核。本页面只管理已有病例，不会自动补写年龄、患侧、药物剂量、麻醉方案或患者转归。</Notice>
    {filtered.length ? <div className="case-management-table"><table><thead><tr><th>病例名称</th><th>阶段</th><th>难度</th><th>学生权限</th><th>审核状态</th><th>发布阻断</th><th>训练使用</th><th>操作</th></tr></thead><tbody>{filtered.map((item) => { const stats = statsByCase.get(item.id); return <tr key={item.id}><td><strong>{item.title}</strong><small>{item.id} · {item.shortTitle}</small></td><td>{item.phases.length}</td><td>{item.difficulty}</td><td>{accessName(item.studentAccess)}</td><td><StatusBadge status={item.reviewStatus} /></td><td><span className={item.reviewBlockers.length ? "conflict-count" : "clear-count"}>{item.reviewBlockers.length ? `${item.reviewBlockers.length} 项待确认` : "无阻断"}</span></td><td>{stats?.sessions ?? 0} 次<small>{stats?.active ?? 0} 进行中</small></td><td><Button variant="outline" size="sm" onClick={() => onReview(item.id)}><ShieldCheck />查看审核</Button></td></tr>; })}</tbody></table></div> : <EmptyState title="没有符合条件的病例" description="调整搜索词或状态筛选后重试。" />}
  </div>;
}

function ReviewQueue({ data, selectedCaseId, onSelect }: { data: TeacherPayload; selectedCaseId: string | null; onSelect: (caseId: string) => void }) {
  const selectedId = selectedCaseId && data.cases.some((item) => item.id === selectedCaseId) ? selectedCaseId : data.cases[0]?.id ?? "";
  const selected = data.cases.find((item) => item.id === selectedId) ?? data.cases[0];
  const critical = data.cases.reduce((sum, item) => sum + item.reviewBlockers.filter((blocker) => blocker.severity === "critical").length, 0);
  const high = data.cases.reduce((sum, item) => sum + item.reviewBlockers.filter((blocker) => blocker.severity === "high").length, 0);
  if (!selected) return <EmptyState title="暂无病例" description="当前没有可供医学审核的模拟病例。" />;

  return <div className="review-workspace"><section className="review-queue-panel"><PanelHeading icon={<BookMarked />} title="审核队列" meta={`${data.totals.reviewBlockers} 项阻断`} /><div className="review-summary"><span><strong>{critical}</strong>严重</span><span><strong>{high}</strong>高风险</span><span><strong>{data.cases.length}</strong>病例</span></div><div className="review-case-list">{data.cases.map((item) => <button key={item.id} type="button" className={selected.id === item.id ? "active" : ""} onClick={() => onSelect(item.id)}><span><strong>{item.shortTitle}</strong><small>{statusName(item.reviewStatus)}</small></span><b>{item.reviewBlockers.length}</b></button>)}</div></section><div className="review-detail"><GovernancePanel item={selected} /></div></div>;
}

function GovernancePanel({ item }: { item: CaseMeta }) {
  return <div className="governance-grid"><section className="governance-main"><div className="governance-title"><div><StatusBadge status={item.reviewStatus} /><span>{item.id}</span></div><h2>{item.title}</h2><p>{item.description}</p></div>
    <div className="governance-section"><div className="section-row"><h3><ShieldAlert />发布阻断项</h3><span>{item.reviewBlockers.length} 项</span></div>{item.reviewBlockers.length ? <div className="blocker-list">{item.reviewBlockers.map((blocker) => <article key={blocker.id}><span className={`severity severity-${blocker.severity}`}>{severityName(blocker.severity)}</span><div><small>{blocker.id} · {blocker.field}</small><strong>{blocker.issue}</strong><p>{blocker.requiredResolution}</p></div></article>)}</div> : <p className="teacher-empty-line">当前版本没有登记发布阻断项，仍需按课程发布流程完成签审。</p>}</div>
    <div className="publish-gate"><LockKeyhole /><div><strong>{item.reviewBlockers.length ? "正式发布已锁定" : "等待教师签审"}</strong><p>医学审核必须保留来源、处理意见和版本记录。软件不会把勾选、自动规则或工程测试视为医学批准。</p></div><Button disabled>发布病例</Button></div></section>
    <aside className="governance-side"><section><h3>阶段主链路</h3><ol>{item.phases.map((phase, index) => <li key={phase.id}><span>{index + 1}</span><div><small>{phase.id}</small><strong>{phase.title}</strong></div></li>)}</ol></section><section><h3>资料来源</h3><div className="source-list">{item.sources.map((source) => <article key={source.title}><FileSearch /><div><strong>{source.title}</strong><p>{source.role}</p>{source.sha256 && <small>SHA-256 {source.sha256.slice(0, 12)}...</small>}</div></article>)}</div></section></aside></div>;
}

function ClassroomMonitor({ data }: { data: TeacherPayload }) {
  const [filter, setFilter] = useState<"attention" | "active" | "completed" | "all">("attention");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const filtered = data.sessions.filter((session) => filter === "all" || (filter === "attention" ? session.requiresAttention : session.status === filter));
  const selected = selectedId ? data.sessions.find((session) => session.id === selectedId) ?? null : null;
  const tabs = [
    { id: "attention" as const, label: "需要关注", count: data.totals.attention, icon: <Siren /> },
    { id: "active" as const, label: "进行中", count: data.totals.active, icon: <Radio /> },
    { id: "completed" as const, label: "已完成", count: data.totals.completed, icon: <CheckCircle2 /> },
    { id: "all" as const, label: "全部会话", count: data.totals.sessions, icon: <Users /> },
  ];

  return <div className="classroom-monitor">
    <section className="monitor-summary-grid"><MetricCell icon={<Radio />} label="进行中" value={String(data.totals.active)} detail="当前状态为 active" /><MetricCell icon={<Pause />} label="已暂停" value={String(data.totals.paused)} detail="等待审核或人工处理" /><MetricCell icon={<Siren />} label="需要关注" value={String(data.totals.attention)} detail="安全、暂停或长时间无更新" tone={data.totals.attention ? "danger" : "default"} /><MetricCell icon={<CheckCircle2 />} label="已完成" value={String(data.totals.completed)} detail="可查看事件与复盘摘要" /><MetricCell icon={<ShieldAlert />} label="安全事件" value={String(data.totals.safetyEvents)} detail="规则明确记录的失败事件" tone={data.totals.safetyEvents ? "danger" : "default"} /><MetricCell icon={<Activity />} label="平均进度" value={data.totals.averageProgress === null ? "—" : `${data.totals.averageProgress}%`} detail={`更新于 ${formatClock(data.generatedAt)}`} /></section>
    <div className="monitor-tabs" role="tablist" aria-label="课堂会话筛选">{tabs.map((tab) => <button key={tab.id} type="button" role="tab" aria-selected={filter === tab.id} className={filter === tab.id ? "active" : ""} onClick={() => { setFilter(tab.id); setSelectedId(null); }}>{tab.icon}<span>{tab.label}</span><b>{tab.count}</b></button>)}</div>
    <div className="monitor-workspace"><section className="monitor-session-list">{filtered.length ? filtered.map((session) => <button key={session.id} type="button" className={selected?.id === session.id ? "active" : ""} onClick={() => setSelectedId(session.id)}><span className="session-avatar">{session.displayName.slice(0, 1)}</span><div><span><strong>{session.displayName}</strong><StatusBadge status={session.status} /></span><p>{session.currentPhaseTitle} · {session.currentTask}</p><div className="session-progress"><i><b style={{ width: `${session.progressRate}%` }} /></i><small>{session.completed}/{session.total} 阶段 · {session.progressRate}%</small></div></div><aside>{session.safetyFailureCount > 0 && <span className="session-alert"><ShieldAlert />安全 ×{session.safetyFailureCount}</span>}<small>{formatRelativeUpdate(session.updatedAt)}</small></aside></button>) : <EmptyState title="当前筛选下没有会话" description="切换上方标签可查看其他训练状态。" />}</section></div>
    {selected && <SessionInspector session={selected} onClose={() => setSelectedId(null)} />}
  </div>;
}

function SessionInspector({ session, onClose }: { session: TeacherSession; onClose: () => void }) {
  useEffect(() => {
    function handleKey(event: KeyboardEvent) { if (event.key === "Escape") onClose(); }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);
  return <div className="session-modal-backdrop" role="dialog" aria-modal="true" aria-label="会话详情" onClick={onClose}>
    <aside className="session-inspector session-modal" onClick={(event) => event.stopPropagation()}><div className="inspector-heading"><div><span>会话详情</span><h2>{session.displayName}</h2><p>{session.title} · {session.caseVersion}</p></div><div className="inspector-heading-tools"><StatusBadge status={session.status} /><button type="button" className="session-modal-close" onClick={onClose} aria-label="关闭"><X /></button></div></div><dl><div><dt>当前阶段</dt><dd>{session.currentPhaseTitle}</dd></div><div><dt>情境用时</dt><dd>{session.virtualTime} 分钟</dd></div><div><dt>事件序列</dt><dd>{session.eventSeq}</dd></div><div><dt>最近更新</dt><dd>{formatTime(session.updatedAt)}</dd></div></dl>
    {(session.safetyFailureCount > 0 || session.coverageIssueCount > 0) && <div className="inspector-warning"><AlertTriangle /><span><strong>需要复盘</strong><small>{session.safetyFailureCount} 个安全事件 · {session.coverageIssueCount} 个覆盖问题</small></span></div>}
    <section><h3>最近事件</h3>{session.recentEvents.length ? <ol className="inspector-events">{session.recentEvents.map((event) => <li key={event.seq}><span>{event.seq}</span><div><strong>{event.actionLabel ?? eventTypeName(event.type)}</strong><p>{event.feedback}</p><small>情境时间 {event.virtualTime} 分钟</small></div></li>)}</ol> : <p className="teacher-empty-line">尚未生成事件。</p>}</section>
    {session.report && <section className="inspector-report"><h3>完成摘要</h3><div><span>规则覆盖度<strong>{session.report.coverage}%</strong></span><span>阶段完成<strong>{session.report.completedPhases}/{session.report.totalPhases}</strong></span><span>安全门禁<strong>{safetyName(session.report.safetyStatus)}</strong></span></div><p>该摘要是工程规则覆盖结果，不等同于医学教师评分。</p></section>}
  </aside></div>;
}

function LoginScreen({ error, onLogin }: { error: string; onLogin: (username: string, password: string) => Promise<void> }) {
  const [role, setRole] = useState<"student" | "teacher">("student");
  const [username, setUsername] = useState("student_demo");
  const [password, setPassword] = useState("Student@2026");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(error);
  function choose(next: "student" | "teacher") { setRole(next); setUsername(next === "student" ? "student_demo" : "teacher_demo"); setPassword(next === "student" ? "Student@2026" : "Teacher@2026"); setMessage(""); }
  async function submit(event: React.FormEvent) { event.preventDefault(); setBusy(true); setMessage(""); try { await onLogin(username, password); } catch (reason) { setMessage(reason instanceof Error ? reason.message : "登录失败。"); } finally { setBusy(false); } }
  return <main className="login-page"><section className="login-brand"><div className="brand-lockup"><span><HeartPulse /></span><div><strong>川北医学院临床麻醉学</strong><small>麻醉临境 · Clinical Simulation</small></div></div><div className="login-copy"><span>CONTROLLED CLINICAL SIMULATION</span><h1>从临床情境中<br />练习判断与协作</h1><p>训练由病例版本、阶段状态、可执行动作和事件回放共同驱动。未审核的医学参数不会进入正式评分。</p></div><div className="login-flow">{["观察", "判断", "行动", "再评估"].map((item, index) => <span key={item}><strong>{index + 1}</strong>{item}</span>)}</div></section><section className="login-form-wrap"><form className="login-form" onSubmit={submit}><div><span className="eyebrow">WELCOME BACK</span><h2>进入教学平台</h2><p>选择角色后使用演示账号进入当前原型。</p></div><div className="role-switch"><button type="button" className={role === "student" ? "active" : ""} onClick={() => choose("student")}><GraduationCap /><span><strong>学生端</strong><small>情境训练与复盘</small></span></button><button type="button" className={role === "teacher" ? "active" : ""} onClick={() => choose("teacher")}><Stethoscope /><span><strong>教师端</strong><small>病例治理与审核</small></span></button></div><label><span>账号</span><Input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" /></label><label><span>密码</span><Input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" /></label>{message && <p className="form-error"><AlertTriangle />{message}</p>}<Button size="lg" className="h-12 w-full bg-[#123b5d] hover:bg-[#0c304e]" disabled={busy}>{busy ? <LoaderCircle className="animate-spin" /> : <ArrowRight />}{busy ? "正在进入" : "登录平台"}</Button><small className="login-disclaimer">研发预览环境。内容不作为临床诊疗依据。</small></form></section></main>;
}

function Notice({ tone, title, children }: { tone: "warning" | "danger"; title: string; children: React.ReactNode }) { return <div className={`notice notice-${tone}`}><AlertTriangle /><div><strong>{title}</strong><p>{children}</p></div></div>; }
function StatusBadge({ status }: { status: string }) { return <span className={`status-badge status-${status}`}>{statusName(status)}</span>; }
function EmptyState({ title, description }: { title: string; description: string }) { return <section className="empty-state"><FileSearch /><h2>{title}</h2><p>{description}</p></section>; }
function LoadingScreen() { return <main className="loading-screen"><HeartPulse /><LoaderCircle className="animate-spin" /><p>正在连接临床模拟环境</p></main>; }
function categoryName(category: string) { return ({ observe: "观察", assess: "评估", prepare: "准备", communicate: "沟通", treat: "处置", reassess: "再评估", handoff: "交接", wait: "等待" } as Record<string, string>)[category] ?? category; }
function eventTypeName(type: SimulationEvent["type"]) { return ({ action_completed: "操作完成", node_completed: "阶段完成", case_completed: "训练完成", clarification_required: "指令待确认", coach_feedback: "助教反馈", coach_answer_revealed: "助教参考要点" } as const)[type]; }
function statusName(status: string) { return ({ in_review: "医学审核中", draft: "草稿", approved: "已审核", published: "已发布", active: "进行中", completed: "已完成", paused_review: "暂停审核", pending: "待完成", passed: "通过", failed: "未通过", evidence_insufficient: "证据不足" } as Record<string, string>)[status] ?? status; }
function accessName(status: string) { return ({ published: "正式开放", designated_preview: "指定预览", teacher_only: "仅教师" } as Record<string, string>)[status] ?? status; }
function severityName(severity: ReviewBlocker["severity"]) { return ({ critical: "严重", high: "高风险", medium: "一般" } as const)[severity]; }
function safetyName(status: string) { return statusName(status); }
function formatNullable(value: number | null) { return value === null ? "—" : String(value); }
function formatTime(value: number) { return new Date(value).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }); }
function formatClock(value: number) { return new Date(value).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }); }
function formatRelativeUpdate(value: number) {
  const minutes = Math.max(0, Math.floor((Date.now() - value) / 60_000));
  if (minutes < 1) return "刚刚更新";
  if (minutes < 60) return `${minutes} 分钟前`;
  return formatTime(value);
}
