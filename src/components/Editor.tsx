"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CaptureUpdateAction,
  Excalidraw,
  Footer,
  MainMenu,
  Sidebar,
  WelcomeScreen,
  getSceneVersion,
  loadFromBlob,
  newElementWith,
  serializeAsJSON,
} from "@excalidraw/excalidraw";
import type {
  AppState,
  BinaryFiles,
  ExcalidrawImperativeAPI,
  ExcalidrawInitialDataState,
} from "@excalidraw/excalidraw/types";
import "@excalidraw/excalidraw/index.css";
import "./vdraw.css";

import {
  type BackupFile,
  type Meta,
  type SceneData,
  type Workspace,
  type WorkspaceFile,
  buildWorkspaceExport,
  deleteScene,
  gcPdfSources,
  downloadJSON,
  loadLibrary,
  loadMeta,
  loadScene,
  materializeWorkspaces,
  newPage,
  newWorkspace,
  pickFile,
  safeFilename,
  saveLibrary,
  saveMeta,
  saveScene,
} from "@/lib/store";
import { getPdfPageCount, isPdf, pdfToScene } from "@/lib/pdf";
import { sceneToPdf } from "@/lib/exportPdf";
import {
  ArchiveIcon,
  FileIcon,
  HeartIcon,
  InstallIcon,
  LinkedInIcon,
  StylusIcon,
  DownloadIcon,
  HighlighterIcon,
  PagesIcon,
  PlusIcon,
  UploadIcon,
} from "./icons";
import { PagesPanel } from "./PagesPanel";
import { useDialog } from "./Dialog";
import Splash from "./Splash";
import { useInstallPrompt } from "./useInstallPrompt";
import { AUTHOR_NAME, AUTHOR_URL, SUPPORT_URL } from "@/lib/site";

type Elements = readonly { id: string; type: string; isDeleted: boolean; fileId?: string | null }[];

interface Pending {
  pageId: string;
  elements: Elements;
  appState: AppState;
  files: BinaryFiles;
}

interface LoadedScene {
  pageId: string;
  initial: ExcalidrawInitialDataState;
}

const SIDEBAR = "vdraw-pages";
const PEN_MODE_KEY = "vdraw:penMode";
const SAVE_DELAY = 300;

export const HL_COLORS = ["#ffd43b", "#69db7c", "#ff8787", "#74c0fc", "#da77f2"];
const HL_OPACITY = 40;
const HL_STROKE_WIDTH = 14;

type ItemStyle = Pick<
  AppState,
  "currentItemStrokeColor" | "currentItemOpacity" | "currentItemStrokeVariability"
>;

const pickStyle = (a: AppState): ItemStyle => ({
  currentItemStrokeColor: a.currentItemStrokeColor,
  currentItemOpacity: a.currentItemOpacity,
  currentItemStrokeVariability: a.currentItemStrokeVariability,
});

const isTypingTarget = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

function toSceneData(p: Pending): SceneData {
  // keep only files referenced by live image elements of this page
  const used = new Set(
    p.elements.filter((e) => e.type === "image" && !e.isDeleted).map((e) => e.fileId),
  );
  const files = Object.fromEntries(
    Object.entries(p.files).filter(([id]) => used.has(id)),
  ) as BinaryFiles;
  const json = JSON.parse(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    serializeAsJSON(p.elements as any, p.appState, files, "local"),
  ) as SceneData;
  json.appState = {
    ...json.appState,
    scrollX: p.appState.scrollX,
    scrollY: p.appState.scrollY,
    zoom: p.appState.zoom,
  };
  return json;
}

