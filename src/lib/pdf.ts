import { PDFParse } from "pdf-parse";
import { stripPersonalMetadata } from "./utils";

export interface ExtractedPage {
  pageNumber: number;
  text: string;
}

export interface PdfExtractionResult {
  pageCount: number;
  pages: ExtractedPage[];
  combinedSample: string;
}

/**
 * Local PDF text extraction using pdf-parse (zero API cost).
 * Strips personal metadata from each page before chunking/embedding.
 */
export async function extractPdfPages(buffer: Buffer): Promise<PdfExtractionResult> {
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    const pages: ExtractedPage[] = (result.pages ?? [])
      .map((p) => ({
        pageNumber: p.num,
        text: stripPersonalMetadata(p.text ?? ""),
      }))
      .filter((p) => p.text.length > 0);

    const combinedSample = pages
      .slice(0, 3)
      .map((p) => `[Page ${p.pageNumber}]\n${p.text}`)
      .join("\n\n")
      .slice(0, 3000);

    return {
      pageCount: result.total || pages.length || 1,
      pages,
      combinedSample,
    };
  } finally {
    await parser.destroy();
  }
}

/**
 * Split page text into overlapping chunks while preserving page numbers
 * for exact `[Filename, Page X]` citations.
 */
export function chunkPageText(
  text: string,
  maxChars = 1100,
  overlap = 150
): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  const chunks: string[] = [];
  let start = 0;

  while (start < cleaned.length) {
    let end = Math.min(start + maxChars, cleaned.length);
    if (end < cleaned.length) {
      const lastBreak = Math.max(
        cleaned.lastIndexOf("\n", end),
        cleaned.lastIndexOf(". ", end),
        cleaned.lastIndexOf(" ", end)
      );
      if (lastBreak > start + Math.floor(maxChars * 0.5)) {
        end = lastBreak + 1;
      }
    }

    const slice = cleaned.slice(start, end).trim();
    if (slice) chunks.push(slice);
    if (end >= cleaned.length) break;
    start = Math.max(0, end - overlap);
  }

  return chunks;
}
