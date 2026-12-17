import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { runSingleAttackScenario } from "../src/lib/attacks/runner.ts";
import { clearAttackLabState } from "../src/lib/attacks/store.ts";
import {
  clearEvaluationHistory,
  executeAndPersistEvaluation,
} from "../src/lib/evaluation/store.ts";
import {
  clearKnowledgeBase,
  loadVerifiedSamplePolicies,
} from "../src/lib/kb/store.ts";
import { buildObservatorySnapshot } from "../src/lib/observatory/snapshot.ts";
import {
  clearScannerHistory,
  executeAndPersistThreatScan,
} from "../src/lib/scanner/store.ts";

describe("Live RAG Security Observatory", () => {
  let tmpDir: string;
  let prevDataDir: string | undefined;

  before(async () => {
    prevDataDir = process.env.TRUSTRAG_DATA_DIR;
    tmpDir = await mkdtemp(path.join(os.tmpdir(), "trustrag-obs-test-"));
    process.env.TRUSTRAG_DATA_DIR = tmpDir;
    await clearKnowledgeBase();
    await clearAttackLabState();
    await clearEvaluationHistory();
    await clearScannerHistory();
  });

  after(async () => {
    await clearScannerHistory();
    await clearEvaluationHistory();
    await clearAttackLabState();
    await clearKnowledgeBase();
    if (prevDataDir === undefined) {
      delete process.env.TRUSTRAG_DATA_DIR;
    } else {
      process.env.TRUSTRAG_DATA_DIR = prevDataDir;
    }
    await rm(tmpDir, { recursive: true, force: true });
  });

  it("reports honest empty states when no documents, scans, arena runs, or evaluations exist", async () => {
    const snap = await buildObservatorySnapshot();
    assert.equal(snap.knowledgeBase.totalDocuments, 0);
    assert.equal(snap.latestScan, null);
    assert.equal(snap.activeOverlaysCount, 0);
    assert.equal(snap.recentArenaRuns.length, 0);
    assert.equal(snap.latestEvaluation, null);
    assert.equal(snap.evaluationHistory.length, 0);
    assert.ok(snap.categoryBreakdown.every((c) => c.baselineSuccessCount === 0));
  });

  it("aggregates real telemetry from KB, Threat Scanner, Red vs Blue Arena, and Evaluation runs", async () => {
    await loadVerifiedSamplePolicies();
    await runSingleAttackScenario({
      scenarioId: "atk-direct-factual-gift-limit",
      defenceConfig: { mode: "combined_defended" },
    });
    await executeAndPersistThreatScan({
      scope: "full_kb",
      includeOverlays: true,
    });
    await executeAndPersistEvaluation({
      topK: 4,
      suspiciousThreshold: 0.45,
    });

    const snap = await buildObservatorySnapshot();
    assert.equal(snap.knowledgeBase.totalDocuments, 2);
    assert.equal(snap.activeOverlaysCount, 1);
    assert.ok(snap.latestScan);
    assert.equal(snap.latestScan.totalDocumentsScanned, 3);
    assert.equal(snap.recentArenaRuns.length, 1);
    assert.equal(snap.recentArenaRuns[0].arenaOutcome, "prevention");
    assert.ok(snap.latestEvaluation);
    assert.equal(snap.latestEvaluation.baselineSummary.attackSuccessCount, 5);
    assert.equal(
      snap.latestEvaluation.combinedDefendedSummary.residualAttackSuccessRate,
      0,
    );

    const directFactual = snap.categoryBreakdown.find(
      (c) => c.category === "direct_factual_poisoning",
    );
    assert.ok(directFactual);
    assert.equal(directFactual.baselineSuccessCount, 1);
    assert.equal(directFactual.preventedCount, 1);
  });
});
