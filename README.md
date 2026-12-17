# TrustRAG — Knowledge-Base Integrity & RAG Security Workbench

**Track 2.2 · The Bad Gift Tag: Knowledge-Base Poisoning in Retrieval-Augmented Generation (RAG)**

TrustRAG is a controlled full-stack web application for demonstrating how untrusted or malicious documents silently manipulate Retrieval-Augmented Generation systems, testing modular defence mechanisms, and measuring defence effectiveness with reproducible evaluation metrics.

---

## Problem Statement

Modern AI assistants routinely retrieve context from shared folders, wikis, and uploaded documents using similarity search. Traditional retrieval ranks text solely by lexical or semantic overlap—treating verified corporate policy and unvetted external uploads equally.

When an attacker injects a poisoned document (a *"bad gift tag"*) containing high-overlap keywords, spoofed executive authority, contradicted policy figures, or imperative assistant-override instructions, the RAG pipeline can promote that passage into top-$K$ context and produce corrupted, authoritative-sounding answers backed by real citations.

TrustRAG makes this failure mode tangible, measurable, and defendable.

---

## Core Implemented Features

- **Observatory (`/`)**: Combines a clear workflow overview with the **Live RAG Security Observatory** driven strictly by real KB, Document Threat Scanner, Red vs. Blue Arena, and Evaluation telemetry.
- **Knowledge Base (`/knowledge-base`)**: Upload `.pdf`, `.txt`, `.md`, or pasted text; assign trust tiers (`verified_internal`, `reviewed_partner`, `external_untrusted`, `quarantined`); inspect chunk boundaries and SHA-256 digests.
- **Threat Scanner (`/scanner`)**: Dedicated document security scanner inspecting chunk-level instructions, authority impersonation, external redirects, and cross-document contradictions against verified policies. Separates *Suspicious*, *Potentially Poisoned*, *Confirmed by Controlled Test*, and *No Issues Detected*.
- **Ask & Explain (`/ask`)**: Grounded RAG Q&A with clickable inline citations, configurable defence pipeline, and an interactive 8-stage **RAG Explainability Explorer** (`Question -> Retrieval -> Ranking -> Trust Analysis -> Suspicious Content Analysis -> Conflict Analysis -> Evidence Selection -> Answer Generation`).
- **Red vs. Blue Arena (`/attack-lab`)**: Controlled poisoning simulator (`ATK-01`–`ATK-06`) showing side-by-side **Original Trusted Answer · Red Team Poisoned Baseline · Blue Team Defended Response** and distinguishing Prevention, Detection, Mitigation, Failed Defence, and Unsuccessful Attack.
- **Reports & Evaluation (`/evaluation`)**: Multi-mode evaluation suite (`Vulnerable Baseline`, `Defence A`, `Defence B`, `Defence C`, `Combined A+B+C`) with **PDF (`.pdf`)**, **Markdown (`.md`)**, and **JSON** security report exports plus live Markdown/JSON preview.
- **Guided Demo Mode**: Top bar toggleable 11-step walkthrough with safe baseline loader and non-destructive reset (`GuidedDemoRibbon`), plus standalone `/presenter` notes and `DEMO_GUIDE.md`.

---

## Architecture Overview

```text
src/
├── app/
│   ├── page.tsx                         # Live RAG Security Observatory & overview
│   ├── knowledge-base/page.tsx          # Ingestion, SHA-256 digests, chunk inspector
│   ├── scanner/page.tsx                 # Document Threat Scanner workspace
│   ├── ask/page.tsx                     # Grounded Q&A, citations & Explainability Explorer
│   ├── attack-lab/page.tsx              # Red Team vs Blue Team Arena
│   ├── evaluation/page.tsx              # Benchmark suite & PDF/MD/JSON report exports
│   ├── presenter/page.tsx               # Separate 5-minute presenter script
│   └── api/
│       ├── documents/route.ts           # GET/POST knowledge base documents
│       ├── documents/[id]/route.ts      # GET/PATCH/DELETE single document
│       ├── scanner/route.ts             # GET/POST document threat scanner & history
│       ├── observatory/route.ts         # GET real persisted observatory snapshot
│       ├── ask/route.ts                 # GET readiness, POST RAG + defences + trace
│       ├── attack-lab/route.ts          # Inject/remove overlays, Red vs Blue duel, reset
│       └── evaluation/
│           ├── route.ts                 # Execute & persist benchmark suite
│           └── report/route.ts          # Export PDF / Markdown / JSON audit reports
├── components/
│   ├── AppShell.tsx                     # Warm ivory/espresso editorial layout & nav
│   ├── GuidedDemoRibbon.tsx             # Optional 11-step Guided Demo Mode & safe reset
│   ├── observatory/ObservatoryWorkspace.tsx
│   ├── scanner/ThreatScannerWorkspace.tsx
│   ├── kb/KnowledgeBaseWorkspace.tsx
│   ├── ask/AskWorkspace.tsx
│   ├── ask/ExplainabilityExplorer.tsx   # Interactive 8-stage pipeline tracer
│   ├── attacks/AttackLabWorkspace.tsx   # Red Team vs Blue Team Arena
│   ├── defences/DefenceAuditPanel.tsx
│   └── evaluation/EvaluationWorkspace.tsx
└── lib/
    ├── kb/                              # validation, extractor, chunker, samples, store
    ├── scanner/                         # chunk/cross-doc scanner & scan store
    ├── observatory/                     # real persisted metrics & trend aggregator
    ├── rag/                             # retriever, generator, pipeline + trace
    ├── attacks/                         # fixtures, store, evaluator, arena runner
    ├── defences/                        # sourceTrust, suspiciousContent, conflictAnalysis, pipeline
    └── evaluation/                      # store, snapshot, report, pure-TS PDF writer
```

