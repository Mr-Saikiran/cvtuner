"use client";

import { useState } from "react";

export function Field({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  autoComplete,
}: {
  label: string;
  value?: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
  autoComplete?: string;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="field-label">{label}</span>
      <input className="field" type={type} value={value ?? ""} placeholder={placeholder} autoComplete={autoComplete} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/** Textarea; with commitOnBlur the parent only sees the value when focus leaves (used for comma lists). */
export function Area({ label, value, onChange, placeholder, commitOnBlur }: { label: string; value?: string; onChange: (v: string) => void; placeholder?: string; commitOnBlur?: boolean }) {
  const [local, setLocal] = useState<string | null>(null);
  return (
    <label className="flex flex-col gap-1.5">
      <span className="field-label">{label}</span>
      <textarea
        className="field field-sizing-content min-h-20 resize-y"
        value={local ?? value ?? ""}
        placeholder={placeholder}
        onChange={(e) => (commitOnBlur ? setLocal(e.target.value) : onChange(e.target.value))}
        onBlur={() => {
          if (local !== null) onChange(local);
          setLocal(null);
        }}
      />
    </label>
  );
}

/** One item per line. Pasted bullets lose their dots. */
export function Lines({ label, value, onChange, placeholder }: { label: string; value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [local, setLocal] = useState<string | null>(null);
  return (
    <label className="flex flex-col gap-1.5">
      <span className="field-label">{label}</span>
      <textarea
        className="field field-sizing-content min-h-24 resize-y"
        value={local ?? value.join("\n")}
        placeholder={placeholder}
        onChange={(e) => setLocal(e.target.value)}
        onBlur={() => {
          if (local !== null) onChange(local.split("\n").map((l) => l.replace(/^\s*[-•*]\s*/, "").trim()).filter(Boolean));
          setLocal(null);
        }}
      />
    </label>
  );
}

export function Choice({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="field-label">{label}</span>
      <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}
