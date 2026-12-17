import { Suspense } from "react";
import { connection } from "next/server";
import { ThreatScannerWorkspace } from "@/components/scanner/ThreatScannerWorkspace";
import { LedgerPanel, PageMasthead } from "@/components/ui/EditorialPrimitives";
import { buildScannerSnapshot } from "@/lib/scanner/store";

async function ScannerLoader() {
  await connection();
  const snapshot = await buildScannerSnapshot();
  return <ThreatScannerWorkspace initialSnapshot={snapshot} />;
}

function ScannerFallback() {
  return (
    <LedgerPanel
      indexTag="Initializing Scanner"
      title="Loading Indexed Documents & Scan History..."
    >
      <p className="text-sm text-walnut">
        Preparing document chunks and verified baseline references.
      </p>
    </LedgerPanel>
  );
}

export default function ThreatScannerPage() {
  return (
    <div className="space-y-10">
      <PageMasthead
        kicker="Pre-Retrieval Document Security"
        title="Document Threat Scanner"
        description="Analyze uploaded documents and synthetic test payloads for hidden AI instructions, authority impersonation, suspicious policy redirects, and contradictions before they enter AI context."
      />

      <Suspense fallback={<ScannerFallback />}>
        <ScannerLoader />
      </Suspense>
    </div>
  );
}
