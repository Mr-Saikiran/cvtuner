import type { ChatMessage } from "./ai";
import { extractJson } from "./ai";
import { findTerms } from "./jd";
import { allSkills, newId, parseResume, resumeText, sectionOrder, type CustomSection, type Resume } from "./schema";
import { buildIndex } from "./taxonomy";
import { stemSet } from "./text";
import type { Voice } from "./voice";

/**
 * The AI assistant edits a resume through a small set of operations instead of rewriting it
 * wholesale. Every operation is checked and shown as a before/after change the user accepts.
 */
export type ResumeOp =
  | { op: "set_basics"; field: "name" | "label" | "summary" | "email" | "phone" | "location" | "url"; value: string }
  | { op: "replace_bullet"; roleId: string; index: number; text: string }
  | { op: "add_bullet"; roleId: string; text: string }
  | { op: "remove_bullet"; roleId: string; index: number }
  | { op: "set_role"; roleId: string; position?: string; name?: string; location?: string; startDate?: string; endDate?: string }
  | { op: "add_role"; position: string; name: string; location?: string; startDate?: string; endDate?: string; highlights?: string[] }
  | { op: "remove_role"; roleId: string }
  | { op: "set_skills"; group: string; skills: string[] }
  | { op: "add_skills"; group?: string; skills: string[] }
  | { op: "remove_skills"; skills: string[] }
  | { op: "set_section"; title: string; kind?: "list" | "text"; items?: string[]; text?: string; placement?: "main" | "side" }
  | { op: "remove_section"; title: string }
  | { op: "set_certificates"; items: string[] }
  | { op: "replace_resume"; resume: unknown };

export interface AssistInput {
  resume: Resume;
  /** what the person typed */
  request: string;
  /** the job description when editing a tuned version */
  jd?: string;
  /** earlier turns, oldest first, so follow-ups ("shorter") have context */
  history?: { role: "user" | "assistant"; text: string }[];
  voice: Voice;
  language: string;
}

/** The resume as the model sees it: ids on roles so edits can point at them. */
function view(r: Resume) {
  return {
    basics: { name: r.basics.name, label: r.basics.label, summary: r.basics.summary, email: r.basics.email, phone: r.basics.phone, location: r.basics.location, url: r.basics.url },
    roles: [...r.work.map((w) => ({ roleId: w.id, position: w.position, company: w.name, location: w.location, startDate: w.startDate, endDate: w.endDate, bullets: w.highlights })), ...r.projects.map((p) => ({ roleId: p.id, project: p.name, bullets: p.highlights }))],
    skills: r.skills.map((g) => ({ group: g.name, skills: g.keywords })),
    education: r.education.map((e) => [e.studyType, e.area, e.institution, e.endDate].filter(Boolean).join(", ")),
    certifications: r.certificates,
    languages: r.languages,
    sections: r.custom.map((c) => ({ title: c.title, kind: c.kind, items: c.items, text: c.text })),
  };
}

const OPS_DOC = `Operations (use roleId values exactly as given; bullet index starts at 0):
{"op":"set_basics","field":"name|label|summary|email|phone|location|url","value":"..."}
{"op":"replace_bullet","roleId":"...","index":0,"text":"..."}
{"op":"add_bullet","roleId":"...","text":"..."}
{"op":"remove_bullet","roleId":"...","index":0}
{"op":"set_role","roleId":"...","position":"...","name":"company","location":"...","startDate":"...","endDate":"..."}
{"op":"add_role","position":"...","name":"company","startDate":"...","endDate":"...","highlights":["..."]}
{"op":"remove_role","roleId":"..."}
{"op":"set_skills","group":"Skills","skills":["..."]}   (replaces that group; creates it if missing)
{"op":"add_skills","group":"Skills","skills":["..."]}
{"op":"remove_skills","skills":["..."]}
{"op":"set_section","title":"Achievements","kind":"list|text","items":["..."],"text":"...","placement":"main|side"}
{"op":"remove_section","title":"..."}
{"op":"set_certificates","items":["..."]}
{"op":"replace_resume","resume":{JSON Resume: basics, work[{name,position,location,startDate,endDate,highlights}], education[{institution,studyType,area,endDate}], skills[{name,keywords}], certificates[], languages[], custom[{title,kind,items,text,placement}]}}   (only when building a resume from scratch)`;

