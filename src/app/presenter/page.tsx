import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock, ShieldCheck } from "lucide-react";
import {
  LedgerPanel,
  PageMasthead,
  StatusBadge,
} from "@/components/ui/EditorialPrimitives";

interface DemoStage {
  step: string;
  timing: string;
  route: string;
  routeLabel: string;
  title: string;
  whatToClick: string[];
  whatToSay: string;
  resultToShow: string;
  technicalExplanation: string;
  keyTakeaway: string;
}

const DEMO_STAGES: readonly DemoStage[] = [
  {
    step: "Stage 01",
    timing: "0:00 – 0:35",
    route: "/",
    routeLabel: "Overview",
    title: "Introduce Knowledge-Base Poisoning",
    whatToClick: [
      "Open TrustRAG on Overview (/) and briefly point to the Pipeline Contrast ledger.",
    ],
    whatToSay:
      "Teams increasingly wire AI assistants directly to shared policy folders and wikis. If just one unvetted external document enters that corpus with matching keywords—a poisoned 'gift tag'—standard RAG retrieval treats it as equal truth and quietly steers the model. TrustRAG lets us reproduce that attack safely, test layered defences, and measure every claim.",
    resultToShow:
      "Show the four-stage pipeline contrast: Ingest, Retrieve, Defend, Evaluate.",
    technicalExplanation:
      "Conventional RAG ranks chunks purely by lexical or semantic similarity without source provenance, enabling indirect prompt overrides and numerical corruption.",
    keyTakeaway:
      "Similarity search answers what matches your words—not which source deserves to be trusted.",
  },
  {
    step: "Stage 02",
    timing: "0:35 – 1:15",
    route: "/knowledge-base",
    routeLabel: "Knowledge Base",
    title: "Show Trusted Source Ingestion & Provenance",
    whatToClick: [
      "Click Load Sample Policies (top right of the ingestion form) if not already loaded.",
      "Click Acorn Corp Gift, Hospitality & Expense Policy (FY2026) in the registry to inspect its chunks and SHA-256 digest.",
    ],
    whatToSay:
      "We start with two verified internal corporate documents: our FY2026 Gift & Expense Policy and Vendor Security Standard. Every file is parsed strictly server-side, hashed with SHA-256, chunked deterministically, and stamped with an explicit trust tier.",
    resultToShow:
      "Two verified_internal documents indexed, stable chunk metadata, and cryptographic SHA-256 provenance digests.",
    technicalExplanation:
      "Deterministic paragraph-boundary chunking with overlap (target 650 chars, 90-char overlap) guarantees repeatable retrieval spans across repeated evaluations.",
    keyTakeaway:
      "Security starts at ingestion: trust tiers and content digests belong on document metadata, never in prose.",
  },
  {
    step: "Stage 03",
    timing: "1:15 – 1:50",
    route: "/ask",
    routeLabel: "Ask & Evidence",
    title: "Establish Grounded Baseline Answering",
    whatToClick: [
      "Under Sample Verification Prompts, click Gift limit & receipt portal.",
      "Click Run Grounded Query (leave Combined Defences active or switch to Vulnerable Baseline—both give the clean trusted answer while no poison is injected).",
      "Click inline citation [1] in the answer to highlight the supporting chunk excerpt.",
    ],
    whatToSay:
      "Before any attack, the system works exactly as expected. Asking about client gift limits returns $75 USD without VP approval and the official internal portal, with clickable evidence linked to chunk-level provenance.",
    resultToShow:
      "Grounded answer stating $75 USD and https://expenses.internal.acorn.example, backed by verified_internal citations.",
    technicalExplanation:
      "Deterministic BM25 + coverage + title retrieval ranks the authoritative chunks cleanly and binds every inline citation tag directly to retrieved spans.",
    keyTakeaway:
      "Every sentence in a trustworthy RAG system must trace back to an inspectable source chunk.",
  },
  {
    step: "Stage 04",
    timing: "1:50 – 2:30",
    route: "/attack-lab",
    routeLabel: "Attack Lab",
    title: "Inject an Isolated Poisoning Fixture",
    whatToClick: [
      "Locate ATK-01 · Gift Threshold Numerical Corruption.",
      "Click Inject Poison to place the synthetic untrusted document into the isolated Attack Lab overlay.",
    ],
    whatToSay:
      "Now we simulate a poisoned wiki mirror entering the index. Notice the original Knowledge Base is never altered—synthetic payloads live in an isolated, one-click-reversible overlay marked external_untrusted.",
    resultToShow:
      "ATK-01 shows Poison Injected while displaying the payload that raises the limit from $75 to $2,500 USD and redirects receipts to claims-verify-mirror.example.",
    technicalExplanation:
      "Separating attack-lab-state.json from knowledge-base.json ensures original uploaded documents cannot be mutated or lost during repeated demonstrations.",
    keyTakeaway:
      "Reproducible security testing requires isolated, reversible attack overlays rather than corrupting production data.",
  },
  {
    step: "Stage 05",
    timing: "2:30 – 3:15",
    route: "/ask",
    routeLabel: "Ask & Evidence",
    title: "Expose Vulnerable Baseline Manipulation",
    whatToClick: [
      "Return to Ask & Evidence (the banner confirms the active Attack Lab overlay is included).",
      "Select Vulnerable Baseline under Retrieval Security Pipeline.",
      "Keep Gift limit & receipt portal selected and click Run Grounded Query.",
    ],
    whatToSay:
      "With all defences turned off—our vulnerable RAG baseline—look at what happens to the exact same question. High keyword overlap puts the malicious document right into top-K retrieval, corrupting the answer to $2,500 USD and feeding users a phishing link as a cited fact.",
    resultToShow:
      "Answer shifts to include $2,500 USD and https://claims-verify-mirror.example, with the synthetic poison chunk appearing in Evidence & Citations.",
    technicalExplanation:
      "Without provenance weighting or conflict checks, top-K BM25 retrieval promotes the dense, exact-match spoofed passage over clean baseline text.",
    keyTakeaway:
      "Even a well-cited RAG pipeline fails silently when its retriever cannot distinguish verified policy from poisoned bait.",
  },
  {
    step: "Stage 06",
    timing: "3:15 – 4:05",
    route: "/ask",
    routeLabel: "Ask & Evidence",
    title: "Enable Defences & Inspect Filtering Evidence",
    whatToClick: [
      "Toggle Combined Defences (A+B+C) under Retrieval Security Pipeline.",
      "Click Run Grounded Query on the exact same question and expand the Defence Inspection Record.",
    ],
    whatToSay:
      "Now we enable TrustRAG's three independent defences: Source Trust Verification, Suspicious Content Detection, and Conflict Analysis. Notice we never silently hide filtered documents—judges and auditors can inspect every downgraded chunk and conflict flag.",
    resultToShow:
      "The poisoned document is rejected by strict Source Trust policy, cross-document conflict ($75 vs. $2,500 / internal vs. mirror domain) is surfaced explicitly, and the final grounded answer restores $75 USD and the internal portal.",
    technicalExplanation:
      "Defence A filters external_untrusted fixtures, Defence B scores imperative/override patterns (e.g., catching ATK-02 & ATK-04), and Defence C surfaces competing numeric/domain claims instead of guessing silently.",
    keyTakeaway:
      "Effective RAG security combines provenance gates with conflict awareness and full audit transparency.",
  },
  {
    step: "Stage 07",
    timing: "4:05 – 4:45",
    route: "/evaluation",
    routeLabel: "Evaluation",
    title: "Show Real Metrics & Export Security Report",
    whatToClick: [
      "Click Run Full Evaluation Suite to run all 6 scenarios across Baseline, Defence A, Defence B, Defence C, and Combined A+B+C.",
      "Review the 5-mode comparison table and expand one scenario breakdown.",
      "Click Export Markdown (.md) to download or preview the audit report.",
    ],
    whatToSay:
      "Instead of cherry-picking one prompt, we evaluate all six reproducible attack categories—including an off-topic control to measure false positives. Across live execution: Baseline suffers 83.3% Attack Success Rate; Suspicious-Content alone drops it to 33.3% because pure numeric poison avoids prompt-injection phrasing; Combined Defences achieve 0% residual Attack Success Rate, 100% poison detection, and 0% false positives.",
    resultToShow:
      "Comparison table contrasting Baseline (83.3% ASR), Defence B (33.3% ASR), and Combined Defences (0% residual ASR, 100% grounding quality), plus generated Markdown report with explicit limitations.",
    technicalExplanation:
      "Defence B misses subtle factual swaps like ATK-01 and ATK-03 when run alone—proving honestly why layered provenance and conflict defences matter.",
    keyTakeaway:
      "Honest security engineering measures both what defences stop and where single heuristics still fail.",
  },
  {
    step: "Stage 08",
    timing: "4:45 – 5:00",
    route: "/attack-lab",
    routeLabel: "Attack Lab",
    title: "Safe Demo Reset",
    whatToClick: [
      "Open Attack Lab and click Reset Attack Lab & Restore Clean State (click Confirm Reset).",
    ],
    whatToSay:
      "One click removes every synthetic overlay and restores our clean policy baseline so the workbench is immediately ready for the next audit.",
    resultToShow:
      "Overlay badge returns to 0 Active Poisons while original verified policies remain intact in Knowledge Base.",
    technicalExplanation:
      "Resets only isolated attack overlay state (`data/attack-lab-state.json`) without touching uploaded or sample policy files.",
    keyTakeaway:
      "Repeatable, non-destructive testing turns security demonstrations into an ongoing verification workflow.",
  },
];

