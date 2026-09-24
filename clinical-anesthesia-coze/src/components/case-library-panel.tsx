import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, BookOpen, History, LoaderCircle, Pencil, Play, Plus, RefreshCw, ShieldCheck } from "lucide-react";
import type { CaseDefinition } from "@/data/case-library";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CaseReviewEditor } from "@/components/case-review-editor";

export type CaseSummary = Omit<CaseDefinition, "stages"> & { stages: Array<{ id: string; order: number; title: string; questionCount: number }>; totalQuestions: number; revision: number; enabled: boolean };
type TrainingSession = { id: string; caseId: string; title: string; version: string; mode: string; createdAt: number; completed: boolean; completedCount: number; totalQuestions: number; answerCount: number; bestScore: number; masteryRate: number | null };
type LibraryData = { cases: CaseSummary[]; trainingSessions: TrainingSession[] };

async function loadLibrary(): Promise<LibraryData> {
  const response = await fetch("/api/cases", { cache: "no-store" });
  const data = await response.json() as LibraryData & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "病例库加载失败");
  return data;
}

export function CaseRiskNotice({ mode, reviewIssues }: { mode: string; reviewIssues?: string[] }) {
  return <div className={`my-4 border-l-4 px-4 py-3 text-sm leading-6 ${mode === "正式训练" ? "border-teal-500 bg-teal-50 text-teal-900" : "border-amber-500 bg-amber-50 text-amber-950"}`}>
    <p className="flex items-center gap-2 font-semibold">{mode === "正式训练" ? <ShieldCheck className="size-4 shrink-0" /> : <AlertTriangle className="size-4 shrink-0" />}{mode}</p>
    {mode !== "正式训练" && <p>未签审内容不作为临床依据或正式考核标准；分数与达标率仅反映引导训练中的规则匹配。</p>}
    {!!reviewIssues?.length && <ul className="mt-2 list-disc space-y-1 pl-5">{reviewIssues.map((issue) => <li key={issue}>{issue}</li>)}</ul>}
  </div>;
}

export function CaseSelector({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [error, setError] = useState("");
  useEffect(() => { let active = true; void loadLibrary().then((data) => { if (active) setCases(data.cases); }).catch((error) => { if (active) setError(error.message); }); return () => { active = false; }; }, []);
  return <div className="my-4 max-w-xl"><label className="mb-2 block text-sm font-semibold">统计病例</label><Select value={value} onValueChange={onChange}><SelectTrigger className="w-full bg-white"><SelectValue /></SelectTrigger><SelectContent>{cases.map((item) => <SelectItem key={item.id} value={item.id}>{item.shortTitle} · {item.mode}{item.enabled ? "" : " · 已停用"}</SelectItem>)}</SelectContent></Select>{error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}</div>;
}

export function TrainingSessionSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const [sessions, setSessions] = useState<TrainingSession[]>([]);
  const [error, setError] = useState("");
  useEffect(() => { let active = true; void loadLibrary().then((data) => { if (active) setSessions(data.trainingSessions); }).catch((error) => { if (active) setError(error.message); }); return () => { active = false; }; }, []);
  return <div className="my-4 max-w-2xl"><label className="mb-2 block text-sm font-semibold">训练记录</label><Select value={value} onValueChange={onChange}><SelectTrigger className="w-full bg-white"><SelectValue placeholder="当前训练会话" /></SelectTrigger><SelectContent><SelectItem value="current">当前训练会话</SelectItem>{sessions.map((item) => <SelectItem key={item.id} value={item.id}>{item.title} · {item.version} · {new Date(item.createdAt).toLocaleString("zh-CN", { hour12: false })} · {item.completedCount}/{item.totalQuestions}</SelectItem>)}</SelectContent></Select>{error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}</div>;
}

