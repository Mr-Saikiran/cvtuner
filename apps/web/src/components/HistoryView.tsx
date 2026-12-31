"use client";

import { useMemo, useState } from "react";
import type { JobStatus, SavedJob } from "@/lib/store";
import { Trash2 } from "lucide-react";
import { Button, IconButton, Match, PageHead, Segmented } from "./ui";

export const STATUSES: { value: JobStatus; label: string }[] = [
  { value: "saved", label: "Saved" },
  { value: "applied", label: "Applied" },
  { value: "interview", label: "Interview" },
  { value: "offer", label: "Offer" },
  { value: "rejected", label: "Closed" },
];

interface Props {
  jobs: SavedJob[];
  onNew: () => void;
  onOpen: (j: SavedJob) => void;
  onDelete: (id: string) => void;
  onUpdate: (j: SavedJob) => void;
}

/** Saved versions double as the application tracker: status, dates and notes. */
export function HistoryView({ jobs, onNew, onOpen, onDelete, onUpdate }: Props) {
  const [filter, setFilter] = useState<JobStatus | "all">("all");
  const counts = useMemo(() => Object.fromEntries(STATUSES.map((s) => [s.value, jobs.filter((j) => (j.status ?? "saved") === s.value).length])), [jobs]);
  const shown = jobs.filter((j) => filter === "all" || (j.status ?? "saved") === filter);

  const head = <PageHead title="Tracker" sub="Every job you've saved, and where it stands" actions={jobs.length ? <Button onClick={onNew}>New job</Button> : null} />;

  if (!jobs.length) {
    return (
      <>
        {head}
        <section className="card mx-auto flex max-w-2xl flex-col items-start gap-4 p-6">
          <div>
            <h2>No applications yet</h2>
            <p className="text-muted mt-1 text-sm">Tune your resume for a job and save the version. It lands here, so you can reopen it, set its status and keep notes.</p>
          </div>
          <Button variant="primary" onClick={onNew}>
            Tune for a job
          </Button>
        </section>
      </>
    );
  }
  return (
    <>
      {head}
      <div className="mb-4 max-w-full overflow-x-auto">
        <Segmented
          label="Filter by status"
          value={filter}
          onChange={setFilter}
          options={[{ value: "all" as const, label: "All", n: jobs.length }, ...STATUSES.map((s) => ({ value: s.value, label: s.label, n: counts[s.value] ?? 0 }))].map((o) => ({
            value: o.value,
            label: (
              <>
                {o.label} {o.n ? <span className="count">{o.n}</span> : null}
              </>
            ),
          }))}
        />
      </div>
      <section className="card p-4 sm:p-5" aria-label="Applications">
        {!shown.length ? <p className="text-muted text-sm">No applications with this status.</p> : null}
        <table className="spec spec--stack" hidden={!shown.length}>
          <thead>
            <tr>
              <th scope="col">Job</th>
              <th scope="col">Match</th>
              <th scope="col">Status</th>
              <th scope="col">Applied</th>
              <th scope="col">Notes</th>
              <th scope="col">
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((j) => (
              <tr key={j.id}>
                <td data-label="">
                  <span className="font-medium">{j.title}</span>
                  <span className="text-muted block text-xs">
                    {j.company ?? "Company not named"}
                    {j.url ? (
                      <>
                        {" · "}
                        <a href={j.url} target="_blank" rel="noreferrer">
                          posting
                        </a>
                      </>
                    ) : null}
                  </span>
                </td>
                <td data-label="Match">
                  <Match value={j.score} />
                </td>
                <td data-label="Status">
                  <select
                    className="field field--sm w-auto"
                    value={j.status ?? "saved"}
                    aria-label={`Status of ${j.title}`}
                    onChange={(e) => {
                      const next = e.target.value as JobStatus;
                      onUpdate({ ...j, status: next, appliedAt: next === "applied" && !j.appliedAt ? Date.now() : j.appliedAt, updatedAt: Date.now() });
                    }}
                  >
                    {STATUSES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </td>
                <td data-label="Applied" className="text-muted whitespace-nowrap">
                  {j.appliedAt ? new Date(j.appliedAt).toLocaleDateString([], { dateStyle: "medium" }) : "Not yet"}
                </td>
                <td data-label="Notes">
                  <Notes title={j.title} value={j.notes ?? ""} onSave={(notes) => onUpdate({ ...j, notes, updatedAt: Date.now() })} />
                </td>
                <td data-label="">
                  <span className="flex items-center gap-1 min-[60rem]:justify-end">
                    <Button onClick={() => onOpen(j)}>Open</Button>
                    <IconButton icon={Trash2} label={`Delete ${j.title}`} onClick={() => confirm(`Delete “${j.title}” and its saved version?`) && onDelete(j.id)} />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

function Notes({ title, value, onSave }: { title: string; value: string; onSave: (v: string) => void }) {
  const [local, setLocal] = useState<string | null>(null);
  return (
    <input
      className="field field--sm min-w-40"
      placeholder="Recruiter, interview date…"
      value={local ?? value}
      onChange={(e) => setLocal(e.target.value)}
      onBlur={() => {
        if (local !== null && local !== value) onSave(local);
        setLocal(null);
      }}
      aria-label={`Notes for ${title}`}
    />
  );
}
