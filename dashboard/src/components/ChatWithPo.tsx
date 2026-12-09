import { useEffect, useRef, useState } from "react";
import { Bot, Brain, Loader2, MessageCircle, Send, Trash2, X } from "lucide-react";
import { fetchModelStatus, streamChat, type ChatMessage, type ModelStatus } from "../api";
import { IconButton, Spinner } from "../ds";

/** Chat always runs with the full 128K context window, thinking enabled. */
const CONTEXT_WINDOW = 131_072;

interface ChatUiMessage extends ChatMessage {
  /** Live streaming state for the latest assistant message. */
  streaming?: boolean;
  thinking?: string;
}

export default function ChatWithPo() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatUiMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<ModelStatus | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    fetchModelStatus().then(setStatus).catch(() => {});
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    const history: ChatUiMessage[] = [...messages, { role: "user", content: text }];
    setMessages([...history, { role: "assistant", content: "", streaming: true, thinking: "" }]);
    setInput("");
    setBusy(true);

    const ac = new AbortController();
    abortRef.current = ac;

    const patchLast = (patch: Partial<ChatUiMessage>) =>
      setMessages((prev) => {
        const next = [...prev];
        const last = next.length - 1;
        if (last >= 0) next[last] = { ...next[last], ...patch };
        return next;
      });

    try {
      await streamChat(
        { messages: history.map(({ role, content }) => ({ role, content })), numCtx: CONTEXT_WINDOW },
        (e) => {
          if (e.type === "thinking") {
            setMessages((prev) => {
              const next = [...prev];
              const last = next.length - 1;
              if (last >= 0) {
                next[last] = { ...next[last], thinking: (next[last].thinking ?? "") + e.text };
              }
              return next;
            });
          } else if (e.type === "token") {
            setMessages((prev) => {
              const next = [...prev];
              const last = next.length - 1;
              if (last >= 0) {
                next[last] = {
                  ...next[last],
                  content: next[last].content + e.text,
                  streaming: true,
                };
              }
              return next;
            });
          } else if (e.type === "done") {
            patchLast({ streaming: false });
          } else if (e.type === "error") {
            patchLast({
              streaming: false,
              content: `⚠️ ${e.message}`,
            });
          }
        },
        ac.signal
      );
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        patchLast({
          streaming: false,
          content: `⚠️ ${err instanceof Error ? err.message : String(err)}`,
        });
      } else {
        patchLast({ streaming: false });
      }
    } finally {
      if (abortRef.current === ac) abortRef.current = null;
      patchLast({ streaming: false });
      setBusy(false);
    }
  }

  function stop() {
    abortRef.current?.abort();
  }

  function clear() {
    if (!busy) setMessages([]);
  }

  const modelBadge = status?.running ? (
    <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
      {status.model}
    </span>
  ) : null;

  const showThinkingHint = busy && messages.at(-1)?.streaming && !messages.at(-1)?.content;

  return (
    <>
      {/* Floating chat window */}
      {open && (
        <div className="fixed bottom-24 right-6 z-40 flex h-[540px] w-[380px] max-w-[calc(100vw-3rem)] flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl shadow-black/60">
          {/* Header */}
          <div className="flex items-center gap-2 border-b border-slate-800 bg-slate-900/80 px-4 py-3">
            <span className="grid size-8 place-items-center rounded-full border border-indigo-500/40 bg-indigo-500/15">
              <Bot className="h-4 w-4 text-indigo-300" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold leading-tight text-slate-100">Chat with PO</h2>
              <p className="text-[10px] text-slate-500">Assistant · 128K ctx · not part of UAT runs</p>
            </div>
            <div className="ml-auto flex items-center gap-1">
              {modelBadge}
              <IconButton
                label="Clear conversation"
                onClick={clear}
                disabled={busy || messages.length === 0}
                className="size-7 border-transparent bg-transparent hover:bg-slate-800"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </IconButton>
              <IconButton
                label="Close chat"
                onClick={() => setOpen(false)}
                className="size-7 border-transparent bg-transparent hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </IconButton>
            </div>
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {messages.length === 0 && (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
                <Bot className="h-8 w-8 text-slate-700" />
                <p className="max-w-[240px] text-xs text-slate-500">
                  Ask the PO assistant anything about the product, the spec, or the latest UAT results.
                  This chat is optional and never touches the agent workflow.
                </p>
              </div>
            )}
            {messages.map((m, i) =>
              m.role === "user" ? (
                <div key={i} className="flex justify-end">
                  <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-indigo-600 px-3 py-2 text-xs leading-relaxed text-white">
                    {m.content}
                  </p>
                </div>
              ) : (
                <div key={i} className="flex justify-start">
                  <div className="max-w-[90%] space-y-1.5">
                    {m.thinking ? (
                      <details className="rounded-lg border border-violet-500/30 bg-violet-950/20 px-2.5 py-1.5">
                        <summary className="flex cursor-pointer items-center gap-1.5 text-[10px] font-medium text-violet-300">
                          <Brain className="h-3 w-3" /> Thinking
                        </summary>
                        <p className="mt-1.5 max-h-32 overflow-y-auto whitespace-pre-wrap font-mono text-[10px] leading-relaxed text-slate-400">
                          {m.thinking}
                        </p>
                      </details>
                    ) : null}
                    {m.content ? (
                      <p
                        className={`whitespace-pre-wrap rounded-2xl rounded-bl-md px-3 py-2 text-xs leading-relaxed ${
                          m.content.startsWith("⚠️")
                            ? "bg-red-950/40 text-red-200"
                            : "bg-slate-800 text-slate-200"
                        }`}
                      >
                        {m.content}
                      </p>
                    ) : m.streaming ? (
                      <div className="flex items-center gap-2 rounded-2xl bg-slate-800 px-3 py-2 text-xs text-slate-400">
                        {showThinkingHint ? <Brain className="h-3.5 w-3.5 animate-pulse text-violet-300" /> : <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />}
                        {showThinkingHint ? "Thinking…" : "Responding…"}
                      </div>
                    ) : null}
                  </div>
                </div>
              )
            )}
          </div>

          {/* Input */}
          <div className="border-t border-slate-800 bg-slate-900/60 p-3">
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
                placeholder="Ask the PO assistant…"
                className="max-h-28 flex-1 resize-none rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none"
              />
              {busy ? (
                <IconButton label="Stop response" onClick={stop} className="size-9 shrink-0 rounded-xl border-red-500/40 bg-red-500/10 text-red-300 hover:bg-red-500/20">
                  <X className="h-4 w-4" />
                </IconButton>
              ) : (
                <button
                  type="button"
                  onClick={send}
                  disabled={!input.trim()}
                  title="Send message (Enter)"
                  className="grid size-9 shrink-0 place-items-center rounded-xl bg-indigo-600 text-white transition hover:bg-indigo-500 disabled:opacity-40"
                >
                  <Send className="h-4 w-4" />
                </button>
              )}
            </div>
            <p className="mt-1.5 text-[10px] text-slate-600">Enter to send · Shift+Enter for a new line</p>
          </div>
        </div>
      )}

      {/* Floating action button */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={open ? "Close chat" : "Chat with PO"}
        className="fixed bottom-6 right-6 z-40 grid size-14 place-items-center rounded-full border border-indigo-400/40 bg-indigo-600 text-white shadow-lg shadow-indigo-900/50 transition hover:scale-105 hover:bg-indigo-500"
      >
        {open ? <X className="h-6 w-6" /> : <MessageCircle className="h-6 w-6" />}
        {busy && !open && (
          <span className="absolute -right-0.5 -top-0.5">
            <Spinner className="h-4 w-4 text-indigo-300" />
          </span>
        )}
      </button>
    </>
  );
}
