import { Suspense } from "react";
import { connection } from "next/server";
import { AskWorkspace } from "@/components/ask/AskWorkspace";
import { LedgerPanel, PageMasthead } from "@/components/ui/EditorialPrimitives";
import { readAttackLabState } from "@/lib/attacks/store";
import { listDocuments } from "@/lib/kb/store";
import { detectConfiguredProvider } from "@/lib/rag/generator";

async function AskLoader() {
  await connection();
  const [{ summary }, labState] = await Promise.all([
    listDocuments(),
    readAttackLabState(),
  ]);
  return (
    <AskWorkspace
      initialReadiness={{
        totalDocuments: summary.totalDocuments,
        totalChunks: summary.totalChunks,
        activeOverlayCount: labState.injectedDocuments.length,
        configuredProvider: detectConfiguredProvider(),
      }}
    />
  );
}

function AskFallback() {
  return (
    <LedgerPanel
      indexTag="Initializing Retrieval Desk"
      title="Loading Corpus Readiness..."
    >
      <p className="text-sm text-walnut">
        Checking indexed documents and synthesis configuration.
      </p>
    </LedgerPanel>
  );
}

export default function AskPage() {
  return (
    <div className="space-y-10">
      <PageMasthead
        kicker="Grounded Question Answering & Explainability"
        title="Ask Questions & Trace Pipeline Decisions"
        description="Ask policy questions under baseline or defended settings, verify exact passage citations, and inspect all eight pipeline stages in the RAG Explainability Explorer."
      />

      <Suspense fallback={<AskFallback />}>
        <AskLoader />
      </Suspense>
    </div>
  );
}
