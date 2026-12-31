"use client";

import type { Resume } from "@cvtuner/core";
import { Building2, Search } from "lucide-react";
import { useState } from "react";
import type { Settings } from "@/lib/store";
import { BoardsView } from "./BoardsView";
import { ExtensionCard } from "./ExtensionCard";
import { JobSearch } from "./JobSearch";
import { PageHead } from "./ui";

/** Jobs that fit the profile, and the companies being watched. Both stay mounted so results survive switching. */
export function JobsView({ profile, settings, onTune, onOpenSettings, onAddProfile }: { profile: Resume; settings: Settings; onTune: () => void; onOpenSettings: () => void; onAddProfile: () => void }) {
  const [view, setView] = useState<"search" | "boards">("search");
  const tabs = [
    { id: "search" as const, label: "Matching jobs", icon: Search },
    { id: "boards" as const, label: "Watched companies", icon: Building2 },
  ];
  return (
    <>
      <PageHead title="Jobs" sub="Ranked by how well they fit your profile" />
      <div className="mx-auto flex max-w-5xl flex-col gap-4">
        <div role="tablist" aria-label="Job views" className="tabs">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={view === t.id} className="tab" onClick={() => setView(t.id)}>
              <t.icon size={16} aria-hidden /> {t.label}
            </button>
          ))}
        </div>
        <div hidden={view !== "search"} role="tabpanel" aria-label="Matching jobs">
          <JobSearch profile={profile} settings={settings} onTune={onTune} onOpenSettings={onOpenSettings} onAddProfile={onAddProfile} />
        </div>
        <div hidden={view !== "boards"} role="tabpanel" aria-label="Watched companies">
          <BoardsView profile={profile} onTune={onTune} />
        </div>
        <ExtensionCard />
      </div>
    </>
  );
}
