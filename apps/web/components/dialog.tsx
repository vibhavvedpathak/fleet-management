"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** A window on top of the page. Escape and "Cancel" close it. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="dialog-title"
      className="m-auto w-full max-w-md rounded-lg p-6 shadow-xl backdrop:bg-slate-900/40"
    >
      <h2 id="dialog-title" className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </dialog>
  );
}

/** The error line and buttons at the end of each form. */
export function FormEnd({ problem, saving, save }: { problem: string; saving: boolean; save: string }) {
  return (
    <>
      {problem && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-800">
          {problem}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          className="button-quiet"
          onClick={(event) => event.currentTarget.closest("dialog")?.close()}
        >
          Cancel
        </button>
        <button className="button-main" disabled={saving}>
          {saving ? "Saving…" : save}
        </button>
      </div>
    </>
  );
}
