import assert from "node:assert/strict";
import {
  fullStomachSimulation,
  hemorrhagicShockSimulation,
  lastSimulation,
  pneumothoraxSimulation,
  simulationCases,
} from "../src/data/simulation-case.ts";
import { advanceSimulationNode, applySimulationAction, getNode, initialRuntime, reportSummary, safetyStatus, submitCoachResponse, visibleVitals } from "../src/lib/simulation-engine.ts";

const definition = hemorrhagicShockSimulation;

function completeRequiredActions(caseDefinition, runtime, node) {
  let next = runtime;
  for (const actionId of node.requiredActionIds) {
    next = applySimulationAction(caseDefinition, next, { actionId }).state;
  }
  return next;
}

function completeReasoningGate(caseDefinition, runtime, node) {
  const response = node.requiredActionIds
    .map((id) => node.actions.find((item) => item.id === id)?.label)
    .filter(Boolean)
    .join("；");
  return submitCoachResponse(caseDefinition, runtime, response);
}

const initial = initialRuntime(definition);
assert.equal(initial.nodeId, "N1_RECEPTION");
assert.equal(initial.stateVersion, 0);
assert.equal(initial.status, "active");

const unclear = applySimulationAction(definition, initial, { freeText: "请进一步处理一下" });
assert.equal(unclear.state.nodeId, initial.nodeId);
assert.deepEqual(visibleVitals(definition, unclear.state), visibleVitals(definition, initial));
assert.equal(unclear.events[0]?.type, "clarification_required");
assert.ok(unclear.clarification);

const delayed = applySimulationAction(definition, initial, { actionId: "WAIT_NONESSENTIAL" });
assert.equal(delayed.state.safetyFailures[0]?.gateId, "G_DELAY_PRIORITY");
assert.equal(delayed.state.virtualTime, 3);
assert.equal(visibleVitals(definition, delayed.state).circulation.value, "继续恶化");

let state = initialRuntime(definition);
for (const node of definition.nodes) {
  assert.equal(getNode(definition, state.nodeId).id, node.id);
  state = completeRequiredActions(definition, state, node);
  assert.equal(state.nodeId, node.id);
  assert.ok(!state.completedNodes.includes(node.id));
  const reasoning = completeReasoningGate(definition, state, node);
  assert.equal(reasoning.state.nodeId, node.id);
  assert.ok(!reasoning.events.some((event) => event.type === "node_completed"));
  const advanced = advanceSimulationNode(definition, reasoning.state);
  assert.ok(advanced.events.some((event) => event.type === "node_completed"));
  state = advanced.state;
}

assert.equal(state.status, "completed");
assert.equal(state.completedNodes.length, 6);
assert.equal(safetyStatus(definition, state), "evidence_insufficient");
const report = reportSummary(definition, state);
assert.equal(report.completedPhases, 6);
assert.ok(report.points > 0);
assert.ok(report.applicable >= report.points);
assert.equal(report.safetyFailures.length, 0);

assert.equal(simulationCases.length, 4);

