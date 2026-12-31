"use client";

import { useEffect, useRef, useState } from "react";

type Lib = typeof import("pdfjs-dist");
let lib: Promise<Lib> | null = null;
/** pdf.js loads on first use, with its worker, so it never weighs on the first paint. */
function pdfjs(): Promise<Lib> {
  lib ??= import("pdfjs-dist").then((m) => {
    m.GlobalWorkerOptions.workerPort = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
    return m;
  });
  return lib;
}

/**
 * Draws every page of a PDF, sharp at any width, on desktop and phone alike.
 * The old pages stay up until the new ones are drawn, so editing never flashes.
 */
export function PdfPages({ data, label, onError }: { data: Uint8Array; label: string; onError?: (message: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => el.clientWidth && setWidth(Math.round(el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!width) return;
    let stop = false;
    let destroy: (() => void) | undefined;
    void (async () => {
      try {
        const { getDocument } = await pdfjs();
        // pdf.js takes ownership of the bytes it is given, so hand it a copy
        const task = getDocument({ data: data.slice(), standardFontDataUrl: "/cvtuner/pdf-fonts/", useSystemFonts: false });
        destroy = () => void task.destroy();
        const doc = await task.promise;
        const scale = Math.min(window.devicePixelRatio || 1, 2.5);
        const sheets: HTMLCanvasElement[] = [];
        for (let n = 1; n <= doc.numPages; n++) {
          const page = await doc.getPage(n);
          if (stop) return;
          const viewport = page.getViewport({ scale: (width / page.getViewport({ scale: 1 }).width) * scale });
          const canvas = document.createElement("canvas");
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          canvas.className = "sheet block w-full";
          canvas.setAttribute("role", "img");
          canvas.setAttribute("aria-label", `${label}, page ${n} of ${doc.numPages}`);
          await page.render({ canvas, viewport }).promise;
          sheets.push(canvas);
        }
        if (!stop) box.current?.replaceChildren(...sheets);
      } catch (e) {
        if (!stop) onError?.((e as Error).message);
      } finally {
        if (!stop) destroy?.();
      }
    })();
    return () => {
      stop = true;
      destroy?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, width, label]);

  return <div ref={box} className="flex flex-col gap-4" />;
}
