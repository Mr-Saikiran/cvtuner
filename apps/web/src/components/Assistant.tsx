"use client";

import { applyAssistReply, applyOps, buildAssistPrompt, DOC_LANGUAGES, QUICK_ASKS, type AssistResult, type Resume } from "@cvtuner/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { aiChat, useAi } from "@/lib/ai";
import type { Settings } from "@/lib/store";
import { ArrowUp, Check, Sparkles, TriangleAlert } from "lucide-react";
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
  /** brings the assistant's pane to the front when something on the page asks it a question */
  onOpen: () => void;
}

let seq = 0;

/**
 * A chat that edits the resume, so people don't have to copy it into ChatGPT or Claude.
 * Every answer comes back as a list of before/after changes the person applies or discards.
 */
export function Assistant({ resume, onApply, settings, setSettings, context, jd, onOpen }: Props) {
  const ai = useAi(settings);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [showConnect, setShowConnect] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const resumeRef = useRef(resume);
  resumeRef.current = resume;

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [turns, busy]);

  const send = useCallback(
    async (text: string) => {
      const request = text.trim();
      if (!request || busy) return;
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
      onOpen();
      if (d.prefill) {
        setInput(d.text);
        setTimeout(() => box.current?.focus(), 60);
      } else void send(d.text);
    };
    window.addEventListener(ASK_EVENT, onAsk);
    return () => window.removeEventListener(ASK_EVENT, onAsk);
  }, [context, onOpen, send]);

  const apply = (turn: Turn) => {
    if (!turn.result) return;
    // apply to the resume as it is now, which may have changed since the answer arrived
    onApply(applyOps(resumeRef.current, turn.result.ops, turn.request).resume);
    setTurns((t) => t.map((x) => (x.id === turn.id ? { ...x, state: "applied" } : x)));
  };

  const asks = context === "tune" ? QUICK_ASKS.tune : QUICK_ASKS.profile;

  const started = turns.length > 0;

  return (
    <section aria-label="AI assistant" className="flex min-h-0 flex-1 flex-col">
      <div ref={list} className="min-h-0 flex-1 overflow-y-auto lg:p-5">
        {!started && !(showConnect && !ai.ready) ? (
          <div className="flex min-h-full flex-col justify-end gap-4 pb-2">
            <div>
              <Sparkles size={22} className="text-accent mb-3" aria-hidden />
              <h2 className="text-xl">{context === "tune" ? "What should change for this job?" : "What should I change?"}</h2>
              <p className="text-muted mt-1.5 max-w-[46ch] text-sm">
                {context === "tune"
                  ? "Say it in your own words. Edits here change this job's version only, and you approve each one."
                  : "Say it in your own words, like “I led a team of 5 at Wipro, add that”. You see every change before it's applied."}
              </p>
            </div>
            <div className="flex flex-col items-start gap-2">
              {asks.map((a) => (
                <button key={a} type="button" className="chip" onClick={() => void send(a)} disabled={busy}>
                  {a}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <ol className="flex flex-col gap-5" aria-live="polite">
          {turns.map((t) => (
            <li key={t.id} className={t.role === "user" ? "max-w-[85%] self-end" : ""}>
              {t.role === "user" ? (
                // role ids help the model find the role; people don't need to see them
                <p className="bg-paper-2 rounded-2xl rounded-br-md px-3.5 py-2.5 text-sm whitespace-pre-wrap">{t.text.replace(/\s*\(roleId [^)]+\)/g, "")}</p>
              ) : (
                <div className="text-sm">
                  <p className={t.error ? "text-warn" : ""}>{t.text}</p>
                  {t.result && t.result.changes.length ? <Changes turn={t} onApply={() => apply(t)} onDiscard={() => setTurns((x) => x.map((y) => (y.id === t.id ? { ...y, state: "discarded" } : y)))} /> : null}
                </div>
              )}
            </li>
          ))}
          {busy ? (
            <li className="flex flex-col gap-2" aria-label="Thinking">
              <div className="skeleton h-3.5 w-11/12" />
              <div className="skeleton h-3.5 w-3/4" />
              <div className="skeleton h-3.5 w-1/2" />
            </li>
          ) : null}
        </ol>

        {showConnect && !ai.ready ? (
          <div className="mt-2">
            <h2 className="mb-1 text-lg">Connect an AI to use the assistant</h2>
            <p className="text-muted mb-4 text-sm">Your message is kept in the box below. Send it again once a key is added.</p>
            <AiCard settings={settings} setSettings={setSettings} bare />
          </div>
        ) : null}
      </div>

      <form
        className="pt-3 lg:px-4 lg:pb-4"
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
      >
        <div className="composer">
          <textarea
            ref={box}
            className="max-h-44 text-sm max-lg:text-base"
            rows={2}
            placeholder={context === "tune" ? "e.g. emphasise my Kubernetes work for this job" : "e.g. rewrite my latest role with more impact"}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send(input);
              }
            }}
            aria-label="Message to the assistant"
          />
          <div className="composer-bar">
            <span className="text-muted min-w-0 truncate pl-2 text-xs max-md:invisible">{ai.ready ? ai.label : ai.loading ? "Checking for AI…" : "No AI connected"}</span>
            <button type="submit" className="btn btn--primary btn--icon" disabled={busy || !input.trim()} aria-busy={busy} aria-label="Send" title="Send">
              <ArrowUp size={18} aria-hidden />
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}

function Changes({ turn, onApply, onDiscard }: { turn: Turn; onApply: () => void; onDiscard: () => void }) {
  const r = turn.result!;
  const claims = [...new Set(r.changes.flatMap((c) => c.newClaims))];
  return (
    <div className="border-rule mt-3 overflow-hidden rounded-xl border">
      <ul>
        {r.changes.map((c, i) => (
          <li key={i} className="border-rule border-b px-3.5 py-3">
            <p className="text-muted mb-1 text-xs font-medium">{c.label}</p>
            {c.before ? <p className="text-muted mb-1 line-through decoration-1">{c.before}</p> : null}
            {c.after ? <p className="bg-ok-soft -mx-1.5 rounded-md px-1.5 py-0.5">{c.after}</p> : null}
          </li>
        ))}
      </ul>
      {claims.length ? (
        <p className="bg-warn-soft flex gap-2 px-3.5 py-2.5">
          <TriangleAlert size={16} className="text-warn mt-0.5" aria-hidden />
          <span>
            <span className="text-warn font-medium">Check before applying:</span> {claims.join(", ")} {claims.length > 1 ? "aren't" : "isn't"} in your resume yet. Only keep {claims.length > 1 ? "them" : "it"} if it&apos;s true.
          </span>
        </p>
      ) : null}
      {r.skipped ? <p className="text-muted px-3.5 pt-2.5 text-xs">{r.skipped} suggested edit(s) didn&apos;t match your resume and were left out.</p> : null}
      <div className="flex items-center gap-2 p-2.5">
        {turn.state === "proposed" ? (
          <>
            <Button variant="primary" onClick={onApply}>
              Apply {r.changes.length > 1 ? `all ${r.changes.length}` : "change"}
            </Button>
            <Button variant="ghost" onClick={onDiscard}>
              Discard
            </Button>
          </>
        ) : turn.state === "applied" ? (
          <p className="text-ok flex items-center gap-1.5 px-1 text-xs font-medium">
            <Check size={15} aria-hidden /> Applied
          </p>
        ) : (
          <p className="text-muted px-1 text-xs">Discarded</p>
        )}
      </div>
    </div>
  );
}

/** Opens the assistant with a request, from any button on the page. */
export function askAssistant(text: string, opts: { context?: "profile" | "tune"; prefill?: boolean } = {}) {
  window.dispatchEvent(new CustomEvent(ASK_EVENT, { detail: { text, ...opts } }));
}
