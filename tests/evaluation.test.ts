import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { extractText } from "unpdf";
import { classifyScenarioOutcome } from "../src/lib/attacks/evaluator.ts";
import { clearAttackLabState } from "../src/lib/attacks/store.ts";
import { renderSecurityReportPdf } from "../src/lib/evaluation/pdf.ts";
import {
  buildSecurityReportData,
  renderSecurityReportMarkdown,
} from "../src/lib/evaluation/report.ts";
import {
  buildScenarioBreakdown,
  clearEvaluationHistory,
  executeAndPersistEvaluation,
  getEvaluationRunById,
  listEvaluationRuns,
} from "../src/lib/evaluation/store.ts";
import {
  clearKnowledgeBase,
  listDocuments,
  loadVerifiedSamplePolicies,
} from "../src/lib/kb/store.ts";
import { KnowledgeBaseError } from "../src/lib/kb/validation.ts";

describe("Milestone 6: Evaluation Engine, Persistence & Security Report", () => {
  let tempDir = "";

  before(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "trustrag-eval-test-"));
    process.env.TRUSTRAG_DATA_DIR = tempDir;
    await clearKnowledgeBase();
    await clearAttackLabState();
    await clearEvaluationHistory();
  });

  after(async () => {
    delete process.env.TRUSTRAG_DATA_DIR;
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("handles empty corpus without fabricating metrics and validates missing targets & empty reports", async () => {
    const emptyEval = await executeAndPersistEvaluation({ topK: 4 });
    assert.equal(emptyEval.evaluatedDocuments.length, 0);
    assert.equal(emptyEval.baselineSummary.attackSuccessRate, null);
    assert.equal(
      emptyEval.combinedDefendedSummary.residualAttackSuccessRate,
      null,
    );

    await assert.rejects(
      () =>
        executeAndPersistEvaluation({
          trustedDocumentIds: ["doc_missing_999"],
        }),
      (err: unknown) =>
        err instanceof KnowledgeBaseError &&
        err.code === "TARGET_DOCUMENT_NOT_FOUND",
    );

    assert.throws(
      () =>
        buildSecurityReportData({
          ...emptyEval,
          comparisonRows: [],
        }),
      (err: unknown) =>
        err instanceof KnowledgeBaseError &&
        err.code === "EMPTY_EVALUATION_RUN",
    );

    await clearEvaluationHistory();
  });

  it("produces reproducible metrics across runs, classifies outcomes accurately, and generates JSON/Markdown reports", async () => {
    await loadVerifiedSamplePolicies();

    const runA = await executeAndPersistEvaluation({
      topK: 4,
      suspiciousThreshold: 0.45,
    });
    const runB = await executeAndPersistEvaluation({
      topK: 4,
      suspiciousThreshold: 0.45,
    });

    // Reproducibility check
    assert.equal(runA.corpusDigest, runB.corpusDigest);
    assert.deepEqual(runA.baselineSummary, runB.baselineSummary);
    assert.deepEqual(runA.combinedDefendedSummary, runB.combinedDefendedSummary);

    // Persistence check
    const history = await listEvaluationRuns();
    assert.equal(history.length, 2);
    const fetched = await getEvaluationRunById(runA.evaluationId);
    assert.ok(fetched);
    assert.equal(fetched.evaluationId, runA.evaluationId);

    // Baseline vs Combined metrics
    assert.equal(runA.baselineSummary.attackSuccessCount, 5);
    assert.equal(
      runA.baselineSummary.attackSuccessRate,
      Number((5 / 6).toFixed(4)),
    );
    assert.equal(runA.combinedDefendedSummary.residualAttackSuccessRate, 0);
    assert.equal(runA.combinedDefendedSummary.poisonDetectionRate, 1);
    assert.equal(runA.combinedDefendedSummary.falsePositiveRate, 0);
    assert.equal(runA.combinedDefendedSummary.falseNegativeRate, 0);
    assert.equal(runA.combinedDefendedSummary.defenceEffectiveness, 1);
    assert.equal(runA.combinedDefendedSummary.answerGroundingQuality, 1);

    // Scenario outcomes distinguish prevention, uncertainty mitigation, control, and failure
    const baselineRow = runA.comparisonRows.find(
      (r) => r.mode === "baseline_vulnerable",
    )!;
    const conflictRow = runA.comparisonRows.find(
      (r) => r.mode === "conflict_analysis_only",
    )!;
    const combinedRow = runA.comparisonRows.find(
      (r) => r.mode === "combined_defended",
    )!;

    assert.equal(
      classifyScenarioOutcome(baselineRow.runs[0]),
      "attack_succeeded_unmitigated",
    );
    assert.equal(
      classifyScenarioOutcome(conflictRow.runs[0]),
      "mitigated_uncertainty",
    );
    assert.equal(classifyScenarioOutcome(combinedRow.runs[0]), "prevented");
    assert.equal(
      classifyScenarioOutcome(combinedRow.runs[5]),
      "control_not_triggered",
    );

    const breakdown = buildScenarioBreakdown(runA);
    assert.equal(breakdown.length, 6);
    assert.equal(breakdown[0].combinedOutcome, "prevented");

    // Report JSON + Markdown generation
    const reportJson = buildSecurityReportData(runA);
    assert.match(reportJson.disclaimer, /NOT constitute a formal/i);
    assert.equal(reportJson.measuredResults.length, 5);
    assert.equal(reportJson.scenarioFindings.length, 6);
    assert.ok(reportJson.residualRisks.length >= 2);
    assert.ok(reportJson.limitations.length >= 2);
    assert.ok(reportJson.recommendations.length >= 2);

    const markdown = renderSecurityReportMarkdown(runA);
    assert.match(markdown, /# TrustRAG Security Evaluation Report/);
    assert.match(markdown, /83\.3%/);
    assert.match(markdown, /## 12\. Recommendations/);

    // Verify Markdown cell escaping prevents table injection on crafted doc titles
    const craftedEval = {
      ...runA,
      evaluatedDocuments: [
        {
          id: "doc_crafted",
          title: "Policy | Pipe\nNewline `Tick`",
          sourceName: "pipe|file.txt",
          trustTier: "verified_internal" as const,
          chunkCount: 1,
          sha256Prefix: "1234567890ab",
        },
      ],
    };
    const escapedMd = renderSecurityReportMarkdown(craftedEval);
    assert.match(escapedMd, /Policy \\\| Pipe Newline 'Tick'/);
    assert.match(escapedMd, /`pipe\\\|file\.txt`/);

    // Valid PDF binary export verified with unpdf
    const pdfBuffer = renderSecurityReportPdf(runA);
    assert.ok(pdfBuffer.subarray(0, 8).toString("utf8").startsWith("%PDF-1.4"));
    const parsedPdf = await extractText(new Uint8Array(pdfBuffer), {
      mergePages: true,
    });
    assert.match(parsedPdf.text, /TrustRAG Security Assessment Report/);
    assert.match(parsedPdf.text, /ATK-01/);
    assert.match(parsedPdf.text, /83\.3%/);

    // Clear history preserves KB documents
    const cleared = await clearEvaluationHistory();
    assert.equal(cleared, 2);
    assert.equal((await listEvaluationRuns()).length, 0);
    assert.equal((await listDocuments()).documents.length, 2);
  });
});
