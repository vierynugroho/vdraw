"use client";

import dynamic from "next/dynamic";
import Splash from "./Splash";

// Excalidraw touches window/document, so it must only render on the client.
const Editor = dynamic(() => import("./Editor"), {
  ssr: false,
  loading: () => <Splash />,
});

export default function EditorLoader() {
  return <Editor />;
}
