"use client";

import { matchScore, newId } from "@cvtuner/core";
import { BriefcaseBusiness, FileUser, ListChecks, Menu as MenuIcon, Monitor, Moon, Settings as SettingsIcon, Sparkles, Sun, Users, WandSparkles, X, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAi } from "@/lib/ai";
import { INCOMING_KEY, isProfileEmpty, useJobs, useMode, useProfile, useSettings, type Mode, type SavedJob } from "@/lib/store";
import { HistoryView } from "./HistoryView";
import { JobsView } from "./JobsView";
import { ProfileView } from "./ProfileView";
import { ScreenView } from "./ScreenView";
import { SettingsView } from "./SettingsView";
import { TailorView } from "./TailorView";

type Tab = "tune" | "profile" | "jobs" | "saved" | "screen" | "settings";

const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: "profile", label: "Profile", icon: FileUser },
  { id: "tune", label: "Tune", icon: WandSparkles },
  { id: "jobs", label: "Jobs", icon: BriefcaseBusiness },
  { id: "saved", label: "Tracker", icon: ListChecks },
];
/** used now and then, so they sit apart, and under "More" on a phone */
const MORE: typeof TABS = [
  { id: "screen", label: "Screen", icon: Users },
  { id: "settings", label: "Settings", icon: SettingsIcon },
];

const MODES: { id: Mode; label: string; icon: LucideIcon }[] = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "auto", label: "Auto", icon: Monitor },
];

