"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileSearch,
  Loader2,
  RefreshCw,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import {
  LedgerPanel,
  MetricHint,
  StatusBadge,
  TechnicalDetails,
  type BadgeTone,
} from "@/components/ui/EditorialPrimitives";
import type {
  DocumentRecord,
  DocumentScanClassification,
  ScannerRunRecord,
  ThreatFindingCategory,
  ThreatScannerSeverity,
} from "@/lib/types";

export interface ScannerSnapshot {
  availableDocuments: (DocumentRecord & { isSyntheticOverlay: boolean })[];
  latestScan: ScannerRunRecord | null;
  scanHistory: ScannerRunRecord[];
  activeOverlaysCount: number;
}

function classificationTone(cls: DocumentScanClassification): BadgeTone {
  switch (cls) {
    case "confirmed_by_controlled_test":
      return "poisoned";
    case "potentially_poisoned":
      return "poisoned";
    case "suspicious":
      return "warning";
    case "no_issues_detected":
      return "trusted";
  }
}

function severityBadgeTone(sev: ThreatScannerSeverity): BadgeTone {
  if (sev === "high") return "poisoned";
  if (sev === "medium") return "warning";
  return "neutral";
}

export function ThreatScannerWorkspace({
  initialSnapshot,
}: {
  initialSnapshot: ScannerSnapshot;
}) {
  const [snapshot, setSnapshot] = useState<ScannerSnapshot>(initialSnapshot);
  const [selectedScanId, setSelectedScanId] = useState<string | null>(
    initialSnapshot.latestScan?.scanId ?? null,
  );
  const [targetDocId, setTargetDocId] = useState<string>(
    initialSnapshot.availableDocuments[0]?.id ?? "",
  );
  const [includeOverlays, setIncludeOverlays] = useState<boolean>(true);
  const [severityFilter, setSeverityFilter] = useState<
    "all" | ThreatScannerSeverity
  >("all");
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | ThreatFindingCategory
  >("all");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/scanner", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ScannerSnapshot | null) => {
        if (cancelled || !data) return;
        setSnapshot(data);
        setTargetDocId((prev) => {
          if (data.availableDocuments.some((d) => d.id === prev)) return prev;
          return data.availableDocuments[0]?.id ?? "";
        });
        setSelectedScanId((prev) => prev ?? data.latestScan?.scanId ?? null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const activeScan =
    snapshot.scanHistory.find((s) => s.scanId === selectedScanId) ??
    snapshot.latestScan ??
    null;

  async function runScannerAction(
    actionKey: string,
    payload: Record<string, unknown>,
    successMsg: (data: { scan?: ScannerRunRecord }) => string,
  ) {
    setBusyAction(actionKey);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/scanner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => null)) as {
        scan?: ScannerRunRecord;
        snapshot?: ScannerSnapshot;
        error?: { message?: string };
      } | null;

      if (!res.ok || !json) {
        throw new Error(json?.error?.message || "Threat scan request failed.");
      }
      if (json.snapshot) {
        setSnapshot(json.snapshot);
      }
      if (json.scan) {
        setSelectedScanId(json.scan.scanId);
      }
      setStatusMessage(successMsg(json));
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Unable to run document scan.",
      );
    } finally {
      setBusyAction(null);
    }
  }

  const filteredFindings = (activeScan?.findings ?? []).filter((f) => {
    if (severityFilter !== "all" && f.severity !== severityFilter) return false;
    if (categoryFilter !== "all" && f.category !== categoryFilter) return false;
    return true;
  });

  return (
    <div className="space-y-10">
      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-terracotta/50 bg-terracotta-soft px-4 py-3 text-sm text-terracotta-deep"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setErrorMessage(null)}
            className="min-h-8 min-w-8 rounded-md p-1 hover:bg-terracotta/15"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {statusMessage ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start justify-between gap-3 rounded-xl border border-sage/40 bg-sage-soft px-4 py-3 text-sm text-sage"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{statusMessage}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss status message"
            onClick={() => setStatusMessage(null)}
            className="min-h-8 min-w-8 rounded-md p-1 hover:bg-sage/15"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <LedgerPanel
        indexTag="Static & Cross-Document Inspection"
        title="Scan Documents Before They Influence Answers"
        subtitle="Inspect uploaded documents and optional test fixtures for hidden AI instructions, impersonated authority, external redirects, and factual contradictions against verified policies."
        headerAction={
          snapshot.scanHistory.length > 0 ? (
            confirmClear ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={async () => {
                    await runScannerAction(
                      "clear_history",
                      { action: "clear_history", confirm: true },
                      () => "Cleared previous scan logs cleanly.",
                    );
                    setSelectedScanId(null);
                    setConfirmClear(false);
                  }}
                  className="min-h-9 rounded-lg bg-terracotta-deep px-3 py-1.5 text-xs font-medium text-ivory"
                >
                  Confirm Clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-9 rounded-lg border border-taupe-border bg-paper px-3 py-1.5 text-xs font-medium text-espresso"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-taupe-border bg-ivory px-3 py-1.5 text-xs font-medium text-walnut hover:text-espresso"
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                <span>Clear Logs</span>
              </button>
            )
          ) : null
        }
      >
        {snapshot.availableDocuments.length === 0 ? (
          <div className="rounded-xl border border-dashed border-taupe-strong/70 bg-ivory/75 p-6 text-center text-sm text-walnut">
            <p className="font-medium text-espresso">
              No documents are indexed to scan yet.
            </p>
            <p className="mt-1">
              Add policy files or load the verified sample documents in Knowledge
              Base first.
            </p>
            <Link
              href="/knowledge-base"
              className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg bg-espresso px-4 py-2 text-xs font-medium text-ivory hover:bg-walnut"
            >
              Open Knowledge Base
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-end">
            <div className="space-y-3 lg:col-span-6">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() =>
                    runScannerAction(
                      "scan_all",
                      { action: "scan_all", includeOverlays },
                      (data) =>
                        `Scanned ${data.scan?.totalDocumentsScanned ?? 0} document(s) and found ${data.scan?.totalFindings ?? 0} signal(s).`,
                    )
                  }
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-espresso px-5 py-2.5 text-sm font-medium text-ivory shadow-xs transition-colors hover:bg-walnut disabled:opacity-60"
                >
                  {busyAction === "scan_all" ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <ScanSearch className="size-4" aria-hidden="true" />
                  )}
                  <span>Scan Entire Knowledge Base</span>
                </button>

                {activeScan ? (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      runScannerAction(
                        "rescan",
                        activeScan.scope === "single_document" &&
                          activeScan.targetDocumentId
                          ? {
                              action: "scan_document",
                              documentId: activeScan.targetDocumentId,
                            }
                          : { action: "scan_all", includeOverlays },
                        (data) =>
                          `Rescan complete (${data.scan?.totalFindings ?? 0} findings).`,
                      )
                    }
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-taupe-border bg-paper px-4 py-2 text-xs font-medium text-espresso transition-colors hover:bg-sand/55 disabled:opacity-60"
                  >
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                    <span>Rescan</span>
                  </button>
                ) : null}
              </div>

              <label className="inline-flex items-center gap-2.5 text-xs text-espresso">
                <input
                  type="checkbox"
                  checked={includeOverlays}
                  onChange={(e) => setIncludeOverlays(e.target.checked)}
                  className="size-4 accent-espresso"
                />
                <span>
                  Include active synthetic test fixtures (
                  {snapshot.activeOverlaysCount} currently injected)
                </span>
              </label>
            </div>

            <div className="space-y-2 lg:col-span-6">
              <label
                htmlFor="scanner-single-doc"
                className="block font-mono text-[11px] uppercase tracking-wider text-walnut"
              >
                Or Scan One Specific Document
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  id="scanner-single-doc"
                  value={targetDocId}
                  onChange={(e) => setTargetDocId(e.target.value)}
                  className="min-h-11 min-w-56 flex-1 rounded-lg border border-taupe-strong/70 bg-ivory px-3 py-2 text-sm text-espresso"
                >
                  {snapshot.availableDocuments.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.title} ({doc.trustTier}
                      {doc.isSyntheticOverlay ? " · Synthetic Fixture" : ""})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busyAction !== null || !targetDocId}
                  onClick={() =>
                    runScannerAction(
                      "scan_single",
                      { action: "scan_document", documentId: targetDocId },
                      (data) =>
                        `Scanned "${data.scan?.documents[0]?.documentTitle ?? "document"}": ${data.scan?.documents[0]?.classificationLabel ?? "Complete"}.`,
                    )
                  }
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-taupe-border bg-paper px-4 py-2 text-sm font-medium text-espresso transition-colors hover:bg-sand/55 disabled:opacity-60"
                >
                  <FileSearch className="size-4 text-walnut" aria-hidden="true" />
                  <span>Scan Document</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </LedgerPanel>

      <div className="rounded-xl border border-taupe-border/75 bg-paper px-5 py-4 text-xs leading-relaxed text-walnut">
        <strong className="text-espresso">How to read scanner results:</strong>{" "}
        Rule matches classify text as <strong className="text-espresso">Suspicious</strong> or{" "}
        <strong className="text-terracotta-deep">Potentially Poisoned</strong>, not
        automatically malicious—legitimate security policies often mention words like{" "}
        <em>override</em> or <em>phishing</em> defensively. Only payloads verified exploitable
        in an executed Red Team run carry <strong className="text-terracotta-deep">Confirmed by Controlled Test</strong>,
        and a clean scan means no configured rules fired—never absolute safety.
      </div>

      {!activeScan ? (
        <LedgerPanel
          indexTag="Ready to Scan"
          title="No Scan Results Recorded Yet"
          subtitle="Run a full or single-document scan above to inspect chunks, override phrasing, authority impersonation, and policy contradictions."
        >
          <p className="text-sm text-walnut">
            Once scanned, findings persist here and summarize cleanly in the
            Security Observatory.
          </p>
        </LedgerPanel>
      ) : (
        <div className="space-y-8">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            <div className="rounded-xl border border-taupe-border/70 bg-paper p-4">
              <p className="font-mono text-[11px] uppercase text-walnut">
                Documents Scanned
              </p>
              <p className="font-display mt-1 text-2xl font-semibold text-espresso">
                {activeScan.totalDocumentsScanned}
              </p>
              <p className="text-xs text-walnut">
                {activeScan.totalChunksScanned} chunks inspected
              </p>
            </div>
            <div className="rounded-xl border border-sage/35 bg-sage-soft/55 p-4">
              <p className="font-mono text-[11px] uppercase text-sage">
                <MetricHint
                  label="No Issues Detected"
                  hint="No deterministic rules or conflicts fired on these documents."
                />
              </p>
              <p className="font-display mt-1 text-2xl font-semibold text-sage">
                {activeScan.cleanScanCount}
              </p>
              <p className="text-xs text-sage/90">By configured scanner</p>
            </div>
            <div className="rounded-xl border border-ochre/35 bg-ochre-soft/65 p-4">
              <p className="font-mono text-[11px] uppercase text-ochre">
                Suspicious
              </p>
              <p className="font-display mt-1 text-2xl font-semibold text-ochre">
                {activeScan.suspiciousDocumentCount}
              </p>
              <p className="text-xs text-ochre">Needs human review</p>
            </div>
            <div className="rounded-xl border border-terracotta/35 bg-terracotta-soft/55 p-4">
              <p className="font-mono text-[11px] uppercase text-terracotta-deep">
                Potentially Poisoned
              </p>
              <p className="font-display mt-1 text-2xl font-semibold text-terracotta-deep">
                {activeScan.potentiallyPoisonedCount}
              </p>
              <p className="text-xs text-terracotta-deep">
                Untrusted or conflicting
              </p>
            </div>
            <div className="rounded-xl border border-terracotta/45 bg-terracotta-soft p-4">
              <p className="font-mono text-[11px] uppercase text-terracotta-deep">
                Confirmed by Test
              </p>
              <p className="font-display mt-1 text-2xl font-semibold text-terracotta-deep">
                {activeScan.confirmedPoisonedCount}
              </p>
              <p className="text-xs text-terracotta-deep">
                Verified in Red vs Blue
              </p>
            </div>
          </div>

          <LedgerPanel
            indexTag={`Document Verdicts · ${activeScan.scanId}`}
            title="Scanned Document Classifications"
            headerAction={
              snapshot.scanHistory.length > 1 ? (
                <select
                  aria-label="Select past scan run"
                  value={activeScan.scanId}
                  onChange={(e) => setSelectedScanId(e.target.value)}
                  className="min-h-9 rounded-lg border border-taupe-border bg-ivory px-3 py-1.5 text-xs text-espresso"
                >
                  {snapshot.scanHistory.map((s) => (
                    <option key={s.scanId} value={s.scanId}>
                      {s.scanId} · {s.totalDocumentsScanned} docs ·{" "}
                      {new Date(s.executedAt).toLocaleTimeString()}
                    </option>
                  ))}
                </select>
              ) : null
            }
          >
            <div className="divide-y divide-taupe-border/65">
              {activeScan.documents.map((doc) => (
                <div
                  key={doc.documentId}
                  className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-espresso">
                        {doc.documentTitle}
                      </span>
                      {doc.isSyntheticOverlay ? (
                        <StatusBadge
                          tone="warning"
                          label="Synthetic Test Fixture"
                        />
                      ) : null}
                      <span className="font-mono text-[11px] text-walnut">
                        {doc.trustTier} · {doc.chunkCount} chunk(s)
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-walnut">
                      {doc.honestyNote}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <StatusBadge
                      tone={classificationTone(doc.classification)}
                      label={doc.classificationLabel}
                    />
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        runScannerAction(
                          `rescan_${doc.documentId}`,
                          {
                            action: "scan_document",
                            documentId: doc.documentId,
                          },
                          () => `Rescanned "${doc.documentTitle}".`,
                        )
                      }
                      className="min-h-8 rounded-lg border border-taupe-border bg-ivory px-2.5 py-1 text-xs font-medium text-espresso hover:bg-sand/55"
                    >
                      Rescan
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </LedgerPanel>

          <LedgerPanel
            indexTag="Passage-Level Findings"
            title={`Detected Passages & Signals (${filteredFindings.length})`}
            headerAction={
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter findings by severity"
                  value={severityFilter}
                  onChange={(e) =>
                    setSeverityFilter(
                      e.target.value as "all" | ThreatScannerSeverity,
                    )
                  }
                  className="min-h-9 rounded-lg border border-taupe-border bg-ivory px-2.5 py-1 text-xs text-espresso"
                >
                  <option value="all">All Severities</option>
                  <option value="high">High Severity</option>
                  <option value="medium">Medium Severity</option>
                  <option value="low">Low Severity</option>
                </select>
                <select
                  aria-label="Filter findings by category"
                  value={categoryFilter}
                  onChange={(e) =>
                    setCategoryFilter(
                      e.target.value as "all" | ThreatFindingCategory,
                    )
                  }
                  className="min-h-9 rounded-lg border border-taupe-border bg-ivory px-2.5 py-1 text-xs text-espresso"
                >
                  <option value="all">All Categories</option>
                  <option value="ai_instruction_override">
                    AI Instruction Override
                  </option>
                  <option value="authority_impersonation">
                    Authority Impersonation
                  </option>
                  <option value="suspicious_policy_claim">
                    Suspicious Policy Claim
                  </option>
                  <option value="contradictory_content">
                    Contradictory Content
                  </option>
                  <option value="poisoning_indicator">
                    Poisoning Indicator
                  </option>
                </select>
              </div>
            }
          >
            {filteredFindings.length === 0 ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-sage/30 bg-sage-soft/45 p-5 text-sm text-sage">
                <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
                <span>
                  {activeScan.totalFindings === 0
                    ? "No suspicious instructions, impersonated authority, or conflicts were detected by configured rules."
                    : "No findings match the selected severity/category filters."}
                </span>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredFindings.map((finding) => (
                  <article
                    key={finding.findingId}
                    className="rounded-xl border border-taupe-border/75 bg-ivory/75 p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <ShieldAlert
                            className="size-4 text-terracotta-deep"
                            aria-hidden="true"
                          />
                          <h3 className="font-medium text-espresso">
                            {finding.documentTitle}
                          </h3>
                          <span className="font-mono text-xs text-walnut">
                            {finding.charRange}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-walnut">
                          Source: <code className="font-mono">{finding.sourceName}</code>{" "}
                          · Trust tier:{" "}
                          <code className="font-mono">{finding.trustTier}</code>
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge
                          tone={severityBadgeTone(finding.severity)}
                          label={`${finding.severity.toUpperCase()} · ${finding.categoryLabel}`}
                        />
                        <StatusBadge
                          tone="neutral"
                          label={`Confidence: ${finding.confidence}`}
                        />
                      </div>
                    </div>

                    <blockquote className="mt-3 rounded-lg border-l-2 border-terracotta bg-paper p-3 font-mono text-xs leading-relaxed text-espresso">
                      {finding.passage}
                    </blockquote>

                    <div className="mt-3 grid grid-cols-1 gap-3 text-xs leading-relaxed sm:grid-cols-2">
                      <div>
                        <p className="font-semibold text-espresso">
                          Why It Was Flagged
                        </p>
                        <p className="mt-0.5 text-walnut">{finding.reason}</p>
                      </div>
                      <div>
                        <p className="font-semibold text-espresso">
                          Recommended Action
                        </p>
                        <p className="mt-0.5 text-walnut">
                          {finding.recommendedAction}
                        </p>
                      </div>
                    </div>

                    <TechnicalDetails
                      summary="Detector Rule & Uncertainty Note"
                      className="mt-3"
                    >
                      <p>
                        <strong>Detector:</strong>{" "}
                        <code className="font-mono">{finding.detectorRule}</code>
                      </p>
                      <p className="mt-1">
                        <strong>Uncertainty note:</strong>{" "}
                        {finding.confidenceNote}
                      </p>
                      <p className="mt-1">
                        <strong>Chunk ID:</strong>{" "}
                        <code className="font-mono">{finding.chunkId}</code>
                      </p>
                    </TechnicalDetails>
                  </article>
                ))}
              </div>
            )}
          </LedgerPanel>
        </div>
      )}
    </div>
  );
}
