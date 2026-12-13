import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { PenTick } from "./ui/pen";
import { EASE, scrimVariants } from "../lib/motion";

interface CelebrationProps {
  isVisible: boolean;
  onClose: () => void;
}

const ARABIC_LINES = ["أحسنت", "شغل ممتاز", "كمّل بنفس الحماس"];

/** Shown when a focus session finishes. Quiet: one drawn tick, one line, one button. */
export default function Celebration({ isVisible, onClose }: CelebrationProps) {
  const [line, setLine] = useState(0);
  const [tick, setTick] = useState(false);

  useEffect(() => {
    if (isVisible) {
      setLine(Math.floor(Math.random() * ARABIC_LINES.length));
      const t = window.setTimeout(() => setTick(true), 250);
      return () => window.clearTimeout(t);
    }
    setTick(false);
  }, [isVisible]);

  useEffect(() => {
    if (!isVisible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isVisible, onClose]);

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          variants={scrimVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/55 p-4"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="celebration-title"
            initial={{ opacity: 0, y: 14, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.34, ease: EASE } }}
            exit={{ opacity: 0, y: 8, scale: 0.985, transition: { duration: 0.16, ease: EASE } }}
            className="relative w-full max-w-sm rounded-2xl border border-line-strong bg-card p-7 text-center shadow-lg"
          >
            <button
              type="button"
              onClick={onClose}
              id="celebrity-close-btn"
              className="absolute right-3 top-3 grid size-9 place-items-center rounded-lg text-ink-3 transition-colors duration-150 hover:bg-well hover:text-ink"
              aria-label="Close"
            >
              <X size={16} />
            </button>

            <div className="mx-auto grid size-16 place-items-center rounded-full border border-accent/30 bg-accent-soft">
              <PenTick show={tick} className="size-9" />
            </div>

            <h2 id="celebration-title" className="mt-5 font-serif text-[26px] font-normal leading-tight text-ink">
              Session complete
            </h2>
            <p className="mt-1 font-arabic text-base text-accent-text">{ARABIC_LINES[line]}</p>
            <p className="mx-auto mt-3 max-w-[30ch] text-sm leading-relaxed text-ink-2">
              That counts toward your streak. Take a short break, then pick the next task.
            </p>

            <button
              type="button"
              onClick={onClose}
              id="celebrity-continue-btn"
              className="mt-6 h-11 w-full rounded-lg bg-accent text-sm font-medium text-on-accent transition-colors duration-150 hover:bg-accent-hover active:scale-[0.99]"
            >
              Keep going
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
