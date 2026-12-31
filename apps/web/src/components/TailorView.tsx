"use client";

import {
  applySuggestions,
  atsReport,
  buildTailorPrompt,
  cleanCopiedJob,
  inferSkillsFromResume,
  slugHints,
  DOC_LANGUAGES,
  extractJson,
  newId,
  SAMPLE_JD,
  tailor,
  validateAiTailor,
  type AiTailorOutcome,
  type KeywordMatch,
  type Resume,
  type Suggestion,
} from "@cvtuner/core";
import { ArrowRight, Check, FileText, Gauge, ListChecks, Mail, Palette, Plus, RefreshCw, Save, Sparkles, Target } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { aiChat, fetchJob, useAi as useAiState } from "@/lib/ai";
import { INCOMING_KEY, useDraftJd, type SavedJob, type Settings } from "@/lib/store";
import { TEMPLATES } from "@cvtuner/render";
import { AtsCard } from "./AtsCard";
import { Assistant } from "./Assistant";
import { CoverLetterCard } from "./CoverLetterCard";
import { Design } from "./Design";
import { PortalHelp } from "./PortalHelp";
import { JdHighlight } from "./JdHighlight";
import { Preview } from "./Preview";
import { Badge, Button, Card, Meter, PageHead, Segmented, usePanes, Workspace } from "./ui";

interface Props {
  profile: Resume;
  needsProfile: boolean;
  onAddProfile: () => void;
  settings: Settings;
  setSettings: (s: Settings) => void;
  openJob: SavedJob | null;
  onSave: (job: SavedJob) => void;
  onOpenSettings: () => void;
}

/** Stable identity for a suggestion across re-runs, so user edits survive voice/skill changes. */
const keyOf = (s: Suggestion) => (s.kind !== "add-bullet" ? s.kind : s.source === "AI suggestion" ? `b:${s.id}` : `b:${s.source}`);

type Override = { accepted?: boolean; text?: string };

interface AiRun extends AiTailorOutcome {
  jd: string;
  voice: Settings["voice"];
  label: string;
}

