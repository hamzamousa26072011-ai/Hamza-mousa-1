import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  Sparkles, 
  CalendarClock, 
  Timer, 
  GraduationCap, 
  Flame, 
  ArrowRight, 
  ArrowLeft, 
  CheckCircle2, 
  X, 
  Volume2
} from "lucide-react";
import { EngezBrandLogo } from "./EngezBrandLogo";

interface UserGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSkip?: () => void;
  themeMode?: "light" | "dark";
  onNavigateTab?: (tab: string) => void;
}

interface GuideStep {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  icon: React.ElementType;
  accentColor: string;
  points: { title: string; desc: string }[];
  preview: React.ReactNode;
}

export default function UserGuideModal({
  isOpen,
  onClose,
  onSkip,
  themeMode = "dark"
}: UserGuideModalProps) {
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const isLight = themeMode === "light";

  const handleSkip = () => {
    if (onSkip) {
      onSkip();
    } else {
      onClose();
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const steps: GuideStep[] = [
    {
      id: "welcome",
      badge: "Welcome",
      title: "Welcome to Engez Nafsak (إنجز نفسك)",
      subtitle: "A calm place to plan your day, count down to your exams and keep your study habits going.",
      icon: Sparkles,
      accentColor: "#C25E42",
      points: [
        {
          title: "Today at a glance",
          desc: "See today's tasks, your next exam and a ready timer on one page."
        },
        {
          title: "Plans from plain words",
          desc: "Type or speak what you need to study and the planner turns it into timed tasks."
        },
        {
          title: "Your data",
          desc: "Guest mode keeps everything on this device. Sign in to keep it across devices."
        }
      ],
      preview: (
        <div className={`p-4 rounded-2xl border ${isLight ? "bg-well border-line" : "bg-raised border-line"} flex flex-col items-center justify-center text-center space-y-3`}>
          <div className="w-14 h-14 shrink-0">
            <EngezBrandLogo themeMode={isLight ? "light" : "dark"} withContainer={true} className="w-full h-full object-contain" />
          </div>
          <div>
            <h4 className={`font-sans font-bold text-base ${isLight ? "text-ink" : "text-ink"}`}>
              Engez Nafsak • <span lang="ar" dir="rtl" className="font-arabic">إنجز نفسك</span>
            </h4>
            <p className={`text-xs ${isLight ? "text-ink-3" : "text-ink-2"} mt-0.5`}>
              Study planner for exam students
            </p>
          </div>
        </div>
      )
    },
    {
      id: "countdown",
      badge: "Step 1 of 4",
      title: "Exams and study friends",
      subtitle: "Keep track of every paper and stay accountable with the people you study with.",
      icon: CalendarClock,
      accentColor: "#1F7A4C",
      points: [
        {
          title: "Every paper in one place",
          desc: "Add each exam with its paper code, exam board, target grade, and exact date and time."
        },
        {
          title: "Urgency at a glance",
          desc: "Each card shows the days, hours and minutes left, and its color grows more urgent as the paper gets closer."
        },
        {
          title: "Friends and rooms",
          desc: "Share your 5-digit code, then compare weekly study time on a leaderboard."
        }
      ],
      preview: (
        <div className={`p-3.5 rounded-xl border ${isLight ? "bg-ok-soft border-ok/30" : "bg-well border-ok/50"} space-y-2`}>
          <div className="flex justify-between items-center">
            <span className={`text-xs font-semibold ${isLight ? "text-ok-text" : "text-ok-text"}`}>
              Cambridge IGCSE • 0580
            </span>
            <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-md ${isLight ? "bg-card text-ok-text" : "bg-well text-ok-text"}`}>
              On track • 18 days left
            </span>
          </div>
          <div className={`font-bold text-sm ${isLight ? "text-ink" : "text-ink"}`}>
            Mathematics (Extended) — Paper 4
          </div>
        </div>
      )
    },
    {
      id: "timer",
      badge: "Step 2 of 4",
      title: "Focus timer",
      subtitle: "Time yourself against real paper lengths, or pick your own.",
      icon: Timer,
      accentColor: "#C25E42",
      points: [
        {
          title: "Paper lengths",
          desc: "Start from the length of Paper 2, Paper 4, Paper 6 or a full Mathematics paper."
        },
        {
          title: "Your own length",
          desc: "Set any hours and minutes, use the stopwatch to count up, or go full screen to remove distractions."
        },
        {
          title: "Gentle rain",
          desc: "Turn on a soft rain sound with its own volume control whenever you want background noise."
        }
      ],
      preview: (
        <div className={`p-3.5 rounded-xl border ${isLight ? "bg-well border-line" : "bg-raised border-line"} space-y-2`}>
          <div className="flex items-center justify-between text-xs">
            <span className={`font-semibold ${isLight ? "text-accent-text" : "text-accent-text"}`}>Paper 2, 45 min</span>
            <span className={`flex items-center gap-1 ${isLight ? "text-ink-3" : "text-ink-2"}`}>
              <Volume2 size={12} /> Gentle rain
            </span>
          </div>
          <div className={`text-center py-2 font-mono text-2xl font-bold tracking-wider ${isLight ? "text-ink" : "text-ink"}`}>
            00:45:00
          </div>
        </div>
      )
    },
    {
      id: "habits",
      badge: "Step 3 of 4",
      title: "Habits",
      subtitle: "Build steady study habits and log your mood and sleep.",
      icon: Flame,
      accentColor: "#B86E00",
      points: [
        {
          title: "Checklist or grid",
          desc: "Use the checklist on a phone, or the 7, 14, 21 or 30 day grid on a larger screen."
        },
        {
          title: "Mood and sleep",
          desc: "Rate each day from 1 to 10 and see how rest affects your consistency."
        }
      ],
      preview: (
        <div className={`p-3.5 rounded-xl border ${isLight ? "bg-well border-line" : "bg-raised border-line"} space-y-1.5`}>
          {["Do one past paper", "Review the formula sheet"].map((h, i) => (
            <div key={i} className={`flex items-center gap-2 p-2 rounded-lg border text-xs font-medium ${isLight ? "bg-card border-line text-ink" : "bg-well border-line text-ink"}`}>
              <CheckCircle2 size={14} className="text-ok-text shrink-0" />
              <span className="truncate">{h}</span>
            </div>
          ))}
        </div>
      )
    },
    {
      id: "scholar",
      badge: "Step 4 of 4",
      title: "Tutor and paper checker",
      subtitle: "Ask questions, or upload a past paper and get it marked step by step.",
      icon: GraduationCap,
      accentColor: "#C25E42",
      points: [
        {
          title: "Ask anything",
          desc: "Type or speak a question, or attach a photo of your working."
        },
        {
          title: "Mark a paper",
          desc: "Upload your answers and the mark scheme, and the tutor marks them question by question."
        }
      ],
      preview: (
        <div className={`p-3.5 rounded-xl border ${isLight ? "bg-well border-line" : "bg-raised border-line"} space-y-1.5 text-xs`}>
          <div className={`font-semibold ${isLight ? "text-accent-text" : "text-accent-text"}`}>
            Example question
          </div>
          <p className={isLight ? "text-ink" : "text-ink"}>
            "Explain Le Chatelier's principle when pressure increases and list the key mark scheme terms."
          </p>
        </div>
      )
    }
  ];

  const currentStep = steps[currentStepIndex];
  const isFirstStep = currentStepIndex === 0;
  const isLastStep = currentStepIndex === steps.length - 1;

  const handleNext = () => {
    if (isLastStep) {
      onClose();
    } else {
      setCurrentStepIndex((prev) => prev + 1);
    }
  };

  const handlePrev = () => {
    if (!isFirstStep) {
      setCurrentStepIndex((prev) => prev - 1);
    }
  };

  if (!isOpen) return null;

  const StepIcon = currentStep.icon;

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="guide-modal-title"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 10 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          onClick={(e) => e.stopPropagation()}
          className={`relative max-w-xl w-full rounded-2xl border shadow-2xl overflow-hidden my-auto ${
            isLight
              ? "bg-card border-line text-ink"
              : "bg-well border-line text-ink"
          }`}
        >
          {/* Top Actions: Skip Guide & Close */}
          <div className="flex items-center justify-between px-6 pt-5 pb-3 border-b border-inherit">
            <span className={`text-xs font-semibold ${isLight ? "text-accent-text" : "text-accent-text"}`}>
              {currentStep.badge}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSkip}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer border ${
                  isLight
                    ? "bg-well hover:bg-raised border-line text-ink-3 hover:text-ink"
                    : "bg-raised hover:bg-raised border-line text-ink-2 hover:text-ink"
                }`}
              >
                Skip guide
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close guide"
                className={`p-1.5 rounded-lg border transition cursor-pointer ${
                  isLight
                    ? "bg-well hover:bg-raised border-line text-ink-3"
                    : "bg-raised hover:bg-raised border-line text-ink-2"
                }`}
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {/* Slide Content */}
          <div className="p-6">
            <AnimatePresence mode="wait">
              <motion.div
                key={currentStep.id}
                initial={{ opacity: 0, x: 15 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -15 }}
                transition={{ duration: 0.18, ease: "easeOut" }}
                className="space-y-4"
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      isLight ? "bg-accent-soft text-accent-text" : "bg-raised text-accent-text"
                    }`}
                  >
                    <StepIcon size={20} />
                  </div>
                  <h2 id="guide-modal-title" className="text-lg sm:text-xl font-bold leading-tight">
                    {currentStep.title}
                  </h2>
                </div>

                <p className={`text-xs sm:text-sm leading-relaxed ${isLight ? "text-ink-3" : "text-ink-2"}`}>
                  {currentStep.subtitle}
                </p>

                {currentStep.preview}

                <div className="space-y-2.5 pt-1">
                  {currentStep.points.map((pt, idx) => (
                    <div key={idx} className="flex items-start gap-2.5">
                      <CheckCircle2 size={15} className={`shrink-0 mt-0.5 ${isLight ? "text-accent-text" : "text-accent-text"}`} />
                      <div className="text-xs leading-relaxed">
                        <span className={`font-bold ${isLight ? "text-ink" : "text-ink"}`}>
                          {pt.title}:{" "}
                        </span>
                        <span className={isLight ? "text-ink-3" : "text-ink-2"}>
                          {pt.desc}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Bottom Bar */}
          <div
            className={`px-6 py-4 border-t flex items-center justify-between gap-3 ${
              isLight ? "bg-well border-line" : "bg-card border-line"
            }`}
          >
            <div className="flex items-center gap-1.5">
              {steps.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Go to step ${idx + 1}`}
                  onClick={() => setCurrentStepIndex(idx)}
                  className={`h-2 rounded-full transition cursor-pointer ${
                    currentStepIndex === idx
                      ? "w-6 bg-accent"
                      : isLight
                      ? "w-2 bg-raised"
                      : "w-2 bg-raised"
                  }`}
                />
              ))}
              <span className={`text-xs font-mono ml-2 ${isLight ? "text-ink-3" : "text-ink-2"}`}>
                {currentStepIndex + 1}/{steps.length}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {!isFirstStep && (
                <button
                  type="button"
                  onClick={handlePrev}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1 border ${
                    isLight
                      ? "bg-card hover:bg-raised border-line text-ink"
                      : "bg-raised hover:bg-raised border-line text-ink"
                  }`}
                >
                  <ArrowLeft size={13} />
                  <span>Back</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleNext}
                className="min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold bg-accent hover:bg-accent-hover text-on-accent transition cursor-pointer flex items-center gap-1.5"
              >
                <span>{isLastStep ? "Done" : "Next"}</span>
                {isLastStep ? <CheckCircle2 size={14} /> : <ArrowRight size={14} />}
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
