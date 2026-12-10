"use client";

import * as React from "react";
import {
  AlertTriangle,
  Archive,
  BookOpen,
  CheckCircle2,
  FileText,
  HardDriveDownload,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  WifiOff,
  X,
} from "lucide-react";
import { Badge, Button, Card, Input } from "./ui";
import {
  getOfflineSummaries,
  saveSummaryOffline,
} from "@/lib/offline-db";
import type { CachedSummary, StudyFile, Workspace } from "@/lib/types";

interface VaultTabProps {
  workspace: Workspace;
  files: StudyFile[];
  loading: boolean;
  isOffline: boolean;
  onRefresh: () => void;
}

export function VaultTab({
  workspace,
  files,
  loading,
  isOffline,
  onRefresh,
}: VaultTabProps) {
  const [selectedSubject, setSelectedSubject] = React.useState("All");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [showArchived, setShowArchived] = React.useState(false);

  // Offline-cached unit summaries & quizzes
  const [offlineSummaries, setOfflineSummaries] = React.useState<
    CachedSummary[]
  >([]);
  const [activeSummary, setActiveSummary] =
    React.useState<CachedSummary | null>(null);
  const [generatingSummary, setGeneratingSummary] = React.useState(false);
  const [summaryError, setSummaryError] = React.useState<string | null>(null);
  const [quizAnswers, setQuizAnswers] = React.useState<Record<number, number>>(
    {}
  );

  React.useEffect(() => {
    getOfflineSummaries(workspace.id)
      .then(setOfflineSummaries)
      .catch(() => {});
  }, [workspace.id]);

  const subjects = React.useMemo(() => {
    const set = new Set<string>();
    files.forEach((f) => {
      if (f.subject) set.add(f.subject);
    });
    return ["All", ...Array.from(set).sort()];
  }, [files]);

  const filteredFiles = React.useMemo(() => {
    return files.filter((f) => {
      if (!showArchived && f.is_archived) return false;
      if (selectedSubject !== "All" && f.subject !== selectedSubject) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          f.clean_title.toLowerCase().includes(q) ||
          f.subject.toLowerCase().includes(q) ||
          (f.unit ?? "").toLowerCase().includes(q) ||
          f.original_name.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [files, selectedSubject, searchQuery, showArchived]);

  async function toggleArchive(file: StudyFile) {
    await fetch("/api/files", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: file.id,
        workspaceId: workspace.id,
        is_archived: !file.is_archived,
      }),
    });
    onRefresh();
  }

  async function deleteFile(file: StudyFile) {
    await fetch(
      `/api/files?id=${encodeURIComponent(file.id)}&workspaceId=${encodeURIComponent(workspace.id)}`,
      { method: "DELETE" }
    );
    onRefresh();
  }

  async function openUnitStudyGuide(subject: string, unit: string) {
    setSummaryError(null);
    setQuizAnswers({});

    // Check IndexedDB offline cache first
    const cached = offlineSummaries.find(
      (s) =>
        s.subject.toLowerCase() === subject.toLowerCase() &&
        s.unit.toLowerCase() === unit.toLowerCase()
    );
    if (cached) {
      setActiveSummary(cached);
      return;
    }

    if (isOffline) {
      setSummaryError(
        "You are offline and this unit summary has not been cached yet."
      );
      return;
    }

    setGeneratingSummary(true);
    try {
      const res = await fetch("/api/summaries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: workspace.id,
          subject,
          unit,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSummaryError(data.error || "Failed to generate unit summary.");
        return;
      }
      const summary = data.summary as CachedSummary;
      await saveSummaryOffline(summary);
      setOfflineSummaries((prev) => [
        summary,
        ...prev.filter(
          (p) =>
            !(
              p.subject.toLowerCase() === summary.subject.toLowerCase() &&
              p.unit.toLowerCase() === summary.unit.toLowerCase()
            )
        ),
      ]);
      setActiveSummary(summary);
    } catch {
      setSummaryError("Network error while generating unit summary.");
    } finally {
      setGeneratingSummary(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Search & Subject Filters */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-zinc-500" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search notes, subjects, or units..."
            className="pl-10"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {subjects.map((subj) => (
            <button
              key={subj}
              type="button"
              onClick={() => setSelectedSubject(subj)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                selectedSubject === subj
                  ? "bg-indigo-600 text-white"
                  : "bg-zinc-900 text-zinc-400 border border-zinc-800 hover:text-zinc-200"
              }`}
            >
              {subj}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between text-xs text-zinc-400">
          <span>
            {filteredFiles.length} indexed{" "}
            {filteredFiles.length === 1 ? "note" : "notes"}
          </span>
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className="underline decoration-zinc-700 underline-offset-4 hover:text-zinc-200 cursor-pointer"
          >
            {showArchived ? "Hide archived" : "Show archived"}
          </button>
        </div>
      </div>

      {/* Offline Cached Summaries Strip */}
      {offlineSummaries.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-400">
            <HardDriveDownload className="h-3.5 w-3.5" />
            <span>Saved Offline in IndexedDB ({offlineSummaries.length})</span>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {offlineSummaries.map((s) => (
              <button
                key={`${s.subject}-${s.unit}`}
                type="button"
                onClick={() => {
                  setQuizAnswers({});
                  setActiveSummary(s);
                }}
                className="shrink-0 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-left hover:bg-emerald-500/15 cursor-pointer"
              >
                <p className="text-xs font-semibold text-emerald-200">
                  {s.subject}
                </p>
                <p className="text-[11px] text-emerald-300/80">{s.unit}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {summaryError && (
        <Card className="border-amber-500/40 bg-amber-500/10 text-xs text-amber-200">
          {summaryError}
        </Card>
      )}

      {/* Quick Study Guide Generator for Selected Subject */}
      {selectedSubject !== "All" && (
        <Button
          variant="secondary"
          size="md"
          className="w-full border-indigo-500/30 bg-indigo-500/10 text-indigo-200 hover:bg-indigo-500/20"
          disabled={generatingSummary}
          onClick={() => openUnitStudyGuide(selectedSubject, "All Units")}
        >
          {generatingSummary ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4 text-indigo-400" />
          )}
          {generatingSummary
            ? "Generating Summary & Quiz..."
            : `Study Guide & Quiz: ${selectedSubject}`}
        </Button>
      )}

      {/* File List (Metadata-Only — Never Auto-Downloads PDFs) */}
      {loading ? (
        <div className="flex items-center justify-center py-12 text-zinc-400">
          <Loader2 className="h-5 w-5 animate-spin mr-2" />
          Loading vault...
        </div>
      ) : filteredFiles.length === 0 ? (
        <Card className="py-10 text-center">
          <BookOpen className="mx-auto mb-2 h-8 w-8 text-zinc-600" />
          <p className="text-sm font-medium text-zinc-300">
            No study notes indexed yet
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Share a PDF or handwritten note photo from WhatsApp, or use the
            Upload tab.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredFiles.map((file) => (
            <Card key={file.id} className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 shrink-0 text-indigo-400" />
                    <h3 className="truncate text-sm font-semibold text-zinc-100">
                      {file.clean_title}
                    </h3>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-zinc-500">
                    Original: {file.original_name}
                  </p>
                </div>
                <Badge variant="indigo" className="shrink-0">
                  {file.page_count} {file.page_count === 1 ? "pg" : "pgs"}
                </Badge>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Badge>{file.subject}</Badge>
                {file.unit && <Badge variant="emerald">{file.unit}</Badge>}
                {file.ocr_low_confidence && (
                  <Badge variant="amber">
                    <AlertTriangle className="h-3 w-3" />
                    Low OCR confidence
                  </Badge>
                )}
                {file.is_archived && <Badge variant="rose">Archived</Badge>}
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-zinc-800/80">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={generatingSummary}
                  onClick={() =>
                    openUnitStudyGuide(
                      file.subject,
                      file.unit || "All Units"
                    )
                  }
                  className="text-indigo-300 hover:text-indigo-200 px-2"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Unit Summary & Quiz
                </Button>

                <div className="flex items-center gap-1">
                  {!isOffline && (
                    <>
                      <button
                        type="button"
                        title={file.is_archived ? "Unarchive" : "Archive"}
                        onClick={() => toggleArchive(file)}
                        className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 cursor-pointer"
                      >
                        <Archive className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        title="Delete"
                        onClick={() => deleteFile(file)}
                        className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Unit Summary + Interactive Exam Quiz Modal */}
      {activeSummary && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4 backdrop-blur-sm">
          <div className="flex max-h-[88dvh] w-full max-w-lg flex-col rounded-t-3xl sm:rounded-3xl border border-zinc-800 bg-zinc-950 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-zinc-100">
                    {activeSummary.subject}
                  </h3>
                  {isOffline && (
                    <Badge variant="amber">
                      <WifiOff className="h-3 w-3" />
                      Offline Copy
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-zinc-400">{activeSummary.unit}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveSummary(null)}
                className="rounded-full p-2 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="overflow-y-auto px-5 py-4 space-y-5 text-sm leading-relaxed text-zinc-200">
              <div className="whitespace-pre-wrap rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 text-xs sm:text-sm">
                {activeSummary.summary_md}
              </div>

              {activeSummary.quiz_json && activeSummary.quiz_json.length > 0 && (
                <div className="space-y-3">
                  <h4 className="text-sm font-semibold text-indigo-300">
                    Exam Practice Quiz
                  </h4>
                  {activeSummary.quiz_json.map((q, qIdx) => {
                    const picked = quizAnswers[qIdx];
                    const isAnswered = picked !== undefined;
                    return (
                      <Card key={qIdx} className="space-y-2.5 p-3.5">
                        <p className="text-xs sm:text-sm font-medium text-zinc-100">
                          {qIdx + 1}. {q.question}
                        </p>
                        <div className="space-y-1.5">
                          {q.options.map((opt, oIdx) => {
                            const isCorrect = oIdx === q.correctIndex;
                            const isSelected = picked === oIdx;
                            let style =
                              "border-zinc-800 bg-zinc-950/70 text-zinc-300 hover:border-zinc-700";
                            if (isAnswered) {
                              if (isCorrect) {
                                style =
                                  "border-emerald-500/60 bg-emerald-500/15 text-emerald-200";
                              } else if (isSelected) {
                                style =
                                  "border-rose-500/60 bg-rose-500/15 text-rose-200";
                              }
                            }
                            return (
                              <button
                                key={oIdx}
                                type="button"
                                onClick={() =>
                                  setQuizAnswers((prev) => ({
                                    ...prev,
                                    [qIdx]: oIdx,
                                  }))
                                }
                                className={`w-full rounded-xl border px-3 py-2 text-left text-xs transition-colors cursor-pointer ${style}`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                        {isAnswered && (
                          <div className="rounded-lg bg-zinc-950 p-2.5 text-[11px] text-zinc-300">
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-400 mr-1">
                              <CheckCircle2 className="h-3 w-3" />
                              Explanation:
                            </span>
                            {q.explanation}{" "}
                            <span className="text-indigo-300 font-medium">
                              {q.citation}
                            </span>
                          </div>
                        )}
                      </Card>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
