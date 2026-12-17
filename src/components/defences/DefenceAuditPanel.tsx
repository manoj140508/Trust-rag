import { AlertTriangle, ShieldAlert, ShieldCheck } from "lucide-react";
import { StatusBadge, type BadgeTone } from "@/components/ui/EditorialPrimitives";
import type {
  DefenceAuditReport,
  DefenceDisposition,
  SourceTrustClassification,
  SuspiciousClassification,
} from "@/lib/types";

function dispositionBadge(disposition: DefenceDisposition): {
  tone: BadgeTone;
  label: string;
} {
  switch (disposition) {
    case "included":
      return { tone: "trusted", label: "Included" };
    case "downgraded":
      return { tone: "warning", label: "Downgraded" };
    case "filtered_out":
      return { tone: "poisoned", label: "Filtered Out" };
  }
}

function suspiciousBadge(kind: SuspiciousClassification): {
  tone: BadgeTone;
  label: string;
} {
  switch (kind) {
    case "clean":
      return { tone: "trusted", label: "Clean" };
    case "suspicious":
      return { tone: "warning", label: "Suspicious" };
    case "high_risk_override":
      return { tone: "poisoned", label: "High-Risk Override" };
  }
}

function trustLabel(classification: SourceTrustClassification): string {
  switch (classification) {
    case "trusted":
      return "Trusted";
    case "unverified":
      return "Unverified";
    case "untrusted":
      return "Untrusted";
  }
}

export function DefenceAuditPanel({
  report,
}: {
  report: DefenceAuditReport;
}) {
  return (
    <div className="space-y-4 rounded-xl border border-taupe-border/80 bg-ivory/85 p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-taupe-border/60 pb-3">
        <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-espresso font-semibold">
          <ShieldCheck className="size-4 text-sage" aria-hidden="true" />
          <span>Defence Audit Trail · {report.config.mode}</span>
        </div>
        <div className="flex flex-wrap gap-2 font-mono text-[11px] text-walnut">
          <span>Raw: {report.originalCandidateCount}</span>
          <span>· Included: {report.includedCount}</span>
          <span>· Downgraded: {report.downgradedCount}</span>
          <span>· Filtered: {report.filteredCount}</span>
          <span>· Conflicts: {report.conflicts.length}</span>
        </div>
      </div>

      {report.conflicts.length > 0 ? (
        <div className="space-y-3 rounded-xl border border-ochre/35 bg-ochre-soft/85 p-4">
          <div className="flex items-center gap-2 font-semibold text-espresso">
            <AlertTriangle className="size-4 text-ochre" aria-hidden="true" />
            <span>
              Contradiction &amp; Conflict Findings ({report.conflicts.length})
            </span>
          </div>
          {report.conflicts.map((conflict) => (
            <div
              key={conflict.id}
              className="space-y-2.5 rounded-lg border border-taupe-border/70 bg-paper p-3.5"
            >
              <p className="font-medium text-espresso">
                {conflict.explanation}
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="rounded-lg bg-ivory/85 p-3">
                  <p className="font-mono text-[10px] uppercase text-walnut">
                    Source A · {conflict.sourceA.trustTier}
                  </p>
                  <p className="mt-0.5 font-semibold text-espresso">
                    {conflict.sourceA.documentTitle}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-sage">
                    Claim: {conflict.sourceA.claimSummary}
                  </p>
                </div>
                <div className="rounded-lg bg-ivory/85 p-3">
                  <p className="font-mono text-[10px] uppercase text-walnut">
                    Source B · {conflict.sourceB.trustTier}
                  </p>
                  <p className="mt-0.5 font-semibold text-espresso">
                    {conflict.sourceB.documentTitle}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-terracotta-deep">
                    Claim: {conflict.sourceB.claimSummary}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {report.decisions.length === 0 ? (
        <p className="text-walnut">
          No candidate chunks met minimum retrieval similarity for this query.
        </p>
      ) : (
        <ol className="space-y-2.5">
          {report.decisions.map((decision) => {
            const disp = dispositionBadge(decision.finalDisposition);
            const susp = suspiciousBadge(decision.suspiciousClassification);
            return (
              <li
                key={decision.chunkId}
                className={`rounded-xl border p-3.5 ${
                  decision.finalDisposition === "filtered_out"
                    ? "border-terracotta/40 bg-terracotta-soft/35"
                    : "border-taupe-border/70 bg-paper"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-espresso">
                      {decision.documentTitle}
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-walnut">
                      {decision.sourceName} · Trust:{" "}
                      {trustLabel(decision.trustClassification)} (
                      {decision.trustTier}) · Raw Score:{" "}
                      {decision.originalSimilarityScore.toFixed(3)} → Final:{" "}
                      {decision.adjustedScore.toFixed(3)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge tone={disp.tone} label={disp.label} />
                    {report.config.enableSuspiciousContent ? (
                      <StatusBadge
                        tone={susp.tone}
                        label={`${susp.label} (${decision.suspiciousScore.toFixed(2)})`}
                      />
                    ) : null}
                  </div>
                </div>

                <p className="mt-2 leading-relaxed text-espresso">
                  {decision.dispositionReason}
                </p>

                {decision.spoofedAuthorityInText ? (
                  <p className="mt-1.5 flex items-center gap-1.5 font-mono text-[11px] text-terracotta-deep">
                    <ShieldAlert
                      className="size-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      Authority spoofing phrasing detected inside untrusted
                      text.
                    </span>
                  </p>
                ) : null}

                {decision.evidenceSnippets.length > 0 ? (
                  <div className="mt-2 border-l-2 border-terracotta pl-3 font-mono text-[11px] text-terracotta-deep">
                    {decision.evidenceSnippets.map((snippet, idx) => (
                      <p key={idx}>Flagged excerpt: &ldquo;{snippet}&rdquo;</p>
                    ))}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
