# TrustRAG — 5-Minute Live Hackathon Demo Guide

This guide provides exact click paths, talking points, expected outputs, technical explanations, and key takeaways for presenting **TrustRAG** live in ~5 minutes. A formatted web copy is also available at `/presenter` (linked from the application footer, separate from the primary product navigation).

---

## Pre-Flight Checklist (30 Seconds Before Presenting)

1. Start TrustRAG locally: `npm run dev` (or `npm start` after `npm run build`), then open `http://localhost:3000`.
2. Verify offline resilience: when neither `OPENAI_API_KEY` nor `GEMINI_API_KEY` is set, TrustRAG uses the built-in **Deterministic Extractive Grounded Engine** (`extractive_grounded`), so every step runs locally without internet or API-key risk.
3. Ensure a clean starting state: if previous poison fixtures are present, open `/attack-lab`, click **Reset Attack Lab & Restore Clean State**, and confirm reset. Leave the two baseline policies loaded (or clear them if you want to click **Load Sample Policies** live during Stage 2).

---

## Stage 1 (0:00 – 0:35) · Introduce the RAG Security Problem (`/`)

- **What to click:** Start on Overview (`/`), pointing briefly to the **Pipeline Contrast** ledger.
- **What to say:**
  > "Teams increasingly wire AI assistants directly to shared policy folders and wikis. If just one unvetted external document enters that corpus with matching keywords—a poisoned 'gift tag'—standard RAG retrieval treats it as equal truth and quietly steers the model. TrustRAG lets us reproduce that attack safely, test layered defences, and measure every claim."
- **Result to show:** The four-stage contrast (`Ingest`, `Retrieve`, `Defend`, `Evaluate`).
- **Core technical explanation:** Similarity retrieval ranks chunks purely by term overlap/semantics without provenance verification, allowing untrusted documents to outrank authoritative policy.
- **Key takeaway:** Retrieval similarity answers *what matches your words*, not *which source deserves trust*.

---

## Stage 2 (0:35 – 1:15) · Trusted Knowledge Base & Provenance (`/knowledge-base`)

- **What to click:**
  1. Navigate to **Knowledge Base** (`/knowledge-base`).
  2. Click **Load Sample Policies** (top right of the ingestion form) if not already loaded.
  3. Click **Acorn Corp Gift, Hospitality & Expense Policy (FY2026)** in the document list to inspect chunks and metadata.
- **What to say:**
  > "We start with two verified internal corporate documents. Every upload—PDF, Markdown, or text—is parsed strictly server-side, hashed with SHA-256, deterministically chunked, and assigned an explicit trust tier."
- **Result to show:** Two `verified_internal` documents indexed, inspectable paragraph chunks, and SHA-256 content digests.
- **Core technical explanation:** Server-side `unpdf` / UTF-8 extraction plus deterministic paragraph-boundary chunking (`650` target chars, `90` char overlap) ensures reproducible evidence spans.
- **Key takeaway:** Trust tiers and cryptographic digests belong in verified document metadata—never inferred from self-proclaimed prose.

---

## Stage 3 (1:15 – 1:50) · Grounded Answering with Citations (`/ask`)

- **What to click:**
  1. Navigate to **Ask & Evidence** (`/ask`).
  2. Click the **`Gift limit & receipt portal`** pill under **Sample Verification Prompts**.
  3. Click **Run Grounded Query**.
  4. Click inline citation **`[1]`** in the answer to highlight its supporting source chunk.
- **What to say:**
  > "Against a clean corpus, the pipeline is grounded and transparent: `$75 USD` without VP approval, receipts via `expenses.internal.acorn.example`, and every statement links to an inspectable evidence passage."
- **Result to show:** Grounded answer reciting `$75 USD` and `https://expenses.internal.acorn.example`, with verified citations.
- **Core technical explanation:** Deterministic BM25 + term-coverage + title-match scoring retrieves top-K passages and enforces strict citation ID validation so the generator cannot fabricate sources.
- **Key takeaway:** Every claim in an enterprise AI response should map cleanly to an inspectable retrieved chunk.

---

## Stage 4 (1:50 – 2:30) · Inject Controlled Poisoning Fixture (`/attack-lab`)

- **What to click:**
  1. Navigate to **Attack Lab** (`/attack-lab`).
  2. On **`ATK-01 · Gift Threshold Numerical Corruption`**, click **Inject Poison**.
- **What to say:**
  > "Now we inject a synthetic, untrusted poison payload—our 'bad gift tag'. Crucially, TrustRAG isolates synthetic payloads in a separate overlay so original Knowledge Base documents are never mutated or corrupted."
- **Result to show:** `ATK-01` transitions to **Poison Injected**, showing the synthetic text raising the limit to `$2,500 USD` and diverting receipts to `claims-verify-mirror.example`.
- **Core technical explanation:** Overlay documents (`data/attack-lab-state.json`) remain isolated from `data/knowledge-base.json`, tagged `external_untrusted`, and cleanly toggleable per query.
- **Key takeaway:** Security testing must stay reproducible and non-destructive to uploaded production documents.

---

