"use client";

import { BUILTIN_SECTIONS, emptyResume, isHidden, newId, parseResumeText, sampleResume, sectionOrder, sectionTitle, type CustomSection, type Education, type Project, type Resume } from "@cvtuner/core";
import { ArrowDown, ArrowUp, ChevronDown, Download, Eye, EyeOff, FilePlus2, Palette, Pencil, Plus, Sparkles, Trash2, Upload, FileText } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { downloadBlob } from "@/lib/files";
import type { Settings } from "@/lib/store";
import { askAssistant, Assistant } from "./Assistant";
import { Design } from "./Design";
import { Area, Choice, Field, Lines } from "./forms";
import { Preview } from "./Preview";
import { StartScreen } from "./StartScreen";
import { Badge, Button, IconButton, Menu, PageHead, usePanes, Workspace } from "./ui";

interface Props {
  profile: Resume;
  setProfile: (r: Resume | ((p: Resume) => Resume)) => void;
  /** false until the saved profile has been read, so the start screen never flashes */
  loaded: boolean;
  active: boolean;
  onNext: (tab: "tune" | "jobs") => void;
  onNotice: (text: string) => void;
  settings: Settings;
  setSettings: (s: Settings) => void;
}

type Edit = (fn: (r: Resume) => void) => void;

