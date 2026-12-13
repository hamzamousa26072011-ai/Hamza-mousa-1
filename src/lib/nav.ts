import type { ComponentType } from "react";
import {
  LayoutGrid,
  ListChecks,
  CalendarClock,
  CalendarCheck,
  Timer,
  GraduationCap,
  Users,
  Compass,
  Settings,
} from "lucide-react";

export interface NavTab {
  id: string;
  label: string;
  /** Longer name used in the command palette and the page title. */
  title: string;
  icon: ComponentType<{ size?: number; className?: string }>;
  /** One or two sentences about what the page is for. Used as the page description. */
  description: string;
}

/** Seven places people go every day. These sit in the top bar. */
export const PRIMARY_TABS: NavTab[] = [
  { id: "dashboard", label: "Overview", title: "Overview", icon: LayoutGrid, description: "Your day at a glance: today's tasks, your next exam, a ready focus timer and your habits in one calm page." },
  { id: "planner", label: "Planner", title: "Daily planner", icon: ListChecks, description: "Type or speak what you need to study and the planner turns it into timed tasks, with a study coach to help you order your day." },
  { id: "countdown", label: "Exams", title: "Exam countdown", icon: CalendarClock, description: "A live countdown to every exam paper, closest first, with the days, hours and minutes left and a colour that grows more urgent as the date nears." },
  { id: "habits", label: "Habits", title: "Habit tracker", icon: CalendarCheck, description: "Tick small daily routines on a 7 to 30 day grid, rate your mood and sleep, and watch your streak and success rate grow." },
  { id: "focus", label: "Focus", title: "Focus timer", icon: Timer, description: "A flip-clock focus timer and stopwatch with real paper lengths, your own durations, a full-screen mode and optional rain sound." },
  { id: "scholar", label: "Tutor", title: "AI tutor and paper checker", icon: GraduationCap, description: "Ask the AI tutor anything, or upload a past paper and mark scheme and get it marked step by step with the marks you lost explained." },
  { id: "friends", label: "Friends", title: "Friends and groups", icon: Users, description: "Share your 5-digit code, add friends and study rooms, and compare weekly focus time on a friendly leaderboard." },
];

/** Used less often. These live in the account menu and the mobile More sheet. */
export const SECONDARY_TABS: NavTab[] = [
  { id: "apps", label: "Study apps", title: "Study apps", icon: Compass, description: "Save links to the websites and tools you study with, such as calculators, past paper sites and notes, and open them in one click." },
  { id: "settings", label: "Settings", title: "Settings", icon: Settings, description: "Choose the cream or night theme, the time format and your default timer, manage subjects and your account." },
];

export const ALL_TABS: NavTab[] = [...PRIMARY_TABS, ...SECONDARY_TABS];

export const isSecondaryTab = (id: string) => SECONDARY_TABS.some((t) => t.id === id);

/** The modifier key shown on keycaps. */
export const MOD_KEY =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || "")
    ? "⌘"
    : "Ctrl";
