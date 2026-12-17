import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import {
  buildChunkRecords,
  chunkTextDeterministically,
  normalizeText,
  sha256Hex,
} from "../src/lib/kb/chunker.ts";
import { extractDocumentText } from "../src/lib/kb/extractor.ts";
import {
  clearKnowledgeBase,
  deleteDocument,
  getDocumentDetail,
  ingestNormalizedDocument,
  listDocuments,
  loadVerifiedSamplePolicies,
  updateDocumentMetadata,
} from "../src/lib/kb/store.ts";
import {
  inferDocumentFileType,
  KnowledgeBaseError,
  MAX_UPLOAD_BYTES,
  sanitizeFilename,
  validateFileBufferSize,
} from "../src/lib/kb/validation.ts";

/**
 * Builds a minimal, valid single-page PDF 1.4 buffer containing a real text stream
 * so we can test server-side unpdf text extraction deterministically.
 */
function buildMinimalPdfBuffer(textLine: string): Uint8Array {
  const escaped = textLine
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
  const streamContent = `BT\n/F1 12 Tf\n72 720 Td\n(${escaped}) Tj\nET`;
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, "latin1")} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];

  let body = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, "latin1"));
    body += obj;
  }

  const xrefOffset = Buffer.byteLength(body, "latin1");
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }

  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(body + xref + trailer, "latin1"));
}

describe("Knowledge Base Validation & Chunking", () => {
  it("sanitizes filenames and validates extensions and sizes", () => {
    assert.equal(sanitizeFilename("../../etc/passwd.txt"), "passwd.txt");
    assert.equal(inferDocumentFileType("policy.pdf", "application/pdf"), "pdf");
    assert.equal(inferDocumentFileType("notes.md", ""), "md");

    assert.throws(
      () => inferDocumentFileType("payload.exe", "application/octet-stream"),
      (err: unknown) =>
        err instanceof KnowledgeBaseError &&
        err.code === "UNSUPPORTED_FILE_EXTENSION",
    );

    assert.throws(
      () => validateFileBufferSize(0, "empty.txt"),
      (err: unknown) =>
        err instanceof KnowledgeBaseError && err.code === "EMPTY_FILE",
    );

    assert.throws(
      () => validateFileBufferSize(MAX_UPLOAD_BYTES + 1, "huge.pdf"),
      (err: unknown) =>
        err instanceof KnowledgeBaseError && err.code === "FILE_TOO_LARGE",
    );
  });

  it("chunks normalized text deterministically with stable offsets and SHA-256 digests", () => {
    const raw =
      "Paragraph one covers corporate gift limits.\r\n\r\n" +
      "Employees may offer gifts up to 75 dollars without VP approval. ".repeat(14) +
      "\n\nParagraph three defines escalation paths to compliance-desk@acorn.example.";

    const normalized = normalizeText(raw);
    const runA = chunkTextDeterministically(normalized);
    const runB = chunkTextDeterministically(normalized);

    assert.ok(runA.length >= 2, "expected multiple deterministic chunks");
    assert.deepEqual(runA, runB);

    for (let i = 0; i < runA.length; i += 1) {
      const slice = runA[i];
      assert.equal(slice.chunkIndex, i);
      assert.equal(
        normalized.slice(slice.startOffset, slice.endOffset),
        slice.content,
      );
      assert.equal(slice.sha256, sha256Hex(slice.content));
    }

    const records = buildChunkRecords({
      documentId: "doc_abcdef123456",
      documentShaPrefix: "abcdef123456",
      documentTitle: "Gift Policy",
      sourceName: "gift.md",
      trustTier: "verified_internal",
      slices: runA,
    });
    assert.equal(records[0].trustScore, 1.0);
    assert.match(records[0].id, /^chk_abcdef123456_000_/);
  });
});

