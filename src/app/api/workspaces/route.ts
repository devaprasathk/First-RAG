import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServer, isSupabaseConfigured } from "@/lib/supabase";
import { generateJoinCode } from "@/lib/utils";

export async function GET(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured. Add env vars in .env.local." },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(req.url);
  const joinCode = searchParams.get("joinCode")?.trim().toUpperCase();
  const id = searchParams.get("id")?.trim();

  if (!joinCode && !id) {
    return NextResponse.json(
      { error: "Provide joinCode or id." },
      { status: 400 }
    );
  }

  const supabase = createSupabaseServer();
  const query = supabase.from("workspaces").select("*");
  const { data, error } = joinCode
    ? await query.eq("join_code", joinCode).maybeSingle()
    : await query.eq("id", id!).maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  }

  return NextResponse.json({ workspace: data });
}

export async function POST(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured. Add env vars in .env.local." },
      { status: 503 }
    );
  }

  try {
    const body = (await req.json()) as {
      action?: "create" | "join";
      name?: string;
      joinCode?: string;
    };

    const supabase = createSupabaseServer();

    if (body.action === "join" || body.joinCode) {
      const code = (body.joinCode ?? "").trim().toUpperCase();
      if (!code) {
        return NextResponse.json(
          { error: "Join code is required." },
          { status: 400 }
        );
      }

      const { data, error } = await supabase
        .from("workspaces")
        .select("*")
        .eq("join_code", code)
        .maybeSingle();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      if (!data) {
        return NextResponse.json(
          { error: `No workspace found for join code "${code}".` },
          { status: 404 }
        );
      }

      return NextResponse.json({ workspace: data });
    }

    const name = (body.name ?? "").trim();
    if (!name) {
      return NextResponse.json(
        { error: "Workspace name is required." },
        { status: 400 }
      );
    }

    // Retry a few times in case of a rare join_code collision
    for (let attempt = 0; attempt < 5; attempt++) {
      const join_code = generateJoinCode(6);
      const { data, error } = await supabase
        .from("workspaces")
        .insert({ name, join_code })
        .select("*")
        .single();

      if (!error && data) {
        return NextResponse.json({ workspace: data }, { status: 201 });
      }
      if (error && !error.message.toLowerCase().includes("duplicate")) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    }

    return NextResponse.json(
      { error: "Failed to generate a unique join code." },
      { status: 500 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid request." },
      { status: 400 }
    );
  }
}
