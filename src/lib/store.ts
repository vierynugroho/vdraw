import { del, get, keys, set } from "idb-keyval";

export type Theme = "light" | "dark";

export interface PageMeta {
  id: string;
  name: string;
}

export interface Workspace {
  id: string;
  name: string;
  pages: PageMeta[];
  createdAt: number;
}

export interface Meta {
  version: 1;
  workspaces: Workspace[];
  activeWorkspaceId: string;
  activePageId: string;
  theme: Theme;
}

/** Scene data as stored per page (an excalidraw "local" JSON object). */
export interface SceneData {
  type?: string;
  version?: number;
  source?: string;
  elements: unknown[];
  appState: Record<string, unknown>;
  files: Record<string, unknown>;
}

export interface WorkspaceFile {
  type: "vdraw-workspace";
  version: 1;
  exportedAt: string;
  workspace: {
    name: string;
    pages: { name: string; scene: SceneData | null }[];
    /** original PDF files referenced by the pages, base64 by source id */
    pdfs?: Record<string, string>;
  };
}

export interface BackupFile {
  type: "vdraw-backup";
  version: 1;
  exportedAt: string;
  workspaces: WorkspaceFile["workspace"][];
}

const META_KEY = "vdraw:meta";
const LIBRARY_KEY = "vdraw:library";
const sceneKey = (pageId: string) => `vdraw:scene:${pageId}`;
const PDF_PREFIX = "vdraw:pdf:";
const pdfKey = (sourceId: string) => `${PDF_PREFIX}${sourceId}`;

export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

export const newPage = (name: string): PageMeta => ({ id: uid(), name });

export const newWorkspace = (name: string): Workspace => ({
  id: uid(),
  name,
  pages: [newPage("Page 1")],
  createdAt: Date.now(),
});

export async function loadMeta(): Promise<Meta> {
  const meta = await get<Meta>(META_KEY);
  if (meta && meta.workspaces?.length) return meta;
  const ws = newWorkspace("My Workspace");
  const fresh: Meta = {
    version: 1,
    workspaces: [ws],
    activeWorkspaceId: ws.id,
    activePageId: ws.pages[0].id,
    theme: "light",
  };
  await set(META_KEY, fresh);
  return fresh;
}

export const saveMeta = (meta: Meta) => set(META_KEY, meta);

export const loadScene = (pageId: string) =>
  get<SceneData>(sceneKey(pageId)).then((s) => s ?? null);

export const saveScene = (pageId: string, scene: SceneData) =>
  set(sceneKey(pageId), scene);

export const deleteScene = (pageId: string) => del(sceneKey(pageId));

// ---------- original PDF files (kept so "Save as PDF" can reuse the vector pages) ----------

export const savePdfSource = (sourceId: string, bytes: Uint8Array) => set(pdfKey(sourceId), bytes);

export const loadPdfSource = (sourceId: string) =>
  get<Uint8Array>(pdfKey(sourceId)).then((b) => b ?? null);

/** source ids of the original PDFs used by a page */
export function pdfSourceIds(scene: SceneData | null): string[] {
  const ids = new Set<string>();
  for (const el of (scene?.elements ?? []) as {
    isDeleted?: boolean;
    customData?: { vdrawPdf?: { sourceId?: string } };
  }[]) {
    const id = el.customData?.vdrawPdf?.sourceId;
    if (id && !el.isDeleted) ids.add(id);
  }
  return [...ids];
}

/** deletes stored PDFs no page refers to anymore */
export async function gcPdfSources(meta: Meta) {
  const used = new Set<string>();
  for (const ws of meta.workspaces)
    for (const p of ws.pages) pdfSourceIds(await loadScene(p.id)).forEach((id) => used.add(id));
  const all = (await keys()).filter((k): k is string => typeof k === "string" && k.startsWith(PDF_PREFIX));
  await Promise.all(all.filter((k) => !used.has(k.slice(PDF_PREFIX.length))).map((k) => del(k)));
}

function bytesToBase64(bytes: Uint8Array) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function base64ToBytes(b64: string) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const loadLibrary = () =>
  get<unknown[]>(LIBRARY_KEY).then((l) => l ?? []);

