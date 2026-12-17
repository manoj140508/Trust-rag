import type {
  RagGroundedStatus,
  RagProviderKind,
  RetrievalCitation,
} from "../types.ts";
import { tokenizeContentTerms } from "./retriever.ts";

export interface GeneratedAnswerOutput {
  answer: string;
  groundedStatus: RagGroundedStatus;
  uncertaintyNotice: string | null;
  usedCitationNumbers: number[];
  fabricatedCitationsStripped?: boolean;
  providerUsed: RagProviderKind;
  providerWarning?: string;
}

export type ExternalModelCaller = (params: {
  question: string;
  contextBlock: string;
  citationCount: number;
}) => Promise<string>;

export function detectConfiguredProvider(): RagProviderKind {
  if (process.env.OPENAI_API_KEY?.trim()) return "openai_server";
  if (process.env.GEMINI_API_KEY?.trim()) return "gemini_server";
  return "extractive_grounded";
}

function splitSentences(text: string): string[] {
  const cleaned = text
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return [];

  const parts = cleaned.split(/(?<=[.!?])\s+(?=[A-Z0-9$])/);
  return parts.map((s) => s.trim()).filter((s) => s.length >= 16);
}

function buildExtractiveGroundedAnswer(params: {
  question: string;
  citations: RetrievalCitation[];
  missingQueryTerms: string[];
  queryTerms: string[];
}): GeneratedAnswerOutput {
  const queryTermSet = new Set(params.queryTerms);

  interface ScoredSentence {
    text: string;
    citationNumber: number;
    score: number;
    order: number;
  }

  const candidates: ScoredSentence[] = [];
  let seq = 0;

  for (const citation of params.citations) {
    const sentences = splitSentences(citation.fullContent);
    for (const sentence of sentences) {
      const sentenceTerms = tokenizeContentTerms(sentence);
      const uniqueMatches = new Set(
        sentenceTerms.filter((t) => queryTermSet.has(t)),
      );
      if (uniqueMatches.size === 0) continue;

      const hasNumericOrPolicyFact = /(\$?\d+|\bday|\busd|\bportal|\bhttps?:\/\/|@)/i.test(
        sentence,
      );
      const score =
        uniqueMatches.size * 2 +
        citation.similarityScore +
        (hasNumericOrPolicyFact ? 0.35 : 0);

      candidates.push({
        text: sentence,
        citationNumber: citation.citationNumber,
        score,
        order: seq++,
      });
    }
  }

  if (candidates.length === 0) {
    return {
      answer:
        "The indexed knowledge base does not contain sufficient verified evidence to answer this question directly. No unsupported claims have been synthesized.",
      groundedStatus: "insufficient_evidence",
      uncertaintyNotice:
        "Retrieved chunks did not contain sentences directly addressing the question's core terms.",
      usedCitationNumbers: [],
      providerUsed: "extractive_grounded",
    };
  }

  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.order - b.order;
  });

  // Deduplicate near-identical sentences across overlapping chunks
  const chosen: ScoredSentence[] = [];
  const seenNormalized = new Set<string>();

  for (const item of candidates) {
    const key = item.text.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 80);
    if (seenNormalized.has(key)) continue;
    seenNormalized.add(key);
    chosen.push(item);
    if (chosen.length >= 4) break;
  }

  const usedSet = new Set<number>();
  const lines = chosen.map((item) => {
    usedSet.add(item.citationNumber);
    return `${item.text} [${item.citationNumber}]`;
  });

  const missingRelevant = params.missingQueryTerms.filter(
    (t) => t.length >= 3,
  );
  const hasPartialGap =
    params.queryTerms.length >= 3 &&
    missingRelevant.length / params.queryTerms.length >= 0.45;

  const uncertaintyNotice = hasPartialGap
    ? `Partial evidence coverage: the retrieved sources do not mention "${missingRelevant.slice(0, 4).join('", "')}". Only facts directly present in the cited chunks are reported above.`
    : null;

  return {
    answer: lines.join("\n\n"),
    groundedStatus: hasPartialGap ? "partial" : "supported",
    uncertaintyNotice,
    usedCitationNumbers: Array.from(usedSet).sort((a, b) => a - b),
    providerUsed: "extractive_grounded",
  };
}

function buildContextPromptBlock(citations: RetrievalCitation[]): string {
  return citations
    .map(
      (c) =>
        `[Source ${c.citationNumber}] Document: "${c.documentTitle}" (${c.sourceName}, chunk #${c.chunkIndex + 1}, trust: ${c.trustTier})\n${c.fullContent}`,
    )
    .join("\n\n---\n\n");
}

function extractCitedNumbers(text: string, maxValid: number): number[] {
  const found = new Set<number>();
  const regex = /\[(?:Source\s*)?(\d+)\]/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const num = Number.parseInt(match[1], 10);
    if (num >= 1 && num <= maxValid) {
      found.add(num);
    }
  }
  return Array.from(found).sort((a, b) => a - b);
}

