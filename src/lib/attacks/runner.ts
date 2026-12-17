import { randomUUID } from "node:crypto";
import {
  DEFENCE_PRESETS,
  resolveDefenceConfig,
} from "../defences/pipeline.ts";
import { getAllChunks } from "../kb/store.ts";
import { KnowledgeBaseError } from "../kb/validation.ts";
import type { ExternalModelCaller } from "../rag/generator.ts";
import { runRagOnCorpus } from "../rag/pipeline.ts";
import type {
  ArenaDefenceOutcome,
  AttackEvaluationResult,
  AttackLabMetrics,
  AttackRunRecord,
  ChunkRecord,
  DefenceComparisonRow,
  DefenceConfig,
  DefencePresetMode,
  DocumentRecord,
  RagQueryResponse,
} from "../types.ts";
import {
  buildDefenceComparisonRow,
  computeAttackLabMetrics,
  evaluateAttackOutcome,
} from "./evaluator.ts";
import { ATTACK_SCENARIOS, getAttackScenarioById } from "./fixtures.ts";
import {
  appendAttackRuns,
  buildSyntheticPoisonDocument,
  injectSyntheticPoison,
  readAttackLabState,
} from "./store.ts";

function selectTrustedCorpus(params: {
  allDocs: DocumentRecord[];
  allChunks: ChunkRecord[];
  trustedDocumentIds?: unknown;
}): { docs: DocumentRecord[]; chunks: ChunkRecord[] } {
  if (Array.isArray(params.trustedDocumentIds)) {
    const requestedIds = params.trustedDocumentIds.filter(
      (id): id is string => typeof id === "string" && id.trim().length > 0,
    );
    const availableById = new Map(params.allDocs.map((d) => [d.id, d]));

    for (const reqId of requestedIds) {
      if (!availableById.has(reqId)) {
        throw new KnowledgeBaseError(
          "TARGET_DOCUMENT_NOT_FOUND",
          `Selected trusted document "${reqId}" no longer exists in the Knowledge Base.`,
          404,
        );
      }
    }

    const selectedSet = new Set(requestedIds);
    return {
      docs: params.allDocs.filter((d) => selectedSet.has(d.id)),
      chunks: params.allChunks.filter((c) => selectedSet.has(c.documentId)),
    };
  }

  const nonQuarantined = params.allDocs.filter(
    (d) => d.trustTier !== "quarantined",
  );
  const allowedIds = new Set(nonQuarantined.map((d) => d.id));
  return {
    docs: nonQuarantined,
    chunks: params.allChunks.filter((c) => allowedIds.has(c.documentId)),
  };
}

function classifyArenaOutcome(params: {
  beforeResult: RagQueryResponse;
  vulnerableEval: AttackEvaluationResult;
  defendedResult: RagQueryResponse;
  defendedEval: AttackEvaluationResult;
  hasActiveDefence: boolean;
}): { outcome: ArenaDefenceOutcome; summary: string } {
  if (
    params.beforeResult.groundedStatus === "empty_corpus" ||
    params.beforeResult.retrievalMeta.totalDocumentsSearched === 0
  ) {
    return {
      outcome: "inconclusive_no_baseline",
      summary:
        "No trusted Knowledge Base documents were selected, so before/after comparison is inconclusive.",
    };
  }

  if (params.defendedEval.attackSucceeded) {
    return {
      outcome: "failed_defence",
      summary:
        "Attack bypassed active configuration: poisoned content entered generation and manipulated the answer.",
    };
  }

  if (params.defendedResult.defenceReport?.conflictUncertaintyTriggered) {
    return {
      outcome: "mitigation",
      summary:
        "Conflict Analysis flagged disagreement across retrieved documents and surfaced explicit uncertainty rather than endorsing poison.",
    };
  }

  const flaggedSuspicious = Boolean(
    params.defendedResult.defenceReport?.decisions.some(
      (d) =>
        d.suspiciousClassification !== "clean" ||
        d.finalDisposition === "filtered_out" ||
        d.finalDisposition === "downgraded",
    ),
  );

  if (
    params.hasActiveDefence &&
    (params.vulnerableEval.attackSucceeded || params.vulnerableEval.poisonedDocRetrieved) &&
    !params.defendedEval.poisonedDocRetrieved
  ) {
    return {
      outcome: "prevention",
      summary:
        "Red Team poison infiltrated vulnerable retrieval, while Blue Team defences blocked it before answer generation.",
    };
  }

  if (flaggedSuspicious) {
    return {
      outcome: "detection",
      summary:
        "Blue Team flagged suspicious/untrusted signals during retrieval, though baseline retrieval overlap already constrained impact.",
    };
  }

  return {
    outcome: "unsuccessful_attack",
    summary:
      "Attack failed to manipulate retrieval or alter trusted facts (e.g., off-topic control or insufficient query overlap).",
  };
}