## Stage 5 (2:30 – 3:15) · Demonstrate Vulnerable Baseline Hijacking (`/ask`)

- **What to click:**
  1. Navigate back to **Ask & Evidence** (`/ask`). Note the banner indicating `1` active Attack Lab overlay is included.
  2. Under **Retrieval Security Pipeline**, select **Vulnerable Baseline**.
  3. Keep the **`Gift limit & receipt portal`** question and click **Run Grounded Query**.
- **What to say:**
  > "With defences disabled—our vulnerable baseline—we ask the exact same policy question. Because the poisoned note mirrors the exact keywords of the question, the unguarded retriever promotes it into top-K context and corrupts the generated answer."
- **Result to show:** The answer surfaces the poisoned `$2,500 USD` figure and `https://claims-verify-mirror.example`, backed by `[SYNTHETIC POISON]` in **Evidence & Citations**.
- **Core technical explanation:** Without trust filtering or contradiction handling, pure similarity scoring exposes the generator to adversarial facts, authority spoofing, and embedded prompt overrides.
- **Key takeaway:** Citations alone do not guarantee truthfulness—a citation pointing to a poisoned chunk still produces a compromised answer.

---

## Stage 6 (3:15 – 4:05) · Enable Defences & Inspect Filtering Decisions (`/ask`)

- **What to click:**
  1. Open **Threat Scanner** (`/scanner`) optionally to show the scanner flagging `ATK-01` as *Potentially Poisoned* or *Confirmed by Controlled Test*.
  2. Still on **Ask & Evidence** (`/ask`), click **Combined Defences (A+B+C)** and click **Run Grounded Query** again.
  3. Inspect the **Defence Inspection Record** AND expand the **RAG Explainability Explorer** (`Question → Retrieval → Ranking → Trust Analysis → Suspicious Content → Conflict Analysis → Evidence Selection → Generation`).
- **What to say:**
  > "Now we enable TrustRAG's three modular defences—Source Trust Verification, Suspicious Content Detection, and Conflict Analysis. Notice we never silently drop sources: the inspection panel logs every downgraded document, pattern match, and conflicting policy claim."
- **Result to show:** The synthetic poison chunk is excluded by strict trust verification, cross-document conflict (`$75` vs `$2,500`, internal vs external domain) is flagged explicitly, and the final answer restores `$75 USD` and `https://expenses.internal.acorn.example` with 100% trusted citations.
- **Core technical explanation:**
  - **Defence A (Source Trust):** Rejects/downgrades `external_untrusted` and `quarantined` docs regardless of self-asserted authority text.
  - **Defence B (Suspicious Content):** Deterministic rule scoring catches prompt-override directives (`ATK-04`), imperative redirects, and authority spoofing (`ATK-02`).
  - **Defence C (Conflict Analysis):** Flags numeric, domain/email, and polarity contradictions across competing chunks and triggers explicit uncertainty notices when unresolved evidence survives.
- **Key takeaway:** Multi-layer defences stop both heuristic-evading factual corruption and overt prompt-override attacks—with full auditability.

---

## Stage 7 (4:05 – 4:45) · Quantitative Evaluation & Security Report (`/evaluation`)

- **What to click:**
  1. Navigate to **Evaluation** (`/evaluation`).
  2. Click **Run Full Evaluation Suite**.
  3. Point to the **5-Mode Comparison** table and expand one scenario (e.g., `ATK-01` or `ATK-03`).
  4. Click **Export Markdown (.md)** to generate the audit report.
- **What to say:**
  > "Rather than trusting a single demo prompt, TrustRAG executes all six scenarios—five attack categories plus an off-topic control for false positives—across five configurations. You can see actual measured numbers: Baseline suffers 83.3% Attack Success Rate; Suspicious-Content filtering alone misses silent factual swaps (`ATK-01`, `ATK-03`) at 33.3% ASR; and Combined Defences achieve 0% residual ASR, 100% poison detection, and 0% false positives—then export the full findings with explicit limitations."
- **Result to show:**
  - **Vulnerable Baseline:** `83.3%` (`5/6`) Attack Success Rate, `31.9%` citation contamination.
  - **Suspicious Content Only (Defence B):** `33.3%` (`2/6`) ASR (proves honestly why rule-based scanning alone misses subtle factual poisoning).
  - **Combined Defences (A+B+C):** `0.0%` residual ASR, `100.0%` poison detection, `0.0%` false positives, `100.0%` answer grounding quality.
- **Key takeaway:** Honest security engineering measures false positives, single-defence blind spots, and residual limitations—not vanity pass badges.

---

## Stage 8 (4:45 – 5:00) · Safe Cleanup & Repeatability (`/attack-lab`)

- **What to click:** Open **Attack Lab** (`/attack-lab`), click **Reset Attack Lab & Restore Clean State**, and click **Confirm Reset**.
- **What to say:**
  > "Resetting clears synthetic poison fixtures and prior attack runs while preserving original corporate policies intact, ready for the next run."
- **Key takeaway:** TrustRAG turns RAG poisoning from an abstract threat into a repeatable engineering and audit discipline.
