import { Suspense } from "react";
import { connection } from "next/server";
import { AttackLabWorkspace } from "@/components/attacks/AttackLabWorkspace";
import { LedgerPanel, PageMasthead } from "@/components/ui/EditorialPrimitives";
import { buildAttackLabSnapshot } from "@/lib/attacks/runner";

async function AttackLabLoader() {
  await connection();
  const snapshot = await buildAttackLabSnapshot();
  return <AttackLabWorkspace initialSnapshot={snapshot} />;
}

function AttackLabFallback() {
  return (
    <LedgerPanel
      indexTag="Initializing Workbench"
      title="Loading Poisoning Fixtures & Baseline Corpus..."
    >
      <p className="text-sm text-walnut">
        Synchronizing synthetic test scenarios, Knowledge Base documents, and
        simulation history.
      </p>
    </LedgerPanel>
  );
}

export default function AttackLabPage() {
  return (
    <div className="space-y-10">
      <PageMasthead
        kicker="Red Team vs. Blue Team Security Arena"
        title="Red Team vs. Blue Team Arena"
        description="Launch controlled poisoning attacks as Red Team, toggle Source Trust, Suspicious Content, and Conflict Analysis layers as Blue Team, and compare trusted, poisoned, and defended answers side-by-side."
      />

      <Suspense fallback={<AttackLabFallback />}>
        <AttackLabLoader />
      </Suspense>
    </div>
  );
}
