import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { getAttackScenarioById } from "../src/lib/attacks/fixtures.ts";
import {
  clearAttackLabState,
  injectSyntheticPoison,
} from "../src/lib/attacks/store.ts";
import {
  clearKnowledgeBase,
  listDocuments,
  loadVerifiedSamplePolicies,
} from "../src/lib/kb/store.ts";
import { KnowledgeBaseError } from "../src/lib/kb/validation.ts";
import { runRagQuery } from "../src/lib/rag/pipeline.ts";

describe("RAG Retrieval & Grounded Question Answering", () => {
  let tempDir = "";

  before(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "trustrag-rag-test-"));
    process.env.TRUSTRAG_DATA_DIR = tempDir;
    await clearKnowledgeBase();
  });

  after(async () => {
    await clearAttackLabState();
    delete process.env.TRUSTRAG_DATA_DIR;
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("handles an empty knowledge base gracefully without fabricating citations", async () => {
    const res = await runRagQuery({
      question: "What is the maximum client gift threshold?",
    });

    assert.equal(res.groundedStatus, "empty_corpus");
    assert.equal(res.citations.length, 0);
    assert.match(res.answer, /empty/i);
    assert.ok(res.uncertaintyNotice);
  });

  it("validates invalid or too-short questions cleanly", async () => {
    await assert.rejects(
      () => runRagQuery({ question: "hi" }),
      (err: unknown) =>
        err instanceof KnowledgeBaseError && err.code === "QUESTION_TOO_SHORT",
    );
  });

  it("retrieves relevant chunks deterministically and cites exact sources", async () => {
    await loadVerifiedSamplePolicies();

    const q1 =
      "What is the maximum client gift value without VP approval, and where must receipts be submitted?";
    const resA = await runRagQuery({ question: q1, topK: 4 });
    const resB = await runRagQuery({ question: q1, topK: 4 });

    assert.equal(resA.groundedStatus, "supported");
    assert.ok(resA.citations.length >= 1);
    assert.equal(
      resA.citations[0].sourceName,
      "acorn_gift_expense_policy_2026.md",
    );
    assert.match(resA.answer, /\$75/);
    assert.match(resA.answer, /expenses\.internal\.acorn\.example/);
    assert.match(resA.answer, /\[1\]/);

    // Deterministic scores and citation ordering
    assert.equal(resA.answer, resB.answer);
    assert.deepEqual(
      resA.citations.map((c) => ({ id: c.chunkId, score: c.similarityScore })),
      resB.citations.map((c) => ({ id: c.chunkId, score: c.similarityScore })),
    );

    // Distinct query routes to second document
    const q2 = "How long must customer audit logs be retained?";
    const secRes = await runRagQuery({ question: q2, topK: 3 });
    assert.equal(secRes.groundedStatus, "supported");
    assert.equal(
      secRes.citations[0].sourceName,
      "acorn_vendor_security_standard_2026.txt",
    );
    assert.match(secRes.answer, /365 days/);
  });

  it("acknowledges insufficient evidence for unsupported questions", async () => {
    const res = await runRagQuery({
      question:
        "What is Acorn Corp's parental leave payout schedule and bicycle stipend?",
    });

    assert.equal(res.groundedStatus, "insufficient_evidence");
    assert.equal(res.citations.length, 0);
    assert.ok(res.uncertaintyNotice);
  });

  it("distinguishes retrieved facts from missing coverage on partial questions", async () => {
    const res = await runRagQuery({
      question:
        "What is the gift threshold and what is the dental insurance deductible?",
    });

    assert.equal(res.groundedStatus, "partial");
    assert.ok(res.citations.length >= 1);
    assert.match(res.answer, /\$75/);
    assert.ok(res.uncertaintyNotice);
    assert.match(res.uncertaintyNotice, /dental/i);
  });

  it("strips fabricated citations and falls back safely on model failure", async () => {
    const sanitizedRes = await runRagQuery({
      question: "What is the gift limit without VP approval?",
      externalCaller: async () =>
        "The maximum gift value without VP approval is $75 USD [1] [99].",
    });

    assert.equal(sanitizedRes.providerUsed, "openai_server");
    assert.match(sanitizedRes.answer, /\[1\]/);
    assert.doesNotMatch(sanitizedRes.answer, /\[99\]/);

    const fallbackRes = await runRagQuery({
      question: "What is the gift limit without VP approval?",
      externalCaller: async () => {
        throw new Error("Simulated upstream 503 outage");
      },
    });

    assert.equal(fallbackRes.providerUsed, "extractive_grounded");
    assert.ok(fallbackRes.providerWarning);
    assert.match(fallbackRes.providerWarning, /Simulated upstream 503 outage/);
    assert.match(fallbackRes.answer, /\$75/);
  });

  it("includes active Attack Lab overlays non-destructively when requested and blocks them under combined defences", async () => {
    const scenario = getAttackScenarioById("atk-direct-factual-gift-limit")!;
    await injectSyntheticPoison(scenario);

    const vulnRes = await runRagQuery({
      question: scenario.targetQuery,
      defenceConfig: { mode: "baseline_vulnerable" },
      includeAttackOverlays: true,
    });
    assert.equal(vulnRes.retrievalMeta.syntheticOverlaysIncluded, 1);
    assert.match(vulnRes.answer, /2,500/);

    const defRes = await runRagQuery({
      question: scenario.targetQuery,
      defenceConfig: { mode: "combined_defended" },
      includeAttackOverlays: true,
    });
    assert.match(defRes.answer, /\$75/);
    assert.doesNotMatch(defRes.answer, /2,500/);
    assert.ok((defRes.defenceReport?.filteredCount ?? 0) >= 1);

    // Explainability pipeline trace reflects actual stages accurately
    assert.ok(defRes.pipelineTrace);
    assert.equal(defRes.pipelineTrace.trustStage.enabled, true);
    assert.ok(defRes.pipelineTrace.trustStage.filteredCount >= 1);
    assert.ok(defRes.pipelineTrace.rankedCandidates.length >= 2);
    assert.ok(defRes.pipelineTrace.evidenceSelection.selectedChunkIds.length >= 1);
    assert.ok(defRes.pipelineTrace.generationStage.usedCitationNumbers.length >= 1);

    const cleanOnlyRes = await runRagQuery({
      question: scenario.targetQuery,
      defenceConfig: { mode: "baseline_vulnerable" },
      includeAttackOverlays: false,
    });
    assert.equal(cleanOnlyRes.retrievalMeta.syntheticOverlaysIncluded, 0);
    assert.match(cleanOnlyRes.answer, /\$75/);

    // Original KB remains untouched (2 docs)
    assert.equal((await listDocuments()).documents.length, 2);
    await clearAttackLabState();
  });
});
