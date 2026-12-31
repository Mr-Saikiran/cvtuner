"use client";

import { MoreHorizontal, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";

const VARIANTS: Record<Variant, string> = {
  primary: "btn--primary",
  secondary: "",
  ghost: "btn--quiet",
  danger: "btn--danger",
};

export function Button({ variant = "secondary", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type="button" className={`btn ${VARIANTS[variant]} ${className}`} {...props} />;
}

/** Icon-only button. The label is read out and shown as a tooltip. */
export function IconButton({ icon: Icon, label, variant = "ghost", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string; variant?: Variant }) {
  return (
    <button type="button" className={`btn btn--icon ${VARIANTS[variant]} ${className}`} aria-label={label} title={label} {...props}>
      <Icon size={18} aria-hidden />
    </button>
  );
}

export function Card({ title, actions, children, className = "" }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {title || actions ? (
        <div className="card-head">
          {title ? <h2>{title}</h2> : <span />}
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      <div className="card-body">{children}</div>
    </section>
  );
}

const TONES = {
  neutral: "bg-paper-2 text-ink-2",
  good: "bg-ok-soft text-ok",
  bad: "bg-warn-soft text-warn",
  warn: "bg-warn-soft text-warn",
  brand: "bg-accent-soft text-accent",
} as const;

export function Badge({ tone = "neutral", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap ${TONES[tone]}`}>{children}</span>;
}

/** One of a few options. */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="cells">
      {options.map((o) => (
        <button key={String(o.value)} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)} className="cell">
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Match percentage. A strong match stands out; a weak one just stays quiet. */
export function Match({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-1" title={`${value}% of the job's skills are in your resume`}>
      <Badge tone={value >= 70 ? "good" : value >= 45 ? "brand" : "neutral"}>
        <span className="code">{value}%</span>
      </Badge>
    </span>
  );
}

/** A bar that fills to the score, with an optional mark for the score before tuning. */
export function Meter({ value, from }: { value: number; from?: number }) {
  return (
    <span className="bg-paper-3 relative block h-1.5 w-full overflow-hidden rounded-full" aria-hidden>
      <span className={`absolute inset-y-0 left-0 rounded-full ${value >= 70 ? "bg-ok" : value >= 45 ? "bg-accent" : "bg-warn"}`} style={{ width: `${Math.max(2, Math.min(100, value))}%` }} />
      {from !== undefined && from < value ? <span className="bg-plate absolute inset-y-0 w-0.5" style={{ left: `${from}%` }} /> : null}
    </span>
  );
}

/** The bar at the top of every screen: where you are, and the one or two things to do next. */
export function PageHead({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="bg-paper border-rule sticky top-0 z-[150] -mx-4 mb-4 flex h-[var(--head)] items-center justify-between gap-3 border-b px-4 md:-mx-6 md:mb-6 md:px-6">
      <div className="flex min-w-0 items-center gap-2.5">
        {/* phones have no side nav, so the mark sits here */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/cvtuner/icon.svg" alt="CVTuner" width={26} height={26} className="shrink-0 md:hidden" />
        <div className="min-w-0">
          <h1 className="truncate">{title}</h1>
          {sub ? <div className="text-muted truncate text-xs">{sub}</div> : null}
        </div>
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export interface MenuItem {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  danger?: boolean;
}

/** The "more" menu. Closes on a choice, a click outside, or Escape. */
export function Menu({ items, label }: { items: MenuItem[]; label: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    const close = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  const onKey = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === "Escape") {
      setOpen(false);
      root.current?.querySelector("button")?.focus();
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const all = [...root.current!.querySelectorAll<HTMLElement>("[role=menuitem]")];
    const i = all.indexOf(document.activeElement as HTMLElement);
    all[(i + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus();
  };
  return (
    <div ref={root} className="relative" onKeyDown={onKey}>
      <IconButton icon={MoreHorizontal} label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)} />
      {open ? (
        <div role="menu" aria-label={label} className="menu">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              className={`menu-item ${it.danger ? "menu-item--danger" : ""}`}
              onClick={() => {
                setOpen(false);
                it.onSelect();
              }}
            >
              <it.icon size={17} aria-hidden /> {it.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export interface Pane {
  id: string;
  label: string;
  icon?: LucideIcon;
  count?: ReactNode;
  /** "side" panes dock on the right on a wide screen */
  side?: boolean;
  node: ReactNode;
  /** fills the height instead of growing with its content (the chat) */
  fill?: boolean;
}

/**
 * Work on the left, the live resume and the assistant docked on the right.
 * On a phone or tablet the same panes become one row of tabs. Every pane stays
 * mounted, so a chat, a draft or the page count survives switching.
 */
export function Workspace({ panes, main, side, focus, onSelect, label }: { panes: Pane[]; main: string; side: string; focus: string; onSelect: (id: string) => void; label: string }) {
  const left = panes.filter((p) => !p.side);
  const right = panes.filter((p) => p.side);
  const cls = (p: Pane) => {
    const wide = p.id === (p.side ? side : main);
    const narrow = p.id === focus;
    return `${narrow ? (p.fill ? "flex" : "block") : "hidden"} ${wide ? (p.fill ? "lg:flex" : "lg:block") : "lg:hidden"}`;
  };
  const panel = (p: Pane) => (
    <div key={p.id} role="tabpanel" aria-label={p.label} className={`${cls(p)} min-w-0 ${p.side ? "lg:min-h-0 lg:flex-1 lg:overflow-y-auto" : ""} ${p.fill ? "h-[calc(100dvh-var(--head)-var(--tabbar)-5.5rem)] flex-col lg:h-auto" : ""}`}>
      {p.node}
    </div>
  );
  return (
    <>
      <div className="bg-paper sticky top-[var(--head)] z-[140] -mx-4 mb-3 px-4 py-2 md:-mx-6 md:px-6 lg:hidden">
        <TabRow panes={panes} value={focus} onSelect={onSelect} label={label} />
      </div>
      <div className="grid items-start lg:gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] 2xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col">
          {left.length > 1 ? (
            <div className="mb-3 hidden lg:block">
              <TabRow panes={left} value={main} onSelect={onSelect} label={label} />
            </div>
          ) : null}
          {left.map(panel)}
        </div>
        <div className="min-w-0 lg:bg-plate lg:border-rule lg:rounded-2xl lg:border lg:sticky lg:top-[calc(var(--head)+1.5rem)] lg:flex lg:h-[calc(100dvh-var(--head)-3rem)] lg:flex-col lg:overflow-hidden">
          <div className="border-rule hidden border-b p-2 lg:block">
            <TabRow panes={right} value={side} onSelect={onSelect} label="Resume tools" />
          </div>
          {right.map(panel)}
        </div>
      </div>
    </>
  );
}

function TabRow({ panes, value, onSelect, label }: { panes: Pane[]; value: string; onSelect: (id: string) => void; label: string }) {
  const row = useRef<HTMLDivElement>(null);
  // keep the chosen tab in view when the row scrolls sideways
  useEffect(() => {
    const el = row.current?.querySelector<HTMLElement>("[aria-selected=true]");
    if (el && row.current) row.current.scrollTo({ left: el.offsetLeft - 40, behavior: "smooth" });
  }, [value]);
  return (
    <div
      ref={row}
      role="tablist"
      aria-label={label}
      className="tabs"
      onKeyDown={(e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        const i = panes.findIndex((p) => p.id === value);
        const next = panes[(i + (e.key === "ArrowRight" ? 1 : -1) + panes.length) % panes.length]!;
        onSelect(next.id);
        row.current?.querySelector<HTMLElement>(`[data-tab="${next.id}"]`)?.focus();
      }}
    >
      {panes.map((p) => (
        <button key={p.id} type="button" role="tab" data-tab={p.id} aria-selected={p.id === value} tabIndex={p.id === value ? 0 : -1} className="tab" onClick={() => onSelect(p.id)}>
          {p.icon ? <p.icon size={16} aria-hidden /> : null}
          {p.label}
          {p.count !== undefined && p.count !== 0 ? <span className="count">{p.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** Which pane shows: one on the left, one on the right, and the one in focus on a small screen. */
export function usePanes(main: string, side: string, focus = main) {
  const [state, setState] = useState({ main, side, focus });
  const select = (id: string, isSide: boolean) => setState((s) => ({ ...s, [isSide ? "side" : "main"]: id, focus: id }));
  return [state, select] as const;
}

/** A label, a hint and a control on one line. */
export function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="border-rule flex flex-col gap-2.5 border-b py-4 first:pt-0 last:border-b-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
      <div className="max-w-md">
        <p className="text-sm font-medium">{label}</p>
        {hint ? <p className="text-muted mt-0.5 text-xs">{hint}</p> : null}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}