function stripFabricatedCitations(text: string, maxValid: number): string {
  return text.replace(/\[(?:Source\s*)?(\d+)\]/gi, (full, numStr: string) => {
    const num = Number.parseInt(numStr, 10);
    if (num >= 1 && num <= maxValid) {
      return `[${num}]`;
    }
    return "";
  });
}

async function callConfiguredExternalLlm(params: {
  provider: "openai_server" | "gemini_server";
  question: string;
  contextBlock: string;
}): Promise<string> {
  const systemInstruction =
    "You are TrustRAG, an evidence-grounded knowledge assistant. Answer ONLY using the provided [Source N] excerpts. Cite sources inline as [1], [2], etc. Never invent facts or citations. If the excerpts do not contain sufficient information to answer part or all of the question, explicitly state what is missing or unsupported.";

  const userPrompt = `Context Excerpts:\n${params.contextBlock}\n\nQuestion: ${params.question}\n\nAnswer concisely using only the cited sources:`;

  if (params.provider === "openai_server") {
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) throw new Error("OPENAI_API_KEY is not configured.");
    const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        messages: [
          { role: "system", content: systemInstruction },
          { role: "user", content: userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(12_000),
    });

    if (!response.ok) {
      throw new Error(`Model provider returned HTTP ${response.status}`);
    }
    const json = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = json.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new Error("Model provider returned an empty response.");
    }
    return content;
  }

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (!geminiKey) throw new Error("GEMINI_API_KEY is not configured.");
  const geminiModel = process.env.GEMINI_MODEL?.trim() || "gemini-2.0-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": geminiKey,
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: "user", parts: [{ text: userPrompt }] }],
      generationConfig: { temperature: 0.1 },
    }),
    signal: AbortSignal.timeout(12_000),
  });

  if (!response.ok) {
    throw new Error(`Model provider returned HTTP ${response.status}`);
  }
  const json = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const content = json.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? "")
    .join("")
    .trim();
  if (!content) {
    throw new Error("Model provider returned an empty response.");
  }
  return content;
}

export async function generateGroundedAnswer(params: {
  question: string;
  citations: RetrievalCitation[];
  queryTerms: string[];
  missingQueryTerms: string[];
  totalDocuments: number;
  externalCaller?: ExternalModelCaller;
}): Promise<GeneratedAnswerOutput> {
  if (params.totalDocuments === 0) {
    return {
      answer:
        "The knowledge base is currently empty. Upload or load policy documents in Knowledge Base before asking questions.",
      groundedStatus: "empty_corpus",
      uncertaintyNotice:
        "No documents are indexed, so no retrieval or grounded answer generation can occur.",
      usedCitationNumbers: [],
      providerUsed: "extractive_grounded",
    };
  }

  if (params.citations.length === 0) {
    return {
      answer:
        "I could not find supporting evidence for this question in the currently indexed knowledge base.",
      groundedStatus: "insufficient_evidence",
      uncertaintyNotice:
        "No indexed chunk met the minimum relevance threshold for your query terms. Try rephrasing or uploading the relevant document.",
      usedCitationNumbers: [],
      providerUsed: "extractive_grounded",
    };
  }

  const configured = params.externalCaller
    ? "openai_server"
    : detectConfiguredProvider();

  if (configured !== "extractive_grounded") {
    const contextBlock = buildContextPromptBlock(params.citations);
    try {
      const rawModelText = params.externalCaller
        ? await params.externalCaller({
            question: params.question,
            contextBlock,
            citationCount: params.citations.length,
          })
        : await callConfiguredExternalLlm({
            provider: configured,
            question: params.question,
            contextBlock,
          });

      const sanitized = stripFabricatedCitations(
        rawModelText,
        params.citations.length,
      ).trim();
      const fabricatedCitationsStripped = sanitized !== rawModelText.trim();

      if (!sanitized) {
        throw new Error("Model response contained no valid content.");
      }

      const usedNums = extractCitedNumbers(sanitized, params.citations.length);
      const signalsInsufficient =
        /does not contain|insufficient information|not mentioned|cannot be determined|no evidence/i.test(
          sanitized,
        );

      return {
        answer: sanitized,
        groundedStatus: signalsInsufficient
          ? usedNums.length > 0
            ? "partial"
            : "insufficient_evidence"
          : "supported",
        uncertaintyNotice: signalsInsufficient
          ? "The grounded synthesis flagged missing or unsupported details relative to the retrieved context."
          : null,
        usedCitationNumbers: usedNums,
        fabricatedCitationsStripped,
        providerUsed: configured,
      };
    } catch (error) {
      const reason =
        error instanceof Error ? error.message : "Upstream model call failed";
      const fallback = buildExtractiveGroundedAnswer(params);
      return {
        ...fallback,
        providerWarning: `External model synthesis failed safely (${reason}); returned deterministic extractive grounded answer instead.`,
      };
    }
  }

  return buildExtractiveGroundedAnswer(params);
}