const ptxInitial = initialRuntime(pneumothoraxSimulation);
assert.equal(ptxInitial.nodeId, "PTX_N1_HANDOFF");
assert.throws(() => submitCoachResponse(pneumothoraxSimulation, ptxInitial, "我会先继续观察患者"), /先完成本节点的必需操作/);
const ptxFirstNode = pneumothoraxSimulation.nodes[0];
const ptxReadyForReasoning = completeRequiredActions(pneumothoraxSimulation, ptxInitial, ptxFirstNode);
assert.equal(ptxReadyForReasoning.nodeId, "PTX_N1_HANDOFF");
assert.equal(ptxReadyForReasoning.completedNodes.length, 0);
assert.throws(() => advanceSimulationNode(pneumothoraxSimulation, ptxReadyForReasoning), /判断依据/);
const coachFirst = submitCoachResponse(pneumothoraxSimulation, ptxReadyForReasoning, "我会先继续观察患者");
assert.equal(coachFirst.events[0]?.type, "coach_feedback");
assert.equal(coachFirst.state.coachAttempts?.PTX_N1_HANDOFF?.length, 1);
assert.equal(coachFirst.state.nodeId, "PTX_N1_HANDOFF");
assert.throws(() => advanceSimulationNode(pneumothoraxSimulation, coachFirst.state), /判断依据/);
const coachSecond = submitCoachResponse(pneumothoraxSimulation, coachFirst.state, "仍然先观察");
assert.equal(coachSecond.events[0]?.type, "coach_answer_revealed");
assert.equal(coachSecond.state.coachAttempts?.PTX_N1_HANDOFF?.[1]?.completed, true);
assert.match(coachSecond.state.coachAttempts?.PTX_N1_HANDOFF?.[1]?.referenceAnswer ?? "", /交接|基线/);
assert.ok(!coachSecond.events.some((event) => event.type === "node_completed"));
assert.equal(coachSecond.state.nodeId, "PTX_N1_HANDOFF");
const coachSecondAdvance = advanceSimulationNode(pneumothoraxSimulation, coachSecond.state);
assert.ok(coachSecondAdvance.events.some((event) => event.type === "node_completed"));
assert.equal(coachSecondAdvance.state.nodeId, "PTX_N2_EARLY_CHANGE");

const coachCorrect = submitCoachResponse(pneumothoraxSimulation, ptxReadyForReasoning, "先复述交接中的患者与手术风险，再确认通气参数与双肺基线");
assert.equal(coachCorrect.state.coachAttempts?.PTX_N1_HANDOFF?.[0]?.score, 10);
assert.equal(coachCorrect.state.coachAttempts?.PTX_N1_HANDOFF?.[0]?.completed, true);
assert.equal(coachCorrect.state.nodeId, "PTX_N1_HANDOFF");
assert.throws(
  () => applySimulationAction(pneumothoraxSimulation, ptxInitial, { actionId: "PTX_SUSPECT_TENSION_PTX" }),
  /不在当前节点/,
);

const ptxDelayed = (() => {
  let delayedState = initialRuntime(pneumothoraxSimulation);
  delayedState = completeRequiredActions(pneumothoraxSimulation, delayedState, ptxFirstNode);
  delayedState = completeReasoningGate(pneumothoraxSimulation, delayedState, ptxFirstNode).state;
  delayedState = advanceSimulationNode(pneumothoraxSimulation, delayedState).state;
  return applySimulationAction(pneumothoraxSimulation, delayedState, { actionId: "PTX_DEEPEN_ONLY" }).state;
})();
assert.equal(ptxDelayed.safetyFailures[0]?.gateId, "PTX_G_ANESTHESIA_ONLY");

let ptxState = initialRuntime(pneumothoraxSimulation);
for (const node of pneumothoraxSimulation.nodes) {
  assert.equal(getNode(pneumothoraxSimulation, ptxState.nodeId).id, node.id);
  ptxState = completeRequiredActions(pneumothoraxSimulation, ptxState, node);
  assert.equal(ptxState.nodeId, node.id);
  ptxState = completeReasoningGate(pneumothoraxSimulation, ptxState, node).state;
  assert.equal(ptxState.nodeId, node.id);
  ptxState = advanceSimulationNode(pneumothoraxSimulation, ptxState).state;
}

assert.equal(ptxState.status, "completed");
assert.equal(ptxState.completedNodes.length, 6);
assert.equal(safetyStatus(pneumothoraxSimulation, ptxState), "evidence_insufficient");
assert.ok(pneumothoraxSimulation.reviewBlockers.some((item) => item.id === "PTX-DQ-01" && item.severity === "critical"));
assert.ok(pneumothoraxSimulation.nodes.flatMap((node) => node.actions).every((item) => !/[左右]侧.*(?:穿刺|减压)/.test(`${item.label}${item.description}`)));
const ptxReport = reportSummary(pneumothoraxSimulation, ptxState);
assert.equal(ptxReport.completedPhases, 6);
assert.equal(ptxReport.safetyFailures.length, 0);
assert.ok(ptxReport.points > 0);
assert.equal(ptxReport.coachCoverage, 100);
assert.equal(ptxReport.coachTotalNodes, 6);
assert.equal(ptxReport.coachCompletedNodes, 6);
assert.equal(ptxReport.coachTranscripts.length, 6);

