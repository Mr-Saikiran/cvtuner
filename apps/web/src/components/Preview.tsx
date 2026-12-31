"use client";

import { countPlaceholders, type Resume } from "@cvtuner/core";
import type { DocStyle, FitResult } from "@cvtuner/render";
import { Download, ExternalLink, FileText } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { downloadBlob, fileBase } from "@/lib/files";
import { PdfPages } from "./PdfPages";
import { Button, IconButton } from "./ui";

interface Props {
  resume: Resume;
  maxPages: 2 | 3;
  keywords?: string[];
  protect?: string[];
  title?: string;
  company?: string;
  style?: DocStyle;
  onPages?: (pages: number) => void;
  /** hold off drawing while the pane has never been needed */
  empty?: boolean;
}

const NONE: string[] = [];

/** The real PDF, drawn as you edit and fitted to the page limit, with the downloads on top. */
export function Preview({ resume, maxPages, keywords = NONE, protect = NONE, title, company, style, onPages, empty }: Props) {
  const [fit, setFit] = useState<FitResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0);

  const key = JSON.stringify([resume, maxPages, keywords, protect, style]);
  useEffect(() => {
    if (empty) return;
    const id = ++run.current;
    setBusy(true);
    const t = setTimeout(async () => {
      try {
        const { fitToPages } = await import("@cvtuner/render");
        // 2 pages is the target; "Up to 3" lets content run to 3 instead of trimming to 2
        const res = await fitToPages(resume, { targetPages: maxPages, maxPages, keywords, protect, style });
        if (id !== run.current) return;
        setFit(res);
        onPages?.(res.pages);
        setError(null);
      } catch (e) {
        if (id === run.current) setError((e as Error).message);
      } finally {
        if (id === run.current) setBusy(false);
      }
    }, 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, empty]);

  const base = fileBase(resume.basics.name, company, title);
  const blob = () => new Blob([fit!.pdf as BlobPart], { type: "application/pdf" });

  const downloadDocx = async () => {
    if (!fit) return;
    const { renderDocx } = await import("@cvtuner/render");
    downloadBlob(await renderDocx(fit.resume, fit.layout, style), `${base}.docx`);
  };
  const openPdf = () => {
    const url = URL.createObjectURL(blob());
    window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const holes = countPlaceholders(resume);
  return (
    <section aria-label="Resume preview" className="lg:p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted text-sm" role="status">
          {fit ? (
            <>
              <span className={`code ${fit.metTarget ? "text-ink" : "text-warn"}`}>
                {fit.pages} of {maxPages} pages
              </span>
              {busy ? " · updating" : fit.droppedBullets ? ` · ${fit.droppedBullets} less relevant line${fit.droppedBullets > 1 ? "s" : ""} left out` : ""}
            </>
          ) : (
            "Building the preview"
          )}
        </p>
        <div className="flex items-center gap-2">
          <IconButton icon={ExternalLink} label="Open the PDF in a new tab" disabled={!fit} onClick={openPdf} />
          <Button disabled={!fit} onClick={downloadDocx}>
            <FileText size={16} aria-hidden /> Word
          </Button>
          <Button variant="primary" disabled={!fit} onClick={() => fit && downloadBlob(blob(), `${base}.pdf`)}>
            <Download size={16} aria-hidden /> Download PDF
          </Button>
        </div>
      </div>

      {holes ? (
        <p className="note note--warn mb-3" role="status">
          <span>
            <span className="text-warn font-medium">
              {holes} placeholder{holes > 1 ? "s" : ""} like [X%].
            </span>{" "}
            Replace {holes > 1 ? "them" : "it"} with your real numbers before you send this.
          </span>
        </p>
      ) : null}
      {error ? (
        <div className="note note--warn mb-3" role="alert">
          <span>
            <span className="text-warn font-medium">The preview didn&apos;t build.</span> {error} Your resume is unchanged; edit a line to try again.
          </span>
        </div>
      ) : null}

      <div className="desk p-3 sm:p-5">
        {fit ? <PdfPages data={fit.pdf} label={title ? `Resume for ${title}` : "Your resume"} onError={setError} /> : <div className="skeleton aspect-[1/1.414] w-full" />}
      </div>
    </section>
  );
}
