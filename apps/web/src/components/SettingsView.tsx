"use client";

import { PROVIDERS, providerInfo, type ProviderId } from "@cvtuner/core";
import { useState } from "react";
import { activeModel, aiChat, aiModels, useAi } from "@/lib/ai";
import type { Settings } from "@/lib/store";
import { Design } from "./Design";
import { Badge, Button, Card, PageHead, Row, Segmented } from "./ui";


export function SettingsView({ settings, setSettings, mode }: { settings: Settings; setSettings: (s: Settings) => void; mode: React.ReactNode }) {
  return (
    <>
    <PageHead title="Settings" sub="Saved in this browser as you change them" />
    <div className="mx-auto grid max-w-3xl gap-4">
      <AiCard settings={settings} setSettings={setSettings} />

      <Card title="Writing">
        <div className="flex flex-col">
          <Row label="Sentence voice" hint="Passive: “Vendor contracts were managed.” Action verbs: “Managed vendor contracts.” Recruiters often prefer action verbs.">
            <Segmented
              label="Sentence voice"
              value={settings.voice}
              onChange={(voice) => setSettings({ ...settings, voice })}
              options={[
                { value: "passive", label: "Passive" },
                { value: "active", label: "Action verbs" },
              ]}
            />
          </Row>
          <Row
            label="Confirm missing skills"
            hint="Manual: you tap each missing skill you really have. Auto: skills proven by a line in your resume are confirmed for you (with AI, the model must quote that line). You can untick any of them."
          >
            <Segmented
              label="Confirm missing skills"
              value={settings.skillConfirm}
              onChange={(skillConfirm) => setSettings({ ...settings, skillConfirm })}
              options={[
                { value: "manual", label: "Manual" },
                { value: "auto", label: "Auto" },
              ]}
            />
          </Row>
          <Row
            label="Metric placeholders (AI)"
            hint="Numbers make bullets stand out. AI keeps every number from your resume and, where a line has none, adds a placeholder like [X%] for you to fill in. It never makes up figures."
          >
            <Segmented
              label="Metric placeholders"
              value={settings.suggestMetrics ? "on" : "off"}
              onChange={(v) => setSettings({ ...settings, suggestMetrics: v === "on" })}
              options={[
                { value: "on", label: "On" },
                { value: "off", label: "Off" },
              ]}
            />
          </Row>
          <Row label="Cover letter tone" hint="Used by both the rule engine and AI.">
            <Segmented
              label="Tone"
              value={settings.tone}
              onChange={(tone) => setSettings({ ...settings, tone })}
              options={[
                { value: "formal", label: "Formal" },
                { value: "friendly", label: "Friendly" },
              ]}
            />
          </Row>
        </div>
      </Card>

      <Card title="Design">
        <Design settings={settings} setSettings={setSettings} />
      </Card>

      <SearchCard settings={settings} setSettings={setSettings} />

      <Card title="Appearance">
        <Row label="Theme" hint="Auto follows your device. Your resume always stays on white paper.">
          {mode}
        </Row>
      </Card>

      <Card title="Your data">
        <p className="text-muted text-sm">
          Your profile, saved versions, watched boards and API keys are stored only in this browser. Imported files are read once and not kept. When you use a
          cloud AI provider, your resume and the job description are sent to that provider through CVTuner&apos;s server, which does not store them or your key.
        </p>
      </Card>
    </div>
    </>
  );
}

