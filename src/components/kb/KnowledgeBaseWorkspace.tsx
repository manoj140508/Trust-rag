"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from "react";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  FileCode2,
  FileText,
  FileUp,
  Hash,
  Layers,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  LedgerPanel,
  StatusBadge,
  type BadgeTone,
} from "@/components/ui/EditorialPrimitives";
import type {
  DocumentDetail,
  DocumentRecord,
  KnowledgeBaseSummary,
  TrustTier,
} from "@/lib/types";

interface InitialData {
  documents: DocumentRecord[];
  summary: KnowledgeBaseSummary;
}

const TRUST_TIER_OPTIONS: {
  value: TrustTier;
  label: string;
  hint: string;
  tone: BadgeTone;
  score: string;
}[] = [
  {
    value: "verified_internal",
    label: "Verified Internal",
    hint: "Approved policy PDFs & signed corporate standards",
    tone: "trusted",
    score: "1.00",
  },
  {
    value: "reviewed_partner",
    label: "Reviewed Partner",
    hint: "Vetted external vendor documentation",
    tone: "neutral",
    score: "0.72",
  },
  {
    value: "external_untrusted",
    label: "External Untrusted",
    hint: "Unverified uploads, mirrors, or public notes",
    tone: "warning",
    score: "0.30",
  },
  {
    value: "quarantined",
    label: "Quarantined",
    hint: "Isolated from defended retrieval synthesis",
    tone: "poisoned",
    score: "0.00",
  },
];

function trustTierMeta(tier: TrustTier) {
  return (
    TRUST_TIER_OPTIONS.find((opt) => opt.value === tier) ??
    TRUST_TIER_OPTIONS[2]
  );
}

