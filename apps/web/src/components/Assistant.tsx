"use client";

import { applyAssistReply, applyOps, buildAssistPrompt, DOC_LANGUAGES, QUICK_ASKS, type AssistResult, type Resume } from "@cvtuner/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { aiChat, useAi } from "@/lib/ai";
import type { Settings } from "@/lib/store";
import { AiCard } from "./SettingsView";
import { Button } from "./ui";

/** Ask the assistant from anywhere: window.dispatchEvent(new CustomEvent(ASK_EVENT, { detail: { text } })) */
export const ASK_EVENT = "cvtuner:ask";

interface Turn {
  id: number;
  role: "user" | "assistant";
  text: string;
  result?: AssistResult;
  /** the request this answer is for, used to re-apply its operations to the latest resume */
  request?: string;
  state?: "proposed" | "applied" | "discarded";
  error?: boolean;
}

interface Props {
  resume: Resume;
  onApply: (next: Resume) => void;
  settings: Settings;
  setSettings: (s: Settings) => void;
  context: "profile" | "tune";
  /** the job description, when editing a tuned version */
  jd?: string;
  /** lifts the button above a fixed bar at the bottom of the page */
  raised?: boolean;
}

let seq = 0;

/**
 * A chat that edits the resume, so people don't have to copy it into ChatGPT or Claude.
 * Every answer comes back as a list of before/after changes the person applies or discards.
 */
export function Assistant({ resume, onApply, settings, setSettings, context, jd, raised }: Props) {
  const ai = useAi(settings);
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [showConnect, setShowConnect] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const resumeRef = useRef(resume);
  resumeRef.current = resume;

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [turns, busy]);

  const send = useCallback(
    async (text: string) => {
      const request = text.trim();
      if (!request || busy) return;
      setOpen(true);
      if (!ai.ready) {
        setShowConnect(true);
        setInput(request);
        return;
      }
      setInput("");
      const history = turns.filter((t) => !t.error).map((t) => ({ role: t.role, text: t.text }));
      setTurns((t) => [...t, { id: ++seq, role: "user", text: request }]);
      setBusy(true);
      try {
        const reply = await aiChat(
          ai.ai,
          buildAssistPrompt({ resume: resumeRef.current, request, jd, history, voice: settings.voice, language: DOC_LANGUAGES[settings.lang]?.name ?? "English" }),
        );
        const result = applyAssistReply(resumeRef.current, reply, request);
        setTurns((t) => [...t, { id: ++seq, role: "assistant", text: result.reply, result, request, state: result.changes.length ? "proposed" : undefined }]);
      } catch (e) {
        setTurns((t) => [...t, { id: ++seq, role: "assistant", text: (e as Error).message, error: true }]);
      } finally {
        setBusy(false);
      }
    },
    [ai, busy, jd, settings.lang, settings.voice, turns],
  );

  // other parts of the page ("Improve this role", "Build with AI") ask through an event
  useEffect(() => {
    const onAsk = (e: Event) => {
      const d = (e as CustomEvent<{ text: string; context?: string; prefill?: boolean }>).detail;
      if (d.context && d.context !== context) return;
      setOpen(true);
      if (d.prefill) setInput(d.text);
      else void send(d.text);
    };
    window.addEventListener(ASK_EVENT, onAsk);
    return () => window.removeEventListener(ASK_EVENT, onAsk);
  }, [context, send]);

  const apply = (turn: Turn) => {
    if (!turn.result) return;
    // apply to the resume as it is now, which may have changed since the answer arrived
    onApply(applyOps(resumeRef.current, turn.result.ops, turn.request).resume);
    setTurns((t) => t.map((x) => (x.id === turn.id ? { ...x, state: "applied" } : x)));
  };

  const asks = context === "tune" ? QUICK_ASKS.tune : QUICK_ASKS.profile;

  return (
    <>
      {/* the drawer covers this corner, and has its own close button */}
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-expanded={false}
          className={`btn btn--primary fixed right-4 z-[160] shadow-[6px_6px_0_var(--color-paper-3)] sm:right-6 ${raised ? "bottom-[calc(116px+env(safe-area-inset-bottom))] sm:bottom-20" : "bottom-[calc(64px+env(safe-area-inset-bottom))] sm:bottom-6"}`}
        >
          <span aria-hidden>✦</span> Ask AI
        </button>
      ) : null}

      {open ? (
        <aside
          className="bg-plate fixed inset-x-0 top-0 bottom-0 z-[170] flex flex-col border-ink sm:inset-x-auto sm:top-16 sm:right-0 sm:w-[440px] sm:border-l-2"
          aria-label="AI assistant"
        >
          <div className="card-head">
            <h2 className="flex items-center gap-2">
              <span aria-hidden>✦</span> Resume assistant
            </h2>
            <div className="flex items-center gap-2">
              <span className="text-muted max-w-40 truncate text-xs" title={ai.label}>
                {ai.label}
              </span>
              <Button variant="ghost" onClick={() => setOpen(false)} aria-label="Close assistant">
                ✕
              </Button>
            </div>
          </div>

          <div ref={list} className="flex-1 overflow-y-auto p-4">
            {turns.length === 0 ? (
              <div className="flex flex-col gap-3">
                <p className="text-sm">
                  {context === "tune"
                    ? "Tell me how to change this version for the job, in your own words. You'll see every change before it's applied."
                    : "Tell me what to change, in your own words: “make my bullets stronger”, “add my AWS certification”, “I led a team of 5 at Wipro, add that”. You'll see every change before it's applied."}
                </p>
                <div className="flex flex-col gap-1.5">
                  {asks.map((a) => (
                    <button key={a} type="button" className="chip justify-start text-left" style={{ minHeight: 36 }} onClick={() => void send(a)} disabled={busy}>
                      <span className="code" aria-hidden>
                        →
                      </span>
                      {a}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <ol className="flex flex-col gap-4">
              {turns.map((t) => (
                <li key={t.id} className={t.role === "user" ? "self-end max-w-[85%]" : ""}>
                  {t.role === "user" ? (
                    // role ids help the model find the role; people don't need to see them
                    <p className="bg-ink text-paper px-3 py-2 text-sm">{t.text.replace(/\s*\(roleId [^)]+\)/g, "")}</p>
                  ) : (
                    <div className={`border px-3 py-2 text-sm ${t.error ? "border-warn" : "border-rule"}`}>
                      <p className={t.error ? "text-warn" : ""}>{t.text}</p>
                      {t.result && t.result.changes.length ? <Changes turn={t} onApply={() => apply(t)} onDiscard={() => setTurns((x) => x.map((y) => (y.id === t.id ? { ...y, state: "discarded" } : y)))} /> : null}
                    </div>
                  )}
                </li>
              ))}
              {busy ? (
                <li>
                  <div className="skeleton h-16 w-full" aria-label="Thinking" />
                </li>
              ) : null}
            </ol>

            {showConnect && !ai.ready ? (
              <div className="mt-4">
                <p className="mb-2 text-sm font-medium">Connect an AI to use the assistant</p>
                <AiCard settings={settings} setSettings={setSettings} />
                <p className="text-muted mt-2 text-xs">Your message is kept in the box below; send it again once a key is added.</p>
              </div>
            ) : null}
          </div>

          <form
            className="border-ink flex gap-2 border-t-2 p-3"
            onSubmit={(e) => {
              e.preventDefault();
              void send(input);
            }}
          >
            <textarea
              className="field max-h-40 min-h-11 flex-1 resize-y text-sm"
              rows={2}
              placeholder={context === "tune" ? "e.g. emphasise my Kubernetes work for this job" : "e.g. rewrite my EPAM bullets with more impact"}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send(input);
                }
              }}
              aria-label="Message to the assistant"
            />
            <Button type="submit" variant="primary" disabled={busy || !input.trim()} aria-busy={busy}>
              {busy ? "…" : "Send"}
            </Button>
          </form>
        </aside>
      ) : null}
    </>
  );
}

