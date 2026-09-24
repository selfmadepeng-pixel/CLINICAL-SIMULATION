import { useState } from "react";
import {
  Activity,
  Brain,
  Check,
  ClipboardList,
  FileText,
  Heart,
  Info,
  ListChecks,
  LoaderCircle,
  LockKeyhole,
  NotebookPen,
  PersonStanding,
  Quote,
  ScanLine,
  ShieldCheck,
  Stethoscope,
  Thermometer,
  X,
} from "lucide-react";
import { CaseRiskNotice, type CaseSummary } from "@/components/case-library-panel";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";

type QuestionState = { id: string; order: number; question: string; coreRequirements: string; hint: string; source: string; stageId: string; stageTitle: string; caseText: string; attempt: number };
type ChallengeState = {
  course: Omit<CaseSummary, "revision">;
  session: { completedCount: number; totalScore: number; maxScore: number; answerCount: number };
  current: QuestionState;
};
type GradeResult = { score: number; advances: boolean; completed: boolean; matched: string[]; missing: string[]; feedback: string; standardAnswer: string | null };
type EvidenceItem = { id: string; section: string; text: string };
type EvidenceView = "records" | "body" | "selected";
type BodySystem = "whole" | "neuro" | "cardio" | "respiratory" | "abdomen";

const bodySystems: Array<{ id: BodySystem; label: string; shortLabel: string; keywords: string[]; icon: React.ReactNode }> = [
  { id: "neuro", label: "头颈与神经", shortLabel: "头颈", keywords: ["意识", "神志", "精神", "脑", "神经", "头", "牙龈"], icon: <Brain /> },
  { id: "cardio", label: "心血管与灌注", shortLabel: "心血管", keywords: ["心", "血压", "bp", "脉搏", "房颤", "瓣膜", "cvp", "灌注", "毛细", "四肢"], icon: <Heart /> },
  { id: "respiratory", label: "胸部与呼吸", shortLabel: "呼吸", keywords: ["呼吸", "胸", "气促", "肺", "pao", "paco", "氧", "气道", "插管"], icon: <Stethoscope /> },
  { id: "abdomen", label: "腹部与肾脏", shortLabel: "腹部", keywords: ["腹", "肝", "肾", "尿", "cr", "bun", "肌酐"], icon: <ScanLine /> },
  { id: "whole", label: "全身与感染", shortLabel: "全身", keywords: ["体温", "发热", "感染", "wbc", "白细胞", "血培养", "乳酸", "皮肤"], icon: <Thermometer /> },
];

function caseSections(caseText: string) {
  return caseText.split("\n").map((line, index) => {
    const match = line.match(/^【([^】]+)】\s*(.*)$/);
    return { id: `section-${index}`, title: match?.[1] ?? "病例资料", body: match?.[2] ?? line };
  }).filter((section) => section.body.trim());
}

function evidenceItems(caseText: string): EvidenceItem[] {
  return caseSections(caseText).flatMap((section) => section.body.split(/[；。]/).map((text) => text.trim()).filter((text) => text.length >= 4 && !text.startsWith("请仅依据") && !text.startsWith("请先")).map((text, index) => ({ id: `${section.id}-${index}`, section: section.title, text })));
}

function matchesSystem(item: EvidenceItem, system: BodySystem) {
  const normalized = item.text.toLowerCase();
  return bodySystems.find((entry) => entry.id === system)?.keywords.some((keyword) => normalized.includes(keyword)) ?? false;
}

