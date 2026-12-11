/** Public site info used for SEO metadata, sitemap, robots and structured data. */
export const SITE_NAME = "vdraw";
export const SITE_TITLE = "vdraw — Free online whiteboard with workspaces, pages & PDF annotation";
export const SITE_DESCRIPTION =
  "Free hand-drawn style online whiteboard. Organize drawings into workspaces and pages, highlight and annotate PDFs, then save them as PDF. No sign-up, works offline, your data stays in your browser.";

/**
 * Canonical origin. Set NEXT_PUBLIC_SITE_URL for a custom domain; on Vercel the
 * production domain is picked up automatically.
 */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000")
).replace(/\/+$/, "");

export const THEME_COLOR = "#6965db";

export const AUTHOR_NAME = "Viery Nugroho";
export const AUTHOR_URL = "https://www.linkedin.com/in/viery-nugroho/";
export const SUPPORT_URL = "https://saweria.co/VieryNugroho";
