import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, Flame, HelpCircle, Loader2, LogIn, LogOut, Moon, Search, ShieldCheck, Sun } from "lucide-react";
import { EngezBrandLogo } from "./EngezBrandLogo";
import { MOD_KEY, PRIMARY_TABS, SECONDARY_TABS, isSecondaryTab } from "../lib/nav";
import { popoverVariants } from "../lib/motion";
import { isCloudAccount } from "../lib/account";

export interface NavUser {
  uid?: string | null;
  isAnonymous?: boolean | null;
  displayName?: string | null;
  email?: string | null;
  photoURL?: string | null;
}

interface TopNavProps {
  currentTab: string;
  onTabChange: (id: string) => void;
  themeMode: "light" | "dark";
  onToggleTheme: () => void;
  currentUser: NavUser | null;
  isAuthLoading: boolean;
  isOffline: boolean;
  onLogin: () => void;
  onLogout: () => void;
  onOpenGuide: () => void;
  onOpenPrivacy: () => void;
  onOpenPalette: () => void;
  /** True while the countdown or stopwatch is running (or paused part way). */
  focusActive: boolean;
  focusLabel: string;
  streak: number;
  pendingRequestsCount: number;
}

function Avatar({ user, size = 28 }: { user: NavUser; size?: number }) {
  const initial = (user.displayName || user.email || "S").trim().charAt(0).toUpperCase();
  if (user.photoURL) {
    return (
      <img
        src={user.photoURL}
        alt=""
        referrerPolicy="no-referrer"
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full bg-accent-soft text-[13px] font-semibold text-accent-text"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {initial}
    </span>
  );
}

export default function TopNav({
  currentTab,
  onTabChange,
  themeMode,
  onToggleTheme,
  currentUser,
  isAuthLoading,
  isOffline,
  onLogin,
  onLogout,
  onOpenGuide,
  onOpenPrivacy,
  onOpenPalette,
  focusActive,
  focusLabel,
  streak,
  pendingRequestsCount,
}: TopNavProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  // The bar lifts off the page once the content scrolls under it.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const go = (id: string) => {
    setMenuOpen(false);
    onTabChange(id);
  };

  const displayName = currentUser?.displayName || currentUser?.email?.split("@")[0] || "Student";
  const synced = isCloudAccount(currentUser) && !isOffline;
  const isLight = themeMode === "light";

  const iconButton =
    "grid size-9 place-items-center rounded-lg text-ink-2 transition-colors duration-150 hover:bg-well hover:text-ink";

  return (
    <header
      className={`sticky top-0 z-40 border-b bg-canvas transition-[box-shadow,border-color] duration-200 ${
        scrolled ? "border-line-strong shadow-md" : "border-line"
      }`}
    >
      <div className="mx-auto flex h-14 w-full max-w-[1280px] items-center gap-2 px-4 sm:px-6">
        {/* Brand */}
        <button
          type="button"
          onClick={() => go("dashboard")}
          className="-ml-1 flex h-10 shrink-0 items-center gap-2.5 rounded-lg pl-1 pr-2"
          aria-label="Engez Nafsak, go to overview"
        >
          <EngezBrandLogo withContainer={false} size={32} className="size-8" />
          <span className="hidden flex-col items-start leading-none sm:flex">
            <span className="text-[15px] font-semibold tracking-[-0.01em] text-ink">Engez Nafsak</span>
            <span className="mt-1 font-arabic text-xs text-accent-text">إنجز نفسك</span>
          </span>
        </button>

        {/* Primary destinations */}
        <nav aria-label="Main" className="ml-2 hidden items-center gap-0.5 md:flex">
          {PRIMARY_TABS.map((tab) => {
            const active = currentTab === tab.id;
            const Icon = tab.icon;
            const badge = tab.id === "friends" && pendingRequestsCount > 0 ? pendingRequestsCount : 0;
            return (
              <button
                key={tab.id}
                type="button"
                id={`nav-tab-${tab.id}`}
                onClick={() => go(tab.id)}
                aria-current={active ? "page" : undefined}
                title={tab.title}
                className={`relative flex h-9 items-center gap-2 rounded-lg px-2.5 text-[13px] font-medium transition-colors duration-150 xl:px-3 ${
                  active ? "text-ink" : "text-ink-2 hover:text-ink"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="topnav-active"
                    className="absolute inset-0 rounded-lg border border-line bg-well"
                    transition={{ type: "spring", stiffness: 520, damping: 42 }}
                  />
                )}
                <Icon size={16} className="relative" />
                <span className="relative max-xl:sr-only">{tab.label}</span>
                {badge > 0 && (
                  <span className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-xs font-semibold text-on-accent tabular xl:static xl:ml-0.5">
                    {badge > 9 ? "9+" : badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right cluster */}
        <div className="ml-auto flex items-center gap-1.5">
          {focusActive && (
            <button
              type="button"
              onClick={() => go("focus")}
              className="flex h-9 items-center gap-2 rounded-lg border border-accent/30 bg-accent-soft px-3 text-accent-text transition-colors duration-150 hover:border-accent/50"
              title="Open the focus timer"
              aria-label={`Focus timer running, ${focusLabel}`}
            >
              <span className="live-dot" aria-hidden="true" />
              <span className="font-timer text-[13px] tabular">{focusLabel}</span>
            </button>
          )}

          <span
            className="mr-1 hidden items-center gap-1.5 px-2 text-[13px] font-medium text-ink-2 sm:flex"
            title={`${streak}-day streak`}
          >
            <Flame size={15} className="text-accent-text" />
            <span className="tabular">{streak}</span>
            <span className="sr-only">day streak</span>
          </span>

          <button
            type="button"
            onClick={onOpenPalette}
            className="hidden h-9 items-center gap-2 rounded-lg border border-line bg-card pl-2.5 pr-2 text-[13px] text-ink-3 transition-colors duration-150 hover:border-line-strong hover:text-ink-2 md:flex"
            aria-label="Search and jump to anything"
          >
            <Search size={15} />
            <span className="hidden lg:inline">Search</span>
            <kbd className="kbd hidden lg:inline-block">{MOD_KEY} K</kbd>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className={iconButton}
            aria-label={isLight ? "Switch to the dark theme" : "Switch to the light theme"}
            title={isLight ? "Dark theme" : "Light theme"}
          >
            {isLight ? <Moon size={17} /> : <Sun size={17} />}
          </button>

          {isAuthLoading ? (
            <span className="grid size-9 place-items-center text-ink-3" aria-label="Checking your session">
              <Loader2 size={16} className="animate-spin" />
            </span>
          ) : currentUser ? (
            <div className="relative" ref={menuRef}>
              <button
                ref={menuButtonRef}
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                className={`flex h-9 items-center gap-1.5 rounded-lg pl-1 pr-1.5 transition-colors duration-150 hover:bg-well ${
                  menuOpen || isSecondaryTab(currentTab) ? "bg-well" : ""
                }`}
              >
                <Avatar user={currentUser} />
                <ChevronDown size={14} className="hidden text-ink-3 sm:block" />
                <span className="sr-only">Account menu</span>
              </button>

              <AnimatePresence>
                {menuOpen && (
                  <motion.div
                    role="menu"
                    aria-label="Account"
                    variants={popoverVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    className="absolute right-0 top-[calc(100%+8px)] z-50 w-[268px] origin-top-right rounded-xl border border-line bg-card p-1.5 shadow-md"
                  >
                    <div className="flex items-center gap-3 px-2.5 pb-3 pt-2">
                      <Avatar user={currentUser} size={36} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink">{displayName}</p>
                        <p className="flex items-center gap-1.5 text-xs text-ink-3">
                          <span className={`size-1.5 rounded-full ${synced ? "bg-ok" : "bg-warn"}`} aria-hidden="true" />
                          {synced ? "Synced to your account" : "Saved on this device"}
                        </p>
                      </div>
                    </div>
                    <div className="mx-1 border-t border-line" />
                    <div className="py-1.5">
                      {SECONDARY_TABS.map((tab) => {
                        const Icon = tab.icon;
                        return (
                          <React.Fragment key={tab.id}>
                            <MenuItem onClick={() => go(tab.id)} active={currentTab === tab.id}>
                              <Icon size={16} />
                              {tab.label}
                            </MenuItem>
                          </React.Fragment>
                        );
                      })}
                      <MenuItem
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenGuide();
                        }}
                      >
                        <HelpCircle size={16} />
                        How it works
                      </MenuItem>
                      <MenuItem
                        onClick={() => {
                          setMenuOpen(false);
                          onOpenPrivacy();
                        }}
                      >
                        <ShieldCheck size={16} />
                        Privacy policy
                      </MenuItem>
                    </div>
                    <div className="mx-1 border-t border-line" />
                    <div className="pt-1.5">
                      <MenuItem
                        onClick={() => {
                          setMenuOpen(false);
                          onLogout();
                        }}
                      >
                        <LogOut size={16} />
                        Sign out
                      </MenuItem>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ) : (
            <button
              type="button"
              onClick={onLogin}
              className="flex h-9 items-center gap-2 rounded-lg bg-accent px-3.5 text-[13px] font-medium text-on-accent transition-colors duration-150 hover:bg-accent-hover active:scale-[0.98]"
            >
              <LogIn size={15} />
              Sign in
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

function MenuItem({
  children,
  onClick,
  active = false,
}: {
  children: React.ReactNode;
  onClick: () => void;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] transition-colors duration-150 hover:bg-well ${
        active ? "bg-well text-ink" : "text-ink-2 hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}
