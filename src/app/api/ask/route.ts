import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServer, isSupabaseConfigured } from "@/lib/supabase";
import { embedTexts } from "@/lib/gemini";
import { streamGroundedRagAnswer } from "@/lib/groq";
import { stripPersonalMetadata } from "@/lib/utils";
import type { ChunkMatch } from "@/lib/types";

export const maxDuration = 30;

export async function POST(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      question?: string;
      subject?: string;
      history?: Array<{ role: "user" | "assistant"; content: string }>;
    };

    const workspaceId = (body.workspaceId ?? "").trim();
    const rawQuestion = (body.question ?? "").trim();
    const subject =
      body.subject && body.subject !== "All" ? body.subject.trim() : null;

    if (!workspaceId || !rawQuestion) {
      return NextResponse.json(
        { error: "workspaceId and question are required." },
        { status: 400 }
      );
    }

    const sanitizedQuestion = stripPersonalMetadata(rawQuestion);
    const [queryEmbedding] = await embedTexts([sanitizedQuestion]);

    const supabase = createSupabaseServer();
    const { data, error } = await supabase.rpc("match_chunks_hybrid", {
      p_workspace_id: workspaceId,
      p_query_text: sanitizedQuestion,
      p_query_embedding: queryEmbedding,
      p_subject: subject,
      p_match_count: 8,
      p_rrf_k: 60,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const matches = (data ?? []) as ChunkMatch[];
    // Filter out very weak vector-only noise if no FTS match exists
    const relevantMatches = matches.filter(
      (m) => m.fts_rank > 0 || m.similarity >= 0.35
    );

    if (relevantMatches.length === 0) {
      return new Response("Not found in your class notes.", {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "X-CiteMind-Sources": encodeURIComponent("[]"),
        },
      });
    }

    const uniqueSources = Array.from(
      new Map(
        relevantMatches.map((m) => [
          `${m.clean_title}::${m.page_number}`,
          { cleanTitle: m.clean_title, pageNumber: m.page_number },
        ])
      ).values()
    );

    const groqStream = await streamGroundedRagAnswer({
      question: sanitizedQuestion,
      chunks: relevantMatches,
      history: body.history,
    });

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        try {
          let totalBytes = 0;
          const MAX_BYTES = 95 * 1024; // Low-bandwidth constraint: < 100 KB
          for await (const chunk of groqStream) {
            const delta = chunk.choices[0]?.delta?.content ?? "";
            if (delta) {
              const encoded = encoder.encode(delta);
              if (totalBytes + encoded.byteLength > MAX_BYTES) {
                break;
              }
              totalBytes += encoded.byteLength;
              controller.enqueue(encoded);
            }
          }
          controller.close();
        } catch (err) {
          controller.error(err);
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-CiteMind-Sources": encodeURIComponent(JSON.stringify(uniqueSources)),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to answer question." },
      { status: 500 }
    );
  }
}
