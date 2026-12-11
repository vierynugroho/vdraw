"use client";

import { useEffect, useRef, useState } from "react";
import { type Meta, type SearchHit, searchAll } from "@/lib/store";
import { AUTHOR_NAME, AUTHOR_URL, SUPPORT_URL } from "@/lib/site";
import type { EditorActions } from "./Editor";
import {
  ArchiveIcon,
  ChevronIcon,
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  EditIcon,
  FolderIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
  UploadIcon,
} from "./icons";

function InlineEdit({
  value,
  onDone,
}: {
  value: string;
  onDone: (v: string | null) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = (v: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(v);
  };
  return (
    <input
      ref={ref}
      className="vdraw-input"
      defaultValue={value}
      onClick={(e) => e.stopPropagation()}
      onBlur={(e) => finish(e.currentTarget.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(e.currentTarget.value);
        if (e.key === "Escape") finish(null);
      }}
    />
  );
}

function Highlight({ text, query }: { text: string; query: string }) {
  const i = text.toLowerCase().indexOf(query.trim().toLowerCase());
  if (i < 0 || !query.trim()) return <>{text}</>;
  const n = query.trim().length;
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + n)}</mark>
      {text.slice(i + n)}
    </>
  );
}

function SearchResults({
  meta,
  query,
  actions,
}: {
  meta: Meta;
  query: string;
  actions: EditorActions;
}) {
  const [hits, setHits] = useState<SearchHit[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(async () => {
      await actions.flush(); // include unsaved edits of the current page
      const r = await searchAll(meta, query);
      if (!cancelled) setHits(r);
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
    // re-run when the query or the workspace structure changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, meta.workspaces]);

  if (!hits) return <div className="vdraw-search-empty">Searching…</div>;
  if (!hits.length) return <div className="vdraw-search-empty">No results for “{query}”</div>;

  return (
    <div className="vdraw-search-results">
      <div className="vdraw-search-count">
        {hits.length}
        {hits.length >= 100 ? "+" : ""} result{hits.length === 1 ? "" : "s"}
      </div>
      {hits.map((h, i) => (
        <button
          key={`${h.pageId}-${h.elementId ?? "page"}-${i}`}
          type="button"
          className={`vdraw-search-hit${h.pageId === meta.activePageId ? " is-current" : ""}`}
          onClick={() => actions.openPage(h.workspaceId, h.pageId, h.elementId)}
        >
          <span className="vdraw-search-snippet">
            <Highlight text={h.snippet} query={query} />
          </span>
          <span className="vdraw-search-path">
            {h.kind === "frame" ? "Frame · " : h.kind === "page" ? "Page · " : h.kind === "pdf" ? "PDF · " : ""}
            {h.workspaceName} / {h.pageName}
          </span>
        </button>
      ))}
    </div>
  );
}

function IconBtn({
  title,
  onClick,
  children,
  danger,
}: {
  title: string;
  onClick: () => void;
  children: React.ReactNode;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      className={`vdraw-icon-btn${danger ? " is-danger" : ""}`}
      title={title}
      aria-label={title}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {children}
    </button>
  );
}

export interface PanelUIState {
  expanded: Set<string>;
  setExpanded: React.Dispatch<React.SetStateAction<Set<string>>>;
  editing: string | null;
  setEditing: (id: string | null) => void;
  query: string;
  setQuery: (q: string) => void;
}

export function PagesPanel({
  meta,
  actions,
  ui,
}: {
  meta: Meta;
  actions: EditorActions;
  ui: PanelUIState;
}) {
  const { expanded, setExpanded, editing, setEditing } = ui;
  const [dragId, setDragId] = useState<string | null>(null);
  const { query, setQuery } = ui;

  const toggle = (id: string) =>
    setExpanded((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="vdraw-panel">
      <div className="vdraw-panel-actions">
        <button type="button" className="vdraw-btn is-primary" onClick={() => setEditing(actions.createWorkspace())}>
          <PlusIcon /> New workspace
        </button>
        <button type="button" className="vdraw-btn" title="Import .vdraw / .excalidraw" onClick={() => void actions.importFile()}>
          <UploadIcon /> Import
        </button>
      </div>

      <div className="vdraw-search">
        <SearchIcon className="vdraw-search-icon" />
        <input
          className="vdraw-search-input"
          placeholder="Search all pages…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") setQuery("");
          }}
        />
        {query && (
          <button type="button" className="vdraw-icon-btn" title="Clear" onClick={() => setQuery("")}>
            <CloseIcon />
          </button>
        )}
      </div>

      {query.trim() ? (
        <SearchResults meta={meta} query={query} actions={actions} />
      ) : (
      <div className="vdraw-tree">
        {meta.workspaces.map((ws) => {
          const isOpen = expanded.has(ws.id);
          const isActiveWs = ws.id === meta.activeWorkspaceId;
          return (
            <div key={ws.id} className={`vdraw-ws${isActiveWs ? " is-active" : ""}`}>
              <div
                className="vdraw-row vdraw-ws-row"
                onClick={() => toggle(ws.id)}
                onDoubleClick={() => setEditing(ws.id)}
              >
                <ChevronIcon className={`vdraw-chevron${isOpen ? " is-open" : ""}`} />
                <FolderIcon className="vdraw-row-icon" />
                {editing === ws.id ? (
                  <InlineEdit
                    value={ws.name}
                    onDone={(v) => {
                      if (v !== null) actions.renameWorkspace(ws.id, v);
                      setEditing(null);
                    }}
                  />
                ) : (
                  <span className="vdraw-row-label">{ws.name}</span>
                )}
                <span className="vdraw-row-count">{ws.pages.length}</span>
                <span className="vdraw-row-tools">
                  <IconBtn title="Add page" onClick={() => setEditing(actions.addPage(ws.id))}>
                    <PlusIcon />
                  </IconBtn>
                  <IconBtn title="Rename workspace" onClick={() => setEditing(ws.id)}>
                    <EditIcon />
                  </IconBtn>
                  <IconBtn title="Export workspace (.vdraw)" onClick={() => void actions.exportWorkspace(ws.id)}>
                    <DownloadIcon />
                  </IconBtn>
                  <IconBtn title="Delete workspace" danger onClick={() => void actions.deleteWorkspace(ws.id)}>
                    <TrashIcon />
                  </IconBtn>
                </span>
              </div>

              {isOpen && (
                <div className="vdraw-pages">
                  {ws.pages.map((p) => {
                    const isActive = p.id === meta.activePageId;
                    return (
                      <div
                        key={p.id}
                        className={`vdraw-row vdraw-page-row${isActive ? " is-active" : ""}${
                          dragId === p.id ? " is-dragging" : ""
                        }`}
                        draggable={editing !== p.id}
                        onDragStart={(e) => {
                          setDragId(p.id);
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        onDragOver={(e) => {
                          if (dragId && ws.pages.some((x) => x.id === dragId)) e.preventDefault();
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (dragId) actions.movePage(ws.id, dragId, p.id);
                          setDragId(null);
                        }}
                        onDragEnd={() => setDragId(null)}
                        onClick={() => actions.openPage(ws.id, p.id)}
                        onDoubleClick={() => setEditing(p.id)}
                      >
                        {editing === p.id ? (
                          <InlineEdit
                            value={p.name}
                            onDone={(v) => {
                              if (v !== null) actions.renamePage(ws.id, p.id, v);
                              setEditing(null);
                            }}
                          />
                        ) : (
                          <span className="vdraw-row-label">{p.name}</span>
                        )}
                        <span className="vdraw-row-tools">
                          <IconBtn title="Rename page" onClick={() => setEditing(p.id)}>
                            <EditIcon />
                          </IconBtn>
                          <IconBtn title="Duplicate page" onClick={() => void actions.duplicatePage(ws.id, p.id)}>
                            <CopyIcon />
                          </IconBtn>
                          <IconBtn title="Delete page" danger onClick={() => void actions.deletePage(ws.id, p.id)}>
                            <TrashIcon />
                          </IconBtn>
                        </span>
                      </div>
                    );
                  })}
                  <button type="button" className="vdraw-add-page" onClick={() => setEditing(actions.addPage(ws.id))}>
                    <PlusIcon /> Add page
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      )}

      <div className="vdraw-panel-footer">
        <button type="button" className="vdraw-btn" onClick={() => void actions.backupAll()}>
          <ArchiveIcon /> Backup all workspaces
        </button>
        <p className="vdraw-hint">
          Saved automatically in this browser. Export a workspace (.vdraw) to move it to another
          device, then Import it there. Double-click a name to rename, drag pages to reorder.
        </p>
        <p className="vdraw-hint vdraw-panel-credit">
          Made by{" "}
          <a href={AUTHOR_URL} target="_blank" rel="noopener">
            {AUTHOR_NAME}
          </a>{" "}
          ·{" "}
          <a href={SUPPORT_URL} target="_blank" rel="noopener">
            Support on Saweria
          </a>
        </p>
      </div>
    </div>
  );
}
