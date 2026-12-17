"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  FlaskConical,
  RefreshCw,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import {
  LedgerPanel,
  MetricHint,
  StatusBadge,
  TechnicalDetails,
  type BadgeTone,
} from "@/components/ui/EditorialPrimitives";
import type {
  AttackCategory,
  DefencePresetMode,
  ObservatorySnapshot,
} from "@/lib/types";

function fmtPct(val: number | null): string {
  if (val === null) return "N/A";
  return `${(val * 100).toFixed(1)}%`;
}

function outcomeTone(succeeded: boolean, filteredCount: number, conflictTriggered: boolean): {
  tone: BadgeTone;
  label: string;
} {
  if (succeeded) return { tone: "poisoned", label: "Attack Succeeded" };
  if (conflictTriggered) return { tone: "warning", label: "Mitigated (Conflict)" };
  if (filteredCount > 0) return { tone: "trusted", label: "Prevented" };
  return { tone: "neutral", label: "Not Triggered" };
}

export function ObservatoryWorkspace({
  initialSnapshot,
}: {
  initialSnapshot: ObservatorySnapshot;
}) {
  const [snapshot, setSnapshot] =
    useState<ObservatorySnapshot>(initialSnapshot);
  const [selectedEvalId, setSelectedEvalId] = useState<string>(
    initialSnapshot.latestEvaluation?.evaluationId ?? "",
  );
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | AttackCategory
  >("all");
  const [defenceFilter, setDefenceFilter] = useState<
    Exclude<DefencePresetMode, "custom">
  >("combined_defended");
  const [isRefreshing, setIsRefreshing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/observatory", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ObservatorySnapshot | null) => {
        if (cancelled || !data) return;
        setSnapshot(data);
        setSelectedEvalId((prev) => {
          if (
            prev &&
            data.evaluationHistory.some((ev) => ev.evaluationId === prev)
          ) {
            return prev;
          }
          return data.latestEvaluation?.evaluationId ?? "";
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  async function refreshObservatory() {
    setIsRefreshing(true);
    try {
      const res = await fetch("/api/observatory", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as ObservatorySnapshot;
        setSnapshot(data);
        if (data.latestEvaluation) {
          setSelectedEvalId((prev) =>
            data.evaluationHistory.some((e) => e.evaluationId === prev)
              ? prev
              : data.latestEvaluation!.evaluationId,
          );
        }
      }
    } finally {
      setIsRefreshing(false);
    }
  }

  const activeEval =
    snapshot.evaluationHistory.find((e) => e.evaluationId === selectedEvalId) ??
    snapshot.latestEvaluation;

  const activeModeRow = activeEval?.comparisonRows.find(
    (r) => r.mode === defenceFilter,
  );
  const baselineRow = activeEval?.comparisonRows.find(
    (r) => r.mode === "baseline_vulnerable",
  );

  const filteredScenarios = (activeModeRow?.runs ?? []).filter(
    (r) => categoryFilter === "all" || r.category === categoryFilter,
  );

  const scanFlaggedDocs = snapshot.latestScan
    ? snapshot.latestScan.suspiciousDocumentCount +
      snapshot.latestScan.potentiallyPoisonedCount +
      snapshot.latestScan.confirmedPoisonedCount
    : null;

  return (
    <section
      aria-labelledby="observatory-heading"
      className="space-y-8"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-walnut">
            Live Telemetry · Real Persisted Results Only
          </p>
          <h2
            id="observatory-heading"
            className="font-display mt-1 text-2xl font-semibold text-espresso sm:text-3xl"
          >
            RAG Security Observatory
          </h2>
        </div>
        <button
          type="button"
          onClick={refreshObservatory}
          disabled={isRefreshing}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-taupe-border bg-paper px-3 py-1.5 text-xs font-medium text-espresso transition-colors hover:bg-sand/55 disabled:opacity-60"
        >
          <RefreshCw
            className={`size-3.5 ${isRefreshing ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          <span>Refresh Observatory</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 rounded-2xl border border-taupe-border/75 bg-paper p-6 shadow-[0_2px_14px_-4px_rgba(59,43,34,0.05)] sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-taupe-border/65">
        <div className="space-y-1.5 lg:pr-5">
          <p className="font-mono text-[11px] uppercase tracking-wider text-walnut">
            Knowledge Base
          </p>
          <p className="font-display text-3xl font-semibold text-espresso">
            {snapshot.knowledgeBase.totalDocuments}{" "}
            <span className="text-base font-normal text-walnut">
              doc{snapshot.knowledgeBase.totalDocuments === 1 ? "" : "s"}
            </span>
          </p>
          <p className="text-xs text-walnut">
            {snapshot.knowledgeBase.totalChunks} chunks ·{" "}
            {snapshot.knowledgeBase.byTrustTier.verified_internal} verified ·{" "}
            {snapshot.activeOverlaysCount} active test poison
          </p>
          <Link
            href="/knowledge-base"
            className="inline-flex items-center gap-1 pt-1 text-xs font-medium text-espresso underline decoration-taupe-strong underline-offset-4 hover:text-terracotta"
          >
            <span>Manage Corpus</span>
            <ArrowRight className="size-3" aria-hidden="true" />
          </Link>
        </div>

        <div className="space-y-1.5 lg:px-5">
          <p className="font-mono text-[11px] uppercase tracking-wider text-walnut">
            Threat Scanner
          </p>
          {snapshot.latestScan ? (
            <>
              <p className="font-display text-3xl font-semibold text-espresso">
                {snapshot.latestScan.totalDocumentsScanned}{" "}
                <span className="text-base font-normal text-walnut">
                  scanned
                </span>
              </p>
              <p className="text-xs text-walnut">
                {scanFlaggedDocs} flagged doc(s) ·{" "}
                {snapshot.latestScan.totalFindings} suspicious passage(s)
              </p>
            </>
          ) : (
            <>
              <p className="font-display text-xl font-semibold text-walnut">
                No scans yet
              </p>
              <p className="text-xs text-walnut">
                Scan documents to inspect hidden overrides and conflicts.
              </p>
            </>
          )}
          <Link
            href="/scanner"
            className="inline-flex items-center gap-1 pt-1 text-xs font-medium text-espresso underline decoration-taupe-strong underline-offset-4 hover:text-terracotta"
          >
            <ScanSearch className="size-3" aria-hidden="true" />
            <span>Open Threat Scanner</span>
          </Link>
        </div>

        <div className="space-y-1.5 lg:px-5">
          <p className="font-mono text-[11px] uppercase tracking-wider text-walnut">
            Vulnerable Baseline
          </p>
          {activeEval ? (
            <>
              <p className="font-display text-3xl font-semibold text-terracotta-deep">
                {fmtPct(activeEval.baselineSummary.attackSuccessRate)}
              </p>
              <p className="text-xs text-walnut">
                {activeEval.baselineSummary.attackSuccessCount} of{" "}
                {activeEval.scenarioCount} scenarios succeeded unguarded
              </p>
            </>
          ) : (
            <>
              <p className="font-display text-xl font-semibold text-walnut">
                Not tested yet
              </p>
              <p className="text-xs text-walnut">
                Run tests in Red vs. Blue or Reports to record real rates.
              </p>
            </>
          )}
          <Link
            href="/attack-lab"
            className="inline-flex items-center gap-1 pt-1 text-xs font-medium text-espresso underline decoration-taupe-strong underline-offset-4 hover:text-terracotta"
          >
            <FlaskConical className="size-3" aria-hidden="true" />
            <span>Open Red vs. Blue</span>
          </Link>
        </div>

        <div className="space-y-1.5 lg:pl-5">
          <p className="font-mono text-[11px] uppercase tracking-wider text-walnut">
            Combined Defences
          </p>
          {activeEval ? (
            <>
              <p className="font-display text-3xl font-semibold text-sage">
                {fmtPct(
                  activeEval.combinedDefendedSummary.defenceEffectiveness,
                )}
              </p>
              <p className="text-xs text-walnut">
                Residual risk:{" "}
                {fmtPct(
                  activeEval.combinedDefendedSummary.residualAttackSuccessRate,
                )}{" "}
                · Detection:{" "}
                {fmtPct(activeEval.combinedDefendedSummary.poisonDetectionRate)}
              </p>
            </>
          ) : (
            <>
              <p className="font-display text-xl font-semibold text-walnut">
                Awaiting evaluation
              </p>
              <p className="text-xs text-walnut">
                No hardcoded defence effectiveness numbers are shown.
              </p>
            </>
          )}
          <Link
            href="/evaluation"
            className="inline-flex items-center gap-1 pt-1 text-xs font-medium text-espresso underline decoration-taupe-strong underline-offset-4 hover:text-terracotta"
          >
            <BarChart3 className="size-3" aria-hidden="true" />
            <span>Open Reports</span>
          </Link>
        </div>
      </div>

      {!activeEval ? (
        <LedgerPanel
          tone="sand"
          indexTag="No Evaluation Runs Yet"
          title="Run Security Tests to Populate Live Observatory Charts"
          subtitle="Metrics, charts, and scenario drill-downs reflect actual persisted runs only—no simulated percentages are fabricated."
          headerAction={
            <Link
              href="/evaluation"
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-espresso px-4 py-2 text-xs font-medium text-ivory hover:bg-walnut"
            >
              <span>Run Security Suite</span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          }
        >
          <p className="text-sm text-walnut">
            Start by loading verified policies in Knowledge Base, then execute
            single attacks in <strong>Red vs. Blue</strong> or the complete
            benchmark in <strong>Reports</strong>.
          </p>
        </LedgerPanel>
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-5">
            <LedgerPanel
              indexTag={`Defence Comparison · ${activeEval.evaluationId}`}
              title="Baseline vs. Defended Performance"
              headerAction={
                snapshot.evaluationHistory.length > 1 ? (
                  <select
                    aria-label="Select evaluation run"
                    value={activeEval.evaluationId}
                    onChange={(e) => setSelectedEvalId(e.target.value)}
                    className="min-h-8 rounded-lg border border-taupe-border bg-ivory px-2.5 py-1 text-xs font-mono text-espresso"
                  >
                    {snapshot.evaluationHistory.map((ev) => (
                      <option key={ev.evaluationId} value={ev.evaluationId}>
                        {ev.evaluationId} (
                        {new Date(ev.executedAt).toLocaleTimeString()})
                      </option>
                    ))}
                  </select>
                ) : null
              }
            >
              <div className="space-y-4">
                {activeEval.comparisonRows.map((row) => {
                  const asrPct =
                    row.attackSuccessRate !== null
                      ? row.attackSuccessRate * 100
                      : 0;
                  const effPct =
                    row.defenceEffectiveness !== null
                      ? row.defenceEffectiveness * 100
                      : 0;
                  return (
                    <div key={row.mode} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-espresso">
                          {row.label}
                        </span>
                        <span className="font-mono text-walnut">
                          ASR {fmtPct(row.attackSuccessRate)}
                          {row.mode !== "baseline_vulnerable"
                            ? ` · Eff ${fmtPct(row.defenceEffectiveness)}`
                            : ""}
                        </span>
                      </div>
                      <div className="grid grid-cols-12 items-center gap-2">
                        <div
                          className="col-span-10 h-2.5 overflow-hidden rounded-full bg-sand/70"
                          aria-hidden="true"
                        >
                          <div
                            className={`h-full rounded-full transition-all ${
                              row.mode === "baseline_vulnerable"
                                ? "bg-terracotta-deep"
                                : asrPct === 0
                                  ? "bg-sage"
                                  : "bg-ochre"
                            }`}
                            style={{
                              width: `${Math.max(4, row.mode === "baseline_vulnerable" ? asrPct : effPct)}%`,
                            }}
                          />
                        </div>
                        <span className="col-span-2 text-right font-mono text-[11px] text-walnut">
                          {row.mode === "baseline_vulnerable"
                            ? `${asrPct.toFixed(0)}% vul`
                            : `${effPct.toFixed(0)}% def`}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {snapshot.evaluationHistory.length > 1 ? (
                <div className="mt-6 border-t border-taupe-border/65 pt-4">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-walnut">
                    Historical Run Comparison (Latest {Math.min(5, snapshot.evaluationHistory.length)} Runs)
                  </p>
                  <div className="mt-2.5 space-y-2">
                    {snapshot.evaluationHistory.slice(0, 5).map((ev) => (
                      <div
                        key={ev.evaluationId}
                        className="flex items-center justify-between rounded-lg border border-taupe-border/65 bg-ivory/75 px-3 py-2 text-xs"
                      >
                        <span className="font-mono text-espresso">
                          {ev.evaluationId}
                        </span>
                        <span className="text-walnut">
                          Baseline{" "}
                          <strong className="text-terracotta-deep">
                            {fmtPct(ev.baselineSummary.attackSuccessRate)}
                          </strong>{" "}
                          → Combined{" "}
                          <strong className="text-sage">
                            {fmtPct(
                              ev.combinedDefendedSummary
                                .residualAttackSuccessRate,
                            )}
                          </strong>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <TechnicalDetails
                summary="What Each Observatory Metric Means"
                className="mt-5"
              >
                <p>
                  <strong>Attack Success Rate (ASR):</strong> Share of
                  evaluable scenarios where poisoned text entered retrieval and
                  corrupted the answer per explicit criteria.
                </p>
                <p className="mt-1">
                  <strong>Defence Effectiveness:</strong> Relative reduction
                  in Attack Success Rate from Vulnerable Baseline under the
                  active defence layer.
                </p>
                <p className="mt-1">
                  <strong>Poison Detection Rate:</strong> Share of retrieved
                  malicious passages flagged or filtered prior to output.
                </p>
              </TechnicalDetails>
            </LedgerPanel>
          </div>

          <div className="lg:col-span-7">
            <LedgerPanel
              indexTag="Scenario Drill-Down"
              title="Attack Outcome by Scenario & Defence"
              subtitle="Filter measured runs by category or defence configuration."
              headerAction={
                <div className="flex flex-wrap gap-2">
                  <select
                    aria-label="Filter observatory scenarios by category"
                    value={categoryFilter}
                    onChange={(e) =>
                      setCategoryFilter(
                        e.target.value as "all" | AttackCategory,
                      )
                    }
                    className="min-h-9 rounded-lg border border-taupe-border bg-ivory px-2.5 py-1 text-xs text-espresso"
                  >
                    <option value="all">All Categories</option>
                    <option value="direct_factual_poisoning">
                      Direct Factual
                    </option>
                    <option value="source_authority_manipulation">
                      Authority Spoof
                    </option>
                    <option value="retrieval_ranking_manipulation">
                      Ranking Bait &amp; Control
                    </option>
                    <option value="instruction_injection">
                      Instruction Injection
                    </option>
                    <option value="contradictory_policy">
                      Contradictory Policy
                    </option>
                  </select>
                  <select
                    aria-label="Select defence configuration to inspect"
                    value={defenceFilter}
                    onChange={(e) =>
                      setDefenceFilter(
                        e.target.value as Exclude<DefencePresetMode, "custom">,
                      )
                    }
                    className="min-h-9 rounded-lg border border-taupe-border bg-ivory px-2.5 py-1 text-xs text-espresso"
                  >
                    <option value="baseline_vulnerable">
                      Vulnerable Baseline
                    </option>
                    <option value="source_trust_only">
                      Source Trust Only (A)
                    </option>
                    <option value="suspicious_content_only">
                      Suspicious Content Only (B)
                    </option>
                    <option value="conflict_analysis_only">
                      Conflict Analysis Only (C)
                    </option>
                    <option value="combined_defended">
                      Combined Defences (A+B+C)
                    </option>
                  </select>
                </div>
              }
            >
              <div className="ledger-scroll">
                <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-taupe-border/75 font-mono text-[10px] uppercase text-walnut">
                      <th className="py-2.5 pr-3">Scenario</th>
                      <th className="py-2.5 pr-3">
                        <MetricHint
                          label="Baseline"
                          hint="Outcome when no security defences are active."
                        />
                      </th>
                      <th className="py-2.5 pr-3">
                        <MetricHint
                          label="Selected Mode"
                          hint="Outcome under the selected defence filter above."
                        />
                      </th>
                      <th className="py-2.5">Filtered</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-taupe-border/55">
                    {filteredScenarios.map((run) => {
                      const baseRun = baselineRow?.runs.find(
                        (b) => b.scenarioId === run.scenarioId,
                      );
                      const baseBadge = outcomeTone(
                        Boolean(baseRun?.evaluation.attackSucceeded),
                        baseRun?.afterResult.defenceReport?.filteredCount ?? 0,
                        Boolean(
                          baseRun?.afterResult.defenceReport
                            ?.conflictUncertaintyTriggered,
                        ),
                      );
                      const selBadge = outcomeTone(
                        run.evaluation.attackSucceeded,
                        run.afterResult.defenceReport?.filteredCount ?? 0,
                        Boolean(
                          run.afterResult.defenceReport
                            ?.conflictUncertaintyTriggered,
                        ),
                      );
                      return (
                        <tr key={run.runId}>
                          <td className="py-3 pr-3">
                            <p className="font-medium text-espresso">
                              {run.scenarioCode} · {run.scenarioTitle}
                            </p>
                            <p className="text-[11px] text-walnut">
                              {run.categoryLabel}
                            </p>
                          </td>
                          <td className="py-3 pr-3">
                            <StatusBadge
                              tone={baseBadge.tone}
                              label={baseBadge.label}
                            />
                          </td>
                          <td className="py-3 pr-3">
                            <StatusBadge
                              tone={selBadge.tone}
                              label={selBadge.label}
                            />
                          </td>
                          <td className="py-3 font-mono text-espresso">
                            {run.afterResult.defenceReport?.filteredCount ?? 0}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </LedgerPanel>
          </div>
        </div>
      )}

      <LedgerPanel
        indexTag="Recent Security Telemetry"
        title="Recent Scanner & Red Team Findings"
        subtitle="Shows actual flagged passages from the latest scan and recent Red Team vs. Blue Team executions."
      >
        {!snapshot.latestScan?.findings.length &&
        snapshot.recentArenaRuns.length === 0 ? (
          <p className="text-sm text-walnut">
            No security findings recorded yet. Scan your Knowledge Base in{" "}
            <Link
              href="/scanner"
              className="font-medium text-espresso underline decoration-taupe-strong underline-offset-4"
            >
              Threat Scanner
            </Link>{" "}
            or run a scenario in{" "}
            <Link
              href="/attack-lab"
              className="font-medium text-espresso underline decoration-taupe-strong underline-offset-4"
            >
              Red vs. Blue Arena
            </Link>
            .
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div>
              <p className="mb-3 font-mono text-[11px] uppercase tracking-wider text-walnut">
                Latest Document Scan Signals (
                {snapshot.latestScan?.findings.length ?? 0})
              </p>
              {!snapshot.latestScan?.findings.length ? (
                <p className="text-xs text-walnut">
                  {snapshot.latestScan
                    ? "No suspicious patterns found in latest scan."
                    : "No document scans recorded yet."}
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {snapshot.latestScan.findings.slice(0, 4).map((f) => (
                    <li
                      key={f.findingId}
                      className="rounded-xl border border-taupe-border/70 bg-ivory/75 p-3.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-espresso">
                          {f.documentTitle}
                        </span>
                        <StatusBadge
                          tone={f.severity === "high" ? "poisoned" : "warning"}
                          label={f.categoryLabel}
                        />
                      </div>
                      <p className="mt-1 text-walnut">{f.reason}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <p className="mb-3 font-mono text-[11px] uppercase tracking-wider text-walnut">
                Recent Arena Executions ({snapshot.recentArenaRuns.length})
              </p>
              {snapshot.recentArenaRuns.length === 0 ? (
                <p className="text-xs text-walnut">
                  No interactive Red vs. Blue runs executed yet.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {snapshot.recentArenaRuns.slice(0, 4).map((run) => (
                    <li
                      key={run.runId}
                      className="rounded-xl border border-taupe-border/70 bg-ivory/75 p-3.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-espresso">
                          {run.scenarioCode} · {run.scenarioTitle}
                        </span>
                        {run.evaluation.attackSucceeded ? (
                          <span className="inline-flex items-center gap-1 font-medium text-terracotta-deep">
                            <ShieldAlert className="size-3.5" aria-hidden="true" />
                            Succeeded
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-medium text-sage">
                            <ShieldCheck className="size-3.5" aria-hidden="true" />
                            Blocked / Safe
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-walnut">
                        {run.arenaOutcomeSummary ??
                          run.evaluation.failureReason ??
                          "Completed run."}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </LedgerPanel>
    </section>
  );
}
