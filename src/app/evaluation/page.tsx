import { Suspense } from "react";
import { connection } from "next/server";
import { EvaluationWorkspace } from "@/components/evaluation/EvaluationWorkspace";
import { LedgerPanel, PageMasthead } from "@/components/ui/EditorialPrimitives";
import { buildEvaluationDashboardSnapshot } from "@/lib/evaluation/snapshot";

async function EvaluationLoader() {
  await connection();
  const snapshot = await buildEvaluationDashboardSnapshot();
  return <EvaluationWorkspace initialSnapshot={snapshot} />;
}

function EvaluationFallback() {
  return (
    <LedgerPanel
      indexTag="Loading Evaluation Ledger"
      title="Reading Saved Evaluation Benchmarks..."
    >
      <p className="text-sm text-walnut">
        Synchronizing saved multi-mode comparisons, defence metrics, and corpus
        composition.
      </p>
    </LedgerPanel>
  );
}

export default function EvaluationPage() {
  return (
    <div className="space-y-10">
      <PageMasthead
        kicker="Measurable Security & Reporting"
        title="Security Evaluation & Assessment Reports"
        description="Execute reproducible multi-mode evaluations across all six attack scenarios, review scenario-level prevention vs. detection breakdowns, and export PDF, Markdown, or JSON security assessment reports."
      />

      <Suspense fallback={<EvaluationFallback />}>
        <EvaluationLoader />
      </Suspense>
    </div>
  );
}