export default function Editor() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const metaRef = useRef<Meta | null>(null);
  const [scene, setScene] = useState<LoadedScene | null>(null);
  const [docked, setDocked] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [editing, setEditing] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const { dialog, dialogElement } = useDialog(meta?.theme ?? "light");

  const libraryRef = useRef<readonly unknown[]>([]);
  const openSidebarRef = useRef<AppState["openSidebar"]>(null);
  const pendingRef = useRef<Pending | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sigRef = useRef("");

  // imperative api of the mounted canvas + element to reveal after a page loads (search)
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const focusRef = useRef<{ pageId: string; elementId: string } | null>(null);

  // highlighter mode: freedraw with a translucent color, strokes widened when finished
  const [highlighter, setHighlighter] = useState<{ on: boolean; color: string }>({
    on: false,
    color: HL_COLORS[0],
  });
  const hlRef = useRef(highlighter);
  const hlPrevStyleRef = useRef<ItemStyle | null>(null);
  const hlKnownRef = useRef<Set<string>>(new Set());

  // stylus mode (Excalidraw "pen mode"): only a pen draws, fingers pan & zoom
  const [penMode, setPenMode] = useState(() => localStorage.getItem(PEN_MODE_KEY) === "1");
  const penRef = useRef(penMode);

  const { canInstall, install } = useInstallPrompt();

  // ---------- persistence ----------

  const commitMeta = useCallback((next: Meta) => {
    metaRef.current = next;
    setMeta(next);
    void saveMeta(next);
  }, []);

  const flush = useCallback(async () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    const p = pendingRef.current;
    if (!p) return;
    pendingRef.current = null;
    await saveScene(p.pageId, toSceneData(p));
  }, []);

  const buildInitial = useCallback(
    (data: SceneData | null, theme: Meta["theme"]): ExcalidrawInitialDataState => ({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      elements: (data?.elements ?? []) as any,
      appState: {
        ...(data?.appState ?? {}),
        theme,
        openSidebar: openSidebarRef.current,
        penMode: penRef.current,
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      files: (data?.files ?? {}) as any,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      libraryItems: libraryRef.current as any,
    }),
    [],
  );

  const openPage = useCallback(
    async (workspaceId: string, pageId: string, base?: Meta) => {
      await flush();
      const data = await loadScene(pageId);
      const current = base ?? metaRef.current!;
      const next = { ...current, activeWorkspaceId: workspaceId, activePageId: pageId };
      commitMeta(next);
      // keep the active workspace expanded in the sidebar
      setExpanded((s) => (s.has(workspaceId) ? s : new Set(s).add(workspaceId)));
      sigRef.current = "";
      // a fresh canvas starts with the normal pen, not the highlighter
      hlRef.current = { ...hlRef.current, on: false };
      hlPrevStyleRef.current = null;
      setHighlighter(hlRef.current);
      setScene({ pageId, initial: buildInitial(data, next.theme) });
    },
    [buildInitial, commitMeta, flush],
  );

  // boot
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [m, lib] = await Promise.all([loadMeta(), loadLibrary()]);
      if (cancelled) return;
      libraryRef.current = lib;
      metaRef.current = m;
      setMeta(m);
      const ws = m.workspaces.find((w) => w.id === m.activeWorkspaceId) ?? m.workspaces[0];
      const page = ws.pages.find((p) => p.id === m.activePageId) ?? ws.pages[0];
      await openPage(ws.id, page.id, m);
    })();
    return () => {
      cancelled = true;
    };
  }, [openPage]);

  // save when tab is hidden / closed
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    const onUnload = () => void flush();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [flush]);

  // ---------- search reveal ----------

  const revealElement = useCallback((api: ExcalidrawImperativeAPI, elementId: string) => {
    const el = api.getSceneElements().find((e) => e.id === elementId);
    if (!el) return;
    api.setViewport({ target: el, fit: "scale-down", animation: true });
    api.selection.select([elementId]);
  }, []);

  const handleInitialize = useCallback(
    (api: ExcalidrawImperativeAPI) => {
      apiRef.current = api;
      const f = focusRef.current;
      if (f && f.pageId === metaRef.current?.activePageId) {
        focusRef.current = null;
        setTimeout(() => revealElement(api, f.elementId), 60);
      }
    },
    [revealElement],
  );

  // ---------- highlighter ----------

  const setHighlighterMode = useCallback((on: boolean, color = hlRef.current.color) => {
    const api = apiRef.current;
    if (!api) return;
    const state = api.getAppState();
    if (on) {
      if (!hlRef.current.on) {
        hlPrevStyleRef.current = pickStyle(state);
        hlKnownRef.current = new Set(api.getSceneElements().map((e) => e.id));
      }
      api.updateScene({
        appState: {
          currentItemStrokeColor: color,
          currentItemOpacity: HL_OPACITY,
          currentItemStrokeVariability: "constant",
        },
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      if (state.activeTool.type !== "freedraw") api.setActiveTool({ type: "freedraw" });
    } else if (hlRef.current.on) {
      if (hlPrevStyleRef.current) {
        api.updateScene({
          appState: hlPrevStyleRef.current,
          captureUpdate: CaptureUpdateAction.NEVER,
        });
      }
      hlPrevStyleRef.current = null;
    }
    hlRef.current = { on, color };
    setHighlighter(hlRef.current);
  }, []);

  const toggleHighlighter = useCallback(() => {
    const on = !hlRef.current.on;
    setHighlighterMode(on);
    if (!on) apiRef.current?.setActiveTool({ type: "selection" });
  }, [setHighlighterMode]);

  // "M" toggles the highlighter (Excalidraw doesn't use it)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "m" || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (isTypingTarget(e.target)) return;
      if (apiRef.current?.getAppState().editingTextElement) return;
      e.preventDefault();
      toggleHighlighter();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleHighlighter]);

  /** widens freshly finished highlighter strokes; returns true if the scene was updated */
  const processHighlights = useCallback((elements: Elements, appState: AppState) => {
    const api = apiRef.current;
    if (!api || !hlRef.current.on) return false;
    if (appState.activeTool.type !== "freedraw") {
      // user picked another tool -> leave highlighter mode
      setHighlighterMode(false);
      return false;
    }
    const known = hlKnownRef.current;
    const drawing = appState.newElement?.id;
    const done = elements.filter(
      (e) => e.type === "freedraw" && !e.isDeleted && !known.has(e.id) && e.id !== drawing,
    );
    if (!done.length) return false;
    const ids = new Set(done.map((e) => e.id));
    ids.forEach((id) => known.add(id));
    api.updateScene({
      elements: api.getSceneElements().map((e) =>
        ids.has(e.id)
          ? newElementWith(e, {
              strokeWidth: HL_STROKE_WIDTH,
              customData: { ...e.customData, vdrawHighlight: true },
            })
          : e,
      ),
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    return true;
  }, [setHighlighterMode]);

  const pageId = scene?.pageId;
  const handleChange = useCallback(
    (elements: Elements, appState: AppState, files: BinaryFiles) => {
      if (!pageId) return;
      openSidebarRef.current = appState.openSidebar;
      if (appState.penMode !== penRef.current) {
        penRef.current = appState.penMode;
        setPenMode(appState.penMode);
        localStorage.setItem(PEN_MODE_KEY, appState.penMode ? "1" : "0");
      }
      // the scene update re-triggers onChange with the widened strokes
      if (processHighlights(elements, appState)) return;

      const m = metaRef.current;
      if (m && appState.theme !== m.theme) commitMeta({ ...m, theme: appState.theme });

      const sig = [
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        getSceneVersion(elements as any),
        Object.keys(files).length,
        appState.scrollX,
        appState.scrollY,
        appState.zoom.value,
        appState.viewBackgroundColor,
        appState.gridModeEnabled,
        appState.currentItemStrokeColor,
        appState.currentItemBackgroundColor,
        appState.currentItemStrokeWidthKey,
        appState.currentItemFontFamily,
        appState.currentItemFontSize,
        appState.currentItemOpacity,
        appState.currentItemRoughness,
        appState.currentItemFillStyle,
        appState.currentItemStrokeStyle,
      ].join("|");
      if (sig === sigRef.current) return;
      sigRef.current = sig;

      // don't persist the highlighter colors as the page's default pen style
      const persisted =
        hlRef.current.on && hlPrevStyleRef.current
          ? { ...appState, ...hlPrevStyleRef.current }
          : appState;
      pendingRef.current = { pageId, elements, appState: persisted, files };
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => void flush(), SAVE_DELAY);
    },
    [pageId, commitMeta, flush, processHighlights],
  );

  // ---------- derived ----------

  const activeWs = meta?.workspaces.find((w) => w.id === meta.activeWorkspaceId);
  const activePage = activeWs?.pages.find((p) => p.id === meta?.activePageId);

  useEffect(() => {
    if (activeWs && activePage) document.title = `${activePage.name} · ${activeWs.name} — vdraw`;
  }, [activeWs, activePage]);

  // ---------- workspace / page actions ----------

  const updateWorkspace = useCallback(
    (id: string, fn: (w: Workspace) => Workspace) => {
      const m = metaRef.current!;
      commitMeta({ ...m, workspaces: m.workspaces.map((w) => (w.id === id ? fn(w) : w)) });
    },
    [commitMeta],
  );

  const actions = {
    openPage: (wsId: string, pId: string, focusElementId?: string) => {
      if (pId === metaRef.current?.activePageId) {
        if (focusElementId && apiRef.current) revealElement(apiRef.current, focusElementId);
        return;
      }
      focusRef.current = focusElementId ? { pageId: pId, elementId: focusElementId } : null;
      void openPage(wsId, pId);
    },

    flush,

    createWorkspace: () => {
      const m = metaRef.current!;
      const ws = newWorkspace(`Workspace ${m.workspaces.length + 1}`);
      const next = { ...m, workspaces: [...m.workspaces, ws] };
      void openPage(ws.id, ws.pages[0].id, next);
      return ws.id;
    },

    renameWorkspace: (id: string, name: string) =>
      updateWorkspace(id, (w) => ({ ...w, name: name.trim() || w.name })),

    deleteWorkspace: async (id: string) => {
      const m = metaRef.current!;
      const ws = m.workspaces.find((w) => w.id === id);
      if (!ws) return;
      const ok = await dialog.confirm({
        title: "Delete workspace?",
        message: (
          <>
            <b>{ws.name}</b> and its {ws.pages.length} page(s) will be permanently deleted from
            this browser. Export it first if you want to keep a copy.
          </>
        ),
        confirmLabel: "Delete workspace",
        danger: true,
      });
      if (!ok) return;
      if (ws.pages.some((p) => p.id === pendingRef.current?.pageId)) pendingRef.current = null;
      await Promise.all(ws.pages.map((p) => deleteScene(p.id)));
      let rest = m.workspaces.filter((w) => w.id !== id);
      if (!rest.length) rest = [newWorkspace("My Workspace")];
      const next = { ...m, workspaces: rest };
      if (m.activeWorkspaceId === id) {
        await openPage(rest[0].id, rest[0].pages[0].id, next);
      } else {
        commitMeta(next);
      }
      void gcPdfSources(metaRef.current!);
    },

    addPage: (wsId: string) => {
      const m = metaRef.current!;
      const ws = m.workspaces.find((w) => w.id === wsId)!;
      const page = newPage(`Page ${ws.pages.length + 1}`);
      const next = {
        ...m,
        workspaces: m.workspaces.map((w) =>
          w.id === wsId ? { ...w, pages: [...w.pages, page] } : w,
        ),
      };
      void openPage(wsId, page.id, next);
      return page.id;
    },

    renamePage: (wsId: string, pId: string, name: string) =>
      updateWorkspace(wsId, (w) => ({
        ...w,
        pages: w.pages.map((p) => (p.id === pId ? { ...p, name: name.trim() || p.name } : p)),
      })),

    duplicatePage: async (wsId: string, pId: string) => {
      await flush();
      const m = metaRef.current!;
      const ws = m.workspaces.find((w) => w.id === wsId)!;
      const src = ws.pages.find((p) => p.id === pId)!;
      const copy = newPage(`${src.name} copy`);
      const data = await loadScene(pId);
      if (data) await saveScene(copy.id, data);
      const idx = ws.pages.findIndex((p) => p.id === pId);
      const pages = [...ws.pages];
      pages.splice(idx + 1, 0, copy);
      const next = {
        ...m,
        workspaces: m.workspaces.map((w) => (w.id === wsId ? { ...w, pages } : w)),
      };
      await openPage(wsId, copy.id, next);
    },

    deletePage: async (wsId: string, pId: string) => {
      const m = metaRef.current!;
      const ws = m.workspaces.find((w) => w.id === wsId)!;
      const page = ws.pages.find((p) => p.id === pId)!;
      if (ws.pages.length <= 1) {
        await dialog.alert({
          title: "Can't delete this page",
          message: "A workspace needs at least one page. Add another page first.",
        });
        return;
      }
      const ok = await dialog.confirm({
        title: "Delete page?",
        message: (
          <>
            <b>{page.name}</b> and everything drawn on it will be permanently deleted.
          </>
        ),
        confirmLabel: "Delete page",
        danger: true,
      });
      if (!ok) return;
      if (pendingRef.current?.pageId === pId) pendingRef.current = null;
      await deleteScene(pId);
      const idx = ws.pages.findIndex((p) => p.id === pId);
      const pages = ws.pages.filter((p) => p.id !== pId);
      const next = {
        ...m,
        workspaces: m.workspaces.map((w) => (w.id === wsId ? { ...w, pages } : w)),
      };
      if (m.activePageId === pId) {
        const target = pages[Math.max(0, idx - 1)];
        await openPage(wsId, target.id, next);
      } else {
        commitMeta(next);
      }
      void gcPdfSources(metaRef.current!);
    },

    movePage: (wsId: string, fromId: string, toId: string) =>
      updateWorkspace(wsId, (w) => {
        const pages = [...w.pages];
        const from = pages.findIndex((p) => p.id === fromId);
        const to = pages.findIndex((p) => p.id === toId);
        if (from < 0 || to < 0 || from === to) return w;
        const [moved] = pages.splice(from, 1);
        pages.splice(to, 0, moved);
        return { ...w, pages };
      }),

    exportWorkspace: async (wsId?: string) => {
      await flush();
      const m = metaRef.current!;
      const ws = m.workspaces.find((w) => w.id === (wsId ?? m.activeWorkspaceId))!;
      const file: WorkspaceFile = {
        type: "vdraw-workspace",
        version: 1,
        exportedAt: new Date().toISOString(),
        workspace: await buildWorkspaceExport(ws),
      };
      downloadJSON(file, `${safeFilename(ws.name)}.vdraw`);
    },

    backupAll: async () => {
      await flush();
      const m = metaRef.current!;
      const file: BackupFile = {
        type: "vdraw-backup",
        version: 1,
        exportedAt: new Date().toISOString(),
        workspaces: await Promise.all(m.workspaces.map(buildWorkspaceExport)),
      };
      downloadJSON(file, `vdraw-backup-${new Date().toISOString().slice(0, 10)}.vdraw`);
    },

    /** PDF -> new page with every PDF page as a locked image */
    importPdf: async (given?: File) => {
      const file = given ?? (await pickFile(".pdf,application/pdf"));
      if (!file) return;
      const api = apiRef.current;
      try {
        const total = await getPdfPageCount(file);
        if (
          total > 80 &&
          !(await dialog.confirm({
            title: "Large PDF",
            message: `This PDF has ${total} pages. Importing may take a while and use a lot of browser storage.`,
            confirmLabel: "Import anyway",
          }))
        )
          return;
        await flush();
        const data = await pdfToScene(file, (done, n) =>
          api?.setToast({ message: `Importing PDF… ${done}/${n}`, duration: 60_000 }),
        );
        const m = metaRef.current!;
        const page = newPage(file.name.replace(/\.pdf$/i, "") || "PDF");
        await saveScene(page.id, data);
        const next = {
          ...m,
          workspaces: m.workspaces.map((w) =>
            w.id === m.activeWorkspaceId ? { ...w, pages: [...w.pages, page] } : w,
          ),
        };
        await openPage(m.activeWorkspaceId, page.id, next);
        setTimeout(
          () => apiRef.current?.setToast({ message: `PDF imported: ${total} page(s)`, duration: 2500 }),
          300,
        );
      } catch (err) {
        console.error(err);
        api?.setToast(null);
        await dialog.alert({
          title: "Couldn't open PDF",
          message: "The file may be damaged or password protected.",
        });
      }
    },

    toggleStylus: () => {
      const api = apiRef.current;
      if (!api) return;
      const next = !penRef.current;
      api.updateScene({ appState: { penMode: next }, captureUpdate: CaptureUpdateAction.NEVER });
      api.setToast({
        message: next
          ? "Stylus mode on: only the pen draws, use fingers to pan & zoom"
          : "Stylus mode off: fingers draw too",
        duration: 3000,
      });
    },

    install: async () => {
      const result = await install();
      if (result === "ios") {
        await dialog.alert({
          title: "Install vdraw",
          message: (
            <>
              In Safari, tap the <b>Share</b> button, then choose <b>Add to Home Screen</b>.
            </>
          ),
        });
      } else if (result === "mac-safari") {
        await dialog.alert({
          title: "Install vdraw",
          message: (
            <>
              In Safari, open the <b>File</b> menu (or the <b>Share</b> button) and choose{" "}
              <b>Add to Dock</b>.
            </>
          ),
        });
      }
    },

    /** current page (incl. PDF annotations) -> .pdf download */
    savePdf: async () => {
      const api = apiRef.current;
      if (!api) return;
      const elements = api.getSceneElements();
      if (!elements.length) {
        await dialog.alert({
          title: "Nothing to save",
          message: "This page is empty. Draw something or import a PDF first.",
        });
        return;
      }
      try {
        const bytes = await sceneToPdf(elements, api.getFiles(), (done, n) =>
          api.setToast({ message: `Saving PDF… ${done}/${n}`, duration: 60_000 }),
        );
        const m = metaRef.current!;
        const ws = m.workspaces.find((w) => w.id === m.activeWorkspaceId);
        const page = ws?.pages.find((p) => p.id === m.activePageId);
        const blob = new Blob([bytes as BlobPart], { type: "application/pdf" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${safeFilename(page?.name ?? "vdraw")}.pdf`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        api.setToast({ message: "PDF saved", duration: 2000 });
      } catch (err) {
        console.error(err);
        api.setToast(null);
        await dialog.alert({ title: "Couldn't save PDF", message: "Please try again." });
      }
    },

    /** Open: .pdf / .vdraw / .excalidraw / Excalidraw PNG & SVG */
    openFile: async (given?: File) => {
      const file =
        given ?? (await pickFile(".pdf,.vdraw,.excalidraw,.json,.png,.svg,application/pdf"));
      if (!file) return;
      if (isPdf(file)) return actions.importPdf(file);
      if (/\.vdraw$/i.test(file.name)) return actions.importFile(file);

      const api = apiRef.current;
      if (!api) return;
      try {
        const hasContent = api.getSceneElements().length > 0;
        const data = await loadFromBlob(file, api.getAppState(), api.getSceneElements());
        if (
          hasContent &&
          !(await dialog.confirm({
            title: "Replace page content?",
            message: (
              <>
                Opening <b>{file.name}</b> will replace everything on this page. Tip: use
                Import workspace to add it as a new page instead.
              </>
            ),
            confirmLabel: "Replace",
            danger: true,
          }))
        )
          return;
        api.addFiles(Object.values(data.files ?? {}));
        api.updateScene({
          elements: data.elements,
          appState: {
            viewBackgroundColor: data.appState.viewBackgroundColor,
          },
          captureUpdate: CaptureUpdateAction.IMMEDIATELY,
        });
        api.setViewport({ target: data.elements.filter((e) => !e.isDeleted), fit: "scale-down" });
      } catch {
        await dialog.alert({
          title: "Unsupported file",
          message: "Open a PDF, a .vdraw file, or a drawing exported with an embedded scene.",
        });
      }
    },

    importFile: async (given?: File) => {
      const file = given ?? (await pickFile(".vdraw,.json,.excalidraw,.pdf,application/json,application/pdf"));
      if (!file) return;
      if (isPdf(file)) return actions.importPdf(file);
      let data: { type?: string } & Record<string, unknown>;
      try {
        data = JSON.parse(await file.text());
      } catch {
        await dialog.alert({
          title: "Invalid file",
          message: "This file is not a valid vdraw file.",
        });
        return;
      }
      await flush();
      const m = metaRef.current!;

      if (data.type === "vdraw-workspace" || data.type === "vdraw-backup") {
        const payloads =
          data.type === "vdraw-workspace"
            ? [(data as unknown as WorkspaceFile).workspace]
            : (data as unknown as BackupFile).workspaces;
        const created = await materializeWorkspaces(payloads ?? []);
        if (!created.length) return;
        const taken = new Set(m.workspaces.map((w) => w.name));
        for (const w of created) {
          if (taken.has(w.name)) w.name = `${w.name} (imported)`;
          taken.add(w.name);
        }
        const next = { ...m, workspaces: [...m.workspaces, ...created] };
        await openPage(created[0].id, created[0].pages[0].id, next);
        return;
      }

      if (data.type === "excalidraw" && Array.isArray(data.elements)) {
        // a single .excalidraw scene -> new page in the active workspace
        const page = newPage(file.name.replace(/\.(excalidraw|json)$/i, "") || "Imported");
        await saveScene(page.id, data as unknown as SceneData);
        const next = {
          ...m,
          workspaces: m.workspaces.map((w) =>
            w.id === m.activeWorkspaceId ? { ...w, pages: [...w.pages, page] } : w,
          ),
        };
        await openPage(m.activeWorkspaceId, page.id, next);
        return;
      }

      await dialog.alert({
        title: "Unrecognized file",
        message: "Expected a PDF or a .vdraw workspace / backup file.",
      });
    },
  };

  const actionsRef = useRef(actions);
  useEffect(() => {
    actionsRef.current = actions;
  });

  // Cmd/Ctrl+O -> our Open (supports PDF); dropping a PDF on the canvas imports it
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        e.stopPropagation();
        void actionsRef.current.openFile();
      }
    };
    const onDrop = (e: DragEvent) => {
      const file = e.dataTransfer?.files?.[0];
      if (!file || !(isPdf(file) || /\.vdraw$/i.test(file.name))) return;
      e.preventDefault();
      e.stopPropagation();
      void actionsRef.current.importFile(file);
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("drop", onDrop, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("drop", onDrop, true);
    };
  }, []);

  // ---------- render ----------

  if (!meta || !scene || !activeWs) {
    return <Splash />;
  }

  return (
    <div className="vdraw-root">
      {dialogElement}
      <Excalidraw
        key={scene.pageId}
        initialData={scene.initial}
        onInitialize={handleInitialize}
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        onChange={handleChange as any}
        onLibraryChange={(items) => void saveLibrary((libraryRef.current = items))}
        handleKeyboardGlobally
        name={`${activeWs.name} - ${activePage?.name ?? ""}`}
        renderTopLeftUI={() => (
          <div className="vdraw-hl">
            <button
              type="button"
              className={`vdraw-hl-btn${highlighter.on ? " is-active" : ""}`}
              title="Highlighter — M"
              aria-pressed={highlighter.on}
              onClick={toggleHighlighter}
            >
              <HighlighterIcon width={18} height={18} />
            </button>
            {highlighter.on &&
              HL_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`vdraw-hl-swatch${c === highlighter.color ? " is-active" : ""}`}
                  style={{ background: c }}
                  title="Highlighter color"
                  onClick={() => setHighlighterMode(true, c)}
                />
              ))}
            <button
              type="button"
              className={`vdraw-hl-btn${penMode ? " is-active" : ""}`}
              title={
                penMode
                  ? "Stylus mode on — only the pen draws, fingers pan & zoom"
                  : "Stylus mode — only a pen/stylus draws (for tablets, iPad, drawing tablets)"
              }
              aria-pressed={penMode}
              onClick={actions.toggleStylus}
            >
              <StylusIcon width={18} height={18} />
            </button>
          </div>
        )}
        renderTopRightUI={(isMobile) => (
          <div className="vdraw-top-right">
            {canInstall && (
              <button
                type="button"
                className="vdraw-install-btn"
                title="Install vdraw as an app"
                onClick={() => void actions.install()}
              >
                <InstallIcon width={18} height={18} />
                {!isMobile && <span>Install</span>}
              </button>
            )}
            <Sidebar.Trigger
              name={SIDEBAR}
              icon={<PagesIcon width={18} height={18} />}
              title="Workspaces & pages"
              className="vdraw-pages-trigger"
            >
              <span className="vdraw-trigger-label">{activeWs.name}</span>
            </Sidebar.Trigger>
          </div>
        )}
      >
        <MainMenu>
          <MainMenu.Item
            icon={<FileIcon />}
            shortcut="Cmd+O"
            onSelect={() => void actions.openFile()}
          >
            Open…
          </MainMenu.Item>
          <MainMenu.Item icon={<FileIcon />} onSelect={() => void actions.importPdf()}>
            Import PDF…
          </MainMenu.Item>
          <MainMenu.Item icon={<DownloadIcon />} onSelect={() => void actions.savePdf()}>
            Save as PDF…
          </MainMenu.Item>
          <MainMenu.DefaultItems.SaveAsImage />
          <MainMenu.DefaultItems.SearchMenu />
          <MainMenu.Separator />
          <MainMenu.Item
            icon={<DownloadIcon />}
            onSelect={() => void actions.exportWorkspace()}
          >
            Export workspace…
          </MainMenu.Item>
          <MainMenu.Item
            icon={<UploadIcon />}
            onSelect={() => void actions.importFile()}
          >
            Import workspace…
          </MainMenu.Item>
          <MainMenu.Item
            icon={<ArchiveIcon />}
            onSelect={() => void actions.backupAll()}
          >
            Backup all workspaces
          </MainMenu.Item>
          <MainMenu.Separator />
          <MainMenu.DefaultItems.Help />
          <MainMenu.DefaultItems.ClearCanvas />
          {canInstall && (
            <MainMenu.Item icon={<InstallIcon />} onSelect={() => void actions.install()}>
              Install app
            </MainMenu.Item>
          )}
          <MainMenu.Separator />
          <MainMenu.ItemLink icon={<HeartIcon />} href={SUPPORT_URL} rel="noopener">
            Support vdraw on Saweria
          </MainMenu.ItemLink>
          <MainMenu.ItemLink icon={<LinkedInIcon />} href={AUTHOR_URL} rel="noopener">
            Made by {AUTHOR_NAME}
          </MainMenu.ItemLink>
          <MainMenu.Separator />
          <MainMenu.DefaultItems.ToggleTheme allowSystemTheme={false} />
          <MainMenu.DefaultItems.ChangeCanvasBackground />
        </MainMenu>

        <WelcomeScreen>
          <WelcomeScreen.Hints.MenuHint />
          <WelcomeScreen.Hints.ToolbarHint />
          <WelcomeScreen.Hints.HelpHint />
          <WelcomeScreen.Center>
            <WelcomeScreen.Center.Logo>
              <span className="vdraw-logo">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo.svg" alt="" width={52} height={52} />
                vdraw
              </span>
            </WelcomeScreen.Center.Logo>
            <WelcomeScreen.Center.Heading>
              Your drawings are saved locally in your browser.
              <br />
              Use Export workspace to keep a copy.
            </WelcomeScreen.Center.Heading>
            <WelcomeScreen.Center.Menu>
              <WelcomeScreen.Center.MenuItem
                icon={<FileIcon />}
                shortcut="Cmd+O"
                onSelect={() => void actions.openFile()}
              >
                Open PDF or file
              </WelcomeScreen.Center.MenuItem>
              <WelcomeScreen.Center.MenuItem
                icon={<UploadIcon />}
                onSelect={() => void actions.importFile()}
              >
                Import workspace
              </WelcomeScreen.Center.MenuItem>
              <WelcomeScreen.Center.MenuItemHelp />
            </WelcomeScreen.Center.Menu>
            <div className="vdraw-credit">
              Made with <HeartIcon width={13} height={13} /> by{" "}
              <a href={AUTHOR_URL} target="_blank" rel="noopener">
                {AUTHOR_NAME}
              </a>
              <span aria-hidden> · </span>
              <a href={SUPPORT_URL} target="_blank" rel="noopener">
                Support on Saweria
              </a>
            </div>
          </WelcomeScreen.Center>
        </WelcomeScreen>

        <Sidebar name={SIDEBAR} docked={docked} onDock={setDocked} className="vdraw-sidebar">
          <Sidebar.Header>
            <div className="vdraw-sidebar-title">Workspaces</div>
          </Sidebar.Header>
          <PagesPanel
            meta={meta}
            actions={actions}
            ui={{ expanded, setExpanded, editing, setEditing, query, setQuery }}
          />
        </Sidebar>

        <Footer>
          <div className="vdraw-tabs">
            <div className="vdraw-tabs-scroll">
              {activeWs.pages.map((p) => (
                <button
                  key={p.id}
                  className={`vdraw-tab${p.id === meta.activePageId ? " is-active" : ""}`}
                  onClick={() => actions.openPage(activeWs.id, p.id)}
                  title={p.name}
                >
                  {p.name}
                </button>
              ))}
            </div>
            <button
              className="vdraw-tab vdraw-tab-add"
              title="New page"
              onClick={() => actions.addPage(activeWs.id)}
            >
              <PlusIcon />
            </button>
          </div>
        </Footer>
      </Excalidraw>
    </div>
  );
}

export type EditorActions = {
  openPage: (wsId: string, pId: string, focusElementId?: string) => void;
  flush: () => Promise<void>;
  createWorkspace: () => string;
  renameWorkspace: (id: string, name: string) => void;
  deleteWorkspace: (id: string) => Promise<void>;
  addPage: (wsId: string) => string;
  renamePage: (wsId: string, pId: string, name: string) => void;
  duplicatePage: (wsId: string, pId: string) => Promise<void>;
  deletePage: (wsId: string, pId: string) => Promise<void>;
  movePage: (wsId: string, fromId: string, toId: string) => void;
  exportWorkspace: (wsId?: string) => Promise<void>;
  backupAll: () => Promise<void>;
  importFile: (file?: File) => Promise<void>;
  importPdf: (file?: File) => Promise<void>;
  openFile: (file?: File) => Promise<void>;
  savePdf: () => Promise<void>;
  toggleStylus: () => void;
  install: () => Promise<void>;
};
