import React, { useMemo } from "react";
import { motion } from "motion/react";
import {
  CalendarCheck,
  CalendarClock,
  ChevronRight,
  Compass,
  GraduationCap,
  ListChecks,
  Moon,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sun,
  Sunset,
} from "lucide-react";
import { ExamItem, HabitDayLog, HabitItem, PlannerTask } from "../types";
import PageHeader from "./ui/PageHeader";
import CountUp from "./ui/CountUp";
import { PenCheckbox, PenCircle } from "./ui/pen";
import { EASE } from "../lib/motion";

interface DashboardTabProps {
  plannerTasks: PlannerTask[];
  onTogglePlannerTask: (id: string) => void;
  onStartTaskInTimer: (minutes: number, title: string) => void;
  exams: ExamItem[];
  habits: HabitItem[];
  habitLogs: Record<string, HabitDayLog>;
  onUpdateHabitLogs: (logs: Record<string, HabitDayLog>) => void;
  focusModeActive: boolean;
  focusTimeRemaining: string;
  focusMinutesSelected: number;
  onStartFocus: () => void;
  onPauseFocus?: () => void;
  onResetFocus?: () => void;
  onStopFocus: () => void;
  isPaused?: boolean;
  focusSessionsCount?: number;
  focusMinutesThisWeek?: number;
  onNavigateTab: (tab: string) => void;
  streak: number;
  subjectsCount?: number;
  themeMode?: "light" | "dark";
}

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** An exam's date and time as one local Date, or null when the date cannot be read. */
function examMoment(e: ExamItem): Date | null {
  if (!e.examDate) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(e.examDate);
  if (m) {
    const [h, min] = (e.examTime || "00:00").split(":").map((v) => parseInt(v, 10));
    return new Date(+m[1], +m[2] - 1, +m[3], Number.isFinite(h) ? h : 0, Number.isFinite(min) ? min : 0);
  }
  const d = new Date(e.examDate);
  return Number.isNaN(d.getTime()) ? null : d;
}

const formatMinutes = (mins: number) => {
  if (!mins || mins < 1) return "No estimate";
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
};

const clockToSeconds = (clock: string) => {
  const parts = clock.split(":").map((v) => parseInt(v, 10) || 0);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
};

const trimHours = (clock: string) => (clock.startsWith("00:") ? clock.slice(3) : clock);

const SLOT_ORDER: Record<string, number> = { Morning: 0, Afternoon: 1, Evening: 2 };
const SLOT_ICON = { Morning: Sun, Afternoon: Sunset, Evening: Moon } as const;

function Card({
  title,
  aside,
  children,
  index = 0,
  className = "",
}: {
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
  index?: number;
  className?: string;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.38, ease: EASE, delay: 0.04 + index * 0.05 }}
      className={`panel flex flex-col rounded-2xl border border-line bg-card p-5 sm:p-6 ${className}`}
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        {aside}
      </div>
      {children}
    </motion.section>
  );
}

function StatTile({
  label,
  value,
  hint,
  icon: Icon,
  onClick,
  index,
}: {
  label: string;
  value: React.ReactNode;
  hint: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  onClick: () => void;
  index: number;
}) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.36, ease: EASE, delay: index * 0.04 }}
      className="panel group flex min-h-[112px] flex-col justify-between rounded-2xl border border-line bg-card p-4 text-left sm:p-5"
    >
      <span className="flex items-center justify-between gap-2 text-[13px] text-ink-2">
        {label}
        <Icon size={16} className="shrink-0 text-ink-3 transition-colors duration-200 group-hover:text-accent-text" />
      </span>
      <span>
        <span className="block font-serif text-[32px] font-normal leading-none text-ink tabular">{value}</span>
        <span className="mt-1.5 block truncate text-xs text-ink-3">{hint}</span>
      </span>
    </motion.button>
  );
}

function TextLink({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1 text-[13px] text-ink-3 transition-colors duration-150 hover:text-ink"
    >
      {children}
      <ChevronRight size={14} />
    </button>
  );
}

