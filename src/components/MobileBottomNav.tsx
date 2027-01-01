import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Ellipsis, HelpCircle, LogIn, LogOut, Moon, ShieldCheck, Sun, X } from "lucide-react";
import { PRIMARY_TABS, SECONDARY_TABS } from "../lib/nav";
import { EASE, scrimVariants } from "../lib/motion";
import type { NavUser } from "./TopNav";

interface MobileBottomNavProps {
  currentTab: string;
  onTabChange: (tab: string) => void;
  pendingRequestsCount?: number;
  focusModeActive: boolean;
  focusTimeRemaining: string;
  themeMode?: "light" | "dark";
  onToggleTheme: () => void;
  currentUser: NavUser | null;
  onLogin: () => void;
  onLogout: () => void;
  onOpenGuide: () => void;
  onOpenPrivacy: () => void;
}

/** The four places used most on a phone, plus a More sheet for the rest. */
const DOCK_IDS = ["dashboard", "planner", "countdown", "focus", "scholar"];

export default function MobileBottomNav({
  currentTab,
  onTabChange,
  pendingRequestsCount = 0,
  focusModeActive,
  focusTimeRemaining,
  themeMode = "dark",
  onToggleTheme,
  currentUser,
  onLogin,
  onLogout,
  onOpenGuide,
  onOpenPrivacy,
}: MobileBottomNavProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const isLight = themeMode === "light";

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  const dock = DOCK_IDS.map((id) => PRIMARY_TABS.find((t) => t.id === id)!);
  const moreTabs = [...PRIMARY_TABS.filter((t) => !DOCK_IDS.includes(t.id)), ...SECONDARY_TABS];
  const moreActive = moreOpen || (!DOCK_IDS.includes(currentTab) && currentTab !== "");

  const go = (id: string) => {
    setMoreOpen(false);
    onTabChange(id);
  };

  const itemBase =
    "relative flex min-h-[52px] flex-1 flex-col items-center justify-center gap-1 rounded-lg px-1 text-xs font-medium transition-colors duration-150";

  return (
    <>
      <nav
        aria-label="Main"
        className="safe-area-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-canvas elevation-nav-up px-2 pt-1.5 md:hidden"
      >
        <div className="mx-auto flex max-w-md items-stretch gap-1">
          {dock.map((tab) => {
            const active = currentTab === tab.id;
            const Icon = tab.icon;
            const isFocusTab = tab.id === "focus";
            const live = isFocusTab && focusModeActive;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => go(tab.id)}
                aria-current={active ? "page" : undefined}
                className={`${itemBase} ${active ? "text-ink" : "text-ink-3 active:text-ink"}`}
              >
                {active && (
                  <motion.span
                    layoutId="dock-active"
                    className="absolute inset-0 rounded-lg border border-line bg-card elevation-control"
                    transition={{ type: "spring", stiffness: 520, damping: 42 }}
                  />
                )}
                <span className="relative">
                  <Icon size={20} className={live ? "text-accent-text" : ""} />
                  {live && <span className="live-dot absolute -right-1.5 -top-1" aria-hidden="true" />}
                </span>
                <span className={`relative leading-none ${live ? "font-timer tabular text-accent-text" : ""}`}>
                  {live ? focusTimeRemaining : tab.label}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            aria-expanded={moreOpen}
            aria-haspopup="dialog"
            className={`${itemBase} ${moreActive ? "text-ink" : "text-ink-3 active:text-ink"}`}
          >
            {moreActive && <span className="absolute inset-0 rounded-lg bg-well" />}
            <span className="relative">
              <Ellipsis size={20} />
              {pendingRequestsCount > 0 && (
                <span className="absolute -right-1.5 -top-1 size-2 rounded-full bg-accent" aria-hidden="true" />
              )}
            </span>
            <span className="relative leading-none">More</span>
          </button>
        </div>
      </nav>

      <AnimatePresence>
        {moreOpen && (
          <div className="fixed inset-0 z-50 md:hidden">
            <motion.button
              type="button"
              aria-label="Close menu"
              variants={scrimVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              onClick={() => setMoreOpen(false)}
              className="absolute inset-0 bg-black/55"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="More"
              initial={{ y: "100%" }}
              animate={{ y: 0, transition: { duration: 0.34, ease: EASE } }}
              exit={{ y: "100%", transition: { duration: 0.2, ease: EASE } }}
              className="safe-area-bottom absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-line bg-card elevation-modal px-4 pb-4 pt-3"
            >
              <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-line-strong" aria-hidden="true" />
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ink">More</h2>
                <button
                  type="button"
                  onClick={() => setMoreOpen(false)}
                  className="grid size-9 place-items-center rounded-lg text-ink-2 hover:bg-well"
                  aria-label="Close"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {moreTabs.map((tab) => {
                  const Icon = tab.icon;
                  const active = currentTab === tab.id;
                  const badge = tab.id === "friends" ? pendingRequestsCount : 0;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => go(tab.id)}
                      aria-current={active ? "page" : undefined}
                      className={`relative flex min-h-[72px] flex-col items-center justify-center gap-2 rounded-xl border px-2 text-[13px] font-medium elevation-control transition-colors duration-150 ${
                        active ? "border-line-strong bg-well text-ink" : "border-line bg-card text-ink-2 active:bg-well"
                      }`}
                    >
                      <Icon size={20} />
                      {tab.label}
                      {badge > 0 && (
                        <span className="absolute right-2 top-2 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-xs font-semibold text-on-accent tabular">
                          {badge > 9 ? "9+" : badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 divide-y divide-line rounded-xl border border-line">
                <SheetRow
                  onClick={() => {
                    onToggleTheme();
                  }}
                  icon={isLight ? <Moon size={17} /> : <Sun size={17} />}
                  label={isLight ? "Dark theme" : "Light theme"}
                />
                <SheetRow
                  onClick={() => {
                    setMoreOpen(false);
                    onOpenGuide();
                  }}
                  icon={<HelpCircle size={17} />}
                  label="How it works"
                />
                <SheetRow
                  onClick={() => {
                    setMoreOpen(false);
                    onOpenPrivacy();
                  }}
                  icon={<ShieldCheck size={17} />}
                  label="Privacy policy"
                />
                {currentUser ? (
                  <SheetRow
                    onClick={() => {
                      setMoreOpen(false);
                      onLogout();
                    }}
                    icon={<LogOut size={17} />}
                    label={`Sign out${currentUser.displayName ? `, ${currentUser.displayName}` : ""}`}
                  />
                ) : (
                  <SheetRow
                    onClick={() => {
                      setMoreOpen(false);
                      onLogin();
                    }}
                    icon={<LogIn size={17} />}
                    label="Sign in"
                  />
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

function SheetRow({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[48px] w-full items-center gap-3 px-3.5 text-left text-sm text-ink-2 transition-colors duration-150 active:bg-well"
    >
      <span className="text-ink-3">{icon}</span>
      <span className="truncate">{label}</span>
    </button>
  );
}
