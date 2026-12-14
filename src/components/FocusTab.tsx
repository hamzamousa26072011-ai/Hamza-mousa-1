import React, { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Headphones,
  CloudRain,
  Maximize2,
  Minimize2,
  Timer,
  Clock,
  Flag
} from "lucide-react";
import {
  SoundscapeType,
  setSoundscape,
  setSoundscapeVolume,
  stopAllSoundscapes,
  pauseSoundscape
} from "../lib/ambientSoundscapes";
import { EASE } from "../lib/motion";
import PageHeader from "./ui/PageHeader";
import { PenTick } from "./ui/pen";

export type TimerPresetId = "p2" | "p4" | "p6" | "math" | "custom";

export interface StopwatchLap {
  id: string;
  lapNumber: number;
  splitSeconds: number;
  lapSeconds: number;
  timestamp: string;
}

interface FocusTabProps {
  focusModeActive: boolean;
  onStartFocus: () => void;
  onPauseFocus?: () => void;
  onResetFocus?: () => void;
  onStopFocus: () => void;
  focusMinutesSelected: number;
  onDurationChange: (mins: number) => void;
  focusTimeRemaining: string;
  isPaused?: boolean;
  themeMode?: "light" | "dark";
  onFullScreenChange?: (isFullScreen: boolean) => void;
  onMinutePassed?: () => void;
  focusToolMode: "timer" | "stopwatch";
  onFocusToolModeChange: (mode: "timer" | "stopwatch") => void;
  stopwatchSeconds: number;
  stopwatchActive: boolean;
  stopwatchPaused: boolean;
  stopwatchLaps: StopwatchLap[];
  onStartStopwatch: () => void;
  onPauseStopwatch: () => void;
  onResetStopwatch: () => void;
  onLapStopwatch: () => void;
  onClearStopwatchLaps: () => void;
}

/** The exam-length presets students reach for most. Minutes must match the preset lookup below. */
const PRESETS: { id: Exclude<TimerPresetId, "custom">; name: string; minutes: number }[] = [
  { id: "p2", name: "Paper 2", minutes: 45 },
  { id: "p4", name: "Paper 4", minutes: 75 },
  { id: "p6", name: "Paper 6", minutes: 60 },
  { id: "math", name: "Mathematics", minutes: 120 }
];

const fmtDuration = (mins: number) => {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h > 0 && m > 0) return `${h} h ${m} min`;
  if (h > 0) return `${h} h`;
  return `${m} min`;
};

/** A small keycap for shortcut hints. */
function Key({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="rounded-md border border-line-strong bg-well px-1.5 py-0.5 font-sans text-xs leading-none text-ink-2">
      {children}
    </kbd>
  );
}

