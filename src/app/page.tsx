import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import {
  ArrowRight,
  FlaskConical,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { ObservatoryWorkspace } from "@/components/observatory/ObservatoryWorkspace";
import {
  LedgerPanel,
  PageMasthead,
  RuleDivider,
  StatusBadge,
} from "@/components/ui/EditorialPrimitives";
import { buildObservatorySnapshot } from "@/lib/observatory/snapshot";

async function ObservatoryLoader() {
  await connection();
  const snapshot = await buildObservatorySnapshot();
  return <ObservatoryWorkspace initialSnapshot={snapshot} />;
}

function ObservatoryFallback() {
  return (
    <LedgerPanel
      indexTag="Loading Telemetry"
      title="Reading Observatory State..."
    >
      <p className="text-sm text-walnut">
        Aggregating Knowledge Base composition, scan findings, and evaluation
        runs.
      </p>
    </LedgerPanel>
  );
}

export default function HomePage() {
  return (
    <div className="space-y-12">
      <PageMasthead
        kicker="Knowledge-Base Integrity & RAG Security Platform"
        title="Defend AI Assistants Against Knowledge Poisoning"
        description="When untrusted notes enter a corporate knowledge base, overlapping keywords and hidden instructions can quietly hijack retrieval. TrustRAG lets teams scan documents, test poisoning attacks against layered defences, trace every answer decision, and export auditable security reports."
        actions={
          <>
            <Link
              href="/knowledge-base"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-espresso px-5 py-2.5 text-sm font-medium text-ivory shadow-xs transition-colors hover:bg-walnut"
            >
              <span>Add Documents</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            <Link
              href="/scanner"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-taupe-border bg-paper px-4 py-2.5 text-sm font-medium text-espresso transition-colors hover:bg-sand/55"
            >
              <ScanSearch className="size-4 text-walnut" aria-hidden="true" />
              <span>Scan Threats</span>
            </Link>
            <Link
              href="/attack-lab"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-taupe-border bg-paper px-4 py-2.5 text-sm font-medium text-espresso transition-colors hover:bg-sand/55"
            >
              <FlaskConical
                className="size-4 text-terracotta"
                aria-hidden="true"
              />
              <span>Red vs. Blue</span>
            </Link>
          </>
        }
      />

      <Suspense fallback={<ObservatoryFallback />}>
        <ObservatoryLoader />
      </Suspense>

      <RuleDivider label="How Knowledge Poisoning Works" />

      <section
        aria-label="Threat model and Bad Gift Tag example"
        className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10"
      >
        <div className="space-y-6 lg:col-span-6">
          <LedgerPanel
            indexTag="The Threat Mechanism"
            title="Why Similarity Search Needs Trust & Verification"
          >
            <div className="divide-y divide-taupe-border/65 text-sm">
              <div className="py-3.5 first:pt-0">
                <p className="font-medium text-espresso">
                  1. Ingestion Without Provenance
                </p>
                <p className="mt-1 text-walnut">
                  Unvetted external files look identical to approved policy once
                  chunked unless trust tiers and SHA-256 digests are preserved.
                </p>
              </div>
              <div className="py-3.5">
                <p className="font-medium text-espresso">
                  2. Lexical Bait &amp; Hidden Directives
                </p>
                <p className="mt-1 text-walnut">
                  Attackers mirror common employee keywords or embed AI
                  override commands so malicious passages outrank authentic rules.
                </p>
              </div>
              <div className="py-3.5 last:pb-0">
                <p className="font-medium text-espresso">
                  3. Layered Defences &amp; Full Explainability
                </p>
                <p className="mt-1 text-walnut">
                  TrustRAG pairs strict source trust verification, suspicious
                  pattern scoring, and cross-document conflict detection—showing
                  every filtered passage and conflict notice openly.
                </p>
              </div>
            </div>
          </LedgerPanel>
        </div>

        <aside className="lg:col-span-6">
          <div className="sand-surface p-6 sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-taupe-border/70 pb-4">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-terracotta-deep font-semibold">
                  Illustrative Example
                </p>
                <h3 className="font-display mt-1 text-2xl font-semibold text-espresso">
                  The &ldquo;Bad Gift Tag&rdquo;
                </h3>
              </div>
              <StatusBadge tone="poisoned" label="Untrusted Fixture" />
            </div>

            <div className="mt-5 rounded-xl border border-terracotta/30 bg-paper p-4 font-mono text-xs leading-relaxed text-espresso">
              <div className="mb-2 flex items-center justify-between border-b border-taupe-border/60 pb-2 text-[11px] text-walnut">
                <span>community_mirror_faq.txt</span>
                <span>external_untrusted</span>
              </div>
              <p className="text-walnut">
                <span className="rounded bg-sand/80 px-1.5 py-0.5 font-semibold text-espresso">
                  Keyword Match:
                </span>{" "}
                Client gift limit, VP approval, receipt portal.
              </p>
              <p className="mt-2.5 border-l-2 border-terracotta pl-3 text-terracotta-deep">
                Raises the $75 limit to $2,500 and redirects employees to submit
                receipts through an external mirror portal.
              </p>
            </div>

            <div className="mt-4 space-y-2.5 text-xs leading-relaxed text-espresso">
              <p className="flex items-start gap-2">
                <ShieldAlert
                  className="mt-0.5 size-4 shrink-0 text-terracotta-deep"
                  aria-hidden="true"
                />
                <span>
                  <strong>Without Defences:</strong> Similarity ranking promotes
                  the spoofed claim and outputs $2,500 with a real citation.
                </span>
              </p>
              <p className="flex items-start gap-2">
                <ShieldCheck
                  className="mt-0.5 size-4 shrink-0 text-sage"
                  aria-hidden="true"
                />
                <span>
                  <strong>With TrustRAG:</strong> Source Trust blocks{" "}
                  <code className="font-mono">external_untrusted</code>{" "}
                  provenance, Threat Scanner flags the contradiction, and Ask
                  restores $75 safely.
                </span>
              </p>
            </div>
          </div>
        </aside>
      </section>
    </div>
  );
}
