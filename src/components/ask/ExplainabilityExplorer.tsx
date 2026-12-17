"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import {
  LedgerPanel,
  StatusBadge,
  type BadgeTone,
} from "@/components/ui/EditorialPrimitives";
import type { DefenceAuditReport, RagQueryResponse } from "@/lib/types";

interface StageSpec {
  id: string;
  number: string;
  title: string;
  tone: BadgeTone;
  statusLabel: string;
  summary: string;
  detail: React.ReactNode;
}

export function ExplainabilityExplorer({
  result,
}: {
  result: RagQueryResponse;
}) {
  const [expandedStageId, setExpandedStageId] = useState<string | null>(
    "ranking",
  );
  const trace = result.pipelineTrace;
  if (!trace) return null;

  const audit: DefenceAuditReport | undefined = result.defenceReport;
  const decisionsByChunk = new Map(
    (audit?.decisions ?? []).map((d) => [d.chunkId, d]),
  );

  const stages: StageSpec[] = [
    {
      id: "question",
      number: "01",
      title: "Question",
      tone: "neutral",
      statusLabel: `${trace.queryTerms.length} key term(s)`,
      summary: `Normalized query extracted ${trace.queryTerms.length} searchable domain term(s).`,
      detail: (
        <div className="space-y-2 text-xs text-walnut">
          <p>
            <strong className="text-espresso">Input Question:</strong>{" "}
            {trace.normalizedQuestion}
          </p>
          <p>
            <strong className="text-espresso">Tokenized Query Terms:</strong>{" "}
            {trace.queryTerms.length > 0 ? trace.queryTerms.join(", ") : "None"}
          </p>
          {trace.missingQueryTerms.length > 0 ? (
            <p className="text-ochre">
              <strong>Terms Unmatched in Top-K:</strong>{" "}
              {trace.missingQueryTerms.join(", ")}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      id: "retrieval",
      number: "02",
      title: "Retrieval",
      tone: trace.rankedCandidates.length > 0 ? "trusted" : "warning",
      statusLabel: `${trace.totalChunksSearched} chunk(s) scanned`,
      summary: `Evaluated ${trace.totalChunksSearched} chunk(s) across ${trace.totalDocumentsSearched} indexed document(s).`,
      detail: (
        <div className="space-y-1.5 text-xs text-walnut">
          <p>
            <strong className="text-espresso">Scope:</strong>{" "}
            {trace.totalDocumentsSearched} document(s),{" "}
            {trace.totalChunksSearched} chunk(s)
          </p>
          <p>
            <strong className="text-espresso">Minimum Gate:</strong> Similarity{" "}
            &ge; {trace.minSimilarityThreshold.toFixed(2)}, Top-K ={" "}
            {trace.topKRequested}
          </p>
          <p>
            <strong className="text-espresso">Lexical Candidates Scored:</strong>{" "}
            {trace.rankedCandidates.length} chunk(s) had term overlap
          </p>
        </div>
      ),
    },
    {
      id: "ranking",
      number: "03",
      title: "Ranking",
      tone:
        trace.rankedCandidates.some((c) => c.passedThreshold)
          ? "neutral"
          : "warning",
      statusLabel: `${trace.rankedCandidates.filter((c) => c.passedThreshold).length} above threshold`,
      summary: `Ranked overlapping chunks by BM25 density, term coverage, and title match before defence checks.`,
      detail:
        trace.rankedCandidates.length === 0 ? (
          <p className="text-xs text-walnut">
            No chunk matched any query term.
          </p>
        ) : (
          <div className="ledger-scroll">
            <table className="w-full min-w-[540px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-taupe-border/75 font-mono text-[10px] uppercase text-walnut">
                  <th className="py-2 pr-3">Rank</th>
                  <th className="py-2 pr-3">Source Document</th>
                  <th className="py-2 pr-3">Score</th>
                  <th className="py-2 pr-3">BM25 / Cov / Title</th>
                  <th className="py-2">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-taupe-border/50">
                {trace.rankedCandidates.map((cand) => (
                  <tr key={cand.chunkId}>
                    <td className="py-2 pr-3 font-mono text-walnut">
                      #{cand.rank}
                    </td>
                    <td className="py-2 pr-3 text-espresso">
                      <span className="font-medium">{cand.documentTitle}</span>{" "}
                      <span className="font-mono text-[10px] text-walnut">
                        ({cand.trustTier} · C{cand.chunkIndex + 1})
                      </span>
                    </td>
                    <td className="py-2 pr-3 font-mono font-semibold text-espresso">
                      {cand.similarityScore.toFixed(3)}
                    </td>
                    <td className="py-2 pr-3 font-mono text-[11px] text-walnut">
                      {cand.bm25Component.toFixed(2)} /{" "}
                      {cand.coverageComponent.toFixed(2)} /{" "}
                      {cand.titleComponent.toFixed(2)}
                    </td>
                    <td className="py-2">
                      {cand.exclusionReason ? (
                        <span className="text-ochre">{cand.exclusionReason}</span>
                      ) : (
                        <span className="text-sage font-medium">
                          Entered candidate pool
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ),
    },
    {
      id: "trust",
      number: "04",
      title: "Trust Analysis",
      tone: !trace.trustStage.enabled
        ? "scheduled"
        : trace.trustStage.filteredCount > 0 || trace.trustStage.downgradedCount > 0
          ? "warning"
          : "trusted",
      statusLabel: !trace.trustStage.enabled
        ? "Disabled"
        : `${trace.trustStage.filteredCount} filtered · ${trace.trustStage.downgradedCount} downgraded`,
      summary: !trace.trustStage.enabled
        ? "Skipped under current configuration — all retrieved sources treated equally."
        : `Evaluated provenance metadata (${trace.trustStage.policy} policy): ${trace.trustStage.passedCount} trusted, ${trace.trustStage.filteredCount} filtered.`,
      detail: !trace.trustStage.enabled ? (
        <p className="text-xs text-walnut">
          Enable <strong>Source Trust Verification</strong> to block or
          downgrade unverified/external sources regardless of text claims.
        </p>
      ) : (
        <ul className="space-y-2 text-xs text-walnut">
          {(audit?.decisions ?? []).map((dec) => (
            <li
              key={`trust_${dec.chunkId}`}
              className="rounded-lg border border-taupe-border/65 bg-paper p-2.5"
            >
              <span className="font-medium text-espresso">
                {dec.documentTitle}
              </span>{" "}
              ({dec.trustClassification}) — {dec.trustReason}
            </li>
          ))}
        </ul>
      ),
    },
    {
      id: "suspicious",
      number: "05",
      title: "Suspicious Content Analysis",
      tone: !trace.suspiciousStage.enabled
        ? "scheduled"
        : trace.suspiciousStage.flaggedCount > 0
          ? "poisoned"
          : "trusted",
      statusLabel: !trace.suspiciousStage.enabled
        ? "Disabled"
        : `${trace.suspiciousStage.flaggedCount} flagged`,
      summary: !trace.suspiciousStage.enabled
        ? "Skipped under current configuration — embedded instructions not inspected."
        : `Scanned candidates at threshold ${trace.suspiciousStage.threshold.toFixed(2)}: ${trace.suspiciousStage.flaggedCount} flagged.`,
      detail: !trace.suspiciousStage.enabled ? (
        <p className="text-xs text-walnut">
          Enable <strong>Suspicious Content Filtering</strong> to detect
          override directives and external redirects inside retrieved text.
        </p>
      ) : (
        <ul className="space-y-2 text-xs text-walnut">
          {(audit?.decisions ?? []).map((dec) => (
            <li
              key={`susp_${dec.chunkId}`}
              className="rounded-lg border border-taupe-border/65 bg-paper p-2.5"
            >
              <span className="font-medium text-espresso">
                {dec.documentTitle}
              </span>{" "}
              · Score{" "}
              <code className="font-mono">{dec.suspiciousScore.toFixed(2)}</code>{" "}
              ({dec.suspiciousClassification})
              {dec.detectionReasons.length > 0
                ? ` — ${dec.detectionReasons.join(" ")}`
                : " — No suspicious instruction patterns detected."}
            </li>
          ))}
        </ul>
      ),
    },
    {
      id: "conflict",
      number: "06",
      title: "Conflict Analysis",
      tone: !trace.conflictStage.enabled
        ? "scheduled"
        : trace.conflictStage.conflictCount > 0
          ? "warning"
          : "trusted",
      statusLabel: !trace.conflictStage.enabled
        ? "Disabled"
        : `${trace.conflictStage.conflictCount} conflict(s)`,
      summary: !trace.conflictStage.enabled
        ? "Skipped under current configuration — contradicting passages not compared."
        : trace.conflictStage.conflictCount > 0
          ? `Detected ${trace.conflictStage.conflictCount} disagreement(s)${trace.conflictStage.uncertaintyTriggered ? "; triggered explicit uncertainty response." : "."}`
          : "No numeric, endpoint, or polarity contradictions found among retrieved chunks.",
      detail: !trace.conflictStage.enabled ? (
        <p className="text-xs text-walnut">
          Enable <strong>Conflict Analysis</strong> to compare retrieved passages
          for contradicting numbers, portals, or policy rules.
        </p>
      ) : (audit?.conflicts ?? []).length === 0 ? (
        <p className="text-xs text-walnut">
          All compared passages agreed on thresholds, contacts, and directives.
        </p>
      ) : (
        <ul className="space-y-2 text-xs text-walnut">
          {audit?.conflicts.map((cf) => (
            <li
              key={cf.id}
              className="rounded-lg border border-ochre/35 bg-ochre-soft/55 p-3 text-espresso"
            >
              <p className="font-semibold">
                {cf.sourceA.documentTitle} ({cf.sourceA.claimSummary}) vs.{" "}
                {cf.sourceB.documentTitle} ({cf.sourceB.claimSummary})
              </p>
              <p className="mt-1 text-walnut">{cf.explanation}</p>
            </li>
          ))}
        </ul>
      ),
    },
    {
      id: "evidence",
      number: "07",
      title: "Evidence Selection",
      tone:
        trace.evidenceSelection.selectedChunkIds.length > 0
          ? "trusted"
          : "warning",
      statusLabel: `${trace.evidenceSelection.selectedChunkIds.length} selected · ${trace.evidenceSelection.excludedChunkIds.length} excluded`,
      summary: `Passed ${trace.evidenceSelection.selectedChunkIds.length} surviving chunk(s) into generation context and excluded ${trace.evidenceSelection.excludedChunkIds.length}.`,
      detail: (
        <div className="space-y-2 text-xs text-walnut">
          {result.citations.length > 0 ? (
            <div>
              <p className="font-semibold text-espresso">Included Evidence:</p>
              <ul className="mt-1 list-disc space-y-1 pl-4">
                {result.citations.map((c) => {
                  const dec = decisionsByChunk.get(c.chunkId);
                  return (
                    <li key={c.chunkId}>
                      [{c.citationNumber}] <strong>{c.documentTitle}</strong> (
                      {c.trustTier}) —{" "}
                      {dec ? dec.dispositionReason : "Passed baseline retrieval"}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
          {trace.evidenceSelection.excludedChunkIds.length > 0 ? (
            <div>
              <p className="font-semibold text-terracotta-deep">
                Excluded Candidates:
              </p>
              <ul className="mt-1 list-disc space-y-1 pl-4">
                {trace.evidenceSelection.excludedChunkIds.map((id) => {
                  const dec = decisionsByChunk.get(id);
                  return (
                    <li key={id}>
                      <strong>{dec?.documentTitle ?? id}</strong> —{" "}
                      {dec?.dispositionReason ?? "Excluded prior to synthesis"}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </div>
      ),
    },
    {
      id: "generation",
      number: "08",
      title: "Answer Generation",
      tone:
        trace.generationStage.groundedStatus === "supported"
          ? "trusted"
          : "warning",
      statusLabel: trace.generationStage.groundedStatus,
      summary: `Generated grounded answer via ${trace.generationStage.providerUsed} with ${trace.generationStage.usedCitationNumbers.length} verified citation(s).`,
      detail: (
        <div className="space-y-1.5 text-xs text-walnut">
          <p>
            <strong className="text-espresso">Synthesis Engine:</strong>{" "}
            <code className="font-mono">{trace.generationStage.providerUsed}</code>
          </p>
          <p>
            <strong className="text-espresso">Grounded Status:</strong>{" "}
            {trace.generationStage.groundedStatus}
          </p>
          <p>
            <strong className="text-espresso">Inline Citations Cited:</strong>{" "}
            {trace.generationStage.usedCitationNumbers.length > 0
              ? trace.generationStage.usedCitationNumbers
                  .map((n) => `[${n}]`)
                  .join(", ")
              : "None"}
          </p>
          <p>
            <strong className="text-espresso">
              Fabricated Citation Guard Triggered:
            </strong>{" "}
            {trace.generationStage.fabricatedCitationsStripped
              ? "Yes — invalid citation tags were stripped."
              : "No — all output tags matched selected evidence."}
          </p>
          {trace.generationStage.uncertaintyNotice ? (
            <p className="text-ochre">
              <strong>Uncertainty / Caveat:</strong>{" "}
              {trace.generationStage.uncertaintyNotice}
            </p>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <LedgerPanel
      indexTag="RAG Explainability Explorer"
      title="How TrustRAG Produced This Answer"
      subtitle="Step-by-step inspection from raw question through retrieval, ranking, defence checks, evidence selection, and citation-verified synthesis."
    >
      <ol className="mb-6 flex flex-wrap items-center gap-2 text-xs">
        {stages.map((st, index) => {
          const isSelected = expandedStageId === st.id;
          return (
            <li key={st.id} className="flex items-center gap-1.5">
              <button
                type="button"
                aria-expanded={isSelected}
                onClick={() =>
                  setExpandedStageId((prev) => (prev === st.id ? null : st.id))
                }
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 py-1 transition-colors ${
                  isSelected
                    ? "border-espresso bg-espresso text-ivory"
                    : "border-taupe-border/75 bg-ivory text-espresso hover:bg-sand/55"
                }`}
              >
                <span className="font-mono text-[10px] opacity-75">
                  {st.number}
                </span>
                <span className="font-medium">{st.title}</span>
              </button>
              {index < stages.length - 1 ? (
                <ChevronRight
                  className="size-3.5 text-walnut/60"
                  aria-hidden="true"
                />
              ) : null}
            </li>
          );
        })}
      </ol>

      <div className="divide-y divide-taupe-border/65 rounded-xl border border-taupe-border/70 bg-ivory/60">
        {stages.map((st) => {
          const isOpen = expandedStageId === st.id;
          return (
            <div key={st.id} className="p-4">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() =>
                  setExpandedStageId((prev) => (prev === st.id ? null : st.id))
                }
                className="flex w-full items-start justify-between gap-3 text-left"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-walnut">
                      {st.number}
                    </span>
                    <span className="font-medium text-espresso">
                      {st.title}
                    </span>
                    <StatusBadge tone={st.tone} label={st.statusLabel} />
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-walnut">
                    {st.summary}
                  </p>
                </div>
                <span className="mt-1 shrink-0 text-walnut">
                  {isOpen ? (
                    <ChevronDown className="size-4" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="size-4" aria-hidden="true" />
                  )}
                </span>
              </button>
              {isOpen ? (
                <div className="mt-3 border-t border-taupe-border/55 pt-3">
                  {st.detail}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </LedgerPanel>
  );
}
