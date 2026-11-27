import { describe, expect, it } from "vitest";
import { applyAssistReply, applyOps, buildAssistPrompt, sampleResume } from "../src";

const r = sampleResume();
const roleId = r.work[0]!.id;

describe("assistant edits", () => {
  it("sends role ids and the request, and the rules, to the model", () => {
    const [system, user] = buildAssistPrompt({ resume: r, request: "make my bullets stronger", voice: "active", language: "English" });
    expect(system!.content).toContain("Never invent");
    expect(system!.content).toContain("action verb");
    expect(user!.content).toContain(roleId);
    expect(user!.content).toContain("make my bullets stronger");
  });

  it("applies operations as before/after changes and flags new claims", () => {
    const reply = JSON.stringify({
      reply: "Tightened two bullets and your summary.",
      ops: [
        { op: "replace_bullet", roleId, index: 0, text: "Led sourcing for 120+ suppliers, cutting unit costs by 9%." },
        { op: "add_bullet", roleId, text: "Ran supplier audits in Coupa for [N] vendors." },
        { op: "set_basics", field: "summary", value: "Procurement leader with 8 years in sourcing and SAP." },
        { op: "add_skills", group: "Skills", skills: ["Coupa", "SAP"] },
        { op: "replace_bullet", roleId: "nope", index: 0, text: "x" },
      ],
    });
    const out = applyAssistReply(r, "```json\n" + reply + "\n```");
    expect(out.reply).toBe("Tightened two bullets and your summary.");
    expect(out.skipped).toBe(1);
    expect(out.resume.work[0]!.highlights[0]).toBe("Led sourcing for 120+ suppliers, cutting unit costs by 9%.");
    expect(out.resume.work[0]!.highlights).toHaveLength(r.work[0]!.highlights.length + 1);
    expect(out.resume.skills[0]!.keywords[0]).toBe("Coupa");
    const added = out.changes.find((c) => c.label.startsWith("New bullet"))!;
    expect(added.newClaims).toContain("Coupa");
    expect(out.changes.find((c) => c.label === "Skills: Skills")!.newClaims).toEqual(["Coupa"]);
    expect(r.work[0]!.highlights[0]).not.toContain("120+ suppliers, cutting"); // input untouched
  });

  it("does not flag skills the person mentioned in the request", () => {
    const out = applyOps(r, [{ op: "add_skills", skills: ["Coupa"] }], "I also use Coupa daily");
    expect(out.changes[0]!.newClaims).toEqual([]);
  });

  it("builds a resume from scratch and keeps entered contact details", () => {
    const base = { ...r, basics: { ...r.basics, email: "me@x.com" } };
    const out = applyOps(base, [
      { op: "replace_resume", resume: { basics: { name: "Ravi K", label: "Data Analyst" }, work: [{ name: "Globex", position: "Analyst", highlights: ["Built SQL reports"] }], skills: [{ name: "Skills", keywords: ["SQL"] }] } },
    ]);
    expect(out.resume.basics).toMatchObject({ name: "Ravi K", label: "Data Analyst", email: "me@x.com" });
    expect(out.resume.work[0]!.id).toBeTruthy();
  });

  it("treats a plain-text answer as a reply with no changes", () => {
    const out = applyAssistReply(r, "Two pages is fine for 8 years of experience.");
    expect(out.changes).toHaveLength(0);
    expect(out.reply).toContain("Two pages");
  });

  it("adds and removes custom sections", () => {
    const a = applyOps(r, [{ op: "set_section", title: "Awards", items: ["Best Buyer 2023"], placement: "side" }]).resume;
    expect(a.custom[0]).toMatchObject({ title: "Awards", items: ["Best Buyer 2023"], placement: "side" });
    expect(applyOps(a, [{ op: "remove_section", title: "awards" }]).resume.custom).toHaveLength(0);
  });
});

describe("new-claim check", () => {
  it("does not flag a skill the resume already shows under another word", () => {
    const start = sampleResume();
    const base = applyOps(start, [{ op: "add_bullet", roleId: start.work[0]!.id, text: "Prepared weekly reports for leadership." }]).resume;
    const out = applyOps(base, [{ op: "replace_bullet", roleId: base.work[0]!.id, index: base.work[0]!.highlights.length - 1, text: "Prepared weekly reporting packs for leadership." }]);
    expect(out.changes[0]!.newClaims).toEqual([]);
  });
});
