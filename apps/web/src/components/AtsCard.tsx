import type { AtsReport } from "@cvtuner/core";
import { Check, TriangleAlert, X } from "lucide-react";
import { Card } from "./ui";

const LOOK = {
  pass: { icon: Check, tone: "bg-ok-soft text-ok" },
  warn: { icon: TriangleAlert, tone: "bg-warn-soft text-warn" },
  fail: { icon: X, tone: "bg-warn-soft text-warn" },
} as const;

/** How an Applicant Tracking System and a recruiter's keyword search will see the tuned resume. */
export function AtsCard({ report }: { report: AtsReport }) {
  const todo = report.checks.filter((c) => c.status !== "pass").sort((a) => (a.status === "fail" ? -1 : 1));
  const done = report.checks.filter((c) => c.status === "pass");
  const list = (checks: typeof todo) => (
    <ul className="flex flex-col gap-3.5">
      {checks.map((c) => {
        const { icon: Icon, tone } = LOOK[c.status];
        return (
          <li key={c.id} className="flex gap-3 text-sm">
            <span className={`grid size-6 shrink-0 place-items-center rounded-full ${tone}`} role="img" aria-label={c.status === "pass" ? "Passed" : "Needs work"}>
              <Icon size={14} aria-hidden />
            </span>
            <span className="min-w-0 pt-0.5">
              <span className="font-medium">{c.label}</span>
              <span className="text-muted block">{c.detail}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted text-sm">Employers&apos; systems read your resume before a person does. This is how yours will come through.</p>
      {todo.length ? <Card title="To improve">{list(todo)}</Card> : null}
      <Card title={todo.length ? "Already good" : "Ready to send"}>{list(done)}</Card>
    </div>
  );
}
