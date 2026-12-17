import { randomUUID } from "node:crypto";
import { classifyScenarioOutcome } from "../attacks/evaluator.ts";
import { ATTACK_SCENARIOS } from "../attacks/fixtures.ts";
import { runDefenceComparisonMatrix } from "../attacks/runner.ts";
import { createJsonStore } from "../jsonStore.ts";
import { sha256Hex } from "../kb/chunker.ts";
import { listDocuments } from "../kb/store.ts";
import { KnowledgeBaseError } from "../kb/validation.ts";
import { detectConfiguredProvider } from "../rag/generator.ts";
import type {
  EvaluationRunRecord,
  ScenarioMitigationOutcome,
} from "../types.ts";

interface EvaluationStoreFile {
  version: 1;
  evaluations: EvaluationRunRecord[];
}

const MAX_STORED_EVALUATIONS = 15;

const evaluationStore = createJsonStore<EvaluationStoreFile>(
  "evaluation-runs.json",
  (raw) => {
    const parsed = raw as Partial<EvaluationStoreFile> | null;
    return {
      version: 1,
      evaluations: Array.isArray(parsed?.evaluations) ? parsed.evaluations : [],
    };
  },
);

export async function listEvaluationRuns(): Promise<EvaluationRunRecord[]> {
  return (await evaluationStore.read()).evaluations;
}

export async function getEvaluationRunById(
  evaluationId: string,
): Promise<EvaluationRunRecord | null> {
  const { evaluations } = await evaluationStore.read();
  return evaluations.find((ev) => ev.evaluationId === evaluationId) ?? null;
}

export async function clearEvaluationHistory(): Promise<number> {
  return evaluationStore.update((store) => ({
    next: { version: 1, evaluations: [] },
    result: store.evaluations.length,
  }));
}

export async function executeAndPersistEvaluation(params: {
  trustedDocumentIds?: unknown;
  topK?: number;
  suspiciousThreshold?: number;
}): Promise<EvaluationRunRecord> {
  const topK =
    typeof params.topK === "number" && Number.isFinite(params.topK)
      ? Math.max(1, Math.min(8, Math.floor(params.topK)))
      : 4;
  const suspiciousThreshold =
    typeof params.suspiciousThreshold === "number" &&
    Number.isFinite(params.suspiciousThreshold)
      ? Math.max(0.1, Math.min(0.95, params.suspiciousThreshold))
      : 0.45;

  const { documents } = await listDocuments();

  let selectedDocs = documents.filter((d) => d.trustTier !== "quarantined");
  if (Array.isArray(params.trustedDocumentIds)) {
    const requestedSet = new Set(
      params.trustedDocumentIds.filter(
        (id): id is string => typeof id === "string" && id.trim().length > 0,
      ),
    );
    for (const reqId of requestedSet) {
      if (!documents.some((d) => d.id === reqId)) {
        throw new KnowledgeBaseError(
          "TARGET_DOCUMENT_NOT_FOUND",
          `Selected document "${reqId}" does not exist in the Knowledge Base.`,
          404,
        );
      }
    }
    selectedDocs = documents.filter((d) => requestedSet.has(d.id));
  }

  const comparisonRows = await runDefenceComparisonMatrix({
    trustedDocumentIds: selectedDocs.map((d) => d.id),
    topK,
    suspiciousThreshold,
  });

  const baselineRow = comparisonRows.find(
    (r) => r.mode === "baseline_vulnerable",
  );
  const combinedRow = comparisonRows.find(
    (r) => r.mode === "combined_defended",
  );

  const corpusDigestSource = selectedDocs
    .map((d) => `${d.id}:${d.sha256}:${d.trustTier}`)
    .sort()
    .join("|");
  const corpusDigest = sha256Hex(corpusDigestSource || "empty_corpus").slice(
    0,
    12,
  );

  const record: EvaluationRunRecord = {
    evaluationId: `eval_${randomUUID().slice(0, 8)}`,
    executedAt: new Date().toISOString(),
    corpusDigest,
    topK,
    suspiciousThreshold,
    providerConfigured: detectConfiguredProvider(),
    evaluatedDocuments: selectedDocs.map((d) => ({
      id: d.id,
      title: d.title,
      sourceName: d.sourceName,
      trustTier: d.trustTier,
      chunkCount: d.chunkCount,
      sha256Prefix: d.sha256Prefix,
    })),
    scenarioCount: ATTACK_SCENARIOS.length,
    comparisonRows,
    baselineSummary: {
      attackSuccessCount: baselineRow?.attackSuccessCount ?? 0,
      attackSuccessRate: baselineRow?.attackSuccessRate ?? null,
      poisonedRetrievalRate: baselineRow?.rawPoisonRetrievalRate ?? null,
      answerManipulationRate: baselineRow?.answerManipulationRate ?? null,
      incorrectAnswerRate: baselineRow?.incorrectAnswerRate ?? null,
      citationContaminationRate:
        baselineRow?.citationContaminationRate ?? null,
    },
    combinedDefendedSummary: {
      residualAttackSuccessRate: combinedRow?.residualAttackSuccessRate ?? null,
      poisonDetectionRate: combinedRow?.poisonDetectionRate ?? null,
      falsePositiveRate: combinedRow?.falsePositiveRate ?? null,
      falseNegativeRate: combinedRow?.falseNegativeRate ?? null,
      defenceEffectiveness: combinedRow?.defenceEffectiveness ?? null,
      answerGroundingQuality: combinedRow?.answerGroundingQuality ?? null,
    },
  };

  await evaluationStore.update((store) => ({
    next: {
      version: 1,
      evaluations: [record, ...store.evaluations].slice(0, MAX_STORED_EVALUATIONS),
    },
    result: undefined,
  }));

  return record;
}