function Changes({ turn, onApply, onDiscard }: { turn: Turn; onApply: () => void; onDiscard: () => void }) {
  const r = turn.result!;
  const claims = [...new Set(r.changes.flatMap((c) => c.newClaims))];
  return (
    <div className="mt-3 flex flex-col gap-2">
      <ul className="flex flex-col gap-2">
        {r.changes.map((c, i) => (
          <li key={i} className="border-rule border-t pt-2 text-xs">
            <p className="font-medium">{c.label}</p>
            {c.before ? <p className="text-muted line-through">{c.before}</p> : null}
            {c.after ? <p>{c.after}</p> : null}
          </li>
        ))}
      </ul>
      {claims.length ? (
        <p className="bg-warn-soft border-warn border-l-2 px-2 py-1 text-xs">
          <span className="text-warn font-medium">Check before applying:</span> {claims.join(", ")} {claims.length > 1 ? "aren't" : "isn't"} in your resume yet. Only keep {claims.length > 1 ? "them" : "it"} if it's true.
        </p>
      ) : null}
      {r.skipped ? <p className="text-muted text-xs">{r.skipped} suggested edit(s) didn&apos;t match your resume and were left out.</p> : null}
      {turn.state === "proposed" ? (
        <div className="flex gap-2">
          <Button variant="primary" onClick={onApply}>
            Apply {r.changes.length > 1 ? `all ${r.changes.length}` : "change"}
          </Button>
          <Button variant="ghost" onClick={onDiscard}>
            Discard
          </Button>
        </div>
      ) : (
        <p className="code text-muted text-xs">{turn.state === "applied" ? "applied" : "discarded"}</p>
      )}
    </div>
  );
}

/** Opens the assistant with a request, from any button on the page. */
export function askAssistant(text: string, opts: { context?: "profile" | "tune"; prefill?: boolean } = {}) {
  window.dispatchEvent(new CustomEvent(ASK_EVENT, { detail: { text, ...opts } }));
}
