// Copies runtime assets into /public so the app works offline:
// - Excalidraw fonts  -> public/fonts
// - PDF.js worker     -> public/pdf.worker.min.mjs
import { copyFileSync, cpSync, existsSync } from "node:fs";

const fonts = "node_modules/@excalidraw/excalidraw/dist/prod/fonts";
if (existsSync(fonts)) cpSync(fonts, "public/fonts", { recursive: true });

const worker = "node_modules/pdfjs-dist/build/pdf.worker.min.mjs";
if (existsSync(worker)) copyFileSync(worker, "public/pdf.worker.min.mjs");

console.log("vdraw: copied fonts and pdf worker to public/");
