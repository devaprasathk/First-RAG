"use client";

import * as React from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileUp,
  Loader2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Badge, Button, Card, Input } from "./ui";
import { popLatestSharedFile } from "@/lib/offline-db";
import type { StudyFile, Workspace } from "@/lib/types";

interface UploadTabProps {
  workspace: Workspace;
  hasPendingShare: boolean;
  onClearPendingShare: () => void;
  onUploaded: () => void;
}

export function UploadTab({
  workspace,
  hasPendingShare,
  onClearPendingShare,
  onUploaded,
}: UploadTabProps) {
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [subject, setSubject] = React.useState("");
  const [unit, setUnit] = React.useState("");
  const [uploading, setUploading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<{
    duplicate: boolean;
    file: StudyFile;
    chunksIndexed?: number;
  } | null>(null);

  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // Pick up files shared from WhatsApp via PWA share_target
  React.useEffect(() => {
    if (!hasPendingShare) return;
    popLatestSharedFile()
      .then((file) => {
        if (file) {
          setSelectedFile(file);
          setResult(null);
          setError(null);
        }
      })
      .finally(() => onClearPendingShare());
  }, [hasPendingShare, onClearPendingShare]);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile) return;

    setUploading(true);
    setError(null);
    setResult(null);

    try {
      const formData = new FormData();
      formData.append("workspaceId", workspace.id);
      formData.append("file", selectedFile);
      if (subject.trim()) formData.append("subject", subject.trim());
      if (unit.trim()) formData.append("unit", unit.trim());

      const res = await fetch("/api/ingest", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to index study material.");
        return;
      }

      setResult(data);
      setSelectedFile(null);
      setSubject("");
      setUnit("");
      onUploaded();
    } catch {
      setError("Network error during upload. Check your connection.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card className="border-emerald-500/30 bg-emerald-500/10 p-3.5">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <div className="text-xs text-emerald-100/90">
            <p className="font-semibold text-emerald-300">
              Privacy-First Ingestion
            </p>
            <p className="mt-0.5 text-emerald-200/80">
              Only files you explicitly share or upload are indexed. Personal
              phone numbers, emails, and WhatsApp headers are stripped before AI
              calls.
            </p>
          </div>
        </div>
      </Card>

      <Card>
        <form onSubmit={handleUpload} className="space-y-4">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf,image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setSelectedFile(f);
              setError(null);
              setResult(null);
            }}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-zinc-700 bg-zinc-950/60 px-4 py-8 text-center transition-colors hover:border-indigo-500/70 hover:bg-zinc-900/60 cursor-pointer"
          >
            <div className="mb-2.5 flex items-center gap-2 text-indigo-400">
              <FileUp className="h-7 w-7" />
              <Camera className="h-6 w-6 text-emerald-400" />
            </div>
            {selectedFile ? (
              <div className="space-y-1">
                <p className="text-sm font-semibold text-zinc-100">
                  {selectedFile.name}
                </p>
                <p className="text-xs text-zinc-400">
                  {(selectedFile.size / 1024).toFixed(1)} KB • Tap to change
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                <p className="text-sm font-semibold text-zinc-200">
                  Tap to choose PDF or Handwritten Note Photo
                </p>
                <p className="text-xs text-zinc-500">
                  Or use Android Share → CiteMind directly from WhatsApp
                </p>
              </div>
            )}
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                Subject (optional — AI auto-tags)
              </label>
              <Input
                placeholder="e.g. Physics"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                Unit / Chapter (optional)
              </label>
              <Input
                placeholder="e.g. Unit 3"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
              />
            </div>
          </div>

          {error && (
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </p>
          )}

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={!selectedFile || uploading}
          >
            {uploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Extracting, Tagging & Indexing...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Index into Class Vault
              </>
            )}
          </Button>
        </form>
      </Card>

      {result && (
        <Card className="border-indigo-500/40 bg-indigo-500/10 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-indigo-200">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            {result.duplicate
              ? "Already Indexed (SHA-256 Deduplicated)"
              : "Indexed Successfully"}
          </div>
          <p className="text-xs text-zinc-200 font-medium">
            {result.file.clean_title}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <Badge variant="indigo">{result.file.subject}</Badge>
            {result.file.unit && (
              <Badge variant="emerald">{result.file.unit}</Badge>
            )}
            {typeof result.chunksIndexed === "number" && (
              <Badge>{result.chunksIndexed} chunks</Badge>
            )}
            {result.file.ocr_low_confidence && (
              <Badge variant="amber">
                <AlertTriangle className="h-3 w-3" />
                Low OCR confidence — consider retaking photo
              </Badge>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
