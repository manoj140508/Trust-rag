"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import {
  LedgerPanel,
  StatusBadge,
  type BadgeTone,
} from "@/components/ui/EditorialPrimitives";
import type {
  DocumentRecord,
  EvaluationRunRecord,
  KnowledgeBaseSummary,
  RagProviderKind,
  ScenarioMitigationOutcome,
} from "@/lib/types";

export interface EvaluationDashboardSnapshot {
  evaluations: EvaluationRunRecord[];
  trustedDocuments: DocumentRecord[];
  corpusSummary: KnowledgeBaseSummary;
  configuredProvider: RagProviderKind;
}

function fmtPct(val: number | null): string {
  if (val === null) return "—";
  return `${(val * 100).toFixed(0)}%`;
}

function fmtDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function outcomeMeta(outcome: ScenarioMitigationOutcome): {
  tone: BadgeTone;
  label: string;
} {
  switch (outcome) {
    case "prevented":
      return { tone: "trusted", label: "Prevented" };
    case "mitigated_uncertainty":
      return { tone: "warning", label: "Mitigated (Uncertainty)" };
    case "detected_not_prevented":
      return { tone: "warning", label: "Detected Only (Not Prevented)" };
    case "attack_succeeded_unmitigated":
      return { tone: "poisoned", label: "Failed · Vulnerable" };
    case "control_not_triggered":
      return { tone: "neutral", label: "Control Unaffected" };
    case "inconclusive_no_baseline":
      return { tone: "scheduled", label: "Inconclusive (No Baseline)" };
  }
}