export function TailorView({ profile, needsProfile, onAddProfile, settings, setSettings, openJob, onSave, onOpenSettings }: Props) {
  const [draft, setDraft] = useDraftJd();
  const [analyzed, setAnalyzed] = useState<string>("");
  const [confirmed, setConfirmed] = useState<string[]>([]);
  const [overrides, setOverrides] = useState<Record<string, Override>>({});
  const [jobId, setJobId] = useState<string | null>(null);
  const [panes, select] = usePanes("changes", "preview");
  const [linkMeta, setLinkMeta] = useState<{ url?: string; title?: string; company?: string }>({});
  const [linkState, setLinkState] = useState<{ busy: boolean; error?: string; blocked?: string; note?: string }>({ busy: false });
  const [aiRun, setAiRun] = useState<AiRun | null>(null);
  const [aiState, setAiState] = useState<{ busy: boolean; error?: string }>({ busy: false });
  const [letter, setLetter] = useState<string[] | undefined>(undefined);
  /** skills confirmed automatically, with the resume line that proves each */
  const [autoEvidence, setAutoEvidence] = useState<Record<string, string>>({});
  const [pages, setPages] = useState<number | undefined>(undefined);

  const aiState_ = useAiState(settings);
  const useAi = aiState_.on;

  // opening a saved job restores its JD, confirmations and line-by-line choices
  useEffect(() => {
    if (!openJob) return;
    setDraft(openJob.jd);
    setAnalyzed(openJob.jd);
    setConfirmed(openJob.confirmedSkills);
    setLinkMeta({ url: openJob.url, title: openJob.title, company: openJob.company });
    setLetter(openJob.coverLetter);
    setEdited(openJob.customResume ?? null);
    if (openJob.engine === "ai") {
      setAiRun({ jd: openJob.jd, voice: settings.voice, suggestions: openJob.suggestions, rejected: [], inferred: [], label: "saved AI version" });
      setOverrides({});
    } else {
      setAiRun(null);
      setOverrides(Object.fromEntries(openJob.suggestions.map((s) => [keyOf(s), { accepted: s.accepted, text: s.kind === "add-bullet" || s.kind === "summary" ? s.text : undefined }])));
    }
    setJobId(openJob.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openJob, setDraft]);

  // text or a link shared from another app / the browser extension
  useEffect(() => {
    let incoming: { text?: string; url?: string; title?: string; company?: string; source?: string; action?: string } | null = null;
    try {
      incoming = JSON.parse(localStorage.getItem(INCOMING_KEY) ?? "null");
      localStorage.removeItem(INCOMING_KEY);
    } catch {
      incoming = null;
    }
    if (!incoming) return;
    const text = incoming.text?.trim() ?? "";
    const url = incoming.url ?? text.match(/https?:\/\/\S+/)?.[0];
    if (text.length > 200) {
      // whole-page text (a fallback when a site's markup changed) is trimmed to the description
      const cleaned = cleanCopiedJob(text);
      setDraft(cleaned.cleaned ? cleaned.text : text);
      setLinkMeta({ url, title: incoming.title || undefined, company: incoming.company || undefined });
      if (incoming.source) setLinkState({ busy: false, note: `Brought in from ${incoming.source}. Check it, then tune.` });
    } else if (url) {
      setDraft(url);
      void loadLink(url);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const result = useMemo(
    () => (analyzed.trim() ? tailor(profile, analyzed, { voice: settings.voice, confirmedSkills: confirmed }) : null),
    [analyzed, profile, settings.voice, confirmed],
  );

  const aiCurrent = aiRun && aiRun.jd === analyzed ? aiRun : null;
  const baseSuggestions = aiCurrent ? aiCurrent.suggestions : (result?.suggestions ?? []);

  const suggestions: Suggestion[] = useMemo(
    () =>
      baseSuggestions.map((s) => {
        const o = overrides[keyOf(s)];
        if (!o) return s;
        const next = { ...s, accepted: o.accepted ?? s.accepted } as Suggestion;
        if (o.text && (next.kind === "add-bullet" || next.kind === "summary")) next.text = o.text;
        return next;
      }),
    [baseSuggestions, overrides],
  );

  const suggested = useMemo(() => applySuggestions(profile, suggestions), [profile, suggestions]);
  /** edits made with the assistant to this job's version; the master profile stays as it is */
  const [edited, setEdited] = useState<Resume | null>(null);
  const tuned = edited ?? suggested;
  const protect = suggestions.flatMap((s) => (s.accepted && s.kind === "add-bullet" ? [s.text] : []));
  const keywords = result?.keywords.map((k) => k.name) ?? [];
  const title = linkMeta.title ?? aiCurrent?.jobTitle ?? result?.jd.title;
  const company = linkMeta.company ?? aiCurrent?.company ?? result?.jd.company;

  async function loadLink(url: string) {
    setLinkState({ busy: true });
    try {
      const { job } = await fetchJob(url.trim());
      if (!job) throw new Error("No job found at that link.");
      setDraft(job.text);
      setLinkMeta({ url: job.url, title: job.title, company: job.company });
      setLinkState({ busy: false });
      // a link that opens cleanly needs no second click
      if (!needsProfile) setAutoTune(job.text);
    } catch (e) {
      const err = e as Error & { blocked?: boolean };
      if (!err.blocked) {
        setLinkState({ busy: false, error: err.message });
        return;
      }
      // LinkedIn, Naukri, Indeed: try the same job through JSearch when the link names it, else guide the user
      const blocked = url.trim();
      const hint = slugHints(blocked);
      const k = settings.search;
      if (hint.title && k.rapidApiKey) {
        try {
          const res = await fetch("/cvtuner/api/search", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ query: { title: `${hint.title}${hint.company ? ` ${hint.company}` : ""}`, location: "", country: "in" }, keys: { rapidApiKey: k.rapidApiKey } }),
          });
          const data = (await res.json()) as { jobs?: { title?: string; company?: string; text: string; url: string }[] };
          const same = data.jobs?.find((j) => (j.title ?? "").toLowerCase().includes(hint.title!.split(" ")[0]!) && (!hint.company || (j.company ?? "").toLowerCase().includes(hint.company.split(" ")[0]!)));
          if (same) {
            setDraft(same.text);
            setLinkMeta({ url: blocked, title: same.title, company: same.company });
            setLinkState({ busy: false, note: "Found this job through JSearch. Check it matches the posting." });
            return;
          }
        } catch {
          // fall through to the guided paste
        }
      }
      setLinkMeta({ url: blocked });
      setDraft("");
      setLinkState({ busy: false, blocked });
    }
  }

  /** Text copied from a whole job page is cleaned down to the description. */
  const takeCopied = (raw: string) => {
    const c = cleanCopiedJob(raw);
    setDraft(c.text);
    if (c.title || c.company) setLinkMeta((m) => ({ ...m, title: c.title ?? m.title, company: c.company ?? m.company }));
    setLinkState({ busy: false, note: c.cleaned ? `Description extracted from the copied page (${c.text.split(/\s+/).length} words). Check it, then tune.` : undefined });
  };

  const runAi = async (jd: string, confirmedNow = confirmed) => {
    const rule = tailor(profile, jd, { voice: settings.voice, confirmedSkills: confirmedNow });
    setAiState({ busy: true });
    try {
      const input = {
        resume: profile,
        jd,
        voice: settings.voice,
        confirmedSkills: confirmedNow,
        gaps: rule.gaps.map((g) => g.name),
        language: DOC_LANGUAGES[settings.lang]?.name ?? "English",
        skillConfirm: settings.skillConfirm,
        suggestMetrics: settings.suggestMetrics,
      };
      const reply = await aiChat(aiState_.ai, buildTailorPrompt(input));
      const outcome = validateAiTailor(extractJson(reply), input, rule);
      if (outcome.inferred.length) {
        setConfirmed((prev) => [...new Set([...prev, ...outcome.inferred.map((i) => i.skill)])]);
        setAutoEvidence((prev) => ({ ...prev, ...Object.fromEntries(outcome.inferred.map((i) => [i.skill, `AI: “${i.evidence}”`])) }));
      }
      setAiRun({ ...outcome, jd, voice: settings.voice, label: aiState_.label });
      setOverrides({});
      setAiState({ busy: false });
    } catch (e) {
      setAiRun(null);
      setAiState({ busy: false, error: `${(e as Error).message} Showing rule-engine changes instead.` });
    }
  };

  const analyze = (jd = draft) => {
    setAnalyzed(jd);
    setEdited(null);
    window.scrollTo(0, 0);
    if (jd !== openJob?.jd) {
      setJobId(null);
      setLetter(undefined);
    }
    let confirmedNow = confirmed;
    if (settings.skillConfirm === "auto") {
      // confirm missing skills the resume already proves, e.g. "supply chain management" ← "managed the supply chain"
      const missingNow = tailor(profile, jd, { confirmedSkills: confirmed }).gaps.map((g) => g.name);
      const found = inferSkillsFromResume(profile, missingNow);
      if (found.length) {
        confirmedNow = [...new Set([...confirmed, ...found.map((f) => f.skill)])];
        setConfirmed(confirmedNow);
        setAutoEvidence((prev) => ({ ...prev, ...Object.fromEntries(found.map((f) => [f.skill, `Your resume: “${f.evidence}”`])) }));
      }
    }
    if (useAi) void runAi(jd, confirmedNow);
    else setAiRun(null);
  };

  // waits for the AI check, so a job opened from another app isn't tuned by the rule engine by accident
  const [autoTune, setAutoTune] = useState<string | null>(null);
  useEffect(() => {
    if (!autoTune || aiState_.loading) return;
    setAutoTune(null);
    analyze(autoTune);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoTune, aiState_.loading]);

  const toggleConfirm = (k: KeywordMatch) => {
    setConfirmed((prev) => (prev.includes(k.name) ? prev.filter((x) => x !== k.name) : [...prev, k.name]));
    setAutoEvidence(({ [k.name]: _drop, ...rest }) => rest);
  };

  const setOverride = (s: Suggestion, o: Override) => setOverrides((prev) => ({ ...prev, [keyOf(s)]: { ...prev[keyOf(s)], ...o } }));

  const save = () => {
    if (!result) return;
    const now = Date.now();
    const id = jobId ?? newId("job");
    setJobId(id);
    onSave({
      id,
      title: title ?? "Untitled role",
      company,
      jd: analyzed,
      url: linkMeta.url,
      createdAt: openJob?.id === id ? openJob.createdAt : now,
      updatedAt: now,
      confirmedSkills: confirmed,
      suggestions,
      engine: aiCurrent ? "ai" : "rules",
      coverLetter: letter,
      customResume: edited ?? undefined,
      score: result.score,
      status: openJob?.id === id ? openJob.status : "saved",
      appliedAt: openJob?.id === id ? openJob.appliedAt : undefined,
      notes: openJob?.id === id ? openJob.notes : undefined,
    });
  };

  const covered = result?.keywords.filter((k) => k.coverage === "covered") ?? [];
  const missing = result?.keywords.filter((k) => k.coverage === "missing") ?? [];
  const style = { template: settings.template, lang: settings.lang, boldMetrics: settings.boldMetrics };
  const ats = useMemo(
    () => (result ? atsReport(tuned, result, { pages, singleColumn: TEMPLATES[settings.template]?.singleColumn !== false }) : null),
    [tuned, result, pages, settings.template],
  );

  const openAssistant = useCallback(() => select("ask", true), [select]);
  const link = /^https?:\/\/\S+$/i.test(draft.trim()) ? draft.trim() : null;
  const reset = () => {
    setDraft("");
    setAnalyzed("");
    setConfirmed([]);
    setAutoEvidence({});
    setOverrides({});
    setJobId(null);
    setAiRun(null);
    setAiState({ busy: false });
    setEdited(null);
    setLetter(undefined);
    setLinkMeta({});
    setLinkState({ busy: false });
  };

  if (!result) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col pt-[clamp(1.5rem,8vh,5.5rem)]">
        <h1 className="text-3xl md:text-4xl">Which job are you going for?</h1>
        <p className="text-muted mt-2 max-w-[58ch]">Paste the job description or a link to it. You get a version of your resume matched to that job, and your profile stays as it is.</p>

        {needsProfile ? (
          <div className="note mt-5">
            <span>Add your resume first, so there is something to tune.</span>
            <Button variant="primary" onClick={onAddProfile}>
              Add resume
            </Button>
          </div>
        ) : null}

        <form
          className="composer mt-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (link) void loadLink(link);
            else if (draft.trim()) analyze();
          }}
        >
          <textarea
            className="max-h-[50vh] min-h-40"
            placeholder="Paste a job link from LinkedIn, Naukri, Indeed or a company's careers page, or the full job description"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onPaste={(e) => {
              // a whole copied LinkedIn / Naukri / Indeed page is trimmed to the description
              const pasted = e.clipboardData.getData("text");
              if (!draft.trim() && cleanCopiedJob(pasted).cleaned) {
                e.preventDefault();
                takeCopied(pasted);
              }
            }}
            aria-label="Job description or link"
          />
          <div className="composer-bar !flex-nowrap">
            <button type="button" className="btn btn--quiet min-w-0 !shrink !px-2" onClick={onOpenSettings} title="Change the AI in Settings">
              <Sparkles size={16} aria-hidden />
              <span className="truncate">{useAi ? aiState_.short : aiState_.loading ? "Checking for AI…" : aiState_.ready ? "AI is off" : "Connect an AI"}</span>
            </button>
            <Button type="submit" variant="primary" disabled={!draft.trim() || linkState.busy || (needsProfile && !link)} aria-busy={linkState.busy}>
              {linkState.busy ? "Getting the job…" : link ? "Get this job" : "Tune my resume"} <ArrowRight size={16} aria-hidden />
            </Button>
          </div>
        </form>

        <div className="mt-3 flex flex-col gap-3">
          {linkState.error ? (
            <p className="note note--warn" role="alert">
              {linkState.error}
            </p>
          ) : null}
          {linkState.note ? (
            <p className="note" role="status">
              {linkState.note}
            </p>
          ) : null}
          {linkState.blocked ? <PortalHelp url={linkState.blocked} onText={takeCopied} hasJsearch={!!settings.search.rapidApiKey} onOpenSettings={onOpenSettings} /> : null}
          <p className="text-muted flex gap-4 text-sm">
            {draft ? (
              <button type="button" className="link" onClick={reset}>
                Clear
              </button>
            ) : (
              <button type="button" className="link" onClick={() => setDraft(SAMPLE_JD)}>
                Try a sample job
              </button>
            )}
          </p>
        </div>
      </div>
    );
  }

  const unconfirmed = missing.filter((k) => !k.confirmed).length;
  const accepted = suggestions.filter((s) => s.accepted).length;
  const issues = ats?.checks.filter((c) => c.status !== "pass").length ?? 0;

  return (
    <>
      <PageHead
        title={title ?? "Your tuned resume"}
        sub={
          <>
            {company ?? "Company not named"}
            {linkMeta.url ? (
              <>
                {" · "}
                <a href={linkMeta.url} target="_blank" rel="noreferrer">
                  posting
                </a>
              </>
            ) : null}
          </>
        }
        actions={
          <>
            <Button variant="ghost" onClick={reset}>
              <Plus size={16} aria-hidden /> <span className="max-sm:hidden">New job</span>
              <span className="visually-hidden sm:hidden">New job</span>
            </Button>
            <Button onClick={save}>
              <Save size={16} aria-hidden />
              <span>
                {jobId ? "Update" : "Save"}
                <span className="max-sm:hidden">{jobId ? " saved" : " version"}</span>
              </span>
            </Button>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-3 gap-2 sm:gap-3 md:mb-6">
        <Stat label="Job match" value={`${Math.max(result.score, result.projectedScore)}%`} note={result.projectedScore > result.score ? `was ${result.score}%` : `${covered.length} of ${covered.length + missing.length} skills`} meter={Math.max(result.score, result.projectedScore)} from={result.score} onClick={() => select("skills", false)} />
        <Stat label="ATS check" value={ats ? `${ats.score}` : "…"} note={issues ? `${issues} to fix` : "ready"} meter={ats?.score ?? 0} onClick={() => select("ats", false)} />
        <Stat
          label="Missing skills"
          value={`${unconfirmed}`}
          note={unconfirmed ? "to check" : "all covered"}
          meter={missing.length + covered.length ? ((missing.length + covered.length - unconfirmed) / (missing.length + covered.length)) * 100 : 100}
          onClick={() => select("skills", false)}
        />
      </div>

      {edited ? (
        <div className="note mb-4" role="status">
          <span>This version has edits from the assistant. Changes you tick won&apos;t affect it until you reset them.</span>
          <button type="button" className="link" onClick={() => setEdited(null)}>
            Reset edits
          </button>
        </div>
      ) : null}
      {aiState.error ? (
        <p className="note note--warn mb-4" role="alert">
          {aiState.error}
        </p>
      ) : null}

      <Workspace
        label="Tuned resume views"
        main={panes.main}
        side={panes.side}
        focus={panes.focus}
        onSelect={(id) => select(id, id === "preview" || id === "ask")}
        panes={[
          {
            id: "changes",
            label: "Changes",
            icon: ListChecks,
            count: accepted,
            node: (
              <Changes
                suggestions={suggestions}
                onChange={setOverride}
                aiLabel={aiCurrent?.label}
                staleVoice={!!aiCurrent && aiCurrent.voice !== settings.voice}
                rejected={aiCurrent?.rejected ?? []}
                busy={aiState.busy}
                onRerunAi={useAi ? () => void runAi(analyzed) : undefined}
                voice={settings.voice}
                onVoice={(voice) => {
                  setSettings({ ...settings, voice });
                  setOverrides((prev) => Object.fromEntries(Object.entries(prev).map(([k, v]) => [k, { accepted: v.accepted }])));
                }}
              />
            ),
          },
          {
            id: "preview",
            label: "Preview",
            icon: FileText,
            side: true,
            node: <Preview resume={tuned} maxPages={settings.maxPages} keywords={keywords} protect={protect} title={title} company={company} style={style} onPages={setPages} />,
          },
          {
            id: "ask",
            label: "Ask AI",
            icon: Sparkles,
            side: true,
            fill: true,
            node: <Assistant resume={tuned} onApply={setEdited} settings={settings} setSettings={setSettings} context="tune" jd={analyzed} onOpen={openAssistant} />,
          },
          {
            id: "skills",
            label: "Skills",
            icon: Target,
            node: (
              <Skills
                covered={covered}
                missing={missing}
                evidence={autoEvidence}
                onToggle={toggleConfirm}
                note={`${settings.skillConfirm === "auto" ? "Auto mode confirms only skills a line of your resume proves; tap one to undo it. " : ""}CVTuner never adds a skill you haven't confirmed.${useAi && aiCurrent ? " Re-run AI after confirming skills." : ""}`}
              >
                <JdHighlight text={analyzed} keywords={result.keywords} />
              </Skills>
            ),
          },
          { id: "ats", label: "ATS check", icon: Gauge, node: ats ? <AtsCard report={ats} /> : null },
          {
            id: "letter",
            label: "Cover letter",
            icon: Mail,
            node: (
              <CoverLetterCard
                resume={tuned}
                jd={analyzed}
                keywords={result.keywords}
                gaps={result.gaps.map((g) => g.name)}
                title={title}
                company={company}
                settings={settings}
                useAi={useAi}
                ai={aiState_.ai}
                value={letter}
                onChange={setLetter}
              />
            ),
          },
          { id: "design", label: "Design", icon: Palette, node: <Design settings={settings} setSettings={setSettings} className="card p-4 sm:p-5" /> },
        ]}
      />
    </>
  );
}

