import React, { useEffect, useId, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { EASE, scrimVariants } from "../../lib/motion";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** "danger" colours the confirm button red. Use it for anything that deletes data. */
  tone?: "danger" | "default";
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Replaces window.confirm. Focus starts on Cancel so Enter never deletes by accident,
 * Esc and a click outside both cancel, and focus returns to whatever opened it.
 */
export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "default",
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const uid = useId();
  const titleId = `${uid}-title`;
  const bodyId = `${uid}-body`;

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const frame = window.requestAnimationFrame(() => cancelRef.current?.focus({ preventScroll: true }));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCancel();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey, true);
      opener?.focus?.({ preventScroll: true });
    };
  }, [open, onCancel]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          variants={scrimVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onCancel();
          }}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-4"
        >
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={message ? bodyId : undefined}
            initial={{ opacity: 0, y: 10, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.28, ease: EASE } }}
            exit={{ opacity: 0, y: 6, scale: 0.985, transition: { duration: 0.14, ease: EASE } }}
            className="w-full max-w-[380px] rounded-2xl border border-line-strong bg-card p-6 elevation-modal"
          >
            <h2 id={titleId} className="text-base font-semibold text-ink">
              {title}
            </h2>
            {message && (
              <p id={bodyId} className="mt-1.5 text-sm leading-relaxed text-ink-2">
                {message}
              </p>
            )}
            <div className="mt-6 flex justify-end gap-2">
              <button
                ref={cancelRef}
                type="button"
                onClick={onCancel}
                className="h-10 rounded-lg border border-line-strong px-4 text-sm font-medium text-ink-2 transition-colors duration-150 hover:bg-well hover:text-ink"
              >
                {cancelLabel}
              </button>
              <button
                type="button"
                onClick={onConfirm}
                className={`h-10 rounded-lg border px-4 text-sm font-medium transition-colors duration-150 active:scale-[0.98] ${
                  tone === "danger"
                    ? "border-bad/40 bg-bad-soft text-bad-text hover:bg-bad/25"
                    : "border-transparent bg-accent text-on-accent hover:bg-accent-hover"
                }`}
              >
                {confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