function SearchCard({ settings, setSettings }: { settings: Settings; setSettings: (s: Settings) => void }) {
  const k = settings.search;
  const set = (patch: Partial<Settings["search"]>) => setSettings({ ...settings, search: { ...k, ...patch } });
  return (
    <Card title="Job search">
      <div className="flex flex-col">
        <Row label="Search automatically" hint="When you open Jobs and you're online, CVTuner searches for your headline and city, at most every 6 hours.">
          <Segmented
            label="Search automatically"
            value={k.auto ? "on" : "off"}
            onChange={(v) => set({ auto: v === "on" })}
            options={[
              { value: "on", label: "On" },
              { value: "off", label: "Off" },
            ]}
          />
        </Row>
      </div>
      <p className="text-muted border-rule mt-2 border-t pt-4 text-sm">
        Remotive and Jobicy (remote roles) work without a key. LinkedIn, Naukri and Indeed don&apos;t let apps read their sites, but their listings reach CVTuner legally
        through these free APIs:
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5">
          <span className="field-label flex justify-between gap-3">
            JSearch key (RapidAPI): LinkedIn, Indeed, Naukri, Glassdoor
            <a href="https://rapidapi.com/letscrape-6bRBa3QguO5/api/jsearch" target="_blank" rel="noreferrer" className="link">
              Get a free key ↗
            </a>
          </span>
          <input className="field" type="password" autoComplete="off" value={k.rapidApiKey} onChange={(e) => set({ rapidApiKey: e.target.value.trim() })} placeholder="RapidAPI key" />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1.5">
            <span className="field-label flex justify-between gap-3">
              Adzuna app ID
              <a href="https://developer.adzuna.com/signup" target="_blank" rel="noreferrer" className="link">
                Free ↗
              </a>
            </span>
            <input className="field" autoComplete="off" value={k.adzunaId} onChange={(e) => set({ adzunaId: e.target.value.trim() })} placeholder="app_id" />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="field-label">Adzuna app key</span>
            <input className="field" type="password" autoComplete="off" value={k.adzunaKey} onChange={(e) => set({ adzunaKey: e.target.value.trim() })} placeholder="app_key" />
          </label>
        </div>
      </div>
      <p className="text-muted mt-3 text-xs">Keys are saved in this browser only and sent just with your searches.</p>
    </Card>
  );
}

