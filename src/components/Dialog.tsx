"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

export interface DialogOptions {
  title: string;
  message?: React.ReactNode;
  /** label of the main button (default "OK") */
  confirmLabel?: string;
  /** label of the secondary button (confirm dialogs only, default "Cancel") */
  cancelLabel?: string;
  /** red main button, for destructive actions */
  danger?: boolean;
}

interface OpenDialog extends DialogOptions {
  kind: "alert" | "confirm";
  resolve: (ok: boolean) => void;
}

export interface DialogApi {
  confirm: (o: DialogOptions) => Promise<boolean>;
  alert: (o: DialogOptions) => Promise<void>;
}

/**
 * Promise-based replacement for window.alert / window.confirm.
 * Render `element` once; call `api.confirm(...)` / `api.alert(...)` anywhere.
 */
export function useDialog(theme: "light" | "dark") {
  const [queue, setQueue] = useState<OpenDialog[]>([]);

  const open = useCallback(
    (kind: OpenDialog["kind"], o: DialogOptions) =>
      new Promise<boolean>((resolve) => setQueue((q) => [...q, { ...o, kind, resolve }])),
    [],
  );

  const dialog = useMemo<DialogApi>(
    () => ({
      confirm: (o) => open("confirm", o),
      alert: async (o) => void (await open("alert", o)),
    }),
    [open],
  );

  const current = queue[0];
  const close = (ok: boolean) => {
    current?.resolve(ok);
    setQueue((q) => q.slice(1));
  };

  const element = current ? (
    <DialogView key={queue.length} dialog={current} theme={theme} onClose={close} />
  ) : null;

  return { dialog, dialogElement: element };
}

function DialogView({
  dialog,
  theme,
  onClose,
}: {
  dialog: OpenDialog;
  theme: "light" | "dark";
  onClose: (ok: boolean) => void;
}) {
  const confirmRef = useRef<HTMLButtonElement>(null);
  const isConfirm = dialog.kind === "confirm";

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    confirmRef.current?.focus();
    return () => prev?.focus?.();
  }, []);

  return createPortal(
    <div
      className={`vdraw-dialog-root${theme === "dark" ? " is-dark" : ""}`}
      // clicks inside the dialog must not count as "outside" clicks for the canvas
      // (which would e.g. close the sidebar)
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        // keep keys away from the canvas shortcuts
        e.stopPropagation();
        if (e.key === "Escape") onClose(false);
        if (e.key === "Tab") {
          // simple focus trap between the buttons
          const buttons = e.currentTarget.querySelectorAll<HTMLButtonElement>("button");
          const first = buttons[0];
          const last = buttons[buttons.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
      }}
    >
      <div className="vdraw-dialog-backdrop" onClick={() => onClose(false)} />
      <div
        className="vdraw-dialog"
        role={isConfirm ? "alertdialog" : "dialog"}
        aria-modal="true"
        aria-labelledby="vdraw-dialog-title"
        aria-describedby={dialog.message ? "vdraw-dialog-message" : undefined}
      >
        <h2 id="vdraw-dialog-title" className="vdraw-dialog-title">
          {dialog.title}
        </h2>
        {dialog.message && (
          <div id="vdraw-dialog-message" className="vdraw-dialog-message">
            {dialog.message}
          </div>
        )}
        <div className="vdraw-dialog-actions">
          {isConfirm && (
            <button type="button" className="vdraw-dialog-btn" onClick={() => onClose(false)}>
              {dialog.cancelLabel ?? "Cancel"}
            </button>
          )}
          <button
            ref={confirmRef}
            type="button"
            className={`vdraw-dialog-btn is-primary${dialog.danger ? " is-danger" : ""}`}
            onClick={() => onClose(true)}
          >
            {dialog.confirmLabel ?? "OK"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
