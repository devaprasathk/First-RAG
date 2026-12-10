"use client";

import * as React from "react";
import { BookMarked, Loader2, Send, Sparkles } from "lucide-react";
import { Badge, Button, Card, Input } from "./ui";
import type { ChatMessage, StudyFile, Workspace } from "@/lib/types";

interface AskAiTabProps {
  workspace: Workspace;
  files: StudyFile[];
  isOffline: boolean;
}

const STARTER_PROMPTS = [
  "Summarize the key formulas from Unit 1",
  "Explain the main definitions with examples",
  "What topics are covered in my uploaded notes?",
];

export function AskAiTab({ workspace, files, isOffline }: AskAiTabProps) {
  const [subjectFilter, setSubjectFilter] = React.useState("All");
  const [question, setQuestion] = React.useState("");
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [streaming, setStreaming] = React.useState(false);
  const bottomRef = React.useRef<HTMLDivElement>(null);

  const subjects = React.useMemo(() => {
    const set = new Set<string>();
    files
      .filter((f) => !f.is_archived)
      .forEach((f) => {
        if (f.subject) set.add(f.subject);
      });
    return ["All", ...Array.from(set).sort()];
  }, [files]);

  React.useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function askQuestion(promptText: string) {
    const q = promptText.trim();
    if (!q || streaming || isOffline) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: q,
      createdAt: Date.now(),
    };

    const assistantId = `a-${Date.now()}`;
    const placeholderMsg: ChatMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      createdAt: Date.now(),
    };

    setMessages((prev) => [...prev, userMsg, placeholderMsg]);
    setQuestion("");
    setStreaming(true);

    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: workspace.id,
          question: q,
          subject: subjectFilter,
          history: messages.slice(-4).map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content:
                    errData.error || "Unable to reach CiteMind assistant.",
                }
              : m
          )
        );
        return;
      }

      const sourcesHeader = res.headers.get("X-CiteMind-Sources");
      let citations: Array<{ cleanTitle: string; pageNumber: number }> = [];
      if (sourcesHeader) {
        try {
          citations = JSON.parse(decodeURIComponent(sourcesHeader));
        } catch {
          citations = [];
        }
      }

      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      let accumulated = "";

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          accumulated += decoder.decode(value, { stream: true });
          const currentText = accumulated;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, content: currentText, citations }
                : m
            )
          );
        }
      }
    } catch {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: "Network error. Please try again." }
            : m
        )
      );
    } finally {
      setStreaming(false);
    }
  }

  return (
    <div className="flex h-[calc(100dvh-13rem)] flex-col">
      {/* Subject Scope Selector */}
      <div className="mb-3 flex items-center gap-2 overflow-x-auto pb-1">
        <span className="text-[11px] font-medium text-zinc-500 shrink-0">
          Scope:
        </span>
        {subjects.map((subj) => (
          <button
            key={subj}
            type="button"
            onClick={() => setSubjectFilter(subj)}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
              subjectFilter === subj
                ? "bg-indigo-600 text-white"
                : "bg-zinc-900 text-zinc-400 border border-zinc-800"
            }`}
          >
            {subj}
          </button>
        ))}
      </div>

      {/* Chat Thread */}
      <div className="flex-1 space-y-3 overflow-y-auto pr-1">
        {messages.length === 0 ? (
          <Card className="space-y-3 py-6 text-center">
            <Sparkles className="mx-auto h-7 w-7 text-indigo-400" />
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">
                Strict Syllabus-Grounded Q&A
              </h3>
              <p className="mt-1 text-xs text-zinc-400">
                Every answer cites{" "}
                <span className="font-mono text-indigo-300">
                  [Filename, Page X]
                </span>
                . If it&apos;s not in your notes, CiteMind won&apos;t hallucinate.
              </p>
            </div>
            <div className="flex flex-col gap-2 pt-1">
              {STARTER_PROMPTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={isOffline}
                  onClick={() => askQuestion(p)}
                  className="rounded-xl border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-left text-xs text-zinc-300 hover:border-indigo-500/50 hover:text-zinc-100 cursor-pointer"
                >
                  {p}
                </button>
              ))}
            </div>
          </Card>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.role === "user" ? "items-end" : "items-start"
              }`}
            >
              <div
                className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                  msg.role === "user"
                    ? "bg-indigo-600 text-white rounded-br-sm"
                    : "border border-zinc-800 bg-zinc-900 text-zinc-100 rounded-bl-sm"
                }`}
              >
                {msg.content || (
                  <span className="inline-flex items-center gap-1.5 text-zinc-400">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Searching notes...
                  </span>
                )}
              </div>

              {msg.role === "assistant" &&
                msg.citations &&
                msg.citations.length > 0 &&
                !msg.content.includes("Not found in your class notes.") && (
                  <div className="mt-1.5 flex flex-wrap gap-1 max-w-[90%]">
                    {msg.citations.slice(0, 4).map((c, idx) => (
                      <Badge key={idx} variant="indigo" className="text-[10px]">
                        <BookMarked className="h-2.5 w-2.5" />
                        {c.cleanTitle}, p.{c.pageNumber}
                      </Badge>
                    ))}
                  </div>
                )}
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          askQuestion(question);
        }}
        className="mt-3 flex items-center gap-2"
      >
        <Input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={
            isOffline
              ? "Offline — view saved summaries in Vault"
              : "Ask a question from your notes..."
          }
          disabled={isOffline || streaming}
        />
        <Button
          type="submit"
          size="lg"
          disabled={isOffline || streaming || !question.trim()}
          className="shrink-0 px-4"
        >
          {streaming ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
        </Button>
      </form>
    </div>
  );
}