/** Connect an AI. `bare` drops the card frame for use inside the assistant. */
export function AiCard({ settings, setSettings, bare }: { settings: Settings; setSettings: (s: Settings) => void; bare?: boolean }) {
  const ai = settings.ai;
  const info = providerInfo(ai.provider);
  const state = useAi(settings);
  const builtIn = ai.provider === "server";
  const [models, setModels] = useState<string[]>([]);
  const [status, setStatus] = useState<{ tone: "good" | "bad" | "neutral"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const setAi = (patch: Partial<Settings["ai"]>) => setSettings({ ...settings, ai: { ...ai, ...patch } });

  const pick = (provider: ProviderId) => {
    setModels([]);
    setStatus(null);
    setAi({ provider });
  };

  const test = async () => {
    setBusy(true);
    setStatus({ tone: "neutral", text: "Checking…" });
    try {
      const list = await aiModels(ai).catch(() => [] as string[]);
      setModels(list);
      const reply = await aiChat(ai, [{ role: "user", content: 'Reply with the single word "ok".' }]);
      setStatus({ tone: "good", text: `Connected. ${activeModel(ai)} replied “${reply.trim().slice(0, 30)}”.${list.length ? ` ${list.length} models available.` : ""}` });
    } catch (e) {
      setStatus({ tone: "bad", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const providers = (
    <div role="radiogroup" aria-label="AI provider" className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2">
      {PROVIDERS.filter((p) => p.id !== "server" || state.server?.available).map((p) => {
        const on = ai.provider === p.id;
        return (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => pick(p.id)}
            className={`flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left text-sm transition-colors ${on ? "border-accent bg-accent-soft" : "border-rule hover:border-line hover:bg-paper-2"}`}
          >
            <span className="font-medium">{p.name}</span>
            <span className="flex flex-wrap gap-1">
              {p.id === "server" ? <Badge tone="good">No key needed</Badge> : p.free === "yes" ? <Badge tone="good">Free tier</Badge> : p.free === "some-models" ? <Badge tone="good">Free models</Badge> : <Badge>Paid</Badge>}
              {ai.keys[p.id] || (p.direct && on) ? <Badge tone="brand">Set</Badge> : null}
            </span>
          </button>
        );
      })}
    </div>
  );

  const body = (
    <>
      {bare ? null : (
        <p className="mb-4 text-sm" role="status">
          {state.loading ? (
            <span className="text-muted">Checking for built-in AI…</span>
          ) : state.ready ? (
            <>
              Using <span className="font-medium">{state.label}</span>.{" "}
              <span className="text-muted">{state.ai.provider === "server" ? "Nothing to set up. Add your own key for higher limits or a different model." : "Your own key is used for every AI request."}</span>
            </>
          ) : (
            <span className="text-muted">Pick a provider and paste a key. Claude gives the best results; Gemini, Groq and OpenRouter have free tiers.</span>
          )}
        </p>
      )}
      {state.ready && builtIn ? (
        <details>
          <summary className="link inline-block text-sm">Use my own key or another AI</summary>
          <div className="mt-3">{providers}</div>
        </details>
      ) : (
        providers
      )}

      <div className="mt-4 flex flex-col gap-3" hidden={builtIn}>
        {info.note ? <p className="text-muted text-xs">{info.note}</p> : null}
        {info.direct ? (
          <label className="flex flex-col gap-1.5">
            <span className="field-label">Server URL (OpenAI-compatible)</span>
            <input className="field" value={ai.customBaseUrl} onChange={(e) => setAi({ customBaseUrl: e.target.value })} placeholder="http://localhost:11434/v1" />
          </label>
        ) : null}
        <label className="flex flex-col gap-1.5">
          <span className="field-label flex items-center justify-between gap-3">
            API key {info.direct ? "(optional)" : ""}
            <a href={info.keyUrl} target="_blank" rel="noreferrer" className="link">
              Get a {info.name} key ↗
            </a>
          </span>
          <input
            className="field"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={ai.keys[ai.provider] ?? ""}
            onChange={(e) => setAi({ keys: { ...ai.keys, [ai.provider]: e.target.value.trim() } })}
            placeholder="Paste your key"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="field-label">Model</span>
          <input
            className="field"
            list="cvtuner-models"
            value={ai.models[ai.provider] ?? ""}
            onChange={(e) => setAi({ models: { ...ai.models, [ai.provider]: e.target.value.trim() } })}
            placeholder={info.defaultModel}
          />
          <datalist id="cvtuner-models">
            {models.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          <span className="text-muted text-xs">Leave empty for {info.defaultModel}. “Test” loads the full list from the provider.</span>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={test} disabled={busy || (!info.direct && !ai.keys[ai.provider])}>
            {busy ? "Testing…" : "Test & load models"}
          </Button>
          {ai.keys[ai.provider] ? (
            <Button variant="ghost" onClick={() => setAi({ keys: { ...ai.keys, [ai.provider]: "" } })}>
              Remove key
            </Button>
          ) : null}
        </div>
        {status ? (
          <p className={`text-sm ${status.tone === "good" ? "text-ok" : status.tone === "bad" ? "text-warn" : "text-muted"}`} role="status">
            {status.text}
          </p>
        ) : null}
        <p className="text-muted text-xs">Keys are saved in this browser only. Anyone using this browser profile can see them, so remove them on shared computers.</p>
      </div>
      {bare ? null : <p className="text-muted mt-4 text-xs">Whatever the AI writes goes through a truth check, and you approve each change. Lines that claim skills you don&apos;t have are removed or flagged.</p>}
    </>
  );
  if (bare) return body;
  return (
    <Card
      title="AI"
      actions={
        <Segmented
          label="Engine"
          value={settings.engine}
          onChange={(engine) => setSettings({ ...settings, engine })}
          options={[
            { value: "ai", label: "AI on" },
            { value: "rules", label: "Rule engine only" },
          ]}
        />
      }
    >
      {body}
    </Card>
  );
}
