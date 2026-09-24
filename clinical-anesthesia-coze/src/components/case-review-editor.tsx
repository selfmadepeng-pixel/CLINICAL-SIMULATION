import { useEffect, useState } from "react";
import { ArrowLeft, Save, ShieldCheck, Power } from "lucide-react";
import type { CaseDefinition } from "@/data/case-library";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { CaseRiskNotice } from "@/components/case-library-panel";

type Audit = { id: string; action: string; reviewerId: string; reviewNote: string; createdAt: number; version: string };
type EditorData = { definition: CaseDefinition; revision: number; enabled: boolean; audit: Audit[] };
const checks = { laterality: "患侧与全流程侧别一致或已明确排除评分", age: "年龄等患者资料冲突已核实或明确标注", drugs: "药物名称、剂量及禁忌已签审或明确排除评分", anesthesia: "麻醉方案与失败备用路径已按本院规范核查", sources: "资料来源、评分依据及教案污染已核查" } as const;
const emptyCase = { id: "", course: "川北医学院临床麻醉学", title: "", shortTitle: "", category: "", instructor: "", version: "v0.1-review", difficulty: "进阶", duration: "", targetLearners: "", status: "guided_review", mode: "医学审核中·引导训练", description: "", objectives: [""], reviewIssues: ["新增病例内容与高风险字段待医学审核"], source: { file: "", sha256: "", method: "" }, disclaimer: "仅用于教学。未签审医学内容不作为临床依据或正式考核标准。", stages: [{ id: "", order: 1, title: "", caseText: "", questions: [{ id: "", order: 1, question: "", standardAnswer: "", coreRequirements: "", hint: "", source: "", rubric: { criteria: [{ label: "", any: [""] }] } }] }] };