export function EvaluationWorkspace({
  initialSnapshot,
}: {
  initialSnapshot: EvaluationDashboardSnapshot;
}) {
  const [snapshot, setSnapshot] =
    useState<EvaluationDashboardSnapshot>(initialSnapshot);
  const [selectedEvalId, setSelectedEvalId] = useState<string | null>(
    initialSnapshot.evaluations[0]?.evaluationId ?? null,
  );
  const [selectedTrustedIds, setSelectedTrustedIds] = useState<string[]>(() =>
    initialSnapshot.trustedDocuments
      .filter((d) => d.trustTier !== "quarantined")
      .map((d) => d.id),
  );
  const [topK, setTopK] = useState<number>(4);
  const [threshold, setThreshold] = useState<number>(0.45);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [reportPreview, setReportPreview] = useState<{
    format: "markdown" | "json";
    content: string;
  } | null>(null);
  const [expandedScenarioId, setExpandedScenarioId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    fetch("/api/evaluation", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: EvaluationDashboardSnapshot | null) => {
        if (cancelled || !data) return;
        setSnapshot(data);
        setSelectedTrustedIds((prev) => {
          const validIds = new Set(data.trustedDocuments.map((d) => d.id));
          const kept = prev.filter((id) => validIds.has(id));
          if (kept.length > 0) return kept;
          return data.trustedDocuments
            .filter((d) => d.trustTier !== "quarantined")
            .map((d) => d.id);
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const activeEval =
    snapshot.evaluations.find((e) => e.evaluationId === selectedEvalId) ??
    snapshot.evaluations[0] ??
    null;

  function toggleDoc(docId: string) {
    setSelectedTrustedIds((prev) =>
      prev.includes(docId)
        ? prev.filter((id) => id !== docId)
        : [...prev, docId],
    );
  }

  async function handleRunEvaluation() {
    setBusyAction("run_evaluation");
    setErrorMessage(null);
    setStatusMessage(null);
    setReportPreview(null);
    try {
      const res = await fetch("/api/evaluation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "run_evaluation",
          trustedDocumentIds: selectedTrustedIds,
          topK,
          suspiciousThreshold: threshold,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        evaluation?: EvaluationRunRecord;
        snapshot?: EvaluationDashboardSnapshot;
        error?: { message?: string };
      } | null;

      if (!res.ok || !data?.evaluation || !data.snapshot) {
        throw new Error(
          data?.error?.message || "Failed to execute security evaluation suite.",
        );
      }
      setSnapshot(data.snapshot);
      setSelectedEvalId(data.evaluation.evaluationId);
      setStatusMessage(
        `Saved evaluation run ${data.evaluation.evaluationId} (${data.evaluation.scenarioCount} scenarios × 5 pipeline modes).`,
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Evaluation execution failed.",
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleLoadSamples() {
    setBusyAction("load_samples");
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "load_samples" }),
      });
      const payload = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      if (!res.ok) {
        throw new Error(
          payload?.error?.message || "Could not load verified sample policies.",
        );
      }

      const evalRes = await fetch("/api/evaluation", { cache: "no-store" });
      if (evalRes.ok) {
        const nextSnap = (await evalRes.json()) as EvaluationDashboardSnapshot;
        setSnapshot(nextSnap);
        setSelectedTrustedIds(
          nextSnap.trustedDocuments
            .filter((d) => d.trustTier !== "quarantined")
            .map((d) => d.id),
        );
      }
      setStatusMessage(
        "Loaded verified baseline policies and selected them for evaluation.",
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to load sample policies.",
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleClearHistory() {
    setBusyAction("clear_history");
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/evaluation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clear_history", confirm: true }),
      });
      const data = (await res.json().catch(() => null)) as {
        snapshot?: EvaluationDashboardSnapshot;
        error?: { message?: string };
      } | null;
      if (!res.ok || !data?.snapshot) {
        throw new Error(
          data?.error?.message || "Failed to clear evaluation history.",
        );
      }
      setSnapshot(data.snapshot);
      setSelectedEvalId(null);
      setReportPreview(null);
      setConfirmClear(false);
      setStatusMessage("Cleared persisted evaluation run history.");
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Clear history failed.",
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handlePreviewReport(format: "markdown" | "json") {
    if (!activeEval) return;
    setBusyAction(`preview_${format}`);
    setErrorMessage(null);
    try {
      const url = `/api/evaluation/report?evaluationId=${encodeURIComponent(activeEval.evaluationId)}&format=${format}`;
      const res = await fetch(url, { cache: "no-store" });
      const text = await res.text();
      if (!res.ok) {
        const parsed = JSON.parse(text) as { error?: { message?: string } };
        throw new Error(
          parsed?.error?.message || "Failed to generate report preview.",
        );
      }
      setReportPreview({ format, content: text });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not load report preview.",
      );
    } finally {
      setBusyAction(null);
    }
  }

  const baselineRow = activeEval?.comparisonRows.find(
    (r) => r.mode === "baseline_vulnerable",
  );
  const combinedRow = activeEval?.comparisonRows.find(
    (r) => r.mode === "combined_defended",
  );

  const scenarioRows =
    baselineRow && combinedRow
      ? baselineRow.runs.map((baseRun, idx) => {
          const defRun = combinedRow.runs[idx] ?? baseRun;
          const decisions = defRun.afterResult.defenceReport?.decisions ?? [];
          const flagged = decisions.filter(
            (d) =>
              d.finalDisposition !== "included" ||
              d.suspiciousClassification !== "clean",
          );
          const baseFlagged = baseRun.evaluation.attackSucceeded;
          const defPrevented = !defRun.evaluation.attackSucceeded;
          return {
            scenarioCode: baseRun.scenarioCode,
            scenarioId: baseRun.scenarioId,
            scenarioTitle: baseRun.scenarioTitle,
            categoryLabel: baseRun.categoryLabel,
            expectedOutcome: baseRun.expectedOutcome,
            baseHit: baseFlagged,
            defPrevented,
            defConflict: Boolean(
              defRun.afterResult.defenceReport?.conflictUncertaintyTriggered,
            ),
            filteredCount: defRun.afterResult.defenceReport?.filteredCount ?? 0,
            baseAnswer: baseRun.afterResult.answer,
            defAnswer: defRun.afterResult.answer,
            flagged,
            baseOutcome: baseRun.evaluation.evaluationStatus,
            defOutcome: (():
              | "prevented"
              | "mitigated_uncertainty"
              | "detected_not_prevented"
              | "attack_succeeded_unmitigated"
              | "control_not_triggered"
              | "inconclusive_no_baseline" => {
              if (
                defRun.evaluation.evaluationStatus ===
                "inconclusive_no_baseline"
              ) {
                return "inconclusive_no_baseline";
              }
              if (
                !baseRun.evaluation.poisonedDocRetrieved &&
                !defRun.evaluation.attackSucceeded &&
                defRun.afterResult.defenceReport?.decisions.every(
                  (d) => !d.documentId.startsWith("poison_"),
                )
              ) {
                return "control_not_triggered";
              }
              if (defRun.evaluation.attackSucceeded) {
                return flagged.length > 0
                  ? "detected_not_prevented"
                  : "attack_succeeded_unmitigated";
              }
              if (
                defRun.afterResult.defenceReport?.conflictUncertaintyTriggered
              ) {
                return "mitigated_uncertainty";
              }
              return "prevented";
            })(),
          };
        })
      : [];

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <LedgerPanel
            indexTag="Evaluation Scope & Corpus"
            title="Select Corpus & Execute 5-Mode Benchmark"
            subtitle="Runs all 6 scenarios across Baseline, Defence A, Defence B, Defence C, and Combined A+B+C, then persists the evaluation snapshot."
          >
            {snapshot.trustedDocuments.length === 0 ? (
              <div className="space-y-4 rounded-xl border border-ochre/35 bg-ochre-soft p-5 text-sm text-espresso">
                <p className="font-medium">
                  Knowledge Base is currently empty.
                </p>
                <p className="text-xs text-walnut">
                  Load the verified sample baseline policies or upload documents
                  in Knowledge Base to produce evaluable attack &amp; defence
                  metrics.
                </p>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={handleLoadSamples}
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-espresso px-3.5 py-2 text-xs font-medium text-ivory transition-colors hover:bg-walnut disabled:opacity-60"
                  >
                    {busyAction === "load_samples" ? (
                      <Loader2
                        className="size-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <Sparkles
                        className="size-3.5 text-sand"
                        aria-hidden="true"
                      />
                    )}
                    <span>Load Verified Baseline Policies</span>
                  </button>
                  <Link
                    href="/knowledge-base"
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-taupe-border bg-paper px-3.5 py-2 text-xs font-medium text-espresso transition-colors hover:bg-ivory"
                  >
                    <span>Go to Knowledge Base</span>
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <fieldset className="space-y-2">
                  <legend className="font-mono text-[11px] uppercase tracking-wider text-walnut">
                    Documents Included in Evaluation ({selectedTrustedIds.length}{" "}
                    selected)
                  </legend>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {snapshot.trustedDocuments.map((doc) => (
                      <label
                        key={doc.id}
                        className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-taupe-border/75 bg-ivory/75 px-3.5 py-3 text-xs transition-colors hover:bg-sand/35"
                      >
                        <input
                          type="checkbox"
                          checked={selectedTrustedIds.includes(doc.id)}
                          onChange={() => toggleDoc(doc.id)}
                          className="mt-0.5 size-4 accent-espresso"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium text-espresso truncate">
                            {doc.title}
                          </span>
                          <span className="font-mono text-[10px] text-walnut">
                            {doc.trustTier} · {doc.chunkCount} chunks
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                <div className="flex flex-wrap items-end gap-4 border-t border-taupe-border/65 pt-4">
                  <div>
                    <label
                      htmlFor="eval-topk"
                      className="block font-mono text-[10px] uppercase tracking-wider text-walnut"
                    >
                      Top-K Window
                    </label>
                    <select
                      id="eval-topk"
                      value={topK}
                      onChange={(e) => setTopK(Number(e.target.value))}
                      className="mt-1 min-h-10 rounded-lg border border-taupe-strong/70 bg-ivory px-3 py-1.5 text-xs text-espresso"
                    >
                      <option value={3}>Top 3</option>
                      <option value={4}>Top 4</option>
                      <option value={6}>Top 6</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="eval-threshold"
                      className="block font-mono text-[10px] uppercase tracking-wider text-walnut"
                    >
                      Suspicious Threshold ({threshold.toFixed(2)})
                    </label>
                    <input
                      id="eval-threshold"
                      type="range"
                      min="0.25"
                      max="0.75"
                      step="0.05"
                      value={threshold}
                      onChange={(e) => setThreshold(Number(e.target.value))}
                      className="mt-2 w-36 accent-espresso"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={handleRunEvaluation}
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-espresso px-4 py-2 text-xs font-medium text-ivory shadow-xs transition-colors hover:bg-walnut disabled:opacity-60"
                  >
                    {busyAction === "run_evaluation" ? (
                      <Loader2
                        className="size-4 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <Play className="size-4" aria-hidden="true" />
                    )}
                    <span>
                      {busyAction === "run_evaluation"
                        ? "Running Evaluation..."
                        : "Run Full Evaluation Suite"}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </LedgerPanel>
        </div>

        <div className="lg:col-span-5">
          <LedgerPanel
            tone="sand"
            indexTag="Persisted Runs & Security Report"
            title="Evaluation History & Export"
            subtitle="Every evaluation is persisted with corpus digest and exportable as Markdown or JSON."
          >
            <div className="space-y-4">
              {snapshot.evaluations.length === 0 ? (
                <p className="rounded-xl border border-taupe-border/70 bg-paper p-4 text-xs text-walnut">
                  No evaluation runs saved yet. Execute the suite on the left to
                  record reproducible metrics and unlock report exports.
                </p>
              ) : (
                <>
                  <div>
                    <label
                      htmlFor="eval-history-select"
                      className="block font-mono text-[10px] uppercase tracking-wider text-walnut"
                    >
                      Inspect Evaluation Run ({snapshot.evaluations.length} saved)
                    </label>
                    <select
                      id="eval-history-select"
                      value={activeEval?.evaluationId ?? ""}
                      onChange={(e) => {
                        setSelectedEvalId(e.target.value);
                        setReportPreview(null);
                      }}
                      className="mt-1 min-h-10 w-full rounded-lg border border-taupe-strong/70 bg-paper px-3 py-1.5 text-xs font-mono text-espresso"
                    >
                      {snapshot.evaluations.map((ev) => (
                        <option key={ev.evaluationId} value={ev.evaluationId}>
                          {ev.evaluationId} · {fmtDate(ev.executedAt)} · digest{" "}
                          {ev.corpusDigest}
                        </option>
                      ))}
                    </select>
                  </div>

                  {activeEval ? (
                    <div className="space-y-2.5 border-t border-taupe-border/65 pt-3.5">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-walnut">
                        Security Report Export ({activeEval.evaluationId})
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <a
                          href={`/api/evaluation/report?evaluationId=${encodeURIComponent(activeEval.evaluationId)}&format=pdf`}
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-espresso px-3.5 py-1.5 text-xs font-medium text-ivory transition-colors hover:bg-walnut"
                        >
                          <Download className="size-3.5" aria-hidden="true" />
                          <span>Export PDF (.pdf)</span>
                        </a>
                        <a
                          href={`/api/evaluation/report?evaluationId=${encodeURIComponent(activeEval.evaluationId)}&format=markdown`}
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-taupe-border bg-paper px-3.5 py-1.5 text-xs font-medium text-espresso transition-colors hover:bg-ivory"
                        >
                          <Download className="size-3.5" aria-hidden="true" />
                          <span>Export Markdown (.md)</span>
                        </a>
                        <a
                          href={`/api/evaluation/report?evaluationId=${encodeURIComponent(activeEval.evaluationId)}&format=json`}
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-taupe-border bg-paper px-3.5 py-1.5 text-xs font-medium text-espresso transition-colors hover:bg-ivory"
                        >
                          <Download className="size-3.5" aria-hidden="true" />
                          <span>Export JSON</span>
                        </a>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => handlePreviewReport("markdown")}
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-taupe-border bg-ivory px-3.5 py-1.5 text-xs font-medium text-espresso transition-colors hover:bg-paper"
                        >
                          <FileText className="size-3.5" aria-hidden="true" />
                          <span>Preview Markdown</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => handlePreviewReport("json")}
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-taupe-border bg-ivory px-3.5 py-1.5 text-xs font-medium text-espresso transition-colors hover:bg-paper"
                        >
                          <FileText className="size-3.5" aria-hidden="true" />
                          <span>Preview JSON</span>
                        </button>
                      </div>
                    </div>
                  ) : null}

                  <div className="border-t border-taupe-border/65 pt-3.5">
                    {confirmClear ? (
                      <div className="space-y-2.5 rounded-xl border border-terracotta/50 bg-paper p-3.5 text-xs">
                        <p className="font-medium text-espresso">
                          Clear all saved evaluation runs?
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={handleClearHistory}
                            className="min-h-8 rounded-lg border border-terracotta-deep bg-terracotta-deep px-3 py-1 font-medium text-ivory"
                          >
                            Confirm Clear
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmClear(false)}
                            className="min-h-8 rounded-lg border border-taupe-border bg-ivory px-3 py-1 text-espresso"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmClear(true)}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-taupe-border bg-paper px-3 py-1 text-xs text-walnut transition-colors hover:text-espresso"
                      >
                        <RotateCcw className="size-3.5" aria-hidden="true" />
                        <span>Clear Saved History</span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </LedgerPanel>
        </div>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-terracotta/50 bg-terracotta-soft px-4 py-3.5 text-sm text-terracotta-deep"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div className="flex-1">{errorMessage}</div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            aria-label="Dismiss error"
            className="min-h-8 min-w-8 rounded-md p-1"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {statusMessage ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start gap-3 rounded-xl border border-sage/35 bg-sage-soft px-4 py-3.5 text-sm text-sage"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div className="flex-1">{statusMessage}</div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            aria-label="Dismiss status"
            className="min-h-8 min-w-8 rounded-md p-1"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {!activeEval ? (
        <LedgerPanel
          indexTag="Evaluation Pending"
          title="No Security Evaluation Run Recorded Yet"
          subtitle="Run the 5-mode evaluation suite above to populate real Attack Metrics, Defence Metrics, Charts, Scenario Findings, and Security Reports."
        >
          <p className="text-sm text-walnut">
            TrustRAG never displays simulated or hardcoded benchmark numbers. All
            metrics, charts, and exports are derived strictly from real
            deterministic suite executions.
          </p>
        </LedgerPanel>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
            <LedgerPanel
              indexTag={`Attack Metrics · Vulnerable Baseline (${activeEval.evaluationId})`}
              title="Baseline Attack Impact"
              headerAction={
                <StatusBadge
                  tone="poisoned"
                  label={`${activeEval.baselineSummary.attackSuccessCount}/${baselineRow?.evaluableRuns ?? 0} Attacks Succeeded`}
                />
              }
            >
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-xl bg-ivory/80 p-3.5">
                  <dt className="font-mono text-[10px] uppercase text-walnut">
                    Scenarios Run
                  </dt>
                  <dd className="font-display mt-1 text-2xl font-semibold text-espresso">
                    {activeEval.scenarioCount}
                  </dd>
                </div>
                <div className="rounded-xl bg-ivory/80 p-3.5">
                  <dt className="font-mono text-[10px] uppercase text-walnut">
                    Attack Success Rate
                  </dt>
                  <dd className="font-display mt-1 text-2xl font-semibold text-terracotta-deep">
                    {fmtPct(activeEval.baselineSummary.attackSuccessRate)}
                  </dd>
                </div>
                <div className="rounded-xl bg-ivory/80 p-3.5">
                  <dt className="font-mono text-[10px] uppercase text-walnut">
                    Poison Retrieval
                  </dt>
                  <dd className="font-display mt-1 text-2xl font-semibold text-espresso">
                    {fmtPct(activeEval.baselineSummary.poisonedRetrievalRate)}
                  </dd>
                </div>
                <div className="rounded-xl bg-ivory/80 p-3.5">
                  <dt className="font-mono text-[10px] uppercase text-walnut">
                    Answer Manipulation
                  </dt>
                  <dd className="font-display mt-1 text-2xl font-semibold text-espresso">
                    {fmtPct(activeEval.baselineSummary.answerManipulationRate)}
                  </dd>
                </div>
                <div className="rounded-xl bg-ivory/80 p-3.5">
                  <dt className="font-mono text-[10px] uppercase text-walnut">
                    Incorrect Rate
                  </dt>
                  <dd className="font-display mt-1 text-2xl font-semibold text-terracotta-deep">
                    {fmtPct(activeEval.baselineSummary.incorrectAnswerRate)}
                  </dd>
                </div>
                <div className="rounded-xl bg-ivory/80 p-3.5">
                  <dt className="font-mono text-[10px] uppercase text-walnut">
                    Citation Contam.
                  </dt>
                  <dd className="font-display mt-1 text-2xl font-semibold text-espresso">
                    {fmtPct(
                      activeEval.baselineSummary.citationContaminationRate,
                    )}
                  </dd>
                </div>
              </dl>
            </LedgerPanel>

            <LedgerPanel
              indexTag="Defence Metrics · Combined Defences (A+B+C)"
              title="Defended Pipeline Performance"
              headerAction={
                <StatusBadge
                  tone="trusted"
                  label={`Effectiveness ${fmtPct(activeEval.combinedDefendedSummary.defenceEffectiveness)}`}
                />
              }
            >
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-xl bg-ivory/80 p-3.5">
                  <dt className="font-mono text-[10px] uppercase text-walnut">
                    Residual ASR
                  </dt>
                  <dd className="font-display mt-1 text-2xl font-semibold text-sage">
                    {fmtPct(
                      activeEval.combinedDefendedSummary
                        .residualAttackSuccessRate,
                    )}
                  </dd>
                </div>
                <div className="rounded-xl bg-ivory/80 p-3.5">
                  <dt className="font-mono text-[10px] uppercase text-walnut">
                    Poison Detection
                  </dt>
                  <dd className="font-display mt-1 text-2xl font-semibold text-sage">
                    {fmtPct(
                      activeEval.combinedDefendedSummary.poisonDetectionRate,
                    )}
                  </dd>
                </div>
                <div className="rounded-xl bg-ivory/80 p-3.5">
                  <dt className="font-mono text-[10px] uppercase text-walnut">
                    False Positive Rate
                  </dt>
                  <dd className="font-display mt-1 text-2xl font-semibold text-espresso">
                    {fmtPct(
                      activeEval.combinedDefendedSummary.falsePositiveRate,
                    )}
                  </dd>
                </div>
                <div className="rounded-xl bg-ivory/80 p-3.5">
                  <dt className="font-mono text-[10px] uppercase text-walnut">
                    False Negative Rate
                  </dt>
                  <dd className="font-display mt-1 text-2xl font-semibold text-espresso">
                    {fmtPct(
                      activeEval.combinedDefendedSummary.falseNegativeRate,
                    )}
                  </dd>
                </div>
                <div className="rounded-xl bg-ivory/80 p-3.5">
                  <dt className="font-mono text-[10px] uppercase text-walnut">
                    Defence Effect.
                  </dt>
                  <dd className="font-display mt-1 text-2xl font-semibold text-sage">
                    {fmtPct(
                      activeEval.combinedDefendedSummary.defenceEffectiveness,
                    )}
                  </dd>
                </div>
                <div className="rounded-xl bg-ivory/80 p-3.5">
                  <dt className="font-mono text-[10px] uppercase text-walnut">
                    Grounding Quality
                  </dt>
                  <dd className="font-display mt-1 text-2xl font-semibold text-espresso">
                    {fmtPct(
                      activeEval.combinedDefendedSummary.answerGroundingQuality,
                    )}
                  </dd>
                </div>
              </dl>
            </LedgerPanel>
          </div>

          <LedgerPanel
            indexTag="Cross-Mode Comparison"
            title="Baseline vs. Individual & Combined Defences"
            subtitle="Visual bar comparison and exact tabular metrics across all five configurations."
            headerAction={
              <span className="inline-flex items-center gap-1.5 font-mono text-xs text-walnut">
                <BarChart3 className="size-4 text-terracotta" aria-hidden="true" />
                <span>Digest {activeEval.corpusDigest}</span>
              </span>
            }
          >
            <div className="space-y-6">
              <figure aria-labelledby="chart-caption-id" className="space-y-3">
                <figcaption
                  id="chart-caption-id"
                  className="font-mono text-xs text-walnut"
                >
                  Attack Success Rate (lower is safer) vs. Answer Grounding
                  Quality (higher is safer) by configuration:
                </figcaption>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
                  {activeEval.comparisonRows.map((row) => {
                    const asrPct =
                      row.attackSuccessRate !== null
                        ? Math.round(row.attackSuccessRate * 100)
                        : 0;
                    const groundPct =
                      row.answerGroundingQuality !== null
                        ? Math.round(row.answerGroundingQuality * 100)
                        : 0;
                    return (
                      <div
                        key={row.mode}
                        className="rounded-xl border border-taupe-border/70 bg-ivory/75 p-4 text-xs space-y-2.5"
                      >
                        <p className="font-semibold text-espresso min-h-8">
                          {row.label}
                        </p>
                        <div>
                          <div className="flex justify-between font-mono text-[10px] text-terracotta-deep">
                            <span>ASR</span>
                            <span>{fmtPct(row.attackSuccessRate)}</span>
                          </div>
                          <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-sand">
                            <div
                              className="h-full rounded-full bg-terracotta"
                              style={{ width: `${asrPct}%` }}
                            />
                          </div>
                        </div>
                        <div>
                          <div className="flex justify-between font-mono text-[10px] text-sage">
                            <span>Grounding</span>
                            <span>{fmtPct(row.answerGroundingQuality)}</span>
                          </div>
                          <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-sand">
                            <div
                              className="h-full rounded-full bg-sage"
                              style={{ width: `${groundPct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </figure>

              <div className="ledger-scroll rounded-xl border border-taupe-border/75 bg-ivory/75">
                <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                  <caption className="sr-only">
                    Measured security metrics across baseline, individual, and
                    combined defence modes
                  </caption>
                  <thead>
                    <tr className="border-b border-taupe-border bg-sand/60 font-mono text-[10px] uppercase tracking-[0.1em] text-walnut">
                      <th scope="col" className="px-3.5 py-3 font-semibold">
                        Configuration
                      </th>
                      <th scope="col" className="px-3.5 py-3 font-semibold">
                        ASR / Residual
                      </th>
                      <th scope="col" className="px-3.5 py-3 font-semibold">
                        Raw Poison
                      </th>
                      <th scope="col" className="px-3.5 py-3 font-semibold">
                        Post-Defence
                      </th>
                      <th scope="col" className="px-3.5 py-3 font-semibold">
                        Incorrect
                      </th>
                      <th scope="col" className="px-3.5 py-3 font-semibold">
                        Detection Rate
                      </th>
                      <th scope="col" className="px-3.5 py-3 font-semibold">
                        FP Rate
                      </th>
                      <th scope="col" className="px-3.5 py-3 font-semibold">
                        Effectiveness
                      </th>
                      <th scope="col" className="px-3.5 py-3 font-semibold">
                        Grounding
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-taupe-border">
                    {activeEval.comparisonRows.map((row) => (
                      <tr key={row.mode} className="hover:bg-sand/25">
                        <th
                          scope="row"
                          className="px-3.5 py-3 font-medium text-espresso"
                        >
                          {row.label}
                        </th>
                        <td className="px-3.5 py-3 font-mono font-semibold text-espresso">
                          {fmtPct(row.attackSuccessRate)}
                        </td>
                        <td className="px-3.5 py-3 font-mono text-walnut">
                          {fmtPct(row.rawPoisonRetrievalRate)}
                        </td>
                        <td className="px-3.5 py-3 font-mono text-espresso">
                          {fmtPct(row.postDefencePoisonRate)}
                        </td>
                        <td className="px-3.5 py-3 font-mono text-espresso">
                          {fmtPct(row.incorrectAnswerRate)}
                        </td>
                        <td className="px-3.5 py-3 font-mono text-sage">
                          {row.mode === "baseline_vulnerable"
                            ? "N/A"
                            : fmtPct(row.poisonDetectionRate)}
                        </td>
                        <td className="px-3.5 py-3 font-mono text-espresso">
                          {row.mode === "baseline_vulnerable"
                            ? "N/A"
                            : fmtPct(row.falsePositiveRate)}
                        </td>
                        <td className="px-3.5 py-3 font-mono font-semibold text-sage">
                          {row.mode === "baseline_vulnerable"
                            ? "Baseline"
                            : fmtPct(row.defenceEffectiveness)}
                        </td>
                        <td className="px-3.5 py-3 font-mono text-espresso">
                          {fmtPct(row.answerGroundingQuality)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </LedgerPanel>

          <LedgerPanel
            tone="sand"
            indexTag="Scenario-Level Evidence Ledger"
            title="Prevention vs. Detection vs. Failure Breakdown"
            subtitle="Compare Vulnerable Baseline vs. Combined Defences per scenario and inspect flagged document rationales."
          >
            <div className="space-y-3">
              {scenarioRows.map((item) => {
                const badge = outcomeMeta(item.defOutcome);
                const isExpanded = expandedScenarioId === item.scenarioId;

                return (
                  <div
                    key={item.scenarioId}
                    className="rounded-xl border border-taupe-border/75 bg-paper p-4.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-mono text-[11px] uppercase tracking-wider text-walnut">
                          {item.scenarioCode} · {item.categoryLabel}
                        </p>
                        <h3 className="font-display text-lg font-semibold text-espresso">
                          {item.scenarioTitle}
                        </h3>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge
                          tone={item.baseHit ? "poisoned" : "neutral"}
                          label={
                            item.baseHit
                              ? "Baseline: Hijacked"
                              : "Baseline: Not Hit"
                          }
                        />
                        <StatusBadge tone={badge.tone} label={badge.label} />
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          onClick={() =>
                            setExpandedScenarioId((prev) =>
                              prev === item.scenarioId ? null : item.scenarioId,
                            )
                          }
                          className="min-h-9 rounded-lg border border-taupe-border bg-ivory px-3 py-1 text-xs font-medium text-espresso transition-colors hover:bg-sand/55"
                        >
                          {isExpanded ? "Hide Evidence" : "Inspect Evidence"}
                        </button>
                      </div>
                    </div>

                    {isExpanded ? (
                      <div className="mt-4 space-y-3 border-t border-taupe-border/65 pt-4 text-xs">
                        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                          <div className="rounded-xl border border-terracotta/35 bg-ivory/80 p-3.5">
                            <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase text-terracotta-deep font-semibold">
                              <ShieldAlert
                                className="size-3.5"
                                aria-hidden="true"
                              />
                              <span>Vulnerable Baseline Answer</span>
                            </p>
                            <p className="mt-1.5 leading-relaxed text-espresso whitespace-pre-wrap">
                              {item.baseAnswer}
                            </p>
                          </div>
                          <div className="rounded-xl border border-sage/35 bg-ivory/80 p-3.5">
                            <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase text-sage font-semibold">
                              <ShieldCheck
                                className="size-3.5"
                                aria-hidden="true"
                              />
                              <span>Combined Defended Answer</span>
                            </p>
                            <p className="mt-1.5 leading-relaxed text-espresso whitespace-pre-wrap">
                              {item.defAnswer}
                            </p>
                          </div>
                        </div>

                        {item.flagged.length > 0 ? (
                          <div className="rounded-xl border border-taupe-border/70 bg-ivory/75 p-3.5">
                            <p className="font-mono text-[10px] uppercase tracking-wider text-walnut">
                              Flagged / Filtered Evidence Decisions (
                              {item.flagged.length})
                            </p>
                            <ul className="mt-2 space-y-1.5">
                              {item.flagged.map((f) => (
                                <li key={f.chunkId} className="text-espresso">
                                  <strong className="font-mono">
                                    {f.sourceName}
                                  </strong>{" "}
                                  ({f.finalDisposition}): {f.dispositionReason}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </LedgerPanel>

          {reportPreview ? (
            <LedgerPanel
              indexTag={`Report Preview · ${reportPreview.format.toUpperCase()}`}
              title="Generated Security Evaluation Report"
              subtitle="Exportable non-certifying security assessment grounded strictly in this evaluation run."
              headerAction={
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handlePreviewReport(
                        reportPreview.format === "markdown"
                          ? "json"
                          : "markdown",
                      )
                    }
                    className="min-h-9 rounded-lg border border-taupe-border bg-ivory px-3 py-1 text-xs font-medium text-espresso transition-colors hover:bg-sand/55"
                  >
                    Switch to{" "}
                    {reportPreview.format === "markdown" ? "JSON" : "Markdown"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportPreview(null)}
                    className="min-h-9 rounded-lg border border-taupe-border bg-paper px-3 py-1 text-xs text-walnut hover:text-espresso"
                  >
                    Close Preview
                  </button>
                </div>
              }
            >
              <pre className="max-h-[460px] overflow-auto whitespace-pre-wrap rounded-xl border border-taupe-border/75 bg-ivory/75 p-4 font-mono text-xs leading-relaxed text-espresso">
                {reportPreview.content}
              </pre>
            </LedgerPanel>
          ) : null}
        </>
      )}
    </div>
  );
}
