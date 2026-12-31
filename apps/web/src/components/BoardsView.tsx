"use client";

import { detectAts, isBlockedHost, matchScore, newId, type Resume } from "@cvtuner/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchJob } from "@/lib/ai";
import { INCOMING_KEY, useBoards, type WatchedBoard } from "@/lib/store";
import { Trash2 } from "lucide-react";
import { JobRow, MinMatch } from "./JobRow";
import { Button, Card, IconButton } from "./ui";

const AUTO_CHECK_MS = 6 * 60 * 60 * 1000;

/** Company job boards to watch. New postings are scored against the profile so the best matches float up. */
export function BoardsView({ profile, onTune }: { profile: Resume; onTune: () => void }) {
  const [boards, setBoards] = useBoards();
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [minScore, setMinScore] = useState(0);
  // read after mount so server and client render the same markup
  const [canAskNotify, setCanAskNotify] = useState(false);
  useEffect(() => setCanAskNotify(typeof Notification !== "undefined" && Notification.permission === "default"), []);

  const check = useCallback(
    async (board: WatchedBoard): Promise<WatchedBoard> => {
      try {
        const { jobs = [] } = await fetchJob(board.url, "board");
        const seen = new Set(board.seen);
        const firstRun = board.seen.length === 0;
        const scored = jobs.map((j) => {
          const { score, missing } = matchScore(profile, j.text);
          return { ...j, score, missing, isNew: !firstRun && !seen.has(j.id ?? j.url) };
        });
        return { ...board, jobs: scored, seen: scored.map((j) => j.id ?? j.url), lastChecked: Date.now(), error: undefined, name: board.name || scored[0]?.company || board.name };
      } catch (e) {
        return { ...board, error: (e as Error).message, lastChecked: Date.now() };
      }
    },
    [profile],
  );

  const checkAll = useCallback(
    async (list: WatchedBoard[], notify = false) => {
      setBusy("all");
      const updated: WatchedBoard[] = [];
      for (const b of list) updated.push(await check(b));
      setBoards(updated);
      setBusy(null);
      const fresh = updated.flatMap((b) => b.jobs.filter((j) => j.isNew && j.score >= 60));
      if (notify && fresh.length && typeof Notification !== "undefined" && Notification.permission === "granted") {
        new Notification(`CVTuner: ${fresh.length} new matching job${fresh.length > 1 ? "s" : ""}`, { body: fresh.slice(0, 3).map((j) => `${j.title} (${j.score}%)`).join("\n"), icon: "/cvtuner/icon.svg" });
      }
    },
    [check, setBoards],
  );

  // check automatically when the tab opens and the last check is old
  const auto = useRef(false);
  useEffect(() => {
    if (auto.current || !boards.length) return;
    auto.current = true;
    if (boards.some((b) => !b.lastChecked || Date.now() - b.lastChecked > AUTO_CHECK_MS)) void checkAll(boards, true);
  }, [boards, checkAll]);

  const add = async () => {
    setError(null);
    const ats = detectAts(url.trim());
    let host = "";
    try {
      host = new URL(url.trim()).hostname;
    } catch {
      // not a URL; handled below
    }
    if (isBlockedHost(host)) {
      setError(`${host.replace(/^www\./, "")} doesn't let apps read its listings, so it can't be watched. Use the links under “Matching jobs”, or add a free JSearch key in Settings to see their listings here.`);
      return;
    }
    if (!ats) {
      setError("Paste a careers page link from Greenhouse, Lever, Ashby, SmartRecruiters or Workable, e.g. https://boards.greenhouse.io/acme or https://jobs.lever.co/acme");
      return;
    }
    const name = "board" in ats ? ats.board : "company" in ats ? ats.company : "org" in ats ? ats.org : ats.account;
    if (boards.some((b) => detectAts(b.url)?.kind === ats.kind && b.name.toLowerCase() === name.toLowerCase())) {
      setError("You already watch this board.");
      return;
    }
    const board: WatchedBoard = { id: newId("board"), url: url.trim(), name, seen: [], jobs: [] };
    setBusy(board.id);
    const checked = await check(board);
    setBusy(null);
    if (checked.error) {
      setError(checked.error);
      return;
    }
    setBoards((prev) => [...prev, checked]);
    setUrl("");
  };

  const all = useMemo(
    () =>
      boards
        .flatMap((b) => b.jobs.map((j) => ({ ...j, board: b.name })))
        .filter((j) => j.score >= minScore)
        .filter((j) => !query || `${j.title} ${j.location} ${j.board}`.toLowerCase().includes(query.toLowerCase()))
        .sort((a, b) => Number(b.isNew) - Number(a.isNew) || b.score - a.score),
    [boards, query, minScore],
  );

  const tune = (text: string, jobUrl: string, title?: string) => {
    try {
      localStorage.setItem(INCOMING_KEY, JSON.stringify({ text, url: jobUrl, title }));
    } catch {
      // storage blocked — nothing to hand over
    }
    onTune();
  };

  return (
    <div className="flex flex-col gap-4">
      <Card
        title="Watch a company"
        actions={
          canAskNotify && boards.length ? (
            <Button variant="ghost" onClick={() => void Notification.requestPermission().then(() => setCanAskNotify(false))}>
              Notify me about new matches
            </Button>
          ) : null
        }
      >
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <input className="field" type="url" placeholder="https://boards.greenhouse.io/company" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Careers page link" />
          <Button type="submit" variant="primary" disabled={!url.trim() || !!busy}>
            {busy && busy !== "all" ? "Checking…" : "Watch"}
          </Button>
        </form>
        {error ? (
          <p className="text-warn mt-2 text-sm" role="alert">
            {error}
          </p>
        ) : null}
        <p className="text-muted mt-2.5 text-xs">Works with careers pages on Greenhouse, Lever, Ashby, SmartRecruiters and Workable. They&apos;re checked again when you open Jobs, every 6 hours at most.</p>

        {boards.length ? (
          <ul className="border-rule mt-4 border-t pt-2">
            {boards.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-2 py-1.5 text-sm">
                <div className="min-w-0">
                  <span className="font-medium capitalize">{b.name}</span>{" "}
                  <span className={b.error ? "text-warn" : "text-muted"}>
                    {b.error ?? `${b.jobs.length} open${b.lastChecked ? `, checked ${new Date(b.lastChecked).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : ""}`}
                  </span>
                </div>
                <IconButton icon={Trash2} label={`Stop watching ${b.name}`} onClick={() => setBoards((prev) => prev.filter((x) => x.id !== b.id))} />
              </li>
            ))}
          </ul>
        ) : null}
      </Card>

      {boards.length ? (
        <section className="card" aria-label="Open roles">
          <div className="card-head">
            <h2>
              {all.length} open role{all.length === 1 ? "" : "s"}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <input className="field field--sm w-44" placeholder="Filter by title or city" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Filter roles" />
              <MinMatch value={minScore} onChange={setMinScore} />
              <Button className="!min-h-[34px]" onClick={() => void checkAll(boards)} disabled={!!busy}>
                {busy === "all" ? "Checking…" : "Check now"}
              </Button>
            </div>
          </div>
          <div className="px-5 pb-2 max-sm:px-4">
            {all.length ? (
              <ul>
                {all.slice(0, 150).map((j) => (
                  <JobRow key={`${j.board}-${j.id ?? j.url}`} title={j.title} company={j.board} location={j.location} url={j.url} score={j.score} missing={j.missing} isNew={j.isNew} onTune={() => tune(j.text, j.url, j.title)} />
                ))}
              </ul>
            ) : (
              <p className="text-muted py-4 text-sm">No roles match these filters.</p>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}
