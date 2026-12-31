"use client";

import { Puzzle } from "lucide-react";

const ZIP = "/cvtuner/cvtuner-extension.zip";

/** The LinkedIn / Naukri / Indeed integration lives in the browser extension, since those sites can't be read by servers. */
export function ExtensionCard({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <a className="btn" href={ZIP} download>
          <Puzzle size={16} aria-hidden /> Get the CVTuner extension
        </a>
        <span className="text-muted">adds “Tune with CVTuner” right on LinkedIn, Naukri and Indeed job pages.</span>
      </p>
    );
  }
  return (
    <section className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-start" aria-label="Browser extension">
      <span className="bg-accent-soft text-accent grid size-10 shrink-0 place-items-center rounded-xl">
        <Puzzle size={20} aria-hidden />
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <h2>Tune straight from LinkedIn, Naukri and Indeed</h2>
        <p className="text-muted mt-1 max-w-[68ch]">
          The browser extension adds two buttons to every job page on those sites: one brings the job here to tune, the other saves it to your tracker. It reads only the job you are viewing, when you click.
        </p>
        <details className="mt-2">
          <summary className="link inline-block">How to install it</summary>
          <ol className="text-ink-2 mt-2 flex list-decimal flex-col gap-1 pl-5">
            <li>Download the extension and unzip it.</li>
            <li>
              Open <b className="font-medium">chrome://extensions</b> (or <b className="font-medium">edge://extensions</b>) and turn on Developer mode.
            </li>
            <li>Choose “Load unpacked” and pick the unzipped folder.</li>
          </ol>
          <p className="text-muted mt-2">On a phone, use the share button in the LinkedIn, Naukri or Indeed app and pick CVTuner.</p>
        </details>
      </div>
      <a className="btn shrink-0 self-start" href={ZIP} download>
        Download extension
      </a>
    </section>
  );
}
