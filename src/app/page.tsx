import EditorLoader from "@/components/EditorLoader";
import { AUTHOR_NAME, AUTHOR_URL, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: SITE_NAME,
  url: `${SITE_URL}/`,
  description: SITE_DESCRIPTION,
  applicationCategory: "DesignApplication",
  operatingSystem: "Any (web browser)",
  browserRequirements: "Requires JavaScript and a modern browser",
  isAccessibleForFree: true,
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  image: `${SITE_URL}/opengraph-image.png`,
  author: { "@type": "Person", name: AUTHOR_NAME, url: AUTHOR_URL },
  featureList: [
    "Hand-drawn style whiteboard",
    "Workspaces with multiple pages",
    "Open, highlight and annotate PDFs",
    "Save annotated pages as PDF",
    "Search across all pages",
    "Export and import workspaces",
    "Works offline, no sign-up",
    "Stylus mode for tablets",
    "Installable as an app",
  ],
};

export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      {/* Server-rendered description of the app for search engines and screen readers.
          The canvas itself is client-only, so without this the HTML would be empty. */}
      <main className="sr-only">
        <h1>vdraw — free online whiteboard with workspaces, pages &amp; PDF annotation</h1>
        <p>{SITE_DESCRIPTION}</p>
        <h2>Features</h2>
        <ul>
          {jsonLd.featureList.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        <p>
          Made by <a href={AUTHOR_URL}>{AUTHOR_NAME}</a>.
        </p>
      </main>
      <noscript>
        <div className="vdraw-noscript">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="" width={56} height={56} />
          <h1>vdraw</h1>
          <p>{SITE_DESCRIPTION}</p>
          <p>
            <b>Please enable JavaScript to use the whiteboard.</b>
          </p>
        </div>
      </noscript>
      <EditorLoader />
    </>
  );
}