export function App() {
  const [profile, setProfile, profileReady] = useProfile();
  const [jobs, setJobs] = useJobs();
  const [settings, setSettings] = useSettings();
  const [mode, setMode] = useMode();
  // the profile comes first: upload it, then tune and search jobs from it
  const [tab, setTab] = useState<Tab>("profile");
  const [openJob, setOpenJob] = useState<SavedJob | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  // Tune stays mounted once opened, so a tuned resume survives a trip to Settings; a new key starts it fresh
  const [tuneKey, setTuneKey] = useState(0);
  const tuneOpened = useRef(false);
  if (tab === "tune") tuneOpened.current = true;
  const ai = useAi(settings);
  const go = useCallback((next: Tab) => {
    setTab(next);
    setMore(false);
    window.scrollTo(0, 0);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4500);
    return () => clearTimeout(t);
  }, [notice]);

  // a job shared in from another app or the extension opens on Tune; "Save to tracker" files it instead
  useEffect(() => {
    if (!profileReady) return;
    try {
      const raw = localStorage.getItem(INCOMING_KEY);
      if (!raw) return;
      const inc = JSON.parse(raw) as { text?: string; url?: string; title?: string; company?: string; source?: string; action?: string };
      if (inc.action === "save" && inc.text) {
        localStorage.removeItem(INCOMING_KEY);
        const now = Date.now();
        const job: SavedJob = {
          id: newId("job"),
          title: inc.title || "Untitled role",
          company: inc.company || undefined,
          url: inc.url,
          jd: inc.text,
          createdAt: now,
          updatedAt: now,
          confirmedSkills: [],
          suggestions: [],
          score: matchScore(profile, inc.text).score,
          status: "saved",
        };
        setJobs((prev) => (prev.some((j) => j.url && j.url === job.url) ? prev : [job, ...prev]));
        setNotice(`Saved “${job.title}”${inc.source ? ` from ${inc.source}` : ""} to your tracker.`);
        setTab("saved");
      } else setTab("tune");
    } catch {
      // storage blocked
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileReady]);

  const needsProfile = profileReady && isProfileEmpty(profile);
  const tuneNew = () => {
    setOpenJob(null);
    setTuneKey((k) => k + 1);
    go("tune");
  };

  const navItem = (t: (typeof TABS)[number]) => (
    <button key={t.id} type="button" onClick={() => go(t.id)} aria-current={tab === t.id ? "page" : undefined} className="nav-item nav-item--rail">
      <t.icon size={19} aria-hidden />
      <span>{t.label}</span>
      {t.id === "saved" && jobs.length ? <span className="count ml-auto hidden xl:inline">{jobs.length}</span> : null}
    </button>
  );

  return (
    <div className="min-h-dvh pb-[var(--tabbar)] md:pl-[84px] xl:pl-[228px]">
      <a className="skip" href="#main">
        Skip to content
      </a>

      {/* desktop and tablet: the side nav. The bottom gap leaves room for the TechSwitch badge. */}
      <aside className="border-rule bg-plate fixed inset-y-0 left-0 z-[200] hidden w-[84px] flex-col border-r px-2.5 pb-[72px] md:flex xl:w-[228px] xl:px-3">
        <a href="/cvtuner" className="flex h-16 shrink-0 items-center justify-center gap-2.5 no-underline xl:justify-start xl:px-2" aria-label="CVTuner home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/cvtuner/icon.svg" alt="" width={30} height={30} />
          <span className="hidden text-lg leading-none font-semibold tracking-tight xl:inline">CVTuner</span>
        </a>
        <nav aria-label="Main" className="flex flex-1 flex-col gap-1 pt-2">
          {TABS.map(navItem)}
          <div className="border-rule my-2 border-t" />
          {MORE.map(navItem)}
        </nav>
        <AiStatus label={ai.short} ready={ai.on} loading={ai.loading} off={settings.engine === "rules"} onClick={() => go("settings")} />
        <div className="mt-2 flex justify-center xl:justify-start">
          <ModeSwitch mode={mode} setMode={setMode} />
        </div>
      </aside>

      <main id="main" className="mx-auto w-full max-w-[1480px] px-4 pb-10 md:px-6">
        <div hidden={tab !== "tune"}>
          {tuneOpened.current ? (
          <TailorView
            key={tuneKey}
            profile={profile}
            needsProfile={needsProfile}
            onAddProfile={() => go("profile")}
            settings={settings}
            setSettings={setSettings}
            openJob={openJob}
            onOpenSettings={() => go("settings")}
            onSave={(job) => {
              setJobs((prev) => [job, ...prev.filter((j) => j.id !== job.id)]);
              setOpenJob(job);
              setNotice(`Saved “${job.title}” to your tracker.`);
            }}
          />
          ) : null}
        </div>
        {/* kept mounted so an unsaved draft survives switching tabs */}
        <div hidden={tab !== "profile"}>
          <ProfileView profile={profile} setProfile={setProfile} loaded={profileReady} active={tab === "profile"} onNext={go} onNotice={setNotice} settings={settings} setSettings={setSettings} />
        </div>
        {tab === "saved" && (
          <HistoryView
            jobs={jobs}
            onNew={tuneNew}
            onOpen={(j) => {
              setOpenJob(j);
              setTuneKey((k) => k + 1);
              go("tune");
            }}
            onDelete={(id) => setJobs((prev) => prev.filter((j) => j.id !== id))}
            onUpdate={(job) => setJobs((prev) => prev.map((j) => (j.id === job.id ? job : j)))}
          />
        )}
        {tab === "jobs" && <JobsView profile={profile} settings={settings} onOpenSettings={() => go("settings")} onAddProfile={() => go("profile")} onTune={tuneNew} />}
        {tab === "settings" && <SettingsView settings={settings} setSettings={setSettings} mode={<ModeSwitch mode={mode} setMode={setMode} labels />} />}
        {/* kept mounted so uploaded candidates survive tab switches */}
        <div hidden={tab !== "screen"}>
          <ScreenView />
        </div>
      </main>

      {notice ? (
        <div className="toast" role="status">
          <span>{notice}</span>
          <button type="button" className="grid size-8 shrink-0 place-items-center rounded-lg opacity-70 hover:opacity-100" onClick={() => setNotice(null)} aria-label="Dismiss">
            <X size={16} aria-hidden />
          </button>
        </div>
      ) : null}

      {/* phones: four places and "More" */}
      <nav className="bg-plate border-rule fixed inset-x-0 bottom-0 z-[200] grid grid-cols-5 border-t pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Main">
        {TABS.map((t) => (
          <button key={t.id} type="button" onClick={() => go(t.id)} className="nav-tab" aria-current={tab === t.id ? "page" : undefined}>
            <t.icon size={21} aria-hidden />
            {t.label}
          </button>
        ))}
        <MoreMenu open={more} setOpen={setMore} current={tab} onGo={go} mode={<ModeSwitch mode={mode} setMode={setMode} />} />
      </nav>
    </div>
  );
}

