export type SimulationMode = "guided" | "assessment";
export type CaseReviewStatus = "draft" | "in_review" | "approved" | "published" | "retired";
export type SafetyStatus = "pending" | "passed" | "failed" | "evidence_insufficient";

export type VitalDisplay = {
  label: string;
  value: string;
  trend: "stable" | "warning" | "critical" | "unknown";
};

export type SimulationAction = {
  id: string;
  label: string;
  category: "observe" | "assess" | "prepare" | "communicate" | "treat" | "reassess" | "handoff" | "wait";
  description: string;
  aliases: string[];
  durationMinutes: number;
  feedback: string;
  reveals?: string[];
  visibleChanges?: string[];
  vitalEffects?: Record<string, VitalDisplay>;
  rubric?: { itemId: string; dimension: string; points: number };
  safetyFailure?: { gateId: string; label: string };
  coverageIssue?: string;
};

export type SimulationNode = {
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
  publicFacts: string[];
  hiddenEvidence: Array<{ id: string; label: string; value: string }>;
  vitals: Record<string, VitalDisplay>;
  actions: SimulationAction[];
  requiredActionIds: string[];
  nextNodeId: string | null;
  completionMessage: string;
};

export type CoachAttempt = {
  turn: number;
  response: string;
  matchedActionIds: string[];
  score: number;
  maxScore: number;
  feedback: string;
  completed: boolean;
  revealedAnswer: boolean;
  referenceAnswer?: string;
};

export type SimulationCaseDefinition = {
  schemaVersion: "simulation-case.v1";
  id: string;
  version: string;
  contentHash: string;
  title: string;
  shortTitle: string;
  course: string;
  audience: string;
  duration: string;
  difficulty: string;
  mode: SimulationMode;
  reviewStatus: CaseReviewStatus;
  studentAccess: "published" | "designated_preview" | "teacher_only";
  previewUsers: string[];
  description: string;
  objectives: string[];
  phases: Array<{ id: string; title: string }>;
  startNodeId: string;
  nodes: SimulationNode[];
  sources: Array<{ title: string; file: string; sha256?: string; role: string }>;
  reviewBlockers: Array<{ id: string; severity: "critical" | "high" | "medium"; field: string; issue: string; requiredResolution: string }>;
  disclaimer: string;
};

export type RuntimeState = {
  nodeId: string;
  stateVersion: number;
  eventSeq: number;
  virtualTime: number;
  status: "active" | "completed" | "paused_review";
  completedActions: string[];
  discoveredEvidence: string[];
  completedNodes: string[];
  vitalOverrides: Record<string, VitalDisplay>;
  scoreLedger: Array<{ eventSeq: number; itemId: string; dimension: string; points: number; actionId: string }>;
  safetyFailures: Array<{ eventSeq: number; gateId: string; label: string }>;
  coverageIssues: string[];
  coachAttempts?: Record<string, CoachAttempt[]>;
  coachStartNodeId?: string;
};