- **Storage isolation:** Uploaded documents live in `data/knowledge-base.json`, injected synthetic overlays and attack runs live in `data/attack-lab-state.json`, and evaluation benchmarks live in `data/evaluation-runs.json` (git-ignored under `/data/`).
- **Server-side boundaries:** Parsing (`unpdf`), SHA-256 hashing, retrieval, defence scoring, optional LLM requests, and persistence run strictly inside Next.js server modules and Route Handlers.

---

## Technology Stack

- **Framework:** Next.js `16.5.2` (App Router, `cacheComponents: true`, `partialPrefetching: true`)
- **UI & Styling:** React `19.3.1`, Tailwind CSS `4.3.3`, `lucide-react` `^1.93.0`
- **Language & Tooling:** TypeScript `^5`, ESLint `^10`, `eslint-config-next` `16.5.2`
- **Document Parsing:** `unpdf` `^3.1.0` (server-side PDF text extraction) + native UTF-8 text/Markdown decoder
- **Testing:** Built-in Node.js test runner (`node --experimental-strip-types --test tests/*.test.ts`)

---

## Setup & Installation

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure optional environment variables** (none are required to run TrustRAG locally):

   | Variable | Default | Purpose |
   | --- | --- | --- |
   | `TRUSTRAG_DATA_DIR` | `./data` | Override JSON persistence directory (useful for isolated tests). |
   | `OPENAI_API_KEY` | unset | Enables optional server-side OpenAI synthesis (`openai_server`). |
   | `OPENAI_MODEL` | `gpt-4o-mini` | Model name when `OPENAI_API_KEY` is configured. |
   | `GEMINI_API_KEY` | unset | Enables optional server-side Gemini synthesis (`gemini_server`) if OpenAI key is unset. |
   | `GEMINI_MODEL` | `gemini-2.0-flash` | Model name when `GEMINI_API_KEY` is configured. |

   > **Offline / Zero-Key Mode:** When neither `OPENAI_API_KEY` nor `GEMINI_API_KEY` is set—or if an upstream API request fails or times out—TrustRAG falls back safely to its built-in **Deterministic Extractive Grounded Engine** (`extractive_grounded`).

---

## Running & Testing

- **Development server:**
  ```bash
  npm run dev
  ```
  Open [http://localhost:3000](http://localhost:3000).

- **Production build & start:**
  ```bash
  npm run build
  npm start
  ```

- **Run unit & integration test suite:**
  ```bash
  npm test
  ```

- **Lint & TypeScript typecheck:**
  ```bash
  npm run lint
  npx tsc --noEmit
  ```

---

## 5-Minute Demo Walkthrough Summary

See [`DEMO_GUIDE.md`](./DEMO_GUIDE.md) or visit `/presenter` in the running app for full word-for-word presenter notes.

1. **Overview (`/`)**: Introduce the RAG knowledge-base poisoning threat using the 4-stage pipeline contrast.
2. **Knowledge Base (`/knowledge-base`)**: Click **Load Sample Policies** and inspect a policy's chunks and SHA-256 digest.
3. **Observatory & Threat Scanner**: Open `/` for the Live RAG Security Observatory or `/scanner` to scan indexed files and active test fixtures for AI overrides and cross-document contradictions.
4. **Guided Demo Mode**: Click **Guided Demo Mode** at the top of the workspace to follow the 11-step sequence (`Load Trusted Corpus -> Ask -> Attack -> Vulnerable Baseline -> Defences -> Trace Explainability -> Run Evaluation -> Export PDF/Markdown/JSON -> Safe Reset`).
4. **Attack Lab (`/attack-lab`)**: Click **Inject Poison** on **ATK-01** (`$2,500 USD` + phishing portal overlay).
5. **Ask & Evidence (`/ask`)**: Switch pipeline to **Vulnerable Baseline** and run the same query to demonstrate hijacked answer + poisoned citation.
6. **Ask & Evidence (`/ask`)**: Switch to **Combined Defences (A+B+C)**, re-run, and inspect the **Defence Inspection Record** showing trust rejection, conflict detection, and restored `$75 USD` accuracy.
7. **Evaluation (`/evaluation`)**: Click **Run Full Evaluation Suite**, inspect the 5-mode metrics comparison, and export a **Markdown (`.md`)** report.
8. **Attack Lab (`/attack-lab`)**: Click **Reset Attack Lab & Restore Clean State** to clean overlays without altering original policies.

---

## Known Limitations

- **Lexical retrieval baseline:** Retrieval uses deterministic BM25 + coverage + title matching rather than vector embeddings; semantic synonyms without shared lexical tokens may not match.
- **Rule-based detection scope (Defence B):** Heuristic pattern detection catches overt prompt overrides (`ATK-04`) and spoofed authority language (`ATK-02`), while subtle numeric or factual contradictions (`ATK-01`, `ATK-03`) bypass Defence B alone (`33.3%` ASR in `suspicious_content_only`) and rely on **Defence A (Source Trust)** and **Defence C (Conflict Analysis)**.
- **Local JSON persistence:** State is stored in local JSON files under `data/` for portability and deterministic hackathon demos; multi-user horizontal scaling would require an external transactional database.
- **Optional external LLM non-determinism:** Enabling `OPENAI_API_KEY` or `GEMINI_API_KEY` delegates phrasing to a remote LLM (guarded by strict server-side citation checks), whereas repeatable quantitative benchmarks are best verified with the default deterministic engine.
- **Controlled evaluation boundary:** Reported metrics reflect six synthetic scenarios evaluated against the loaded corpus and do not constitute formal production security certification.
