import { del, get, set } from "idb-keyval";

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
  return { name: ws.name, pages };
}

/** Writes imported workspace payloads to storage and returns the new workspaces. */
export async function materializeWorkspaces(
  payloads: WorkspaceFile["workspace"][],
): Promise<Workspace[]> {
  const result: Workspace[] = [];
  for (const payload of payloads) {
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
