import React, { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, Check, Copy, Eye, EyeOff, Globe, Loader2, LogIn, ShieldCheck, X, Zap } from "lucide-react";
import { EngezBrandLogo } from "./EngezBrandLogo";
import { EASE, scrimVariants } from "../lib/motion";
import { getCustomDnsInfo } from "../lib/classroom";

export type AuthMethod = "options" | "email_login" | "email_signup";

interface AuthModalProps {
  isVisible: boolean;
  authMethod: AuthMethod;
  setAuthMethod: (m: AuthMethod) => void;
  email: string;
  setEmail: (v: string) => void;
  password: string;
  setPassword: (v: string) => void;
  displayName: string;
  setDisplayName: (v: string) => void;
  showPassword: boolean;
  setShowPassword: (v: boolean) => void;
  isAuthSubmitLoading: boolean;
  isGoogleLoading: boolean;
  authError: string | null;
  authFormError: string | null;
  setAuthFormError: (v: string | null) => void;
  unauthorizedDomain: string | null;
  isDomainCopied: boolean;
  setIsDomainCopied: (v: boolean) => void;
  onGoogleLogin: () => void;
  onEmailSignUp: (e: React.FormEvent) => void;
  onEmailSignIn: (e: React.FormEvent) => void;
  onGuest: () => void;
  onOwnerQuickLogin: () => void;
  onOpenDnsHub: () => void;
  /** Leave the "domain not authorized" notice and go back to email sign-in. */
  onUseEmailInstead: () => void;
  /** Given when someone already using the app as a guest opens this to sign in: adds a close button and Esc. */
  onClose?: () => void;
}

const fieldClass =
  "h-11 w-full rounded-lg border border-line-strong bg-canvas px-3 text-base text-ink placeholder:text-ink-3 transition-colors duration-150 focus:border-accent";

