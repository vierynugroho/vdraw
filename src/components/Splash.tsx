/** Shown while the editor bundle and saved data load. */
export default function Splash() {
  return (
    <div className="vdraw-loading" role="status" aria-label="Loading vdraw">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.svg" alt="" width={56} height={56} className="vdraw-loading-logo" />
    </div>
  );
}
