"use client";

import dynamic from "next/dynamic";

// Excalidraw touches window/document, so it must only render on the client.
const Editor = dynamic(() => import("./Editor"), {
  ssr: false,
  loading: () => <div className="vdraw-loading">Loading…</div>,
});

export default function EditorLoader() {
  return <Editor />;
}
