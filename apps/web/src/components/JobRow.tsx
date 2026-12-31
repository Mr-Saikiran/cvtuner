import { ExternalLink } from "lucide-react";
import { Badge, Button, Match } from "./ui";

export interface JobRowProps {
  title?: string;
  company?: string;
  location?: string;
  url: string;
  score: number;
  missing: string[];
  via?: string;
  isNew?: boolean;
  onTune: () => void;
}

/** A job as one scannable row: how well it fits, what it is, what's missing, and the way in. */
export function JobRow({ title, company, location, url, score, missing, via, isNew, onTune }: JobRowProps) {
  return (
    <li className="border-rule flex flex-wrap items-center gap-x-4 gap-y-2 border-b py-3.5 last:border-b-0 sm:flex-nowrap">
      <span className="w-12 shrink-0">
        <Match value={score} />
      </span>
      <div className="min-w-0 flex-1 basis-[calc(100%-5rem)] sm:basis-auto">
        <p className="flex items-center gap-2 text-sm font-medium">
          <span className="sm:truncate">{title ?? "Untitled role"}</span>
          {isNew ? <Badge tone="brand">New</Badge> : null}
        </p>
        <p className="text-muted text-xs sm:truncate">{[company, location, via && `via ${via}`].filter(Boolean).join(" · ")}</p>
        {missing.length ? <p className="text-muted text-xs sm:truncate">Missing {missing.slice(0, 3).join(", ")}</p> : null}
      </div>
      <div className="flex shrink-0 items-center gap-1 max-sm:ml-16">
        <a href={url} target="_blank" rel="noreferrer" className="btn btn--quiet btn--icon" aria-label={`Open the posting for ${title ?? "this role"}`} title="Open the posting">
          <ExternalLink size={17} aria-hidden />
        </a>
        <Button onClick={onTune}>Tune</Button>
      </div>
    </li>
  );
}

export function MinMatch({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <select className="field field--sm w-auto" value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label="Lowest match to show">
      {[0, 30, 50, 70].map((n) => (
        <option key={n} value={n}>
          {n ? `${n}% match or more` : "Any match"}
        </option>
      ))}
    </select>
  );
}