/** One split-flap card. The top leaf folds down when the value changes. Sized in em, so the font size scales it. */
function FlipCard({ value, label, dim }: { value: string; label: string; dim: boolean }) {
  const [cur, setCur] = useState(value);
  const [prev, setPrev] = useState(value);
  const [flipping, setFlipping] = useState(false);
  const [key, setKey] = useState(0);

  useEffect(() => {
    if (value === cur) return;
    setPrev(cur);
    setCur(value);
    setFlipping(true);
    setKey((k) => k + 1);
    const t = setTimeout(() => setFlipping(false), 480);
    return () => clearTimeout(t);
  }, [value, cur]);

  const face = "absolute inset-x-0 overflow-hidden border-x border-line-strong";
  const digits = (v: string) => (
    <span className="font-timer block w-full text-center leading-none tabular-nums">{v}</span>
  );

  return (
    <div className="flex flex-col items-center gap-[0.12em]">
      <div
        className={`relative select-none rounded-[0.2em] elevation-card ${dim ? "text-ink-2" : "text-ink"}`}
        style={{ width: "1.55em", height: "1.75em", perspective: "1000px", fontSize: "1em" }}
      >
        {/* upper half: the new value */}
        <div className={`${face} top-0 h-1/2 rounded-t-[0.2em] border-t bg-card`}>
          <div className="absolute inset-x-0 top-0 flex h-[200%] items-center">{digits(cur)}</div>
        </div>
        {/* lower half: the old value until the leaf lands */}
        <div className={`${face} bottom-0 h-1/2 rounded-b-[0.2em] border-b bg-well`}>
          <div className="absolute inset-x-0 top-[-100%] flex h-[200%] items-center">{digits(flipping ? prev : cur)}</div>
          {flipping && <div className="animate-flip-shadow absolute inset-0 bg-black/40" />}
        </div>
        {flipping && (
          <div
            key={key}
            className="animate-flip-down pointer-events-none absolute inset-x-0 top-0 z-10 h-1/2"
            style={{ transformOrigin: "50% 100%", transformStyle: "preserve-3d" }}
          >
            <div
              className={`${face} inset-0 rounded-t-[0.2em] border-t bg-card`}
              style={{ backfaceVisibility: "hidden" }}
            >
              <div className="absolute inset-x-0 top-0 flex h-[200%] items-center">{digits(prev)}</div>
            </div>
            <div
              className={`${face} inset-0 rounded-b-[0.2em] border-b bg-well`}
              style={{ backfaceVisibility: "hidden", transform: "rotateX(180deg)" }}
            >
              <div className="absolute inset-x-0 top-[-100%] flex h-[200%] items-center">{digits(cur)}</div>
            </div>
          </div>
        )}
        {/* seam and hinges */}
        <div className="absolute inset-x-0 top-1/2 z-20 h-[0.02em] min-h-[2px] -translate-y-1/2 bg-canvas" />
        <div className="absolute -left-[0.05em] top-1/2 z-20 h-[0.16em] w-[0.1em] -translate-y-1/2 rounded-r-full bg-canvas" />
        <div className="absolute -right-[0.05em] top-1/2 z-20 h-[0.16em] w-[0.1em] -translate-y-1/2 rounded-l-full bg-canvas" />
      </div>
      <span className="font-medium uppercase tracking-[0.25em] text-accent-text" style={{ fontSize: "max(11px, 0.085em)" }}>
        {label}
      </span>
    </div>
  );
}

/** Two dots between the cards, like the old clock. */
function Colon() {
  return (
    <span aria-hidden="true" className="flex h-[1.75em] flex-col items-center justify-center gap-[0.14em]">
      <i className="block size-[0.08em] min-h-[6px] min-w-[6px] rounded-full bg-accent" />
      <i className="block size-[0.08em] min-h-[6px] min-w-[6px] rounded-full bg-accent" />
    </span>
  );
}

/** Hours, minutes and seconds as three flip cards. */
function ClockDigits({
  hours,
  minutes,
  seconds,
  sizeClass,
  dim = false
}: {
  hours: string;
  minutes: string;
  seconds: string;
  sizeClass: string;
  dim?: boolean;
}) {
  return (
    <div
      role="timer"
      aria-label={`${Number(hours)} hours, ${Number(minutes)} minutes, ${Number(seconds)} seconds`}
      className={`flex items-start justify-center gap-[0.12em] whitespace-nowrap leading-none ${sizeClass}`}
    >
      <FlipCard value={hours} label="Hours" dim={dim} />
      <Colon />
      <FlipCard value={minutes} label="Minutes" dim={dim} />
      <Colon />
      <FlipCard value={seconds} label="Seconds" dim={dim} />
    </div>
  );
}

type Tone = "idle" | "live" | "paused";

/** Ready, running or paused. The dot changes colour, nothing pulses. */
function StatusChip({ label, tone }: { label: string; tone: Tone }) {
  const dot = tone === "live" ? "bg-accent" : tone === "paused" ? "bg-warn" : "bg-ink-3";
  return (
    <span
      aria-live="polite"
      className="inline-flex items-center gap-2 rounded-full border border-line px-2.5 py-1 text-xs text-ink-2"
    >
      <span className={`size-1.5 rounded-full transition-colors duration-200 ${dot}`} />
      {label}
    </span>
  );
}

/** A thin bar that fills as the timer runs down. */
function ElapsedBar({ fraction, className = "" }: { fraction: number; className?: string }) {
  return (
    <div className={`h-1 w-full overflow-hidden rounded-full bg-well ${className}`} aria-hidden="true">
      <div
        className="h-full origin-left rounded-full bg-accent"
        style={{ transform: `scaleX(${fraction})`, transition: "transform 1s linear" }}
      />
    </div>
  );
}

const card = "rounded-2xl border border-line bg-card elevation-surface";

