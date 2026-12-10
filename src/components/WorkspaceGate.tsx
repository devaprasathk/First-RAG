"use client";

import * as React from "react";
import { BookOpenCheck, KeyRound, Plus, ShieldCheck, Users } from "lucide-react";
import { Badge, Button, Card, Input } from "./ui";
import type { Workspace } from "@/lib/types";

interface WorkspaceGateProps {
  onSelectWorkspace: (ws: Workspace) => void;
  configStatus?: {
    supabase: boolean;
    gemini: boolean;
    groq: boolean;
  } | null;
}

export function WorkspaceGate({
  onSelectWorkspace,
  configStatus,
}: WorkspaceGateProps) {
  const [mode, setMode] = React.useState<"join" | "create">("create");
  const [name, setName] = React.useState("");
  const [joinCode, setJoinCode] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          mode === "create"
            ? { action: "create", name }
            : { action: "join", joinCode }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not open workspace.");
        return;
      }
      onSelectWorkspace(data.workspace as Workspace);
    } catch {
      setError("Network error. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  const missingEnv =
    configStatus &&
    (!configStatus.supabase || !configStatus.gemini || !configStatus.groq);

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-2rem)] w-full max-w-md flex-col justify-center px-4 py-8">
      <div className="mb-6 text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-600/20 border border-indigo-500/40 text-indigo-400">
          <BookOpenCheck className="h-7 w-7" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
          CiteMind
        </h1>
        <p className="mt-1.5 text-sm text-zinc-400">
          Syllabus-grounded, citation-backed AI study vault for class PDFs &
          handwritten notes.
        </p>
      </div>

      {missingEnv && (
        <Card className="mb-4 border-amber-500/40 bg-amber-500/10 text-xs text-amber-200">
          <p className="font-semibold text-amber-300">
            Free-Tier API Keys Needed in .env.local
          </p>
          <ul className="mt-1.5 space-y-0.5 text-amber-200/90">
            {!configStatus.supabase && (
              <li>• Supabase URL + Service/Anon Key</li>
            )}
            {!configStatus.gemini && <li>• GEMINI_API_KEY (Google AI Studio)</li>}
            {!configStatus.groq && <li>• GROQ_API_KEY (Groq Free Tier)</li>}
          </ul>
        </Card>
      )}

      <Card className="space-y-4">
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-zinc-950 p-1">
          <button
            type="button"
            onClick={() => {
              setMode("create");
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-colors cursor-pointer ${
              mode === "create"
                ? "bg-indigo-600 text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            New Class Vault
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("join");
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-colors cursor-pointer ${
              mode === "join"
                ? "bg-indigo-600 text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Join with Code
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === "create" ? (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Class / Semester Name
              </label>
              <Input
                placeholder='e.g. "Sem 1 - CSE - Sec A"'
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
          ) : (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                6-Character Join Code
              </label>
              <Input
                placeholder="e.g. A7K9P2"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                maxLength={8}
                className="uppercase tracking-widest font-mono"
                required
              />
            </div>
          )}

          {error && (
            <p className="rounded-lg bg-rose-500/15 px-3 py-2 text-xs text-rose-300 border border-rose-500/30">
              {error}
            </p>
          )}

          <Button type="submit" className="w-full" size="lg" disabled={loading}>
            <KeyRound className="h-4 w-4" />
            {loading
              ? "Connecting..."
              : mode === "create"
                ? "Create Class Workspace"
                : "Join Class Workspace"}
          </Button>
        </form>
      </Card>

      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        <Badge variant="emerald">
          <ShieldCheck className="h-3 w-3" />
          Zero WhatsApp Scraping
        </Badge>
        <Badge variant="indigo">100% Free-Tier Stack</Badge>
      </div>
    </div>
  );
}
