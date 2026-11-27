import { PROVIDERS, providerInfo, type ChatMessage, type ProviderId } from "@cvtuner/core";
import { NextResponse } from "next/server";
import { chat, listModels, LlmError, serverAi } from "@/lib/server/llm";

export const runtime = "nodejs";
export const maxDuration = 60;

const USER_PROVIDERS = new Set(PROVIDERS.filter((p) => !p.direct && p.id !== "server").map((p) => p.id));

/** Requests per visitor per hour on the site's own AI key (CVTUNER_AI_HOURLY_LIMIT, default 40). */
const HOURLY = Number(process.env.CVTUNER_AI_HOURLY_LIMIT ?? 40);
const hits = new Map<string, number[]>();

/** Best-effort per-instance limit; serverless instances are short-lived, so this caps bursts, not totals. */
function allow(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= HOURLY) return false;
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.delete(hits.keys().next().value!);
  return true;
}

/** Whether the site has its own AI, so the app can use it by default without asking for a key. */
export async function GET() {
  const s = serverAi();
  return NextResponse.json({ server: s ? { available: true, provider: providerInfo(s.provider).name, model: s.model } : { available: false } });
}

/**
 * Forwards a request to an AI provider: the site's own one (provider "server"), or the
 * visitor's chosen provider with their own key. Keys are used for the one call and never stored or logged.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 300_000) return NextResponse.json({ error: "Request too large." }, { status: 413 });
  let body: { action?: string; provider?: ProviderId; model?: string; apiKey?: string; messages?: ChatMessage[] };
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const { action, messages } = body;
  let { provider, model, apiKey } = body;

  if (provider === "server") {
    const s = serverAi();
    if (!s) return NextResponse.json({ error: "This site has no built-in AI set up. Add your own key in Settings → AI provider.", noServerAi: true }, { status: 503 });
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]!.trim() || "unknown";
    if (!allow(ip)) return NextResponse.json({ error: `You've used the built-in AI ${HOURLY} times this hour. Try again later, or add your own free key in Settings.` }, { status: 429 });
    if (action === "models") return NextResponse.json({ models: [s.model] });
    ({ provider, model, apiKey } = s);
  } else {
    if (!provider || !USER_PROVIDERS.has(provider)) return NextResponse.json({ error: "Unknown provider." }, { status: 400 });
    if (!apiKey || apiKey.length > 500) return NextResponse.json({ error: "Add your API key in Settings." }, { status: 400 });
  }

  try {
    if (action === "models") return NextResponse.json({ models: await listModels(provider, apiKey!) });
    if (!model || !Array.isArray(messages) || !messages.length) return NextResponse.json({ error: "Missing model or messages." }, { status: 400 });
    const clean = messages
      .filter((m) => (m.role === "system" || m.role === "user") && typeof m.content === "string")
      .map((m) => ({ role: m.role, content: m.content }));
    return NextResponse.json({ text: await chat({ provider, model, apiKey: apiKey!, messages: clean }) });
  } catch (e) {
    const status = e instanceof LlmError ? e.status : 500;
    // never reveal which key the site uses; a broken site key reads as a temporary outage
    const message = body.provider === "server" && status === 401 ? "The built-in AI is unavailable right now. Add your own key in Settings, or try later." : (e as Error).message;
    return NextResponse.json({ error: message }, { status });
  }
}