function EmptyState({
  title,
  body,
  action,
  icon: Icon,
}: {
  title: string;
  body: string;
  action: React.ReactNode;
  icon?: React.ComponentType<{ size?: number; className?: string }>;
}) {
  if (Icon) {
    // Centred version for a large card, so the space reads as intentional.
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 rounded-xl border border-dashed border-line-strong px-6 py-10 text-center">
        <span className="grid size-11 place-items-center rounded-xl bg-well text-accent-text">
          <Icon size={20} />
        </span>
        <div>
          <p className="text-[15px] font-medium text-ink">{title}</p>
          <p className="mx-auto mt-1 max-w-[40ch] text-[13px] leading-relaxed text-ink-3">{body}</p>
        </div>
        {action}
      </div>
    );
  }
  return (
    <div className="flex flex-col items-start gap-3 py-2">
      <div>
        <p className="text-sm font-medium text-ink">{title}</p>
        <p className="mt-1 max-w-[44ch] text-[13px] leading-relaxed text-ink-3">{body}</p>
      </div>
      {action}
    </div>
  );
}

const secondaryButton =
  "inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong px-3 text-[13px] font-medium text-ink-2 transition-colors duration-150 hover:bg-well hover:text-ink";
const primaryButton =
  "inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-[13px] font-medium text-on-accent transition-colors duration-150 hover:bg-accent-hover active:scale-[0.98]";