export default function AuthModal(props: AuthModalProps) {
  const {
    isVisible,
    authMethod,
    setAuthMethod,
    email,
    setEmail,
    password,
    setPassword,
    displayName,
    setDisplayName,
    showPassword,
    setShowPassword,
    isAuthSubmitLoading,
    isGoogleLoading,
    authError,
    authFormError,
    setAuthFormError,
    unauthorizedDomain,
    isDomainCopied,
    setIsDomainCopied,
    onGoogleLogin,
    onEmailSignUp,
    onEmailSignIn,
    onGuest,
    onOwnerQuickLogin,
    onOpenDnsHub,
    onUseEmailInstead,
    onClose,
  } = props;

  const dialogRef = useRef<HTMLDivElement>(null);

  // Move focus into the dialog when it opens and hand it back to whatever opened it.
  useEffect(() => {
    if (!isVisible) return;
    const opener = document.activeElement as HTMLElement | null;
    const frame = window.requestAnimationFrame(() => dialogRef.current?.focus({ preventScroll: true }));
    return () => {
      window.cancelAnimationFrame(frame);
      opener?.focus?.({ preventScroll: true });
    };
  }, [isVisible]);

  useEffect(() => {
    if (!isVisible || !onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isVisible, onClose]);

  const isSignup = authMethod === "email_signup";
  const notice = !unauthorizedDomain ? authError || authFormError : null;

  const copyDomain = () => {
    if (!unauthorizedDomain) return;
    navigator.clipboard?.writeText(unauthorizedDomain);
    setIsDomainCopied(true);
    window.setTimeout(() => setIsDomainCopied(false), 2000);
  };

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          variants={scrimVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 sm:items-center"
        >
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="auth-title"
            initial={{ opacity: 0, y: 14, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.34, ease: EASE } }}
            exit={{ opacity: 0, y: 8, scale: 0.985, transition: { duration: 0.16, ease: EASE } }}
            className="relative my-auto w-full max-w-[420px] rounded-2xl border border-line-strong bg-card p-6 elevation-modal outline-none sm:p-8"
          >
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="absolute right-3 top-3 grid size-9 place-items-center rounded-lg text-ink-3 transition-colors duration-150 hover:bg-well hover:text-ink"
              >
                <X size={18} />
              </button>
            )}

            {/* Brand */}
            <div className="flex flex-col items-center text-center">
              <EngezBrandLogo withContainer={false} size={72} className="size-[72px] [--logo-bg:var(--card)]" />
              <h2 id="auth-title" className="mt-4 font-serif text-[28px] font-normal leading-tight tracking-[-0.01em] text-ink">
                Engez Nafsak
              </h2>
              <p className="mt-1 font-arabic text-sm text-accent-text">إنجز نفسك</p>
              <p className="mt-3 text-sm text-ink-2">Study planner for exam students</p>
            </div>

            {/* Notices */}
            <div className="mt-6 space-y-3 empty:mt-0">
              {notice && (
                <div role="alert" className="flex items-start gap-3 rounded-lg border border-bad/30 bg-bad-soft p-3 text-left">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0 text-bad-text" />
                  <div className="min-w-0 text-[13px] leading-relaxed text-ink">
                    <p className="font-medium text-bad-text">Sign-in problem</p>
                    <p className="mt-0.5 break-words text-ink-2">{notice}</p>
                  </div>
                </div>
              )}

              {unauthorizedDomain && (
                <div className="space-y-3 rounded-lg border border-warn/30 bg-warn-soft p-4 text-left">
                  <div className="flex items-start gap-3">
                    <Globe size={16} className="mt-0.5 shrink-0 text-warn-text" />
                    <div className="text-[13px] leading-relaxed">
                      <p className="font-medium text-warn-text">This domain is not authorized for Google sign-in</p>
                      <p className="mt-0.5 text-ink-2">Add it to the authorized domains in your Firebase settings, then try again.</p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onOwnerQuickLogin}
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-accent px-3 text-[13px] font-medium text-on-accent transition-colors duration-150 hover:bg-accent-hover"
                  >
                    <Zap size={15} />
                    Continue as Hamza Mousa
                  </button>
                  <p className="text-center text-xs text-ink-3">Opens your workspace on this device only.</p>

                  <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-card p-2.5">
                    <div className="min-w-0">
                      <span className="block text-xs text-ink-3">Your domain</span>
                      <span className="block truncate text-[13px] font-medium text-ink">{unauthorizedDomain}</span>
                    </div>
                    <button
                      type="button"
                      onClick={copyDomain}
                      className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-line-strong px-2.5 text-xs font-medium text-ink-2 transition-colors duration-150 hover:bg-well hover:text-ink"
                    >
                      {isDomainCopied ? <Check size={13} className="text-ok-text" /> : <Copy size={13} />}
                      {isDomainCopied ? "Copied" : "Copy"}
                    </button>
                  </div>

                  <ol className="list-decimal space-y-1 pl-4 text-xs leading-relaxed text-ink-2 marker:text-ink-3">
                    <li>
                      Open the{" "}
                      <a
                        href={getCustomDnsInfo().firebaseConsoleUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-accent-text underline underline-offset-2"
                      >
                        Engez Nafsak Firebase settings
                      </a>
                      .
                    </li>
                    <li>Under Authorized domains, choose Add domain and paste the domain above.</li>
                    <li>Save, then choose Continue with Google again.</li>
                  </ol>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-warn/20 pt-3">
                    <button
                      type="button"
                      onClick={onOpenDnsHub}
                      className="flex items-center gap-1.5 text-xs font-medium text-accent-text hover:underline"
                    >
                      <Globe size={13} />
                      Domain settings
                    </button>
                    <button type="button" onClick={onUseEmailInstead} className="text-xs font-medium text-ink-2 hover:text-ink hover:underline">
                      Use email instead
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Options */}
            <div className="mt-6 space-y-4">
              <button
                type="button"
                onClick={onGoogleLogin}
                disabled={isGoogleLoading || isAuthSubmitLoading}
                className="flex h-11 w-full items-center justify-center gap-3 rounded-lg border border-line-strong bg-card text-sm font-medium text-ink transition-colors duration-150 hover:bg-well active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isGoogleLoading ? (
                  <>
                    <Loader2 size={16} className="animate-spin text-ink-3" />
                    Connecting to Google
                  </>
                ) : (
                  <>
                    <svg className="size-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                    </svg>
                    Continue with Google
                  </>
                )}
              </button>

              <div className="flex items-center gap-3 text-xs text-ink-3">
                <span className="h-px flex-1 bg-line" />
                or use email
                <span className="h-px flex-1 bg-line" />
              </div>

              {/* Log in / create account */}
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-well p-1" role="tablist" aria-label="Email sign-in">
                {(
                  [
                    { id: "email_login", label: "Log in", active: !isSignup },
                    { id: "email_signup", label: "Create account", active: isSignup },
                  ] as const
                ).map((seg) => (
                  <button
                    key={seg.id}
                    type="button"
                    role="tab"
                    aria-selected={seg.active}
                    onClick={() => {
                      setAuthFormError(null);
                      setAuthMethod(seg.id);
                    }}
                    className={`relative h-9 rounded-md text-[13px] font-medium transition-colors duration-150 ${
                      seg.active ? "text-ink" : "text-ink-3 hover:text-ink-2"
                    }`}
                  >
                    {seg.active && (
                      <motion.span
                        layoutId="auth-seg"
                        className="absolute inset-0 rounded-md border border-line bg-card shadow-control"
                        transition={{ type: "spring", stiffness: 520, damping: 42 }}
                      />
                    )}
                    <span className="relative">{seg.label}</span>
                  </button>
                ))}
              </div>

              <form onSubmit={isSignup ? onEmailSignUp : onEmailSignIn} className="space-y-3.5">
                {isSignup && (
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-ink-2">Full name</span>
                    <input
                      type="text"
                      required
                      autoComplete="name"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Your name"
                      className={fieldClass}
                    />
                  </label>
                )}

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-ink-2">Email</span>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className={fieldClass}
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="flex items-center justify-between text-xs font-medium text-ink-2">
                    Password
                    {isSignup && <span className="font-normal text-ink-3">At least 6 characters</span>}
                  </span>
                  <span className="relative block">
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={isSignup ? 6 : undefined}
                      autoComplete={isSignup ? "new-password" : "current-password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Password"
                      className={`${fieldClass} pr-11`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-md text-ink-3 transition-colors duration-150 hover:text-ink"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={isAuthSubmitLoading}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent text-sm font-medium text-on-accent transition-colors duration-150 hover:bg-accent-hover active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isAuthSubmitLoading ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      Working
                    </>
                  ) : (
                    <>
                      <LogIn size={16} />
                      {isSignup ? "Create account" : "Log in"}
                    </>
                  )}
                </button>
              </form>

              <div className="text-center">
                <button
                  type="button"
                  onClick={onClose ?? onGuest}
                  className="h-10 w-full rounded-lg text-[13px] font-medium text-ink-2 transition-colors duration-150 hover:bg-well hover:text-ink"
                >
                  {onClose ? "Keep using it as a guest" : "Continue as guest"}
                </button>
                <p className="mt-1 text-xs text-ink-3">
                  {onClose ? "Your data stays on this device until you sign in." : "Explore everything. Your data stays on this device."}
                </p>
              </div>
            </div>

            <p className="mt-6 flex items-center justify-center gap-1.5 border-t border-line pt-4 text-xs text-ink-3">
              <ShieldCheck size={14} />
              Sign-in is handled by Google and Firebase
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
