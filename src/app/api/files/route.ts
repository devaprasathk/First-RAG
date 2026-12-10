import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServer, isSupabaseConfigured } from "@/lib/supabase";

export async function GET(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(req.url);
  const workspaceId = searchParams.get("workspaceId")?.trim();
  const subject = searchParams.get("subject")?.trim();
  const includeArchived = searchParams.get("includeArchived") === "true";

  if (!workspaceId) {
    return NextResponse.json(
      { error: "workspaceId is required." },
      { status: 400 }
    );
  }

  const supabase = createSupabaseServer();
  let query = supabase
    .from("files")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false });

  if (!includeArchived) {
    query = query.eq("is_archived", false);
  }
  if (subject && subject !== "All") {
    query = query.eq("subject", subject);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ files: data ?? [] });
}

export async function PATCH(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json()) as {
      id: string;
      workspaceId: string;
      is_archived?: boolean;
      clean_title?: string;
      subject?: string;
      unit?: string | null;
    };

    if (!body.id || !body.workspaceId) {
      return NextResponse.json(
        { error: "id and workspaceId are required." },
        { status: 400 }
      );
    }

    const updates: Record<string, unknown> = {};
    if (typeof body.is_archived === "boolean") {
      updates.is_archived = body.is_archived;
    }
    if (typeof body.clean_title === "string" && body.clean_title.trim()) {
      updates.clean_title = body.clean_title.trim();
    }
    if (typeof body.subject === "string" && body.subject.trim()) {
      updates.subject = body.subject.trim();
    }
    if (body.unit !== undefined) {
      updates.unit = body.unit ? body.unit.trim() : null;
    }

    const supabase = createSupabaseServer();
    const { data, error } = await supabase
      .from("files")
      .update(updates)
      .eq("id", body.id)
      .eq("workspace_id", body.workspaceId)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ file: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid request." },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id")?.trim();
  const workspaceId = searchParams.get("workspaceId")?.trim();

  if (!id || !workspaceId) {
    return NextResponse.json(
      { error: "id and workspaceId are required." },
      { status: 400 }
    );
  }

  const supabase = createSupabaseServer();
  const { error } = await supabase
    .from("files")
    .delete()
    .eq("id", id)
    .eq("workspace_id", workspaceId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
