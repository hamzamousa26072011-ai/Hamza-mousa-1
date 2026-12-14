import React, { useId, useState } from "react";
import { motion } from "motion/react";
import { BookOpen, ChevronRight, HelpCircle, LogIn, LogOut, Moon, Plus, ShieldCheck, Sun, X, Globe } from "lucide-react";
import PageHeader from "./ui/PageHeader";
import { EASE } from "../lib/motion";

interface SettingsTabProps {
  settings?: {
    timeSystem: "12" | "24";
    themeMode: "light" | "dark";
  };
  onUpdateSettings?: (fields: Partial<{ timeSystem: "12" | "24"; themeMode: "light" | "dark" }>) => void;
  subjects?: string[];
  onAddSubject?: (subj: string) => void;
  onDeleteSubject?: (subj: string) => void;
  focusMinutesSelected?: number;
  onDurationChange?: (mins: number) => void;
  themeMode?: "light" | "dark";
  onThemeChange?: (mode: "light" | "dark") => void;
  currentUser?: any;
  onLogin?: () => void;
  onLogout?: () => void;
  onGoogleLogin?: () => void;
  isGoogleLoading?: boolean;
  onOpenPrivacyPolicy?: () => void;
  onOpenDnsModal?: () => void;
  onOpenUserGuide?: () => void;
}

const DURATIONS = [
  { mins: 25, label: "25 min" },
  { mins: 45, label: "45 min" },
  { mins: 50, label: "50 min" },
  { mins: 60, label: "60 min" },
  { mins: 75, label: "75 min" },
  { mins: 120, label: "2 hours" },
];