describe("Server-Side Text Extraction", () => {
  it("extracts text from a valid PDF buffer via unpdf", async () => {
    const pdfBytes = buildMinimalPdfBuffer(
      "Acorn Corp Gift Limit is 75 USD without VP approval.",
    );
    const extracted = await extractDocumentText({
      bytes: pdfBytes,
      fileType: "pdf",
      sourceName: "gift_policy.pdf",
    });

    assert.equal(extracted.extractionMethod, "pdf_unpdf");
    assert.equal(extracted.pageCount, 1);
    assert.match(extracted.normalizedText, /Acorn Corp Gift Limit is 75 USD/);
  });

  it("rejects spoofed PDFs, binary text files, and empty content", async () => {
    await assert.rejects(
      () =>
        extractDocumentText({
          bytes: new TextEncoder().encode("Not actually a PDF"),
          fileType: "pdf",
          sourceName: "fake.pdf",
        }),
      (err: unknown) =>
        err instanceof KnowledgeBaseError && err.code === "INVALID_PDF_HEADER",
    );

    await assert.rejects(
      () =>
        extractDocumentText({
          bytes: new Uint8Array([0x41, 0x00, 0x42, 0x43]),
          fileType: "txt",
          sourceName: "binary.txt",
        }),
      (err: unknown) =>
        err instanceof KnowledgeBaseError &&
        err.code === "BINARY_TEXT_REJECTED",
    );

    await assert.rejects(
      () =>
        extractDocumentText({
          bytes: new TextEncoder().encode("   \n\t  "),
          fileType: "txt",
          sourceName: "blank.txt",
        }),
      (err: unknown) =>
        err instanceof KnowledgeBaseError &&
        err.code === "EMPTY_EXTRACTED_TEXT",
    );
  });
});

describe("Knowledge Base Persistence & CRUD", () => {
  let tempDir = "";

  before(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "trustrag-kb-test-"));
    process.env.TRUSTRAG_DATA_DIR = tempDir;
    await clearKnowledgeBase();
  });

  after(async () => {
    delete process.env.TRUSTRAG_DATA_DIR;
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("ingests, inspects, updates trust tier, rejects duplicates, and deletes documents", async () => {
    const sampleText =
      "Acorn Corp Expense Reimbursement Policy requires receipts within 14 calendar days via the internal portal.";

    const created = await ingestNormalizedDocument({
      title: "Expense Reimbursement Policy",
      sourceName: "expense_policy.txt",
      fileType: "txt",
      trustTier: "external_untrusted",
      normalizedText: sampleText,
      extractionMethod: "utf8_text",
    });

    assert.equal(created.document.chunkCount, 1);
    assert.equal(created.chunks[0].trustScore, 0.3);

    // Duplicate digest rejected
    await assert.rejects(
      () =>
        ingestNormalizedDocument({
          title: "Duplicate Policy",
          sourceName: "duplicate.txt",
          fileType: "txt",
          trustTier: "verified_internal",
          normalizedText: sampleText,
          extractionMethod: "utf8_text",
        }),
      (err: unknown) =>
        err instanceof KnowledgeBaseError && err.code === "DUPLICATE_DOCUMENT",
    );

    // Update trust tier propagates to chunks
    const updated = await updateDocumentMetadata(created.document.id, {
      trustTier: "verified_internal",
    });
    assert.equal(updated.document.trustTier, "verified_internal");
    assert.equal(updated.chunks[0].trustScore, 1.0);

    // Detail and listing match
    const fetched = await getDocumentDetail(created.document.id);
    assert.ok(fetched);
    assert.equal(fetched.document.sha256, created.document.sha256);

    const list = await listDocuments({ trustTier: "verified_internal" });
    assert.equal(list.documents.length, 1);
    assert.equal(list.summary.totalChunks, 1);

    // Delete removes document cleanly
    const deleted = await deleteDocument(created.document.id);
    assert.equal(deleted, true);
    assert.equal(await getDocumentDetail(created.document.id), null);

    // Load verified samples idempotently
    const firstLoad = await loadVerifiedSamplePolicies();
    assert.equal(firstLoad.added.length, 2);
    const secondLoad = await loadVerifiedSamplePolicies();
    assert.equal(secondLoad.added.length, 0);
    assert.equal(secondLoad.skipped, 2);
  });
});