export const saveLibrary = (items: readonly unknown[]) =>
  set(LIBRARY_KEY, items);

// ---------- export / import ----------

export async function buildWorkspaceExport(
  ws: Workspace,
): Promise<WorkspaceFile["workspace"]> {
  const pages = await Promise.all(
    ws.pages.map(async (p) => ({ name: p.name, scene: await loadScene(p.id) })),
  );
  const pdfs: Record<string, string> = {};
  for (const id of new Set(pages.flatMap((p) => pdfSourceIds(p.scene)))) {
    const bytes = await loadPdfSource(id);
    if (bytes) pdfs[id] = bytesToBase64(bytes);
  }
  return { name: ws.name, pages, ...(Object.keys(pdfs).length ? { pdfs } : {}) };
}

/** Writes imported workspace payloads to storage and returns the new workspaces. */
export async function materializeWorkspaces(
  payloads: WorkspaceFile["workspace"][],
): Promise<Workspace[]> {
  const result: Workspace[] = [];
  for (const payload of payloads) {
    for (const [id, b64] of Object.entries(payload.pdfs ?? {})) {
      try {
        await savePdfSource(id, base64ToBytes(b64));
      } catch {
        // a broken PDF copy only disables vector export for those pages
      }
    }
    const pages: PageMeta[] = [];
    for (const p of payload.pages ?? []) {
      const page = newPage(p.name || `Page ${pages.length + 1}`);
      if (p.scene) await saveScene(page.id, p.scene);
      pages.push(page);
    }
    if (!pages.length) pages.push(newPage("Page 1"));
    result.push({
      id: uid(),
      name: payload.name || "Imported workspace",
      pages,
      createdAt: Date.now(),
    });
  }
  return result;
}

export function downloadJSON(data: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const safeFilename = (name: string) =>
  name.replace(/[\\/:*?"<>|]+/g, "_").trim() || "untitled";

export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

// ---------- search ----------

export interface SearchHit {
  workspaceId: string;
  workspaceName: string;
  pageId: string;
  pageName: string;
  /** element to reveal; undefined when the page name itself matched */
  elementId?: string;
  kind: "page" | "text" | "frame" | "pdf";
  snippet: string;
}

type SearchableElement = {
  id: string;
  type: string;
  isDeleted?: boolean;
  text?: string;
  originalText?: string;
  name?: string | null;
  customData?: { vdrawPdf?: { page: number; text: string } };
};

function snippetAround(text: string, idx: number, len: number, radius = 36) {
  const start = Math.max(0, idx - radius);
  const end = Math.min(text.length, idx + len + radius);
  return `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`
    .replace(/\s+/g, " ");
}

/** Searches page names, text elements and frame names across every workspace. */
export async function searchAll(meta: Meta, query: string, limit = 100): Promise<SearchHit[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hits: SearchHit[] = [];
  for (const ws of meta.workspaces) {
    for (const page of ws.pages) {
      const base = {
        workspaceId: ws.id,
        workspaceName: ws.name,
        pageId: page.id,
        pageName: page.name,
      };
      if (page.name.toLowerCase().includes(q) || ws.name.toLowerCase().includes(q)) {
        hits.push({ ...base, kind: "page", snippet: page.name });
      }
      const scene = await loadScene(page.id);
      for (const el of (scene?.elements ?? []) as SearchableElement[]) {
        if (el.isDeleted) continue;
        const pdf = el.type === "image" ? el.customData?.vdrawPdf : undefined;
        const text = pdf
          ? pdf.text
          : el.type === "text"
            ? (el.originalText ?? el.text ?? "")
            : el.type === "frame" || el.type === "magicframe"
              ? (el.name ?? "")
              : "";
        const idx = text.toLowerCase().indexOf(q);
        if (idx < 0) continue;
        hits.push({
          ...base,
          elementId: el.id,
          kind: pdf ? "pdf" : el.type === "text" ? "text" : "frame",
          snippet: (pdf ? `p.${pdf.page}: ` : "") + snippetAround(text, idx, q.length),
        });
        if (hits.length >= limit) return hits;
      }
    }
  }
  return hits;
}
