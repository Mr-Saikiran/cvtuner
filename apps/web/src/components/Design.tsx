"use client";

import { DOC_LANGUAGES } from "@cvtuner/core";
import { TEMPLATES, type Theme } from "@cvtuner/render";
import type { Settings } from "@/lib/store";
import { Row, Segmented } from "./ui";

/** Template, length and language. The same controls beside the resume and in Settings. */
export function Design({ settings, setSettings, className = "" }: { settings: Settings; setSettings: (s: Settings) => void; className?: string }) {
  return (
    <div className={className}>
      <TemplatePicker settings={settings} setSettings={setSettings} />
      <p className="text-muted mt-3 mb-5 text-xs">
        ATS-safe templates use one column. Sidebar designs look great to people; the Word file of every template is one column, so send that when a site asks for an upload.
      </p>
      <Row label="Length" hint="Two pages is the target. “Up to 3” keeps more when you have a long history.">
        <Segmented
          label="Page limit"
          value={settings.maxPages}
          onChange={(maxPages) => setSettings({ ...settings, maxPages })}
          options={[
            { value: 2, label: "2 pages" },
            { value: 3, label: "Up to 3" },
          ]}
        />
      </Row>
      <Row label="Bold numbers" hint="Numbers, percentages and amounts stand out in your bullets.">
        <Segmented
          label="Bold numbers"
          value={settings.boldMetrics ? "on" : "off"}
          onChange={(v) => setSettings({ ...settings, boldMetrics: v === "on" })}
          options={[
            { value: "on", label: "On" },
            { value: "off", label: "Off" },
          ]}
        />
      </Row>
      <Row label="Document language" hint="Section headings, and new lines written by AI. The rule engine writes English.">
        <select className="field w-44" value={settings.lang} onChange={(e) => setSettings({ ...settings, lang: e.target.value })} aria-label="Document language">
          {Object.entries(DOC_LANGUAGES).map(([code, l]) => (
            <option key={code} value={code}>
              {l.name}
            </option>
          ))}
        </select>
      </Row>
    </div>
  );
}

export function TemplatePicker({ settings, setSettings }: { settings: Settings; setSettings: (s: Settings) => void }) {
  return (
    <div role="radiogroup" aria-label="Template" className="grid grid-cols-[repeat(auto-fill,minmax(124px,1fr))] gap-3">
      {(Object.values(TEMPLATES) as Theme[]).map((t) => {
        const on = settings.template === t.id;
        return (
          <button key={t.id} type="button" role="radio" aria-checked={on} title={t.description} onClick={() => setSettings({ ...settings, template: t.id })} className="group flex flex-col gap-2 rounded-xl text-left">
            <span className={`desk block w-full p-2.5 outline-2 -outline-offset-2 transition-colors ${on ? "outline-accent bg-accent-soft" : "group-hover:bg-paper-3 outline-transparent"}`}>
              <TemplateThumb theme={t} />
            </span>
            <span className="flex w-full flex-col px-0.5 pb-1">
              <span className="text-sm font-medium">{t.name}</span>
              <span className={`text-xs ${t.singleColumn ? "text-ok" : "text-muted"}`}>{t.singleColumn ? "ATS-safe" : "Sidebar"}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** A small A4 sketch of the template, drawn from its own theme so it can't fall out of step. */
export function TemplateThumb({ theme: t }: { theme: Theme }) {
  const W = 100;
  const H = 141;
  const sb = t.sidebar;
  const sw = sb ? 31 : 0;
  const left = sb?.side === "left";
  const x = left ? sw + 6 : 9;
  const w = W - sw - (sb ? 13 : 18);
  const center = t.align === "center";
  const top = t.mainBand ? 40 : t.band ? 27 : 31;
  const accent = t.nameColor ?? t.accent;
  const nameFill = t.band ? t.band.fg : t.mainBand ? "#fff" : accent;
  const id = `thumb-${t.id}`;
  const line = (y: number, len: number, fill = "#c9ced8") => <rect key={`${y}-${len}`} x={x} y={y} width={len} height="1.8" rx="0.9" fill={fill} />;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="sheet h-auto w-full" aria-hidden>
      <defs>
        {sb?.gradient ? (
          <linearGradient id={`${id}-s`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={sb.gradient[0]} />
            <stop offset="1" stopColor={sb.gradient[1]} />
          </linearGradient>
        ) : null}
        {t.mainBand ? (
          <linearGradient id={`${id}-b`}>
            <stop offset="0" stopColor={t.mainBand[0]} />
            <stop offset="1" stopColor={t.mainBand[1]} />
          </linearGradient>
        ) : null}
      </defs>
      {sb ? <rect x={left ? 0 : W - sw} width={sw} height={H} fill={sb.gradient ? `url(#${id}-s)` : sb.bg === "#ffffff" ? "#f7f7f8" : sb.bg} /> : null}
      {t.band ? <rect width={W} height="22" fill={t.band.bg} /> : null}
      {t.mainBand ? <rect x={left ? sw : 0} width={W - sw} height="34" fill={`url(#${id}-b)`} /> : null}
      {t.photo ? <circle cx={left ? sw / 2 : 15} cy={t.band ? 11 : 14} r="7" fill="#c3cad6" /> : null}
      <rect x={center ? 28 : t.photo && !left ? 26 : x} y="8" width={center ? 44 : Math.min(38, w)} height="5" rx="1.2" fill={nameFill} />
      <rect x={center ? 34 : t.photo && !left ? 26 : x} y="16" width={center ? 32 : 24} height="2" rx="1" fill={t.band || t.mainBand ? nameFill : "#9aa3b2"} opacity="0.75" />
      {t.mainBand ? [22, 26].map((y) => <rect key={y} x={x} y={y} width={w - 6} height="1.6" rx="0.8" fill="#fff" opacity="0.6" />) : null}
      {t.contactRight && !sb ? [8, 12, 16].map((y) => <rect key={y} x="73" y={y} width="18" height="1.8" rx="0.9" fill={t.band ? t.band.fg : "#9aa3b2"} opacity="0.55" />) : null}
      {sb
        ? [30, 60, 90].map((y) => (
            <g key={y} transform={`translate(${(left ? 0 : W - sw) + 5} ${y})`}>
              <rect width="14" height="2.4" rx="1" fill={sb.accent} />
              {[6, 10, 14, 18].map((d, i) => (
                <rect key={d} y={d} width={i % 2 ? 15 : 20} height="1.6" rx="0.8" fill={sb.fg === "#ffffff" ? "#ffffff" : "#aab1bd"} opacity={sb.fg === "#ffffff" ? 0.5 : 1} />
              ))}
            </g>
          ))
        : null}
      {[top, top + 34, top + 68].map((y, i) => (
        <g key={y}>
          {t.heading === "bar" ? <rect x={x - 3} y={y - 0.5} width="1.6" height="4" fill={t.accent} /> : null}
          <rect x={center && !sb ? 38 : x} y={y} width="24" height="3" rx="1.2" fill={t.accent} />
          {t.heading === "rule" ? <rect x={x} y={y + 5.4} width={w} height="0.7" fill={t.accent} opacity="0.55" /> : null}
          {t.timeline && i ? <circle cx={x + 1.4} cy={y + 10.5} r="1.6" fill={t.accent} /> : null}
          {[10, 14.5, 19, 23.5].map((d, k) => line(y + d, w * [0.96, 0.88, 0.93, 0.6][k]!, k ? undefined : "#aab1bd"))}
        </g>
      ))}
    </svg>
  );
}