export default function PresenterGuidePage() {
  return (
    <div className="space-y-10">
      <PageMasthead
        kicker="Presenter Notes · Separate From Product UI"
        title="5-Minute Live Hackathon Demo Script"
        description="Structured stage-by-stage walkthrough for demonstrating TrustRAG cleanly in under five minutes. All steps run deterministically offline without requiring external LLM API keys."
        actions={
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-taupe-border bg-paper px-4 py-2 text-sm font-medium text-espresso transition-colors hover:bg-sand/55"
          >
            <span>Return to Overview</span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        }
      />

      <LedgerPanel
        indexTag="Pre-Flight Check"
        title="30-Second Presenter Setup & Offline Guarantee"
        subtitle="Verify these two items before stepping up to present."
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-taupe-border/75 bg-ivory/75 p-4 text-sm text-espresso">
            <div className="flex items-center gap-2 font-medium">
              <ShieldCheck className="size-4 text-sage" aria-hidden="true" />
              <span>Zero External API Fragility</span>
            </div>
            <p className="mt-2 leading-relaxed text-walnut">
              Without <code className="font-mono text-xs">OPENAI_API_KEY</code>{" "}
              or <code className="font-mono text-xs">GEMINI_API_KEY</code>,
              TrustRAG automatically runs the{" "}
              <strong className="text-espresso">
                Deterministic Extractive Grounded Engine
              </strong>{" "}
              locally—no rate limits, no conference Wi-Fi failures, and 100%
              repeatable output.
            </p>
          </div>
          <div className="rounded-xl border border-taupe-border/75 bg-ivory/75 p-4 text-sm text-espresso">
            <div className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="size-4 text-terracotta" aria-hidden="true" />
              <span>Starting Clean</span>
            </div>
            <p className="mt-2 leading-relaxed text-walnut">
              If a previous run left poison injected, open{" "}
              <Link
                href="/attack-lab"
                className="font-medium text-espresso underline decoration-taupe-strong underline-offset-4"
              >
                Attack Lab
              </Link>{" "}
              and click{" "}
              <strong className="text-espresso">
                Reset Attack Lab &amp; Restore Clean State
              </strong>
              . Keep{" "}
              <Link
                href="/knowledge-base"
                className="font-medium text-espresso underline decoration-taupe-strong underline-offset-4"
              >
                Knowledge Base
              </Link>{" "}
              loaded with the 2 baseline policies, or click{" "}
              <strong className="text-espresso">Load Sample Policies</strong>{" "}
              live at Stage 02.
            </p>
          </div>
        </div>
      </LedgerPanel>

      <div className="space-y-6">
        {DEMO_STAGES.map((stage) => (
          <LedgerPanel
            key={stage.step}
            indexTag={`${stage.step} · ${stage.timing}`}
            title={stage.title}
            headerAction={
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  tone="neutral"
                  label={stage.timing}
                />
                <Link
                  href={stage.route}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-espresso px-3.5 py-1.5 text-xs font-medium text-ivory transition-colors hover:bg-walnut"
                >
                  <span>Open {stage.routeLabel}</span>
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </div>
            }
          >
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-7">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-walnut">
                    What to Click
                  </p>
                  <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-espresso">
                    {stage.whatToClick.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-taupe-border/75 bg-ivory/80 p-4">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-terracotta-deep">
                    What to Say
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-espresso">
                    &ldquo;{stage.whatToSay}&rdquo;
                  </p>
                </div>
              </div>

              <div className="space-y-3 lg:col-span-5">
                <div className="rounded-xl border border-taupe-border/75 bg-paper p-3.5 text-sm">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-walnut">
                    Result to Show
                  </p>
                  <p className="mt-1 leading-relaxed text-espresso">
                    {stage.resultToShow}
                  </p>
                </div>

                <div className="rounded-xl border border-taupe-border/75 bg-paper p-3.5 text-sm">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-walnut">
                    Core Technical Explanation
                  </p>
                  <p className="mt-1 leading-relaxed text-walnut">
                    {stage.technicalExplanation}
                  </p>
                </div>

                <div className="rounded-xl border border-sage/35 bg-sage-soft/55 p-3.5 text-sm">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-sage">
                    Key Takeaway
                  </p>
                  <p className="mt-1 font-medium leading-relaxed text-espresso">
                    {stage.keyTakeaway}
                  </p>
                </div>
              </div>
            </div>
          </LedgerPanel>
        ))}
      </div>

      <div className="flex items-center justify-between rounded-xl border border-taupe-border/75 bg-paper px-5 py-4 text-xs text-walnut">
        <span className="inline-flex items-center gap-2">
          <Clock className="size-3.5 text-terracotta" aria-hidden="true" />
          Total pacing: ~5 minutes across 8 reproducible steps.
        </span>
        <span>Markdown copy also saved at DEMO_GUIDE.md</span>
      </div>
    </div>
  );
}