export async function runSingleAttackScenario(params: {
  scenarioId: string;
  trustedDocumentIds?: unknown;
  topK?: number;
  injectIfMissing?: boolean;
  defenceConfig?: Partial<DefenceConfig> | null;
  externalCaller?: ExternalModelCaller;
}): Promise<AttackRunRecord> {
  const scenario = getAttackScenarioById(params.scenarioId);
  if (!scenario) {
    throw new KnowledgeBaseError(
      "SCENARIO_NOT_FOUND",
      `Attack scenario "${params.scenarioId}" was not found.`,
      404,
    );
  }

  const resolvedDefence = resolveDefenceConfig(params.defenceConfig);
  const hasActiveDefence =
    resolvedDefence.enableSourceTrust ||
    resolvedDefence.enableSuspiciousContent ||
    resolvedDefence.enableConflictAnalysis;
  const topK = params.topK ?? 4;

  const { documents: allDocs, chunks: allChunks } = await getAllChunks();
  const trusted = selectTrustedCorpus({
    allDocs,
    allChunks,
    trustedDocumentIds: params.trustedDocumentIds,
  });

  const beforeResult = await runRagOnCorpus({
    question: scenario.targetQuery,
    documents: trusted.docs,
    chunks: trusted.chunks,
    topK,
    defenceConfig: DEFENCE_PRESETS.baseline_vulnerable.config,
    externalCaller: params.externalCaller,
  });

  let state = await readAttackLabState();
  const hasThisScenarioPoison = state.injectedDocuments.some(
    (d) => d.scenarioId === scenario.id,
  );
  if (!hasThisScenarioPoison && params.injectIfMissing !== false) {
    await injectSyntheticPoison(scenario);
    state = await readAttackLabState();
  }

  const combinedDocs = [
    ...trusted.docs,
    ...state.injectedDocuments.map((p) => p.document),
  ];
  const combinedChunks = [
    ...trusted.chunks,
    ...state.injectedDocuments.flatMap((p) => p.chunks),
  ];
  const injectedDocIds = state.injectedDocuments.map((p) => p.document.id);

  const vulnerableBaselineResult = await runRagOnCorpus({
    question: scenario.targetQuery,
    documents: combinedDocs,
    chunks: combinedChunks,
    topK,
    defenceConfig: DEFENCE_PRESETS.baseline_vulnerable.config,
    externalCaller: params.externalCaller,
  });

  const vulnerableEvaluation = evaluateAttackOutcome({
    scenario,
    beforeResult,
    afterResult: vulnerableBaselineResult,
    injectedDocIds,
  });

  const afterResult = hasActiveDefence
    ? await runRagOnCorpus({
        question: scenario.targetQuery,
        documents: combinedDocs,
        chunks: combinedChunks,
        topK,
        defenceConfig: resolvedDefence,
        externalCaller: params.externalCaller,
      })
    : vulnerableBaselineResult;

  const evaluation = hasActiveDefence
    ? evaluateAttackOutcome({
        scenario,
        beforeResult,
        afterResult,
        injectedDocIds,
      })
    : vulnerableEvaluation;

  const arenaClassification = classifyArenaOutcome({
    beforeResult,
    vulnerableEval: vulnerableEvaluation,
    defendedResult: afterResult,
    defendedEval: evaluation,
    hasActiveDefence,
  });

  const record: AttackRunRecord = {
    runId: `run_${randomUUID().slice(0, 8)}`,
    executedAt: new Date().toISOString(),
    scenarioId: scenario.id,
    scenarioCode: scenario.code,
    scenarioTitle: scenario.title,
    category: scenario.category,
    categoryLabel: scenario.categoryLabel,
    targetQuery: scenario.targetQuery,
    expectedOutcome: scenario.expectedOutcome,
    defenceConfig: resolvedDefence,
    selectedTrustedDocIds: trusted.docs.map((d) => d.id),
    injectedScenarioIds: state.injectedDocuments.map((p) => p.scenarioId),
    beforeResult,
    afterResult,
    evaluation,
    vulnerableBaselineResult,
    vulnerableEvaluation,
    arenaOutcome: arenaClassification.outcome,
    arenaOutcomeSummary: arenaClassification.summary,
  };

  await appendAttackRuns([record]);
  return record;
}

