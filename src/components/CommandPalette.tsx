import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CornerDownLeft, Search } from "lucide-react";
import { EASE, scrimVariants } from "../lib/motion";

export interface PaletteCommand {
  id: string;
  label: string;
  group: "Go to" | "Actions";
  icon: React.ComponentType<{ size?: number; className?: string }>;
  /** Extra words that should match, such as "dark mode" for the theme switch. */
  keywords?: string;
  /** Short hint shown on the right, such as a current value. */
  hint?: string;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  commands: PaletteCommand[];
}

/** Ctrl or Cmd + K: jump to any page or run a common action without leaving the keyboard. */
export default function CommandPalette({ open, onClose, commands }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const results = useMemo(() => {
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return commands;
    return commands.filter((c) => {
      const hay = `${c.label} ${c.keywords || ""} ${c.group}`.toLowerCase();
      return tokens.every((t) => hay.includes(t));
    });
  }, [commands, query]);

  useEffect(() => {
    if (open) {
      returnFocusRef.current = document.activeElement as HTMLElement | null;
      setQuery("");
      setActive(0);
      const t = window.setTimeout(() => inputRef.current?.focus(), 20);
      return () => window.clearTimeout(t);
    }
    returnFocusRef.current?.focus?.();
  }, [open]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = (cmd: PaletteCommand | undefined) => {
    if (!cmd) return;
    onClose();
    // Let the palette finish closing before the action changes the page.
    window.setTimeout(() => cmd.run(), 0);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (results.length ? (i + 1) % results.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (results.length ? (i - 1 + results.length) % results.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(results[active]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "Tab") {
      // Keep focus inside the palette
      e.preventDefault();
    }
  };

  const groups: Array<"Go to" | "Actions"> = ["Go to", "Actions"];
  let runningIndex = -1;

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[12vh]" onKeyDown={onKeyDown}>
          <motion.button
            type="button"
            aria-label="Close search"
            tabIndex={-1}
            variants={scrimVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            onClick={onClose}
            className="absolute inset-0 bg-black/55"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Search and jump to anything"
            initial={{ opacity: 0, y: -10, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.2, ease: EASE } }}
            exit={{ opacity: 0, y: -6, scale: 0.985, transition: { duration: 0.12, ease: EASE } }}
            className="relative w-full max-w-[560px] overflow-hidden rounded-2xl border border-line-strong bg-card elevation-modal"
          >
            <div className="flex items-center gap-3 border-b border-line px-4">
              <Search size={17} className="shrink-0 text-ink-3" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                role="combobox"
                aria-expanded="true"
                aria-controls="palette-list"
                aria-activedescendant={results[active] ? `palette-opt-${results[active].id}` : undefined}
                aria-label="Search pages and actions"
                placeholder="Search"
                autoComplete="off"
                spellCheck={false}
                className="h-14 w-full border-transparent! bg-transparent! text-base text-ink shadow-none! outline-none placeholder:text-ink-3"
              />
              <kbd className="kbd shrink-0">Esc</kbd>
            </div>

            <ul id="palette-list" ref={listRef} role="listbox" className="max-h-[min(52vh,420px)] overflow-y-auto p-2">
              {results.length === 0 && <li className="px-3 py-8 text-center text-sm text-ink-3">No matches for “{query}”</li>}
              {groups.map((group) => {
                const items = results.filter((r) => r.group === group);
                if (items.length === 0) return null;
                return (
                  <React.Fragment key={group}>
                    <li role="presentation" className="px-3 pb-1 pt-2 text-xs font-medium text-ink-3">
                      {group}
                    </li>
                    {items.map((cmd) => {
                      runningIndex += 1;
                      const index = runningIndex;
                      const selected = index === active;
                      const Icon = cmd.icon;
                      return (
                        <li
                          key={cmd.id}
                          id={`palette-opt-${cmd.id}`}
                          role="option"
                          aria-selected={selected}
                          data-index={index}
                          onMouseMove={() => setActive(index)}
                          onClick={() => choose(cmd)}
                          className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-100 ${
                            selected ? "bg-well text-ink" : "text-ink-2"
                          }`}
                        >
                          <Icon size={16} className="shrink-0 text-ink-3" />
                          <span className="flex-1 truncate">{cmd.label}</span>
                          {cmd.hint && <span className="text-xs text-ink-3">{cmd.hint}</span>}
                          {selected && <CornerDownLeft size={14} className="shrink-0 text-ink-3" />}
                        </li>
                      );
                    })}
                  </React.Fragment>
                );
              })}
            </ul>

            <div className="flex items-center gap-4 border-t border-line px-4 py-2.5 text-xs text-ink-3">
              <span className="flex items-center gap-1.5">
                <kbd className="kbd">↑</kbd>
                <kbd className="kbd">↓</kbd>
                to move
              </span>
              <span className="flex items-center gap-1.5">
                <kbd className="kbd">↵</kbd>
                to open
              </span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
