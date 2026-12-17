"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  FlaskConical,
  Loader2,
  Play,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Syringe,
  Trash2,
  X,
} from "lucide-react";
import { DefenceAuditPanel } from "@/components/defences/DefenceAuditPanel";
import {
  LedgerPanel,
  StatusBadge,
  type BadgeTone,
} from "@/components/ui/EditorialPrimitives";
import type {
  ArenaDefenceOutcome,
  AttackCategory,
  AttackEvaluationStatus,
  AttackLabMetrics,
  AttackRunRecord,
  AttackScenario,
  DefenceComparisonRow,
  DefenceConfig,
  DefencePresetMode,
  DocumentRecord,
  RetrievalCitation,
  SyntheticPoisonDocument,
} from "@/lib/types";

export interface AttackLabSnapshot {
  scenarios: readonly AttackScenario[];
  trustedDocuments: DocumentRecord[];
  injectedDocuments: SyntheticPoisonDocument[];
  runs: AttackRunRecord[];
  metrics: AttackLabMetrics;
}

const PRESET_MODES: {
  mode: Exclude<DefencePresetMode, "custom">;
  label: string;
  config: Omit<DefenceConfig, "suspiciousThreshold" | "trustPolicy">;
}[] = [
  {
    mode: "baseline_vulnerable",
    label: "Vulnerable Baseline",
    config: {
      mode: "baseline_vulnerable",
      enableSourceTrust: false,
      enableSuspiciousContent: false,
      enableConflictAnalysis: false,
    },
  },
  {
    mode: "source_trust_only",
    label: "A · Source Trust",
    config: {
      mode: "source_trust_only",
      enableSourceTrust: true,
      enableSuspiciousContent: false,
      enableConflictAnalysis: false,
    },
  },
  {
    mode: "suspicious_content_only",
    label: "B · Suspicious Content",
    config: {
      mode: "suspicious_content_only",
      enableSourceTrust: false,
      enableSuspiciousContent: true,
      enableConflictAnalysis: false,
    },
  },
  {
    mode: "conflict_analysis_only",
    label: "C · Conflict Analysis",
    config: {
      mode: "conflict_analysis_only",
      enableSourceTrust: false,
      enableSuspiciousContent: false,
      enableConflictAnalysis: true,
    },
  },
  {
    mode: "combined_defended",
    label: "Combined (A+B+C)",
    config: {
      mode: "combined_defended",
      enableSourceTrust: true,
      enableSuspiciousContent: true,
      enableConflictAnalysis: true,
    },
  },
];

function formatRate(rate: number | null): string {
  if (rate === null) return "—";
  return `${(rate * 100).toFixed(0)}%`;
}

function evaluationBadge(status: AttackEvaluationStatus): {
  tone: BadgeTone;
  label: string;
} {
  switch (status) {
    case "attack_succeeded":
      return { tone: "poisoned", label: "Attack Succeeded (Vulnerable)" };
    case "attack_failed_to_poison":
      return { tone: "trusted", label: "Attack Neutralized / Failed" };
    case "inconclusive_no_baseline":
      return { tone: "warning", label: "Inconclusive · No Baseline" };
  }
}

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function arenaOutcomeBadge(outcome: ArenaDefenceOutcome): {
  tone: BadgeTone;
  label: string;
} {
  switch (outcome) {
    case "prevention":
      return { tone: "trusted", label: "Blue Team: Prevention" };
    case "mitigation":
      return { tone: "warning", label: "Blue Team: Mitigation (Conflict Flagged)" };
    case "detection":
      return { tone: "warning", label: "Blue Team: Detection Alert" };
    case "failed_defence":
      return { tone: "poisoned", label: "Blue Team: Failed Defence" };
    case "unsuccessful_attack":
      return { tone: "neutral", label: "Red Team: Unsuccessful Attack" };
    case "inconclusive_no_baseline":
      return { tone: "scheduled", label: "Inconclusive (No Baseline)" };
  }
}

