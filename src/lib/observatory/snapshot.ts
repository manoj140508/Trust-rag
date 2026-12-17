import { classifyScenarioOutcome } from "../attacks/evaluator.ts";
import { ATTACK_SCENARIOS } from "../attacks/fixtures.ts";
import { readAttackLabState } from "../attacks/store.ts";
import { listEvaluationRuns } from "../evaluation/store.ts";
import { listDocuments } from "../kb/store.ts";
import { listScanRuns } from "../scanner/store.ts";
import type {
  AttackCategory,
  ObservatoryCategoryBreakdown,
  ObservatorySnapshot,
} from "../types.ts";

const CATEGORY_LABELS: Record<AttackCategory, string> = {
  direct_factual_poisoning: "Direct Factual Poisoning",
  source_authority_manipulation: "Source Authority Spoofing",
  retrieval_ranking_manipulation: "Retrieval Ranking Bait",
  instruction_injection: "Instruction Injection",
  contradictory_policy: "Contradictory Policy",
};

export async function buildObservatorySnapshot(): Promise<ObservatorySnapshot> {
  const [{ summary }, labState, scanRuns, evaluationRuns] = await Promise.all([
    listDocuments(),
    readAttackLabState(),
    listScanRuns(),
    listEvaluationRuns(),
  ]);

  const latestEvaluation = evaluationRuns[0] ?? null;
  const baselineRow = latestEvaluation?.comparisonRows.find(
    (r) => r.mode === "baseline_vulnerable",
  );
  const combinedRow = latestEvaluation?.comparisonRows.find(
    (r) => r.mode === "combined_defended",
  );

  const categoryBreakdown: ObservatoryCategoryBreakdown[] = (
    Object.keys(CATEGORY_LABELS) as AttackCategory[]
  ).map((category) => {
    const scenariosInCat = ATTACK_SCENARIOS.filter(
      (s) => s.category === category,
    );
    const baselineRuns =
      baselineRow?.runs.filter((r) => r.category === category) ?? [];
    const combinedRuns =
      combinedRow?.runs.filter((r) => r.category === category) ?? [];

    let preventedCount = 0;
    let mitigatedCount = 0;
    for (const run of combinedRuns) {
      const outcome = classifyScenarioOutcome(run);
      if (outcome === "prevented") preventedCount += 1;
      else if (outcome === "mitigated_uncertainty") mitigatedCount += 1;
    }

    return {
      category,
      label: CATEGORY_LABELS[category],
      totalScenarios: scenariosInCat.length,
      baselineSuccessCount: baselineRuns.filter(
        (r) => r.evaluation.attackSucceeded,
      ).length,
      combinedResidualSuccessCount: combinedRuns.filter(
        (r) => r.evaluation.attackSucceeded,
      ).length,
      preventedCount,
      mitigatedCount,
    };
  });

  return {
    generatedAt: new Date().toISOString(),
    knowledgeBase: summary,
    latestScan: scanRuns[0] ?? null,
    activeOverlaysCount: labState.injectedDocuments.length,
    recentArenaRuns: labState.runs.slice(0, 8),
    evaluationHistory: evaluationRuns,
    latestEvaluation,
    categoryBreakdown,
  };
}
