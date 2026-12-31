"use client";

import { ArrowRight, Upload } from "lucide-react";
import { useState } from "react";
import type { Settings } from "@/lib/store";
import { TemplatePicker } from "./Design";
import { Button } from "./ui";

const HEADINGS = /^\s*(work |professional |employment )?(experience|history|education|skills|summary|profile|objective|projects|certifications?|languages|achievements)\b.{0,20}$/gim;

/** A pasted resume has contact details or section headings; anything else is someone describing their work. */
export function looksLikeResume(text: string): boolean {
  if (text.trim().length < 250) return false;
  const headings = text.match(HEADINGS)?.length ?? 0;
  const contact = /[\w.+-]+@[\w-]+\.\w+/.test(text) || /\+?\d[\d\s()-]{8,}\d/.test(text);
  return headings >= 2 || (headings >= 1 && contact);
}

interface Props {
  busy: string | null;
  error: string | null;
  settings: Settings;
  setSettings: (s: Settings) => void;
  onUpload: () => void;
  onFile: (f: File) => void;
  onText: (text: string) => void;
  onDescribe: (text: string) => void;
  onSample: () => void;
  onCancel?: () => void;
}

/** One box that takes whatever a person has: a file, a pasted resume, or a few plain sentences. */
export function StartScreen({ busy, error, settings, setSettings, onUpload, onFile, onText, onDescribe, onSample, onCancel }: Props) {
  const [text, setText] = useState("");
  const [drag, setDrag] = useState(false);
  const isResume = looksLikeResume(text);
  const submit = () => {
    if (!text.trim() || busy) return;
    if (isResume) onText(text);
    else onDescribe(text);
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col pt-[clamp(1.5rem,8vh,5.5rem)]">
      <h1 className="text-3xl md:text-4xl">Let&apos;s get your resume ready</h1>
      <p className="text-muted mt-2 max-w-[58ch]">Upload the one you have, or describe your work in plain words. Then match it to any job in a click.</p>

      <form
        className="composer mt-6"
        data-drag={drag}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          const f = e.dataTransfer.files[0];
          if (f) onFile(f);
        }}
      >
        <textarea
          className="max-h-[45vh] min-h-32"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="I'm a staff nurse with 6 years in intensive care. I worked at City Hospital from 2019, where I…"
          aria-label="Describe your work, or paste your resume"
        />
        <div className="composer-bar">
          <Button onClick={onUpload} disabled={!!busy} variant={text.trim() ? "secondary" : "primary"}>
            <Upload size={16} aria-hidden /> Upload PDF or Word
          </Button>
          <Button type="submit" variant={text.trim() ? "primary" : "secondary"} disabled={!text.trim() || !!busy}>
            {isResume ? "Import this resume" : "Build with AI"} <ArrowRight size={16} aria-hidden />
          </Button>
        </div>
      </form>

      <div className="mt-3 min-h-6 text-sm">
        {busy ? (
          <p className="text-muted" role="status">
            {busy}
          </p>
        ) : error ? (
          <p className="text-warn" role="alert">
            {error}
          </p>
        ) : (
          <p className="text-muted flex flex-wrap gap-x-4 gap-y-1">
            <span className="max-sm:hidden">You can also drop a file in the box, or paste a whole resume.</span>
            <button type="button" className="link" onClick={onSample}>
              Try a sample resume
            </button>
            {onCancel ? (
              <button type="button" className="link" onClick={onCancel}>
                Keep my current resume
              </button>
            ) : null}
          </p>
        )}
      </div>

      <h2 className="mt-10 mb-3">Pick a look. You can change it any time.</h2>
      <TemplatePicker settings={settings} setSettings={setSettings} />
      <p className="text-muted mt-6 text-xs">Your resume is saved in this browser only, not on our servers.</p>
    </div>
  );
}