export function ProfileView({ profile, setProfile, loaded, active, onNext, onNotice, settings, setSettings }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  // edits go to a draft; "Save profile" commits it to this browser's storage
  const [draft, setDraft] = useState<Resume>(profile);
  const dirty = JSON.stringify(draft) !== JSON.stringify(profile);
  const last = useRef(profile);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const draftRef = useRef(draft);
  draftRef.current = draft;
  useEffect(() => {
    // the saved profile changed outside this view (first load from storage): follow it unless editing
    if (profile !== last.current) {
      last.current = profile;
      setDraft((d) => (JSON.stringify(d) === JSON.stringify(emptyResume()) || !dirtyRef.current ? profile : d));
    }
  }, [profile]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = useCallback(() => {
    // a field that saves on blur (bullets, skills) hands over its text first
    (document.activeElement as HTMLElement | null)?.blur();
    setTimeout(() => {
      last.current = draftRef.current;
      setProfile(draftRef.current);
      onNotice("Profile saved in this browser.");
    });
  }, [onNotice, setProfile]);

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, save]);

  const ready = !!(draft.basics.name && (draft.work.length || draft.skills.some((g) => g.keywords.length)));
  const empty = !draft.basics.name && !draft.basics.summary && draft.work.length === 0 && draft.skills.every((g) => !g.keywords.length);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  /** shows the start screen over an existing resume, to bring in another one */
  const [replacing, setReplacing] = useState(false);
  /** an empty resume being written by the assistant */
  const [building, setBuilding] = useState(false);

  const [panes, select] = usePanes("edit", "preview");
  const onSelect = useCallback((id: string) => select(id, id === "preview" || id === "ask"), [select]);
  const openAssistant = useCallback(() => select("ask", true), [select]);

  const bringIn = (r: Resume, message: string | null) => {
    setDraft(r);
    setNote(message);
    setError(null);
    setReplacing(false);
    setBuilding(false);
    onSelect("edit");
    window.scrollTo(0, 0);
  };

  const importFile = async (file: File) => {
    setBusy(`Reading ${file.name}…`);
    setError(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/cvtuner/api/import", { method: "POST", body });
      const data = (await res.json()) as { resume?: Resume; error?: string };
      if (!res.ok || !data.resume) throw new Error(data.error ?? "That file couldn't be read. Try another format, or paste the text.");
      bringIn(data.resume, `Imported ${file.name}. Look through each section, since automatic reading isn't perfect, then save.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const set: Edit = useCallback(
    (fn) =>
      setDraft((prev) => {
        const next = structuredClone(prev);
        fn(next);
        return next;
      }),
    [],
  );

  const style = useMemo(() => ({ template: settings.template, lang: settings.lang, boldMetrics: settings.boldMetrics }), [settings.template, settings.lang, settings.boldMetrics]);

  const picker = (
    <input
      ref={fileRef}
      type="file"
      accept=".pdf,.docx,.txt,.md,.json,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      className="hidden"
      aria-label="Resume file"
      onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) void importFile(f);
        e.target.value = "";
      }}
    />
  );

  if (!loaded) return <div className="skeleton mx-auto mt-24 h-64 w-full max-w-3xl rounded-2xl" aria-label="Loading your profile" />;

  if ((empty && !building) || replacing) {
    return (
      <>
        {picker}
        <StartScreen
          busy={busy}
          error={error}
          settings={settings}
          setSettings={setSettings}
          onUpload={() => fileRef.current?.click()}
          onFile={(f) => void importFile(f)}
          onText={(t) => bringIn(parseResumeText(t), "Imported your text. Look through each section, then save.")}
          onDescribe={(t) => {
            if (replacing) setDraft(emptyResume());
            setReplacing(false);
            setBuilding(true);
            onSelect("ask");
            // the assistant mounts with the workspace, then takes the request
            setTimeout(() => askAssistant(`Build my resume from this: ${t}`, { context: "profile" }), 80);
          }}
          onSample={() => bringIn(sampleResume(), null)}
          onCancel={replacing ? () => setReplacing(false) : undefined}
        />
      </>
    );
  }

  return (
    <>
      {picker}
      <PageHead
        title="Profile"
        sub={dirty ? <span className="text-warn">Unsaved changes</span> : ready ? "Saved in this browser" : "Add your details, then save"}
        actions={
          <>
            {dirty ? (
              <>
                <Button variant="ghost" className="max-sm:hidden" onClick={() => setDraft(profile)}>
                  Discard
                </Button>
                <Button variant="primary" onClick={save}>
                  Save profile
                </Button>
              </>
            ) : ready ? (
              <>
                <Button className="max-sm:hidden" onClick={() => onNext("jobs")}>
                  Find matching jobs
                </Button>
                <Button variant="primary" onClick={() => onNext("tune")}>
                  Tune for a job
                </Button>
              </>
            ) : null}
            <Menu
              label="More profile actions"
              items={[
                { label: "Upload another file", icon: Upload, onSelect: () => fileRef.current?.click() },
                { label: "Start from text or AI", icon: FilePlus2, onSelect: () => setReplacing(true) },
                { label: "Export a backup", icon: Download, onSelect: () => downloadBlob(new Blob([JSON.stringify(draft, null, 2)], { type: "application/json" }), "cvtuner-profile.json") },
                ...(dirty ? [{ label: "Discard changes", icon: Pencil, onSelect: () => setDraft(profile) }] : []),
                {
                  label: "Clear profile",
                  icon: Trash2,
                  danger: true,
                  onSelect: () => {
                    if (!confirm("Clear your whole profile? Export a backup first if you may want it again.")) return;
                    setBuilding(false);
                    setDraft(emptyResume());
                    setProfile(emptyResume());
                  },
                },
              ]}
            />
          </>
        }
      />

      {busy || error || note ? (
        <div className={`note mb-4 ${error ? "note--warn" : ""}`} role={error ? "alert" : "status"}>
          <span>{busy ?? error ?? note}</span>
          {!busy ? (
            <button
              type="button"
              className="link"
              onClick={() => {
                setNote(null);
                setError(null);
              }}
            >
              Got it
            </button>
          ) : null}
        </div>
      ) : null}

      <Workspace
        label="Profile views"
        main={panes.main}
        side={panes.side}
        focus={panes.focus}
        onSelect={onSelect}
        panes={[
          { id: "edit", label: "Edit", icon: Pencil, node: <Editor draft={draft} set={set} /> },
          { id: "preview", label: "Preview", icon: FileText, side: true, node: <Preview resume={draft} maxPages={settings.maxPages} style={style} empty={empty} /> },
          {
            id: "ask",
            label: "Ask AI",
            icon: Sparkles,
            side: true,
            fill: true,
            node: <Assistant resume={draft} onApply={setDraft} settings={settings} setSettings={setSettings} context="profile" onOpen={openAssistant} />,
          },
          { id: "design", label: "Design", icon: Palette, node: <Design settings={settings} setSettings={setSettings} className="card p-4 sm:p-5" /> },
        ]}
      />
    </>
  );
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Every section in resume order. Each one opens to edit, and moves, hides or goes from its own header. */
function Editor({ draft, set }: { draft: Resume; set: Edit }) {
  const [open, setOpen] = useState<Record<string, boolean>>({ basics: !draft.basics.name, experience: true });
  const [openItem, setOpenItem] = useState<string | null>(null);
  const toggle = (id: string) => setOpen((o) => ({ ...o, [id]: !o[id] }));
  const order = sectionOrder(draft);

  const move = (i: number, d: -1 | 1) =>
    set((r) => {
      const o = sectionOrder(r);
      const j = i + d;
      if (j < 0 || j >= o.length) return;
      [o[i], o[j]] = [o[j]!, o[i]!];
      r.layout.order = o;
    });
  /** adds a record at the top or bottom of a section and opens it for typing */
  const addTo = (section: string, id: string, fn: (r: Resume) => void) => {
    set(fn);
    setOpen((o) => ({ ...o, [section]: true }));
    setOpenItem(id);
  };

  const b = draft.basics;
  const body: Record<string, { hint: string; add?: { label: string; run: () => void }; node: React.ReactNode }> = {
    summary: {
      hint: b.summary ? b.summary : "Empty",
      node: (
        <div className="flex flex-col gap-3">
          <Area label="Two to four lines on who you are and what you do best" value={b.summary} onChange={(v) => set((r) => void (r.basics.summary = v))} />
          <div>
            <AskChip onClick={() => askAssistant("Write a strong 3-line summary from my experience", { context: "profile" })}>Write it for me</AskChip>
          </div>
        </div>
      ),
    },
    experience: {
      hint: draft.work.length ? plural(draft.work.length, "role") : "Empty",
      add: {
        label: "Add role",
        run: () => {
          const id = newId("work");
          addTo("experience", id, (r) => void r.work.unshift({ id, name: "", position: "", highlights: [] }));
        },
      },
      node: draft.work.map((w, i) => {
        const role = [w.position, w.name].filter(Boolean).join(" at ");
        return (
          <Item
            key={w.id}
            title={w.position || "New role"}
            meta={[w.name, [w.startDate, w.endDate].filter(Boolean).join(" – ")].filter(Boolean).join(" · ")}
            open={openItem === w.id}
            onToggle={() => setOpenItem(openItem === w.id ? null : w.id)}
            onRemove={() => set((r) => void r.work.splice(i, 1))}
            onUp={i > 0 ? () => set((r) => void r.work.splice(i - 1, 0, r.work.splice(i, 1)[0]!)) : undefined}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Job title" value={w.position} onChange={(v) => set((r) => void (r.work[i]!.position = v))} />
              <Field label="Company" value={w.name} onChange={(v) => set((r) => void (r.work[i]!.name = v))} />
              <Field label="Location" value={w.location} onChange={(v) => set((r) => void (r.work[i]!.location = v))} />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Start" value={w.startDate} onChange={(v) => set((r) => void (r.work[i]!.startDate = v))} placeholder="Jan 2021" />
                <Field label="End" value={w.endDate} onChange={(v) => set((r) => void (r.work[i]!.endDate = v))} placeholder="Present" />
              </div>
            </div>
            <Lines label="What you did, one point per line" value={w.highlights} onChange={(v) => set((r) => void (r.work[i]!.highlights = v))} />
            <div className="flex flex-wrap gap-2">
              <AskChip onClick={() => askAssistant(`Improve the bullets of my role "${role}" (roleId ${w.id}): stronger verbs, clearer impact, [X%] placeholders where a number would help.`, { context: "profile" })}>
                Improve these bullets
              </AskChip>
              <AskChip onClick={() => askAssistant(`Add a bullet to my role "${role}" (roleId ${w.id}) about: `, { context: "profile", prefill: true })}>Add a bullet</AskChip>
              <AskChip onClick={() => askAssistant(`Shorten the bullets of my role "${role}" (roleId ${w.id}) to the 4 strongest, each under 25 words.`, { context: "profile" })}>Shorten</AskChip>
            </div>
          </Item>
        );
      }),
    },
    skills: {
      hint: draft.skills.some((g) => g.keywords.length) ? plural(draft.skills.reduce((n, g) => n + g.keywords.length, 0), "skill") : "Empty",
      add: { label: "Add group", run: () => addTo("skills", "", (r) => void r.skills.push({ id: newId("skill"), name: r.skills.length ? "Tech Stack" : "Skills", keywords: [] })) },
      node: (
        <div className="flex flex-col gap-5">
          {(draft.skills.length ? draft.skills : [{ id: "new", name: "Skills", keywords: [] }]).map((g, i) => {
            const group = (r: Resume) => (r.skills[i] ??= { id: newId("skill"), name: "Skills", keywords: [] });
            return (
              <div key={g.id} className="flex flex-col gap-3">
                <div className="flex items-end gap-2">
                  <div className="max-w-xs flex-1">
                    <Field label="Group name" value={g.name} onChange={(v) => set((r) => void (group(r).name = v))} />
                  </div>
                  {draft.skills.length > 1 ? <IconButton icon={Trash2} label={`Remove the ${g.name} group`} onClick={() => set((r) => void r.skills.splice(i, 1))} /> : null}
                </div>
                <Area
                  label="Skills, separated by commas"
                  value={g.keywords.join(", ")}
                  onChange={(v) => set((r) => void (group(r).keywords = v.split(/,(?![^()]*\))\s*/).map((x) => x.trim()).filter(Boolean)))}
                  commitOnBlur
                />
              </div>
            );
          })}
        </div>
      ),
    },
    education: {
      hint: draft.education.length ? draft.education.map((e) => e.studyType || e.institution).filter(Boolean).join(", ") : "Empty",
      add: {
        label: "Add education",
        run: () => {
          const id = newId("edu");
          addTo("education", id, (r) => void r.education.push({ id, institution: "" } as Education));
        },
      },
      node: draft.education.map((e, i) => (
        <Item
          key={e.id}
          title={[e.studyType, e.area].filter(Boolean).join(", ") || "New entry"}
          meta={[e.institution, e.endDate].filter(Boolean).join(" · ")}
          open={openItem === e.id}
          onToggle={() => setOpenItem(openItem === e.id ? null : e.id)}
          onRemove={() => set((r) => void r.education.splice(i, 1))}
          onUp={i > 0 ? () => set((r) => void r.education.splice(i - 1, 0, r.education.splice(i, 1)[0]!)) : undefined}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Institution" value={e.institution} onChange={(v) => set((r) => void (r.education[i]!.institution = v))} />
            <Field label="Degree" value={e.studyType} onChange={(v) => set((r) => void (r.education[i]!.studyType = v))} placeholder="B.Tech, MBA, BSc" />
            <Field label="Field" value={e.area} onChange={(v) => set((r) => void (r.education[i]!.area = v))} />
            <Field label="Year" value={e.endDate} onChange={(v) => set((r) => void (r.education[i]!.endDate = v))} />
            <Field label="Note (optional)" value={e.note} onChange={(v) => set((r) => void (r.education[i]!.note = v || undefined))} placeholder="e.g. Evaluated by WES" />
          </div>
        </Item>
      )),
    },
    projects: {
      hint: draft.projects.length ? plural(draft.projects.length, "project") : "Empty",
      add: {
        label: "Add project",
        run: () => {
          const id = newId("proj");
          addTo("projects", id, (r) => void r.projects.push({ id, name: "", highlights: [] } as Project));
        },
      },
      node: draft.projects.map((p, i) => (
        <Item
          key={p.id}
          title={p.name || "New project"}
          meta={p.description}
          open={openItem === p.id}
          onToggle={() => setOpenItem(openItem === p.id ? null : p.id)}
          onRemove={() => set((r) => void r.projects.splice(i, 1))}
          onUp={i > 0 ? () => set((r) => void r.projects.splice(i - 1, 0, r.projects.splice(i, 1)[0]!)) : undefined}
        >
          <Field label="Name" value={p.name} onChange={(v) => set((r) => void (r.projects[i]!.name = v))} />
          <Area label="Description" value={p.description} onChange={(v) => set((r) => void (r.projects[i]!.description = v))} />
          <Lines label="Highlights, one per line" value={p.highlights} onChange={(v) => set((r) => void (r.projects[i]!.highlights = v))} />
        </Item>
      )),
    },
    certifications: {
      hint: draft.certificates.length ? plural(draft.certificates.length, "certification") : "Empty",
      node: <Lines label="One per line" value={draft.certificates} onChange={(v) => set((r) => void (r.certificates = v))} />,
    },
    languages: {
      hint: draft.languages.length ? draft.languages.join(", ") : "Empty",
      node: <Lines label="One per line, e.g. English (fluent)" value={draft.languages} onChange={(v) => set((r) => void (r.languages = v))} />,
    },
  };

  return (
    <div className="flex flex-col gap-3">
      <Section title={b.name || "Your details"} hint={[b.label, b.email, b.location].filter(Boolean).join(" · ") || "Name, headline and contact"} open={!!open.basics} onToggle={() => toggle("basics")}>
        <div className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Full name" value={b.name} onChange={(v) => set((r) => void (r.basics.name = v))} autoComplete="name" />
            <Field label="Headline" value={b.label} onChange={(v) => set((r) => void (r.basics.label = v))} placeholder="e.g. Staff Nurse, Data Analyst" />
            <Field label="Email" value={b.email} onChange={(v) => set((r) => void (r.basics.email = v))} type="email" autoComplete="email" />
            <Field label="Phone" value={b.phone} onChange={(v) => set((r) => void (r.basics.phone = v))} type="tel" autoComplete="tel" />
            <Field label="Location" value={b.location} onChange={(v) => set((r) => void (r.basics.location = v))} autoComplete="address-level2" />
            <Field label="Website or LinkedIn" value={b.url} onChange={(v) => set((r) => void (r.basics.url = v))} type="url" autoComplete="url" />
          </div>
          <PhotoField image={b.image} onChange={(img) => set((r) => void (r.basics.image = img))} />
        </div>
      </Section>

      {order.map((id, i) => {
        const at = draft.custom.findIndex((c) => c.id === id);
        const c = draft.custom[at];
        const part = c
          ? { hint: c.kind === "list" ? (c.items.length ? plural(c.items.length, "item") : "Empty") : c.text || "Empty", add: undefined, node: <CustomFields section={c} edit={(fn) => set((r) => fn(r.custom[at]!))} /> }
          : body[id];
        if (!part) return null;
        const name = sectionTitle(draft, id) || "Untitled section";
        const hidden = isHidden(draft, id);
        return (
          <Section
            key={id}
            title={name}
            hint={part.hint}
            hidden={hidden}
            open={!!open[id]}
            onToggle={() => toggle(id)}
            add={part.add}
            menu={[
              ...(i > 0 ? [{ label: "Move up", icon: ArrowUp, onSelect: () => move(i, -1) }] : []),
              ...(i < order.length - 1 ? [{ label: "Move down", icon: ArrowDown, onSelect: () => move(i, 1) }] : []),
              {
                label: hidden ? "Show in resume" : "Hide from resume",
                icon: hidden ? Eye : EyeOff,
                onSelect: () => set((r) => void (r.layout.hidden = hidden ? r.layout.hidden.filter((x) => x !== id) : [...r.layout.hidden, id])),
              },
              ...(c ? [{ label: "Remove section", icon: Trash2, danger: true, onSelect: () => confirm(`Remove the “${name}” section and its content?`) && set((r) => removeCustom(r, id)) }] : []),
            ]}
          >
            {Array.isArray(part.node) && !part.node.length ? <p className="text-muted text-sm">Nothing here yet. Empty sections are left out of your resume.</p> : part.node}
          </Section>
        );
      })}

      <AddSection
        draft={draft}
        onAdd={(title) => {
          const id = newId("sec");
          set((r) => {
            r.custom.push({ id, title, kind: /declaration|objective/i.test(title) ? "text" : "list", items: [], placement: /achievement|award|interest|hobb/i.test(title) ? "side" : "main" });
            r.layout.order = [...sectionOrder(r).filter((x) => x !== id), id];
          });
          setOpen((o) => ({ ...o, [id]: true }));
        }}
      />
    </div>
  );
}

function removeCustom(r: Resume, id: string) {
  r.custom = r.custom.filter((c) => c.id !== id);
  r.layout.order = r.layout.order.filter((x) => x !== id);
  r.layout.hidden = r.layout.hidden.filter((x) => x !== id);
}

function CustomFields({ section: c, edit }: { section: CustomSection; edit: (fn: (c: CustomSection) => void) => void }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Section title" value={c.title} onChange={(v) => edit((x) => void (x.title = v))} />
        <Choice
          label="Content"
          value={c.kind}
          onChange={(v) => edit((x) => void (x.kind = v as CustomSection["kind"]))}
          options={[
            ["list", "List"],
            ["text", "Paragraph"],
          ]}
        />
        <Choice
          label="In sidebar templates"
          value={c.placement}
          onChange={(v) => edit((x) => void (x.placement = v as CustomSection["placement"]))}
          options={[
            ["main", "Main column"],
            ["side", "Sidebar"],
          ]}
        />
      </div>
      {c.kind === "list" ? (
        <Lines label="Items, one per line" value={c.items} onChange={(v) => edit((x) => void (x.items = v))} />
      ) : (
        <Area label="Text" value={c.text} onChange={(v) => edit((x) => void (x.text = v))} />
      )}
    </div>
  );
}

function Section({
  title,
  hint,
  open,
  onToggle,
  add,
  menu,
  hidden,
  children,
}: {
  title: string;
  hint: string;
  open: boolean;
  onToggle: () => void;
  add?: { label: string; run: () => void };
  menu?: React.ComponentProps<typeof Menu>["items"];
  hidden?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="card" aria-label={title}>
      <div className="flex items-center gap-1 pr-2">
        <h2 className="min-w-0 flex-1">
          <button type="button" className="flex min-h-14 w-full items-center gap-3 rounded-2xl pl-4 text-left" aria-expanded={open} onClick={onToggle}>
            <ChevronDown size={18} className={`text-muted transition-transform ${open ? "" : "-rotate-90"}`} aria-hidden />
            <span className={`shrink-0 max-w-[60%] truncate ${hidden ? "text-muted" : ""}`}>{title}</span>
            {hidden ? <Badge>Hidden</Badge> : null}
            <span className="text-muted min-w-0 truncate text-sm font-normal tracking-normal">{hint}</span>
          </button>
        </h2>
        {add ? <IconButton icon={Plus} label={add.label} onClick={add.run} /> : null}
        {menu ? <Menu label={`${title} options`} items={menu} /> : null}
      </div>
      {open ? <div className="px-4 pt-1 pb-4 sm:pr-5 sm:pl-[46px]">{children}</div> : null}
    </section>
  );
}

/** One role, degree or project: a line you can scan, that opens to edit. */
function Item({ title, meta, open, onToggle, onRemove, onUp, children }: { title: string; meta?: string; open: boolean; onToggle: () => void; onRemove: () => void; onUp?: () => void; children: React.ReactNode }) {
  return (
    <div className="border-rule border-b last:border-b-0">
      <div className="flex items-center gap-1">
        <button type="button" className="flex min-h-14 min-w-0 flex-1 flex-col justify-center rounded-lg py-2 text-left" aria-expanded={open} onClick={onToggle}>
          <span className="w-full truncate text-sm font-medium">{title}</span>
          {meta ? <span className="text-muted w-full truncate text-xs">{meta}</span> : null}
        </button>
        {onUp ? <IconButton icon={ArrowUp} label={`Move ${title} up`} onClick={onUp} /> : null}
        <IconButton icon={open ? ChevronDown : Pencil} label={open ? `Close ${title}` : `Edit ${title}`} onClick={onToggle} />
      </div>
      {open ? (
        <div className="flex flex-col gap-4 pt-1 pb-5">
          {children}
          <div>
            <Button variant="danger" className="-ml-3.5" onClick={() => confirm(`Remove “${title}”?`) && onRemove()}>
              <Trash2 size={16} aria-hidden /> Remove
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function AskChip({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className="chip" onClick={onClick}>
      <Sparkles size={14} className="text-accent" aria-hidden /> {children}
    </button>
  );
}

const SUGGESTED = ["Achievements", "Declaration", "Awards", "Volunteering", "Publications", "Interests", "References"];

function AddSection({ draft, onAdd }: { draft: Resume; onAdd: (title: string) => void }) {
  const [title, setTitle] = useState("");
  const taken = new Set([...BUILTIN_SECTIONS.map((s) => s.label.toLowerCase()), ...draft.custom.map((c) => c.title.toLowerCase())]);
  return (
    <section className="px-1 py-3" aria-label="Add a section">
      <h2 className="mb-2.5 text-sm">Add a section</h2>
      <div className="flex flex-wrap items-center gap-2">
        {SUGGESTED.filter((t) => !taken.has(t.toLowerCase())).map((t) => (
          <button key={t} type="button" className="chip" onClick={() => onAdd(t)}>
            <Plus size={14} aria-hidden /> {t}
          </button>
        ))}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim()) return;
            onAdd(title.trim());
            setTitle("");
          }}
        >
          <input className="field field--sm w-44" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Or name your own" aria-label="New section name" />
          <Button type="submit" className="!min-h-[34px]" disabled={!title.trim()}>
            Add section
          </Button>
        </form>
      </div>
    </section>
  );
}

/** Square-cropped, downscaled JPEG so the photo stays small in storage and in the PDF. */
async function toAvatar(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  canvas.getContext("2d")!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 256, 256);
  return canvas.toDataURL("image/jpeg", 0.85);
}

function PhotoField({ image, onChange }: { image?: string; onChange: (v: string | undefined) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="flex items-center gap-3">
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt="Your photo" className="size-12 rounded-full object-cover" />
      ) : null}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button onClick={() => ref.current?.click()}>{image ? "Change photo" : "Add photo"}</Button>
        {image ? (
          <Button variant="danger" onClick={() => onChange(undefined)}>
            Remove photo
          </Button>
        ) : null}
        <span className="text-muted text-xs">Optional. Shown only by the Clear and Balanced templates.</span>
      </div>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="Photo file"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) onChange(await toAvatar(f));
          e.target.value = "";
        }}
      />
    </div>
  );
}
