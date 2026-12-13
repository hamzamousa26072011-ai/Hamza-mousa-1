import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { EASE } from "../../lib/motion";

/**
 * The product's signature: the examiner's red pen. A tick that draws itself when a task is
 * done, and a loop that circles the one number that matters. Both are plain SVG strokes in the
 * accent colour, animated by stroke length only.
 */

export function PenTick({ show, className = "size-4" }: { show: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={`overflow-visible text-accent ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <AnimatePresence initial={false}>
        {show && (
          <motion.path
            key="tick"
            d="M3.4 10.8 C5 12.1 6.5 13.7 7.9 15.7 C10.6 10.4 14 6.3 18.2 3.6"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1, transition: { duration: 0.34, ease: EASE } }}
            exit={{ pathLength: 0, opacity: 0, transition: { duration: 0.12, ease: EASE } }}
          />
        )}
      </AnimatePresence>
    </svg>
  );
}

interface PenCheckboxProps {
  checked: boolean;
  onChange: () => void;
  label: string;
  className?: string;
}

/** A checkbox whose tick is drawn in pen. The hit area is larger than the box. */
export function PenCheckbox({ checked, onChange, label, className = "" }: PenCheckboxProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative grid size-5 shrink-0 place-items-center rounded-md border bg-card transition-colors duration-150 before:absolute before:-inset-3 before:content-[''] ${
        checked ? "border-accent/60" : "border-line-strong hover:border-ink-3"
      } ${className}`}
    >
      <PenTick show={checked} className="size-[18px]" />
    </button>
  );
}

/** A hand-drawn loop around its children. Draws once when it first appears. */
export function PenCircle({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={`relative inline-grid place-items-center px-3 py-1 ${className}`}>
      <svg
        viewBox="0 0 120 64"
        preserveAspectRatio="none"
        className="pointer-events-none absolute -inset-x-1 -inset-y-0.5 h-[calc(100%+4px)] w-[calc(100%+8px)] overflow-visible text-accent"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        aria-hidden="true"
      >
        <motion.path
          d="M18 14 C34 3 82 1 104 12 C122 21 116 47 88 56 C60 64 20 60 7 42 C-3 28 8 18 24 11 C36 6 50 5 58 5"
          vectorEffect="non-scaling-stroke"
          initial={{ pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 1, transition: { duration: 0.7, ease: EASE, delay: 0.25 } }}
        />
      </svg>
      <span className="relative">{children}</span>
    </span>
  );
}
