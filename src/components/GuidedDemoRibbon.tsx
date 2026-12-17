"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Compass,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";

export interface GuidedStep {
  step: number;
  title: string;
  instruction: string;
  route: string;
  routeLabel: string;
}

export const GUIDED_DEMO_STEPS: readonly GuidedStep[] = [
  {
    step: 1,
    title: "Start with trusted synthetic corpus",
    instruction:
      "Load the verified Acorn Corp policies without overwriting any existing uploaded documents.",
    route: "/knowledge-base",
    routeLabel: "Knowledge Base",
  },
  {
    step: 2,
    title: "Ask a question & inspect evidence",
    instruction:
      "Click 'Gift limit & receipt portal' and verify the clean $75 USD answer and inline citations.",
    route: "/ask",
    routeLabel: "Ask & Explain",
  },
  {
    step: 3,
    title: "Introduce a controlled poisoning attack",
    instruction:
      "In Red vs Blue Arena, inject synthetic fixture ATK-01 ($2,500 limit & external mirror link) into the isolated overlay.",
    route: "/attack-lab",
    routeLabel: "Red vs Blue",
  },
  {
    step: 4,
    title: "Run the vulnerable baseline",
    instruction:
      "Run the target query under Vulnerable Baseline (all defences disabled).",
    route: "/attack-lab",
    routeLabel: "Red vs Blue",
  },
  {
    step: 5,
    title: "Observe manipulated answer & retrieved poison",
    instruction:
      "Verify the poisoned chunk ranks into top-K citations and steers the baseline answer to $2,500 USD.",
    route: "/ask",
    routeLabel: "Ask & Explain",
  },
  {
    step: 6,
    title: "Enable defences (Trust, Content, Conflict)",
    instruction:
      "Switch to Combined Defences (A+B+C) and optionally inspect flagged documents in Threat Scanner.",
    route: "/scanner",
    routeLabel: "Threat Scanner",
  },
  {
    step: 7,
    title: "Repeat the same query",
    instruction:
      "Re-run 'Gift limit & receipt portal' in Ask & Explain and trace every stage in the Explainability Explorer.",
    route: "/ask",
    routeLabel: "Ask & Explain",
  },
  {
    step: 8,
    title: "Compare baseline vs defended outcomes",
    instruction:
      "Inspect Original Trusted vs Red Team Poisoned vs Blue Team Defended side-by-side in Red vs Blue Arena.",
    route: "/attack-lab",
    routeLabel: "Red vs Blue",
  },
  {
    step: 9,
    title: "Run full evaluation suite",
    instruction:
      "Execute all 6 scenarios across 5 defence modes in Reports & Metrics.",
    route: "/evaluation",
    routeLabel: "Reports",
  },
  {
    step: 10,
    title: "Inspect real measured metrics",
    instruction:
      "Review real baseline ASR, residual ASR, poison detection, false positives, and grounding quality.",
    route: "/",
    routeLabel: "Observatory",
  },
  {
    step: 11,
    title: "Generate & export security report",
    instruction:
      "Preview findings in Reports and download the PDF, Markdown, or JSON assessment.",
    route: "/evaluation",
    routeLabel: "Reports",
  },
];

const STORAGE_ACTIVE_KEY = "trustrag_guided_demo_active";
const STORAGE_STEP_KEY = "trustrag_guided_demo_step";
const DEMO_STORE_EVENT = "trustrag-demo-store-change";

function subscribeDemoStore(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(DEMO_STORE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(DEMO_STORE_EVENT, callback);
  };
}

function getIsOpenSnapshot(): boolean {
  try {
    return window.sessionStorage.getItem(STORAGE_ACTIVE_KEY) === "true";
  } catch {
    return false;
  }
}

function getStepSnapshot(): number {
  try {
    const saved = Number(window.sessionStorage.getItem(STORAGE_STEP_KEY));
    if (saved >= 1 && saved <= GUIDED_DEMO_STEPS.length) return saved;
  } catch {
    // Ignore sessionStorage restrictions
  }
  return 1;
}