export function CaseReviewEditor({ caseId, onClose }: { caseId: string | null; onClose: () => void }) {
  const [data, setData] = useState<EditorData | null>(null);
  const [content, setContent] = useState(caseId ? "" : JSON.stringify(emptyCase, null, 2));
  const [note, setNote] = useState("");
  const [resolutions, setResolutions] = useState<string[]>([]);
  const [verified, setVerified] = useState<Partial<Record<keyof typeof checks, boolean>>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(!!caseId);
  const [saved, setSaved] = useState("");
  const dirty = !!data && content !== JSON.stringify(data.definition, null, 2);
  async function load(id: string) {
    const response = await fetch(`/api/teacher/cases?caseId=${encodeURIComponent(id)}`, { cache: "no-store" });
    const body = await response.json() as EditorData & { error?: string };
    if (!response.ok) throw new Error(body.error ?? "病例加载失败");
    setData(body); setContent(JSON.stringify(body.definition, null, 2)); setResolutions(body.definition.reviewIssues.map(() => "")); setVerified({});
  }
  useEffect(() => {
    if (!caseId) return;
    let active = true;
    void fetch(`/api/teacher/cases?caseId=${encodeURIComponent(caseId)}`, { cache: "no-store" }).then(async (response) => {
      const body = await response.json() as EditorData & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "病例加载失败");
      return body;
    }).then((body) => {
      if (!active) return;
      setData(body); setContent(JSON.stringify(body.definition, null, 2)); setResolutions(body.definition.reviewIssues.map(() => "")); setVerified({});
    }).catch((error) => { if (active) setError(error.message); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [caseId]);
  async function submit(action: "save" | "publish" | "enable" | "disable") {
    setBusy(true); setError(""); setSaved("");
    try {
      const definition = action === "save" ? JSON.parse(content) : undefined;
      const id = data?.definition.id ?? definition?.id;
      const response = await fetch("/api/teacher/cases", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ caseId: id, revision: data?.revision ?? 0, newCase: !data, action, definition, note, resolutions, checks: action === "publish" ? verified : undefined }) });
      const body = await response.json() as { caseId: string; error?: string };
      if (!response.ok) throw new Error(body.error ?? "操作失败");
      await load(body.caseId); setNote(""); setSaved(action === "publish" ? "已记录医学审核并正式发布。" : action === "save" ? "已保存为待审核版本；已有训练快照保持不变。" : "病例启用状态已更新。");
    } catch (error) { setError(error instanceof Error ? error.message : "操作失败"); } finally { setBusy(false); }
  }
  return <div className="mt-6"><Button variant="ghost" onClick={onClose} disabled={busy}><ArrowLeft className="size-4" />返回病例库</Button><h2 className="mt-4 text-xl font-semibold">{data?.definition.title ?? (caseId ? "病例管理与审核" : "新增病例")}</h2>{data && <CaseRiskNotice mode={data.definition.mode} reviewIssues={data.definition.reviewIssues} />}{error && <p role="alert" className="my-4 text-sm text-red-700">{error}</p>}{saved && <p role="status" className="my-4 text-sm text-teal-700">{saved}</p>}
    <label htmlFor="case-definition" className="mt-4 block text-sm font-semibold">病例结构化数据</label><Textarea id="case-definition" value={content} onChange={(event) => setContent(event.target.value)} disabled={busy} className="mt-2 min-h-96 bg-white font-mono text-sm" spellCheck={false} />
    <label htmlFor="review-note" className="mt-4 block text-sm font-semibold">变更 / 医学审核依据</label><Textarea id="review-note" value={note} onChange={(event) => setNote(event.target.value)} className="mt-2 bg-white" disabled={busy} />
    <div className="mt-4 flex flex-wrap gap-3"><Button onClick={() => void submit("save")} disabled={busy || note.trim().length < 10 || (!content || (!!caseId && !data))}><Save className="size-4" />保存待审核版本</Button>{data && <Button variant="outline" disabled={busy || dirty || note.trim().length < 10} onClick={() => void submit(data.enabled ? "disable" : "enable")}><Power className="size-4" />{data.enabled ? "停用病例" : "启用病例"}</Button>}</div>
    {data && data.definition.status !== "published" && <section className="mt-8 border-t border-slate-200 pt-5"><h3 className="flex items-center gap-2 font-semibold"><ShieldCheck className="size-4" />医学发布审核</h3><div className="mt-4 space-y-3">{Object.entries(checks).map(([key, label]) => <label key={key} className="flex items-start gap-3 text-sm leading-6"><Checkbox checked={!!verified[key as keyof typeof checks]} onCheckedChange={(checked) => setVerified((value) => ({ ...value, [key]: checked === true }))} disabled={busy || dirty} />{label}</label>)}</div><div className="mt-5 space-y-4">{data.definition.reviewIssues.map((issue, index) => <div key={issue}><label htmlFor={`resolution-${index}`} className="block text-sm font-medium">{issue}</label><Input id={`resolution-${index}`} className="mt-2 bg-white" value={resolutions[index] ?? ""} onChange={(event) => setResolutions((value) => value.map((entry, i) => i === index ? event.target.value : entry))} disabled={busy || dirty} /></div>)}</div><Button className="mt-5" disabled={busy || dirty || note.trim().length < 10 || Object.keys(checks).some((key) => !verified[key as keyof typeof checks]) || resolutions.some((entry) => entry.trim().length < 10)} onClick={() => void submit("publish")}><ShieldCheck className="size-4" />签审并正式发布</Button></section>}
    {!!data?.audit.length && <section className="mt-8 border-t border-slate-200 pt-5"><h3 className="font-semibold">版本与审核记录</h3>{data.audit.map((entry) => <details key={entry.id} className="border-b border-slate-200 py-3 text-sm"><summary className="cursor-pointer">{entry.version} · {entry.action} · {entry.reviewerId} · {new Date(entry.createdAt).toLocaleString("zh-CN", { hour12: false })}</summary><pre className="mt-2 whitespace-pre-wrap break-words text-xs text-slate-600">{entry.reviewNote}</pre></details>)}</section>}
  </div>;
}