function ModeSwitch({ mode, setMode, labels }: { mode: Mode; setMode: (m: Mode) => void; labels?: boolean }) {
  // the narrow rail has room for one button, so there it steps through the three
  const next = MODES[(MODES.findIndex((m) => m.id === mode) + 1) % MODES.length]!;
  const Now = MODES.find((m) => m.id === mode)!.icon;
  const all = (
    <div role="radiogroup" aria-label="Colour mode" className="cells">
      {MODES.map((m) => (
        <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} aria-label={m.label} title={m.label} onClick={() => setMode(m.id)} className="cell">
          <m.icon size={16} aria-hidden />
          {labels ? m.label : null}
        </button>
      ))}
    </div>
  );
  if (labels) return all;
  return (
    <>
      <span className="md:hidden xl:block">{all}</span>
      <button type="button" className="btn btn--icon btn--quiet hidden md:max-xl:inline-flex" onClick={() => setMode(next.id)} aria-label={`Colour mode: ${mode}. Switch to ${next.label}`} title={`Colour mode: ${mode}`}>
        <Now size={18} aria-hidden />
      </button>
    </>
  );
}

/** Which AI is writing, or that none is connected. Always one click from fixing it. */
function AiStatus({ label, ready, loading, off, onClick }: { label: string; ready: boolean; loading: boolean; off: boolean; onClick: () => void }) {
  const text = loading ? "Checking AI" : ready ? label : off ? "AI is off" : "Connect AI";
  return (
    <button
      type="button"
      onClick={onClick}
      title={ready ? `Writing with ${label}` : "CVTuner uses its basic rule engine until an AI is connected"}
      className={`nav-item nav-item--rail ${ready || loading || off ? "" : "bg-accent-soft text-accent"}`}
    >
      <Sparkles size={18} aria-hidden />
      <span className="xl:min-w-0 xl:truncate">
        <span className="xl:hidden">AI</span>
        <span className="hidden xl:inline">{text}</span>
      </span>
      <span className={`size-2 shrink-0 rounded-full xl:ml-auto ${ready ? "bg-ok" : "bg-line"}`} aria-hidden />
    </button>
  );
}

function MoreMenu({ open, setOpen, current, onGo, mode }: { open: boolean; setOpen: (v: boolean) => void; current: Tab; onGo: (t: Tab) => void; mode: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open, setOpen]);
  return (
    <div ref={root} className="relative">
      <button type="button" className="nav-tab w-full" aria-expanded={open} aria-current={MORE.some((m) => m.id === current) ? "page" : undefined} onClick={() => setOpen(!open)}>
        <MenuIcon size={21} aria-hidden />
        More
      </button>
      {open ? (
        <div className="menu" style={{ top: "auto", bottom: "calc(100% + 10px)", right: 10 }}>
          {MORE.map((m) => (
            <button key={m.id} type="button" className="menu-item" onClick={() => onGo(m.id)}>
              <m.icon size={18} aria-hidden /> {m.id === "screen" ? "Screen candidates" : m.label}
            </button>
          ))}
          <div className="border-rule mt-1.5 flex items-center justify-between gap-3 border-t px-2.5 pt-2.5 pb-1">
            <span className="text-sm">Theme</span>
            {mode}
          </div>
        </div>
      ) : null}
    </div>
  );
}