export function buildAssistPrompt(input: AssistInput): ChatMessage[] {
  const voice =
    input.voice === "passive"
      ? "Write new or rewritten bullets in passive voice without pronouns."
      : "Start new or rewritten bullets with a strong past-tense action verb, without pronouns.";
  const system = `You are CVTuner's resume assistant. The person asks for changes to their resume in plain words and you make them.

Rules:
- Be truthful. Use only facts from the resume, the person's message, or earlier messages. Never invent employers, titles, dates, degrees, numbers, tools or achievements.
- When a bullet would be stronger with a number the resume doesn't give, write a placeholder like [X%] or [N] for the person to fill in.
- Keep every number, percentage and amount that is already there.
- ${voice}
- Bullets: one sentence, at most 30 words, no markdown.
- Make only the changes asked for, plus obvious fixes they imply. Prefer small, targeted operations over rewriting everything.
- If the person describes their experience from scratch, build the whole resume with one "replace_resume" operation.
- If the request is a question, answer it and return no operations.
- Write in ${input.language}.
${input.jd ? "- A job description is attached: when asked to tailor, use its wording where it is honestly true and put its skills first.\n" : ""}
Reply with JSON only, no code fences:
{"reply":"<one or two friendly sentences saying what you changed or answering the question>","ops":[ ...operations... ]}

${OPS_DOC}`;
  const history = (input.history ?? [])
    .slice(-6)
    .map((h) => `${h.role === "user" ? "Person" : "You"}: ${h.text}`)
    .join("\n");
  const user = `RESUME (JSON):
${JSON.stringify(view(input.resume))}
${input.jd ? `\nJOB DESCRIPTION:\n${input.jd.slice(0, 12000)}\n` : ""}${history ? `\nEARLIER MESSAGES:\n${history}\n` : ""}
REQUEST:
${input.request.slice(0, 8000)}`;
  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

export interface Change {
  /** e.g. "Summary", "Bullet 2 in Lead Engineer at EPAM" */
  label: string;
  before?: string;
  after?: string;
  /** skills or tools that appear nowhere in the resume or the request: ask the person to confirm */
  newClaims: string[];
}

export interface AssistResult {
  reply: string;
  ops: ResumeOp[];
  resume: Resume;
  changes: Change[];
  /** operations that could not be applied (unknown role, bad index…) */
  skipped: number;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const strs = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);

/** Parses the model reply and applies its operations to a copy of the resume. */
export function applyAssistReply(resume: Resume, replyText: string, request = ""): AssistResult {
  let data: { reply?: unknown; ops?: unknown };
  try {
    data = (extractJson(replyText) ?? {}) as typeof data;
  } catch {
    // a plain-text answer to a question: show it, change nothing
    data = { reply: replyText.trim(), ops: [] };
  }
  const ops = (Array.isArray(data.ops) ? data.ops : []) as ResumeOp[];
  const out = applyOps(resume, ops, request);
  return { reply: str(data.reply) || (out.changes.length ? "Here are the changes." : "No changes needed."), ops, ...out };
}

export function applyOps(resume: Resume, ops: ResumeOp[], request = ""): { resume: Resume; changes: Change[]; skipped: number } {
  let r: Resume = structuredClone(resume);
  const changes: Change[] = [];
  let skipped = 0;
  // anything named in the resume or the person's own message is not a new claim
  const known = `${resumeText(resume)}\n${request}`.toLowerCase();
  const index = buildIndex(allSkills(resume));
  // skills already present under any alias or word form ("reports" → Report Writing) are not new claims
  const knownTerms = new Set(findTerms(`${resumeText(resume)}\n${request}`, index).map((t) => t.toLowerCase()));
  const knownStems = stemSet(known);
  const aliasesOf = (canonical: string) => index.aliases.filter((a) => index.aliasToName.get(a) === canonical);
  const isKnown = (t: string) =>
    knownTerms.has(t.toLowerCase()) || known.includes(t.toLowerCase()) || aliasesOf(t).some((a) => [...stemSet(a)].every((s) => knownStems.has(s)));
  const claims = (text: string) => findTerms(text, index).filter((t) => !isKnown(t));
  const roleLabel = (id: string) => {
    const w = r.work.find((x) => x.id === id);
    if (w) return [w.position, w.name].filter(Boolean).join(" at ") || "role";
    return r.projects.find((p) => p.id === id)?.name || "project";
  };
  const entry = (id: string) => r.work.find((w) => w.id === id) ?? r.projects.find((p) => p.id === id);

  for (const raw of ops) {
    const o = (raw ?? {}) as Record<string, unknown>;
    switch (o.op) {
      case "set_basics": {
        const field = str(o.field) as keyof Resume["basics"];
        if (!["name", "label", "summary", "email", "phone", "location", "url"].includes(field)) {
          skipped++;
          break;
        }
        const value = str(o.value);
        const before = r.basics[field] as string | undefined;
        if (value === (before ?? "")) break;
        (r.basics as Record<string, unknown>)[field] = value || undefined;
        changes.push({ label: field === "label" ? "Headline" : field.charAt(0).toUpperCase() + field.slice(1), before, after: value, newClaims: claims(value) });
        break;
      }
      case "replace_bullet":
      case "remove_bullet": {
        const e = entry(str(o.roleId));
        const i = Number(o.index);
        if (!e || !Number.isInteger(i) || i < 0 || i >= e.highlights.length) {
          skipped++;
          break;
        }
        const before = e.highlights[i];
        if (o.op === "remove_bullet") {
          e.highlights.splice(i, 1);
          changes.push({ label: `Removed a bullet in ${roleLabel(e.id)}`, before, newClaims: [] });
        } else {
          const text = str(o.text);
          if (!text || text === before) break;
          e.highlights[i] = text;
          changes.push({ label: `Bullet ${i + 1} in ${roleLabel(e.id)}`, before, after: text, newClaims: claims(text) });
        }
        break;
      }
      case "add_bullet": {
        const e = entry(str(o.roleId));
        const text = str(o.text);
        if (!e || !text) {
          skipped++;
          break;
        }
        e.highlights.push(text);
        changes.push({ label: `New bullet in ${roleLabel(e.id)}`, after: text, newClaims: claims(text) });
        break;
      }
      case "set_role": {
        const w = r.work.find((x) => x.id === str(o.roleId));
        if (!w) {
          skipped++;
          break;
        }
        const before = [w.position, w.name, w.startDate, w.endDate].filter(Boolean).join(" · ");
        for (const k of ["position", "name", "location", "startDate", "endDate"] as const) if (typeof o[k] === "string") w[k] = str(o[k]);
        const after = [w.position, w.name, w.startDate, w.endDate].filter(Boolean).join(" · ");
        if (before !== after) changes.push({ label: "Role details", before, after, newClaims: [] });
        break;
      }
      case "add_role": {
        const position = str(o.position);
        if (!position) {
          skipped++;
          break;
        }
        const highlights = strs(o.highlights);
        r.work.unshift({ id: newId("work"), position, name: str(o.name), location: str(o.location) || undefined, startDate: str(o.startDate) || undefined, endDate: str(o.endDate) || undefined, highlights });
        changes.push({ label: "New role", after: [position, str(o.name)].filter(Boolean).join(" at "), newClaims: claims(highlights.join(" ")) });
        break;
      }
      case "remove_role": {
        const i = r.work.findIndex((x) => x.id === str(o.roleId));
        if (i < 0) {
          skipped++;
          break;
        }
        changes.push({ label: "Removed role", before: roleLabel(r.work[i]!.id), newClaims: [] });
        r.work.splice(i, 1);
        break;
      }
      case "set_skills":
      case "add_skills": {
        const skills = strs(o.skills);
        if (!skills.length) {
          skipped++;
          break;
        }
        const name = str(o.group) || r.skills[0]?.name || "Skills";
        let g = r.skills.find((x) => x.name.toLowerCase() === name.toLowerCase());
        if (!g) {
          g = { id: newId("skill"), name, keywords: [] };
          r.skills.push(g);
        }
        const before = g.keywords.join(", ");
        g.keywords = o.op === "set_skills" ? [...new Set(skills)] : [...new Set([...skills, ...g.keywords])];
        const after = g.keywords.join(", ");
        if (before !== after) changes.push({ label: `Skills: ${g.name}`, before: before || undefined, after, newClaims: skills.filter((s) => !known.includes(s.toLowerCase())) });
        break;
      }
      case "remove_skills": {
        const drop = new Set(strs(o.skills).map((s) => s.toLowerCase()));
        const removed: string[] = [];
        for (const g of r.skills) {
          g.keywords = g.keywords.filter((k) => (drop.has(k.toLowerCase()) ? (removed.push(k), false) : true));
        }
        if (removed.length) changes.push({ label: "Removed skills", before: removed.join(", "), newClaims: [] });
        break;
      }
      case "set_section": {
        const title = str(o.title);
        if (!title) {
          skipped++;
          break;
        }
        let c: CustomSection | undefined = r.custom.find((x) => x.title.toLowerCase() === title.toLowerCase());
        const before = c ? (c.kind === "text" ? c.text : c.items.join("; ")) : undefined;
        if (!c) {
          c = { id: newId("sec"), title, kind: "list", items: [], placement: "main" };
          r.custom.push(c);
          r.layout.order = [...sectionOrder(r).filter((x) => x !== c!.id), c.id];
        }
        if (o.kind === "list" || o.kind === "text") c.kind = o.kind;
        if (o.placement === "main" || o.placement === "side") c.placement = o.placement;
        if (Array.isArray(o.items)) c.items = strs(o.items);
        if (typeof o.text === "string") c.text = str(o.text);
        const after = c.kind === "text" ? c.text : c.items.join("; ");
        changes.push({ label: `Section: ${c.title}`, before, after, newClaims: claims(after ?? "") });
        break;
      }
      case "remove_section": {
        const title = str(o.title).toLowerCase();
        const c = r.custom.find((x) => x.title.toLowerCase() === title);
        if (!c) {
          skipped++;
          break;
        }
        r.custom = r.custom.filter((x) => x.id !== c.id);
        r.layout.order = r.layout.order.filter((x) => x !== c.id);
        changes.push({ label: `Removed section: ${c.title}`, newClaims: [] });
        break;
      }
      case "set_certificates": {
        const items = strs(o.items);
        const before = r.certificates.join("; ");
        r.certificates = items;
        if (before !== items.join("; ")) changes.push({ label: "Certifications", before: before || undefined, after: items.join("; "), newClaims: [] });
        break;
      }
      case "replace_resume": {
        try {
          const next = parseResume(o.resume);
          // keep contact details the person already entered when the new draft leaves them out
          for (const k of ["name", "email", "phone", "location", "url", "image"] as const) if (!next.basics[k] && r.basics[k]) next.basics[k] = r.basics[k];
          r = next;
          changes.push({ label: "Built a new resume", after: `${next.work.length} roles, ${allSkills(next).length} skills`, newClaims: [] });
        } catch {
          skipped++;
        }
        break;
      }
      default:
        skipped++;
    }
  }
  return { resume: r, changes, skipped };
}

/** One-tap requests offered in the assistant, by where it is opened. */
export const QUICK_ASKS = {
  profile: [
    "Improve all my bullets: clearer, stronger verbs, add [X%] placeholders where a number would help",
    "Write a strong 3-line summary from my experience",
    "Fix grammar, typos and inconsistent tense",
    "Suggest a better headline",
    "Group my skills into Skills and Tech Stack",
  ],
  tune: [
    "Tailor this resume more to the job: reword bullets with the job's language where it's true",
    "Put the job's most important skills first",
    "Rewrite my summary for this job",
    "Shorten it so it fits comfortably on 2 pages",
  ],
} as const;