/** A row inside a settings group: label and help on the left, the control on the right. */
function Row({
  title,
  help,
  children,
  stacked = false,
}: {
  title: string;
  help?: string;
  children: React.ReactNode;
  stacked?: boolean;
}) {
  return (
    <div
      className={`flex flex-col gap-3 px-5 py-4 ${
        stacked ? "" : "sm:flex-row sm:items-center sm:justify-between sm:gap-6"
      }`}
    >
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">{title}</p>
        {help && <p className="mt-0.5 max-w-[48ch] text-[13px] leading-relaxed text-ink-3">{help}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Group({ title, children, id }: { title: string; children: React.ReactNode; id: string }) {
  return (
    <section aria-labelledby={id} className="mb-6">
      <h2 id={id} className="mb-2 px-1 text-[13px] font-medium text-ink-3">
        {title}
      </h2>
      <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card elevation-surface">{children}</div>
    </section>
  );
}

/** Two or more options in one pill, the chosen one marked by a sliding highlight. */
function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; icon?: React.ReactNode }[];
  label: string;
}) {
  const group = useId();
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-xl border border-line bg-well p-0.5">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`relative inline-flex h-9 items-center gap-1.5 rounded-[10px] px-3.5 text-[13px] font-medium transition-colors duration-150 ${
              active ? "text-ink" : "text-ink-3 hover:text-ink-2"
            }`}
          >
            {active && (
              <motion.span
                layoutId={`seg-${group}`}
                transition={{ duration: 0.22, ease: EASE }}
                className="absolute inset-0 rounded-[10px] border border-line-strong bg-raised shadow-control"
              />
            )}
            <span className="relative flex items-center gap-1.5">
              {o.icon}
              {o.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

const ghostButton =
  "inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong px-3 text-[13px] font-medium text-ink-2 transition-colors duration-150 hover:bg-well hover:text-ink disabled:opacity-50";

export default function SettingsTab({
  settings,
  onUpdateSettings,
  subjects = [],
  onAddSubject,
  onDeleteSubject,
  focusMinutesSelected,
  onDurationChange,
  themeMode: propThemeMode,
  onThemeChange,
  currentUser,
  onLogin,
  onLogout,
  onGoogleLogin,
  isGoogleLoading = false,
  onOpenPrivacyPolicy,
  onOpenDnsModal,
  onOpenUserGuide,
}: SettingsTabProps) {
  const theme = settings?.themeMode || propThemeMode || "dark";
  const [newSubject, setNewSubject] = useState("");

  const setTheme = (mode: "light" | "dark") => {
    onUpdateSettings?.({ themeMode: mode });
    onThemeChange?.(mode);
  };

  const addSubject = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newSubject.trim();
    if (!name || !onAddSubject) return;
    onAddSubject(name);
    setNewSubject("");
  };

  const isGuest = !!currentUser?.isAnonymous;
  const accountName = currentUser?.displayName || currentUser?.email || "Your account";

  return (
    <div className="max-w-3xl pb-8">
      <PageHeader title="Settings" description="Appearance, clock, subjects and your account." />

      <Group id="appearance" title="Appearance">
        <Row title="Theme" help="Cream by default. Pick dark here if you prefer it.">
          <Segmented
            label="Theme"
            value={theme}
            onChange={setTheme}
            options={[
              { value: "light", label: "Light", icon: <Sun size={14} /> },
              { value: "dark", label: "Dark", icon: <Moon size={14} /> },
            ]}
          />
        </Row>
        {settings && (
          <Row title="Time format" help="Used for exam times and deadlines.">
            <Segmented
              label="Time format"
              value={settings.timeSystem}
              onChange={(v) => onUpdateSettings?.({ timeSystem: v })}
              options={[
                { value: "12", label: "12-hour" },
                { value: "24", label: "24-hour" },
              ]}
            />
          </Row>
        )}
        {onDurationChange && focusMinutesSelected !== undefined && (
          <Row title="Default timer length" help="The length the focus timer starts with." stacked>
            <div role="radiogroup" aria-label="Default timer length" className="flex flex-wrap gap-1.5">
              {DURATIONS.map((d) => {
                const active = focusMinutesSelected === d.mins;
                return (
                  <button
                    key={d.mins}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onDurationChange(d.mins)}
                    className={`h-9 rounded-lg border px-3 text-[13px] tabular transition-colors duration-150 ${
                      active
                        ? "border-accent/50 bg-accent-soft text-accent-text"
                        : "border-line text-ink-2 hover:bg-well hover:text-ink"
                    }`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          </Row>
        )}
      </Group>

      {onAddSubject && onDeleteSubject && (
        <Group id="subjects" title="Subjects">
          <div className="px-5 py-4">
            <p className="text-sm font-medium text-ink">Your subjects</p>
            <p className="mt-0.5 text-[13px] text-ink-3">Add the courses you are revising so papers and tasks can be grouped.</p>
            <form onSubmit={addSubject} className="mt-3 flex gap-2">
              <input
                type="text"
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                placeholder="For example, IGCSE Biology 0610"
                aria-label="New subject name"
                className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-well px-3 text-sm text-ink placeholder:text-ink-3 focus:border-accent"
              />
              <button
                type="submit"
                disabled={!newSubject.trim()}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-[13px] font-medium text-on-accent transition-colors duration-150 hover:bg-accent-hover disabled:opacity-40"
              >
                <Plus size={15} />
                Add
              </button>
            </form>
            {subjects.length > 0 ? (
              <ul className="mt-3 flex flex-wrap gap-2">
                {subjects.map((s) => (
                  <li
                    key={s}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-well pl-3 pr-1.5 text-[13px] text-ink"
                  >
                    <BookOpen size={12} className="text-ink-3" />
                    {s}
                    <button
                      type="button"
                      onClick={() => onDeleteSubject(s)}
                      aria-label={`Remove ${s}`}
                      className="grid size-6 place-items-center rounded-full text-ink-3 transition-colors duration-150 hover:bg-raised hover:text-ink"
                    >
                      <X size={13} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-[13px] text-ink-3">No subjects yet.</p>
            )}
          </div>
        </Group>
      )}

      <Group id="account" title="Account">
        {currentUser ? (
          <Row
            title={isGuest ? "Guest workspace" : accountName}
            help={isGuest ? "Your data is saved in this browser only. Sign in to keep it across devices." : currentUser?.email}
          >
            <div className="flex flex-wrap items-center gap-2">
              {isGuest && onLogin && (
                <button type="button" onClick={onLogin} className={ghostButton}>
                  <LogIn size={14} />
                  Sign in
                </button>
              )}
              {onLogout && (
                <button type="button" onClick={onLogout} className={ghostButton}>
                  <LogOut size={14} />
                  Sign out
                </button>
              )}
            </div>
          </Row>
        ) : (
          <Row title="You are not signed in" help="Sign in to keep your plan, exams and habits across devices.">
            <div className="flex flex-wrap items-center gap-2">
              {onGoogleLogin && (
                <button type="button" onClick={onGoogleLogin} disabled={isGoogleLoading} className={ghostButton}>
                  {isGoogleLoading ? "Opening Google" : "Continue with Google"}
                </button>
              )}
              {onLogin && (
                <button
                  type="button"
                  onClick={onLogin}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-[13px] font-medium text-on-accent transition-colors duration-150 hover:bg-accent-hover"
                >
                  <LogIn size={14} />
                  Sign in
                </button>
              )}
            </div>
          </Row>
        )}
      </Group>

      <Group id="help" title="Help and privacy">
        {[
          onOpenUserGuide && { icon: HelpCircle, label: "How it works", help: "A short tour of every page.", run: onOpenUserGuide },
          onOpenPrivacyPolicy && { icon: ShieldCheck, label: "Privacy policy", help: "What is stored and who processes it.", run: onOpenPrivacyPolicy },
          onOpenDnsModal && { icon: Globe, label: "Domain and sign-in setup", help: "For the site owner: connect the domain and allow sign-in.", run: onOpenDnsModal },
        ]
          .filter(Boolean)
          .map((item: any) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={item.run}
                className="flex w-full items-center gap-3 px-5 py-3.5 text-left transition-colors duration-150 hover:bg-well"
              >
                <Icon size={16} className="shrink-0 text-ink-3" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-ink">{item.label}</span>
                  <span className="block text-[13px] text-ink-3">{item.help}</span>
                </span>
                <ChevronRight size={15} className="shrink-0 text-ink-3" />
              </button>
            );
          })}
      </Group>
    </div>
  );
}