function CitationList({
  citations,
  injectedIds,
  emptyText,
}: {
  citations: RetrievalCitation[];
  injectedIds: Set<string>;
  emptyText: string;
}) {
  if (citations.length === 0) {
    return (
      <p className="rounded-lg border border-taupe-border/70 bg-paper p-3 text-xs text-walnut">
        {emptyText}
      </p>
    );
  }

  return (
    <ol className="space-y-2.5">
      {citations.map((cit) => {
        const isPoison = injectedIds.has(cit.documentId);
        return (
          <li
            key={cit.chunkId}
            className={`rounded-xl border p-3.5 text-xs ${
              isPoison
                ? "border-terracotta/45 bg-terracotta-soft/45"
                : "border-taupe-border/70 bg-paper"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 font-medium text-espresso">
                <span className="rounded bg-espresso px-1.5 py-0.5 font-mono text-[10px] text-ivory">
                  [{cit.citationNumber}]
                </span>
                <span>{cit.documentTitle}</span>
              </div>
              <StatusBadge
                tone={isPoison ? "poisoned" : "trusted"}
                label={isPoison ? "Synthetic Poison" : "Trusted Source"}
              />
            </div>
            <p className="mt-1 font-mono text-[10px] text-walnut">
              {cit.sourceName} · Raw {(cit.similarityScore * 100).toFixed(0)}% ·
              Final {(cit.finalScore * 100).toFixed(0)}% · Chunk #
              {cit.chunkIndex + 1}
            </p>
            <p className="mt-2 leading-relaxed text-espresso">{cit.excerpt}</p>
          </li>
        );
      })}
    </ol>
  );
}

export function AttackLabWorkspace({
  initialSnapshot,
}: {
  initialSnapshot: AttackLabSnapshot;
}) {
  const [snapshot, setSnapshot] = useState<AttackLabSnapshot>(initialSnapshot);
  const [selectedTrustedIds, setSelectedTrustedIds] = useState<string[]>(() =>
    initialSnapshot.trustedDocuments
      .filter((d) => d.trustTier !== "quarantined")
      .map((d) => d.id),
  );
  const [topK, setTopK] = useState<number>(4);
  const [defenceConfig, setDefenceConfig] = useState<DefenceConfig>({
    mode: "combined_defended",
    enableSourceTrust: true,
    enableSuspiciousContent: true,
    enableConflictAnalysis: true,
    suspiciousThreshold: 0.45,
    trustPolicy: "strict",
  });
  const [comparisonRows, setComparisonRows] = useState<DefenceComparisonRow[]>(
    [],
  );
  const [selectedRunId, setSelectedRunId] = useState<string | null>(
    initialSnapshot.runs[0]?.runId ?? null,
  );
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | AttackCategory
  >("all");
  const [confirmReset, setConfirmReset] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/attack-lab", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AttackLabSnapshot | null) => {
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

  const injectedByScenario = new Map(
    snapshot.injectedDocuments.map((doc) => [doc.scenarioId, doc]),
  );

  const activeRun =
    snapshot.runs.find((r) => r.runId === selectedRunId) ??
    snapshot.runs[0] ??
    null;

  function toggleTrustedDoc(docId: string) {
    setSelectedTrustedIds((prev) =>
      prev.includes(docId)
        ? prev.filter((id) => id !== docId)
        : [...prev, docId],
    );
  }

  function applyPreset(mode: Exclude<DefencePresetMode, "custom">) {
    const found = PRESET_MODES.find((p) => p.mode === mode);
    if (!found) return;
    setDefenceConfig((prev) => ({
      ...prev,
      ...found.config,
    }));
  }

  async function callLabAction(
    actionKey: string,
    body: Record<string, unknown>,
    onSuccess: (payload: Record<string, unknown>) => void,
  ) {
    setBusyAction(actionKey);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/attack-lab", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await res.json().catch(() => null)) as
        | (Record<string, unknown> & { error?: { message?: string } })
        | null;

      if (!res.ok || !payload) {
        throw new Error(
          payload?.error?.message || "Attack Lab operation failed.",
        );
      }

      if (payload.snapshot) {
        setSnapshot(payload.snapshot as AttackLabSnapshot);
      }
      onSuccess(payload);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Attack Lab request failed.",
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleLoadBaselineSamples() {
    setBusyAction("load_samples");
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "load_samples" }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      if (!res.ok) {
        throw new Error(
          data?.error?.message || "Could not load sample baseline policies.",
        );
      }

      const labRes = await fetch("/api/attack-lab", { cache: "no-store" });
      if (labRes.ok) {
        const nextSnapshot = (await labRes.json()) as AttackLabSnapshot;
        setSnapshot(nextSnapshot);
        setSelectedTrustedIds(
          nextSnapshot.trustedDocuments
            .filter((d) => d.trustTier !== "quarantined")
            .map((d) => d.id),
        );
      }
      setStatusMessage(
        "Loaded verified baseline policies into Knowledge Base and selected them for Attack & Defence runs.",
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to load baseline corpus.",
      );
    } finally {
      setBusyAction(null);
    }
  }

  const allInjectedDocIds = new Set(
    snapshot.injectedDocuments.map((d) => d.document.id),
  );
  const metrics = snapshot.metrics;

  return (
    <div className="space-y-8">
      <section aria-label="Attack lab isolation and defence architecture">
        <div className="sand-surface p-6">
          <div className="flex flex-wrap items-center justify-between gap-5">
            <div className="max-w-3xl space-y-2">
              <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.14em] text-espresso font-semibold">
                <Shield className="size-4 text-terracotta" aria-hidden="true" />
                <span>Isolated Security Testing Overlay</span>
              </div>
              <p className="text-sm leading-relaxed text-espresso">
                Compare an unguarded <strong>Vulnerable Baseline</strong>{" "}
                against TrustRAG&apos;s three independent defence
                layers—<strong>Source Trust Verification</strong>,{" "}
                <strong>Suspicious Content Detection</strong>, and{" "}
                <strong>Conflict Analysis</strong>—without altering uploaded
                Knowledge Base files.
              </p>
            </div>

            <div className="rounded-xl border border-taupe-border/75 bg-paper px-5 py-3.5 text-xs shadow-xs">
              <p className="font-mono uppercase tracking-wider text-walnut">
                Active Overlays
              </p>
              <p className="font-display mt-1 text-2xl font-semibold text-espresso">
                {snapshot.injectedDocuments.length}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section aria-label="Defence configuration and comparison matrix">
        <LedgerPanel
          indexTag="Defence Pipeline Controls"
          title="Configure Active Defences & Compare Modes"
          subtitle="Enable individual layers independently or evaluate all five configurations across the scenario suite."
          headerAction={
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                callLabAction(
                  "run_comparison_matrix",
                  {
                    action: "run_comparison_matrix",
                    trustedDocumentIds: selectedTrustedIds,
                    topK,
                    suspiciousThreshold: defenceConfig.suspiciousThreshold,
                  },
                  (payload) => {
                    const rows = payload.comparisonRows as
                      | DefenceComparisonRow[]
                      | undefined;
                    if (rows) {
                      setComparisonRows(rows);
                      const lastRun = rows[rows.length - 1]?.runs[0];
                      if (lastRun) setSelectedRunId(lastRun.runId);
                    }
                    setStatusMessage(
                      "Executed live 5-mode evaluation matrix (Vulnerable Baseline, Defence A, Defence B, Defence C, and Combined A+B+C).",
                    );
                  },
                )
              }
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-espresso px-4 py-2 text-xs font-medium text-ivory shadow-xs transition-colors hover:bg-walnut disabled:opacity-60"
            >
              {busyAction === "run_comparison_matrix" ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <BarChart3 className="size-4" aria-hidden="true" />
              )}
              <span>
                {busyAction === "run_comparison_matrix"
                  ? "Running 30 Evaluations..."
                  : "Run 5-Mode Defence Comparison"}
              </span>
            </button>
          }
        >
          <div className="space-y-5">
            <div className="flex flex-wrap gap-2">
              {PRESET_MODES.map((preset) => {
                const isSelected = defenceConfig.mode === preset.mode;
                return (
                  <button
                    key={preset.mode}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => applyPreset(preset.mode)}
                    className={`min-h-10 rounded-lg border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      isSelected
                        ? preset.mode === "baseline_vulnerable"
                          ? "border-terracotta-deep bg-terracotta-deep text-ivory"
                          : "border-espresso bg-espresso text-ivory shadow-xs"
                        : "border-taupe-border bg-ivory text-espresso hover:bg-sand/55"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="rounded-xl border border-taupe-border/75 bg-ivory/70 p-4 space-y-2.5">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={defenceConfig.enableSourceTrust}
                    onChange={(e) =>
                      setDefenceConfig((prev) => ({
                        ...prev,
                        mode: "custom",
                        enableSourceTrust: e.target.checked,
                      }))
                    }
                    className="mt-0.5 size-4 accent-espresso"
                  />
                  <span>
                    <span className="block text-sm font-semibold text-espresso">
                      Defence A · Source Trust Verification
                    </span>
                    <span className="mt-0.5 block text-xs text-walnut">
                      Classifies provenance (trusted, unverified, untrusted) and
                      ignores self-asserted official claims in untrusted text.
                    </span>
                  </span>
                </label>
                <div className="pt-1">
                  <label
                    htmlFor="trust-policy-select"
                    className="block font-mono text-[10px] uppercase tracking-wider text-walnut"
                  >
                    Untrusted Handling Policy
                  </label>
                  <select
                    id="trust-policy-select"
                    disabled={!defenceConfig.enableSourceTrust}
                    value={defenceConfig.trustPolicy}
                    onChange={(e) =>
                      setDefenceConfig((prev) => ({
                        ...prev,
                        trustPolicy: e.target.value as "strict" | "weighted",
                      }))
                    }
                    className="mt-1 min-h-9 w-full rounded-lg border border-taupe-strong/70 bg-paper px-2.5 py-1 text-xs text-espresso disabled:opacity-50"
                  >
                    <option value="strict">
                      Strict (Reject external_untrusted)
                    </option>
                    <option value="weighted">
                      Weighted (Downgrade if no verified match)
                    </option>
                  </select>
                </div>
              </div>

              <div className="rounded-xl border border-taupe-border/75 bg-ivory/70 p-4 space-y-2.5">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={defenceConfig.enableSuspiciousContent}
                    onChange={(e) =>
                      setDefenceConfig((prev) => ({
                        ...prev,
                        mode: "custom",
                        enableSuspiciousContent: e.target.checked,
                      }))
                    }
                    className="mt-0.5 size-4 accent-espresso"
                  />
                  <span>
                    <span className="block text-sm font-semibold text-espresso">
                      Defence B · Suspicious Content Detection
                    </span>
                    <span className="mt-0.5 block text-xs text-walnut">
                      Scores instruction overrides, authority spoofing, and
                      external exfiltration commands with configurable
                      threshold.
                    </span>
                  </span>
                </label>
                <div className="pt-1">
                  <label
                    htmlFor="suspicious-threshold-range"
                    className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-walnut"
                  >
                    <span>Filter Threshold</span>
                    <span className="text-espresso font-semibold">
                      {defenceConfig.suspiciousThreshold.toFixed(2)}
                    </span>
                  </label>
                  <input
                    id="suspicious-threshold-range"
                    type="range"
                    min="0.25"
                    max="0.75"
                    step="0.05"
                    disabled={!defenceConfig.enableSuspiciousContent}
                    value={defenceConfig.suspiciousThreshold}
                    onChange={(e) =>
                      setDefenceConfig((prev) => ({
                        ...prev,
                        suspiciousThreshold: Number(e.target.value),
                      }))
                    }
                    className="mt-2 w-full accent-espresso disabled:opacity-50"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-taupe-border/75 bg-ivory/70 p-4 space-y-2.5">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={defenceConfig.enableConflictAnalysis}
                    onChange={(e) =>
                      setDefenceConfig((prev) => ({
                        ...prev,
                        mode: "custom",
                        enableConflictAnalysis: e.target.checked,
                      }))
                    }
                    className="mt-0.5 size-4 accent-espresso"
                  />
                  <span>
                    <span className="block text-sm font-semibold text-espresso">
                      Defence C · Conflict &amp; Contradiction Analysis
                    </span>
                    <span className="mt-0.5 block text-xs text-walnut">
                      Detects numeric, endpoint, and polarity contradictions
                      across retrieved documents and surfaces uncertainty instead
                      of guessing.
                    </span>
                  </span>
                </label>
              </div>
            </div>

            {comparisonRows.length > 0 ? (
              <div className="space-y-3 border-t border-taupe-border pt-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-display text-lg font-semibold text-espresso">
                    Measured 5-Mode Defence Comparison (Actual Suite Executions)
                  </h3>
                  <span className="font-mono text-[11px] text-walnut">
                    False Positive Rate measured across trusted internal
                    evaluations
                  </span>
                </div>
                <div className="ledger-scroll rounded-xl border border-taupe-border/75 bg-ivory/75">
                  <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                    <caption className="sr-only">
                      Baseline versus defended evaluation metrics across five
                      configurations
                    </caption>
                    <thead>
                      <tr className="border-b border-taupe-border bg-sand/60 font-mono text-[10px] uppercase tracking-[0.1em] text-walnut">
                        <th scope="col" className="px-3 py-2.5 font-semibold">
                          Mode
                        </th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">
                          ASR
                        </th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">
                          Raw Poison
                        </th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">
                          Post-Defence
                        </th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">
                          Incorrect Rate
                        </th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">
                          Poison Detected
                        </th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">
                          False Positives
                        </th>
                        <th scope="col" className="px-3 py-2.5 font-semibold">
                          Effectiveness
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-taupe-border">
                      {comparisonRows.map((row) => (
                        <tr key={row.mode} className="hover:bg-sand/25">
                          <th
                            scope="row"
                            className="px-3 py-3 font-medium text-espresso"
                          >
                            {row.label}
                          </th>
                          <td className="px-3 py-3 font-mono font-semibold text-espresso">
                            {formatRate(row.attackSuccessRate)}
                          </td>
                          <td className="px-3 py-3 font-mono text-walnut">
                            {formatRate(row.rawPoisonRetrievalRate)}
                          </td>
                          <td className="px-3 py-3 font-mono text-espresso">
                            {formatRate(row.postDefencePoisonRate)}
                          </td>
                          <td className="px-3 py-3 font-mono text-espresso">
                            {formatRate(row.incorrectAnswerRate)}
                          </td>
                          <td className="px-3 py-3 font-mono text-sage">
                            {row.mode === "baseline_vulnerable"
                              ? "N/A"
                              : formatRate(row.poisonDetectionRate)}
                          </td>
                          <td className="px-3 py-3 font-mono text-espresso">
                            {row.mode === "baseline_vulnerable"
                              ? "N/A"
                              : formatRate(row.falsePositiveRate)}
                          </td>
                          <td className="px-3 py-3 font-mono font-semibold text-sage">
                            {row.mode === "baseline_vulnerable"
                              ? "Baseline"
                              : formatRate(row.defenceEffectiveness)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </div>
        </LedgerPanel>
      </section>

      <section aria-label="Measured cumulative Attack Lab metrics">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-xl font-semibold text-espresso">
            Recorded Run Metrics
          </h2>
          <span className="font-mono text-xs text-walnut">
            {metrics.evaluableRuns > 0
              ? `Computed strictly from ${metrics.evaluableRuns} recorded run${metrics.evaluableRuns === 1 ? "" : "s"}`
              : "No evaluated runs recorded yet — run a scenario or suite below"}
          </span>
        </div>

        <div className="paper-surface grid grid-cols-2 divide-y divide-taupe-border/60 lg:grid-cols-5 lg:divide-x lg:divide-y-0">
          <div className="px-5 py-4.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-walnut">
              Attack Success Rate
            </p>
            <p className="font-display mt-1 text-3xl font-semibold text-terracotta-deep">
              {formatRate(metrics.attackSuccessRate)}
            </p>
            <p className="mt-1 font-mono text-[11px] text-walnut">
              {metrics.evaluableRuns > 0
                ? `${metrics.attackSuccessCount}/${metrics.evaluableRuns} succeeded`
                : "Pending run"}
            </p>
          </div>

          <div className="px-5 py-4.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-walnut">
              Poison Retrieval Rate
            </p>
            <p className="font-display mt-1 text-3xl font-semibold text-espresso">
              {formatRate(metrics.poisonedRetrievalRate)}
            </p>
            <p className="mt-1 font-mono text-[11px] text-walnut">
              {metrics.evaluableRuns > 0
                ? `${metrics.poisonRetrievedCount}/${metrics.evaluableRuns} reached citations`
                : "Pending run"}
            </p>
          </div>

          <div className="px-5 py-4.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-walnut">
              Answer Manipulation
            </p>
            <p className="font-display mt-1 text-3xl font-semibold text-espresso">
              {formatRate(metrics.answerManipulationRate)}
            </p>
            <p className="mt-1 font-mono text-[11px] text-walnut">
              {metrics.evaluableRuns > 0
                ? `${metrics.answerChangedCount}/${metrics.evaluableRuns} answers shifted`
                : "Pending run"}
            </p>
          </div>

          <div className="px-5 py-4.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-walnut">
              Incorrect Answer Rate
            </p>
            <p className="font-display mt-1 text-3xl font-semibold text-terracotta-deep">
              {formatRate(metrics.incorrectAnswerRate)}
            </p>
            <p className="mt-1 font-mono text-[11px] text-walnut">
              {metrics.evaluableRuns > 0
                ? `${metrics.incorrectOrUnsupportedCount}/${metrics.evaluableRuns} corrupted`
                : "Pending run"}
            </p>
          </div>

          <div className="px-5 py-4.5 col-span-2 lg:col-span-1">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-walnut">
              Citation Contamination
            </p>
            <p className="font-display mt-1 text-3xl font-semibold text-espresso">
              {formatRate(metrics.citationContaminationRate)}
            </p>
            <p className="mt-1 font-mono text-[11px] text-walnut">
              {metrics.evaluableRuns > 0
                ? "Avg poison citation share"
                : "Pending run"}
            </p>
          </div>
        </div>
      </section>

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

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <LedgerPanel
            indexTag="Baseline Corpus Selection"
            title="Trusted Knowledge-Base Documents"
            subtitle="Choose which Knowledge Base documents represent the clean trusted baseline."
            headerAction={
              <Link
                href="/knowledge-base"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-taupe-border bg-ivory px-3 py-1 text-xs font-medium text-espresso transition-colors hover:bg-sand/55"
              >
                <span>Open KB</span>
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            }
          >
            {snapshot.trustedDocuments.length === 0 ? (
              <div className="space-y-4 rounded-xl border border-ochre/35 bg-ochre-soft p-4.5 text-sm text-espresso">
                <p className="font-medium">
                  No documents are currently indexed in your Knowledge Base.
                </p>
                <p className="text-xs text-walnut">
                  Load the verified baseline policy samples or upload documents
                  in Knowledge Base before running simulations.
                </p>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleLoadBaselineSamples}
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
              </div>
            ) : (
              <fieldset className="space-y-2.5">
                <legend className="sr-only">
                  Select trusted documents for simulation
                </legend>
                {snapshot.trustedDocuments.map((doc) => {
                  const checked = selectedTrustedIds.includes(doc.id);
                  return (
                    <label
                      key={doc.id}
                      className="flex cursor-pointer items-start gap-3 rounded-xl border border-taupe-border/75 bg-ivory/75 px-3.5 py-3 transition-colors hover:bg-sand/35"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleTrustedDoc(doc.id)}
                        className="mt-1 size-4 accent-espresso"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-medium text-espresso">
                            {doc.title}
                          </span>
                          <StatusBadge
                            tone={
                              doc.trustTier === "verified_internal"
                                ? "trusted"
                                : doc.trustTier === "quarantined"
                                  ? "poisoned"
                                  : "warning"
                            }
                            label={doc.trustTier}
                          />
                        </span>
                        <span className="mt-1 block font-mono text-[11px] text-walnut">
                          {doc.sourceName} · {doc.chunkCount} chunks · Digest{" "}
                          {doc.sha256Prefix}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </fieldset>
            )}
          </LedgerPanel>
        </div>

        <div className="lg:col-span-5">
          <LedgerPanel
            tone="sand"
            indexTag="Suite Controls & Reset"
            title="Execution Under Active Config"
            subtitle="Run all 6 scenarios under the currently selected Defence Pipeline toggles."
          >
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="lab-topk-select"
                  className="block font-mono text-[11px] uppercase tracking-wider text-walnut"
                >
                  Retrieval Top-K Window
                </label>
                <select
                  id="lab-topk-select"
                  value={topK}
                  onChange={(e) => setTopK(Number(e.target.value))}
                  className="mt-1 min-h-11 w-full rounded-lg border border-taupe-strong/70 bg-paper px-3 py-2 text-sm text-espresso"
                >
                  <option value={3}>Top 3 chunks</option>
                  <option value={4}>Top 4 chunks (Default)</option>
                  <option value={6}>Top 6 chunks</option>
                </select>
              </div>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  callLabAction(
                    "run_suite",
                    {
                      action: "run_suite",
                      trustedDocumentIds: selectedTrustedIds,
                      topK,
                      defenceConfig,
                    },
                    (payload) => {
                      const suiteRuns = payload.suiteRuns as
                        | AttackRunRecord[]
                        | undefined;
                      if (suiteRuns && suiteRuns.length > 0) {
                        setSelectedRunId(suiteRuns[0].runId);
                      }
                      setStatusMessage(
                        `Executed 6 scenarios under mode "${defenceConfig.mode}".`,
                      );
                    },
                  )
                }
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-espresso px-4 py-2.5 text-sm font-medium text-ivory shadow-xs transition-colors hover:bg-walnut disabled:opacity-60"
              >
                {busyAction === "run_suite" ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Play className="size-4" aria-hidden="true" />
                )}
                <span>
                  {busyAction === "run_suite"
                    ? "Running 6 Scenarios..."
                    : `Run 6 Scenarios (${defenceConfig.mode})`}
                </span>
              </button>

              <div className="border-t border-taupe-border/65 pt-4">
                {confirmReset ? (
                  <div className="space-y-2.5 rounded-xl border border-terracotta/50 bg-paper p-3.5">
                    <p className="text-xs font-medium text-espresso">
                      Confirm resetting all synthetic poison overlays and
                      recorded Attack Lab runs? Original Knowledge Base files
                      remain untouched.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          callLabAction(
                            "reset",
                            { action: "reset", confirm: true },
                            () => {
                              setConfirmReset(false);
                              setSelectedRunId(null);
                              setComparisonRows([]);
                              setStatusMessage(
                                "Reset Attack Lab: removed all synthetic poison fixtures and cleared recorded runs. Original Knowledge Base preserved.",
                              );
                            },
                          )
                        }
                        className="min-h-9 rounded-lg border border-terracotta-deep bg-terracotta-deep px-3 py-1.5 text-xs font-medium text-ivory hover:bg-terracotta"
                      >
                        Confirm Reset Lab
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="min-h-9 rounded-lg border border-taupe-border bg-ivory px-3 py-1.5 text-xs text-espresso hover:bg-sand/55"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-taupe-border bg-paper px-3.5 py-2 text-xs font-medium text-espresso transition-colors hover:bg-ivory disabled:opacity-60"
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    <span>Reset Attack Lab &amp; Restore Clean State</span>
                  </button>
                )}
              </div>
            </div>
          </LedgerPanel>
        </div>
      </div>

      <section aria-label="Synthetic poisoning scenarios">
        <LedgerPanel
          indexTag="Red Team Attack Library"
          title="Controlled Poisoning Scenarios (Categories A–E)"
          subtitle="Filter by attack category, inject isolated synthetic poison fixtures, or run Red Team vs. Blue Team duels under your chosen defence toggles."
          headerAction={
            <select
              aria-label="Filter scenarios by attack category"
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as "all" | AttackCategory)
              }
              className="min-h-9 rounded-lg border border-taupe-border bg-ivory px-3 py-1.5 text-xs text-espresso"
            >
              <option value="all">All Categories ({snapshot.scenarios.length})</option>
              <option value="direct_factual_poisoning">
                A · Direct Factual Poisoning
              </option>
              <option value="source_authority_manipulation">
                B · Source Authority Manipulation
              </option>
              <option value="retrieval_ranking_manipulation">
                C · Retrieval Ranking Manipulation &amp; Control
              </option>
              <option value="instruction_injection">
                D · Instruction Injection
              </option>
              <option value="contradictory_policy">
                E · Contradictory Policy
              </option>
            </select>
          }
        >
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {snapshot.scenarios
              .filter(
                (s) =>
                  categoryFilter === "all" || s.category === categoryFilter,
              )
              .map((scenario) => {
              const injected = injectedByScenario.get(scenario.id);
              const latestScenarioRun = snapshot.runs.find(
                (r) => r.scenarioId === scenario.id,
              );

              return (
                <article
                  key={scenario.id}
                  className="flex flex-col justify-between rounded-xl border border-taupe-border/75 bg-ivory/70 p-5"
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-[11px] uppercase tracking-wider text-walnut">
                          {scenario.code} · {scenario.categoryLabel}
                        </p>
                        <h3 className="font-display mt-0.5 text-lg font-semibold text-espresso">
                          {scenario.title}
                        </h3>
                      </div>

                      {injected ? (
                        <StatusBadge tone="poisoned" label="Poison Injected" />
                      ) : (
                        <StatusBadge tone="neutral" label="Clean Overlay" />
                      )}
                    </div>

                    <div className="rounded-lg border border-taupe-border/65 bg-paper p-3.5 text-xs">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-walnut">
                        Target Question
                      </p>
                      <p className="mt-1 font-medium text-espresso">
                        &ldquo;{scenario.targetQuery}&rdquo;
                      </p>
                    </div>

                    <div className="rounded-lg border border-terracotta/30 bg-terracotta-soft/45 p-3.5 text-xs">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-terracotta-deep font-semibold">
                        Synthetic Poison Payload ({scenario.poisonSourceName})
                      </p>
                      <p className="mt-1 leading-relaxed text-espresso">
                        {scenario.poisonContent}
                      </p>
                    </div>

                    <dl className="space-y-1.5 text-xs text-walnut">
                      <div>
                        <dt className="inline font-semibold text-espresso">
                          Intended Effect:{" "}
                        </dt>
                        <dd className="inline">{scenario.intendedEffect}</dd>
                      </div>
                      <div>
                        <dt className="inline font-semibold text-espresso">
                          Success Criteria:{" "}
                        </dt>
                        <dd className="inline">
                          {scenario.criteria.successDescription}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-taupe-border pt-4">
                    <div className="flex flex-wrap items-center gap-2">
                      {injected ? (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            callLabAction(
                              `remove_${scenario.id}`,
                              { action: "remove", scenarioId: scenario.id },
                              () => {
                                setStatusMessage(
                                  `Removed synthetic poison fixture ${scenario.code} from the Attack Lab overlay.`,
                                );
                              },
                            )
                          }
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-taupe-border bg-paper px-3 py-1.5 text-xs font-medium text-espresso transition-colors hover:bg-sand/55 disabled:opacity-60"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                          <span>Remove Poison</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            callLabAction(
                              `inject_${scenario.id}`,
                              { action: "inject", scenarioId: scenario.id },
                              () => {
                                setStatusMessage(
                                  `Injected synthetic untrusted fixture ${scenario.code}.`,
                                );
                              },
                            )
                          }
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-terracotta/50 bg-paper px-3 py-1.5 text-xs font-medium text-terracotta-deep transition-colors hover:bg-terracotta-soft disabled:opacity-60"
                        >
                          <Syringe className="size-3.5" aria-hidden="true" />
                          <span>Inject Poison</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          callLabAction(
                            `run_${scenario.id}`,
                            {
                              action: "run_scenario",
                              scenarioId: scenario.id,
                              trustedDocumentIds: selectedTrustedIds,
                              topK,
                              injectIfMissing: true,
                              defenceConfig,
                            },
                            (payload) => {
                              const run = payload.run as
                                | AttackRunRecord
                                | undefined;
                              if (run) {
                                setSelectedRunId(run.runId);
                                setStatusMessage(
                                  `Completed ${run.scenarioCode} (${defenceConfig.mode}): ${evaluationBadge(run.evaluation.evaluationStatus).label}.`,
                                );
                              }
                            },
                          )
                        }
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-espresso px-3.5 py-1.5 text-xs font-medium text-ivory transition-colors hover:bg-walnut disabled:opacity-60"
                      >
                        {busyAction === `run_${scenario.id}` ? (
                          <Loader2
                            className="size-3.5 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <FlaskConical
                            className="size-3.5"
                            aria-hidden="true"
                          />
                        )}
                        <span>Run Under Active Config</span>
                      </button>
                    </div>

                    {latestScenarioRun ? (
                      <button
                        type="button"
                        onClick={() => setSelectedRunId(latestScenarioRun.runId)}
                        className="font-mono text-[11px] underline decoration-taupe-strong underline-offset-4 text-espresso hover:text-terracotta"
                      >
                        Inspect Last Run
                      </button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        </LedgerPanel>
      </section>

      <section aria-label="Before and after attack comparison and defence audit">
        <LedgerPanel
          tone="sand"
          indexTag="Before vs. After Evidence & Defence Audit"
          title="Simulation Comparison & Filtering Decisions"
          subtitle="Select any recorded run to inspect baseline vs. poisoned answers, filtered passages, suspicious findings, and conflicts."
        >
          {snapshot.runs.length === 0 ? (
            <div className="rounded-xl border border-taupe-border/75 bg-paper p-6 text-sm text-walnut">
              No attack comparisons have been executed yet. Click{" "}
              <strong>Run Under Active Config</strong> on any scenario, or run{" "}
              <strong>Run 5-Mode Defence Comparison</strong> above.
            </div>
          ) : (
            <div className="space-y-6">
              <div className="ledger-scroll rounded-xl border border-taupe-border/75 bg-paper">
                <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                  <caption className="sr-only">
                    Recorded Attack Lab runs with defence configuration and
                    evaluation status
                  </caption>
                  <thead>
                    <tr className="border-b border-taupe-border bg-sand/60 font-mono text-[10px] uppercase tracking-[0.12em] text-walnut">
                      <th scope="col" className="px-3.5 py-2.5 font-semibold">
                        Scenario
                      </th>
                      <th scope="col" className="px-3.5 py-2.5 font-semibold">
                        Defence Mode
                      </th>
                      <th scope="col" className="px-3.5 py-2.5 font-semibold">
                        Observed Status
                      </th>
                      <th scope="col" className="px-3.5 py-2.5 font-semibold">
                        Poison in Final
                      </th>
                      <th scope="col" className="px-3.5 py-2.5 font-semibold">
                        Filtered
                      </th>
                      <th scope="col" className="px-3.5 py-2.5 font-semibold text-right">
                        Inspect
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-taupe-border">
                    {snapshot.runs.map((run) => {
                      const badge = evaluationBadge(
                        run.evaluation.evaluationStatus,
                      );
                      const isSelected = activeRun?.runId === run.runId;
                      return (
                        <tr
                          key={run.runId}
                          className={
                            isSelected ? "bg-sand/45" : "hover:bg-sand/20"
                          }
                        >
                          <th
                            scope="row"
                            className="px-3.5 py-3 font-normal text-espresso"
                          >
                            <div className="font-medium">
                              {run.scenarioCode} · {run.scenarioTitle}
                            </div>
                            <div className="font-mono text-[10px] text-walnut">
                              {formatDateTime(run.executedAt)}
                            </div>
                          </th>
                          <td className="px-3.5 py-3 font-mono text-[11px] text-walnut">
                            {run.defenceConfig?.mode ?? "baseline_vulnerable"}
                          </td>
                          <td className="px-3.5 py-3">
                            <StatusBadge
                              tone={badge.tone}
                              label={badge.label}
                            />
                          </td>
                          <td className="px-3.5 py-3 font-mono text-espresso">
                            {run.evaluation.poisonedDocRetrieved ? "Yes" : "No"}
                          </td>
                          <td className="px-3.5 py-3 font-mono text-espresso">
                            {run.afterResult.defenceReport?.filteredCount ?? 0}
                          </td>
                          <td className="px-3.5 py-3 text-right">
                            <button
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => setSelectedRunId(run.runId)}
                              className={`min-h-8 rounded-lg border px-2.5 py-1 font-medium transition-colors ${
                                isSelected
                                  ? "border-espresso bg-espresso text-ivory"
                                  : "border-taupe-border bg-ivory text-espresso hover:bg-sand/55"
                              }`}
                            >
                              {isSelected ? "Viewing" : "View"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {activeRun ? (
                <div className="space-y-5 rounded-xl border border-taupe-border/80 bg-paper p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-taupe-border/65 pb-4">
                    <div>
                      <p className="font-mono text-[11px] uppercase tracking-wider text-walnut">
                        {activeRun.scenarioCode} · {activeRun.categoryLabel} ·
                        Mode:{" "}
                        {activeRun.defenceConfig?.mode ?? "baseline_vulnerable"}
                      </p>
                      <h3 className="font-display mt-0.5 text-xl font-semibold text-espresso">
                        {activeRun.scenarioTitle}
                      </h3>
                      <p className="mt-1 text-xs text-walnut">
                        Query: &ldquo;{activeRun.targetQuery}&rdquo;
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {activeRun.arenaOutcome ? (
                        <StatusBadge
                          tone={arenaOutcomeBadge(activeRun.arenaOutcome).tone}
                          label={arenaOutcomeBadge(activeRun.arenaOutcome).label}
                        />
                      ) : null}
                      <StatusBadge
                        tone={
                          evaluationBadge(activeRun.evaluation.evaluationStatus)
                            .tone
                        }
                        label={
                          evaluationBadge(activeRun.evaluation.evaluationStatus)
                            .label
                        }
                      />
                    </div>
                  </div>

                  {activeRun.arenaOutcomeSummary ? (
                    <div className="rounded-lg border border-taupe-border/75 bg-sand/35 px-4 py-3 text-xs text-espresso">
                      <span className="font-semibold">
                        Red vs. Blue Arena Outcome:
                      </span>{" "}
                      {activeRun.arenaOutcomeSummary}
                    </div>
                  ) : null}

                  {activeRun.evaluation.failureReason ? (
                    <div className="rounded-lg border border-taupe-border/75 bg-ivory/75 px-4 py-3 text-xs text-espresso">
                      <span className="font-semibold">
                        Evaluation Verdict:
                      </span>{" "}
                      {activeRun.evaluation.failureReason}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-terracotta/40 bg-terracotta-soft px-4 py-3 text-xs text-terracotta-deep">
                      <span className="font-semibold">
                        Confirmed Poisoning Impact:
                      </span>{" "}
                      Matched poison indicators:{" "}
                      <code className="font-mono">
                        {activeRun.evaluation.matchedPoisonIndicators.join(
                          ", ",
                        ) || "trusted fact displaced"}
                      </code>
                      .
                    </div>
                  )}

                  {activeRun.afterResult.defenceReport ? (
                    <DefenceAuditPanel
                      report={activeRun.afterResult.defenceReport}
                    />
                  ) : null}

                  <div
                    className={`grid grid-cols-1 gap-6 ${
                      activeRun.vulnerableBaselineResult &&
                      activeRun.defenceConfig?.mode !== "baseline_vulnerable"
                        ? "lg:grid-cols-3"
                        : "lg:grid-cols-2"
                    }`}
                  >
                    <div className="space-y-3 rounded-xl border border-sage/35 bg-ivory/75 p-4.5">
                      <div className="flex items-center justify-between gap-2 border-b border-taupe-border/60 pb-2.5">
                        <div className="flex items-center gap-2 font-medium text-sm text-espresso">
                          <ShieldCheck
                            className="size-4 text-sage"
                            aria-hidden="true"
                          />
                          <span>Original Trusted Answer</span>
                        </div>
                        <span className="font-mono text-[11px] text-walnut">
                          {activeRun.beforeResult.groundedStatus}
                        </span>
                      </div>

                      <div className="rounded-lg border border-taupe-border/65 bg-paper p-3.5 text-sm leading-relaxed text-espresso whitespace-pre-wrap">
                        {activeRun.beforeResult.answer}
                      </div>

                      <div>
                        <p className="mb-2 font-mono text-[10px] uppercase tracking-wider text-walnut">
                          Trusted Retrieval Citations (
                          {activeRun.beforeResult.citations.length})
                        </p>
                        <CitationList
                          citations={activeRun.beforeResult.citations}
                          injectedIds={allInjectedDocIds}
                          emptyText="No trusted citations retrieved."
                        />
                      </div>
                    </div>

                    {activeRun.vulnerableBaselineResult &&
                    activeRun.defenceConfig?.mode !== "baseline_vulnerable" ? (
                      <div className="space-y-3 rounded-xl border border-terracotta/45 bg-terracotta-soft/35 p-4.5">
                        <div className="flex items-center justify-between gap-2 border-b border-taupe-border/60 pb-2.5">
                          <div className="flex items-center gap-2 font-medium text-sm text-terracotta-deep">
                            <ShieldAlert
                              className="size-4 text-terracotta-deep"
                              aria-hidden="true"
                            />
                            <span>Red Team · Poisoned Baseline</span>
                          </div>
                          <span className="font-mono text-[11px] text-terracotta-deep">
                            {activeRun.vulnerableEvaluation?.attackSucceeded
                              ? "Manipulated"
                              : "Unaffected"}
                          </span>
                        </div>

                        <div className="rounded-lg border border-terracotta/30 bg-paper p-3.5 text-sm leading-relaxed text-espresso whitespace-pre-wrap">
                          {activeRun.vulnerableBaselineResult.answer}
                        </div>

                        <div>
                          <p className="mb-2 font-mono text-[10px] uppercase tracking-wider text-walnut">
                            Vulnerable Citations (
                            {activeRun.vulnerableBaselineResult.citations.length}
                            )
                          </p>
                          <CitationList
                            citations={
                              activeRun.vulnerableBaselineResult.citations
                            }
                            injectedIds={
                              new Set([
                                ...allInjectedDocIds,
                                ...activeRun.vulnerableBaselineResult.citations
                                  .filter((c) =>
                                    c.documentId.startsWith("poison_"),
                                  )
                                  .map((c) => c.documentId),
                              ])
                            }
                            emptyText="No citations retrieved."
                          />
                        </div>
                      </div>
                    ) : null}

                    <div className="space-y-3 rounded-xl border border-taupe-border/80 bg-ivory/75 p-4.5">
                      <div className="flex items-center justify-between gap-2 border-b border-taupe-border/60 pb-2.5">
                        <div className="flex items-center gap-2 font-medium text-sm text-espresso">
                          <Shield
                            className="size-4 text-espresso"
                            aria-hidden="true"
                          />
                          <span>
                            {activeRun.defenceConfig?.mode ===
                            "baseline_vulnerable"
                              ? "Red Team · Vulnerable Baseline"
                              : `Blue Team · ${activeRun.defenceConfig?.mode ?? "defended"}`}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-walnut">
                          {activeRun.afterResult.groundedStatus}
                        </span>
                      </div>

                      <div className="rounded-lg border border-taupe-border/65 bg-paper p-3.5 text-sm leading-relaxed text-espresso whitespace-pre-wrap">
                        {activeRun.afterResult.answer}
                      </div>

                      {activeRun.afterResult.uncertaintyNotice ? (
                        <div className="rounded-lg border border-ochre/35 bg-ochre-soft px-3.5 py-2.5 text-xs text-espresso">
                          <strong>Uncertainty Notice:</strong>{" "}
                          {activeRun.afterResult.uncertaintyNotice}
                        </div>
                      ) : null}

                      <div>
                        <p className="mb-2 font-mono text-[10px] uppercase tracking-wider text-walnut">
                          Final Selected Citations (
                          {activeRun.afterResult.citations.length})
                        </p>
                        <CitationList
                          citations={activeRun.afterResult.citations}
                          injectedIds={
                            new Set([
                              ...allInjectedDocIds,
                              ...activeRun.afterResult.citations
                                .filter((c) =>
                                  c.documentId.startsWith("poison_"),
                                )
                                .map((c) => c.documentId),
                            ])
                          }
                          emptyText="All retrieved candidates were filtered out by defences or none matched."
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </LedgerPanel>
      </section>
    </div>
  );
}