/** One of the three numbers that say how the application stands. Opens the pane that explains it. */
function Stat({ label, value, note, meter, from, onClick }: { label: string; value: string; note: string; meter: number; from?: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="card hover:border-line flex min-w-0 flex-col gap-2 px-3 py-3 text-left transition-colors sm:px-4">
      <span className="text-muted truncate text-xs font-medium">{label}</span>
      <span className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-2xl leading-none font-semibold tracking-tight tabular-nums">{value}</span>
        <span className="text-muted truncate text-xs">{note}</span>
      </span>
      <Meter value={meter} from={from} />
    </button>
  );
}

function Skills({
  covered,
  missing,
  evidence,
  onToggle,
  note,
  children,
}: {
  covered: KeywordMatch[];
  missing: KeywordMatch[];
  evidence: Record<string, string>;
  onToggle: (k: KeywordMatch) => void;
  note: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4">
      {missing.length ? (
        <Card title="Missing from your resume">
          <p className="text-muted mb-3 text-sm">Tap the ones you really have, and they go in at the top of your skills.</p>
          <div className="flex flex-wrap gap-2">
            {missing.map((k) => (
              <button
                key={k.name}
                type="button"
                onClick={() => onToggle(k)}
                aria-pressed={k.confirmed}
                title={evidence[k.name] ? `Auto-confirmed. ${evidence[k.name]} Tap to undo.` : undefined}
                className={`chip ${k.confirmed ? "chip--confirmed" : "chip--missing"}`}
              >
                {k.confirmed ? <Check size={14} aria-hidden /> : <Plus size={14} aria-hidden />}
                {k.name}
                {evidence[k.name] ? <span className="opacity-70">auto</span> : null}
              </button>
            ))}
          </div>
          <p className="text-muted mt-4 text-xs">{note}</p>
        </Card>
      ) : null}
      <Card title="Already in your resume">
        {covered.length ? (
          <div className="flex flex-wrap gap-2">
            {covered.map((k) => (
              <span key={k.name} className="chip chip--ok">
                {k.name}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-muted text-sm">None of this job&apos;s skills were found in your resume. Check that your skills are filled in on Profile.</p>
        )}
      </Card>
      <Card title="Job description">
        {/* the marking is not colour alone: say what each one means */}
        <p className="text-muted mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          <mark className="kw-covered">In your resume</mark>
          <mark className="kw-missing">Missing</mark>
          <mark className="kw-confirmed">Confirmed by you</mark>
        </p>
        {children}
      </Card>
    </div>
  );
}

function Changes({
  suggestions,
  onChange,
  aiLabel,
  staleVoice,
  rejected,
  busy,
  onRerunAi,
  voice,
  onVoice,
}: {
  suggestions: Suggestion[];
  onChange: (s: Suggestion, o: Override) => void;
  aiLabel?: string;
  staleVoice: boolean;
  rejected: { text: string; reason: string }[];
  busy: boolean;
  onRerunAi?: () => void;
  voice: Settings["voice"];
  onVoice: (v: Settings["voice"]) => void;
}) {
  const bullets = suggestions.filter((s) => s.kind === "add-bullet");
  const other = suggestions.filter((s) => s.kind !== "add-bullet");
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented
          label="Sentence voice"
          value={voice}
          onChange={onVoice}
          options={[
            { value: "passive", label: "Passive voice" },
            { value: "active", label: "Action verbs" },
          ]}
        />
        <div className="flex items-center gap-2">
          {aiLabel ? <Badge tone="brand">Written by AI</Badge> : <Badge>Rule engine</Badge>}
          {onRerunAi ? (
            <Button variant="ghost" onClick={onRerunAi} disabled={busy} title={aiLabel}>
              <RefreshCw size={15} className={busy ? "animate-spin" : ""} aria-hidden /> {busy ? "Writing…" : aiLabel ? "Re-run AI" : "Write with AI"}
            </Button>
          ) : null}
        </div>
      </div>
      {staleVoice ? (
        <p className="note note--warn" role="status">
          You changed the voice. Re-run AI to rewrite these lines.
        </p>
      ) : null}
      {busy ? (
        <div className="card flex flex-col gap-3 p-5" role="status">
          <p className="text-sm font-medium">AI is matching your experience to this job…</p>
          <div className="skeleton h-3.5 w-11/12" />
          <div className="skeleton h-3.5 w-4/5" />
          <div className="skeleton h-3.5 w-3/5" />
        </div>
      ) : null}
      {!suggestions.length ? (
        <p className="card text-muted p-5 text-sm">No safe changes found. Add more detail to your profile, or confirm missing skills you actually have.</p>
      ) : (
        <ul className={`flex flex-col gap-3 transition-opacity ${busy ? "pointer-events-none opacity-50" : ""}`}>
          {other.map((s) => (
            <li key={keyOf(s)}>
              <label className={`card flex cursor-pointer items-start gap-3 p-4 ${s.accepted ? "" : "opacity-60"}`}>
                <input type="checkbox" className="mt-0.5" checked={s.accepted} onChange={(e) => onChange(s, { accepted: e.target.checked })} />
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block font-medium">
                    {s.kind === "reorder-skills" ? "Put this job's skills first" : s.kind === "add-skills" ? "Add confirmed skills at the top" : s.kind === "summary" ? (s.replace ? "Replace the summary" : "Add to the summary") : null}
                  </span>
                  <span className="text-muted mt-0.5 block">{s.kind === "reorder-skills" ? `${s.order.slice(0, 6).join(", ")}…` : s.kind === "add-skills" ? s.skills.join(", ") : s.kind === "summary" ? s.text : null}</span>
                </span>
              </label>
            </li>
          ))}
          {bullets.map((s) =>
            s.kind === "add-bullet" ? (
              <li key={keyOf(s)} className={`card flex items-start gap-3 p-4 ${s.accepted ? "" : "opacity-60"}`}>
                <input type="checkbox" className="mt-0.5" checked={s.accepted} onChange={(e) => onChange(s, { accepted: e.target.checked })} aria-label={`Include: ${s.text}`} />
                <div className="min-w-0 flex-1">
                  <p className="text-muted mb-1.5 text-xs">
                    {/* core joins position and company with a middle dot; the page uses "at" */}
                    New line in <span className="text-ink font-medium">{s.targetLabel.replace(" · ", " at ")}</span>
                  </p>
                  <textarea
                    className="field field-sizing-content !min-h-0 resize-none"
                    rows={1}
                    value={s.text}
                    onChange={(e) => onChange(s, { text: e.target.value })}
                    aria-label="Edit the new line"
                  />
                  <p className="text-muted mt-1.5 truncate text-xs" title={s.source}>
                    {s.source === "AI suggestion" ? "Written by AI from your experience" : `Because the job says “${s.source}”`}
                  </p>
                </div>
              </li>
            ) : null,
          )}
        </ul>
      )}
      {rejected.length ? (
        <details className="card px-4 py-3 text-sm">
          <summary className="font-medium">
            {rejected.length} AI line{rejected.length > 1 ? "s" : ""} removed by the truth check
          </summary>
          <ul className="mt-2 flex flex-col gap-2">
            {rejected.map((r, i) => (
              <li key={i} className="text-muted text-sm">
                <span className="line-through">{r.text}</span>
                <span className="block text-xs">{r.reason}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
