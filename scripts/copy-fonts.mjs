// Copies Excalidraw's font files into /public/fonts so the app works offline.
import { cpSync, existsSync } from "node:fs";

const src = "node_modules/@excalidraw/excalidraw/dist/prod/fonts";
if (existsSync(src)) {
  cpSync(src, "public/fonts", { recursive: true });
  console.log("vdraw: copied Excalidraw fonts to public/fonts");
}
