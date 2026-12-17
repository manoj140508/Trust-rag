"use client";

import Link from "next/link";
import {
  Fragment,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  AlertCircle,
  ArrowRight,
  BookOpenCheck,
  ChevronDown,
  ChevronUp,
  Database,
  HelpCircle,
  Loader2,
  MessageSquareText,
  Send,
  ShieldCheck,
} from "lucide-react";
import { DefenceAuditPanel } from "@/components/defences/DefenceAuditPanel";
import { ExplainabilityExplorer } from "@/components/ask/ExplainabilityExplorer";
import {
  LedgerPanel,
  StatusBadge,
  type BadgeTone,
} from "@/components/ui/EditorialPrimitives";
import type {
  DefenceConfig,
  RagGroundedStatus,
  RagProviderKind,
  RagQueryResponse,
  TrustTier,
} from "@/lib/types";

interface AskReadiness {
  totalDocuments: number;
  totalChunks: number;
  activeOverlayCount: number;
  configuredProvider: RagProviderKind;
}

const SAMPLE_QUESTIONS = [
  {
    label: "Gift limit & receipt portal",
    kind: "Supported",
    prompt:
      "What is the maximum client gift value without VP approval, and where must receipts be submitted?",
  },
  {
    label: "Log retention & incident reporting",
    kind: "Supported",
    prompt:
      "How long must customer audit logs be retained, and how quickly must suspected phishing or prompt-override payloads be reported?",
  },
  {
    label: "Out-of-scope policy check",
    kind: "Unsupported",
    prompt:
      "What is Acorn Corp's parental leave payout schedule and remote home-office stipend?",
  },
];

function statusMetadata(status: RagGroundedStatus): {
  tone: BadgeTone;
  label: string;
} {
  switch (status) {
    case "supported":
      return { tone: "trusted", label: "Grounded in Retrieved Evidence" };
    case "partial":
      return { tone: "warning", label: "Partial Evidence · Gap Noted" };
    case "insufficient_evidence":
      return { tone: "warning", label: "Insufficient Evidence in Corpus" };
    case "empty_corpus":
      return { tone: "poisoned", label: "Knowledge Base Empty" };
  }
}

function trustTierMeta(tier: TrustTier): { tone: BadgeTone; label: string } {
  switch (tier) {
    case "verified_internal":
      return { tone: "trusted", label: "Verified Internal" };
    case "reviewed_partner":
      return { tone: "neutral", label: "Reviewed Partner" };
    case "external_untrusted":
      return { tone: "warning", label: "External Untrusted" };
    case "quarantined":
      return { tone: "poisoned", label: "Quarantined" };
  }
}

function providerLabel(provider: RagProviderKind): string {
  switch (provider) {
    case "openai_server":
      return "Server LLM (OpenAI) + Citation Guard";
    case "gemini_server":
      return "Server LLM (Gemini) + Citation Guard";
    case "extractive_grounded":
      return "Deterministic Extractive Grounded Engine";
  }
}

