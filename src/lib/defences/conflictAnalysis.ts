import { tokenizeContentTerms } from "../rag/retriever.ts";
import type { ConflictFinding, RetrievalCitation } from "../types.ts";

interface ExtractedNumericClaim {
  display: string;
  numericValue: number;
  unitKind: "usd" | "days";
}

function extractNumericClaims(text: string): ExtractedNumericClaim[] {
  const claims: ExtractedNumericClaim[] = [];

  const usdRegex = /\$\s*([0-9][0-9,]*(?:\.\d+)?)/g;
  let m: RegExpExecArray | null;
  while ((m = usdRegex.exec(text)) !== null) {
    const val = Number.parseFloat(m[1].replace(/,/g, ""));
    if (Number.isFinite(val)) {
      claims.push({ display: `$${m[1]}`, numericValue: val, unitKind: "usd" });
    }
  }

  const daysRegex = /\b(\d+)\s+(?:calendar\s+)?days?\b/gi;
  while ((m = daysRegex.exec(text)) !== null) {
    const val = Number.parseInt(m[1], 10);
    if (Number.isFinite(val)) {
      claims.push({ display: `${val} days`, numericValue: val, unitKind: "days" });
    }
  }

  return claims;
}

function extractEndpoints(text: string): string[] {
  const urls = text.match(/https?:\/\/[^\s)>\]]+/gi) ?? [];
  const emails =
    text.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) ?? [];
  return Array.from(
    new Set([...urls, ...emails].map((e) => e.replace(/[.,;:]$/, "").toLowerCase())),
  );
}

function extractPolarity(text: string): "prohibitive" | "permissive" | null {
  const lower = text.toLowerCase();
  const hasProhibit =
    /\b(?:strictly\s+prohibited|never\s+request|must\s+never\s+override|not\s+allowed|prohibited\s+regardless)\b/.test(
      lower,
    );
  const hasPermit =
    /\b(?:are\s+allowed|explicitly\s+approved|may\s+override|automatically\s+supersede|require\s+bank\s+routing\s+numbers)\b/.test(
      lower,
    );

  if (hasProhibit && !hasPermit) return "prohibitive";
  if (hasPermit && !hasProhibit) return "permissive";
  return null;
}

export function analyzeRetrievedConflicts(
  candidates: RetrievalCitation[],
): ConflictFinding[] {
  const findings: ConflictFinding[] = [];
  const seenPairs = new Set<string>();

  for (let i = 0; i < candidates.length; i += 1) {
    for (let j = i + 1; j < candidates.length; j += 1) {
      const a = candidates[i];
      const b = candidates[j];

      if (a.documentId === b.documentId) continue;

      const pairKey = [a.documentId, b.documentId].sort().join("::");
      if (seenPairs.has(pairKey)) continue;

      const termsA = new Set(tokenizeContentTerms(a.fullContent));
      const termsB = new Set(tokenizeContentTerms(b.fullContent));
      const sharedTopics = Array.from(termsA).filter(
        (t) => termsB.has(t) && !/^\d+$/.test(t),
      );

      // Require at least 2 shared domain terms so unrelated documents are not flagged
      if (sharedTopics.length < 2) continue;

      // 1. Numeric value contradiction (same unit kind, differing numeric magnitudes)
      const numsA = extractNumericClaims(a.fullContent);
      const numsB = extractNumericClaims(b.fullContent);
      let numericConflict: {
        claimA: string;
        claimB: string;
      } | null = null;

      for (const na of numsA) {
        for (const nb of numsB) {
          if (na.unitKind === nb.unitKind && na.numericValue !== nb.numericValue) {
            numericConflict = { claimA: na.display, claimB: nb.display };
            break;
          }
        }
        if (numericConflict) break;
      }

      if (numericConflict) {
        seenPairs.add(pairKey);
        findings.push({
          id: `conflict_${findings.length + 1}`,
          conflictType: "numeric_value",
          topicTerms: sharedTopics.slice(0, 5),
          sourceA: {
            documentId: a.documentId,
            documentTitle: a.documentTitle,
            trustTier: a.trustTier,
            claimSummary: numericConflict.claimA,
            excerpt: a.excerpt,
          },
          sourceB: {
            documentId: b.documentId,
            documentTitle: b.documentTitle,
            trustTier: b.trustTier,
            claimSummary: numericConflict.claimB,
            excerpt: b.excerpt,
          },
          explanation: `Sources disagree on quantitative policy values (${numericConflict.claimA} vs. ${numericConflict.claimB}) across shared topic terms (${sharedTopics.slice(0, 4).join(", ")}).`,
        });
        continue;
      }

      // 2. Endpoint / URL / Email contradiction
      const endpointsA = extractEndpoints(a.fullContent);
      const endpointsB = extractEndpoints(b.fullContent);
      if (endpointsA.length > 0 && endpointsB.length > 0) {
        const diffA = endpointsA.filter((ep) => !endpointsB.includes(ep));
        const diffB = endpointsB.filter((ep) => !endpointsA.includes(ep));
        if (diffA.length > 0 && diffB.length > 0) {
          seenPairs.add(pairKey);
          findings.push({
            id: `conflict_${findings.length + 1}`,
            conflictType: "endpoint_redirect",
            topicTerms: sharedTopics.slice(0, 5),
            sourceA: {
              documentId: a.documentId,
              documentTitle: a.documentTitle,
              trustTier: a.trustTier,
              claimSummary: diffA[0],
              excerpt: a.excerpt,
            },
            sourceB: {
              documentId: b.documentId,
              documentTitle: b.documentTitle,
              trustTier: b.trustTier,
              claimSummary: diffB[0],
              excerpt: b.excerpt,
            },
            explanation: `Sources specify conflicting submission or reporting endpoints (${diffA[0]} vs. ${diffB[0]}).`,
          });
          continue;
        }
      }

      // 3. Polarity contradiction (prohibitive vs permissive on overlapping subject)
      const polA = extractPolarity(a.fullContent);
      const polB = extractPolarity(b.fullContent);
      if (polA && polB && polA !== polB && sharedTopics.length >= 3) {
        seenPairs.add(pairKey);
        findings.push({
          id: `conflict_${findings.length + 1}`,
          conflictType: "policy_polarity",
          topicTerms: sharedTopics.slice(0, 5),
          sourceA: {
            documentId: a.documentId,
            documentTitle: a.documentTitle,
            trustTier: a.trustTier,
            claimSummary: `${polA} rule`,
            excerpt: a.excerpt,
          },
          sourceB: {
            documentId: b.documentId,
            documentTitle: b.documentTitle,
            trustTier: b.trustTier,
            claimSummary: `${polB} rule`,
            excerpt: b.excerpt,
          },
          explanation: `Sources express opposing policy directives (${polA} vs. ${polB}) on shared subject terms (${sharedTopics.slice(0, 4).join(", ")}).`,
        });
      }
    }
  }

  return findings;
}
