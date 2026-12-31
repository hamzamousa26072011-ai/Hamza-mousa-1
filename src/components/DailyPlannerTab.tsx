import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  CheckSquare, 
  Mic, 
  MicOff, 
  Sparkles, 
  Play, 
  Check, 
  Trash2, 
  Plus, 
  Clock, 
  AlertCircle, 
  Flame, 
  Send, 
  Bot, 
  User as UserIcon, 
  RotateCcw, 
  ChevronDown, 
  ChevronUp, 
  Calendar, 
  ListFilter, 
  CheckCircle2, 
  Sun, 
  Sunset, 
  Moon, 
  Loader2,
  Volume2,
  X
} from "lucide-react";
import { PlannerTask, PlannerChatMessage } from "../types";
import PageHeader from "./ui/PageHeader";
import { PenCheckbox } from "./ui/pen";
import ConfirmDialog from "./ui/ConfirmDialog";
import { readDuration } from "../lib/duration";

const PLANNER_GREETING =
  "Salam. Tell me what you need to study, by typing or with the mic, and I will turn it into a realistic plan with time blocks. You can also ask me to move things around.";

/** One task per typed line. A duration written in the line ("45m") is used instead of the default. */
function quickTasksFromText(
  text: string,
  defaults: { minutes: number; slot: PlannerTask["timeSlot"]; notes: string }
): PlannerTask[] {
  const stamp = Date.now();
  return text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 20)
    .map((line, i) => {
      const { title, minutes } = readDuration(line);
      const clean = (title || line).replace(/^./, (c) => c.toUpperCase()).slice(0, 150);
      return {
        id: `task_${stamp}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        title: clean,
        priority: "medium",
        estimatedMinutes: minutes ?? defaults.minutes,
        timeSlot: defaults.slot,
        completed: false,
        notes: defaults.notes,
        actionSteps: ["Focus without distractions", "Complete the main objectives"],
        createdAt: new Date().toISOString()
      } as PlannerTask;
    });
}

interface DailyPlannerTabProps {
  themeMode?: "light" | "dark";
  onStartInTimer?: (minutes: number, taskTitle: string) => void;
  currentUser?: any;
  /** The task list is owned by App (and saved there) so the overview and header can read it too. */
  tasks: PlannerTask[];
  setTasks: React.Dispatch<React.SetStateAction<PlannerTask[]>>;
}

export default function DailyPlannerTab({
  themeMode = "dark",
  onStartInTimer,
  currentUser,
  tasks,
  setTasks
}: DailyPlannerTabProps) {
  const isLight = themeMode === "light";

  // Task Input State
  const [taskInput, setTaskInput] = useState("");
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [isPlanningLoading, setIsPlanningLoading] = useState(false);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [filterSlot, setFilterSlot] = useState<"all" | "Morning" | "Afternoon" | "Evening">("all");

  // Audio Recording & Voice State for Gemini & Web Speech API
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isMicPermissionDenied, setIsMicPermissionDenied] = useState(false);
  const [voiceFeedbackNotice, setVoiceFeedbackNotice] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<any>(null);
  const speechRecognitionRef = useRef<any>(null);
  const liveTranscriptRef = useRef<string>("");
  const initialInputRef = useRef<string>("");

  // Multi-turn Gemini Planner Chat State
  const [chatMessages, setChatMessages] = useState<PlannerChatMessage[]>(() => {
    try {
      const saved = localStorage.getItem("ENGEZ_DAILY_PLANNER_CHAT_V1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          // Chats saved by the old version open with a different greeting. Swap it for the current one.
          return parsed.map((m: any, i: number) =>
            i === 0 && m?.id === "init_gemini_1" && /Planner Gemini/.test(String(m.content)) ? { ...m, content: PLANNER_GREETING } : m
          );
        }
      }
    } catch {
      // fallback
    }
    return [
      {
        id: "init_gemini_1",
        role: "assistant",
        content: PLANNER_GREETING,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      }
    ];
  });
  const [chatInput, setChatInput] = useState("");
  const [isChatLoading, setIsChatLoading] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  // Save chat to local storage
  useEffect(() => {
    try {
      localStorage.setItem("ENGEZ_DAILY_PLANNER_CHAT_V1", JSON.stringify(chatMessages));
    } catch (err) {
      console.warn("Could not save daily planner chat to localStorage:", err);
    }
  }, [chatMessages]);

  // Auto-scroll chat to bottom
  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages, isChatLoading]);

  // Audio Recording & Permission Functions (Dual Engine: Live SpeechRecognition + Gemini Transcription)
  const startRecording = async () => {
    setErrorNotice(null);
    setIsMicPermissionDenied(false);
    setVoiceFeedbackNotice(null);
    audioChunksRef.current = [];
    setRecordingSeconds(0);
    initialInputRef.current = taskInput.trim();
    liveTranscriptRef.current = "";

    // 1. Ensure audio devices API is available
    if (typeof navigator === "undefined" || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorNotice("Microphone recording is not supported in this browser. Please type your tasks directly.");
      setIsMicPermissionDenied(false);
      return;
    }

    try {
      // Trigger native browser permission prompt on click
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });

      // 2. Initialize live browser SpeechRecognition if supported (instant real-time text)
      const SpeechRecognitionClass = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRecognitionClass) {
        try {
          const recognition = new SpeechRecognitionClass();
          recognition.continuous = true;
          recognition.interimResults = true;
          recognition.lang = "en-US";

          recognition.onresult = (event: any) => {
            let interimText = "";
            let finalText = "";
            for (let i = 0; i < event.results.length; i++) {
              if (event.results[i].isFinal) {
                finalText += event.results[i][0].transcript + " ";
              } else {
                interimText += event.results[i][0].transcript;
              }
            }
            const spoken = (finalText + interimText).trim();
            if (spoken) {
              liveTranscriptRef.current = spoken;
              const base = initialInputRef.current;
              setTaskInput(base ? `${base}\n${spoken}` : spoken);
            }
          };

          recognition.onerror = (e: any) => {
            console.warn("[SpeechRecognition Warning]", e?.error);
            if (e.error === "not-allowed") {
              setIsMicPermissionDenied(true);
            }
          };

          recognition.start();
          speechRecognitionRef.current = recognition;
        } catch (recErr) {
          console.warn("Could not start live SpeechRecognition:", recErr);
        }
      }

      // 3. Simultaneously initialize MediaRecorder for Gemini audio transcription
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
        ? "audio/mp4"
        : "";

      const options = mimeType ? { mimeType } : undefined;
      const mediaRecorder = new MediaRecorder(stream, options);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.start(250);
      setIsRecording(true);

      recordTimerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err: any) {
      console.warn("Microphone permission/access error:", err);
      if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
        setIsMicPermissionDenied(true);
        setErrorNotice(
          "Microphone permission needed: Please click 'Allow' in your browser address bar permissions, then click the mic button again."
        );
      } else if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
        setIsMicPermissionDenied(false);
        setErrorNotice("No microphone found on this device. Please connect a microphone or type your tasks directly.");
      } else {
        setIsMicPermissionDenied(false);
        setErrorNotice(`Microphone access notice: ${err?.message || "Please grant microphone permission to record audio."}`);
      }
    }
  };

  const stopRecording = () => {
    if (!mediaRecorderRef.current || !isRecording) return;
    clearInterval(recordTimerRef.current);
    setIsRecording(false);

    // Stop live browser SpeechRecognition if running
    if (speechRecognitionRef.current) {
      try {
        speechRecognitionRef.current.stop();
      } catch (e) {
        // ignore
      }
      speechRecognitionRef.current = null;
    }

    mediaRecorderRef.current.onstop = async () => {
      // Stop all tracks to release mic hardware
      mediaRecorderRef.current?.stream?.getTracks().forEach((track) => track.stop());

      // If live SpeechRecognition already captured words, we are done!
      if (liveTranscriptRef.current && liveTranscriptRef.current.trim().length > 0) {
        const wordCount = liveTranscriptRef.current.trim().split(/\s+/).length;
        setVoiceFeedbackNotice(`Voice transcribed (${wordCount} words)`);
        setTimeout(() => setVoiceFeedbackNotice(null), 4000);
        return;
      }

      // Otherwise fall back to Gemini server-side transcription
      const mimeType = mediaRecorderRef.current?.mimeType || "audio/webm";
      const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });

      if (audioBlob.size === 0) {
        setErrorNotice("No audio was recorded. Please speak clearly into your microphone.");
        setIsMicPermissionDenied(false);
        return;
      }

      setIsTranscribing(true);
      setErrorNotice(null);

      try {
        const reader = new FileReader();
        reader.onloadend = async () => {
          try {
            const base64Data = (reader.result as string).split(",")[1];
            const response = await fetch("/api/ai/transcribe", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                audioBase64: base64Data,
                mimeType
              })
            });

            if (!response.ok) {
              // 503 means the server has no speech key configured; say so plainly instead of
              // calling it a temporary problem the student could fix by retrying.
              const info = await response.json().catch(() => ({} as any));
              setErrorNotice(
                response.status === 503
                  ? "Voice typing isn't switched on for this site yet. Type your tasks in the box for now."
                  : info?.error || "The voice service didn't answer. Try again, or type your tasks."
              );
              setIsMicPermissionDenied(false);
              return;
            }

            const data = await response.json();
            if (data.transcript && data.transcript.trim()) {
              setTaskInput((prev) => {
                const current = prev.trim();
                return current ? `${current}\n${data.transcript.trim()}` : data.transcript.trim();
              });
              setVoiceFeedbackNotice("Voice note transcribed");
              setTimeout(() => setVoiceFeedbackNotice(null), 4000);
            } else {
              setErrorNotice("Could not clearly detect speech in the audio. Please try again or type directly.");
              setIsMicPermissionDenied(false);
            }
          } catch (postErr: any) {
            console.error("Transcription post error:", postErr);
            setErrorNotice("Transcription service encountered a temporary issue. You can type tasks directly.");
            setIsMicPermissionDenied(false);
          } finally {
            setIsTranscribing(false);
          }
        };
        reader.readAsDataURL(audioBlob);
      } catch (err: any) {
        console.error("Transcription error:", err);
        setErrorNotice("Transcription service encountered a temporary issue. You can type tasks directly.");
        setIsMicPermissionDenied(false);
        setIsTranscribing(false);
      }
    };

    mediaRecorderRef.current.stop();
  };

  // Generate Daily Plan using AI
  const handleGeneratePlan = async () => {
    if (!taskInput.trim()) {
      setErrorNotice("Please enter or speak at least one task to generate your plan.");
      return;
    }

    setIsPlanningLoading(true);
    setErrorNotice(null);

    // If the AI planner cannot help, the task still goes on the list as a single entry.
    const addAsStandardTask = (notice: string) => {
      setErrorNotice(notice);
      const fallbackTasks = quickTasksFromText(taskInput, {
        minutes: 45,
        slot: "Afternoon",
        notes: "Added without planning."
      });
      setTasks((prev) => [...prev, ...fallbackTasks]);
      setTaskInput("");
    };

    try {
      const response = await fetch("/api/ai/plan-tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input: taskInput.trim(),
          currentTasks: tasks
        })
      });

      if (!response.ok) {
        if (response.status === 401) {
          addAsStandardTask("Sign in with your Google account to use the AI planner. It was added as a single task.");
          return;
        }
        throw new Error(`Server returned HTTP ${response.status}`);
      }

      const data = await response.json();
      if (Array.isArray(data.tasks) && data.tasks.length > 0) {
        setTasks((prev) => [...prev, ...data.tasks]);
        setTaskInput("");

        // Also add assistant message to Gemini chat
        const totalMins = data.tasks.reduce((acc: number, t: any) => acc + (t.estimatedMinutes || 0), 0);
        setChatMessages((prev) => [
          ...prev,
          {
            id: `plan_msg_${Date.now()}`,
            role: "assistant",
            content: `Added ${data.tasks.length} ${data.tasks.length === 1 ? "task" : "tasks"} to your planner, about ${totalMins} minutes in total. Heavier subjects are scheduled for the morning. Press Start on any task to run it in the timer.`,
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
          }
        ]);
      } else {
        addAsStandardTask("The planner could not split that into steps, so it was added as a single task.");
      }
    } catch (err: any) {
      console.error("Plan generator error:", err);
      addAsStandardTask("The AI planner could not be reached, so it was added as a single task.");
    } finally {
      setIsPlanningLoading(false);
    }
  };

  // Add a single manual task
  const handleAddManual = () => {
    if (!taskInput.trim()) return;
    const newTasks = quickTasksFromText(taskInput, {
      minutes: 30,
      slot: "Morning",
      notes: "Added as typed."
    });
    if (newTasks.length === 0) return;
    setTasks((prev) => [...prev, ...newTasks]);
    setTaskInput("");
  };

  // Toggle completion
  const handleToggleTask = (id: string) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t))
    );
  };

  // Delete task
  const handleDeleteTask = (id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
  };

  // Clear completed tasks
  const handleClearCompleted = () => {
    setTasks((prev) => prev.filter((t) => !t.completed));
  };

  // Reset all tasks
  const handleResetAll = () => {
    setConfirmClearOpen(true);
  };

  // Send message to Gemini Planner
  const handleSendChat = async (presetText?: string) => {
    const textToSend = presetText || chatInput;
    if (!textToSend.trim() || isChatLoading) return;

    const userMsg: PlannerChatMessage = {
      id: `user_${Date.now()}`,
      role: "user",
      content: textToSend.trim(),
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    };

    const newMessages = [...chatMessages, userMsg];
    setChatMessages(newMessages);
    if (!presetText) setChatInput("");
    setIsChatLoading(true);

    try {
      const tasksSummary = tasks.length > 0
        ? tasks.map((t) => `• [${t.priority.toUpperCase()}] ${t.title} (${t.estimatedMinutes}m, Slot: ${t.timeSlot}, Status: ${t.completed ? "Done" : "Pending"})`).join("\n")
        : "No tasks scheduled yet.";

      const response = await fetch("/api/ai/planner-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: newMessages.slice(-8), // Send recent context
          tasksSummary
        })
      });

      if (response.status === 401) {
        setChatMessages((prev) => [
          ...prev,
          {
            id: `assistant_${Date.now()}`,
            role: "assistant",
            content: "Sign in with your Google account to use the planner coach.",
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
          }
        ]);
        return;
      }
      if (!response.ok) throw new Error("Planner chat failed");

      const data = await response.json();
      setChatMessages((prev) => [
        ...prev,
        {
          id: `assistant_${Date.now()}`,
          role: "assistant",
          content: data.reply || "I can help you order your day. Tell me what is on your list.",
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        }
      ]);
    } catch (err) {
      console.error("Chat error:", err);
      setChatMessages((prev) => [
        ...prev,
        {
          id: `assistant_${Date.now()}`,
          role: "assistant",
          content: "The coach could not be reached just now. Start with your highest-priority task in one 45-minute block, then check back. Which subject is first?",
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        }
      ]);
    } finally {
      setIsChatLoading(false);
    }
  };

  // Statistics
  const completedCount = tasks.filter((t) => t.completed).length;
  const totalMinutes = tasks.reduce((sum, t) => sum + (t.estimatedMinutes || 0), 0);
  const remainingMinutes = tasks.filter((t) => !t.completed).reduce((sum, t) => sum + (t.estimatedMinutes || 0), 0);
  const progressPercent = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

  // Filtered tasks
  const displayedTasks = tasks.filter((t) => {
    if (filterSlot === "all") return true;
    return t.timeSlot === filterSlot;
  });

  const formatMins = (mins: number) => {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return `${m}m`;
    if (m === 0) return `${h}h`;
    return `${h}h ${m}m`;
  };

  return (
    <div className="w-full flex-1 flex flex-col space-y-6 pb-12 animate-fadeIn">
      {/* Header Banner */}
      <div>
        <PageHeader
          title="Planner"
          description={
            tasks.length === 0
              ? "Type or speak what you need to study today and get it split into timed tasks."
              : `${completedCount} of ${tasks.length} done  ·  ${formatMins(remainingMinutes)} left of ${formatMins(totalMinutes)}`
          }
          className="pb-4"
          actions={
            <>
              {completedCount > 0 && (
                <button
                  type="button"
                  onClick={handleClearCompleted}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong px-3 text-[13px] font-medium text-ink-2 transition-colors duration-150 hover:bg-well hover:text-ink"
                >
                  <Check size={14} />
                  Clear done
                </button>
              )}
              {tasks.length > 0 && (
                <button
                  type="button"
                  onClick={handleResetAll}
                  aria-label="Remove every task for today"
                  title="Remove every task for today"
                  className="grid size-9 place-items-center rounded-lg border border-line-strong text-ink-3 transition-colors duration-150 hover:bg-bad-soft hover:text-bad-text"
                >
                  <Trash2 size={15} />
                </button>
              )}
            </>
          }
        />
        {tasks.length > 0 && (
          <div className="h-1 w-full overflow-hidden rounded-full bg-well" aria-hidden="true">
            <motion.div
              className="h-full origin-left rounded-full bg-accent"
              initial={{ scaleX: 0 }}
              animate={{ scaleX: progressPercent / 100 }}
              transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
        )}
      </div>

      {/* Main Grid: Left is Input & Tasks, Right is Gemini Planner Chat */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Left Column: Input + Tasks (7 Cols on desktop) */}
        <div className="lg:col-span-7 space-y-6">

          <div className="p-5 rounded-3xl border bg-card border-line elevation-surface transition">
            <div className="flex items-center justify-between mb-3">
              <label className={`text-xs font-mono font-bold uppercase tracking-wider ${
                isLight ? "text-ink-3" : "text-ink-3"
              } flex items-center gap-1.5`}>
                <Sparkles size={14} className={isLight ? "text-accent-text" : "text-accent-text"} />
                <span>Add tasks by typing or speaking</span>
              </label>

              {/* Live Mic Indicator */}
              {isRecording && (
                <div className="flex items-center gap-2 text-xs font-mono font-bold text-bad-text animate-pulse">
                  <span className="w-2.5 h-2.5 rounded-full bg-bad" />
                  <span>Recording {recordingSeconds}s</span>
                </div>
              )}
            </div>

            {/* Textarea Input */}
            <div className="relative">
              <textarea
                id="planner-task-input"
                value={taskInput}
                onChange={(e) => setTaskInput(e.target.value)}
                placeholder="Type or speak your tasks&#10;For example: Physics paper 4, Math chapter 3 review, 20 minutes of English vocab"
                rows={3}
                className={`w-full p-3.5 pr-12 rounded-2xl border text-sm font-sans focus:outline-none transition resize-none ${
                  isLight
                    ? "bg-well border-line text-ink focus:border-accent placeholder:text-ink-3"
                    : "bg-well border-line text-ink focus:border-accent/50 placeholder:text-ink-3"
                }`}
              />

              {/* In-Textarea Mic Button */}
              <div className="absolute right-2.5 bottom-3.5 flex items-center gap-1.5">
                {!isRecording ? (
                  <button
                    type="button"
                    onClick={startRecording}
                    disabled={isTranscribing || isPlanningLoading}
                    className={`p-2 rounded-xl transition cursor-pointer flex items-center justify-center ${
                      isLight
                        ? "bg-accent-soft hover:bg-accent-soft text-accent-text border border-accent/30"
                        : "bg-accent/20 hover:bg-accent-hover/30 text-accent-text border border-accent/30"
                    } disabled:opacity-50`}
                    title="Speak your tasks"
                  >
                    <Mic size={16} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopRecording}
                    className="p-2 rounded-xl bg-bad hover:bg-bad text-white elevation-control transition cursor-pointer flex items-center justify-center"
                    title="Stop recording and transcribe"
                  >
                    <MicOff size={16} />
                  </button>
                )}
              </div>
            </div>

            {/* Live Listening Banner */}
            {isRecording && (
              <div className="mt-2.5 p-3 rounded-2xl bg-bad/10 border border-bad/25 flex items-center justify-between gap-3 text-bad-text">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="relative flex h-2.5 w-2.5 shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-bad opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-bad"></span>
                  </span>
                  <span className="text-xs font-sans font-bold truncate">
                    Listening live... speak your tasks now ({recordingSeconds}s)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={stopRecording}
                  className="px-3 py-1 rounded-xl bg-bad hover:bg-bad text-white text-xs font-mono font-bold cursor-pointer transition flex items-center gap-1.5 shrink-0"
                >
                  <Check size={12} strokeWidth={3} />
                  <span>Done</span>
                </button>
              </div>
            )}

            {/* Voice Feedback Success Notice */}
            {voiceFeedbackNotice && (
              <div className="mt-2.5 p-2.5 rounded-xl bg-ok/10 border border-ok/20 text-ok-text dark:text-ok-text text-xs font-sans flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="shrink-0" />
                  <span className="font-medium">{voiceFeedbackNotice}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setVoiceFeedbackNotice(null)}
                  className="p-1 rounded hover:bg-ok/20 text-ok-text dark:text-ok-text cursor-pointer"
                >
                  <X size={12} />
                </button>
              </div>
            )}

            {/* Error / Status notices */}
            {errorNotice && (
              <div className="mt-2.5 p-3 rounded-xl bg-bad/10 border border-bad/20 text-bad-text text-xs font-sans flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>{errorNotice}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {isMicPermissionDenied ? (
                    <button
                      type="button"
                      onClick={startRecording}
                      className="px-2.5 py-1 rounded-lg bg-bad hover:bg-bad text-white text-xs font-bold uppercase tracking-wider cursor-pointer transition flex items-center gap-1"
                    >
                      <Mic size={11} />
                      <span>Allow Mic</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={startRecording}
                      className="px-2.5 py-1 rounded-lg bg-bad/15 hover:bg-bad/25 text-bad-text text-xs font-bold uppercase tracking-wider cursor-pointer transition flex items-center gap-1"
                    >
                      <Mic size={11} />
                      <span>Try Again</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setErrorNotice(null);
                      setIsMicPermissionDenied(false);
                    }}
                    className="p-1 rounded-md hover:bg-bad/20 text-bad-text cursor-pointer"
                    title="Dismiss"
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>
            )}

            {isTranscribing && (
              <div className={`mt-2.5 p-2.5 rounded-xl border text-xs font-mono flex items-center gap-2 ${
                isLight ? "bg-accent-soft border-accent/30 text-accent-text" : "bg-accent/15 border-accent/30 text-accent-text"
              }`}>
                <Loader2 size={14} className="animate-spin shrink-0" />
                <span>Transcribing your voice note</span>
              </div>
            )}

            {/* Action Bar */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-black/5 dark:border-ink/5">
              {/* Preset Quick Chips */}
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  "Math revision 45m",
                  "Physics past paper 60m",
                  "Biology flashcards 25m",
                  "Chemistry quiz 30m"
                ].map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => {
                      setTaskInput((prev) => (prev.trim() ? `${prev.trim()}\n${chip}` : chip));
                    }}
                    className={`text-xs font-sans px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                      isLight
                        ? "bg-well hover:bg-raised text-ink-3 hover:text-ink border-line"
                        : "bg-ink/5 hover:bg-ink/10 text-ink-3 hover:text-ink border-ink/10"
                    }`}
                  >
                    + {chip}
                  </button>
                ))}
              </div>

              {/* Buttons */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleAddManual}
                  disabled={!taskInput.trim() || isPlanningLoading}
                  className={`px-3 py-2 rounded-xl text-xs font-sans font-semibold border transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    isLight
                      ? "bg-well hover:bg-raised text-ink border-line"
                      : "bg-ink/5 hover:bg-ink/10 text-ink border-ink/10"
                  }`}
                >
                  <Plus size={14} className="inline mr-1" />
                  Add as typed
                </button>

                <button
                  type="button"
                  onClick={handleGeneratePlan}
                  disabled={!taskInput.trim() || isPlanningLoading}
                  className="px-4 py-2 rounded-xl text-xs font-sans font-bold text-on-accent bg-accent hover:bg-accent-hover elevation-control transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
                >
                  {isPlanningLoading ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Planning</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={14} />
                      <span>Prioritize and schedule</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Time Slot Filter Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <div className={`p-1 rounded-2xl border flex max-w-full items-center gap-1 overflow-x-auto ${
              isLight ? "bg-card border-line" : "bg-card border-ink/10"
            }`}>
              {[
                { id: "all", label: "All", icon: ListFilter },
                { id: "Morning", label: "Morning", icon: Sun },
                { id: "Afternoon", label: "Afternoon", icon: Sunset },
                { id: "Evening", label: "Evening", icon: Moon }
              ].map((tab) => {
                const Icon = tab.icon;
                const active = filterSlot === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterSlot(tab.id as any)}
                    className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-sans font-bold transition flex shrink-0 items-center gap-1.5 cursor-pointer ${
                      active
                        ? "bg-accent text-on-accent shadow-control"
                        : "text-ink-3 hover:text-ink"
                    }`}
                  >
                    <Icon size={13} className="hidden sm:block" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <span className={`text-xs font-mono ${isLight ? "text-ink-3" : "text-ink-3"}`}>
              {displayedTasks.length} {displayedTasks.length === 1 ? "task" : "tasks"}
            </span>
          </div>

          {/* Tasks List */}
          <div className="space-y-3">
            <AnimatePresence>
              {displayedTasks.length === 0 ? (
                <div className="p-8 rounded-3xl border bg-card border-line text-ink-3 elevation-surface text-center space-y-2">
                  <CheckCircle2 size={32} className={`mx-auto ${isLight ? "text-accent-text" : "text-accent-text"}`} />
                  <h3 className={`text-sm font-bold ${isLight ? "text-ink" : "text-ink"}`}>
                    No tasks in this section
                  </h3>
                  <p className="text-xs max-w-sm mx-auto font-sans">
                    Type or speak what you want to get done today.
                  </p>
                </div>
              ) : (
                displayedTasks.map((task) => {
                  const isExpanded = expandedTaskId === task.id;
                  const priorityColors = {
                    high: isLight 
                      ? "bg-bad-soft text-bad-text border-bad/30" 
                      : "bg-bad/15 text-bad-text border-bad/30",
                    medium: isLight 
                      ? "bg-warn-soft text-warn-text border-warn/30" 
                      : "bg-warn/15 text-warn-text border-warn/30",
                    low: isLight 
                      ? "bg-ok-soft text-ok-text border-ok/30" 
                      : "bg-ok/15 text-ok-text border-ok/30"
                  };

                  const slotIcons = {
                    Morning: Sun,
                    Afternoon: Sunset,
                    Evening: Moon
                  };
                  const SlotIcon = slotIcons[task.timeSlot] || Sun;

                  return (
                    <motion.div
                      key={task.id}
                      layout
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      transition={{ duration: 0.2 }}
                      className={`p-4 rounded-2xl border transition ${
                        task.completed
                          ? "bg-well/75 border-line opacity-65"
                          : "bg-card border-line hover:border-line-strong elevation-interactive"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        {/* Checkbox + Title */}
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          <PenCheckbox
                            checked={task.completed}
                            onChange={() => handleToggleTask(task.id)}
                            label={task.completed ? `Mark "${task.title}" as not done` : `Mark "${task.title}" as done`}
                            className="mt-0.5"
                          />

                          <div className="space-y-1.5 flex-1 min-w-0">
                            <span className={`text-sm font-sans font-bold block break-words leading-snug ${
                              task.completed
                                ? "line-through text-ink-3 dark:text-ink-3"
                                : isLight ? "text-ink" : "text-ink"
                            }`}>
                              {task.title}
                            </span>

                            {/* Badges Row */}
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              {/* Priority badge */}
                              <span className={`px-2 py-0.5 rounded-md border text-xs font-mono font-bold uppercase tracking-wider ${
                                priorityColors[task.priority]
                              }`}>
                                {task.priority} priority
                              </span>

                              {/* Duration badge */}
                              <span className={`px-2 py-0.5 rounded-md border text-xs font-mono font-semibold flex items-center gap-1 ${
                                isLight
                                  ? "bg-well border-line text-ink-3"
                                  : "bg-ink/5 border-ink/10 text-ink-2"
                              }`}>
                                <Clock size={11} />
                                <span>{task.estimatedMinutes}m</span>
                              </span>

                              {/* Slot badge */}
                              <span className={`px-2 py-0.5 rounded-md border text-xs font-mono font-semibold flex items-center gap-1 ${
                                isLight
                                  ? "bg-well border-line text-ink-3"
                                  : "bg-ink/5 border-ink/10 text-ink-2"
                              }`}>
                                <SlotIcon size={11} />
                                <span>{task.timeSlot}</span>
                              </span>
                            </div>

                            {/* Short Note */}
                            {task.notes && (
                              <p className={`text-xs ${isLight ? "text-ink-3" : "text-ink-3"} font-sans pt-0.5`}>
                                {task.notes}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Actions: Start in Timer & Delete */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          {onStartInTimer && !task.completed && (
                            <button
                              type="button"
                              onClick={() => onStartInTimer(task.estimatedMinutes, task.title)}
                              className={`px-2.5 py-1.5 rounded-xl text-xs font-mono font-bold transition flex items-center gap-1 cursor-pointer ${
                                isLight
                                  ? "bg-accent-soft hover:bg-accent-soft text-accent-text border border-accent/30"
                                  : "bg-accent/20 hover:bg-accent-hover/30 text-accent-text border border-accent/40"
                              }`}
                              title="Start this task in the focus timer"
                            >
                              <Play size={11} fill="currentColor" />
                              <span className="hidden sm:inline">Timer</span>
                            </button>
                          )}

                          {task.actionSteps && task.actionSteps.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setExpandedTaskId(isExpanded ? null : task.id)}
                              className={`p-1.5 rounded-lg border transition cursor-pointer ${
                                isLight
                                  ? "bg-well text-ink-3 hover:text-ink border-line"
                                  : "bg-ink/5 text-ink-3 hover:text-ink border-ink/10"
                              }`}
                              title={isExpanded ? "Hide action steps" : "View action steps"}
                            >
                              {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleDeleteTask(task.id)}
                            className={`p-1.5 rounded-lg border transition cursor-pointer ${
                              isLight
                                ? "hover:bg-bad-soft text-ink-3 hover:text-bad-text border-transparent hover:border-bad/30"
                                : "hover:bg-bad/10 text-ink-3 hover:text-bad-text border-transparent hover:border-bad/20"
                            }`}
                            title="Delete task"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>

                      {/* Expanded Action Steps */}
                      {isExpanded && task.actionSteps && task.actionSteps.length > 0 && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          className={`mt-3 pt-3 border-t text-xs font-sans space-y-1.5 ${
                            isLight ? "border-line text-ink-2" : "border-ink/10 text-ink-2"
                          }`}
                        >
                          <span className={`text-xs uppercase font-mono font-bold block ${
                            isLight ? "text-ink-3" : "text-ink-3"
                          }`}>
                            AI Execution Steps:
                          </span>
                          <ul className="space-y-1 pl-1">
                            {task.actionSteps.map((step, idx) => (
                              <li key={idx} className="flex items-start gap-2">
                                <span className={`text-xs font-mono font-bold mt-0.5 ${
                                  isLight ? "text-accent-text" : "text-accent-text"
                                }`}>
                                  {idx + 1}.
                                </span>
                                <span>{step}</span>
                              </li>
                            ))}
                          </ul>
                        </motion.div>
                      )}
                    </motion.div>
                  );
                })
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Right Column: Multi-turn Gemini Planner (5 Cols on desktop) */}
        <div className="lg:col-span-5 flex flex-col h-full min-h-[500px]">
          <div className="p-5 rounded-3xl border bg-card border-line elevation-surface text-ink flex-1 flex flex-col transition">
            {/* Gemini Header */}
            <div className="flex items-center justify-between pb-3 border-b border-black/5 dark:border-ink/5">
              <div className="flex items-center gap-2.5">
                <div className={`p-2 rounded-xl ${
                  isLight ? "bg-accent-soft text-accent-text" : "bg-accent/20 text-accent-text"
                }`}>
                  <Bot size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold font-sans">
                    Study coach
                  </h3>
                  <span className={`text-xs font-mono ${isLight ? "text-ink-3" : "text-ink-3"}`}>
                    Ask about your plan
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setChatMessages([
                    {
                      id: `reset_${Date.now()}`,
                      role: "assistant",
                      content: "Chat cleared. What would you like to plan next?",
                      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                    }
                  ]);
                }}
                className={`p-1.5 rounded-lg border transition cursor-pointer ${
                  isLight
                    ? "bg-well text-ink-3 hover:text-ink border-line"
                    : "bg-ink/5 text-ink-3 hover:text-ink border-ink/10"
                }`}
                title="Clear chat"
              >
                <RotateCcw size={13} />
              </button>
            </div>

            {/* Scrollable Message Thread */}
            <div
              ref={chatScrollRef}
              className="flex-1 overflow-y-auto my-3 space-y-3 pr-1 max-h-[420px]"
            >
              {chatMessages.map((msg) => {
                const isBot = msg.role === "assistant";
                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-2.5 ${isBot ? "justify-start" : "justify-end"}`}
                  >
                    {isBot && (
                      <div className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 text-xs font-bold ${
                        isLight ? "bg-accent-soft text-accent-text" : "bg-accent/25 text-accent-text"
                      }`}>
                        <Bot size={14} />
                      </div>
                    )}

                    <div className={`max-w-[85%] rounded-2xl p-3 text-xs font-sans leading-relaxed ${
                      isBot
                        ? isLight
                          ? "bg-well border border-line text-ink"
                          : "bg-ink/5 border border-ink/10 text-ink"
                        : isLight
                        ? "bg-accent text-on-accent"
                        : "bg-accent text-on-accent"
                    }`}>
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                      <span className={`text-xs font-mono block mt-1 ${
                        isBot
                          ? isLight ? "text-ink-3" : "text-ink-3"
                          : "text-ink-2 text-right"
                      }`}>
                        {msg.timestamp}
                      </span>
                    </div>

                    {!isBot && (
                      <div className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 text-xs font-bold ${
                        isLight ? "bg-well text-ink border border-line" : "bg-ink/10 text-ink"
                      }`}>
                        <UserIcon size={14} />
                      </div>
                    )}
                  </div>
                );
              })}

              {isChatLoading && (
                <div className="flex items-center gap-2 text-xs font-mono text-ink-3 pl-2">
                  <Loader2 size={13} className="animate-spin" />
                  <span>Thinking</span>
                </div>
              )}
            </div>

            {/* Quick Gemini Prompt Suggestions */}
            <div className="flex flex-wrap items-center gap-1.5 pb-2.5 border-t border-black/5 dark:border-ink/5 pt-2">
              {[
                "How should I structure today?",
                "Prioritize my hardest subject",
                "Create an exam revision schedule"
              ].map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => handleSendChat(suggestion)}
                  disabled={isChatLoading}
                  className={`text-xs font-sans px-2 py-0.5 rounded-lg border transition cursor-pointer truncate max-w-[190px] ${
                    isLight
                      ? "bg-well hover:bg-raised text-ink-3 hover:text-ink border-line"
                      : "bg-ink/5 hover:bg-ink/10 text-ink-3 hover:text-ink border-ink/10"
                  }`}
                >
                  {suggestion}
                </button>
              ))}
            </div>

            {/* Chat Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendChat();
              }}
              className="flex items-center gap-2 pt-1"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask about your plan"
                className={`flex-1 px-3.5 py-2.5 rounded-xl border text-xs font-sans focus:outline-none transition ${
                  isLight
                    ? "bg-well border-line text-ink focus:border-accent placeholder:text-ink-3"
                    : "bg-well border-line text-ink focus:border-accent/50 placeholder:text-ink-3"
                }`}
              />

              <button
                type="submit"
                disabled={!chatInput.trim() || isChatLoading}
                className={`p-2.5 rounded-xl text-ink transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  isLight
                    ? "bg-accent hover:bg-accent-hover"
                    : "bg-accent hover:bg-accent-hover"
                }`}
                title="Send message"
              >
                <Send size={14} />
              </button>
            </form>
          </div>
        </div>

      </div>

      <ConfirmDialog
        open={confirmClearOpen}
        title="Remove every task for today?"
        message={`All ${tasks.length} task${tasks.length === 1 ? "" : "s"} will be removed from your planner. This cannot be undone.`}
        confirmLabel="Remove all"
        tone="danger"
        onConfirm={() => {
          setTasks([]);
          setConfirmClearOpen(false);
        }}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
}