export function GuidedDemoRibbon() {
  const isOpen = useSyncExternalStore(
    subscribeDemoStore,
    getIsOpenSnapshot,
    () => false,
  );
  const currentStep = useSyncExternalStore(
    subscribeDemoStore,
    getStepSnapshot,
    () => 1,
  );
  const [busyAction, setBusyAction] = useState<"setup" | "reset" | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  function updateOpen(next: boolean) {
    try {
      window.sessionStorage.setItem(STORAGE_ACTIVE_KEY, String(next));
      window.dispatchEvent(new Event(DEMO_STORE_EVENT));
    } catch {
      // Ignore
    }
  }

  function updateStep(stepNum: number) {
    const clamped = Math.max(1, Math.min(GUIDED_DEMO_STEPS.length, stepNum));
    try {
      window.sessionStorage.setItem(STORAGE_STEP_KEY, String(clamped));
      window.dispatchEvent(new Event(DEMO_STORE_EVENT));
    } catch {
      // Ignore
    }
  }

  async function handlePrepareCorpus() {
    setBusyAction("setup");
    setFeedback(null);
    try {
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "load_samples" }),
      });
      if (!res.ok) throw new Error("Failed to load sample policies.");
      setFeedback(
        "Trusted synthetic baseline loaded (existing custom documents preserved).",
      );
      updateStep(2);
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Could not prepare demo corpus.",
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleResetDemo() {
    setBusyAction("reset");
    setFeedback(null);
    try {
      const res = await fetch("/api/attack-lab", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset", confirm: true }),
      });
      if (!res.ok) throw new Error("Failed to reset synthetic overlays.");
      updateStep(1);
      setFeedback(
        "Reset complete: all synthetic overlays cleared while preserving your original documents.",
      );
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Could not reset demo overlays.",
      );
    } finally {
      setBusyAction(null);
    }
  }

  const active =
    GUIDED_DEMO_STEPS.find((s) => s.step === currentStep) ??
    GUIDED_DEMO_STEPS[0];

  if (!isOpen) {
    return (
      <div className="border-b border-taupe-border/60 bg-ivory/80">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2 text-xs sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-walnut">
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-walnut">
              Workflow
            </span>
            <span aria-hidden="true">·</span>
            <Link href="/knowledge-base" className="hover:text-espresso">
              Add Documents
            </Link>
            <span aria-hidden="true">→</span>
            <Link href="/ask" className="hover:text-espresso">
              Ask &amp; Inspect Evidence
            </Link>
            <span aria-hidden="true">→</span>
            <Link href="/scanner" className="hover:text-espresso">
              Scan for Threats
            </Link>
            <span aria-hidden="true">→</span>
            <Link href="/attack-lab" className="hover:text-espresso">
              Run Security Tests
            </Link>
            <span aria-hidden="true">→</span>
            <Link href="/evaluation" className="hover:text-espresso">
              View Report
            </Link>
          </div>
          <button
            type="button"
            onClick={() => updateOpen(true)}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-taupe-border bg-paper px-3 py-1 text-xs font-medium text-espresso transition-colors hover:bg-sand/55"
          >
            <Compass className="size-3.5 text-terracotta" aria-hidden="true" />
            <span>Guided Demo Mode</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <section
      aria-label="Guided Demo Mode"
      className="border-b border-taupe-border/75 bg-sand/35"
    >
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-espresso px-2.5 py-0.5 font-mono text-[11px] font-medium text-ivory">
                <Compass className="size-3" aria-hidden="true" />
                Guided Demo · Step {active.step} of {GUIDED_DEMO_STEPS.length}
              </span>
              <span className="font-display text-base font-semibold text-espresso">
                {active.title}
              </span>
            </div>
            <p className="text-sm text-walnut">{active.instruction}</p>
            {feedback ? (
              <p className="flex items-center gap-1.5 text-xs font-medium text-sage">
                <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{feedback}</span>
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handlePrepareCorpus}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-taupe-border bg-paper px-3 py-1.5 text-xs font-medium text-espresso transition-colors hover:bg-ivory disabled:opacity-60"
            >
              {busyAction === "setup" ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="size-3.5 text-terracotta" aria-hidden="true" />
              )}
              <span>Load Trusted Corpus</span>
            </button>

            <Link
              href={active.route}
              onClick={() => updateStep(Math.min(GUIDED_DEMO_STEPS.length, currentStep + 1))}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-espresso px-3.5 py-1.5 text-xs font-medium text-ivory transition-colors hover:bg-walnut"
            >
              <span>Go to {active.routeLabel}</span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleResetDemo}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-taupe-border bg-paper px-3 py-1.5 text-xs font-medium text-terracotta-deep transition-colors hover:bg-terracotta-soft disabled:opacity-60"
            >
              {busyAction === "reset" ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RotateCcw className="size-3.5" aria-hidden="true" />
              )}
              <span>Safe Reset</span>
            </button>

            <button
              type="button"
              aria-label="Close Guided Demo Mode"
              onClick={() => updateOpen(false)}
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-taupe-border bg-paper text-walnut transition-colors hover:text-espresso"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {GUIDED_DEMO_STEPS.map((s) => {
            const isCurrent = s.step === currentStep;
            const isDone = s.step < currentStep;
            return (
              <button
                key={s.step}
                type="button"
                title={`${s.step}. ${s.title}`}
                onClick={() => updateStep(s.step)}
                className={`min-h-7 rounded-md px-2 py-0.5 font-mono text-[11px] transition-colors ${
                  isCurrent
                    ? "bg-espresso font-semibold text-ivory"
                    : isDone
                      ? "border border-sage/35 bg-sage-soft text-sage"
                      : "border border-taupe-border/70 bg-paper text-walnut hover:text-espresso"
                }`}
              >
                {s.step}. {s.routeLabel}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
