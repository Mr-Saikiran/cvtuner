"use client";

import { matchScore, portalSearchLinks, profileSearchQuery, type Resume, type SearchQuery } from "@cvtuner/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { INCOMING_KEY, useSearchRun, type SearchRun, type Settings } from "@/lib/store";
import { ExternalLink } from "lucide-react";
import { JobRow, MinMatch } from "./JobRow";
import { Button } from "./ui";

const STALE_MS = 6 * 60 * 60 * 1000;
const COUNTRIES: [string, string][] = [
  ["in", "India"], ["us", "United States"], ["gb", "United Kingdom"], ["ca", "Canada"], ["au", "Australia"],
  ["de", "Germany"], ["sg", "Singapore"], ["nl", "Netherlands"], ["fr", "France"], ["ae", "UAE"],
];
const SOURCE_NAME: Record<string, string> = { remotive: "Remotive", jobicy: "Jobicy", adzuna: "Adzuna", jsearch: "JSearch (LinkedIn, Indeed, Naukri…)" };

/**
 * Finds jobs from the profile. Runs on its own when the tab opens, you are online and the
 * last search is old or was for a different title. Portals that forbid automated access
 * (LinkedIn, Naukri, Indeed) open as pre-filled searches instead.
 */
export function JobSearch({ profile, settings, onTune, onOpenSettings, onAddProfile }: { profile: Resume; settings: Settings; onTune: () => void; onOpenSettings: () => void; onAddProfile: () => void }) {
  const fromProfile = useMemo(() => profileSearchQuery(profile), [profile]);
  const [run, setRun] = useSearchRun();
  const [q, setQ] = useState<SearchQuery>(fromProfile);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [minScore, setMinScore] = useState(0);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const search = useCallback(
    async (query: SearchQuery) => {
      if (!query.title.trim()) return;
      setBusy(true);
      setError(null);
      try {
        const { search: k } = settings;
        const res = await fetch("/cvtuner/api/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query, keys: { adzunaId: k.adzunaId, adzunaKey: k.adzunaKey, rapidApiKey: k.rapidApiKey } }),
        });
        const data = (await res.json()) as Omit<SearchRun, "ranAt" | "jobs"> & { jobs?: SearchRun["jobs"]; error?: string };
        if (!res.ok) throw new Error(data.error ?? `Search failed (${res.status})`);
        const jobs = (data.jobs ?? []).map((j) => ({ ...j, ...matchScore(profile, j.text) })).sort((a, b) => b.score - a.score);
        setRun({ query: data.query, ranAt: Date.now(), jobs, sources: data.sources });
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    },
    [profile, settings, setRun],
  );

  // automatic search: once per visit, when online, and only if the last run is stale or for another title
  const auto = useRef(false);
  useEffect(() => {
    if (auto.current || !settings.search.auto || !online || !fromProfile.title) return;
    auto.current = true;
    const stale = !run || Date.now() - run.ranAt > STALE_MS || run.query.title !== fromProfile.title;
    if (stale) {
      setQ(fromProfile);
      void search(fromProfile);
    } else setQ(run.query);
  }, [online, fromProfile, run, search, settings.search.auto]);

  const portals = portalSearchLinks(q);
  const shown = (run?.jobs ?? []).filter((j) => j.score >= minScore);
  const hasKeys = !!settings.search.rapidApiKey || !!(settings.search.adzunaId && settings.search.adzunaKey);

  const tune = (text: string, url: string, title?: string) => {
    try {
      localStorage.setItem(INCOMING_KEY, JSON.stringify({ text, url, title }));
    } catch {
      // storage blocked
    }
    onTune();
  };

  if (!fromProfile.title) {
    return (
      <section className="card flex flex-col items-start gap-4 p-6">
        <div>
          <h2>Add your resume to find matching jobs</h2>
          <p className="text-muted mt-1 text-sm">CVTuner searches from your headline and city on its own, and ranks what it finds against your skills.</p>
        </div>
        <Button variant="primary" onClick={onAddProfile}>
          Add resume
        </Button>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        className="card grid gap-3 p-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1fr)_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          void search(q);
        }}
      >
        <label className="flex flex-col gap-1.5">
          <span className="field-label">Job title</span>
          <input className="field" value={q.title} onChange={(e) => setQ({ ...q, title: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="field-label">City</span>
          <input className="field" value={q.location} onChange={(e) => setQ({ ...q, location: e.target.value })} placeholder="Any" />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="field-label">Country</span>
          <select className="field" value={q.country} onChange={(e) => setQ({ ...q, country: e.target.value })}>
            {COUNTRIES.map(([c, n]) => (
              <option key={c} value={c}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="primary" disabled={busy || !online || !q.title.trim()} aria-busy={busy}>
          {busy ? "Searching…" : "Search"}
        </Button>
        <div className="flex flex-wrap items-center gap-2 sm:col-span-full">
          <span className="text-muted text-xs">Same search on</span>
          {portals.map((p) => (
            <a key={p.name} href={p.url} target="_blank" rel="noreferrer" className="chip">
              {p.name} <ExternalLink size={13} aria-hidden />
            </a>
          ))}
        </div>
      </form>

      {!online ? <p className="note note--warn">You&apos;re offline. Search runs when you&apos;re back online.</p> : null}
      {error ? (
        <p className="note note--warn" role="alert">
          {error}
        </p>
      ) : null}
      {run && !hasKeys ? (
        <div className="note">
          <span>These are remote roles only. Add a free search key to see local jobs, and listings from LinkedIn, Indeed and Naukri.</span>
          <button type="button" className="link" onClick={onOpenSettings}>
            Add a key
          </button>
        </div>
      ) : null}

      <section className="card" aria-label="Matching jobs">
        <div className="card-head">
          <h2>{busy && !run ? "Searching…" : `${shown.length} job${shown.length === 1 ? "" : "s"}`}</h2>
          <MinMatch value={minScore} onChange={setMinScore} />
        </div>
        <div className="px-5 pb-2 max-sm:px-4">
          {busy && !run ? (
            <div className="flex flex-col gap-3 py-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="skeleton h-12 w-full" />
              ))}
            </div>
          ) : !shown.length ? (
            <p className="text-muted py-4 text-sm">{run ? "No jobs found. Try a broader title, another city, or a lower match." : "Press Search to look for jobs."}</p>
          ) : (
            <ul className={busy ? "opacity-50" : ""}>
              {shown.slice(0, 120).map((j) => (
                <JobRow key={j.id ?? j.url} title={j.title} company={j.company} location={j.location} url={j.url} score={j.score} missing={j.missing} via={j.via} onTune={() => tune(j.text, j.url, j.title)} />
              ))}
            </ul>
          )}
        </div>
      </section>
      {run?.sources.length ? (
        <p className="text-muted px-1 text-xs">
          Searched {run.sources.map((s) => `${SOURCE_NAME[s.source] ?? s.source} (${s.error ?? s.count})`).join(", ")} on {new Date(run.ranAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.
        </p>
      ) : null}
    </div>
  );
}
