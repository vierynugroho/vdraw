import { exportScene } from "@excalidraw/excalidraw";
import type { BinaryFiles } from "@excalidraw/excalidraw/types";
import { PDFDocument } from "pdf-lib";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type El = any;

/** pixels per scene unit when rasterizing (PDF page is 1000 units wide -> 1700 px) */
const PDF_PAGE_SCALE = 1.7;
const DRAWING_SCALE = 2;
const A4_WIDTH_PT = 595.28;

const isPdfPage = (e: El) => e.type === "image" && !e.isDeleted && e.customData?.vdrawPdf;

function overlaps(e: El, r: { x: number; y: number; width: number; height: number }) {
  // generous margin: rotation / stroke width aren't in x/y/width/height
  const m = Math.max(Math.abs(e.width), Math.abs(e.height)) * 0.5 + 20;
  const x1 = Math.min(e.x, e.x + e.width) - m;
  const x2 = Math.max(e.x, e.x + e.width) + m;
  const y1 = Math.min(e.y, e.y + e.height) - m;
  const y2 = Math.max(e.y, e.y + e.height) + m;
  return x2 >= r.x && x1 <= r.x + r.width && y2 >= r.y && y1 <= r.y + r.height;
}

const blobBytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

/**
 * Builds a PDF of the page.
 * - pages made from an imported PDF: one PDF page per original page, each
 *   cropped to that page with every annotation drawn on top of it
 * - plain drawings: the whole canvas on a single page
 */
export async function sceneToPdf(
  elements: readonly El[],
  files: BinaryFiles,
  onProgress?: (done: number, total: number) => void,
): Promise<Uint8Array> {
  const live = elements.filter((e) => !e.isDeleted);
  if (!live.length) throw new Error("empty");
  const pdf = await PDFDocument.create();

  const pages = live
    .filter(isPdfPage)
    .sort((a, b) => a.y - b.y || a.x - b.x);

  if (pages.length) {
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      const rect = { x: p.x, y: p.y, width: p.width, height: p.height };
      const blob = await exportScene({
        type: "jpeg",
        data: { elements: live.filter((e) => overlaps(e, rect)), files },
        config: {
          ...rect,
          origin: "canvas",
          fit: "none",
          padding: 0,
          scale: PDF_PAGE_SCALE,
          theme: "light",
          canvasBackgroundColor: "#ffffff",
        },
      });
      const img = await pdf.embedJpg(await blobBytes(blob));
      const [w, h] = (p.customData.vdrawPdf.size as [number, number] | undefined) ?? [
        A4_WIDTH_PT,
        (A4_WIDTH_PT * p.height) / p.width,
      ];
      pdf.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h });
      onProgress?.(i + 1, pages.length);
    }
  } else {
    const blob = await exportScene({
      type: "png",
      data: { elements: live, files },
      config: {
        padding: 32,
        scale: DRAWING_SCALE,
        theme: "light",
        canvasBackgroundColor: "#ffffff",
      },
    });
    const img = await pdf.embedPng(await blobBytes(blob));
    // 2x bitmap -> 1 px per pt at 100% zoom
    const w = img.width / DRAWING_SCALE;
    const h = img.height / DRAWING_SCALE;
    pdf.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h });
    onProgress?.(1, 1);
  }

  return pdf.save();
}
