"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import {
  Archive,
  BookOpenCheck,
  Copy,
  LogOut,
  MessageSquareText,
  UploadCloud,
  WifiOff,
} from "lucide-react";
import { WorkspaceGate } from "./WorkspaceGate";
import { VaultTab } from "./VaultTab";
import { UploadTab } from "./UploadTab";
import { AskAiTab } from "./AskAiTab";
import { Badge } from "./ui";
import type { StudyFile, Workspace } from "@/lib/types";

type TabKey = "vault" | "upload" | "ask";
const WORKSPACE_STORAGE_KEY = "citemind_active_workspace";

export function CiteMindApp() {
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = React.useState<TabKey>("vault");
  const [workspace, setWorkspace] = React.useState<Workspace | null>(null);
  const [files, setFiles] = React.useState<StudyFile[]>([]);
  const [loadingFiles, setLoadingFiles] = React.useState(false);
  const [isOffline, setIsOffline] = React.useState(false);
  const [hasPendingShare, setHasPendingShare] = React.useState(false);
  const [copiedCode, setCopiedCode] = React.useState(false);
  const [configStatus, setConfigStatus] = React.useState<{
    supabase: boolean;
    gemini: boolean;
    groq: boolean;
  } | null>(null);

  // Register Service Worker & track online/offline state
  React.useEffect(() => {
    setIsOffline(!navigator.onLine);
    const goOnline = () => setIsOffline(false);
    const goOffline = () => setIsOffline(true);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    fetch("/api/health")
      .then((r) => r.json())
      .then((d) => {
        if (d?.configured) setConfigStatus(d.configured);
      })
      .catch(() => {});

    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  // Restore last workspace from localStorage
  React.useEffect(() => {
    try {
      const raw = localStorage.getItem(WORKSPACE_STORAGE_KEY);
      if (raw) {
        setWorkspace(JSON.parse(raw) as Workspace);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // Handle ?tab=upload&shared=1 from Android PWA share_target
  React.useEffect(() => {
    const tabParam = searchParams.get("tab");
    const sharedParam = searchParams.get("shared");
    if (tabParam === "upload" || tabParam === "vault" || tabParam === "ask") {
      setActiveTab(tabParam);
    }
    if (sharedParam === "1") {
      setHasPendingShare(true);
      setActiveTab("upload");
    }
  }, [searchParams]);

  const fetchFiles = React.useCallback(async () => {
    if (!workspace || !navigator.onLine) return;
    setLoadingFiles(true);
    try {
      const res = await fetch(
        `/api/files?workspaceId=${encodeURIComponent(workspace.id)}&includeArchived=true`
      );
      if (res.ok) {
        const data = await res.json();
        setFiles(data.files ?? []);
      }
    } catch {
      // offline or transient failure
    } finally {
      setLoadingFiles(false);
    }
  }, [workspace]);

  React.useEffect(() => {
    fetchFiles();
  }, [fetchFiles]);

  function handleSelectWorkspace(ws: Workspace) {
    setWorkspace(ws);
    try {
      localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(ws));
    } catch {
      // ignore
    }
  }

  function handleLeaveWorkspace() {
    setWorkspace(null);
    setFiles([]);
    try {
      localStorage.removeItem(WORKSPACE_STORAGE_KEY);
    } catch {
      // ignore
    }
  }

  function copyJoinCode() {
    if (!workspace) return;
    navigator.clipboard?.writeText(workspace.join_code).then(() => {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    });
  }

  if (!workspace) {
    return (
      <WorkspaceGate
        onSelectWorkspace={handleSelectWorkspace}
        configStatus={configStatus}
      />
    );
  }

  return (
    <div className="mx-auto flex min-h-[100dvh] w-full max-w-lg flex-col bg-zinc-950 text-zinc-100">
      {/* Top Compact Mobile Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/90 px-4 py-3 backdrop-blur-md">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600/20 border border-indigo-500/40 text-indigo-400">
              <BookOpenCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold text-zinc-100">
                {workspace.name}
              </h1>
              <button
                type="button"
                onClick={copyJoinCode}
                className="flex items-center gap-1 text-[11px] font-mono text-indigo-300 hover:text-indigo-200 cursor-pointer"
              >
                <span>Code: {workspace.join_code}</span>
                <Copy className="h-2.5 w-2.5" />
                {copiedCode && (
                  <span className="text-emerald-400 font-sans ml-1">
                    Copied!
                  </span>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isOffline && (
              <Badge variant="amber">
                <WifiOff className="h-3 w-3" />
                Offline
              </Badge>
            )}
            <button
              type="button"
              onClick={handleLeaveWorkspace}
              title="Switch Workspace"
              className="rounded-xl border border-zinc-800 bg-zinc-900 p-2 text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 px-4 pt-4 pb-24">
        {activeTab === "vault" && (
          <VaultTab
            workspace={workspace}
            files={files}
            loading={loadingFiles}
            isOffline={isOffline}
            onRefresh={fetchFiles}
          />
        )}
        {activeTab === "upload" && (
          <UploadTab
            workspace={workspace}
            hasPendingShare={hasPendingShare}
            onClearPendingShare={() => setHasPendingShare(false)}
            onUploaded={() => {
              fetchFiles();
            }}
          />
        )}
        {activeTab === "ask" && (
          <AskAiTab
            workspace={workspace}
            files={files}
            isOffline={isOffline}
          />
        )}
      </main>

      {/* Fixed 3-Tab Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Primary Navigation"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-zinc-800/90 bg-zinc-950/95 backdrop-blur-md"
      >
        <div className="mx-auto grid max-w-lg grid-cols-3">
          <button
            type="button"
            onClick={() => setActiveTab("vault")}
            className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium transition-colors cursor-pointer ${
              activeTab === "vault"
                ? "text-indigo-400"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            <Archive className="h-5 w-5" />
            <span>Vault</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("upload")}
            className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium transition-colors cursor-pointer ${
              activeTab === "upload"
                ? "text-indigo-400"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            <UploadCloud className="h-5 w-5" />
            <span>Upload</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("ask")}
            className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium transition-colors cursor-pointer ${
              activeTab === "ask"
                ? "text-indigo-400"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            <MessageSquareText className="h-5 w-5" />
            <span>Ask AI</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
