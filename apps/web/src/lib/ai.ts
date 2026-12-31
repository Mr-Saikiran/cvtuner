"use client";

import { providerInfo, type ChatMessage, type ProviderId } from "@cvtuner/core";
import { useEffect, useState } from "react";
import type { AiSettings, Settings } from "./store";

export function activeModel(ai: AiSettings): string {
  if (ai.provider === "server") return serverStatus?.model ?? "built in";
  return ai.models[ai.provider] || providerInfo(ai.provider).defaultModel;
}

export function aiReady(ai: AiSettings): boolean {
  if (ai.provider === "server") return !!serverStatus?.available;
  return ai.provider === "custom" ? !!ai.customBaseUrl : !!ai.keys[ai.provider];
}

export interface ServerStatus {
  available: boolean;
  provider?: string;
  model?: string;
}

let serverStatus: ServerStatus | null = null;
let pending: Promise<ServerStatus> | null = null;

/** Asks the site once whether it has its own AI. */
export function loadServerStatus(): Promise<ServerStatus> {
  pending ??= fetch("/cvtuner/api/ai")
    .then((r) => r.json())
    .then((d: { server?: ServerStatus }) => (serverStatus = d.server ?? { available: false }))
    .catch(() => (serverStatus = { available: false }));
  return pending;
}

export interface AiState {
  /** the AI that will actually be called */
  ai: AiSettings;
  ready: boolean;
  /** AI is on: the person didn't switch to the rule engine and an AI is reachable */
  on: boolean;
  /** e.g. "CVTuner AI (Claude)" or "Groq · llama-3.3-70b" */
  label: string;
  /** the same without the model, for tight spots */
  short: string;
  server: ServerStatus | null;
  /** still checking whether the site has built-in AI */
  loading: boolean;
}

/**
 * AI is the default engine. The person's own key wins when they added one; otherwise the site's
 * built-in AI; otherwise nothing, and the app asks for a key (or uses the rule engine).
 */
export function useAi(settings: Settings): AiState {
  const [server, setServer] = useState<ServerStatus | null>(serverStatus);
  useEffect(() => {
    let live = true;
    void loadServerStatus().then((s) => live && setServer(s));
    return () => {
      live = false;
    };
  }, []);
  const own = settings.ai.provider !== "server" && aiReady(settings.ai);
  const ai: AiSettings = own || !server?.available ? settings.ai : { ...settings.ai, provider: "server" };
  const ready = own || !!server?.available;
  const label = !ready
    ? "No AI connected"
    : ai.provider === "server"
      ? `CVTuner AI${server?.provider ? ` (${server.provider})` : ""}`
      : `${providerInfo(ai.provider).name} · ${activeModel(ai)}`;
  const short = !ready ? label : ai.provider === "server" ? "CVTuner AI" : providerInfo(ai.provider).name;
  return { ai, ready, short, on: ready && settings.engine !== "rules", label, server, loading: server === null };
}

/** Local servers (Ollama, LM Studio) are called straight from the browser; everything else goes through /api/ai. */
async function direct(ai: AiSettings, path: string, init?: RequestInit) {
  const base = ai.customBaseUrl.replace(/\/+$/, "");
  const key = ai.keys.custom;
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) },
  }).catch(() => {
    throw new Error(`Could not reach ${base}. Is the server running and does it allow this site (for Ollama set OLLAMA_ORIGINS=${window.location.origin})?`);
  });
  if (!res.ok) throw new Error(`Local server error ${res.status}`);
  return res.json();
}

async function viaServer(body: object) {
  const res = await fetch("/cvtuner/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as { text?: string; models?: string[]; error?: string };
  if (!res.ok) throw new Error(data.error ?? `AI request failed (${res.status})`);
  return data;
}

export async function aiChat(ai: AiSettings, messages: ChatMessage[]): Promise<string> {
  const model = activeModel(ai);
  if (providerInfo(ai.provider).direct) {
    const data = (await direct(ai, "/chat/completions", { method: "POST", body: JSON.stringify({ model, messages }) })) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = data.choices?.[0]?.message?.content;
    if (!text) throw new Error("The model returned an empty reply.");
    return text;
  }
  const data = await viaServer({ action: "chat", provider: ai.provider, model, apiKey: ai.keys[ai.provider], messages });
  return data.text ?? "";
}

export async function aiModels(ai: AiSettings, provider: ProviderId = ai.provider): Promise<string[]> {
  if (providerInfo(provider).direct) {
    const data = (await direct(ai, "/models")) as { data?: { id: string }[] };
    return (data.data ?? []).map((m) => m.id);
  }
  const data = await viaServer({ action: "models", provider, apiKey: ai.keys[provider] });
  const models = data.models ?? [];
  // free models first on OpenRouter, then alphabetical
  return provider === "openrouter" ? [...models].sort((a, b) => Number(b.endsWith(":free")) - Number(a.endsWith(":free")) || a.localeCompare(b)) : models;
}

export async function fetchJob(url: string, mode: "job" | "board" = "job") {
  const res = await fetch("/cvtuner/api/job", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, mode }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const d = data as { error?: string; blocked?: boolean };
    throw Object.assign(new Error(d.error ?? `Could not fetch the link (${res.status})`), { blocked: !!d.blocked });
  }
  return data as { job?: import("@cvtuner/core").JobPosting; jobs?: import("@cvtuner/core").JobPosting[] };
}