const legacyState = { ...ptxState };
delete legacyState.coachStartNodeId;
const legacyReport = reportSummary(pneumothoraxSimulation, legacyState);
assert.equal(legacyReport.coachApplicable, 0);
assert.equal(legacyReport.overallScore, legacyReport.coverage);

const coachedReport = reportSummary(pneumothoraxSimulation, coachCorrect.state);
assert.equal(coachedReport.coachPoints, 10);
assert.equal(coachedReport.coachCompletedNodes, 1);
assert.equal(coachedReport.coachTranscripts.length, 1);

function completeCase(caseDefinition) {
  let runtime = initialRuntime(caseDefinition);
  for (const node of caseDefinition.nodes) {
    assert.equal(getNode(caseDefinition, runtime.nodeId).id, node.id);
    runtime = completeRequiredActions(caseDefinition, runtime, node);
    assert.throws(() => advanceSimulationNode(caseDefinition, runtime), /判断依据/);
    runtime = completeReasoningGate(caseDefinition, runtime, node).state;
    assert.equal(runtime.nodeId, node.id);
    runtime = advanceSimulationNode(caseDefinition, runtime).state;
  }
  return runtime;
}

for (const additionalCase of [lastSimulation, fullStomachSimulation]) {
  const completed = completeCase(additionalCase);
  const completedReport = reportSummary(additionalCase, completed);
  assert.equal(completed.status, "completed");
  assert.equal(completed.completedNodes.length, 6);
  assert.equal(completedReport.completedPhases, 6);
  assert.equal(completedReport.coachCompletedNodes, 6);
  assert.equal(completedReport.coachTranscripts.length, 6);
  assert.equal(safetyStatus(additionalCase, completed), "evidence_insufficient");
  assert.ok(additionalCase.reviewBlockers.some((item) => item.severity === "critical"));
}

let lastUnsafeState = initialRuntime(lastSimulation);
const lastFirstNode = lastSimulation.nodes[0];
lastUnsafeState = completeRequiredActions(lastSimulation, lastUnsafeState, lastFirstNode);
lastUnsafeState = completeReasoningGate(lastSimulation, lastUnsafeState, lastFirstNode).state;
lastUnsafeState = advanceSimulationNode(lastSimulation, lastUnsafeState).state;
lastUnsafeState = applySimulationAction(lastSimulation, lastUnsafeState, { actionId: "LAST_CONTINUE_EXPOSURE" }).state;
assert.equal(lastUnsafeState.safetyFailures[0]?.gateId, "LAST_G_CONTINUE_EXPOSURE");

let rsiUnsafeState = initialRuntime(fullStomachSimulation);
const rsiFirstNode = fullStomachSimulation.nodes[0];
rsiUnsafeState = completeRequiredActions(fullStomachSimulation, rsiUnsafeState, rsiFirstNode);
rsiUnsafeState = completeReasoningGate(fullStomachSimulation, rsiUnsafeState, rsiFirstNode).state;
rsiUnsafeState = advanceSimulationNode(fullStomachSimulation, rsiUnsafeState).state;
rsiUnsafeState = applySimulationAction(fullStomachSimulation, rsiUnsafeState, { actionId: "RSI_INDUCE_WITHOUT_CHECK" }).state;
assert.equal(rsiUnsafeState.safetyFailures[0]?.gateId, "RSI_G_SKIP_CHECK");

const concreteDosePattern = /\d+(?:\.\d+)?\s*(?:mg|mL|ml)(?:\s*\/\s*kg)?/i;
for (const guardedCase of [lastSimulation, fullStomachSimulation]) {
  const studentActionText = guardedCase.nodes
    .flatMap((node) => node.actions)
    .map((item) => `${item.label} ${item.description} ${item.feedback}`)
    .join("\n");
  assert.doesNotMatch(studentActionText, concreteDosePattern);
}

console.log("simulation-engine: four 6-stage teaching cases, reasoning gates, safety failures, review boundaries and reports passed");