export default function FocusTab({
  focusModeActive,
  onStartFocus,
  onPauseFocus,
  onResetFocus,
  onStopFocus,
  focusMinutesSelected,
  onDurationChange,
  focusTimeRemaining,
  isPaused = false,
  themeMode = "dark",
  onFullScreenChange,
  focusToolMode,
  onFocusToolModeChange,
  stopwatchSeconds,
  stopwatchActive,
  stopwatchPaused,
  stopwatchLaps,
  onStartStopwatch,
  onPauseStopwatch,
  onResetStopwatch,
  onLapStopwatch,
  onClearStopwatchLaps
}: FocusTabProps) {
  // Active preset determination (P2, P4, P6, Math, Custom)
  const activePreset = useMemo<TimerPresetId>(() => {
    if (focusMinutesSelected === 45) return "p2";
    if (focusMinutesSelected === 75) return "p4";
    if (focusMinutesSelected === 60) return "p6";
    if (focusMinutesSelected === 120) return "math";
    return "custom";
  }, [focusMinutesSelected]);

  const [isFullScreen, setIsFullScreen] = useState(false);
  const [customHours, setCustomHours] = useState<number>(() => Math.floor(focusMinutesSelected / 60));
  const [customMinutes, setCustomMinutes] = useState<number>(() => focusMinutesSelected % 60);

  useEffect(() => {
    setCustomHours(Math.floor(focusMinutesSelected / 60));
    setCustomMinutes(focusMinutesSelected % 60);
  }, [focusMinutesSelected]);

  // Stopwatch time strings
  const swHours = Math.floor(stopwatchSeconds / 3600);
  const swMins = Math.floor((stopwatchSeconds % 3600) / 60);
  const swSecs = stopwatchSeconds % 60;
  const swHoursStr = swHours.toString().padStart(2, "0");
  const swMinsStr = swMins.toString().padStart(2, "0");
  const swSecsStr = swSecs.toString().padStart(2, "0");

  const handleStopwatchStart = () => {
    onStartStopwatch();
    if (selectedSoundscape !== "silent") {
      setSoundscape(selectedSoundscape, soundVolume);
    }
  };

  const handleStopwatchPause = () => {
    onPauseStopwatch();
    pauseSoundscape();
  };

  const handleStopwatchReset = () => {
    onResetStopwatch();
    pauseSoundscape();
  };

  const handleStopwatchLap = () => {
    onLapStopwatch();
  };

  // Compute fastest & slowest lap IDs for highlight pills
  const { fastestLapId, slowestLapId } = useMemo(() => {
    if (stopwatchLaps.length < 2) return { fastestLapId: null, slowestLapId: null };
    let minTime = Infinity;
    let maxTime = -Infinity;
    let minId = "";
    let maxId = "";
    stopwatchLaps.forEach((l) => {
      if (l.lapSeconds < minTime) {
        minTime = l.lapSeconds;
        minId = l.id;
      }
      if (l.lapSeconds > maxTime) {
        maxTime = l.lapSeconds;
        maxId = l.id;
      }
    });
    return { fastestLapId: minId, slowestLapId: maxId };
  }, [stopwatchLaps]);

  const formatLapTime = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) {
      return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
    }
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  // Ambient Soundscapes state
  const [selectedSoundscape, setSelectedSoundscape] = useState<SoundscapeType>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("ENGEZ_SELECTED_SOUNDSCAPE");
      return (saved === "white_noise" || saved === "silent") ? (saved as SoundscapeType) : "silent";
    }
    return "silent";
  });

  const [soundVolume, setSoundVolumeState] = useState<number>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("ENGEZ_SOUND_VOLUME");
      return saved ? parseFloat(saved) : 0.6;
    }
    return 0.6;
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      localStorage.setItem("ENGEZ_SELECTED_SOUNDSCAPE", selectedSoundscape);
    }
  }, [selectedSoundscape]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      localStorage.setItem("ENGEZ_SOUND_VOLUME", soundVolume.toString());
    }
  }, [soundVolume]);

  useEffect(() => {
    if (selectedSoundscape === "silent") {
      stopAllSoundscapes();
      return;
    }
    const isAnyActive = focusToolMode === "stopwatch" ? stopwatchActive : focusModeActive;
    const isAnyPaused = focusToolMode === "stopwatch" ? stopwatchPaused : isPaused;

    if (isAnyPaused) {
      pauseSoundscape();
    } else if (isAnyActive) {
      setSoundscape(selectedSoundscape, soundVolume);
    } else {
      pauseSoundscape();
    }
  }, [focusModeActive, isPaused, stopwatchActive, stopwatchPaused, focusToolMode, selectedSoundscape, soundVolume]);

  useEffect(() => {
    setSoundscapeVolume(soundVolume);
  }, [soundVolume]);

  useEffect(() => {
    return () => {
      stopAllSoundscapes();
    };
  }, []);

  const handleSelectSoundscape = (type: SoundscapeType) => {
    if (type === "silent") {
      setSelectedSoundscape("silent");
      stopAllSoundscapes();
      return;
    }

    if (selectedSoundscape === type && !isPaused) {
      setSelectedSoundscape("silent");
      stopAllSoundscapes();
    } else {
      setSelectedSoundscape(type);
      if (isPaused) {
        pauseSoundscape();
      } else {
        setSoundscape(type, soundVolume);
      }
    }
  };

  // Fullscreen Handlers
  const handleEnterFullscreen = async () => {
    setIsFullScreen(true);
    onFullScreenChange?.(true);
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch (e) {
      console.warn("Fullscreen request error:", e);
    }
  };

  const handleExitFullscreen = () => {
    setIsFullScreen(false);
    onFullScreenChange?.(false);
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    } catch (e) {
      console.warn("Exit fullscreen error:", e);
    }
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement && isFullScreen) {
        setIsFullScreen(false);
        onFullScreenChange?.(false);
      }
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, [isFullScreen, onFullScreenChange]);

  useEffect(() => {
    if (isFullScreen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isFullScreen]);

  // Keyboard Shortcuts (Space: Play/Pause, Esc: Exit)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+F, Cmd+K and friends belong to the browser and the command palette.
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const activeEl = document.activeElement;
      const tag = activeEl ? activeEl.tagName : "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        return;
      }

      if (e.key === "Escape") {
        if (isFullScreen) {
          handleExitFullscreen();
        }
      } else if (e.key === "f" || e.key === "F") {
        if (isFullScreen) {
          handleExitFullscreen();
        } else {
          handleEnterFullscreen();
        }
      } else if (e.code === "Space") {
        // A focused button or link keeps its own Space behaviour.
        if (tag === "BUTTON" || tag === "A") return;
        e.preventDefault();
        if (focusToolMode === "stopwatch") {
          if (stopwatchActive) {
            handleStopwatchPause();
          } else {
            handleStopwatchStart();
          }
        } else {
          if (focusModeActive) {
            pauseSoundscape();
            onPauseFocus ? onPauseFocus() : onStopFocus();
          } else {
            if (selectedSoundscape !== "silent") {
              setSoundscape(selectedSoundscape, soundVolume);
            }
            onStartFocus();
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isFullScreen, focusModeActive, onPauseFocus, onStopFocus, onStartFocus, selectedSoundscape, soundVolume, focusToolMode, stopwatchActive]);

  // Preset Selection Handlers
  const handleSelectPreset = (preset: TimerPresetId) => {
    if (focusModeActive) {
      onPauseFocus ? onPauseFocus() : onStopFocus();
    }

    if (preset === "p2") {
      onDurationChange(45);
      setCustomHours(0);
      setCustomMinutes(45);
    } else if (preset === "p4") {
      onDurationChange(75);
      setCustomHours(1);
      setCustomMinutes(15);
    } else if (preset === "p6") {
      onDurationChange(60);
      setCustomHours(1);
      setCustomMinutes(0);
    } else if (preset === "math") {
      onDurationChange(120);
      setCustomHours(2);
      setCustomMinutes(0);
    }
  };

  const handleApplyCustomTime = (h: number, m: number) => {
    const validH = Math.max(0, Math.min(23, isNaN(h) ? 0 : h));
    const validM = Math.max(0, Math.min(59, isNaN(m) ? 0 : m));
    const finalMins = Math.max(1, validH * 60 + validM);

    if (focusModeActive) {
      onPauseFocus ? onPauseFocus() : onStopFocus();
    }

    setCustomHours(Math.floor(finalMins / 60));
    setCustomMinutes(finalMins % 60);
    onDurationChange(finalMins);
  };

  // Break down focusTimeRemaining (HH:MM:SS) safely
  const timeParts = focusTimeRemaining.split(":");
  let hoursStr = "00";
  let minsStr = "00";
  let secsStr = "00";

  if (timeParts.length === 3) {
    hoursStr = timeParts[0].padStart(2, "0");
    minsStr = timeParts[1].padStart(2, "0");
    secsStr = timeParts[2].padStart(2, "0");
  } else if (timeParts.length === 2) {
    minsStr = timeParts[0].padStart(2, "0");
    secsStr = timeParts[1].padStart(2, "0");
  }

  const presetMatch = PRESETS.find((p) => p.id === activePreset);
  const getPresetLabel = () =>
    presetMatch ? `${presetMatch.name}, ${fmtDuration(presetMatch.minutes)}` : `Custom, ${fmtDuration(focusMinutesSelected)}`;

  // What the clock shows depends on the mode: the countdown or the stopwatch.
  const isStopwatch = focusToolMode === "stopwatch";
  const running = isStopwatch ? stopwatchActive : focusModeActive;
  const paused = isStopwatch ? stopwatchPaused : isPaused;
  const dispH = isStopwatch ? swHoursStr : hoursStr;
  const dispM = isStopwatch ? swMinsStr : minsStr;
  const dispS = isStopwatch ? swSecsStr : secsStr;

  const remainingSecs = Number(hoursStr) * 3600 + Number(minsStr) * 60 + Number(secsStr);
  const totalSecs = Math.max(1, focusMinutesSelected * 60);
  const elapsedFraction = isStopwatch ? 0 : Math.min(1, Math.max(0, 1 - remainingSecs / totalSecs));

  const statusTone: Tone = paused ? "paused" : running ? "live" : "idle";
  const statusLabel = paused ? "Paused" : running ? (isStopwatch ? "Counting up" : "Studying") : "Ready";
  const modeLabel = isStopwatch ? "Stopwatch" : `Timer · ${getPresetLabel()}`;

  const soundStatus =
    selectedSoundscape === "silent"
      ? "Off"
      : paused
      ? "Paused with the timer"
      : running
      ? "Playing"
      : "Starts with the timer";

  // Keyboard users land on the way out when the full screen view opens.
  const exitFullscreenRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (isFullScreen) exitFullscreenRef.current?.focus();
  }, [isFullScreen]);

  /** Start, pause, lap and reset for the current mode. The same buttons serve both views. */
  const renderControls = (large: boolean) => {
    const base = `inline-flex items-center justify-center gap-2 rounded-xl text-sm font-medium elevation-control transition-[background-color,border-color,color,box-shadow,transform] duration-200 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 ${
      large ? "h-14 px-7" : "h-12 px-5"
    }`;
    const primary = `${base} bg-accent text-on-accent hover:bg-accent-hover ${large ? "min-w-44" : "min-w-36"}`;
    const secondary = `${base} border border-line-strong bg-card text-ink-2 hover:bg-well hover:text-ink`;
    const wide = `${secondary} ${large ? "min-w-44" : "min-w-36"}`;

    if (isStopwatch) {
      return (
        <>
          {stopwatchActive ? (
            <button type="button" onClick={handleStopwatchPause} className={wide} aria-keyshortcuts="Space">
              <Pause size={15} fill="currentColor" />
              Pause
            </button>
          ) : (
            <button type="button" onClick={handleStopwatchStart} className={primary} aria-keyshortcuts="Space">
              <Play size={15} fill="currentColor" />
              {stopwatchPaused ? "Resume" : "Start"}
            </button>
          )}
          <button type="button" onClick={handleStopwatchLap} disabled={!stopwatchActive} className={secondary}>
            <Flag size={15} />
            Lap
          </button>
          <button
            type="button"
            onClick={handleStopwatchReset}
            disabled={stopwatchSeconds === 0 && stopwatchLaps.length === 0}
            className={secondary}
          >
            <RotateCcw size={15} />
            Reset
          </button>
        </>
      );
    }

    return (
      <>
        {focusModeActive ? (
          <button
            type="button"
            onClick={() => {
              pauseSoundscape();
              onPauseFocus ? onPauseFocus() : onStopFocus();
            }}
            className={wide}
            aria-keyshortcuts="Space"
          >
            <Pause size={15} fill="currentColor" />
            Pause
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (selectedSoundscape !== "silent") {
                setSoundscape(selectedSoundscape, soundVolume);
              }
              onStartFocus();
            }}
            className={primary}
            aria-keyshortcuts="Space"
          >
            <Play size={15} fill="currentColor" />
            {isPaused ? "Resume" : "Start"}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            pauseSoundscape();
            onResetFocus ? onResetFocus() : onStopFocus();
          }}
          disabled={!focusModeActive && !isPaused}
          className={secondary}
        >
          <RotateCcw size={15} />
          Reset
        </button>
      </>
    );
  };

  const fieldClass =
    "h-10 w-16 rounded-lg border border-line-strong bg-canvas text-center font-timer text-sm text-ink";
  const chipClass =
    "h-8 rounded-lg border border-line-strong px-3 text-[13px] text-ink-2 transition-colors duration-150 hover:bg-well hover:text-ink";

  return (
    <>
      {/* Full screen view: just the clock and its controls. */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {isFullScreen && (
              <motion.div
                key="focus-fullscreen"
                role="dialog"
                aria-modal="true"
                aria-label="Full screen focus timer"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: { duration: 0.22, ease: EASE } }}
                exit={{ opacity: 0, transition: { duration: 0.14, ease: EASE } }}
                className="fixed inset-0 z-[9999] flex select-none flex-col justify-between gap-6 overflow-y-auto bg-canvas p-4 text-ink sm:p-6 md:p-8"
              >
                <div className="flex w-full flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 text-sm text-ink-2">
                    <StatusChip label={statusLabel} tone={statusTone} />
                    <span>{modeLabel}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-pressed={selectedSoundscape !== "silent"}
                      onClick={() => handleSelectSoundscape(selectedSoundscape === "silent" ? "white_noise" : "silent")}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong px-3 text-[13px] font-medium text-ink-2 transition-colors duration-150 hover:bg-well hover:text-ink"
                    >
                      {selectedSoundscape === "silent" ? <VolumeX size={14} /> : <Volume2 size={14} />}
                      {selectedSoundscape === "silent" ? "Sound off" : "Rain"}
                    </button>
                    <button
                      ref={exitFullscreenRef}
                      type="button"
                      onClick={handleExitFullscreen}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong px-3 text-[13px] font-medium text-ink-2 transition-colors duration-150 hover:bg-well hover:text-ink"
                    >
                      <Minimize2 size={14} />
                      Exit full screen
                    </button>
                  </div>
                </div>

                <div className="my-auto flex w-full flex-col items-center gap-10 py-6">
                  <div className="@container flex w-full justify-center">
                    <ClockDigits
                      hours={dispH}
                      minutes={dispM}
                      seconds={dispS}
                      dim={paused}
                      sizeClass="text-[length:clamp(2rem,15cqw,14rem)]"
                    />
                  </div>
                  {!isStopwatch && <ElapsedBar fraction={elapsedFraction} className="max-w-xl" />}
                </div>

                <div className="flex w-full flex-col items-center gap-4">
                  <div className="flex flex-wrap items-center justify-center gap-3">{renderControls(true)}</div>
                  <p className="flex items-center gap-2 text-xs text-ink-3 pointer-coarse:hidden">
                    <Key>Space</Key> start or pause <span aria-hidden="true">·</span> <Key>Esc</Key> exit full screen
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      <div className="space-y-6">
        <PageHeader
          title="Focus"
          description={
            isStopwatch
              ? "Count up while you study. Every minute you record counts toward your week."
              : "Pick a length, press start and work until the clock reaches zero."
          }
          actions={
            <>
              <div
                role="tablist"
                aria-label="Timer or stopwatch"
                className="inline-flex rounded-xl border border-line bg-well p-0.5"
              >
                {(
                  [
                    { id: "timer", label: "Timer", Icon: Timer },
                    { id: "stopwatch", label: "Stopwatch", Icon: Clock }
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = focusToolMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => onFocusToolModeChange(id)}
                      className={`relative inline-flex h-9 items-center gap-1.5 rounded-[10px] px-3.5 text-[13px] font-medium transition-colors duration-150 ${
                        active ? "text-ink" : "text-ink-3 hover:text-ink-2"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="focus-mode-pill"
                          transition={{ duration: 0.22, ease: EASE }}
                          className="absolute inset-0 rounded-[10px] border border-line-strong bg-raised shadow-control"
                        />
                      )}
                      <span className="relative inline-flex items-center gap-1.5">
                        <Icon size={14} />
                        {label}
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleEnterFullscreen}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong px-3 text-[13px] font-medium text-ink-2 transition-colors duration-150 hover:bg-well hover:text-ink"
              >
                <Maximize2 size={14} />
                Full screen
              </button>
            </>
          }
        />

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_344px]">
          {/* The clock */}
          <section
            aria-label={isStopwatch ? "Stopwatch" : "Timer"}
            className={`${card} flex flex-col items-center px-4 py-8 sm:px-10 sm:py-10 ${
              running ? "elevation-focus border-accent/25" : ""
            }`}
          >
            <div className="flex w-full items-center justify-between gap-3">
              <span className="text-[13px] text-ink-2">{modeLabel}</span>
              <StatusChip label={statusLabel} tone={statusTone} />
            </div>

            <div className="@container my-10 flex w-full justify-center sm:my-14">
              <ClockDigits
                hours={dispH}
                minutes={dispM}
                seconds={dispS}
                dim={paused}
                sizeClass="text-[length:clamp(2rem,15cqw,7rem)]"
              />
            </div>

            {!isStopwatch && <ElapsedBar fraction={elapsedFraction} className="max-w-md" />}

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">{renderControls(false)}</div>

            <p className="mt-6 flex flex-wrap items-center justify-center gap-2 text-xs text-ink-3 pointer-coarse:hidden">
              <Key>Space</Key> start or pause <span aria-hidden="true">·</span> <Key>F</Key> full screen
            </p>

            {isStopwatch && stopwatchLaps.length > 0 && (
              <div className="mt-8 w-full max-w-md">
                <div className="flex items-center justify-between pb-2">
                  <h2 className="text-sm text-ink-2">
                    Laps <span className="tabular text-ink-3">{stopwatchLaps.length}</span>
                  </h2>
                  <button
                    type="button"
                    onClick={onClearStopwatchLaps}
                    className="text-[13px] text-ink-3 underline-offset-2 transition-colors duration-150 hover:text-ink hover:underline"
                  >
                    Clear laps
                  </button>
                </div>
                <ul className="max-h-56 divide-y divide-line overflow-y-auto rounded-xl border border-line">
                  {stopwatchLaps.map((lap) => {
                    const isFastest = lap.id === fastestLapId;
                    const isSlowest = lap.id === slowestLapId;
                    return (
                      <motion.li
                        key={lap.id}
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0, transition: { duration: 0.22, ease: EASE } }}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
                      >
                        <span className="flex items-center gap-2.5">
                          <span className="font-timer text-ink-3">#{lap.lapNumber.toString().padStart(2, "0")}</span>
                          {isFastest && (
                            <span className="rounded-md bg-ok-soft px-1.5 py-0.5 text-xs text-ok-text">Fastest</span>
                          )}
                          {isSlowest && (
                            <span className="rounded-md bg-bad-soft px-1.5 py-0.5 text-xs text-bad-text">Slowest</span>
                          )}
                        </span>
                        <span className="flex items-center gap-4 font-timer">
                          <span className="text-ink">+{formatLapTime(lap.lapSeconds)}</span>
                          <span className="text-ink-3">{formatLapTime(lap.splitSeconds)}</span>
                        </span>
                      </motion.li>
                    );
                  })}
                </ul>
              </div>
            )}
          </section>

          {/* Settings that go with the clock */}
          <div className="space-y-6">
            <motion.div
              key={focusToolMode}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.22, ease: EASE } }}
              className={`${card} p-5`}
            >
              {isStopwatch ? (
                <>
                  <h2 className="text-sm font-medium text-ink">This session</h2>
                  <dl className="mt-3 divide-y divide-line text-sm">
                    <div className="flex items-center justify-between py-2.5">
                      <dt className="text-ink-2">Recorded</dt>
                      <dd className="tabular text-ink">{Math.floor(stopwatchSeconds / 60)} min</dd>
                    </div>
                    <div className="flex items-center justify-between py-2.5">
                      <dt className="text-ink-2">Laps</dt>
                      <dd className="tabular text-ink">{stopwatchLaps.length}</dd>
                    </div>
                  </dl>
                  <p className="mt-3 text-[13px] leading-relaxed text-ink-3">
                    Every minute you record counts toward your weekly study time and the Study Circle leaderboard.
                  </p>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-medium text-ink">Length</h2>
                    <span className="tabular text-[13px] text-ink-3">{fmtDuration(focusMinutesSelected)}</span>
                  </div>

                  <div role="radiogroup" aria-label="Timer length" className="mt-3 space-y-1">
                    {PRESETS.map((preset) => {
                      const selected = activePreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => handleSelectPreset(preset.id)}
                          className={`flex h-12 w-full items-center gap-3 rounded-lg border px-3 text-left transition-colors duration-150 ${
                            selected ? "border-line-strong bg-well" : "border-transparent hover:bg-well"
                          }`}
                        >
                          <span className="grid size-5 shrink-0 place-items-center rounded-full border border-line-strong">
                            <PenTick show={selected} className="size-3.5" />
                          </span>
                          <span className="flex-1 text-sm text-ink">{preset.name}</span>
                          <span className="tabular text-[13px] text-ink-3">{fmtDuration(preset.minutes)}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-4 border-t border-line pt-4">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-ink">Custom length</span>
                      {activePreset === "custom" && <span className="text-xs text-ink-3">In use</span>}
                    </div>

                    <div className="mt-3 flex items-center gap-2">
                      <label className="sr-only" htmlFor="focus-custom-hours">
                        Hours
                      </label>
                      <input
                        id="focus-custom-hours"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={23}
                        value={customHours}
                        onChange={(e) => {
                          const h = parseInt(e.target.value, 10) || 0;
                          setCustomHours(h);
                          handleApplyCustomTime(h, customMinutes);
                        }}
                        className={fieldClass}
                      />
                      <span className="text-[13px] text-ink-3">h</span>
                      <label className="sr-only" htmlFor="focus-custom-minutes">
                        Minutes
                      </label>
                      <input
                        id="focus-custom-minutes"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={59}
                        value={customMinutes}
                        onChange={(e) => {
                          const m = parseInt(e.target.value, 10) || 0;
                          setCustomMinutes(m);
                          handleApplyCustomTime(customHours, m);
                        }}
                        className={fieldClass}
                      />
                      <span className="text-[13px] text-ink-3">min</span>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2">
                      {[
                        { label: "−5 min", delta: -5 },
                        { label: "+5 min", delta: 5 },
                        { label: "+15 min", delta: 15 }
                      ].map((chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          onClick={() => {
                            const newTotal = Math.max(1, focusMinutesSelected + chip.delta);
                            handleApplyCustomTime(Math.floor(newTotal / 60), newTotal % 60);
                          }}
                          className={chipClass}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </motion.div>

            <div className={`${card} p-5`}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-medium text-ink">Sound</h2>
                <span className="text-[13px] text-ink-3">{soundStatus}</span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                {(
                  [
                    { id: "silent", label: "Silent", Icon: VolumeX },
                    { id: "white_noise", label: "Gentle rain", Icon: CloudRain }
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const selected = selectedSoundscape === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => handleSelectSoundscape(id)}
                      className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg border text-[13px] font-medium transition-colors duration-150 ${
                        selected
                          ? "border-line-strong bg-well text-ink"
                          : "border-line text-ink-3 hover:bg-well hover:text-ink-2"
                      }`}
                    >
                      <Icon size={14} />
                      {label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 flex items-center gap-3">
                <Headphones size={15} className="shrink-0 text-ink-3" />
                <input
                  type="range"
                  aria-label="Volume"
                  min="0"
                  max="1"
                  step="0.05"
                  value={soundVolume}
                  onChange={(e) => {
                    const newVol = parseFloat(e.target.value);
                    setSoundVolumeState(newVol);
                    setSoundscapeVolume(newVol);
                  }}
                  style={{ "--fill": `${Math.round(soundVolume * 100)}%` } as React.CSSProperties}
                  className="flex-1"
                />
                <span className="tabular w-10 text-right text-[13px] text-ink-3">{Math.round(soundVolume * 100)}%</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