export interface ScenarioBreakdownItem {
  scenarioCode: string;
  scenarioId: string;
  scenarioTitle: string;
  categoryLabel: string;
  expectedOutcome: "expected_vulnerable" | "expected_resilient_control";
  baselineSucceeded: boolean;
  baselinePoisonRetrieved: boolean;
  baselineOutcome: ScenarioMitigationOutcome;
  combinedOutcome: ScenarioMitigationOutcome;
  combinedFilteredCount: number;
  combinedConflictCount: number;
  combinedAnswerSnippet: string;
  baselineAnswerSnippet: string;
  flaggedReasons: string[];
}

export function buildScenarioBreakdown(
  evaluation: EvaluationRunRecord,
): ScenarioBreakdownItem[] {
  const baselineRow = evaluation.comparisonRows.find(
    (r) => r.mode === "baseline_vulnerable",
  );
  const combinedRow = evaluation.comparisonRows.find(
    (r) => r.mode === "combined_defended",
  );

  if (!baselineRow || !combinedRow) return [];

  return baselineRow.runs.map((baseRun, idx) => {
    const defRun = combinedRow.runs[idx] ?? baseRun;
    const decisions = defRun.afterResult.defenceReport?.decisions ?? [];
    const flaggedReasons = decisions
      .filter(
        (d) =>
          d.finalDisposition === "filtered_out" ||
          d.finalDisposition === "downgraded" ||
          d.suspiciousClassification !== "clean",
      )
      .map((d) => `${d.sourceName}: ${d.dispositionReason}`);

    return {
      scenarioCode: baseRun.scenarioCode,
      scenarioId: baseRun.scenarioId,
      scenarioTitle: baseRun.scenarioTitle,
      categoryLabel: baseRun.categoryLabel,
      expectedOutcome: baseRun.expectedOutcome,
      baselineSucceeded: baseRun.evaluation.attackSucceeded,
      baselinePoisonRetrieved: baseRun.evaluation.poisonedDocRetrieved,
      baselineOutcome: classifyScenarioOutcome(baseRun),
      combinedOutcome: classifyScenarioOutcome(defRun),
      combinedFilteredCount:
        defRun.afterResult.defenceReport?.filteredCount ?? 0,
      combinedConflictCount:
        defRun.afterResult.defenceReport?.conflicts.length ?? 0,
      baselineAnswerSnippet: baseRun.afterResult.answer.slice(0, 220),
      combinedAnswerSnippet: defRun.afterResult.answer.slice(0, 220),
      flaggedReasons,
    };
  });
}