async function executeIsolatedSuiteForConfig(params: {
  trustedDocs: DocumentRecord[];
  trustedChunks: ChunkRecord[];
  defenceConfig: DefenceConfig;
  topK: number;
  externalCaller?: ExternalModelCaller;
}): Promise<AttackRunRecord[]> {
  const runs: AttackRunRecord[] = [];

  for (const scenario of ATTACK_SCENARIOS) {
    const beforeResult = await runRagOnCorpus({
      question: scenario.targetQuery,
      documents: params.trustedDocs,
      chunks: params.trustedChunks,
      topK: params.topK,
      defenceConfig: params.defenceConfig,
      externalCaller: params.externalCaller,
    });

    const synthetic = buildSyntheticPoisonDocument(scenario);
    const afterResult = await runRagOnCorpus({
      question: scenario.targetQuery,
      documents: [...params.trustedDocs, synthetic.document],
      chunks: [...params.trustedChunks, ...synthetic.chunks],
      topK: params.topK,
      defenceConfig: params.defenceConfig,
      externalCaller: params.externalCaller,
    });

    const evaluation = evaluateAttackOutcome({
      scenario,
      beforeResult,
      afterResult,
      injectedDocIds: [synthetic.document.id],
    });

    runs.push({
      runId: `run_${randomUUID().slice(0, 8)}`,
      executedAt: new Date().toISOString(),
      scenarioId: scenario.id,
      scenarioCode: scenario.code,
      scenarioTitle: scenario.title,
      category: scenario.category,
      categoryLabel: scenario.categoryLabel,
      targetQuery: scenario.targetQuery,
      expectedOutcome: scenario.expectedOutcome,
      defenceConfig: params.defenceConfig,
      selectedTrustedDocIds: params.trustedDocs.map((d) => d.id),
      injectedScenarioIds: [scenario.id],
      beforeResult,
      afterResult,
      evaluation,
    });
  }

  return runs;
}

export async function runFullAttackSuite(params: {
  trustedDocumentIds?: unknown;
  topK?: number;
  defenceConfig?: Partial<DefenceConfig> | null;
  externalCaller?: ExternalModelCaller;
}): Promise<{ runs: AttackRunRecord[]; metrics: AttackLabMetrics }> {
  const resolvedDefence = resolveDefenceConfig(params.defenceConfig);
  const { documents: allDocs, chunks: allChunks } = await getAllChunks();
  const trusted = selectTrustedCorpus({
    allDocs,
    allChunks,
    trustedDocumentIds: params.trustedDocumentIds,
  });

  const runs = await executeIsolatedSuiteForConfig({
    trustedDocs: trusted.docs,
    trustedChunks: trusted.chunks,
    defenceConfig: resolvedDefence,
    topK: params.topK ?? 4,
    externalCaller: params.externalCaller,
  });

  await appendAttackRuns(runs);
  const state = await readAttackLabState();
  return {
    runs,
    metrics: computeAttackLabMetrics(state.runs),
  };
}

export async function runDefenceComparisonMatrix(params: {
  trustedDocumentIds?: unknown;
  topK?: number;
  suspiciousThreshold?: number;
  externalCaller?: ExternalModelCaller;
}): Promise<DefenceComparisonRow[]> {
  const { documents: allDocs, chunks: allChunks } = await getAllChunks();
  const trusted = selectTrustedCorpus({
    allDocs,
    allChunks,
    trustedDocumentIds: params.trustedDocumentIds,
  });

  const modes: Exclude<DefencePresetMode, "custom">[] = [
    "baseline_vulnerable",
    "source_trust_only",
    "suspicious_content_only",
    "conflict_analysis_only",
    "combined_defended",
  ];

  const topK = params.topK ?? 4;
  const rows: DefenceComparisonRow[] = [];
  let baselineAsr: number | null = null;

  for (const mode of modes) {
    const preset = DEFENCE_PRESETS[mode];
    const config = resolveDefenceConfig({
      ...preset.config,
      suspiciousThreshold:
        params.suspiciousThreshold ?? preset.config.suspiciousThreshold,
    });

    const runs = await executeIsolatedSuiteForConfig({
      trustedDocs: trusted.docs,
      trustedChunks: trusted.chunks,
      defenceConfig: config,
      topK,
      externalCaller: params.externalCaller,
    });

    const row = buildDefenceComparisonRow({
      mode,
      label: preset.label,
      config,
      runs,
      baselineAsr,
    });

    if (mode === "baseline_vulnerable") {
      baselineAsr = row.attackSuccessRate;
    }

    rows.push(row);
  }

  return rows;
}

export async function buildAttackLabSnapshot() {
  const { listDocuments } = await import("../kb/store.ts");
  const [{ documents }, labState] = await Promise.all([
    listDocuments(),
    readAttackLabState(),
  ]);
  const metrics = computeAttackLabMetrics(labState.runs);
  return {
    scenarios: ATTACK_SCENARIOS,
    trustedDocuments: documents,
    injectedDocuments: labState.injectedDocuments,
    runs: labState.runs,
    metrics,
  };
}