export default function DashboardTab({
  plannerTasks,
  onTogglePlannerTask,
  onStartTaskInTimer,
  exams,
  habits,
  habitLogs,
  onUpdateHabitLogs,
  focusModeActive,
  focusTimeRemaining,
  focusMinutesSelected,
  onStartFocus,
  onPauseFocus,
  onResetFocus,
  isPaused = false,
  focusSessionsCount = 0,
  focusMinutesThisWeek = 0,
  onNavigateTab,
  streak,
}: DashboardTabProps) {
  const now = new Date();
  const todayKey = ymd(now);
  const dateTitle = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

  // ---- tasks ----
  const tasks = useMemo(() => {
    return [...plannerTasks].sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      const slot = (SLOT_ORDER[a.timeSlot] ?? 1) - (SLOT_ORDER[b.timeSlot] ?? 1);
      if (slot !== 0) return slot;
      return (a.createdAt || "").localeCompare(b.createdAt || "");
    });
  }, [plannerTasks]);
  const doneCount = plannerTasks.filter((t) => t.completed).length;
  const leftCount = plannerTasks.length - doneCount;
  const shownTasks = tasks.slice(0, 6);

  // ---- next exam ----
  const nextExam = useMemo(() => {
    const cutoff = Date.now() - 3 * 3600 * 1000;
    return (
      exams
        .filter((e) => !e.isCompleted)
        .map((e) => ({ exam: e, at: examMoment(e) }))
        .filter((x): x is { exam: ExamItem; at: Date } => !!x.at && x.at.getTime() >= cutoff)
        .sort((a, b) => a.at.getTime() - b.at.getTime())
    );
  }, [exams]);
  const upcoming = nextExam[0];
  const daysToExam = upcoming ? Math.round((startOfDay(upcoming.at) - startOfDay(now)) / 86400000) : null;
  const examWord = daysToExam === 0 ? "Today" : daysToExam === 1 ? "Tomorrow" : null;
  // Subject and paper code add information only when they differ from the exam's own name.
  const examMeta = upcoming
    ? [upcoming.exam.subject, upcoming.exam.paperCode]
        .filter((v): v is string => !!v && v !== (upcoming.exam.title || upcoming.exam.subject))
        .join(" · ")
    : "";

  // ---- habits ----
  const todayLog = habitLogs?.[todayKey];
  const habitDone = (id: string) => !!todayLog?.completedHabits?.[id];
  const habitsDoneCount = habits.filter((h) => habitDone(h.id)).length;
  const toggleHabit = (id: string) => {
    const current: HabitDayLog = habitLogs?.[todayKey] ?? { completedHabits: {} };
    onUpdateHabitLogs({
      ...habitLogs,
      [todayKey]: {
        ...current,
        completedHabits: { ...current.completedHabits, [id]: !current.completedHabits?.[id] },
      },
    });
  };

  // ---- timer ----
  const totalSeconds = Math.max(1, focusMinutesSelected * 60);
  const remainingSeconds = clockToSeconds(focusTimeRemaining);
  const elapsed = Math.min(1, Math.max(0, 1 - remainingSeconds / totalSeconds));
  const timerRunning = focusModeActive;
  const timerStarted = timerRunning || isPaused;

  // ---- header line ----
  const summary: string[] = [];
  if (plannerTasks.length > 0) {
    summary.push(leftCount === 0 ? "All tasks done" : `${leftCount} ${leftCount === 1 ? "task" : "tasks"} left`);
  }
  if (upcoming) {
    const label = upcoming.exam.title || upcoming.exam.subject || "Exam";
    summary.push(daysToExam === 0 ? `${label} today` : daysToExam === 1 ? `${label} tomorrow` : `${label} in ${daysToExam} days`);
  }

  const weekMinutes = Math.max(0, Math.round(focusMinutesThisWeek));
  const weekLabel = weekMinutes >= 60 ? `${Math.floor(weekMinutes / 60)}h ${weekMinutes % 60}m` : `${weekMinutes}m`;

  return (
    <div className="flex w-full flex-col">
      <PageHeader
        title={dateTitle}
        description={summary.length ? summary.join("  ·  ") : "Add tasks and exams and your day shows up here"}
        actions={
          <button type="button" onClick={() => onNavigateTab("planner")} className={primaryButton}>
            <Plus size={15} />
            Add tasks
          </button>
        }
      />

      {/* At a glance */}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatTile
          index={0}
          label="Tasks today"
          icon={ListChecks}
          value={plannerTasks.length ? `${doneCount}/${plannerTasks.length}` : "0"}
          hint={plannerTasks.length ? (leftCount ? `${leftCount} left to do` : "All done") : "Nothing planned yet"}
          onClick={() => onNavigateTab("planner")}
        />
        <StatTile
          index={1}
          label="Next exam"
          icon={CalendarClock}
          value={daysToExam === null ? "–" : examWord ?? daysToExam}
          hint={upcoming ? (examWord ? (upcoming.exam.title || upcoming.exam.subject || "Exam") : `days to ${upcoming.exam.title || upcoming.exam.subject || "your exam"}`) : "No exam added"}
          onClick={() => onNavigateTab("countdown")}
        />
        <StatTile
          index={2}
          label="Focus this week"
          icon={Play}
          value={weekLabel}
          hint={`${focusSessionsCount} ${focusSessionsCount === 1 ? "session" : "sessions"}`}
          onClick={() => onNavigateTab("focus")}
        />
        <StatTile
          index={3}
          label="Day streak"
          icon={CalendarCheck}
          value={<CountUp value={streak} />}
          hint={streak ? "Keep it going today" : "Study today to start one"}
          onClick={() => onNavigateTab("habits")}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Today's tasks */}
        <Card
          title="Today"
          index={0}
          className="lg:col-span-7"
          aside={
            plannerTasks.length > 0 ? (
              <span className="text-[13px] text-ink-3 tabular">
                {doneCount} of {plannerTasks.length} done
              </span>
            ) : null
          }
        >
          {plannerTasks.length === 0 ? (
            <EmptyState
              icon={ListChecks}
              title="Nothing planned yet"
              body="Type or speak what you need to study. The planner splits it into tasks and fits them into your day."
              action={
                <button type="button" onClick={() => onNavigateTab("planner")} className={primaryButton}>
                  <Plus size={15} />
                  Plan your day
                </button>
              }
            />
          ) : (
            <>
              <div className="mb-1 h-1 overflow-hidden rounded-full bg-well" aria-hidden="true">
                <motion.div
                  className="h-full origin-left rounded-full bg-accent"
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: plannerTasks.length ? doneCount / plannerTasks.length : 0 }}
                  transition={{ duration: 0.5, ease: EASE }}
                />
              </div>
              <ul className="divide-y divide-line">
                {shownTasks.map((t) => {
                  const SlotIcon = SLOT_ICON[t.timeSlot] ?? Sunset;
                  return (
                    <motion.li
                      layout="position"
                      transition={{ duration: 0.3, ease: EASE }}
                      key={t.id}
                      className="flex min-h-[56px] items-center gap-3 py-2.5"
                    >
                      <PenCheckbox
                        checked={t.completed}
                        onChange={() => onTogglePlannerTask(t.id)}
                        label={`Mark ${t.title} as ${t.completed ? "not done" : "done"}`}
                      />
                      <div className="min-w-0 flex-1">
                        <p
                          className={`truncate text-[15px] transition-colors duration-200 ${
                            t.completed ? "text-ink-3 line-through decoration-ink-3/60" : "text-ink"
                          }`}
                        >
                          {t.title}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-3">
                          <SlotIcon size={12} />
                          <span>{t.timeSlot}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular">{formatMinutes(t.estimatedMinutes)}</span>
                          {t.priority === "high" && !t.completed && <span className="ml-1 text-warn-text">High priority</span>}
                        </p>
                      </div>
                      {!t.completed && t.estimatedMinutes > 0 && (
                        <button
                          type="button"
                          onClick={() => onStartTaskInTimer(t.estimatedMinutes, t.title)}
                          className={secondaryButton}
                          aria-label={`Start ${t.title} in the timer`}
                        >
                          <Play size={13} />
                          Start
                        </button>
                      )}
                    </motion.li>
                  );
                })}
              </ul>
              {tasks.length > shownTasks.length && (
                <div className="mt-2 border-t border-line pt-3">
                  <TextLink onClick={() => onNavigateTab("planner")}>See all {tasks.length} in the planner</TextLink>
                </div>
              )}
            </>
          )}
        </Card>

        <div className="flex flex-col gap-5 lg:col-span-5">
          {/* Next exam */}
          <Card
            title="Next exam"
            index={1}
            aside={
              nextExam.length > 1 ? (
                <TextLink onClick={() => onNavigateTab("countdown")}>{nextExam.length} upcoming</TextLink>
              ) : null
            }
          >
            {upcoming && daysToExam !== null ? (
              <div className="flex items-center gap-6">
                <div className="flex shrink-0 flex-col items-center">
                  <PenCircle className="min-w-[96px]">
                    <span className="font-serif text-[48px] font-normal leading-none text-ink">
                      {examWord ? examWord : <CountUp value={daysToExam} />}
                    </span>
                  </PenCircle>
                  {!examWord && <span className="mt-2 text-xs text-ink-3">{daysToExam === 1 ? "day" : "days"} to go</span>}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-medium text-ink">{upcoming.exam.title || upcoming.exam.subject}</p>
                  {examMeta && <p className="mt-1 truncate text-[13px] text-ink-2">{examMeta}</p>}
                  <p className="mt-1 text-[13px] text-ink-3 tabular">
                    {upcoming.at.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
                    {upcoming.exam.examTime ? `, ${upcoming.exam.examTime}` : ""}
                  </p>
                </div>
              </div>
            ) : (
              <EmptyState
                title="No exam on the calendar"
                body="Add your exam dates and the countdown starts here."
                action={
                  <button type="button" onClick={() => onNavigateTab("countdown")} className={secondaryButton}>
                    <CalendarClock size={15} />
                    Add an exam
                  </button>
                }
              />
            )}
          </Card>

          {/* Timer */}
          <Card
            title="Focus timer"
            index={2}
            aside={<span className="text-[13px] text-ink-3 tabular">{focusMinutesSelected} min session</span>}
          >
            <div className="flex items-end justify-between gap-4">
              <p
                className="font-timer text-[44px] font-medium leading-none tracking-[-0.02em] text-ink tabular"
                aria-live="off"
              >
                {trimHours(focusTimeRemaining)}
              </p>
              <div className="flex items-center gap-2">
                {timerStarted && onResetFocus && (
                  <button type="button" onClick={onResetFocus} className={secondaryButton} aria-label="Reset the timer">
                    <RotateCcw size={14} />
                    Reset
                  </button>
                )}
                {timerRunning ? (
                  <button type="button" onClick={onPauseFocus} className={secondaryButton}>
                    <Pause size={14} />
                    Pause
                  </button>
                ) : (
                  <button type="button" onClick={onStartFocus} className={primaryButton}>
                    <Play size={14} />
                    {isPaused ? "Resume" : "Start"}
                  </button>
                )}
              </div>
            </div>
            <div className="mt-4 h-1 overflow-hidden rounded-full bg-well" aria-hidden="true">
              <motion.div
                className="h-full origin-left rounded-full bg-accent"
                animate={{ scaleX: elapsed }}
                transition={{ duration: 0.4, ease: EASE }}
              />
            </div>
          </Card>
        </div>

        {/* Habits today */}
        <Card
          title="Habits today"
          index={3}
          className="lg:col-span-7"
          aside={
            habits.length > 0 ? (
              <span className="text-[13px] text-ink-3 tabular">
                {habitsDoneCount} of {habits.length}
              </span>
            ) : null
          }
        >
          {habits.length === 0 ? (
            <EmptyState
              title="No habits yet"
              body="Pick a few small things to repeat every day and tick them off here."
              action={
                <button type="button" onClick={() => onNavigateTab("habits")} className={secondaryButton}>
                  <CalendarCheck size={15} />
                  Add habits
                </button>
              }
            />
          ) : (
            <>
              <ul className="divide-y divide-line">
                {habits.slice(0, 6).map((h) => (
                  <li key={h.id} className="flex min-h-[48px] items-center gap-3 py-2">
                    <PenCheckbox
                      checked={habitDone(h.id)}
                      onChange={() => toggleHabit(h.id)}
                      label={`Mark ${h.name} as ${habitDone(h.id) ? "not done" : "done"} today`}
                    />
                    <span
                      className={`min-w-0 flex-1 truncate text-[15px] transition-colors duration-200 ${
                        habitDone(h.id) ? "text-ink-3" : "text-ink"
                      }`}
                    >
                      {h.name}
                    </span>
                  </li>
                ))}
              </ul>
              {habits.length > 6 && (
                <div className="mt-2 border-t border-line pt-3">
                  <TextLink onClick={() => onNavigateTab("habits")}>All {habits.length} habits</TextLink>
                </div>
              )}
            </>
          )}
        </Card>

        {/* Quick links */}
        <Card title="Jump to" index={4} className="lg:col-span-5">
          <ul className="grid grid-cols-2 gap-2">
            {[
              { id: "scholar", label: "Mark a past paper", icon: GraduationCap },
              { id: "countdown", label: "Exam countdown", icon: CalendarClock },
              { id: "habits", label: "Habit tracker", icon: CalendarCheck },
              { id: "apps", label: "Study apps", icon: Compass },
            ].map((l) => {
              const Icon = l.icon;
              return (
                <li key={l.id}>
                  <button
                    type="button"
                    onClick={() => onNavigateTab(l.id)}
                    className="flex min-h-[72px] w-full flex-col items-start justify-between gap-2 rounded-xl border border-line bg-well/60 p-3 text-left text-[13px] font-medium text-ink-2 transition-colors duration-150 hover:border-line-strong hover:bg-well hover:text-ink"
                  >
                    <Icon size={16} className="shrink-0 text-accent-text" />
                    <span className="w-full truncate">{l.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
    </div>
  );
}
