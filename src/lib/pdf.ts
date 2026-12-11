import { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import type { SceneData } from "./store";
import { savePdfSource, uid } from "./store";

/** width of one PDF page on the canvas, in scene units */
const PAGE_WIDTH = 1000;
/** pixel width of the rendered page bitmap (higher = sharper when zoomed, bigger storage) */
const BITMAP_WIDTH = 1700;
const PAGE_GAP = 48;
const JPEG_QUALITY = 0.85;

export interface PdfPageMeta {
  name: string;
  page: number;
  text: string;
  /** original page size in PDF points, used when saving back to PDF */
  size: [number, number];
  /** id of the stored original PDF (see savePdfSource) */
  sourceId?: string;
}

export const isPdf = (file: File) =>
  file.type === "application/pdf" || /\.pdf$/i.test(file.name);

async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist");
  // worker is copied to /public by scripts/copy-assets.mjs
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  return pdfjs;
}

export async function getPdfPageCount(file: File) {
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const n = (await task.promise).numPages;
  await task.destroy();
  return n;
}

/**
 * Renders every PDF page to an image and lays them out top-to-bottom as locked
 * image elements, so they can be annotated (pen, highlighter, shapes) on top.
 */
export async function pdfToScene(
  file: File,
  onProgress?: (done: number, total: number) => void,
): Promise<SceneData> {
  const pdfjs = await loadPdfjs();
  const bytes = new Uint8Array(await file.arrayBuffer());
  // pdf.js transfers (detaches) the buffer it gets, so hand it a copy
  const task = pdfjs.getDocument({ data: bytes.slice() });
  const doc = await task.promise;
  const sourceId = uid();
  const name = file.name.replace(/\.pdf$/i, "");
  const total = doc.numPages;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const skeletons: any[] = [];
  const files: SceneData["files"] = {};
  let y = 0;

  for (let i = 1; i <= total; i++) {
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const height = (base.height / base.width) * PAGE_WIDTH;

    const viewport = page.getViewport({ scale: BITMAP_WIDTH / base.width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    const dataURL = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
    canvas.width = canvas.height = 0;

    const content = await page.getTextContent();
    const text = content.items
      .map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : "") : ""))
      .join("")
      .replace(/[ \t]+/g, " ")
      .trim();
    page.cleanup();

    const fileId = `pdf-${uid()}`;
    files[fileId] = { id: fileId, mimeType: "image/jpeg", dataURL, created: Date.now() };
    skeletons.push({
      type: "image",
      x: 0,
      y,
      width: PAGE_WIDTH,
      height,
      fileId,
      status: "saved",
      locked: true,
      customData: {
        vdrawPdf: {
          name,
          page: i,
          text,
          size: [base.width, base.height],
          sourceId,
        } satisfies PdfPageMeta,
      },
    });
    skeletons.push({
      type: "text",
      x: -64,
      y,
      text: `${i}`,
      fontSize: 16,
      strokeColor: "#adb5bd",
      locked: true,
      customData: { vdrawPdfLabel: true },
    });

    y += height + PAGE_GAP;
    onProgress?.(i, total);
  }
  await task.destroy();
  await savePdfSource(sourceId, bytes);

  // open fitted to the page width, at the top of the first page
  const vw = typeof window !== "undefined" ? window.innerWidth : 1400;
  const zoom = Math.max(0.1, Math.min(1, (vw - 160) / PAGE_WIDTH));
  return {
    type: "excalidraw",
    version: 2,
    source: "vdraw-pdf",
    elements: convertToExcalidrawElements(skeletons) as unknown[],
    appState: {
      viewBackgroundColor: "#f1f3f5",
      zoom: { value: zoom },
      scrollX: (vw / zoom - PAGE_WIDTH) / 2,
      scrollY: 90 / zoom,
    },
    files,
  };
}