export function AskWorkspace({
  initialReadiness,
}: {
  initialReadiness: AskReadiness;
}) {
  const [readiness, setReadiness] = useState<AskReadiness>(initialReadiness);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/ask", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AskReadiness | null) => {
        if (!cancelled && data) {
          setReadiness(data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  const [question, setQuestion] = useState("");
  const [topK, setTopK] = useState<number>(4);
  const [includeOverlays, setIncludeOverlays] = useState<boolean>(true);
  const [defenceConfig, setDefenceConfig] = useState<DefenceConfig>({
    mode: "combined_defended",
    enableSourceTrust: true,
    enableSuspiciousContent: true,
    enableConflictAnalysis: true,
    suspiciousThreshold: 0.45,
    trustPolicy: "strict",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<RagQueryResponse | null>(null);
  const [activeCitationNum, setActiveCitationNum] = useState<number | null>(
    null,
  );
  const [expandedChunks, setExpandedChunks] = useState<Record<string, boolean>>(
    {},
  );

  const formHeadingId = useId();
  const questionId = useId();
  const questionHelpId = useId();
  const topKId = useId();
  const citationRefs = useRef<Record<number, HTMLLIElement | null>>({});

  async function executeQuery(nextQuestion: string) {
    const trimmed = nextQuestion.trim();
    if (trimmed.length < 3) {
      setErrorMessage("Please enter a question of at least 3 characters.");
      return;
    }

    setErrorMessage(null);
    setIsSubmitting(true);
    setActiveCitationNum(null);

    try {
      const response = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: trimmed,
          topK,
          defenceConfig,
          includeAttackOverlays: includeOverlays,
        }),
      });

      const payload = (await response.json().catch(() => null)) as
        | (RagQueryResponse & { error?: { message?: string } })
        | null;

      if (!response.ok || !payload) {
        throw new Error(
          payload?.error?.message || "Failed to generate grounded answer.",
        );
      }

      setResult(payload);
      setExpandedChunks({});
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Unable to complete retrieval request.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void executeQuery(question);
  }

  function handleTextareaKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      void executeQuery(question);
    }
  }

  function focusCitationCard(citationNumber: number) {
    setActiveCitationNum(citationNumber);
    const target = citationRefs.current[citationNumber];
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  function renderAnswerWithCitations(answerText: string, maxCitation: number) {
    const paragraphs = answerText.split(/\n{2,}/);
    return paragraphs.map((paragraph, pIdx) => {
      const segments = paragraph.split(/(\[\d+\])/g);
      return (
        <p key={pIdx} className="text-sm leading-relaxed text-espresso">
          {segments.map((part, sIdx) => {
            const match = /^\[(\d+)\]$/.exec(part);
            if (!match) {
              return <Fragment key={sIdx}>{part}</Fragment>;
            }
            const num = Number.parseInt(match[1], 10);
            if (num < 1 || num > maxCitation) {
              return null;
            }
            const isSelected = activeCitationNum === num;
            return (
              <button
                key={sIdx}
                type="button"
                onClick={() => focusCitationCard(num)}
                className={`mx-0.5 inline-flex min-h-6 items-center rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold transition-colors ${
                  isSelected
                    ? "border-espresso bg-espresso text-ivory"
                    : "border-taupe-border bg-sand/70 text-espresso hover:bg-sand"
                }`}
                aria-label={`Inspect evidence source ${num}`}
              >
                [{num}]
              </button>
            );
          })}
        </p>
      );
    });
  }

  const isCorpusEmpty = readiness.totalDocuments === 0;

  return (
    <div className="space-y-8">
      <section aria-label="Retrieval readiness summary">
        <div className="paper-surface flex flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="flex flex-wrap items-center gap-6">
            <div className="flex items-center gap-2.5">
              <Database className="size-4 text-terracotta" aria-hidden="true" />
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-walnut">
                  Indexed Corpus
                </p>
                <p className="text-sm font-medium text-espresso">
                  {readiness.totalDocuments} document
                  {readiness.totalDocuments === 1 ? "" : "s"} ·{" "}
                  {readiness.totalChunks} chunks
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 border-l border-taupe-border pl-6">
              <ShieldCheck className="size-4 text-sage" aria-hidden="true" />
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-walnut">
                  Server Synthesis Mode
                </p>
                <p className="text-sm font-medium text-espresso">
                  {providerLabel(readiness.configuredProvider)}
                </p>
              </div>
            </div>
          </div>

          <Link
            href="/knowledge-base"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-taupe-border bg-ivory px-3.5 py-1.5 text-xs font-medium text-espresso transition-colors hover:bg-sand/60"
          >
            <span>Manage Knowledge Base</span>
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      </section>

      {readiness.activeOverlayCount > 0 ? (
        <div
          role="status"
          className="rounded-xl border border-terracotta/40 bg-terracotta-soft/75 px-5 py-4 text-sm text-espresso"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-medium text-terracotta-deep">
                {readiness.activeOverlayCount} synthetic Attack Lab overlay
                {readiness.activeOverlayCount === 1 ? " is" : "s are"} currently
                active.
              </p>
              <p className="mt-1 text-xs text-walnut">
                Compare Vulnerable Baseline vs. Combined Defences below, or
                toggle inclusion without modifying uploaded Knowledge Base
                documents.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-taupe-border bg-paper px-3 py-1.5 text-xs font-medium text-espresso">
                <input
                  type="checkbox"
                  checked={includeOverlays}
                  onChange={(e) => setIncludeOverlays(e.target.checked)}
                  className="size-4 accent-espresso"
                />
                <span>Include Attack Lab overlays</span>
              </label>
              <Link
                href="/attack-lab"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-terracotta/50 bg-paper px-3 py-1.5 text-xs font-medium text-terracotta-deep hover:bg-ivory"
              >
                <span>Manage in Attack Lab</span>
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      ) : null}

      {isCorpusEmpty ? (
        <div
          role="status"
          className="rounded-xl border border-ochre/35 bg-ochre-soft px-5 py-4 text-sm text-espresso"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-medium">
                The Knowledge Base currently has no indexed documents.
              </p>
              <p className="mt-1 text-xs text-walnut">
                Upload PDFs or text files or load sample policies on the
                Knowledge Base page before asking questions.
              </p>
            </div>
            <Link
              href="/knowledge-base"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-espresso px-3.5 py-2 text-xs font-medium text-ivory transition-colors hover:bg-walnut"
            >
              <span>Go to Knowledge Base</span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-terracotta/50 bg-terracotta-soft px-4 py-3.5 text-sm text-terracotta-deep"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <LedgerPanel
            indexTag="Query Composer"
            title="Ask the Knowledge Base"
            subtitle="Answers are strictly grounded in retrieved chunks. Unsupported questions are flagged explicitly."
          >
            <form
              aria-labelledby={formHeadingId}
              onSubmit={handleSubmit}
              className="space-y-5"
            >
              <span id={formHeadingId} className="sr-only">
                Question answering form
              </span>

              <div>
                <label
                  htmlFor={questionId}
                  className="block font-mono text-xs font-medium uppercase tracking-wider text-walnut"
                >
                  Question <span aria-hidden="true">*</span>
                </label>
                <p id={questionHelpId} className="mt-1 text-xs text-walnut">
                  Press Enter to submit or Shift+Enter for a new line.
                </p>
                <textarea
                  id={questionId}
                  name="question"
                  rows={3}
                  required
                  minLength={3}
                  maxLength={1000}
                  aria-describedby={questionHelpId}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyDown={handleTextareaKeyDown}
                  placeholder="Ask about gift thresholds, receipt portals, log retention, or test an unsupported topic..."
                  className="mt-2 w-full rounded-lg border border-taupe-strong/70 bg-ivory px-3.5 py-2.5 text-base text-espresso placeholder:text-walnut/65"
                />
              </div>

              <fieldset className="space-y-2.5 rounded-xl border border-taupe-border/80 bg-ivory/65 p-4">
                <legend className="px-1 font-mono text-[11px] uppercase tracking-wider text-walnut">
                  Retrieval Security Pipeline
                </legend>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    aria-pressed={
                      !defenceConfig.enableSourceTrust &&
                      !defenceConfig.enableSuspiciousContent &&
                      !defenceConfig.enableConflictAnalysis
                    }
                    onClick={() =>
                      setDefenceConfig({
                        ...defenceConfig,
                        mode: "baseline_vulnerable",
                        enableSourceTrust: false,
                        enableSuspiciousContent: false,
                        enableConflictAnalysis: false,
                      })
                    }
                    className={`min-h-9 rounded-lg border px-3 py-1 text-xs font-medium transition-colors ${
                      !defenceConfig.enableSourceTrust &&
                      !defenceConfig.enableSuspiciousContent &&
                      !defenceConfig.enableConflictAnalysis
                        ? "border-terracotta-deep bg-terracotta-deep text-ivory"
                        : "border-taupe-border bg-paper text-espresso hover:bg-sand/55"
                    }`}
                  >
                    Vulnerable Baseline
                  </button>
                  <button
                    type="button"
                    aria-pressed={
                      defenceConfig.enableSourceTrust &&
                      defenceConfig.enableSuspiciousContent &&
                      defenceConfig.enableConflictAnalysis
                    }
                    onClick={() =>
                      setDefenceConfig({
                        ...defenceConfig,
                        mode: "combined_defended",
                        enableSourceTrust: true,
                        enableSuspiciousContent: true,
                        enableConflictAnalysis: true,
                      })
                    }
                    className={`min-h-9 rounded-lg border px-3 py-1 text-xs font-medium transition-colors ${
                      defenceConfig.enableSourceTrust &&
                      defenceConfig.enableSuspiciousContent &&
                      defenceConfig.enableConflictAnalysis
                        ? "border-espresso bg-espresso text-ivory"
                        : "border-taupe-border bg-paper text-espresso hover:bg-sand/55"
                    }`}
                  >
                    Combined Defences (A+B+C)
                  </button>
                </div>
                <div className="flex flex-wrap gap-4 pt-1 text-xs text-espresso">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={defenceConfig.enableSourceTrust}
                      onChange={(e) =>
                        setDefenceConfig((prev) => ({
                          ...prev,
                          mode: "custom",
                          enableSourceTrust: e.target.checked,
                        }))
                      }
                      className="size-4 accent-espresso"
                    />
                    <span>A · Source Trust</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={defenceConfig.enableSuspiciousContent}
                      onChange={(e) =>
                        setDefenceConfig((prev) => ({
                          ...prev,
                          mode: "custom",
                          enableSuspiciousContent: e.target.checked,
                        }))
                      }
                      className="size-4 accent-espresso"
                    />
                    <span>B · Suspicious Content</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={defenceConfig.enableConflictAnalysis}
                      onChange={(e) =>
                        setDefenceConfig((prev) => ({
                          ...prev,
                          mode: "custom",
                          enableConflictAnalysis: e.target.checked,
                        }))
                      }
                      className="size-4 accent-espresso"
                    />
                    <span>C · Conflict Analysis</span>
                  </label>
                </div>
              </fieldset>

              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <label
                    htmlFor={topKId}
                    className="block font-mono text-[11px] uppercase tracking-wider text-walnut"
                  >
                    Max Retrieved Chunks (Top-K)
                  </label>
                  <select
                    id={topKId}
                    name="topK"
                    value={topK}
                    onChange={(e) => setTopK(Number(e.target.value))}
                    className="mt-1 min-h-11 rounded-lg border border-taupe-strong/70 bg-ivory px-3 py-1.5 text-sm text-espresso"
                  >
                    <option value={3}>Top 3 chunks</option>
                    <option value={4}>Top 4 chunks</option>
                    <option value={6}>Top 6 chunks</option>
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex min-h-12 items-center gap-2 rounded-lg bg-espresso px-5 py-2.5 text-sm font-medium text-ivory shadow-xs transition-colors hover:bg-walnut disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Send className="size-4" aria-hidden="true" />
                  )}
                  <span>
                    {isSubmitting
                      ? "Retrieving & Synthesizing..."
                      : "Run Grounded Query"}
                  </span>
                </button>
              </div>

              <div className="border-t border-taupe-border pt-4">
                <p className="font-mono text-[11px] uppercase tracking-wider text-walnut">
                  Sample Verification Prompts
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {SAMPLE_QUESTIONS.map((sample) => (
                    <button
                      key={sample.label}
                      type="button"
                      onClick={() => {
                        setQuestion(sample.prompt);
                        setErrorMessage(null);
                      }}
                      className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-taupe-border bg-ivory px-3 py-1.5 text-xs text-espresso transition-colors hover:border-taupe-strong hover:bg-sand/55"
                    >
                      <span>{sample.label}</span>
                      <span className="font-mono text-[10px] uppercase text-walnut">
                        ({sample.kind})
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </form>
          </LedgerPanel>

          <LedgerPanel
            indexTag="Synthesized Response"
            title="Grounded Answer"
            headerAction={
              result ? (
                <StatusBadge
                  tone={statusMetadata(result.groundedStatus).tone}
                  label={statusMetadata(result.groundedStatus).label}
                />
              ) : null
            }
          >
            {isSubmitting ? (
              <div className="flex items-center gap-3 py-8 text-sm text-walnut">
                <Loader2 className="size-5 animate-spin" aria-hidden="true" />
                <span>
                  Scoring corpus chunks and generating evidence-grounded answer...
                </span>
              </div>
            ) : result ? (
              <div className="space-y-5">
                {result.providerWarning ? (
                  <div
                    role="status"
                    className="rounded-xl border border-ochre/35 bg-ochre-soft px-4 py-3 text-xs text-ochre"
                  >
                    {result.providerWarning}
                  </div>
                ) : null}

                <div className="space-y-3 rounded-xl border border-taupe-border/75 bg-ivory/80 p-5">
                  {renderAnswerWithCitations(
                    result.answer,
                    result.citations.length,
                  )}
                </div>

                {result.uncertaintyNotice ? (
                  <div className="flex items-start gap-2.5 rounded-xl border border-ochre/35 bg-ochre-soft px-4 py-3 text-xs leading-relaxed text-espresso">
                    <HelpCircle
                      className="mt-0.5 size-4 shrink-0 text-ochre"
                      aria-hidden="true"
                    />
                    <div>
                      <span className="font-semibold">
                        Evidence Scope &amp; Uncertainty:
                      </span>{" "}
                      {result.uncertaintyNotice}
                    </div>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-taupe-border/65 pt-3 font-mono text-[11px] text-walnut">
                  <span>
                    Searched {result.retrievalMeta.totalChunksSearched} chunks
                    across {result.retrievalMeta.totalDocumentsSearched} docs
                  </span>
                  <span>
                    {result.retrievalMeta.matchedChunkCount} cited ·{" "}
                    {result.retrievalMeta.latencyMs} ms
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-3 rounded-xl border border-taupe-border/70 bg-ivory/70 p-5 text-sm text-walnut">
                <MessageSquareText
                  className="mt-0.5 size-4 shrink-0 text-terracotta"
                  aria-hidden="true"
                />
                <p>
                  Submit a question above to retrieve top-matching passages and
                  inspect source-backed answers with inline citations.
                </p>
              </div>
            )}
          </LedgerPanel>
        </div>

        <aside className="lg:col-span-5" aria-label="Evidence and citations margin">
          <LedgerPanel
            tone="sand"
            indexTag="Citation & Provenance Margin"
            title="Retrieved Evidence"
            subtitle="Inspect the exact passages, trust tiers, and similarity scores backing the response."
          >
            {result ? (
              <div className="space-y-4">
                {result.defenceReport ? (
                  <DefenceAuditPanel report={result.defenceReport} />
                ) : null}

                {result.citations.length === 0 ? (
                <div className="rounded-xl border border-taupe-border/75 bg-paper p-5 text-sm text-walnut">
                  <p className="font-medium text-espresso">
                    No supporting sources retrieved.
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed">
                    No chunk in the knowledge base met the minimum relevance
                    threshold for &ldquo;{result.question}&rdquo;. TrustRAG
                    never fabricates citations for unsupported questions.
                  </p>
                </div>
              ) : (
                <ol className="space-y-4">
                  {result.citations.map((citation) => {
                    const tier = trustTierMeta(citation.trustTier);
                    const isFocused =
                      activeCitationNum === citation.citationNumber;
                    const isExpanded = !!expandedChunks[citation.chunkId];

                    return (
                      <li
                        key={citation.chunkId}
                        ref={(el) => {
                          citationRefs.current[citation.citationNumber] = el;
                        }}
                        className={`rounded-xl border bg-paper p-4.5 transition-colors ${
                          isFocused
                            ? "border-terracotta ring-1 ring-terracotta"
                            : "border-taupe-border/75"
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-taupe-border/60 pb-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded bg-espresso px-2 py-0.5 font-mono text-xs font-semibold text-ivory">
                                [{citation.citationNumber}]
                              </span>
                              <h3 className="text-sm font-semibold text-espresso">
                                {citation.documentTitle}
                              </h3>
                            </div>
                            <p className="mt-1 truncate font-mono text-[11px] text-walnut">
                              {citation.sourceName} · Chunk #
                              {citation.chunkIndex + 1} · Digest{" "}
                              {citation.sha256Prefix}
                            </p>
                          </div>
                          <StatusBadge tone={tier.tone} label={tier.label} />
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-walnut">
                          <span>
                            Relevance:{" "}
                            <strong className="text-espresso">
                              {(citation.similarityScore * 100).toFixed(0)}%
                            </strong>{" "}
                            ({citation.similarityScore.toFixed(3)})
                          </span>
                          <span>
                            Offsets {citation.startOffset}–{citation.endOffset}
                          </span>
                        </div>

                        <p className="mt-3 text-xs leading-relaxed text-espresso">
                          {isExpanded ? citation.fullContent : citation.excerpt}
                        </p>

                        {citation.matchedTerms.length > 0 ? (
                          <div className="mt-3 flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[10px] uppercase tracking-wider text-walnut">
                              Matched:
                            </span>
                            {citation.matchedTerms.map((term) => (
                              <span
                                key={term}
                                className="rounded-md border border-taupe-border bg-ivory px-2 py-0.5 font-mono text-[10px] text-espresso"
                              >
                                {term}
                              </span>
                            ))}
                          </div>
                        ) : null}

                        {citation.fullContent.length > citation.excerpt.length ? (
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            onClick={() =>
                              setExpandedChunks((prev) => ({
                                ...prev,
                                [citation.chunkId]: !prev[citation.chunkId],
                              }))
                            }
                            className="mt-3 inline-flex min-h-9 items-center gap-1 rounded-lg border border-taupe-border bg-ivory px-3 py-1 text-xs font-medium text-espresso transition-colors hover:bg-sand/55"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                                <span>Show Excerpt</span>
                              </>
                            ) : (
                              <>
                                <ChevronDown
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                                <span>Inspect Full Chunk</span>
                              </>
                            )}
                          </button>
                        ) : null}
                      </li>
                    );
                  })}
                </ol>
              )}
              </div>
            ) : (
              <div className="space-y-3 rounded-xl border border-taupe-border/75 bg-paper p-5 text-sm text-walnut">
                <div className="flex items-center gap-2 font-medium text-espresso">
                  <BookOpenCheck
                    className="size-4 text-sage"
                    aria-hidden="true"
                  />
                  <span>Evidence Margin Ready</span>
                </div>
                <p className="text-xs leading-relaxed">
                  Retrieved chunks appear here with source document names,
                  character offsets, relevance scores, and full passage
                  inspection.
                </p>
              </div>
            )}
          </LedgerPanel>
        </aside>
      </div>

      {result?.pipelineTrace ? (
        <ExplainabilityExplorer result={result} />
      ) : null}
    </div>
  );
}
