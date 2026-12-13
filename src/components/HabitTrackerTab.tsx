import React, { useState, useMemo, useEffect } from "react";
import { 
  Plus, 
  Check, 
  RotateCcw, 
  Trash2, 
  Calendar, 
  ChevronLeft, 
  ChevronRight, 
  CheckCircle2, 
  TrendingUp, 
  Moon, 
  Smile, 
  X, 
  BarChart3,
  Target,
  LayoutList,
  Table2,
  Cloud,
  HardDrive
} from "lucide-react";
import { HabitItem, HabitDayLog } from "../types";
import HabitCompletionChart from "./HabitCompletionChart";
import PageHeader from "./ui/PageHeader";
import ConfirmDialog from "./ui/ConfirmDialog";
import { isCloudAccount } from "../lib/account";

interface HabitTrackerTabProps {
  habits: HabitItem[];
  habitLogs: Record<string, HabitDayLog>;
  startDate: string;
  themeMode?: "light" | "dark";
  currentUser?: any;
  onUpdateHabits: (habits: HabitItem[]) => void;
  onUpdateLogs: (logs: Record<string, HabitDayLog>) => void;
  onUpdateStartDate: (startDate: string) => void;
  onSaveNotice?: (msg: string) => void;
}

export default function HabitTrackerTab({
  habits,
  habitLogs,
  startDate,
  themeMode = "dark",
  currentUser,
  onUpdateHabits,
  onUpdateLogs,
  onUpdateStartDate,
  onSaveNotice
}: HabitTrackerTabProps) {
  const isLight = themeMode === "light";

  // Duration range preset: 7, 14, 21, or 30 days
  const [rangeDays, setRangeDays] = useState<7 | 14 | 21 | 30>(14);
  // Presentation mode: "auto" uses compact on mobile & matrix on desktop, or user can explicitly pick
  const [viewMode, setViewMode] = useState<"matrix" | "daily">("matrix");
  const [selectedDayStr, setSelectedDayStr] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });

  const [showAddModal, setShowAddModal] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [habitPendingDelete, setHabitPendingDelete] = useState<HabitItem | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<{
    label: string;
    habits: HabitItem[];
    logs: Record<string, HabitDayLog>;
  } | null>(null);
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving">("saved");

  // New Habit form state
  const [newHabitName, setNewHabitName] = useState("");
  const [newHabitEmoji, setNewHabitEmoji] = useState("📖");
  const [newHabitColor, setNewHabitColor] = useState("#5F55C8");

  // Accessible Rating Modal state for Mood & Sleep
  const [ratingModal, setRatingModal] = useState<{
    type: "mood" | "sleep";
    dateStr: string;
    dayLabel: string;
  } | null>(null);

  const emojiOptions = ["📖", "✍️", "🧠", "🎯", "📐", "🧪", "💧", "🧘", "🏃", "⚡"];
  const colorOptions = [
    { name: "Violet", hex: "#5F55C8" },
    { name: "Emerald", hex: "#10B981" },
    { name: "Sky", hex: "#0EA5E9" },
    { name: "Amber", hex: "#F59E0B" },
    { name: "Rose", hex: "#F43F5E" },
    { name: "Slate", hex: "#64748B" }
  ];

  // Close modals on Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (ratingModal) setRatingModal(null);
        if (showAddModal) setShowAddModal(false);
        if (showClearConfirm) setShowClearConfirm(false);
        if (habitPendingDelete) setHabitPendingDelete(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [ratingModal, showAddModal, showClearConfirm, habitPendingDelete]);

  const formatYMD = (date: Date): string => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  };

  const todayStr = useMemo(() => formatYMD(new Date()), []);

  // Compute the array of dates for the selected period
  const daysList = useMemo(() => {
    const list: {
      date: Date;
      dateStr: string;
      dayIndex: number;
      dayOfWeek: string;
      dayNum: number;
      monthShort: string;
      isToday: boolean;
      weekNum: number;
    }[] = [];

    const anchor = startDate ? new Date(startDate + "T00:00:00") : new Date();
    if (isNaN(anchor.getTime())) {
      anchor.setTime(Date.now());
    }

    const weekDays = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

    for (let i = 0; i < rangeDays; i++) {
      const d = new Date(anchor);
      d.setDate(anchor.getDate() + i);
      const dStr = formatYMD(d);
      const isToday = dStr === todayStr;
      const weekNum = Math.floor(i / 7) + 1;

      list.push({
        date: d,
        dateStr: dStr,
        dayIndex: i + 1,
        dayOfWeek: weekDays[d.getDay()],
        dayNum: d.getDate(),
        monthShort: d.toLocaleDateString("en-US", { month: "short" }),
        isToday,
        weekNum
      });
    }

    return list;
  }, [startDate, rangeDays, todayStr]);

  // Ensure selectedDayStr is within daysList when switching to daily view
  useEffect(() => {
    if (daysList.length > 0 && !daysList.some((d) => d.dateStr === selectedDayStr)) {
      const todayEntry = daysList.find((d) => d.isToday) || daysList[0];
      setSelectedDayStr(todayEntry.dateStr);
    }
  }, [daysList, selectedDayStr]);

  // Weeks breakdown for header grouping
  const weeksGrouped = useMemo(() => {
    const groups: { weekNum: number; count: number; startIdx: number }[] = [];
    let currentWeek = -1;
    let count = 0;
    let startIdx = 0;

    daysList.forEach((item, index) => {
      if (item.weekNum !== currentWeek) {
        if (currentWeek !== -1) {
          groups.push({ weekNum: currentWeek, count, startIdx });
        }
        currentWeek = item.weekNum;
        count = 1;
        startIdx = index;
      } else {
        count++;
      }
    });

    if (currentWeek !== -1) {
      groups.push({ weekNum: currentWeek, count, startIdx });
    }

    return groups;
  }, [daysList]);

  // Mathematically consistent period metrics
  const stats = useMemo(() => {
    const totalPossible = habits.length * daysList.length;
    let completedCount = 0;
    let todayCompleted = 0;
    const todayTotal = habits.length;
    let loggedWellnessDays = 0;

    const dailyCompletions: {
      dateStr: string;
      dayIndex: number;
      count: number;
      percentage: number;
      isToday: boolean;
      mood?: number;
      sleep?: number;
    }[] = [];

    daysList.forEach((d) => {
      const log = habitLogs[d.dateStr];
      let dayCompleted = 0;
      if (log && log.completedHabits) {
        habits.forEach((h) => {
          if (log.completedHabits[h.id]) {
            dayCompleted++;
          }
        });
      }

      if (log?.mood !== undefined || log?.sleep !== undefined) {
        loggedWellnessDays++;
      }

      completedCount += dayCompleted;
      if (d.isToday) {
        todayCompleted = dayCompleted;
      }

      dailyCompletions.push({
        dateStr: d.dateStr,
        dayIndex: d.dayIndex,
        count: dayCompleted,
        percentage: habits.length > 0 ? Math.round((dayCompleted / habits.length) * 100) : 0,
        isToday: d.isToday,
        mood: log?.mood,
        sleep: log?.sleep
      });
    });

    const completionRate = totalPossible > 0 ? Math.round((completedCount / totalPossible) * 100) : 0;
    const remaining = Math.max(0, totalPossible - completedCount);

    return {
      totalPossible,
      completedCount,
      remaining,
      completionRate,
      todayCompleted,
      todayTotal,
      loggedWellnessDays,
      dailyCompletions
    };
  }, [habits, habitLogs, daysList]);

  const notifySaved = (msg?: string) => {
    setSaveStatus("saving");
    setTimeout(() => {
      setSaveStatus("saved");
      if (onSaveNotice && msg) onSaveNotice(msg);
    }, 250);
  };

  // Toggle habit checkbox for a specific date
  const handleToggleHabit = (habitId: string, dateStr: string) => {
    const currentLog = habitLogs[dateStr] || { completedHabits: {} };
    const currentlyChecked = !!currentLog.completedHabits?.[habitId];

    const updatedLog: HabitDayLog = {
      ...currentLog,
      completedHabits: {
        ...(currentLog.completedHabits || {}),
        [habitId]: !currentlyChecked
      }
    };

    onUpdateLogs({
      ...habitLogs,
      [dateStr]: updatedLog
    });
    notifySaved();
  };

  // Mark all habits completed for today
  const handleCheckToday = () => {
    if (habits.length === 0) return;
    setUndoSnapshot({
      label: "Marked all of today's habits complete",
      habits: [...habits],
      logs: JSON.parse(JSON.stringify(habitLogs))
    });

    const currentLog = habitLogs[todayStr] || { completedHabits: {} };
    const allChecked: Record<string, boolean> = { ...(currentLog.completedHabits || {}) };
    habits.forEach((h) => {
      allChecked[h.id] = true;
    });

    onUpdateLogs({
      ...habitLogs,
      [todayStr]: {
        ...currentLog,
        completedHabits: allChecked
      }
    });
    notifySaved("All habits for today marked complete.");
  };

  // Set anchor start date to today
  const handleStartFromToday = () => {
    onUpdateStartDate(todayStr);
    notifySaved("Tracking period anchored to today.");
  };

  // Clear all checks for the active duration (with Undo snapshot)
  const handleClearData = () => {
    setUndoSnapshot({
      label: `Cleared checkmarks for the ${rangeDays}-day period`,
      habits: [...habits],
      logs: JSON.parse(JSON.stringify(habitLogs))
    });

    const newLogs = { ...habitLogs };
    daysList.forEach((d) => {
      delete newLogs[d.dateStr];
    });
    onUpdateLogs(newLogs);
    setShowClearConfirm(false);
    notifySaved();
  };

  // Add a new custom habit
  const handleAddHabit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHabitName.trim()) return;

    const newHabit: HabitItem = {
      id: `habit_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      name: newHabitName.trim(),
      emoji: newHabitEmoji || "📖",
      color: newHabitColor || "#5F55C8",
      createdAt: new Date().toISOString()
    };

    onUpdateHabits([...habits, newHabit]);
    setNewHabitName("");
    setShowAddModal(false);
    notifySaved(`Added habit "${newHabit.name}".`);
  };

  // Confirm delete habit (with Undo snapshot)
  const handleConfirmDeleteHabit = () => {
    if (!habitPendingDelete) return;
    setUndoSnapshot({
      label: `Deleted habit "${habitPendingDelete.name}"`,
      habits: [...habits],
      logs: JSON.parse(JSON.stringify(habitLogs))
    });
    onUpdateHabits(habits.filter((h) => h.id !== habitPendingDelete.id));
    setHabitPendingDelete(null);
    notifySaved();
  };

  const handleUndoLastAction = () => {
    if (!undoSnapshot) return;
    onUpdateHabits(undoSnapshot.habits);
    onUpdateLogs(undoSnapshot.logs);
    setUndoSnapshot(null);
    notifySaved("Restored previous habit state.");
  };

  // Update Mood or Sleep rating (1–10)
  const handleSetRating = (type: "mood" | "sleep", dateStr: string, val: number | undefined) => {
    const currentLog = habitLogs[dateStr] || { completedHabits: {} };
    const updatedLog: HabitDayLog = {
      ...currentLog,
      [type]: val
    };
    onUpdateLogs({
      ...habitLogs,
      [dateStr]: updatedLog
    });
    setRatingModal(null);
    notifySaved();
  };

  const handlePrevDay = () => {
    const cur = startDate ? new Date(startDate + "T00:00:00") : new Date();
    cur.setDate(cur.getDate() - 1);
    onUpdateStartDate(formatYMD(cur));
  };

  const handleNextDay = () => {
    const cur = startDate ? new Date(startDate + "T00:00:00") : new Date();
    cur.setDate(cur.getDate() + 1);
    onUpdateStartDate(formatYMD(cur));
  };

  const formattedAnchorDate = useMemo(() => {
    const d = startDate ? new Date(startDate + "T00:00:00") : new Date();
    if (isNaN(d.getTime())) return "Starts today";
    const month = d.toLocaleDateString("en-US", { month: "short" });
    return `Day 1: ${month} ${d.getDate()}`;
  }, [startDate]);



  const activeDayItem = useMemo(() => {
    return daysList.find((d) => d.dateStr === selectedDayStr) || daysList.find((d) => d.isToday) || daysList[0];
  }, [daysList, selectedDayStr]);

  // Guests and local sandbox accounts keep their data on this device only.
  const cloudSynced = isCloudAccount(currentUser);

  return (
    <div className={`space-y-6 pb-12 ${isLight ? "text-ink" : "text-ink"}`}>
      {/* Header & Storage Status */}
      <PageHeader
        title="Habits"
        description="Pick a few small routines, tick them off each day, and log your mood and sleep to see what helps."
        actions={
          <>
            <span className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-[13px] text-ink-2">
              {cloudSynced ? <Cloud size={14} /> : <HardDrive size={14} />}
              {saveStatus === "saving" ? "Saving" : cloudSynced ? "Synced to your account" : "Saved on this device"}
            </span>
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-[13px] font-medium text-on-accent transition-colors duration-150 hover:bg-accent-hover active:scale-[0.98]"
            >
              <Plus size={15} />
              Add habit
            </button>
          </>
        }
      />

      {/* Undo Banner */}
      {undoSnapshot && (
        <div
          role="region"
          aria-label="Undo habit action"
          className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
            isLight
              ? "bg-warn-soft border-warn/50 text-warn-text"
              : "bg-warn/15 border-warn/30 text-warn-text"
          }`}
        >
          <span>{undoSnapshot.label}.</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleUndoLastAction}
              className="px-3 py-1 rounded-lg font-semibold border border-current hover:bg-black/5 flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw size={12} />
              <span>Undo</span>
            </button>
            <button
              type="button"
              onClick={() => setUndoSnapshot(null)}
              aria-label="Dismiss undo notice"
              className="p-1 rounded hover:bg-black/5 cursor-pointer"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {/* 1. HABIT COMPLETION SUMMARY CHART (RECHARTS - LAST 7 DAYS TREND) */}
      <HabitCompletionChart
        habits={habits}
        habitLogs={habitLogs}
        themeMode={themeMode}
      />

      {/* PERIOD SUMMARY METRICS */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div
          className={`rounded-2xl border p-4 flex flex-col justify-between ${
            isLight ? "bg-card border-line" : "bg-well border-line"
          }`}
        >
          <span className={`text-xs font-medium ${isLight ? "text-ink-3" : "text-ink-2"}`}>
            Period goal
          </span>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono tabular-nums">{stats.totalPossible}</span>
            <span className={`text-xs ${isLight ? "text-ink-3" : "text-ink-2"}`}>
              {habits.length} × {rangeDays}d
            </span>
          </div>
        </div>

        <div
          className={`rounded-2xl border p-4 flex flex-col justify-between ${
            isLight ? "bg-well border-warn/30" : "bg-accent/15 border-accent/35"
          }`}
        >
          <span className={`text-xs font-semibold ${isLight ? "text-accent-text" : "text-accent-text"}`}>
            Completed
          </span>
          <div className="mt-2 flex items-baseline justify-between">
            <span className={`text-2xl font-bold font-mono tabular-nums ${isLight ? "text-accent-text" : "text-accent-text"}`}>
              {stats.completedCount}
            </span>
            <span className="text-xs font-mono font-semibold">{stats.completionRate}%</span>
          </div>
        </div>

        <div
          className={`rounded-2xl border p-4 flex flex-col justify-between ${
            isLight ? "bg-card border-line" : "bg-well border-line"
          }`}
        >
          <span className={`text-xs font-medium ${isLight ? "text-ink-3" : "text-ink-2"}`}>
            Remaining
          </span>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono tabular-nums">{stats.remaining}</span>
            <span className={`text-xs ${isLight ? "text-ink-3" : "text-ink-2"}`}>ticks left</span>
          </div>
        </div>

        <div
          className={`rounded-2xl border p-4 flex flex-col justify-between ${
            isLight ? "bg-card border-line" : "bg-well border-line"
          }`}
        >
          <span className={`text-xs font-medium ${isLight ? "text-ink-3" : "text-ink-2"}`}>
            Today&apos;s progress
          </span>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold font-mono tabular-nums">
              {stats.todayCompleted}/{stats.todayTotal}
            </span>
            <span className={`text-xs ${isLight ? "text-ok-text" : "text-ok-text"}`}>
              today
            </span>
          </div>
        </div>
      </div>

      {/* 2. TOOLBAR: Period Controls, Date Navigation, View Switcher, Quick Actions */}
      <div
        className={`rounded-2xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
          isLight ? "bg-card border-line" : "bg-well border-line"
        }`}
      >
        {/* Left Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Day 1 Anchor Stepper */}
          <div
            className={`flex items-center border rounded-xl overflow-hidden ${
              isLight ? "border-line bg-well" : "border-line bg-raised"
            }`}
          >
            <button
              type="button"
              onClick={handlePrevDay}
              aria-label="Move start date back one day"
              title="Previous start day"
              className="p-2 hover:bg-black/5 dark:hover:bg-ink/5 transition-colors cursor-pointer"
            >
              <ChevronLeft size={15} />
            </button>
            <div className="px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5">
              <Calendar size={13} className={isLight ? "text-accent-text" : "text-accent-text"} />
              <span>{formattedAnchorDate}</span>
            </div>
            <button
              type="button"
              onClick={handleNextDay}
              aria-label="Move start date forward one day"
              title="Next start day"
              className="p-2 hover:bg-black/5 dark:hover:bg-ink/5 transition-colors cursor-pointer"
            >
              <ChevronRight size={15} />
            </button>
          </div>

          {/* Period Presets (7D, 14D, 21D, 30D) */}
          <div
            role="group"
            aria-label="Tracking period length"
            className={`flex items-center border rounded-xl p-1 ${
              isLight ? "bg-well border-line" : "bg-raised border-line"
            }`}
          >
            {([7, 14, 21, 30] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRangeDays(r)}
                aria-pressed={rangeDays === r}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  rangeDays === r
                    ? isLight
                      ? "bg-card text-ink shadow-2xs"
                      : "bg-well text-ink shadow-2xs"
                    : isLight
                    ? "text-ink-3 hover:text-ink"
                    : "text-ink-2 hover:text-ink"
                }`}
              >
                {r} days
              </button>
            ))}
          </div>

          {/* Layout View Switcher: Full Matrix vs Daily Focus View */}
          <div
            role="group"
            aria-label="Habit layout view"
            className={`flex items-center border rounded-xl p-1 ${
              isLight ? "bg-well border-line" : "bg-raised border-line"
            }`}
          >
            <button
              type="button"
              onClick={() => setViewMode("matrix")}
              aria-pressed={viewMode === "matrix"}
              className={`px-2.5 py-1 text-xs font-semibold rounded-lg flex items-center gap-1 transition-colors cursor-pointer ${
                viewMode === "matrix"
                  ? isLight
                    ? "bg-card text-ink shadow-2xs"
                    : "bg-well text-ink shadow-2xs"
                  : isLight
                  ? "text-ink-3 hover:text-ink"
                  : "text-ink-2 hover:text-ink"
              }`}
            >
              <Table2 size={13} />
              <span>Grid</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("daily")}
              aria-pressed={viewMode === "daily"}
              className={`px-2.5 py-1 text-xs font-semibold rounded-lg flex items-center gap-1 transition-colors cursor-pointer ${
                viewMode === "daily"
                  ? isLight
                    ? "bg-card text-ink shadow-2xs"
                    : "bg-well text-ink shadow-2xs"
                  : isLight
                  ? "text-ink-3 hover:text-ink"
                  : "text-ink-2 hover:text-ink"
              }`}
            >
              <LayoutList size={13} />
              <span>Checklist</span>
            </button>
          </div>
        </div>

        {/* Right Actions: Check Today, Start from Today, Clear */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCheckToday}
            disabled={habits.length === 0}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
              isLight
                ? "bg-well hover:bg-raised border-line text-ink"
                : "bg-raised hover:bg-raised border-line text-ink"
            }`}
          >
            <Check size={13} className="text-ok-text" />
            <span>Tick all today</span>
          </button>

          <button
            type="button"
            onClick={handleStartFromToday}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors flex items-center gap-1.5 cursor-pointer ${
              startDate === todayStr
                ? isLight
                  ? "bg-well border-warn/30 text-accent-text"
                  : "bg-accent/20 border-accent/40 text-accent-text"
                : isLight
                ? "bg-well hover:bg-raised border-line text-ink"
                : "bg-raised hover:bg-raised border-line text-ink"
            }`}
          >
            <RotateCcw size={13} />
            <span>Start from today</span>
          </button>

          <button
            type="button"
            onClick={() => setShowClearConfirm(true)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
              isLight
                ? "border-line text-ink-3 hover:text-bad-text hover:border-bad/30 hover:bg-bad-soft"
                : "border-line text-ink-2 hover:text-bad-text hover:border-bad/40 hover:bg-bad/10"
            }`}
          >
            Clear period
          </button>
        </div>
      </div>

      {/* =========================================================================
          VIEW A: DAILY CHECKLIST VIEW (Mobile-friendly & focused day view)
      ========================================================================= */}
      {viewMode === "daily" && activeDayItem && (
        <div
          className={`rounded-2xl border p-5 space-y-5 ${
            isLight ? "bg-card border-line" : "bg-well border-line"
          }`}
        >
          {/* Day Selector Strip */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">
                Day {activeDayItem.dayIndex}: {activeDayItem.dayOfWeek}, {activeDayItem.monthShort} {activeDayItem.dayNum}
                {activeDayItem.isToday ? " (Today)" : ""}
              </h3>
              <span className={`text-xs font-mono ${isLight ? "text-ink-3" : "text-ink-2"}`}>
                Select any day below
              </span>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-2">
              {daysList.map((d) => {
                const isSelected = d.dateStr === activeDayItem.dateStr;
                return (
                  <button
                    key={d.dateStr}
                    type="button"
                    onClick={() => setSelectedDayStr(d.dateStr)}
                    aria-pressed={isSelected}
                    className={`min-w-[52px] py-2 px-2 rounded-xl border text-center transition-colors shrink-0 cursor-pointer ${
                      isSelected
                        ? isLight
                          ? "bg-accent border-accent text-on-accent"
                          : "bg-accent border-accent/50 text-on-accent"
                        : d.isToday
                        ? isLight
                          ? "bg-well border-warn/30 text-accent-text"
                          : "bg-accent/15 border-accent/40 text-accent-text"
                        : isLight
                        ? "bg-well border-line text-ink"
                        : "bg-raised border-line text-ink"
                    }`}
                  >
                    <span className="block text-xs opacity-80">{d.dayOfWeek}</span>
                    <span className="block text-xs font-bold font-mono">{d.dayNum}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Habits Checklist for Selected Day */}
          <div className="space-y-2">
            {habits.map((habit) => {
              const isChecked = !!habitLogs[activeDayItem.dateStr]?.completedHabits?.[habit.id];
              return (
                <div
                  key={habit.id}
                  className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                    isLight ? "bg-well border-line" : "bg-raised border-line"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleToggleHabit(habit.id, activeDayItem.dateStr)}
                    aria-pressed={isChecked}
                    aria-label={`${habit.name} on ${activeDayItem.dateStr}: ${isChecked ? "Completed" : "Not completed"}`}
                    className="flex items-center gap-3 flex-1 text-left cursor-pointer min-h-[40px]"
                  >
                    <span
                      className={`w-6 h-6 rounded-lg border flex items-center justify-center transition-colors shrink-0 ${
                        isChecked
                          ? "text-ink border-transparent"
                          : isLight
                          ? "bg-card border-line"
                          : "bg-card border-line"
                      }`}
                      style={{ backgroundColor: isChecked ? habit.color || "#5F55C8" : undefined }}
                    >
                      {isChecked && <Check size={14} strokeWidth={3} />}
                    </span>
                    <span className="text-base shrink-0">{habit.emoji}</span>
                    <span className={`text-sm font-semibold ${isChecked ? "line-through opacity-75" : ""}`}>
                      {habit.name}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setHabitPendingDelete(habit)}
                    aria-label={`Delete habit ${habit.name}`}
                    className={`p-2 rounded-lg cursor-pointer ${
                      isLight
                        ? "text-ink-3 hover:text-bad-text hover:bg-bad-soft"
                        : "text-ink-2 hover:text-bad-text hover:bg-bad/15"
                    }`}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Mood & Sleep Controls for Selected Day */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-inherit">
            <button
              type="button"
              onClick={() =>
                setRatingModal({
                  type: "mood",
                  dateStr: activeDayItem.dateStr,
                  dayLabel: `${activeDayItem.dayOfWeek}, ${activeDayItem.monthShort} ${activeDayItem.dayNum}`
                })
              }
              className={`p-3.5 rounded-xl border flex items-center justify-between cursor-pointer ${
                isLight ? "bg-well border-line" : "bg-raised border-line"
              }`}
            >
              <span className="flex items-center gap-2 text-xs font-semibold">
                <Smile size={16} className="text-warn-text" />
                <span>Mood Rating (1–10)</span>
              </span>
              <span className="font-mono text-xs font-bold">
                {habitLogs[activeDayItem.dateStr]?.mood !== undefined
                  ? `${habitLogs[activeDayItem.dateStr]?.mood} / 10`
                  : "Set rating"}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                setRatingModal({
                  type: "sleep",
                  dateStr: activeDayItem.dateStr,
                  dayLabel: `${activeDayItem.dayOfWeek}, ${activeDayItem.monthShort} ${activeDayItem.dayNum}`
                })
              }
              className={`p-3.5 rounded-xl border flex items-center justify-between cursor-pointer ${
                isLight ? "bg-well border-line" : "bg-raised border-line"
              }`}
            >
              <span className="flex items-center gap-2 text-xs font-semibold">
                <Moon size={16} className={isLight ? "text-accent-text" : "text-accent-text"} />
                <span>Sleep Quality (1–10)</span>
              </span>
              <span className="font-mono text-xs font-bold">
                {habitLogs[activeDayItem.dateStr]?.sleep !== undefined
                  ? `${habitLogs[activeDayItem.dateStr]?.sleep} / 10`
                  : "Set rating"}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* =========================================================================
          VIEW B: FULL HABIT MATRIX TABLE (Confined Horizontal Scroll + Sticky Column)
      ========================================================================= */}
      {viewMode === "matrix" && (
        <div
          className={`rounded-2xl border overflow-hidden ${
            isLight ? "bg-card border-line" : "bg-well border-line"
          }`}
        >
          {/* Mobile Hint / Scroll Affordance Bar */}
          <div
            className={`px-4 py-2 border-b text-xs flex items-center justify-between gap-2 ${
              isLight
                ? "bg-well border-line text-ink-3"
                : "bg-raised border-line text-ink-2"
            }`}
          >
            <span>Click a box to tick or untick that day. Click Mood or Sleep to rate it from 1 to 10.</span>
            <span className="font-mono text-xs shrink-0">Scroll sideways for more days</span>
          </div>

          <div className="overflow-x-auto max-w-full">
            <table className="w-full border-collapse text-left min-w-[680px]">
              <thead>
                {/* Week Header */}
                <tr
                  className={`border-b text-xs font-bold uppercase tracking-wider ${
                    isLight
                      ? "bg-well text-ink border-line"
                      : "bg-card text-ink border-line"
                  }`}
                >
                  <th
                    scope="col"
                    className={`sticky left-0 z-20 px-4 py-2.5 min-w-[200px] md:min-w-[230px] border-r ${
                      isLight ? "bg-well border-line" : "bg-card border-line"
                    }`}
                  >
                    Habit
                  </th>
                  {weeksGrouped.map((w) => (
                    <th
                      key={w.weekNum}
                      colSpan={w.count}
                      scope="colgroup"
                      className={`px-2 py-2.5 text-center border-r ${
                        isLight ? "border-line" : "border-line"
                      }`}
                    >
                      Week {w.weekNum}
                    </th>
                  ))}
                </tr>

                {/* Day & Date Header */}
                <tr
                  className={`border-b text-xs ${
                    isLight
                      ? "bg-card text-ink border-line"
                      : "bg-well text-ink border-line"
                  }`}
                >
                  <th
                    scope="col"
                    className={`sticky left-0 z-20 px-4 py-2 border-r text-xs font-semibold ${
                      isLight
                        ? "bg-card border-line text-ink-3"
                        : "bg-well border-line text-ink-2"
                    }`}
                  >
                    Day &amp; Date
                  </th>
                  {daysList.map((d) => (
                    <th
                      key={d.dateStr}
                      scope="col"
                      className={`px-1 py-2 text-center border-r min-w-[42px] ${
                        d.isToday
                          ? isLight
                            ? "bg-well border-line"
                            : "bg-accent/20 border-accent/40"
                          : isLight
                          ? "border-line"
                          : "border-line"
                      }`}
                    >
                      <div className="flex flex-col items-center leading-tight">
                        <span className={`text-xs font-medium ${isLight ? "text-ink-3" : "text-ink-2"}`}>
                          {d.dayOfWeek}
                        </span>
                        <span
                          className={`text-xs font-bold font-mono mt-0.5 ${
                            d.isToday ? (isLight ? "text-accent-text" : "text-accent-text") : ""
                          }`}
                        >
                          {d.dayNum}
                        </span>
                        {d.isToday && (
                          <span
                            className={`mt-0.5 text-xs font-bold ${
                              isLight ? "text-accent-text" : "text-accent-text"
                            }`}
                          >
                            Today
                          </span>
                        )}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {habits.length === 0 ? (
                  <tr>
                    <td colSpan={daysList.length + 1} className="py-12 text-center">
                      <div className="flex flex-col items-center justify-center gap-3">
                        <p className="text-sm font-semibold">No habits configured yet</p>
                        <button
                          type="button"
                          onClick={() => setShowAddModal(true)}
                          className={`px-4 py-2 rounded-xl text-xs font-semibold text-ink cursor-pointer shadow-md transition ${
                            isLight ? "bg-accent hover:bg-accent-hover shadow-sm/25" : "bg-accent hover:bg-accent-hover shadow-black/10"
                          }`}
                        >
                          Add Your First Habit
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  habits.map((habit) => (
                    <tr
                      key={habit.id}
                      className={`border-b transition-colors group ${
                        isLight
                          ? "hover:bg-well/70 border-line"
                          : "hover:bg-raised/50 border-line"
                      }`}
                    >
                      {/* Sticky Habit Name Column */}
                      <th
                        scope="row"
                        className={`sticky left-0 z-10 px-4 py-2.5 border-r font-medium ${
                          isLight ? "bg-card border-line" : "bg-well border-line"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="text-base shrink-0" aria-hidden="true">
                              {habit.emoji}
                            </span>
                            <span className="text-xs sm:text-sm font-semibold truncate">{habit.name}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setHabitPendingDelete(habit)}
                            aria-label={`Delete habit ${habit.name}`}
                            title="Delete habit"
                            className={`p-1.5 rounded-lg opacity-70 group-hover:opacity-100 transition-colors cursor-pointer shrink-0 ${
                              isLight
                                ? "text-ink-3 hover:text-bad-text hover:bg-bad-soft"
                                : "text-ink-2 hover:text-bad-text hover:bg-bad/15"
                            }`}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </th>

                      {/* Daily Completion Cells */}
                      {daysList.map((d) => {
                        const isChecked = !!habitLogs[d.dateStr]?.completedHabits?.[habit.id];
                        return (
                          <td
                            key={d.dateStr}
                            className={`p-1 text-center border-r ${
                              d.isToday
                                ? isLight
                                  ? "bg-well/40 border-line"
                                  : "bg-accent/10 border-accent/30"
                                : isLight
                                ? "border-line"
                                : "border-line"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleToggleHabit(habit.id, d.dateStr)}
                              aria-label={`${habit.name} on ${d.monthShort} ${d.dayNum} (${d.dateStr}): ${
                                isChecked ? "Completed" : "Not completed"
                              }`}
                              aria-pressed={isChecked}
                              className={`w-8 h-8 rounded-lg mx-auto flex items-center justify-center transition cursor-pointer border ${
                                isChecked
                                  ? "text-ink border-transparent shadow-2xs"
                                  : isLight
                                  ? "bg-well hover:bg-raised border-line"
                                  : "bg-raised hover:bg-raised border-line"
                              }`}
                              style={{
                                backgroundColor: isChecked ? habit.color || "#5F55C8" : undefined
                              }}
                            >
                              {isChecked && <Check size={15} strokeWidth={3} />}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}

                {/* MOOD RATING ROW (1-10) */}
                <tr
                  className={`border-b text-xs ${
                    isLight ? "bg-well/60 border-line" : "bg-card/40 border-line"
                  }`}
                >
                  <th
                    scope="row"
                    className={`sticky left-0 z-10 px-4 py-2.5 border-r font-semibold ${
                      isLight ? "bg-well border-line" : "bg-well border-line"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2">
                        <Smile size={14} className="text-warn-text" />
                        <span>Mood (1–10)</span>
                      </span>
                      <span className={`text-xs font-normal ${isLight ? "text-ink-3" : "text-ink-2"}`}>
                        Click a day
                      </span>
                    </div>
                  </th>
                  {daysList.map((d) => {
                    const moodVal = habitLogs[d.dateStr]?.mood;
                    return (
                      <td
                        key={d.dateStr}
                        className={`p-1 text-center border-r ${
                          isLight ? "border-line" : "border-line"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setRatingModal({
                              type: "mood",
                              dateStr: d.dateStr,
                              dayLabel: `${d.dayOfWeek}, ${d.monthShort} ${d.dayNum}`
                            })
                          }
                          aria-label={`Mood rating for ${d.monthShort} ${d.dayNum}: ${
                            moodVal !== undefined ? `${moodVal} out of 10` : "Not rated"
                          }`}
                          className={`w-8 h-7 rounded-md mx-auto font-mono text-xs font-bold flex items-center justify-center transition-colors cursor-pointer ${
                            moodVal !== undefined
                              ? isLight
                                ? "bg-warn-soft text-warn-text border border-warn/30"
                                : "bg-warn/20 text-warn-text border border-warn/40"
                              : isLight
                              ? "text-ink-3 hover:bg-raised"
                              : "text-ink-3 hover:bg-raised"
                          }`}
                        >
                          {moodVal !== undefined ? moodVal : "–"}
                        </button>
                      </td>
                    );
                  })}
                </tr>

                {/* SLEEP QUALITY ROW (1-10) */}
                <tr
                  className={`text-xs ${
                    isLight ? "bg-well/60 border-line" : "bg-card/40 border-line"
                  }`}
                >
                  <th
                    scope="row"
                    className={`sticky left-0 z-10 px-4 py-2.5 border-r font-semibold ${
                      isLight ? "bg-well border-line" : "bg-well border-line"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2">
                        <Moon size={14} className={isLight ? "text-accent-text" : "text-accent-text"} />
                        <span>Sleep (1–10)</span>
                      </span>
                      <span className={`text-xs font-normal ${isLight ? "text-ink-3" : "text-ink-2"}`}>
                        Click a day
                      </span>
                    </div>
                  </th>
                  {daysList.map((d) => {
                    const sleepVal = habitLogs[d.dateStr]?.sleep;
                    return (
                      <td
                        key={d.dateStr}
                        className={`p-1 text-center border-r ${
                          isLight ? "border-line" : "border-line"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setRatingModal({
                              type: "sleep",
                              dateStr: d.dateStr,
                              dayLabel: `${d.dayOfWeek}, ${d.monthShort} ${d.dayNum}`
                            })
                          }
                          aria-label={`Sleep rating for ${d.monthShort} ${d.dayNum}: ${
                            sleepVal !== undefined ? `${sleepVal} out of 10` : "Not rated"
                          }`}
                          className={`w-8 h-7 rounded-md mx-auto font-mono text-xs font-bold flex items-center justify-center transition-colors cursor-pointer ${
                            sleepVal !== undefined
                              ? isLight
                                ? "bg-well text-accent-text border border-warn/30"
                                : "bg-accent/25 text-accent-text border border-accent/40"
                              : isLight
                              ? "text-ink-3 hover:bg-raised"
                              : "text-ink-3 hover:bg-raised"
                          }`}
                        >
                          {sleepVal !== undefined ? sleepVal : "–"}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL: ACCESSIBLE MOOD & SLEEP RATING SELECTOR (1–10 Scale Explained)
      ========================================================================= */}
      {ratingModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rating-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
        >
          <div
            className={`w-full max-w-md rounded-2xl border p-6 space-y-4 shadow-xl ${
              isLight
                ? "bg-card border-line text-ink"
                : "bg-well border-line text-ink"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="rating-modal-title" className="text-base font-bold">
                  {ratingModal.type === "mood" ? "Rate your mood" : "Rate your sleep"} — {ratingModal.dayLabel}
                </h3>
                <p className={`text-xs mt-1 ${isLight ? "text-ink-3" : "text-ink-2"}`}>
                  {ratingModal.type === "mood"
                    ? "Scale: 1 = Very low energy/stressed · 10 = Focused & positive"
                    : "Scale: 1 = Very poor rest · 10 = Fully rested (8+ hours)"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRatingModal(null)}
                aria-label="Close rating dialog"
                className="p-1.5 rounded-lg border border-inherit cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="grid grid-cols-5 gap-2 pt-1">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((val) => {
                const currentVal = habitLogs[ratingModal.dateStr]?.[ratingModal.type];
                const isSelected = currentVal === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => handleSetRating(ratingModal.type, ratingModal.dateStr, val)}
                    aria-pressed={isSelected}
                    className={`py-2.5 rounded-xl font-mono text-sm font-bold border transition-colors cursor-pointer ${
                      isSelected
                        ? isLight
                          ? "bg-accent border-accent/50 text-on-accent"
                          : "bg-accent border-accent/50 text-on-accent"
                        : isLight
                        ? "bg-well hover:bg-raised border-line text-ink"
                        : "bg-raised hover:bg-raised border-line text-ink"
                    }`}
                  >
                    {val}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-inherit">
              <button
                type="button"
                onClick={() => handleSetRating(ratingModal.type, ratingModal.dateStr, undefined)}
                className={`text-xs font-medium cursor-pointer ${
                  isLight ? "text-bad-text hover:underline" : "text-bad-text hover:underline"
                }`}
              >
                Clear rating
              </button>
              <button
                type="button"
                onClick={() => setRatingModal(null)}
                className={`px-4 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                  isLight ? "border-line text-ink-3" : "border-line text-ink-2"
                }`}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL: ADD NEW HABIT
      ========================================================================= */}
      {showAddModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-habit-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
        >
          <div
            className={`w-full max-w-md rounded-2xl border p-6 space-y-5 shadow-xl ${
              isLight
                ? "bg-card border-line text-ink"
                : "bg-well border-line text-ink"
            }`}
          >
            <div className="flex items-center justify-between">
              <h3 id="add-habit-modal-title" className="text-lg font-bold">
                Add a habit
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg border border-inherit cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleAddHabit} className="space-y-4">
              <div>
                <label htmlFor="new-habit-name" className="text-xs font-semibold block mb-1.5">
                  Habit name
                </label>
                <input
                  id="new-habit-name"
                  type="text"
                  required
                  value={newHabitName}
                  onChange={(e) => setNewHabitName(e.target.value)}
                  placeholder="For example: Solve one past paper"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none ${
                    isLight
                      ? "bg-well border-line text-ink focus:bg-card focus:border-accent/50"
                      : "bg-card border-line text-ink focus:border-accent/30"
                  }`}
                />
              </div>

              <div>
                <label className="text-xs font-semibold block mb-1.5">Icon</label>
                <div className="flex flex-wrap gap-1.5">
                  {emojiOptions.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setNewHabitEmoji(em)}
                      aria-pressed={newHabitEmoji === em}
                      className={`w-9 h-9 rounded-lg border flex items-center justify-center text-base cursor-pointer ${
                        newHabitEmoji === em
                          ? isLight
                            ? "bg-well border-accent/50"
                            : "bg-accent/25 border-accent/30"
                          : isLight
                          ? "bg-well border-line"
                          : "bg-raised border-line"
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold block mb-1.5">Tick color</label>
                <div className="flex flex-wrap gap-2">
                  {colorOptions.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => setNewHabitColor(c.hex)}
                      aria-pressed={newHabitColor === c.hex}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                        newHabitColor === c.hex
                          ? isLight
                            ? "bg-ink text-canvas border-line"
                            : "bg-well text-ink border-line"
                          : isLight
                          ? "bg-well border-line"
                          : "bg-raised border-line"
                      }`}
                    >
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c.hex }} />
                      <span>{c.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl border border-inherit text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`px-5 py-2 rounded-xl text-xs font-semibold text-ink cursor-pointer ${
                    isLight ? "bg-accent hover:bg-accent-hover" : "bg-accent hover:bg-accent-hover"
                  }`}
                >
                  Save habit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!habitPendingDelete}
        title={`Delete “${habitPendingDelete?.name ?? ""}”?`}
        message="This habit and its ticks will be removed from your tracker. You can undo it right after."
        confirmLabel="Delete habit"
        tone="danger"
        onConfirm={handleConfirmDeleteHabit}
        onCancel={() => setHabitPendingDelete(null)}
      />

      <ConfirmDialog
        open={showClearConfirm}
        title={`Clear ticks for this ${rangeDays}-day period?`}
        message="Your habits stay. Every tick in the visible window is reset. You can undo it right after."
        confirmLabel="Clear ticks"
        tone="danger"
        onConfirm={handleClearData}
        onCancel={() => setShowClearConfirm(false)}
      />
    </div>
  );
}