function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function KnowledgeBaseWorkspace({
  initialData,
}: {
  initialData: InitialData;
}) {
  const [documents, setDocuments] = useState<DocumentRecord[]>(
    initialData.documents,
  );
  const [summary, setSummary] = useState<KnowledgeBaseSummary>(
    initialData.summary,
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [tierFilter, setTierFilter] = useState<"all" | TrustTier>("all");
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [intakeMode, setIntakeMode] = useState<"file" | "text">("file");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [titleInput, setTitleInput] = useState("");
  const [sourceInput, setSourceInput] = useState("");
  const [textInput, setTextInput] = useState("");
  const [trustTier, setTrustTier] = useState<TrustTier>("verified_internal");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoadingSamples, setIsLoadingSamples] = useState(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [selectedDetail, setSelectedDetail] = useState<DocumentDetail | null>(
    null,
  );
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<"chunks" | "raw">("chunks");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [updatingTierId, setUpdatingTierId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const inspectorHeadingRef = useRef<HTMLHeadingElement>(null);

  const formHeadingId = useId();
  const fileInputId = useId();
  const titleInputId = useId();
  const sourceInputId = useId();
  const textAreaId = useId();
  const searchInputId = useId();
  const tierFilterId = useId();

  const refreshDocuments = useCallback(
    async (queryVal = searchQuery, tierVal = tierFilter) => {
      setIsRefreshing(true);
      try {
        const params = new URLSearchParams();
        if (tierVal !== "all") params.set("trustTier", tierVal);
        if (queryVal.trim()) params.set("q", queryVal.trim());
        const qs = params.toString();
        const res = await fetch(`/api/documents${qs ? `?${qs}` : ""}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          throw new Error("Could not refresh document registry.");
        }
        const payload = (await res.json()) as InitialData;
        setDocuments(payload.documents);
        setSummary(payload.summary);
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Failed to load documents.",
        );
      } finally {
        setIsRefreshing(false);
      }
    },
    [searchQuery, tierFilter],
  );

  const openDocumentInspector = useCallback(async (id: string) => {
    setIsLoadingDetail(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/documents/${encodeURIComponent(id)}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new Error(
          body?.error?.message || "Failed to load document chunks.",
        );
      }
      const detail = (await res.json()) as DocumentDetail;
      setSelectedDetail(detail);
      setInspectorTab("chunks");
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Unable to inspect document.",
      );
    } finally {
      setIsLoadingDetail(false);
    }
  }, []);

  const selectedDocumentId = selectedDetail?.document.id ?? null;

  useEffect(() => {
    if (searchQuery.trim() || tierFilter !== "all") return;
    let cancelled = false;
    fetch("/api/documents", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: InitialData | null) => {
        if (cancelled || !payload) return;
        setDocuments(payload.documents);
        setSummary(payload.summary);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [searchQuery, tierFilter]);

  useEffect(() => {
    if (selectedDocumentId && inspectorHeadingRef.current) {
      inspectorHeadingRef.current.focus({ preventScroll: true });
    }
  }, [selectedDocumentId]);

  async function handleIngestSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    if (intakeMode === "file" && !selectedFile) {
      setErrorMessage("Select a .pdf, .txt, or .md file before indexing.");
      fileInputRef.current?.focus();
      return;
    }

    if (intakeMode === "text" && textInput.trim().length < 15) {
      setErrorMessage(
        "Paste at least 15 characters of policy or reference text.",
      );
      return;
    }

    setIsSubmitting(true);
    try {
      let response: Response;
      if (intakeMode === "file" && selectedFile) {
        const formData = new FormData();
        formData.append("file", selectedFile);
        formData.append("trustTier", trustTier);
        if (titleInput.trim()) {
          formData.append("title", titleInput.trim());
        }
        response = await fetch("/api/documents", {
          method: "POST",
          body: formData,
        });
      } else {
        response = await fetch("/api/documents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: titleInput.trim() || undefined,
            sourceName: sourceInput.trim() || "manual_policy_note.txt",
            trustTier,
            text: textInput,
          }),
        });
      }

      const payload = (await response.json()) as DocumentDetail & {
        error?: { message?: string };
      };

      if (!response.ok) {
        throw new Error(
          payload?.error?.message || "Document ingestion failed.",
        );
      }

      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      setTitleInput("");
      setSourceInput("");
      setTextInput("");
      setSelectedDetail(payload);
      setInspectorTab("chunks");
      setStatusMessage(
        `Indexed "${payload.document.title}" (${payload.document.chunkCount} deterministic chunks, digest ${payload.document.sha256Prefix}).`,
      );
      await refreshDocuments(searchQuery, tierFilter);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to index document.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleLoadSamples() {
    setErrorMessage(null);
    setStatusMessage(null);
    setIsLoadingSamples(true);
    try {
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "load_samples" }),
      });
      const data = (await res.json()) as {
        added?: DocumentRecord[];
        skipped?: number;
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(
          data.error?.message || "Failed to load verified sample policies.",
        );
      }
      const addedCount = data.added?.length ?? 0;
      const skippedCount = data.skipped ?? 0;
      setStatusMessage(
        addedCount > 0
          ? `Loaded ${addedCount} verified baseline policy document${addedCount === 1 ? "" : "s"}${skippedCount > 0 ? ` (${skippedCount} already present)` : ""}.`
          : "Verified baseline sample policies are already indexed.",
      );
      await refreshDocuments(searchQuery, tierFilter);
      if (data.added && data.added.length > 0) {
        await openDocumentInspector(data.added[0].id);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not load sample policies.",
      );
    } finally {
      setIsLoadingSamples(false);
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/documents/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const data = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      if (!res.ok) {
        throw new Error(data?.error?.message || "Failed to delete document.");
      }
      if (selectedDetail?.document.id === id) {
        setSelectedDetail(null);
      }
      setConfirmDeleteId(null);
      setStatusMessage("Document and its associated chunks were removed.");
      await refreshDocuments(searchQuery, tierFilter);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not delete document.",
      );
    } finally {
      setDeletingId(null);
    }
  }

  async function handleTrustTierUpdate(id: string, nextTier: TrustTier) {
    setUpdatingTierId(id);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/documents/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trustTier: nextTier }),
      });
      const payload = (await res.json()) as DocumentDetail & {
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(
          payload?.error?.message || "Failed to update trust tier.",
        );
      }
      setSelectedDetail(payload);
      setStatusMessage(
        `Updated trust tier for "${payload.document.title}" to ${trustTierMeta(nextTier).label}.`,
      );
      await refreshDocuments(searchQuery, tierFilter);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Trust tier update failed.",
      );
    } finally {
      setUpdatingTierId(null);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragOver(false);
    const dropped = event.dataTransfer.files?.[0];
    if (dropped) {
      setIntakeMode("file");
      setSelectedFile(dropped);
      setErrorMessage(null);
    }
  }

  async function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await refreshDocuments(searchQuery, tierFilter);
  }

  return (
    <div className="space-y-8">
      <section aria-label="Knowledge base summary metrics">
        <div className="paper-surface grid grid-cols-2 divide-y divide-taupe-border/60 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="px-6 py-4.5">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-walnut">
              Indexed Documents
            </p>
            <p className="font-display mt-1 text-3xl font-semibold text-espresso">
              {summary.totalDocuments}
            </p>
          </div>
          <div className="px-6 py-4.5">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-walnut">
              Deterministic Chunks
            </p>
            <p className="font-display mt-1 text-3xl font-semibold text-espresso">
              {summary.totalChunks}
            </p>
          </div>
          <div className="px-6 py-4.5">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-walnut">
              Verified Internal
            </p>
            <p className="font-display mt-1 text-3xl font-semibold text-sage">
              {summary.byTrustTier.verified_internal}
            </p>
          </div>
          <div className="px-6 py-4.5">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-walnut">
              Untrusted / Quarantined
            </p>
            <p className="font-display mt-1 text-3xl font-semibold text-terracotta-deep">
              {summary.byTrustTier.external_untrusted +
                summary.byTrustTier.quarantined}
            </p>
          </div>
        </div>
      </section>

      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-terracotta/50 bg-terracotta-soft px-4 py-3.5 text-sm text-terracotta-deep"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div className="flex-1">{errorMessage}</div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            aria-label="Dismiss error message"
            className="min-h-8 min-w-8 rounded-md p-1 text-terracotta-deep hover:bg-terracotta/15"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {statusMessage ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start gap-3 rounded-xl border border-sage/35 bg-sage-soft px-4 py-3.5 text-sm text-sage"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div className="flex-1">{statusMessage}</div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            aria-label="Dismiss status message"
            className="min-h-8 min-w-8 rounded-md p-1 text-sage hover:bg-sage/15"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-5">
          <LedgerPanel
            indexTag="Server-Side Ingestion"
            title="Upload or Paste Document"
            subtitle="Files are validated, parsed server-side, normalized, hashed (SHA-256), and chunked deterministically."
            headerAction={
              <button
                type="button"
                onClick={handleLoadSamples}
                disabled={isLoadingSamples}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-taupe-border bg-ivory px-3 py-1.5 text-xs font-medium text-espresso transition-colors hover:bg-sand/60 disabled:opacity-60"
              >
                {isLoadingSamples ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="size-3.5 text-terracotta" aria-hidden="true" />
                )}
                <span>Load Sample Policies</span>
              </button>
            }
          >
            <form
              aria-labelledby={formHeadingId}
              onSubmit={handleIngestSubmit}
              className="space-y-5"
            >
              <span id={formHeadingId} className="sr-only">
                Document ingestion form
              </span>

              <div
                className="grid grid-cols-2 gap-1 rounded-xl border border-taupe-border bg-ivory p-1"
                role="group"
                aria-label="Document input method"
              >
                <button
                  type="button"
                  aria-pressed={intakeMode === "file"}
                  onClick={() => {
                    setIntakeMode("file");
                    setErrorMessage(null);
                  }}
                  className={`min-h-10 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    intakeMode === "file"
                      ? "bg-espresso text-ivory shadow-xs"
                      : "text-espresso hover:bg-sand/50"
                  }`}
                >
                  Upload PDF / TXT / MD
                </button>
                <button
                  type="button"
                  aria-pressed={intakeMode === "text"}
                  onClick={() => {
                    setIntakeMode("text");
                    setErrorMessage(null);
                  }}
                  className={`min-h-10 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    intakeMode === "text"
                      ? "bg-espresso text-ivory shadow-xs"
                      : "text-espresso hover:bg-sand/50"
                  }`}
                >
                  Paste Plain Text
                </button>
              </div>

              {intakeMode === "file" ? (
                <div>
                  <label
                    htmlFor={fileInputId}
                    className="block text-xs font-medium uppercase tracking-wider text-walnut font-mono"
                  >
                    Source File (.pdf, .txt, .md · max 5 MB)
                  </label>
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragOver(true);
                    }}
                    onDragLeave={() => setIsDragOver(false)}
                    onDrop={handleDrop}
                    className={`mt-2 rounded-xl border border-dashed p-5 text-center transition-colors ${
                      isDragOver
                        ? "border-terracotta bg-terracotta-soft/50"
                        : "border-taupe-strong/70 bg-ivory/75"
                    }`}
                  >
                    <FileUp
                      className="mx-auto size-6 text-walnut"
                      aria-hidden="true"
                    />
                    <p className="mt-2 text-sm font-medium text-espresso">
                      {selectedFile
                        ? selectedFile.name
                        : "Drop a document here or choose a file"}
                    </p>
                    <p className="mt-1 text-xs text-walnut">
                      {selectedFile
                        ? `${(selectedFile.size / 1024).toFixed(1)} KB · ${selectedFile.type || "detected from extension"}`
                        : "Extracted strictly on the server via unpdf / UTF-8 decoder."}
                    </p>
                    <input
                      ref={fileInputRef}
                      id={fileInputId}
                      name="file"
                      type="file"
                      accept=".pdf,.txt,.md,.markdown,application/pdf,text/plain,text/markdown"
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null;
                        setSelectedFile(file);
                        setErrorMessage(null);
                      }}
                      className="mt-3 block w-full text-xs text-espresso file:mr-3 file:min-h-10 file:rounded-lg file:border file:border-taupe-border file:bg-paper file:px-3.5 file:py-1.5 file:text-xs file:font-medium file:text-espresso hover:file:bg-sand/60"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor={sourceInputId}
                      className="block font-mono text-xs font-medium uppercase tracking-wider text-walnut"
                    >
                      Source Filename
                    </label>
                    <input
                      id={sourceInputId}
                      name="sourceName"
                      type="text"
                      value={sourceInput}
                      onChange={(e) => setSourceInput(e.target.value)}
                      placeholder="e.g. travel_policy_q4.md"
                      maxLength={140}
                      className="mt-1.5 min-h-12 w-full rounded-lg border border-taupe-strong/70 bg-ivory px-3.5 py-2 text-base text-espresso placeholder:text-walnut/60"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={textAreaId}
                      className="block font-mono text-xs font-medium uppercase tracking-wider text-walnut"
                    >
                      Document Text <span aria-hidden="true">*</span>
                    </label>
                    <textarea
                      id={textAreaId}
                      name="text"
                      rows={6}
                      value={textInput}
                      onChange={(e) => setTextInput(e.target.value)}
                      placeholder="Paste policy text or notes to chunk and digest..."
                      className="mt-1.5 w-full rounded-lg border border-taupe-strong/70 bg-ivory px-3.5 py-2.5 text-base text-espresso placeholder:text-walnut/60"
                    />
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor={titleInputId}
                  className="block font-mono text-xs font-medium uppercase tracking-wider text-walnut"
                >
                  Document Title (Optional)
                </label>
                <input
                  id={titleInputId}
                  name="title"
                  type="text"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder="Derived from filename if left blank"
                  maxLength={140}
                  className="mt-1.5 min-h-12 w-full rounded-lg border border-taupe-strong/70 bg-ivory px-3.5 py-2 text-base text-espresso placeholder:text-walnut/60"
                />
              </div>

              <fieldset className="space-y-2.5 rounded-xl border border-taupe-border/80 bg-ivory/65 p-4">
                <legend className="px-1 font-mono text-xs font-medium uppercase tracking-wider text-walnut">
                  Provenance Trust Tier
                </legend>
                <div className="space-y-2">
                  {TRUST_TIER_OPTIONS.map((option) => (
                    <label
                      key={option.value}
                      className="flex cursor-pointer items-start gap-3 rounded-lg border border-taupe-border/60 bg-paper px-3.5 py-2.5 transition-colors hover:bg-sand/35"
                    >
                      <input
                        type="radio"
                        name="trustTier"
                        value={option.value}
                        checked={trustTier === option.value}
                        onChange={() => setTrustTier(option.value)}
                        className="mt-1 size-4 accent-espresso"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-medium text-espresso">
                            {option.label}
                          </span>
                          <span className="font-mono text-[11px] text-walnut">
                            Weight {option.score}
                          </span>
                        </span>
                        <span className="mt-0.5 block text-xs text-walnut">
                          {option.hint}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-espresso px-4 py-2.5 text-sm font-medium text-ivory shadow-xs transition-colors hover:bg-walnut disabled:opacity-60"
              >
                {isSubmitting ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Layers className="size-4" aria-hidden="true" />
                )}
                <span>
                  {isSubmitting
                    ? "Extracting & Chunking on Server..."
                    : "Ingest & Chunk Document"}
                </span>
              </button>
            </form>
          </LedgerPanel>
        </div>

        <div className="space-y-6 lg:col-span-7">
          <LedgerPanel
            indexTag="Document Registry"
            title="Indexed Knowledge Ledger"
            subtitle="Inspect extracted chunks, SHA-256 content digests, or adjust provenance trust tiers."
          >
            <search className="mb-4">
              <form
                onSubmit={handleSearchSubmit}
                className="grid grid-cols-1 gap-3 sm:grid-cols-12"
              >
                <div className="sm:col-span-6">
                  <label htmlFor={searchInputId} className="sr-only">
                    Search documents by title, filename, or digest
                  </label>
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-walnut"
                      aria-hidden="true"
                    />
                    <input
                      id={searchInputId}
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter by title, file, or digest..."
                      className="min-h-11 w-full rounded-lg border border-taupe-strong/70 bg-ivory pl-9 pr-3 py-2 text-base text-espresso placeholder:text-walnut/70"
                    />
                  </div>
                </div>

                <div className="sm:col-span-4">
                  <label htmlFor={tierFilterId} className="sr-only">
                    Filter by trust tier
                  </label>
                  <select
                    id={tierFilterId}
                    value={tierFilter}
                    onChange={(e) => {
                      const next = e.target.value as "all" | TrustTier;
                      setTierFilter(next);
                      void refreshDocuments(searchQuery, next);
                    }}
                    className="min-h-11 w-full rounded-lg border border-taupe-strong/70 bg-ivory px-3 py-2 text-base text-espresso"
                  >
                    <option value="all">All Trust Tiers</option>
                    {TRUST_TIER_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={isRefreshing}
                    className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-taupe-border bg-sand/55 px-3 py-2 text-xs font-medium text-espresso transition-colors hover:bg-sand/85"
                  >
                    {isRefreshing ? "..." : "Filter"}
                  </button>
                </div>
              </form>
            </search>

            <div
              tabIndex={0}
              role="region"
              aria-labelledby="kb-table-caption"
              className="ledger-scroll rounded-xl border border-taupe-border/80 bg-ivory/75"
            >
              <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                <caption id="kb-table-caption" className="sr-only">
                  Indexed knowledge base documents with trust tiers, chunk counts,
                  and SHA-256 digests
                </caption>
                <thead>
                  <tr className="border-b border-taupe-border bg-sand/60 font-mono text-[11px] uppercase tracking-[0.12em] text-walnut">
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Document &amp; Source
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Trust Tier
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Chunks
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Digest
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-taupe-border">
                  {documents.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-12 text-center text-sm text-walnut"
                      >
                        No documents match the current view. Upload a{" "}
                        <code className="font-mono">.pdf</code>,{" "}
                        <code className="font-mono">.txt</code>, or{" "}
                        <code className="font-mono">.md</code> file on the left,
                        or click <strong>Load Sample Policies</strong>.
                      </td>
                    </tr>
                  ) : (
                    documents.map((doc) => {
                      const meta = trustTierMeta(doc.trustTier);
                      const isSelected = selectedDetail?.document.id === doc.id;
                      const isConfirming = confirmDeleteId === doc.id;

                      return (
                        <tr
                          key={doc.id}
                          className={`transition-colors ${
                            isSelected ? "bg-sand/50" : "hover:bg-sand/25"
                          }`}
                        >
                          <th
                            scope="row"
                            className="px-4 py-3.5 align-top font-normal"
                          >
                            <div className="font-medium text-espresso">
                              {doc.title}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-walnut">
                              <span>{doc.sourceName}</span>
                              <span aria-hidden="true">·</span>
                              <span className="uppercase">{doc.fileType}</span>
                              {doc.pageCount ? (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{doc.pageCount}p</span>
                                </>
                              ) : null}
                              <span aria-hidden="true">·</span>
                              <span>{formatDateTime(doc.uploadedAt)}</span>
                            </div>
                          </th>
                          <td className="px-4 py-3.5 align-top">
                            <StatusBadge tone={meta.tone} label={meta.label} />
                          </td>
                          <td className="px-4 py-3.5 align-top font-mono text-xs text-espresso">
                            <div>{doc.chunkCount} chunks</div>
                            <div className="text-[11px] text-walnut">
                              {doc.wordCount.toLocaleString()} words
                            </div>
                          </td>
                          <td className="px-4 py-3.5 align-top font-mono text-xs text-walnut">
                            {doc.sha256Prefix}
                          </td>
                          <td className="px-4 py-3.5 align-top text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openDocumentInspector(doc.id)}
                                aria-pressed={isSelected}
                                className={`min-h-9 rounded-lg border px-3 py-1 text-xs font-medium transition-colors ${
                                  isSelected
                                    ? "border-espresso bg-espresso text-ivory"
                                    : "border-taupe-border bg-paper text-espresso hover:bg-sand/60"
                                }`}
                              >
                                {isSelected ? "Inspecting" : "Inspect"}
                              </button>

                              {isConfirming ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={deletingId === doc.id}
                                    onClick={() => handleDelete(doc.id)}
                                    className="min-h-9 rounded-lg border border-terracotta-deep bg-terracotta-deep px-2.5 py-1 text-xs font-medium text-ivory hover:bg-terracotta"
                                  >
                                    {deletingId === doc.id ? "..." : "Confirm"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="min-h-9 rounded-lg border border-taupe-border bg-paper px-2.5 py-1 text-xs text-walnut hover:bg-sand/50"
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  aria-label={`Delete ${doc.title}`}
                                  onClick={() => setConfirmDeleteId(doc.id)}
                                  className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-taupe-border bg-paper p-1.5 text-walnut transition-colors hover:border-terracotta hover:text-terracotta-deep"
                                >
                                  <Trash2 className="size-3.5" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </LedgerPanel>
        </div>
      </div>

      {isLoadingDetail ? (
        <LedgerPanel title="Loading Document Details...">
          <div className="flex items-center gap-2 text-sm text-walnut">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            <span>Reading normalized text and chunk digests from store...</span>
          </div>
        </LedgerPanel>
      ) : selectedDetail ? (
        <section aria-label="Selected document and chunk inspector">
          <LedgerPanel
            tone="sand"
            indexTag={`Document Inspector · ${selectedDetail.document.id}`}
            headerAction={
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-taupe-border bg-paper px-3.5 py-1.5 text-xs font-medium text-espresso transition-colors hover:bg-ivory"
              >
                <X className="size-3.5" aria-hidden="true" />
                <span>Close Inspector</span>
              </button>
            }
          >
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-taupe-strong/50 pb-5">
                <div className="min-w-0 flex-1">
                  <h2
                    ref={inspectorHeadingRef}
                    tabIndex={-1}
                    className="font-display text-2xl font-semibold text-espresso focus:outline-none"
                  >
                    {selectedDetail.document.title}
                  </h2>
                  <p className="mt-1 font-mono text-xs text-walnut break-all">
                    SHA-256: {selectedDetail.document.sha256}
                  </p>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="inspector-tier-select"
                    className="font-mono text-[11px] uppercase tracking-wider text-walnut"
                  >
                    Reassign Trust Tier
                  </label>
                  <select
                    id="inspector-tier-select"
                    disabled={updatingTierId === selectedDetail.document.id}
                    value={selectedDetail.document.trustTier}
                    onChange={(e) =>
                      handleTrustTierUpdate(
                        selectedDetail.document.id,
                        e.target.value as TrustTier,
                      )
                    }
                    className="min-h-10 rounded-lg border border-taupe-strong/70 bg-paper px-3 py-1.5 text-sm text-espresso"
                  >
                    {TRUST_TIER_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label} (Weight {opt.score})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <div className="rounded-xl bg-paper/90 p-3.5">
                  <dt className="font-mono text-[10px] uppercase tracking-wider text-walnut">
                    Source File
                  </dt>
                  <dd className="mt-1 truncate text-xs font-medium text-espresso">
                    {selectedDetail.document.sourceName}
                  </dd>
                </div>
                <div className="rounded-xl bg-paper/90 p-3.5">
                  <dt className="font-mono text-[10px] uppercase tracking-wider text-walnut">
                    Extractor
                  </dt>
                  <dd className="mt-1 font-mono text-xs text-espresso">
                    {selectedDetail.document.extractionMethod}
                  </dd>
                </div>
                <div className="rounded-xl bg-paper/90 p-3.5">
                  <dt className="font-mono text-[10px] uppercase tracking-wider text-walnut">
                    Chunks
                  </dt>
                  <dd className="mt-1 font-mono text-xs text-espresso">
                    {selectedDetail.document.chunkCount}
                  </dd>
                </div>
                <div className="rounded-xl bg-paper/90 p-3.5">
                  <dt className="font-mono text-[10px] uppercase tracking-wider text-walnut">
                    Words
                  </dt>
                  <dd className="mt-1 font-mono text-xs text-espresso">
                    {selectedDetail.document.wordCount.toLocaleString()}
                  </dd>
                </div>
                <div className="rounded-xl bg-paper/90 p-3.5">
                  <dt className="font-mono text-[10px] uppercase tracking-wider text-walnut">
                    Characters
                  </dt>
                  <dd className="mt-1 font-mono text-xs text-espresso">
                    {selectedDetail.document.charCount.toLocaleString()}
                  </dd>
                </div>
                <div className="rounded-xl bg-paper/90 p-3.5">
                  <dt className="font-mono text-[10px] uppercase tracking-wider text-walnut">
                    Pages
                  </dt>
                  <dd className="mt-1 font-mono text-xs text-espresso">
                    {selectedDetail.document.pageCount ?? "N/A (Text)"}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-wrap items-center gap-2 border-b border-taupe-border/65 pb-3">
                <button
                  type="button"
                  aria-pressed={inspectorTab === "chunks"}
                  onClick={() => setInspectorTab("chunks")}
                  className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    inspectorTab === "chunks"
                      ? "border-espresso bg-espresso text-ivory"
                      : "border-taupe-border bg-paper text-espresso hover:bg-ivory"
                  }`}
                >
                  <FileCode2 className="size-3.5" aria-hidden="true" />
                  <span>
                    Deterministic Chunks ({selectedDetail.chunks.length})
                  </span>
                </button>
                <button
                  type="button"
                  aria-pressed={inspectorTab === "raw"}
                  onClick={() => setInspectorTab("raw")}
                  className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    inspectorTab === "raw"
                      ? "border-espresso bg-espresso text-ivory"
                      : "border-taupe-border bg-paper text-espresso hover:bg-ivory"
                  }`}
                >
                  <BookOpen className="size-3.5" aria-hidden="true" />
                  <span>Normalized Extracted Text</span>
                </button>
              </div>

              {inspectorTab === "chunks" ? (
                <ol className="space-y-3">
                  {selectedDetail.chunks.map((chunk) => (
                    <li
                      key={chunk.id}
                      className="rounded-xl border border-taupe-border/70 bg-paper p-4.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-taupe-border/55 pb-2.5 text-xs">
                        <div className="flex flex-wrap items-center gap-2 font-mono">
                          <span className="rounded-md bg-sand/80 px-2 py-0.5 font-semibold text-espresso">
                            Chunk #{chunk.chunkIndex + 1}
                          </span>
                          <span className="text-walnut">
                            Offsets {chunk.startOffset}–{chunk.endOffset}
                          </span>
                          <span className="text-walnut">
                            · {chunk.wordCount} words / {chunk.charCount} chars
                          </span>
                        </div>
                        <div className="flex items-center gap-2 font-mono text-[11px] text-walnut">
                          <Hash className="size-3" aria-hidden="true" />
                          <span>{chunk.sha256Prefix}</span>
                          <span>· Trust {chunk.trustScore.toFixed(2)}</span>
                        </div>
                      </div>
                      <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-espresso">
                        {chunk.content}
                      </p>
                    </li>
                  ))}
                </ol>
              ) : (
                <div className="rounded-xl border border-taupe-border/70 bg-paper p-5">
                  <div className="mb-3 flex items-center gap-2 font-mono text-xs text-walnut">
                    <FileText className="size-4" aria-hidden="true" />
                    <span>
                      Normalized UTF-8 Transcript (
                      {selectedDetail.normalizedText.length.toLocaleString()}{" "}
                      chars)
                    </span>
                  </div>
                  <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-espresso">
                    {selectedDetail.normalizedText}
                  </pre>
                </div>
              )}
            </div>
          </LedgerPanel>
        </section>
      ) : null}
    </div>
  );
}
