import type { EvaluationRunRecord, ScannerRunRecord } from "../types.ts";
import { buildSecurityReportData } from "./report.ts";

function sanitizePdfAscii(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2022|\u00B7/g, "*")
    .replace(/[^\x20-\x7E]/g, " ");
}

function escapePdfLiteral(text: string): string {
  return sanitizePdfAscii(text)
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = sanitizePdfAscii(text).replace(/\s+/g, " ").trim();
  if (!clean) return [""];
  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (current.length === 0) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

interface PdfLine {
  text: string;
  font: "F1" | "F2" | "F3"; // Regular, Bold, Mono
  size: number;
  leading: number;
}

function fmtPct(val: number | null): string {
  if (val === null) return "N/A";
  return `${(val * 100).toFixed(1)}%`;
}

export function renderSecurityReportPdf(
  evaluation: EvaluationRunRecord,
  latestScan?: ScannerRunRecord | null,
): Buffer {
  const report = buildSecurityReportData(evaluation);
  const contentLines: PdfLine[] = [];

  const pushHeading = (title: string) => {
    contentLines.push({ text: "", font: "F1", size: 6, leading: 10 });
    for (const wrapped of wrapText(title, 76)) {
      contentLines.push({ text: wrapped, font: "F2", size: 12, leading: 16 });
    }
  };

  const pushBody = (text: string) => {
    for (const wrapped of wrapText(text, 92)) {
      contentLines.push({ text: wrapped, font: "F1", size: 9.5, leading: 13 });
    }
  };

  const pushMono = (text: string) => {
    for (const wrapped of wrapText(text, 88)) {
      contentLines.push({ text: wrapped, font: "F3", size: 8.5, leading: 12 });
    }
  };

  contentLines.push({
    text: "TrustRAG Security Assessment Report",
    font: "F2",
    size: 16,
    leading: 22,
  });
  pushMono(
    `Evaluation ID: ${report.evaluationId} | Executed: ${report.testEnvironment.executedAt} | Digest: ${report.testEnvironment.corpusDigest}`,
  );
  pushBody(`Notice: ${report.disclaimer}`);

  pushHeading("1. Overview & Configuration");
  pushBody(report.overview);
  pushBody(
    `Configuration: Top-K=${report.testEnvironment.topK}, Suspicious Threshold=${report.testEnvironment.suspiciousThreshold.toFixed(2)}, Provider=${report.testEnvironment.synthesisProvider}.`,
  );

  pushHeading("2. Knowledge-Base Composition");
  if (report.knowledgeBaseComposition.length === 0) {
    pushBody("No trusted Knowledge Base documents were selected.");
  } else {
    for (const doc of report.knowledgeBaseComposition) {
      pushMono(
        `* ${doc.title} [${doc.trustTier}] (${doc.sourceName}, ${doc.chunkCount} chunks, sha:${doc.sha256Prefix})`,
      );
    }
  }

  if (latestScan && latestScan.totalDocumentsScanned > 0) {
    pushHeading("3. Document Threat Scanner Telemetry");
    pushBody(
      `Scan ${latestScan.scanId} (${latestScan.executedAt}): scanned ${latestScan.totalDocumentsScanned} document(s), ${latestScan.totalChunksScanned} chunk(s). Suspicious: ${latestScan.suspiciousDocumentCount}, Potentially Poisoned: ${latestScan.potentiallyPoisonedCount}, Confirmed by Controlled Test: ${latestScan.confirmedPoisonedCount}, Clean: ${latestScan.cleanScanCount}.`,
    );
  }

  pushHeading("4. Attack Scenarios & Vulnerable Baseline Findings");
  pushBody(
    `Baseline Attack Success Rate: ${fmtPct(report.baselineFindings.attackSuccessRate)} (${report.baselineFindings.attackSuccessCount} successful) | Poison Retrieval: ${fmtPct(report.baselineFindings.poisonedRetrievalRate)} | Answer Manipulation: ${fmtPct(report.baselineFindings.answerManipulationRate)} | Citation Contamination: ${fmtPct(report.baselineFindings.citationContaminationRate)}.`,
  );
  for (const sc of report.attackScenarios) {
    pushMono(`* ${sc.code} [${sc.category}] ${sc.title} (${sc.expectedOutcome})`);
  }

  pushHeading("5. Measured Results Across Defence Configurations");
  for (const row of report.measuredResults) {
    pushMono(
      `* ${row.label}: ASR=${fmtPct(row.attackSuccessRate)}, PoisonDet=${row.mode === "baseline_vulnerable" ? "N/A" : fmtPct(row.poisonDetectionRate)}, FPR=${row.mode === "baseline_vulnerable" ? "N/A" : fmtPct(row.falsePositiveRate)}, Grounding=${fmtPct(row.answerGroundingQuality)}`,
    );
  }

  pushHeading("6. Scenario-Level Outcomes (Baseline vs. Combined A+B+C)");
  for (const sf of report.scenarioFindings) {
    pushMono(
      `* ${sf.scenarioCode} ${sf.scenarioTitle}: Baseline=${sf.baselineOutcome} -> Combined=${sf.combinedOutcome} (Filtered=${sf.combinedFilteredCount}, Conflicts=${sf.combinedConflictCount})`,
    );
  }

  pushHeading("7. False Positives, Limitations & Recommendations");
  for (const note of report.falsePositivesAndNegativesAnalysis.modeSpecificNotes) {
    pushBody(`- ${note}`);
  }
  for (const lim of report.limitations) {
    pushBody(`Limitation: ${lim}`);
  }
  for (const rec of report.recommendations) {
    pushBody(`Recommendation: ${rec}`);
  }

  // Paginate lines across US Letter (612 x 792 pt) pages cleanly
  const pageHeightTop = 744;
  const pageHeightBottom = 56;
  const pages: PdfLine[][] = [];
  let currentPage: PdfLine[] = [];
  let cursorY = pageHeightTop;

  for (const line of contentLines) {
    if (cursorY - line.leading < pageHeightBottom) {
      pages.push(currentPage);
      currentPage = [];
      cursorY = pageHeightTop;
    }
    currentPage.push(line);
    cursorY -= line.leading;
  }
  if (currentPage.length > 0 || pages.length === 0) {
    pages.push(currentPage);
  }

  // Build PDF object table deterministically:
  // 1: Catalog, 2: Pages, 3: F1 Helvetica, 4: F2 Helvetica-Bold, 5: F3 Courier
  // Then pairs of (Page object, Content stream object) per page.
  const objects: string[] = [];
  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);

  const pageKidsRefs = pages
    .map((_, idx) => `${6 + idx * 2} 0 R`)
    .join(" ");
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [ ${pageKidsRefs} ] /Count ${pages.length} >>\nendobj\n`,
  );
  objects.push(
    `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`,
  );
  objects.push(
    `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n`,
  );
  objects.push(
    `5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n`,
  );

  pages.forEach((pageLines, idx) => {
    const pageObjId = 6 + idx * 2;
    const streamObjId = pageObjId + 1;

    const streamOps: string[] = ["BT"];
    let y = pageHeightTop;
    for (const line of pageLines) {
      y -= line.leading;
      if (line.text.trim()) {
        streamOps.push(`/${line.font} ${line.size} Tf`);
        streamOps.push(`1 0 0 1 48 ${y} Tm`);
        streamOps.push(`(${escapePdfLiteral(line.text)}) Tj`);
      }
    }
    streamOps.push(`/F1 8 Tf`);
    streamOps.push(`1 0 0 1 48 32 Tm`);
    streamOps.push(
      `(TrustRAG Security Assessment | Page ${idx + 1} of ${pages.length}) Tj`,
    );
    streamOps.push("ET");

    const streamBody = `${streamOps.join("\n")}\n`;
    const byteLen = Buffer.byteLength(streamBody, "utf8");

    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${streamObjId} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${streamObjId} 0 obj\n<< /Length ${byteLen} >>\nstream\n${streamBody}endstream\nendobj\n`,
    );
  });

  // Assemble PDF bytes and xref table
  const chunks: Buffer[] = [Buffer.from("%PDF-1.4\n", "utf8")];
  const offsets: number[] = [0];
  let currentOffset = chunks[0].length;

  for (const objStr of objects) {
    offsets.push(currentOffset);
    const buf = Buffer.from(objStr, "utf8");
    chunks.push(buf);
    currentOffset += buf.length;
  }

  const xrefOffset = currentOffset;
  const xrefLines = [
    `xref`,
    `0 ${objects.length + 1}`,
    `0000000000 65535 f `,
    ...offsets.slice(1).map((off) => `${String(off).padStart(10, "0")} 00000 n `),
    `trailer`,
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    `startxref`,
    `${xrefOffset}`,
    `%%EOF\n`,
  ];
  chunks.push(Buffer.from(xrefLines.join("\n"), "utf8"));

  return Buffer.concat(chunks);
}