export type SimulationEvent = {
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

export type ActionResult = {
  state: RuntimeState;
  events: SimulationEvent[];
  clarification?: { message: string; candidates: Array<{ id: string; label: string }> };
};

export function initialRuntime(definition: SimulationCaseDefinition): RuntimeState {
  return {
    nodeId: definition.startNodeId,
    stateVersion: 0,
    eventSeq: 0,
    virtualTime: 0,
    status: "active",
    completedActions: [],
    discoveredEvidence: [],
    completedNodes: [],
    vitalOverrides: {},
    scoreLedger: [],
    safetyFailures: [],
    coverageIssues: [],
    coachAttempts: {},
    coachStartNodeId: definition.startNodeId,
  };
}

export function getNode(definition: SimulationCaseDefinition, nodeId: string) {
  const node = definition.nodes.find((item) => item.id === nodeId);
  if (!node) throw new Error(`病例节点不存在：${nodeId}`);
  return node;
}

export function visibleVitals(definition: SimulationCaseDefinition, state: RuntimeState) {
  return { ...getNode(definition, state.nodeId).vitals, ...state.vitalOverrides };
}

function normalize(value: string) {
  return value.toLowerCase().replace(/\s+/g, "").replace(/[，。；：、,.!?！？（）()]/g, "");
}

export function interpretFreeText(node: SimulationNode, input: string) {
  const normalized = normalize(input);
  return node.actions.filter((action) => action.aliases.some((alias) => normalized.includes(normalize(alias))));
}

export function submitCoachResponse(
  definition: SimulationCaseDefinition,
  current: RuntimeState,
  response: string,
): ActionResult {
  if (current.status !== "active") throw new Error("当前训练已结束或暂停。");
  const value = response.trim();
  if (value.length < 2) throw new Error("请写出你的判断依据后再提交。");

  const node = getNode(definition, current.nodeId);
  const requiredActionsCompleted = node.requiredActionIds.every((id) => current.completedActions.includes(id));
  if (!requiredActionsCompleted) throw new Error("请先完成本节点的必需操作，再提交判断依据。");
  const attemptsByNode = current.coachAttempts ?? {};
  const previous = attemptsByNode[node.id] ?? [];
  const lastAttempt = previous.at(-1);
  if (previous.length >= 2 || lastAttempt?.completed) throw new Error("本节点助教问答已结束，请继续完成当前操作。");

  const requiredActions = node.requiredActionIds
    .map((id) => node.actions.find((action) => action.id === id))
    .filter((action): action is SimulationAction => Boolean(action));
  const normalized = normalize(value);
  const matchedActions = requiredActions.filter((action) => [action.label, ...action.aliases]
    .some((keyword) => {
      const token = normalize(keyword);
      return token.length >= 2 && normalized.includes(token);
    }));
  const turn = previous.length + 1;
  const completeCoverage = requiredActions.length > 0 && matchedActions.length === requiredActions.length;
  const rawCoverage = requiredActions.length ? matchedActions.length / requiredActions.length : 0;
  const score = completeCoverage
    ? (turn === 1 ? 10 : 8)
    : Math.min(turn === 1 ? 7 : 6, Math.round(rawCoverage * (turn === 1 ? 7 : 6)));
  const revealedAnswer = turn >= 2 && !completeCoverage;
  const referenceAnswer = requiredActions.map((action) => action.label).join("；");
  const matchedLabels = matchedActions.map((action) => action.label);
  const feedback = completeCoverage
    ? `你的回答已覆盖本节点 ${requiredActions.length} 个关键方向。操作与判断依据均已完成，进入下一阶段。`
    : revealedAnswer
      ? `本节点两轮引导已结束。参考要点：${referenceAnswer}。这些要点来自当前病例已配置的必需动作，不代表脱离情境的通用诊疗结论。系统将保留本轮记录并进入下一阶段。`
      : `${matchedLabels.length ? `已覆盖：${matchedLabels.join("、")}。` : "当前回答尚未覆盖可识别的关键操作方向。"}${node.teaching?.hint ? ` 提示：${node.teaching.hint}` : " 请结合当前资料说明先做什么，以及为什么。"}`;
  const attempt: CoachAttempt = {
    turn,
    response: value,
    matchedActionIds: matchedActions.map((action) => action.id),
    score,
    maxScore: 10,
    feedback,
    completed: completeCoverage || revealedAnswer,
    revealedAnswer,
    ...(revealedAnswer ? { referenceAnswer } : {}),
  };
  const seq = current.eventSeq + 1;
  const state: RuntimeState = {
    ...current,
    stateVersion: current.stateVersion + 1,
    eventSeq: seq,
    coachAttempts: { ...attemptsByNode, [node.id]: [...previous, attempt] },
    coachStartNodeId: current.coachStartNodeId ?? node.id,
  };
  const events: SimulationEvent[] = [{
      seq,
      type: revealedAnswer ? "coach_answer_revealed" : "coach_feedback",
      nodeId: node.id,
      virtualTime: current.virtualTime,
      feedback,
      visibleChanges: [],
      revealedEvidence: [],
      studentResponse: value,
      coachTurn: turn,
      coachScore: score,
      coachMaxScore: 10,
      ...(revealedAnswer ? { referenceAnswer } : {}),
    }];
  return { state, events };
}

export function advanceSimulationNode(
  definition: SimulationCaseDefinition,
  current: RuntimeState,
): ActionResult {
  if (current.status !== "active") throw new Error("当前训练已结束或暂停。");
  const node = getNode(definition, current.nodeId);
  const requiredActionsCompleted = node.requiredActionIds.every((id) => current.completedActions.includes(id));
  if (!requiredActionsCompleted) throw new Error("请先完成本节点的必需操作。");
  const coachCompleted = (current.coachAttempts?.[node.id] ?? []).some((attempt) => attempt.completed);
  if (!coachCompleted) throw new Error("请先完成本节点的判断依据提交并查看助教反馈。");
  return completeSimulationNode(node, current, []);
}

function completeSimulationNode(
  node: SimulationNode,
  current: RuntimeState,
  events: SimulationEvent[],
): ActionResult {
  const nodeSeq = current.eventSeq + 1;
  let state: RuntimeState = {
    ...current,
    eventSeq: nodeSeq,
    stateVersion: current.stateVersion + 1,
    completedNodes: [...current.completedNodes, node.id],
  };
  events.push({ seq: nodeSeq, type: "node_completed", nodeId: node.id, virtualTime: state.virtualTime, feedback: node.completionMessage, visibleChanges: [], revealedEvidence: [] });

  if (node.nextNodeId) {
    state = { ...state, nodeId: node.nextNodeId, completedActions: [], discoveredEvidence: [], vitalOverrides: {} };
    return { state, events };
  }

  const finalSeq = state.eventSeq + 1;
  state = { ...state, eventSeq: finalSeq, stateVersion: state.stateVersion + 1, status: "completed" };
  events.push({ seq: finalSeq, type: "case_completed", nodeId: node.id, virtualTime: state.virtualTime, feedback: "训练流程已完成。请进入报告查看行动、判断依据、助教反馈、遗漏和医学审核边界。", visibleChanges: [], revealedEvidence: [] });
  return { state, events };
}

export function applySimulationAction(
  definition: SimulationCaseDefinition,
  current: RuntimeState,
  input: { actionId?: string; freeText?: string },
): ActionResult {
  if (current.status !== "active") throw new Error("当前训练已结束或暂停。");
  const node = getNode(definition, current.nodeId);
  let action: SimulationAction | undefined;
  if (input.actionId) action = node.actions.find((item) => item.id === input.actionId);
  if (!action && input.freeText?.trim()) {
    const candidates = interpretFreeText(node, input.freeText);
    if (candidates.length !== 1) {
      const seq = current.eventSeq + 1;
      return {
        state: { ...current, stateVersion: current.stateVersion + 1, eventSeq: seq },
        events: [{ seq, type: "clarification_required", nodeId: node.id, virtualTime: current.virtualTime, feedback: candidates.length ? "这句话包含多个可执行动作，请确认本轮先执行哪一项。" : "当前病例规则尚不能把这段表达映射为可执行动作，未改变患者状态。", visibleChanges: [], revealedEvidence: [] }],
        clarification: { message: candidates.length ? "请选择一个动作后再提交。" : "请改用当前操作卡，或补充更明确的动作。", candidates: candidates.map(({ id, label }) => ({ id, label })) },
      };
    }
    [action] = candidates;
  }
  if (!action) throw new Error("该动作不在当前节点的可执行目录中。");
  if (current.completedActions.includes(action.id)) throw new Error("该动作已经完成，请继续处理其他任务。");

  const actionSeq = current.eventSeq + 1;
  const completedActions = [...current.completedActions, action.id];
  const discoveredEvidence = [...new Set([...current.discoveredEvidence, ...(action.reveals ?? [])])];
  const scoreLedger = action.rubric ? [...current.scoreLedger, { eventSeq: actionSeq, itemId: action.rubric.itemId, dimension: action.rubric.dimension, points: action.rubric.points, actionId: action.id }] : current.scoreLedger;
  const safetyFailures = action.safetyFailure && !current.safetyFailures.some((item) => item.gateId === action.safetyFailure!.gateId)
    ? [...current.safetyFailures, { eventSeq: actionSeq, ...action.safetyFailure }]
    : current.safetyFailures;
  const coverageIssues = action.coverageIssue ? [...new Set([...current.coverageIssues, action.coverageIssue])] : current.coverageIssues;
  const state: RuntimeState = {
    ...current,
    stateVersion: current.stateVersion + 1,
    eventSeq: actionSeq,
    virtualTime: current.virtualTime + action.durationMinutes,
    completedActions,
    discoveredEvidence,
    vitalOverrides: { ...current.vitalOverrides, ...(action.vitalEffects ?? {}) },
    scoreLedger,
    safetyFailures,
    coverageIssues,
  };
  const events: SimulationEvent[] = [{
    seq: actionSeq,
    type: "action_completed",
    nodeId: node.id,
    actionId: action.id,
    actionLabel: action.label,
    virtualTime: state.virtualTime,
    feedback: action.feedback,
    visibleChanges: action.visibleChanges ?? [],
    revealedEvidence: action.reveals ?? [],
  }];

  const requiredActionsCompleted = node.requiredActionIds.every((id) => completedActions.includes(id));
  if (!requiredActionsCompleted) return { state, events };

  const coachCompleted = (state.coachAttempts?.[node.id] ?? []).some((attempt) => attempt.completed);
  const actionEvent = events[0];
  if (!actionEvent) throw new Error("模拟动作没有生成事件。");
  events[0] = {
    ...actionEvent,
    feedback: coachCompleted
      ? `${action.feedback} 操作与判断反馈均已完成，请确认后进入下一阶段。`
      : `${action.feedback} 本节点必需操作已完成，请向 AI 助教提交判断结论与依据。`,
    visibleChanges: [...actionEvent.visibleChanges, coachCompleted ? "阶段确认门槛已解锁" : "判断依据门槛已解锁"],
  };
  return { state, events };
}

export function safetyStatus(definition: SimulationCaseDefinition, state: RuntimeState): SafetyStatus {
  if (state.status !== "completed") return "pending";
  if (state.safetyFailures.length) return "failed";
  if (definition.reviewStatus !== "published") return "evidence_insufficient";
  return "passed";
}

export function reportSummary(definition: SimulationCaseDefinition, state: RuntimeState) {
  const points = state.scoreLedger.reduce((sum, item) => sum + item.points, 0);
  const applicable = definition.nodes.flatMap((node) => node.actions).reduce((sum, action) => sum + (action.rubric?.points ?? 0), 0);
  const coachStartIndex = state.coachStartNodeId ? definition.nodes.findIndex((node) => node.id === state.coachStartNodeId) : -1;
  const coachNodes = coachStartIndex >= 0 ? definition.nodes.slice(coachStartIndex) : [];
  const coachAttempts = state.coachAttempts ?? {};
  const coachPoints = coachNodes.reduce((sum, node) => sum + Math.max(0, ...(coachAttempts[node.id] ?? []).map((attempt) => attempt.score)), 0);
  const coachApplicable = coachNodes.length * 10;
  const actionCoverage = applicable ? Math.round(points / applicable * 100) : 0;
  const coachCoverage = coachApplicable ? Math.round(coachPoints / coachApplicable * 100) : 0;
  return {
    safetyStatus: safetyStatus(definition, state),
    points,
    applicable,
    coverage: actionCoverage,
    coachPoints,
    coachApplicable,
    coachCoverage,
    overallScore: coachApplicable ? Math.round(actionCoverage * 0.7 + coachCoverage * 0.3) : actionCoverage,
    coachCompletedNodes: coachNodes.filter((node) => (coachAttempts[node.id] ?? []).some((attempt) => attempt.completed)).length,
    coachTotalNodes: coachNodes.length,
    coachTranscripts: coachNodes.flatMap((node) => (coachAttempts[node.id] ?? []).map((attempt) => ({
      nodeId: node.id,
      phaseTitle: node.phaseTitle,
      prompt: node.teaching?.prompt ?? "请说明你对当前问题的判断依据，以及准备优先采取的行动。",
      ...attempt,
    }))),
    completedPhases: state.completedNodes.length,
    totalPhases: definition.nodes.length,
    safetyFailures: state.safetyFailures,
    coverageIssues: state.coverageIssues,
  };
}
