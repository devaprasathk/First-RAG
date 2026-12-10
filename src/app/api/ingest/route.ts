import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServer, isSupabaseConfigured } from "@/lib/supabase";
import {
  classifyDocumentMetadata,
  embedTexts,
  extractHandwrittenNoteAndTag,
} from "@/lib/gemini";
import { chunkPageText, extractPdfPages } from "@/lib/pdf";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured. Add env vars in .env.local." },
      { status: 503 }
    );
  }

  try {
    const formData = await req.formData();
    const workspaceId = String(formData.get("workspaceId") ?? "").trim();
    const file = formData.get("file");
    const subjectOverride = String(formData.get("subject") ?? "").trim();
    const unitOverride = String(formData.get("unit") ?? "").trim();

    if (!workspaceId) {
      return NextResponse.json(
        { error: "workspaceId is required." },
        { status: 400 }
      );
    }

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please attach a PDF or handwritten note image." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (buffer.length === 0) {
      return NextResponse.json(
        { error: "Uploaded file is empty." },
        { status: 400 }
      );
    }

    // SHA-256 deduplication per workspace
    const sha256Hash = createHash("sha256").update(buffer).digest("hex");
    const supabase = createSupabaseServer();

    const { data: existingFile } = await supabase
      .from("files")
      .select("*")
      .eq("workspace_id", workspaceId)
      .eq("sha256_hash", sha256Hash)
      .maybeSingle();

    if (existingFile) {
      return NextResponse.json({
        duplicate: true,
        file: existingFile,
        message: "This exact file is already indexed in your workspace.",
      });
    }

    const mimeType = file.type || "";
    const originalName = file.name || "Shared_Note";
    const isPdf =
      mimeType === "application/pdf" ||
      originalName.toLowerCase().endsWith(".pdf");
    const isImage = mimeType.startsWith("image/");

    if (!isPdf && !isImage) {
      return NextResponse.json(
        { error: "Unsupported file type. Upload a PDF or image (PNG/JPG/WEBP)." },
        { status: 415 }
      );
    }

    let cleanTitle = originalName.replace(/\.[^.]+$/, "");
    let subject = subjectOverride || "General";
    let unit: string | null = unitOverride || null;
    let pageCount = 1;
    let ocrLowConfidence = false;
    const pageChunks: Array<{ pageNumber: number; content: string }> = [];

    if (isPdf) {
      const pdfResult = await extractPdfPages(buffer);
      pageCount = pdfResult.pageCount;

      if (pdfResult.pages.length === 0) {
        return NextResponse.json(
          {
            error:
              "No selectable text found in this PDF (it may be scanned). Please share/upload photos of the pages for Gemini Vision OCR.",
          },
          { status: 422 }
        );
      }

      const tags = await classifyDocumentMetadata(
        pdfResult.combinedSample,
        originalName
      );
      cleanTitle = tags.cleanTitle || cleanTitle;
      subject = subjectOverride || tags.subject || "General";
      unit = unitOverride || tags.unit || null;

      for (const page of pdfResult.pages) {
        const slices = chunkPageText(page.text);
        for (const slice of slices) {
          pageChunks.push({
            pageNumber: page.pageNumber,
            content: slice,
          });
        }
      }
    } else {
      const base64 = buffer.toString("base64");
      const ocr = await extractHandwrittenNoteAndTag(
        base64,
        mimeType || "image/jpeg",
        originalName
      );

      cleanTitle = ocr.cleanTitle || cleanTitle;
      subject = subjectOverride || ocr.subject || "General";
      unit = unitOverride || ocr.unit || null;
      ocrLowConfidence = ocr.lowConfidence;

      if (!ocr.ocrText.trim()) {
        return NextResponse.json(
          {
            error:
              "Could not read any text from this image. Try a clearer photo with better lighting.",
          },
          { status: 422 }
        );
      }

      const slices = chunkPageText(ocr.ocrText);
      for (const slice of slices) {
        pageChunks.push({
          pageNumber: 1,
          content: slice,
        });
      }
    }

    if (pageChunks.length === 0) {
      return NextResponse.json(
        { error: "No indexable text chunks could be extracted." },
        { status: 422 }
      );
    }

    // Generate 768-dim embeddings via Gemini Embedding 001
    const embeddings = await embedTexts(pageChunks.map((c) => c.content));

    // Insert file metadata row
    const { data: insertedFile, error: fileError } = await supabase
      .from("files")
      .insert({
        workspace_id: workspaceId,
        sha256_hash: sha256Hash,
        original_name: originalName,
        clean_title: cleanTitle,
        subject,
        unit,
        page_count: pageCount,
        ocr_low_confidence: ocrLowConfidence,
      })
      .select("*")
      .single();

    if (fileError || !insertedFile) {
      return NextResponse.json(
        { error: fileError?.message ?? "Failed to save file metadata." },
        { status: 500 }
      );
    }

    // Insert chunks in batches
    const chunkRows = pageChunks.map((c, idx) => ({
      file_id: insertedFile.id,
      workspace_id: workspaceId,
      page_number: c.pageNumber,
      content: c.content,
      embedding: embeddings[idx],
    }));

    const batchSize = 50;
    for (let i = 0; i < chunkRows.length; i += batchSize) {
      const batch = chunkRows.slice(i, i + batchSize);
      const { error: chunkError } = await supabase.from("chunks").insert(batch);
      if (chunkError) {
        // Rollback file row on chunk insert failure
        await supabase.from("files").delete().eq("id", insertedFile.id);
        return NextResponse.json(
          { error: `Failed to store chunks: ${chunkError.message}` },
          { status: 500 }
        );
      }
    }

    return NextResponse.json(
      {
        duplicate: false,
        file: insertedFile,
        chunksIndexed: chunkRows.length,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Ingestion failed." },
      { status: 500 }
    );
  }
}