export function CaseLibraryPanel({ teacher = false, currentCaseId, onSelect }: { teacher?: boolean; currentCaseId?: string; onSelect?: (caseId: string, sessionId?: string) => Promise<void> }) {
  const [data, setData] = useState<LibraryData | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [editing, setEditing] = useState<string | null>(null);
  const load = useCallback(async () => { setBusy(true); setError(""); try { setData(await loadLibrary()); } catch (error) { setError(error instanceof Error ? error.message : "病例库加载失败"); } finally { setBusy(false); } }, []);
  useEffect(() => { let active = true; void loadLibrary().then((payload) => { if (active) setData(payload); }).catch((error) => { if (active) setError(error.message); }).finally(() => { if (active) setBusy(false); }); return () => { active = false; }; }, []);
  async function select(caseId: string, sessionId?: string) {
    setBusy(true); setError("");
    try { await onSelect?.(caseId, sessionId); } catch (error) { setError(error instanceof Error ? error.message : "训练会话打开失败"); } finally { setBusy(false); }
  }
  if (editing !== null) return <CaseReviewEditor caseId={editing || null} onClose={() => { setEditing(null); void load(); }} />;
  const visible = data?.cases.filter((item) => `${item.title} ${item.category}`.includes(query.trim()) && (filter === "all" || item.status === filter)) ?? [];
  return <div className="mt-6">
    <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 pb-4"><Input aria-label="搜索病例" className="max-w-sm bg-white" placeholder="搜索病例名称或分类" value={query} onChange={(event) => setQuery(event.target.value)} /><Select value={filter} onValueChange={setFilter}><SelectTrigger className="w-48 bg-white"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">全部病例</SelectItem><SelectItem value="published">正式训练</SelectItem><SelectItem value="guided_review">医学审核中</SelectItem></SelectContent></Select><Button variant="outline" onClick={() => void load()} disabled={busy}><RefreshCw className="size-4" />刷新</Button>{teacher && <Button onClick={() => setEditing("")} disabled={busy}><Plus className="size-4" />新增病例</Button>}</div>
    {error && <p role="alert" className="my-4 text-sm text-red-700">{error}</p>}
    {!data && busy && <LoaderCircle className="my-8 size-6 animate-spin text-cyan-700" />}
    <div className="divide-y divide-slate-200">{visible.map((item) => {
      const latest = data?.trainingSessions.find((session) => session.caseId === item.id);
      return <article key={item.id} className="py-6"><div className="flex flex-col items-start justify-between gap-4 sm:flex-row"><div className="min-w-0 flex-1"><p className="text-xs text-slate-500">{item.category} · {item.difficulty} · {item.duration}</p><h2 className="mt-2 text-xl font-semibold leading-8"><BookOpen className="mr-2 inline-block size-5 align-text-bottom text-cyan-700" />{item.title}{currentCaseId === item.id && <span className="ml-2 inline-block text-xs text-teal-700">当前病例</span>}</h2><p className="mt-2 text-sm leading-6 text-slate-600">{item.description}</p><p className="mt-2 text-xs text-slate-500">{item.stages.length} 阶段 · {item.totalQuestions} 题 · {item.version}{item.enabled ? "" : " · 已停用"}</p></div><Button disabled={busy} variant={teacher ? "outline" : "default"} onClick={() => teacher ? setEditing(item.id) : void select(item.id)}>{teacher ? <Pencil className="size-4" /> : <Play className="size-4" />}{teacher ? "管理与医学审核" : latest ? "继续此病例" : "开始训练"}</Button></div><CaseRiskNotice mode={item.mode} reviewIssues={item.reviewIssues} /><details className="text-sm"><summary className="cursor-pointer font-medium text-slate-600">学习目标与资料来源</summary><ul className="mt-2 list-disc pl-5 text-slate-600">{item.objectives.map((objective) => <li key={objective}>{objective}</li>)}</ul><p className="mt-2 break-words text-xs text-slate-500">{item.source.file} · {item.source.method}</p><p className="mt-1 text-xs text-slate-500">{item.disclaimer}</p></details>{latest && <p className="mt-3 text-sm text-slate-600">最新训练：{latest.completedCount}/{latest.totalQuestions} 题 · 最佳 {latest.bestScore}/{latest.totalQuestions * 3} 分 · 达标率 {latest.masteryRate === null ? "暂无" : `${latest.masteryRate}%`}</p>}</article>;
    })}</div>
    {data && !visible.length && <p className="py-10 text-center text-sm text-slate-500">没有符合条件的病例。</p>}
    {!teacher && !!data?.trainingSessions.length && <section className="mt-6 border-t border-slate-200 pt-5"><h2 className="flex items-center gap-2 font-semibold"><History className="size-4" />历次训练会话</h2><div className="mt-3 divide-y divide-slate-200">{data.trainingSessions.map((session) => <div key={session.id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div className="min-w-0"><p className="font-medium">{session.title}</p><p className="mt-1 text-xs text-slate-500">{session.mode} · {session.version} · {new Date(session.createdAt).toLocaleString("zh-CN", { hour12: false })}</p><p className="mt-1 text-sm text-slate-600">{session.completedCount}/{session.totalQuestions} 题 · 最佳 {session.bestScore}/{session.totalQuestions * 3} 分 · {session.answerCount} 次提交</p></div><Button variant="outline" disabled={busy || !data.cases.some((item) => item.id === session.caseId)} onClick={() => void select(session.caseId, session.id)}><Play className="size-4" />{session.completed ? "查看总结" : "继续会话"}</Button></div>)}</div></section>}
  </div>;
}