export function ChallengeWorkspace({
  state,
  answer,
  result,
  error,
  submitting,
  onAnswerChange,
  onSubmit,
  onNext,
  onChooseCase,
}: {
  state: ChallengeState;
  answer: string;
  result: GradeResult | null;
  error: string;
  submitting: boolean;
  onAnswerChange: (value: string) => void;
  onSubmit: () => void;
  onNext: () => void;
  onChooseCase: () => void;
}) {
  const [view, setView] = useState<EvidenceView>("records");
  const [activeSystem, setActiveSystem] = useState<BodySystem>("whole");
  const [selectedEvidence, setSelectedEvidence] = useState<string[]>([]);
  const sections = caseSections(state.current.caseText);
  const evidence = evidenceItems(state.current.caseText);
  const activeEvidence = evidence.filter((item) => matchesSystem(item, activeSystem));
  const activeStageIndex = Math.max(0, state.course.stages.findIndex((stage) => stage.id === state.current.stageId));
  const progress = Math.round(state.session.completedCount / state.course.totalQuestions * 100);

  function toggleEvidence(id: string) {
    setSelectedEvidence((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  function addStructure(label: "结论" | "判断标准" | "病例依据") {
    const prefix = answer.trim() ? `${answer.trimEnd()}\n\n` : "";
    onAnswerChange(`${prefix}${label}：`);
  }

  function quoteEvidence() {
    const selected = evidence.filter((item) => selectedEvidence.includes(item.id));
    if (!selected.length) return;
    const text = selected.map((item) => item.text).join("；");
    const prefix = answer.trim() ? `${answer.trimEnd()}\n\n` : "";
    onAnswerChange(`${prefix}病例依据：${text}`);
  }

  return <div className="mx-auto max-w-[1520px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><p className="text-sm font-semibold text-cyan-700">知识闯关</p><h1 className="mt-1 text-3xl font-bold tracking-tight">临床情境工作台</h1><p className="mt-2 text-slate-500">查看当前资料、筛选证据，再提交你的临床判断。</p></div>
      <Button variant="outline" onClick={onChooseCase} className="bg-white"><ClipboardList className="size-4" />切换病例</Button>
    </div>

    <div className="mt-5 flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">{state.course.title}</h2><p className="mt-1 text-xs text-slate-500">{state.course.version} · {state.current.stageId} {state.current.stageTitle}</p></div><span className="text-sm font-medium text-teal-700">总进度 {state.session.completedCount}/{state.course.totalQuestions}</span></div>
    <Progress value={progress} className="mt-3 h-2 bg-slate-200" />
    <CaseRiskNotice mode={state.course.mode} reviewIssues={state.course.reviewIssues} />
    {!state.course.enabled && <p role="alert" className="mb-4 text-sm text-red-700">病例已停用，不能继续作答；原记录仍可在“我的复盘”中查看。</p>}

    <nav aria-label="病例阶段" className="challenge-stage-track">
      {state.course.stages.map((stage, index) => {
        const completed = index < activeStageIndex;
        const active = index === activeStageIndex;
        return <div key={stage.id} aria-current={active ? "step" : undefined} className={`challenge-stage ${active ? "challenge-stage-active" : ""}`}><span>{completed ? <Check /> : active ? stage.order : <LockKeyhole />}</span><div><strong>{stage.title}</strong><small>{active ? `当前阶段 · ${stage.questionCount} 题` : completed ? "已完成" : "尚未解锁"}</small></div></div>;
      })}
    </nav>

    <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(350px,0.65fr)]">
      <section className="student-panel min-w-0 overflow-visible">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4"><div><h2 className="flex items-center gap-2 font-semibold"><Activity className="size-5 text-teal-700" />当前阶段资料</h2><p className="mt-1 text-sm text-slate-500">所有内容均来自本阶段原病例，选择操作不参与评分。</p></div><span className="text-xs text-slate-400">已选择 {selectedEvidence.length} 条证据</span></div>
        <div className="challenge-view-tabs" role="group" aria-label="资料查看方式">
          <button type="button" aria-pressed={view === "records"} onClick={() => setView("records")}><FileText />原始资料</button>
          <button type="button" aria-pressed={view === "body"} onClick={() => setView("body")}><PersonStanding />人体系统</button>
          <button type="button" aria-pressed={view === "selected"} onClick={() => setView("selected")}><ListChecks />证据选择<span>{selectedEvidence.length}</span></button>
        </div>

        {view === "records" && <div className="divide-y divide-slate-100 px-5">{sections.map((section, index) => <details key={section.id} open={index === 0} className="group py-1"><summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 text-sm font-semibold"><span className="grid size-8 place-items-center rounded-md bg-teal-50 text-teal-700"><FileText className="size-4" /></span><span>{section.title}</span><span className="ml-auto text-lg font-normal text-slate-400 group-open:rotate-45">+</span></summary><p className="pb-4 pl-11 text-[15px] leading-8 text-slate-700">{section.body}</p></details>)}</div>}

        {view === "body" && <div className="grid min-h-[520px] gap-0 lg:grid-cols-[280px_minmax(0,1fr)]">
          <div className="challenge-body-map" aria-label="人体系统资料导航">
            <PersonStanding aria-hidden="true" />
            {bodySystems.map((system) => <button key={system.id} type="button" aria-pressed={activeSystem === system.id} onClick={() => setActiveSystem(system.id)} className={`body-system body-system-${system.id}`}>{system.icon}<span>{system.shortLabel}</span></button>)}
            <p>资料导航示意，不代表病例影像</p>
          </div>
          <div className="border-t border-slate-200 p-5 lg:border-l lg:border-t-0"><div className="flex items-center gap-2 text-sm font-semibold text-teal-800">{bodySystems.find((item) => item.id === activeSystem)?.icon}{bodySystems.find((item) => item.id === activeSystem)?.label}</div><p className="mt-2 text-xs leading-5 text-slate-500">仅按关键词整理当前阶段原文，不提示诊断或证据是否正确。</p>{activeEvidence.length ? <div className="mt-5 divide-y divide-slate-100">{activeEvidence.map((item) => <EvidenceOption key={item.id} item={item} selected={selectedEvidence.includes(item.id)} onToggle={() => toggleEvidence(item.id)} />)}</div> : <div className="mt-8 border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">当前阶段没有可归入此区域的已公布资料。</div>}</div>
        </div>}

        {view === "selected" && <div className="p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">从当前资料中选择依据</h3><p className="mt-1 text-sm text-slate-500">选中只代表“准备在答案中引用”，不会被系统判定为正确或错误。</p></div>{selectedEvidence.length > 0 && <Button variant="ghost" size="sm" onClick={() => setSelectedEvidence([])}><X className="size-4" />清空</Button>}</div><div className="mt-5 divide-y divide-slate-100 border-y border-slate-100">{evidence.map((item) => <EvidenceOption key={item.id} item={item} selected={selectedEvidence.includes(item.id)} onToggle={() => toggleEvidence(item.id)} />)}</div><Button variant="outline" className="mt-5" disabled={!selectedEvidence.length} onClick={quoteEvidence}><Quote className="size-4" />引用到作答区</Button></div>}
      </section>

      <section className="student-panel overflow-visible xl:sticky xl:top-[92px]">
        <div className="border-b border-slate-200 p-5"><div className="flex items-center justify-between gap-3"><span className="font-mono text-xs font-semibold text-cyan-700">{state.current.id}</span><span className="text-xs text-slate-400">第 {Math.min(state.current.attempt, 2)} 次作答</span></div><p className="mt-3 flex items-center gap-2 text-sm font-semibold text-amber-700"><NotebookPen className="size-4" />阶段任务 {String(state.current.order).padStart(2, "0")}</p><h2 className="mt-3 text-xl font-bold leading-8 text-slate-950">{state.current.question}</h2></div>
        <div className="p-5">
          <div className="border-l-4 border-amber-400 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950"><strong>作答边界</strong><p>仅依据当前阶段已公布资料。证据选择不计分，最终仍评价你的自由文本推理。</p></div>
          {result && <ChallengeFeedback result={result} />}
          {(!result || !result.advances) && <><div className="mt-5"><p className="text-sm font-semibold text-slate-700">组织作答</p><div className="mt-2 flex flex-wrap gap-2">{(["结论", "判断标准", "病例依据"] as const).map((label) => <Button key={label} type="button" variant="outline" size="sm" onClick={() => addStructure(label)}>+ {label}</Button>)}<Button type="button" variant="outline" size="sm" disabled={!selectedEvidence.length} onClick={quoteEvidence}><Quote className="size-3.5" />引用已选证据</Button></div></div><label htmlFor="answer" className="mt-5 block text-sm font-semibold text-slate-700">你的临床判断与依据</label><Textarea id="answer" value={answer} onChange={(event) => onAnswerChange(event.target.value)} disabled={submitting} className="mt-2 min-h-64 resize-y border-slate-300 bg-white p-4 text-base leading-7" placeholder={["结论：", "判断标准：", "病例依据："].join("\n\n")} /><div className="mt-2 flex justify-between text-xs text-slate-400"><span>建议保留判断过程，不只填写关键词</span><span>{answer.length}/5000</span></div>{error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}<Button disabled={submitting || !state.course.enabled || answer.trim().length < 2} onClick={onSubmit} className="mt-5 h-11 w-full bg-teal-700 text-base text-white hover:bg-teal-800">{submitting ? <><LoaderCircle className="animate-spin" />正在评分</> : <><ShieldCheck className="size-4" />提交判断</>}</Button></>}
          {result?.advances && <Button onClick={onNext} className="mt-5 h-11 w-full bg-teal-700 text-white hover:bg-teal-800">{result.completed ? "查看学习总结" : "进入下一题"}</Button>}
          <div className="mt-6 grid grid-cols-2 gap-3 border-t border-slate-100 pt-5 text-sm"><div><span className="text-slate-500">本轮已完成</span><strong className="mt-1 block text-xl">{state.session.completedCount}</strong></div><div><span className="text-slate-500">累计提交</span><strong className="mt-1 block text-xl">{state.session.answerCount}</strong></div></div>
        </div>
      </section>
    </div>
    <p className="mt-6 flex items-start gap-2 text-xs leading-5 text-slate-400"><Info className="mt-0.5 size-3.5 shrink-0" />{state.course.disclaimer}</p>
  </div>;
}

function EvidenceOption({ item, selected, onToggle }: { item: EvidenceItem; selected: boolean; onToggle: () => void }) {
  return <button type="button" aria-pressed={selected} onClick={onToggle} className="evidence-option"><span className={`grid size-6 shrink-0 place-items-center rounded border ${selected ? "border-teal-600 bg-teal-600 text-white" : "border-slate-300 bg-white text-transparent"}`}><Check className="size-4" /></span><span className="min-w-0 flex-1"><small>{item.section}</small><strong>{item.text}</strong></span></button>;
}

function ChallengeFeedback({ result }: { result: GradeResult }) {
  const good = result.score >= 2;
  return <div className={`mt-5 border-l-4 p-4 ${good ? "border-teal-500 bg-teal-50" : "border-amber-500 bg-amber-50"}`}><div className="flex items-center justify-between gap-3"><strong>{good ? "本次达到推进标准" : result.advances ? "本题已完成，尚未达标" : "本次需要补充"}</strong><span className="text-lg font-bold">{result.score}/3</span></div><div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2"><div><p className="text-xs font-semibold text-teal-800">已覆盖要点</p><ul className="mt-2 space-y-1 text-sm text-slate-700">{result.matched.length ? result.matched.map((item) => <li key={item}>✓ {item}</li>) : <li>暂未覆盖核心要点</li>}</ul></div><div><p className="text-xs font-semibold text-amber-800">待补充依据</p><ul className="mt-2 space-y-1 text-sm text-slate-700">{result.missing.length ? result.missing.map((item) => <li key={item}>• {item}</li>) : <li>核心要点已覆盖</li>}</ul></div></div><details className="mt-4 border-t border-black/10 pt-3 text-sm"><summary className="cursor-pointer font-medium">查看完整教师规则反馈</summary><p className="mt-2 whitespace-pre-line leading-6 text-slate-700">{result.feedback}</p>{result.standardAnswer && <div className="mt-3 border-t border-black/10 pt-3"><p className="font-semibold">教师标准答案</p><p className="mt-1 leading-6">{result.standardAnswer}</p></div>}</details></div>;
}
