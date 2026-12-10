import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServer, isSupabaseConfigured } from "@/lib/supabase";
import { generateUnitSummaryAndQuiz } from "@/lib/groq";
import type { ChunkMatch } from "@/lib/types";

export const maxDuration = 45;

export async function GET(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(req.url);
  const workspaceId = searchParams.get("workspaceId")?.trim();

  if (!workspaceId) {
    return NextResponse.json(
      { error: "workspaceId is required." },
      { status: 400 }
    );
  }

  const supabase = createSupabaseServer();
  const { data, error } = await supabase
    .from("cached_summaries")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ summaries: data ?? [] });
}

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
      subject?: string;
      unit?: string;
      forceRefresh?: boolean;
    };

    const workspaceId = (body.workspaceId ?? "").trim();
    const subject = (body.subject ?? "").trim();
    const unit = (body.unit ?? "All Units").trim();

    if (!workspaceId || !subject) {
      return NextResponse.json(
        { error: "workspaceId and subject are required." },
        { status: 400 }
      );
    }

    const supabase = createSupabaseServer();

    if (!body.forceRefresh) {
      const { data: existing } = await supabase
        .from("cached_summaries")
        .select("*")
        .eq("workspace_id", workspaceId)
        .eq("subject", subject)
        .eq("unit", unit)
        .maybeSingle();

      if (existing) {
        return NextResponse.json({ summary: existing, cached: true });
      }
    }

    // Fetch relevant chunks for this subject (+ optional unit)
    let fileQuery = supabase
      .from("files")
      .select("id, clean_title, original_name, subject, unit")
      .eq("workspace_id", workspaceId)
      .eq("is_archived", false)
      .ilike("subject", subject);

    if (unit !== "All Units") {
      fileQuery = fileQuery.ilike("unit", unit);
    }

    const { data: matchingFiles, error: filesError } = await fileQuery;
    if (filesError) {
      return NextResponse.json({ error: filesError.message }, { status: 500 });
    }

    if (!matchingFiles || matchingFiles.length === 0) {
      return NextResponse.json(
        { error: "Not found in your class notes." },
        { status: 404 }
      );
    }

    const fileMap = new Map(matchingFiles.map((f) => [f.id, f]));
    const { data: chunkRows, error: chunksError } = await supabase
      .from("chunks")
      .select("id, file_id, page_number, content")
      .in(
        "file_id",
        matchingFiles.map((f) => f.id)
      )
      .order("page_number", { ascending: true })
      .limit(24);

    if (chunksError) {
      return NextResponse.json({ error: chunksError.message }, { status: 500 });
    }

    const chunks: ChunkMatch[] = (chunkRows ?? []).map((c) => {
      const f = fileMap.get(c.file_id)!;
      return {
        chunk_id: c.id,
        file_id: c.file_id,
        clean_title: f.clean_title,
        original_name: f.original_name,
        subject: f.subject,
        unit: f.unit,
        page_number: c.page_number,
        content: c.content,
        similarity: 1,
        fts_rank: 1,
        rrf_score: 1,
      };
    });

    const generated = await generateUnitSummaryAndQuiz({
      subject,
      unit,
      chunks,
    });

    const { data: upserted, error: upsertError } = await supabase
      .from("cached_summaries")
      .upsert(
        {
          workspace_id: workspaceId,
          subject,
          unit,
          summary_md: generated.summaryMd,
          quiz_json: generated.quiz,
        },
        { onConflict: "workspace_id,subject,unit" }
      )
      .select("*")
      .single();

    if (upsertError) {
      return NextResponse.json({ error: upsertError.message }, { status: 500 });
    }

    return NextResponse.json({ summary: upserted, cached: false });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate summary." },
      { status: 500 }
    );
  }
}
