"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Excalidraw,
  Footer,
  MainMenu,
  Sidebar,
  WelcomeScreen,
  getSceneVersion,
  serializeAsJSON,
} from "@excalidraw/excalidraw";
import type {
  AppState,
  BinaryFiles,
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
import { ArchiveIcon, DownloadIcon, PagesIcon, PlusIcon, UploadIcon } from "./icons";
import { PagesPanel } from "./PagesPanel";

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
const SAVE_DELAY = 300;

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

  const libraryRef = useRef<readonly unknown[]>([]);
  const openSidebarRef = useRef<AppState["openSidebar"]>(null);
  const pendingRef = useRef<Pending | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sigRef = useRef("");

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

  const pageId = scene?.pageId;
  const handleChange = useCallback(
    (elements: Elements, appState: AppState, files: BinaryFiles) => {
      if (!pageId) return;
      openSidebarRef.current = appState.openSidebar;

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

      pendingRef.current = { pageId, elements, appState, files };
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => void flush(), SAVE_DELAY);
    },
    [pageId, commitMeta, flush],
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
    openPage: (wsId: string, pId: string) => {
      if (pId !== metaRef.current?.activePageId) void openPage(wsId, pId);
    },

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
      if (!confirm(`Delete workspace "${ws.name}" and its ${ws.pages.length} page(s)?`)) return;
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
        alert("A workspace needs at least one page.");
        return;
      }
      if (!confirm(`Delete page "${page.name}"?`)) return;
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

    importFile: async () => {
      const file = await pickFile(".vdraw,.json,.excalidraw,application/json");
      if (!file) return;
      let data: { type?: string } & Record<string, unknown>;
      try {
        data = JSON.parse(await file.text());
      } catch {
        alert("This file is not a valid vdraw / excalidraw file.");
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

      alert("Unrecognized file. Expected a .vdraw workspace/backup or an .excalidraw scene.");
    },
  };

  // ---------- render ----------

  if (!meta || !scene || !activeWs) {
    return <div className="vdraw-loading">Loading…</div>;
  }

  return (
    <div className="vdraw-root">
      <Excalidraw
        key={scene.pageId}
        initialData={scene.initial}
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        onChange={handleChange as any}
        onLibraryChange={(items) => void saveLibrary((libraryRef.current = items))}
        handleKeyboardGlobally
        name={`${activeWs.name} - ${activePage?.name ?? ""}`}
        renderTopRightUI={() => (
          <Sidebar.Trigger
            name={SIDEBAR}
            icon={<PagesIcon width={18} height={18} />}
            title="Workspaces & pages"
            className="vdraw-pages-trigger"
          >
            <span className="vdraw-trigger-label">{activeWs.name}</span>
          </Sidebar.Trigger>
        )}
      >
        <MainMenu>
          <MainMenu.DefaultItems.LoadScene />
          <MainMenu.DefaultItems.SaveToActiveFile />
          <MainMenu.DefaultItems.Export />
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
              <span className="vdraw-logo">vdraw</span>
            </WelcomeScreen.Center.Logo>
            <WelcomeScreen.Center.Heading>
              Your drawings are saved locally in your browser.
              <br />
              Use Export workspace to keep a copy.
            </WelcomeScreen.Center.Heading>
            <WelcomeScreen.Center.Menu>
              <WelcomeScreen.Center.MenuItemLoadScene />
              <WelcomeScreen.Center.MenuItem
                icon={<UploadIcon />}
                onSelect={() => void actions.importFile()}
              >
                Import workspace
              </WelcomeScreen.Center.MenuItem>
              <WelcomeScreen.Center.MenuItemHelp />
            </WelcomeScreen.Center.Menu>
          </WelcomeScreen.Center>
        </WelcomeScreen>

        <Sidebar name={SIDEBAR} docked={docked} onDock={setDocked} className="vdraw-sidebar">
          <Sidebar.Header>
            <div className="vdraw-sidebar-title">Workspaces</div>
          </Sidebar.Header>
          <PagesPanel
            meta={meta}
            actions={actions}
            ui={{ expanded, setExpanded, editing, setEditing }}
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
  openPage: (wsId: string, pId: string) => void;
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
  importFile: () => Promise<void>;
};
