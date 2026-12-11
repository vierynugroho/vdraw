import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "./globals.css";

export const metadata: Metadata = {
  title: "vdraw",
  description: "Free whiteboard with workspaces and pages, saved in your browser.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        {/* serve Excalidraw fonts from /fonts (copied from node_modules) instead of a CDN */}
        <Script id="excalidraw-assets" strategy="beforeInteractive">
          {`window.EXCALIDRAW_ASSET_PATH = "/";`}
        </Script>
        {children}
      </body>
    </html>
  );
}
