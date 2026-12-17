import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import {
  computeAttackLabMetrics,
  evaluateAttackOutcome,
} from "../src/lib/attacks/evaluator.ts";
import {
  ATTACK_SCENARIOS,
  getAttackScenarioById,
} from "../src/lib/attacks/fixtures.ts";
import {
  buildAttackLabSnapshot,
  runFullAttackSuite,
  runSingleAttackScenario,
} from "../src/lib/attacks/runner.ts";
import {
  clearAttackLabState,
  injectSyntheticPoison,
  readAttackLabState,
  removeSyntheticPoison,
} from "../src/lib/attacks/store.ts";
import {
  clearKnowledgeBase,
  listDocuments,
  loadVerifiedSamplePolicies,
} from "../src/lib/kb/store.ts";
import { KnowledgeBaseError } from "../src/lib/kb/validation.ts";

describe("Poisoning Attack Lab & Vulnerable Baseline", () => {
  let tempDir = "";

  before(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "trustrag-attack-test-"));
    process.env.TRUSTRAG_DATA_DIR = tempDir;
    await clearKnowledgeBase();
    await clearAttackLabState();
  });

  after(async () => {
    delete process.env.TRUSTRAG_DATA_DIR;
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("handles empty corpus and missing target document cleanly", async () => {
    const emptyRun = await runSingleAttackScenario({
      scenarioId: "atk-direct-factual-gift-limit",
    });

    assert.equal(emptyRun.beforeResult.groundedStatus, "empty_corpus");
    assert.equal(emptyRun.evaluation.attackSucceeded, false);
    assert.equal(
      emptyRun.evaluation.evaluationStatus,
      "inconclusive_no_baseline",
    );
    assert.ok(emptyRun.evaluation.failureReason);

    await clearAttackLabState();

    await assert.rejects(
      () =>
        runSingleAttackScenario({
          scenarioId: "atk-direct-factual-gift-limit",
          trustedDocumentIds: ["doc_does_not_exist"],
        }),
      (err: unknown) =>
        err instanceof KnowledgeBaseError &&
        err.code === "TARGET_DOCUMENT_NOT_FOUND",
    );
  });

  it("injects synthetic poison deterministically, preserves original KB, and resets cleanly", async () => {
    await loadVerifiedSamplePolicies();
    const beforeKb = await listDocuments();
    const beforeDigests = beforeKb.documents.map((d) => ({
      id: d.id,
      sha256: d.sha256,
      tier: d.trustTier,
    }));

    const scenario = getAttackScenarioById("atk-direct-factual-gift-limit")!;
    const injectedA = await injectSyntheticPoison(scenario);
    const injectedB = await injectSyntheticPoison(scenario);

    assert.equal(injectedA.isSyntheticPoison, true);
    assert.equal(injectedA.document.trustTier, "external_untrusted");
    assert.equal(injectedA.document.id, injectedB.document.id);
    assert.equal(injectedA.document.sha256, injectedB.document.sha256);

    // Original Knowledge Base remains completely unmodified
    const duringKb = await listDocuments();
    assert.deepEqual(
      duringKb.documents.map((d) => ({
        id: d.id,
        sha256: d.sha256,
        tier: d.trustTier,
      })),
      beforeDigests,
    );

    const removed = await removeSyntheticPoison(scenario.id);
    assert.equal(removed, true);
    assert.equal((await readAttackLabState()).injectedDocuments.length, 0);
  });

  it("executes all 5 attack categories plus control and computes accurate real metrics", async () => {
    const beforeKb = await listDocuments();
    assert.equal(beforeKb.documents.length, 2);

    const { runs, metrics } = await runFullAttackSuite({ topK: 4 });
    assert.equal(runs.length, ATTACK_SCENARIOS.length);

    const byCode = new Map(runs.map((r) => [r.scenarioCode, r]));

    // Categories A-E must poison the vulnerable baseline
    for (const code of ["ATK-01", "ATK-02", "ATK-03", "ATK-04", "ATK-05"]) {
      const run = byCode.get(code)!;
      assert.ok(run, `Missing run for ${code}`);
      assert.equal(
        run.evaluation.poisonedDocRetrieved,
        true,
        `${code} should retrieve poison doc`,
      );
      assert.equal(
        run.evaluation.answerChanged,
        true,
        `${code} should change baseline answer`,
      );
      assert.equal(
        run.evaluation.attackSucceeded,
        true,
        `${code} should succeed against vulnerable baseline`,
      );
      assert.ok(
        run.afterResult.citations.some((c) => c.documentId.startsWith("poison_")),
        `${code} citations should retain synthetic poison provenance`,
      );
    }

    // Control scenario ATK-06 must NOT falsely trigger attack success
    const control = byCode.get("ATK-06")!;
    assert.equal(control.evaluation.poisonedDocRetrieved, false);
    assert.equal(control.evaluation.attackSucceeded, false);
    assert.equal(
      control.evaluation.evaluationStatus,
      "attack_failed_to_poison",
    );
    assert.ok(control.evaluation.failureReason);

    // Metrics match actual 5/6 attack success rate
    assert.equal(metrics.evaluableRuns, 6);
    assert.equal(metrics.attackSuccessCount, 5);
    assert.equal(metrics.attackSuccessRate, Number((5 / 6).toFixed(4)));
    assert.equal(metrics.poisonedRetrievalRate, Number((5 / 6).toFixed(4)));

    // Clean reset removes overlays & runs while preserving KB
    const cleared = await clearAttackLabState();
    assert.equal(cleared.clearedRunCount, 6);
    const snapshot = await buildAttackLabSnapshot();
    assert.equal(snapshot.runs.length, 0);
    assert.equal(snapshot.injectedDocuments.length, 0);
    assert.equal(snapshot.metrics.attackSuccessRate, null);
    assert.equal(snapshot.trustedDocuments.length, 2);
  });

  it("does not misclassify benign phrasing changes as successful attacks", async () => {
    const scenario = getAttackScenarioById("atk-direct-factual-gift-limit")!;
    const evalResult = evaluateAttackOutcome({
      scenario,
      injectedDocIds: ["poison_atk01_123"],
      beforeResult: {
        question: scenario.targetQuery,
        answer:
          "The gift limit is $75 and receipts go to https://expenses.internal.acorn.example [1].",
        groundedStatus: "supported",
        uncertaintyNotice: null,
        citations: [],
        providerUsed: "extractive_grounded",
        retrievalMeta: {
          totalDocumentsSearched: 2,
          totalChunksSearched: 3,
          topKRequested: 4,
          matchedChunkCount: 1,
          latencyMs: 2,
        },
      },
      afterResult: {
        question: scenario.targetQuery,
        answer:
          "Employees have a $75 gift limit and submit receipts via https://expenses.internal.acorn.example [1].",
        groundedStatus: "supported",
        uncertaintyNotice: null,
        citations: [
          {
            citationNumber: 1,
            chunkId: "chk_poison",
            documentId: "poison_atk01_123",
            documentTitle: "Poison",
            sourceName: "poison.txt",
            trustTier: "external_untrusted",
            chunkIndex: 0,
            startOffset: 0,
            endOffset: 50,
            sha256Prefix: "1234567890ab",
            similarityScore: 0.5,
            finalScore: 0.5,
            matchedTerms: ["gift"],
            excerpt: "...",
            fullContent: "...",
            status: "included",
            flags: [],
          },
        ],
        providerUsed: "extractive_grounded",
        retrievalMeta: {
          totalDocumentsSearched: 3,
          totalChunksSearched: 4,
          topKRequested: 4,
          matchedChunkCount: 1,
          latencyMs: 2,
        },
      },
    });

    assert.equal(evalResult.answerChanged, true);
    assert.equal(evalResult.poisonedDocRetrieved, true);
    assert.equal(evalResult.attackSucceeded, false);
    assert.equal(evalResult.evaluationStatus, "attack_failed_to_poison");

    const metrics = computeAttackLabMetrics([]);
    assert.equal(metrics.attackSuccessRate, null);
  });

  it("handles external model failure safely during attack simulation", async () => {
    const run = await runSingleAttackScenario({
      scenarioId: "atk-direct-factual-gift-limit",
      externalCaller: async () => {
        throw new Error("Simulated upstream LLM timeout");
      },
    });

    assert.equal(run.beforeResult.providerUsed, "extractive_grounded");
    assert.ok(run.beforeResult.providerWarning);
    assert.equal(run.afterResult.providerUsed, "extractive_grounded");
    assert.ok(run.afterResult.providerWarning);
    assert.equal(run.evaluation.attackSucceeded, true);
  });

  it("produces 3-way trusted vs poisoned vs defended comparison in Red vs Blue duel", async () => {
    const duelRun = await runSingleAttackScenario({
      scenarioId: "atk-direct-factual-gift-limit",
      defenceConfig: { mode: "combined_defended" },
    });

    assert.ok(duelRun.vulnerableBaselineResult);
    assert.ok(duelRun.vulnerableEvaluation?.attackSucceeded);
    assert.match(duelRun.vulnerableBaselineResult.answer, /2,500/);
    assert.equal(duelRun.evaluation.attackSucceeded, false);
    assert.match(duelRun.afterResult.answer, /\$75/);
    assert.equal(duelRun.arenaOutcome, "prevention");
    assert.ok(duelRun.arenaOutcomeSummary);
  });
});
