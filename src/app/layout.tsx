import type { Metadata, Viewport } from "next";
import Script from "next/script";
import ServiceWorker from "@/components/ServiceWorker";
import { INSTALL_CAPTURE_SCRIPT } from "@/components/useInstallPrompt";
import {
  AUTHOR_NAME,
  AUTHOR_URL,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_TITLE,
  SITE_URL,
} from "@/lib/site";
import "./globals.css";

// favicon.ico, icon.svg, apple-icon.png, opengraph-image.png and twitter-image.png
// in this folder are picked up automatically by Next.js.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: SITE_TITLE,
    template: `%s — ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: [
    "whiteboard",
    "online whiteboard",
    "free whiteboard",
    "hand-drawn diagrams",
    "sketch",
    "annotate PDF",
    "highlight PDF",
    "PDF annotation",
    "drawing app",
    "papan tulis online",
    "coret PDF",
  ],
  authors: [{ name: AUTHOR_NAME, url: AUTHOR_URL }],
  creator: AUTHOR_NAME,
  category: "design",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "/",
    siteName: SITE_NAME,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large" },
  },
  appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // the canvas handles pinch-zoom itself
  maximumScale: 1,
  userScalable: false,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#121212" },
  ],
  colorScheme: "light dark",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        {/* plain inline script (runs before any bundle): catch the browser's install
            prompt even if it fires before the app has loaded */}
        <script dangerouslySetInnerHTML={{ __html: INSTALL_CAPTURE_SCRIPT }} />
      </head>
      <body>
        {/* serve Excalidraw fonts from /fonts (copied from node_modules) instead of a CDN */}
        <Script id="excalidraw-assets" strategy="beforeInteractive">
          {`window.EXCALIDRAW_ASSET_PATH = "/";`}
        </Script>
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
