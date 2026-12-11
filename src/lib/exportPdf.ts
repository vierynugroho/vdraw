import { exportScene } from "@excalidraw/excalidraw";
import type { BinaryFiles } from "@excalidraw/excalidraw/types";
import { PDFDocument } from "pdf-lib";
import { loadPdfSource } from "./store";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type El = any;

type Rect = { x: number; y: number; width: number; height: number };

/** pixels per scene unit for the transparent annotation layer (page = 1000 units -> 2000 px) */
const OVERLAY_SCALE = 2;
/** pixels per scene unit when a page has to be rasterized (no original PDF available) */
const RASTER_SCALE = 1.7;
const DRAWING_SCALE = 2;
const A4_WIDTH_PT = 595.28;

const isPdfPage = (e: El) => e.type === "image" && !e.isDeleted && e.customData?.vdrawPdf;

function overlaps(e: El, r: Rect) {
  // generous margin: rotation / stroke width aren't in x/y/width/height
  const m = Math.max(Math.abs(e.width), Math.abs(e.height)) * 0.5 + 20;
  const x1 = Math.min(e.x, e.x + e.width) - m;
  const x2 = Math.max(e.x, e.x + e.width) + m;
  const y1 = Math.min(e.y, e.y + e.height) - m;
  const y2 = Math.max(e.y, e.y + e.height) + m;
  return x2 >= r.x && x1 <= r.x + r.width && y2 >= r.y && y1 <= r.y + r.height;
}

const blobBytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
const rectOf = (e: El): Rect => ({ x: e.x, y: e.y, width: e.width, height: e.height });

/**
 * Builds a PDF of the page.
 * - pages made from an imported PDF: the ORIGINAL vector page (selectable text,
 *   sharp at any zoom, small file) with the annotations drawn on top as a
 *   transparent layer. Falls back to a flattened image when the original PDF
 *   isn't stored (imported before this feature) or the page is rotated.
 * - plain drawings: the whole canvas on a single page
 */
export async function sceneToPdf(
  elements: readonly El[],
  files: BinaryFiles,
  onProgress?: (done: number, total: number) => void,
): Promise<Uint8Array> {
  const live = elements.filter((e) => !e.isDeleted);
  if (!live.length) throw new Error("empty");
  const out = await PDFDocument.create();

  const pages = live.filter(isPdfPage).sort((a, b) => a.y - b.y || a.x - b.x);
  if (!pages.length) {
    await addDrawingPage(out, live, files);
    onProgress?.(1, 1);
    return out.save();
  }

  // everything that isn't the PDF itself (or its page-number labels)
  const annotations = live.filter((e) => !isPdfPage(e) && !e.customData?.vdrawPdfLabel);
  const sources = new Map<string, Promise<PDFDocument | null>>();
  const loadSource = (id: string) => {
    if (!sources.has(id))
      sources.set(
        id,
        loadPdfSource(id)
          .then((b) => (b ? PDFDocument.load(b, { ignoreEncryption: true }) : null))
          .catch(() => null),
      );
    return sources.get(id)!;
  };

  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    const meta = p.customData.vdrawPdf as { page: number; size?: [number, number]; sourceId?: string };
    const rect = rectOf(p);
    const marks = annotations.filter((e) => overlaps(e, rect));

    const src = meta.sourceId ? await loadSource(meta.sourceId) : null;
    const srcIndex = meta.page - 1;
    const usable =
      src && srcIndex >= 0 && srcIndex < src.getPageCount() && src.getPage(srcIndex).getRotation().angle % 360 === 0;

    if (usable) {
      const [page] = await out.copyPages(src, [srcIndex]);
      out.addPage(page);
      if (marks.length) {
        const overlay = await exportScene({
          type: "png",
          data: { elements: marks, files },
          config: {
            ...rect,
            origin: "canvas",
            fit: "none",
            padding: 0,
            scale: OVERLAY_SCALE,
            theme: "light",
            canvasBackgroundColor: false,
          },
        });
        const img = await out.embedPng(await blobBytes(overlay));
        // pdf.js renders the crop box, so the canvas page maps onto it
        const box = page.getCropBox();
        page.drawImage(img, { x: box.x, y: box.y, width: box.width, height: box.height });
      }
    } else {
      await addRasterPage(out, p, [p, ...marks], files);
    }
    onProgress?.(i + 1, pages.length);
  }

  return out.save();
}

/** flattened fallback: PDF page image + annotations as one JPEG */
async function addRasterPage(out: PDFDocument, p: El, elements: El[], files: BinaryFiles) {
  const rect = rectOf(p);
  const blob = await exportScene({
    type: "jpeg",
    data: { elements, files },
    config: {
      ...rect,
      origin: "canvas",
      fit: "none",
      padding: 0,
      scale: RASTER_SCALE,
      theme: "light",
      canvasBackgroundColor: "#ffffff",
    },
  });
  const img = await out.embedJpg(await blobBytes(blob));
  const [w, h] = (p.customData.vdrawPdf.size as [number, number] | undefined) ?? [
    A4_WIDTH_PT,
    (A4_WIDTH_PT * p.height) / p.width,
  ];
  out.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h });
}

async function addDrawingPage(out: PDFDocument, elements: El[], files: BinaryFiles) {
  const blob = await exportScene({
    type: "png",
    data: { elements, files },
    config: { padding: 32, scale: DRAWING_SCALE, theme: "light", canvasBackgroundColor: "#ffffff" },
  });
  const img = await out.embedPng(await blobBytes(blob));
  // 2x bitmap -> 1 px per pt at 100% zoom
  const w = img.width / DRAWING_SCALE;
  const h = img.height / DRAWING_SCALE;
  out.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h });
}
