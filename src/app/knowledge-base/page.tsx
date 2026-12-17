import { Suspense } from "react";
import Link from "next/link";
import { ScanSearch } from "lucide-react";
import { connection } from "next/server";
import { KnowledgeBaseWorkspace } from "@/components/kb/KnowledgeBaseWorkspace";
import { LedgerPanel, PageMasthead } from "@/components/ui/EditorialPrimitives";
import { listDocuments } from "@/lib/kb/store";

async function KnowledgeBaseLoader() {
  await connection();
  const initialData = await listDocuments();
  return <KnowledgeBaseWorkspace initialData={initialData} />;
}

function KnowledgeBaseFallback() {
  return (
    <LedgerPanel
      indexTag="Loading Registry"
      title="Reading Knowledge Base..."
    >
      <p className="text-sm text-walnut">
        Loading indexed documents, trust tiers, and chunk metadata.
      </p>
    </LedgerPanel>
  );
}

export default function KnowledgeBasePage() {
  return (
    <div className="space-y-10">
      <PageMasthead
        kicker="Corpus & Provenance"
        title="Knowledge Base"
        description="Upload authoritative PDFs or text policies, assign source trust tiers, and inspect deterministic chunk boundaries and content digests."
        actions={
          <Link
            href="/scanner"
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-taupe-border bg-paper px-4 py-2 text-xs font-medium text-espresso transition-colors hover:bg-sand/55"
          >
            <ScanSearch className="size-3.5 text-walnut" aria-hidden="true" />
            <span>Open Threat Scanner</span>
          </Link>
        }
      />

      <Suspense fallback={<KnowledgeBaseFallback />}>
        <KnowledgeBaseLoader />
      </Suspense>
    </div>
  );
}
