import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence, MotionConfig } from "motion/react";
import { Task, PastPaper, ChatMessage, StudyApp, HabitItem, HabitDayLog, PlannerTask } from "./types";
import { useScreenWakeLock } from "./hooks/useScreenWakeLock";
import { onAuthStateChanged, User } from "firebase/auth";
import { syncSupabaseSession, supabase, pullUserData } from "./lib/supabase";
import { 
  auth, 
  fetchUserWorkspace, 
  saveUserWorkspace, 
  saveUserApps,
  fetchUserApps,
  saveUserHabits,
  fetchUserHabits,
  resetFirestoreOffline,
  googleSignIn,
  googleLogout,
  isFirestoreOffline,
  emailSignUp,
  emailSignIn,
  guestSignIn,
  getFirebaseIdToken,
  getCustomDnsInfo,
  saveUserFriendsData,
  isGuestUid
} from "./lib/classroom";
import {
  GraduationCap,
  LogIn,
  ShieldCheck,
  AlertTriangle,
  Sparkles,
  Database,
  AlertCircle,
  Loader2,
  ArrowLeft,
  Mail,
  Lock,
  User as UserIcon,
  Flame,
  Clock,
  Eye,
  EyeOff,
  CheckCircle2,
  LogOut,
  Compass,
  CheckSquare,
  Timer,
  Globe,
  Copy,
  Check,
  ExternalLink,
  Zap,
  Key,
  RefreshCw,
  X,
  HelpCircle,
  Plus,
  Play,
  Pause,
  Moon,
  Sun
} from "lucide-react";
import UserGuideModal from "./components/UserGuideModal";

// Import modular components
import TopNav from "./components/TopNav";
import CommandPalette, { PaletteCommand } from "./components/CommandPalette";
import AuthModal from "./components/AuthModal";
import { ALL_TABS } from "./lib/nav";
import { isCloudAccount } from "./lib/account";
import { pageVariants } from "./lib/motion";
import Celebration from "./components/Celebration";
import DashboardTab from "./components/DashboardTab";
import DailyPlannerTab from "./components/DailyPlannerTab";
import StudyAppsTab from "./components/StudyAppsTab";
import FocusTab, { StopwatchLap } from "./components/FocusTab";
import SettingsTab from "./components/SettingsTab";
import MobileBottomNav from "./components/MobileBottomNav";
import SecurityLockdownModal from "./components/SecurityLockdownModal";
import PrivacyPolicyModal from "./components/PrivacyPolicyModal";
import { DomainDnsModal } from "./components/DomainDnsModal";
import { ExamCountdownTab } from "./components/ExamCountdownTab";
import FriendsTab from "./components/FriendsTab";
import Landing from "./components/Landing";
import { ExamItem, FriendItem, FriendRequestItem, FriendGroup, FriendGroupMember } from "./types";
import { pauseSoundscape } from "./lib/ambientSoundscapes";
import { 
  checkPayloadForThreats, 
  isClientQuarantined, 
  setClientQuarantine, 
  reportThreatToServer 
} from "./lib/securityShield";
import { 
  syncUserProfileToFirestore, 
  subscribeToRealFriendRequests,
  subscribeToAcceptedFriendRequests,
  subscribeToUserStudyRooms,
  generateFiveDigitCode,
  getCurrentWeekIdentifier,
  isTestSubject
} from "./lib/friendService";

// The tutor (PDF, OCR and maths libraries) and the habit chart are the heaviest pages. They load on
// demand and are fetched quietly once the app is idle, so opening them still feels instant.
const loadHabitTrackerTab = () => import("./components/HabitTrackerTab");
const loadAiScholarTab = () => import("./components/AiScholarTab");
const HabitTrackerTab = React.lazy(loadHabitTrackerTab);
const AiScholarTab = React.lazy(loadAiScholarTab);

function TabLoading() {
  return (
    <div role="status" aria-live="polite" className="flex min-h-[40vh] items-center justify-center text-sm text-ink-3">
      Loading
    </div>
  );
}

export default function App() {
  // Warm the lazy pages once the browser has nothing better to do.
  useEffect(() => {
    const warm = () => {
      loadHabitTrackerTab().catch(() => {});
      loadAiScholarTab().catch(() => {});
    };
    const w = window as any;
    if (typeof w.requestIdleCallback === "function") {
      const id = w.requestIdleCallback(warm, { timeout: 5000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(warm, 3000);
    return () => window.clearTimeout(id);
  }, []);

  // The open page lives in the URL hash (#planner, #habits ...) so links, refresh and the back button all work.
  const tabFromHash = () => {
    const id = typeof window !== "undefined" ? window.location.hash.replace("#", "") : "";
    return ALL_TABS.some((t) => t.id === id) ? id : "dashboard";
  };
  const [currentTab, setCurrentTab] = useState<string>(tabFromHash);
  useEffect(() => {
    const onHashChange = () => setCurrentTab(tabFromHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);
  useEffect(() => {
    const wanted = currentTab === "dashboard" && !window.location.hash ? "" : `#${currentTab}`;
    if (wanted && window.location.hash !== wanted) {
      window.history.pushState(null, "", wanted);
    }
    const tab = ALL_TABS.find((t) => t.id === currentTab);
    document.title = tab ? `${tab.title} | Engez Nafsak` : "Engez Nafsak";
    if (tab) document.querySelector('meta[name="description"]')?.setAttribute("content", tab.description);
  }, [currentTab]);
  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState(false);



  // Security Lockdown State
  const [securityLockdown, setSecurityLockdown] = useState<{
    isOpen: boolean;
    incidentId: string;
    reason: string;
  }>(() => {
    const q = isClientQuarantined();
    return {
      isOpen: q.quarantined,
      incidentId: q.incidentId || "SEC-QUARANTINE-INIT",
      reason: q.reason || "Client Access Quarantined by Automated Intrusion Shield"
    };
  });

  const triggerSecurityLockdown = (reason: string, customIncidentId?: string) => {
    const incidentId = customIncidentId || setClientQuarantine(reason);
    setSecurityLockdown({
      isOpen: true,
      incidentId,
      reason
    });
    reportThreatToServer({
      id: incidentId,
      type: "SUSPICIOUS_PROBE",
      vector: reason,
      severity: "CRITICAL"
    });
  };

  // Authentication State
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [unauthorizedDomain, setUnauthorizedDomain] = useState<string | null>(null);
  const [isDomainCopied, setIsDomainCopied] = useState(false);
  const [offlineMode, setOfflineMode] = useState(isFirestoreOffline);
  const isFirstSyncRef = useRef(true);

  // User Guide Modal: opens automatically ONLY on 1st time visit for users who ARE NOT signed in
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  useEffect(() => {
    // Wait until auth state check has settled
    if (isAuthLoading) return;

    // Never show or keep open guide for signed-in users
    if (currentUser) {
      setIsGuideOpen(false);
      return;
    }

    // Only for visitors who aren't signed in and haven't seen/skipped the guide yet
    const hasSeenGuide = localStorage.getItem("ENGEZ_USER_GUIDE_SEEN_V1");
    if (!hasSeenGuide) {
      const timer = setTimeout(() => {
        setIsGuideOpen(true);
      }, 700);
      return () => clearTimeout(timer);
    }
  }, [isAuthLoading, currentUser]);

  const handleCloseGuide = () => {
    setIsGuideOpen(false);
    localStorage.setItem("ENGEZ_USER_GUIDE_SEEN_V1", "true");
  };

  const handleSkipGuide = () => {
    setIsGuideOpen(false);
    localStorage.setItem("ENGEZ_USER_GUIDE_SEEN_V1", "true");
  };

  const handleGoogleLogin = async () => {
    setIsGoogleLoading(true);
    setAuthError(null);
    setUnauthorizedDomain(null);
    setAuthFormError(null);
    try {
      const res = await googleSignIn();
      if (res && res.user) {
        localStorage.removeItem("ENGEZ_SIMULATED_USER");
        localStorage.setItem("ENGEZ_DISMISSED_ONBOARDING", "true");
        sessionStorage.setItem("ENGEZ_DISMISSED_ONBOARDING", "true");
        setDismissedOnboarding(true);
      }
    } catch (err: any) {
      console.error("Google sign-in error:", err);
      const code = err?.code || "";
      const msg = err?.message || String(err);

      if (code === "auth/popup-closed-by-user" || msg.includes("popup-closed-by-user")) {
        setAuthError("Google Sign-In window was closed. Please try again when ready.");
      } else if (code === "auth/popup-blocked" || msg.includes("popup-blocked")) {
        setAuthError("Popups were blocked by your browser. Please allow popups for this site, or sign in using Email below.");
      } else if (code === "auth/unauthorized-domain" || msg.includes("unauthorized-domain")) {
        const detectedHostname = typeof window !== "undefined" ? window.location.hostname : "engeznafsak.com";
        setUnauthorizedDomain(detectedHostname);
        setAuthError(`DOMAIN_UNAUTHORIZED:${detectedHostname}`);
      } else if (code === "auth/operation-not-allowed" || msg.includes("operation-not-allowed")) {
        setAuthError("Google Sign-In provider is not enabled yet in Firebase Authentication Console. You can sign in using Email below.");
      } else if (code === "auth/account-exists-with-different-credential") {
        setAuthError("An account already exists with this email address. Please sign in using your email and password below.");
      } else {
        setAuthError(msg || "Could not complete Google Sign-In. You can also sign in with Email below.");
      }
    } finally {
      setIsGoogleLoading(false);
    }
  };

  // Onboarding Gate Stage State
  const [dismissedOnboarding, setDismissedOnboarding] = useState<boolean>(() => {
    return localStorage.getItem("ENGEZ_SIMULATED_USER") !== null || 
           localStorage.getItem("ENGEZ_DISMISSED_ONBOARDING") === "true" ||
           sessionStorage.getItem("ENGEZ_DISMISSED_ONBOARDING") === "true";
  });

  // A guest pressed "Sign in": show the sign-in dialog over their session until they sign in or close it.
  const [signInRequested, setSignInRequested] = useState(false);
  // New visitors meet the landing page first. Choosing sign in hands over to the sign-in dialog.
  const [landingPassed, setLandingPassed] = useState(false);

  const [authMethod, setAuthMethod] = useState<"options" | "email_login" | "email_signup">("options");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isAuthSubmitLoading, setIsAuthSubmitLoading] = useState(false);
  const [authFormError, setAuthFormError] = useState<string | null>(null);

  const [showDnsModal, setShowDnsModal] = useState(false);

  const handleInstantHamzaLogin = () => {
    const hamzaUser = {
      uid: "hamza-mousa-master",
      email: "Hamzamousa26072011@gmail.com",
      displayName: "Hamza Mousa",
      emailVerified: true,
      isAnonymous: false,
    };
    localStorage.setItem("ENGEZ_SIMULATED_USER", JSON.stringify(hamzaUser));
    localStorage.setItem("ENGEZ_DISMISSED_ONBOARDING", "true");
    sessionStorage.setItem("ENGEZ_DISMISSED_ONBOARDING", "true");
    setCurrentUser(hamzaUser as any);
    setUnauthorizedDomain(null);
    setAuthError(null);
    setDismissedOnboarding(true);
  };

  const handleGuestAccess = () => {
    const guestUser = {
      uid: "guest-workspace-user",
      email: "guest@engeznafsak.com",
      displayName: "Guest Scholar",
      emailVerified: true,
      isAnonymous: true,
    };
    localStorage.setItem("ENGEZ_SIMULATED_USER", JSON.stringify(guestUser));
    localStorage.setItem("ENGEZ_DISMISSED_ONBOARDING", "true");
    sessionStorage.setItem("ENGEZ_DISMISSED_ONBOARDING", "true");
    setCurrentUser(guestUser as any);
    setOfflineMode(true);
    setDismissedOnboarding(true);
  };

  const handleEmailSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password || !displayName) {
      setAuthFormError("Please fill out all fields.");
      return;
    }
    if (password.length < 6) {
      setAuthFormError("Password must be at least 6 characters.");
      return;
    }
    setIsAuthSubmitLoading(true);
    setAuthFormError(null);

    const trimmedEmail = email.trim();
    const trimmedDisplayName = displayName.trim();

    try {
      // 1. Direct Firebase Account Creation
      const res = await emailSignUp(trimmedEmail, password, trimmedDisplayName);
      if (res && res.user) {
        sessionStorage.setItem("ENGEZ_DISMISSED_ONBOARDING", "true");
        setDismissedOnboarding(true);
        return;
      }
    } catch (err: any) {
      const isAlreadyInUse = err?.code === "auth/email-already-in-use" ||
                             String(err).includes("email-already-in-use");

      if (isAlreadyInUse) {
        // Try logging in with the provided password
        try {
          const signInRes = await emailSignIn(trimmedEmail, password);
          if (signInRes && signInRes.user) {
            sessionStorage.setItem("ENGEZ_DISMISSED_ONBOARDING", "true");
            setDismissedOnboarding(true);
            return;
          }
        } catch (signInErr: any) {
          console.warn("Auto sign-in for existing account failed:", signInErr);
          setAuthFormError("This email is already registered. Please switch to the Log In tab or check your password.");
          setAuthMethod("email_login");
          return;
        }
      }

      const isRestricted = err?.code === "auth/admin-restricted-operation" ||
                           err?.code === "auth/operation-not-allowed" ||
                           String(err).includes("admin-restricted-operation") ||
                           String(err).includes("operation-not-allowed");
      
      if (isRestricted) {
        // Activate instant local account for seamless sandbox usage
        const simulatedUser = {
          uid: `local-${trimmedEmail.replace(/[^a-zA-Z0-9]/g, "-")}`,
          email: trimmedEmail,
          displayName: trimmedDisplayName || trimmedEmail.split("@")[0],
          emailVerified: true,
          isAnonymous: false,
        };
        
        const localUsers = JSON.parse(localStorage.getItem("ENGEZ_LOCAL_USERS") || "[]");
        const existingIdx = localUsers.findIndex((u: any) => u.email.toLowerCase() === trimmedEmail.toLowerCase());
        
        if (existingIdx >= 0) {
          localUsers[existingIdx] = {
            ...localUsers[existingIdx],
            password: password,
            displayName: simulatedUser.displayName,
            emailVerified: true
          };
        } else {
          localUsers.push({
            email: trimmedEmail,
            password: password,
            displayName: simulatedUser.displayName,
            uid: simulatedUser.uid,
            emailVerified: true
          });
        }

        localStorage.setItem("ENGEZ_LOCAL_USERS", JSON.stringify(localUsers));
        localStorage.setItem("ENGEZ_SIMULATED_USER", JSON.stringify(simulatedUser));
        localStorage.setItem("ENGEZ_DISMISSED_ONBOARDING", "true");
        sessionStorage.setItem("ENGEZ_DISMISSED_ONBOARDING", "true");
        
        setCurrentUser(simulatedUser as any);
        setOfflineMode(true);
        setDismissedOnboarding(true);
        return;
      }

      console.warn("Email sign-up notification:", err?.message || err);
      setAuthFormError(err?.message || "Sign up failed. Please check your credentials.");
    } finally {
      setIsAuthSubmitLoading(false);
    }
  };

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setAuthFormError("Email and Password are required.");
      return;
    }
    setIsAuthSubmitLoading(true);
    setAuthFormError(null);
    try {
      const res = await emailSignIn(email, password);
      if (res) {
        sessionStorage.setItem("ENGEZ_DISMISSED_ONBOARDING", "true");
        setDismissedOnboarding(true);
      }
    } catch (err: any) {
      const isRestricted = err?.code === "auth/admin-restricted-operation" ||
                           err?.code === "auth/operation-not-allowed" ||
                           String(err).includes("admin-restricted-operation") ||
                           String(err).includes("operation-not-allowed");
      
      // Look up locally registered accounts before throwing error
      const localUsers = JSON.parse(localStorage.getItem("ENGEZ_LOCAL_USERS") || "[]");
      const found = localUsers.find((u: any) => u.email.toLowerCase() === email.toLowerCase());
      
      if (found && found.password === password) {
        const simulatedUser = {
          uid: found.uid || `local-${email.replace(/[^a-zA-Z0-9]/g, "-")}`,
          email: found.email,
          displayName: found.displayName || found.email.split("@")[0],
          emailVerified: true,
          isAnonymous: false,
        };
        localStorage.setItem("ENGEZ_SIMULATED_USER", JSON.stringify(simulatedUser));
        localStorage.setItem("ENGEZ_DISMISSED_ONBOARDING", "true");
        sessionStorage.setItem("ENGEZ_DISMISSED_ONBOARDING", "true");
        setCurrentUser(simulatedUser as any);
        setOfflineMode(true);
        setDismissedOnboarding(true);
        return;
      } else if (isRestricted) {
        // Auto-register on the fly if the provider is locked/restricted
        const simulatedUser = {
          uid: `local-${email.replace(/[^a-zA-Z0-9]/g, "-")}`,
          email: email,
          displayName: email.split("@")[0],
          emailVerified: true,
          isAnonymous: false,
        };
        localUsers.push({
          email: email,
          password: password,
          displayName: email.split("@")[0],
          uid: simulatedUser.uid
        });
        localStorage.setItem("ENGEZ_LOCAL_USERS", JSON.stringify(localUsers));
        localStorage.setItem("ENGEZ_SIMULATED_USER", JSON.stringify(simulatedUser));
        localStorage.setItem("ENGEZ_DISMISSED_ONBOARDING", "true");
        sessionStorage.setItem("ENGEZ_DISMISSED_ONBOARDING", "true");
        
        setCurrentUser(simulatedUser as any);
        setOfflineMode(true);
        setDismissedOnboarding(true);
        return;
      }
      console.warn("Email sign-in notification:", err?.message || err);
      setAuthFormError(err?.message || "Log in failed. Please check your email and password.");
    } finally {
      setIsAuthSubmitLoading(false);
    }
  };

  // 1. MOTIVATION CARD CELEBRATION STATE
  const [celebrationVisible, setCelebrationVisible] = useState(false);

  // 2. MAIN STATE: SCHOLAR STATS
  const [streak, setStreak] = useState<number>(() => {
    const saved = localStorage.getItem("ENGEZ_STREAK_V4");
    return saved ? parseInt(saved, 10) : 0;
  });
  useEffect(() => {
    localStorage.setItem("ENGEZ_STREAK_V4", streak.toString());
  }, [streak]);

  // 3. MAIN STATE: FOCUS TIMER & STOPWATCH
  const [focusMinutesSelected, setFocusMinutesSelected] = useState(50);
  const [focusSecondsRemaining, setFocusSecondsRemaining] = useState(50 * 60);
  const [focusModeActive, setFocusModeActive] = useState(false);
  const [isFocusFullscreen, setIsFocusFullscreen] = useState(false);
  const [focusSessionsCount, setFocusSessionsCount] = useState<number>(() => {
    const saved = localStorage.getItem("ENGEZ_FOCUS_SESSIONS_COUNT") || localStorage.getItem("ENGEZ_POMODOROS_COUNT");
    return saved ? parseInt(saved, 10) : 0;
  });

  useEffect(() => {
    localStorage.setItem("ENGEZ_FOCUS_SESSIONS_COUNT", focusSessionsCount.toString());
  }, [focusSessionsCount]);

  // STOPWATCH STATE (Accurate count-up, persistent across tabs)
  const [focusToolMode, setFocusToolMode] = useState<"timer" | "stopwatch">(() => {
    try {
      const saved = localStorage.getItem("ENGEZ_FOCUS_TOOL_MODE");
      return (saved === "stopwatch" || saved === "timer") ? saved : "timer";
    } catch {
      return "timer";
    }
  });

  const [stopwatchSeconds, setStopwatchSeconds] = useState<number>(() => {
    try {
      const saved = localStorage.getItem("ENGEZ_STOPWATCH_SECS");
      return saved ? parseInt(saved, 10) || 0 : 0;
    } catch {
      return 0;
    }
  });

  const [stopwatchActive, setStopwatchActive] = useState(false);
  const [stopwatchPaused, setStopwatchPaused] = useState(false);
  const [stopwatchLaps, setStopwatchLaps] = useState<StopwatchLap[]>(() => {
    try {
      const saved = localStorage.getItem("ENGEZ_STOPWATCH_LAPS");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem("ENGEZ_FOCUS_TOOL_MODE", focusToolMode);
  }, [focusToolMode]);

  useEffect(() => {
    localStorage.setItem("ENGEZ_STOPWATCH_SECS", stopwatchSeconds.toString());
  }, [stopwatchSeconds]);

  useEffect(() => {
    localStorage.setItem("ENGEZ_STOPWATCH_LAPS", JSON.stringify(stopwatchLaps));
  }, [stopwatchLaps]);

  // Keep the device screen awake whenever either the study countdown timer or stopwatch is active
  useScreenWakeLock(focusModeActive || stopwatchActive);

  // TOTAL & WEEKLY FOCUS MINUTES (Real minutes counted from Timer & Stopwatch, resets every Monday)
  const [focusMinutesThisWeek, setFocusMinutesThisWeek] = useState<number>(() => {
    try {
      const currentWeek = getCurrentWeekIdentifier();
      const savedWeek = localStorage.getItem("ENGEZ_USER_CURRENT_WEEK_ID");
      if (savedWeek && savedWeek !== currentWeek) {
        localStorage.setItem("ENGEZ_USER_CURRENT_WEEK_ID", currentWeek);
        localStorage.setItem("ENGEZ_USER_WEEKLY_FOCUS_MINUTES", "0");
        return 0;
      }
      const saved = localStorage.getItem("ENGEZ_USER_WEEKLY_FOCUS_MINUTES");
      if (saved) {
        const parsed = parseInt(saved, 10);
        // Wipe legacy fake 145 minutes so student starts with real minutes
        if (parsed === 145) {
          localStorage.setItem("ENGEZ_USER_WEEKLY_FOCUS_MINUTES", "0");
          return 0;
        }
        if (!isNaN(parsed) && parsed >= 0) return parsed;
      }
    } catch (e) {}
    return 0; // Pure 0 for real study counting
  });

  useEffect(() => {
    localStorage.setItem("ENGEZ_USER_WEEKLY_FOCUS_MINUTES", focusMinutesThisWeek.toString());
    localStorage.setItem("ENGEZ_USER_CURRENT_WEEK_ID", getCurrentWeekIdentifier());
  }, [focusMinutesThisWeek]);

  const [totalFocusMinutes, setTotalFocusMinutes] = useState<number>(() => {
    try {
      const saved = localStorage.getItem("ENGEZ_USER_TOTAL_FOCUS_MINUTES");
      if (saved) {
        const parsed = parseInt(saved, 10);
        if (parsed === 145) {
          localStorage.setItem("ENGEZ_USER_TOTAL_FOCUS_MINUTES", "0");
          return 0;
        }
        if (!isNaN(parsed) && parsed >= 0) return parsed;
      }
    } catch (e) {}
    return 0;
  });

  useEffect(() => {
    localStorage.setItem("ENGEZ_USER_TOTAL_FOCUS_MINUTES", totalFocusMinutes.toString());
  }, [totalFocusMinutes]);

  const handleRecordFocusMinute = (minutesToAdd = 1) => {
    const currentWeek = getCurrentWeekIdentifier();
    const savedWeek = localStorage.getItem("ENGEZ_USER_CURRENT_WEEK_ID");
    
    // Automatic weekly reset every Monday
    if (savedWeek && savedWeek !== currentWeek) {
      localStorage.setItem("ENGEZ_USER_CURRENT_WEEK_ID", currentWeek);
      setFocusMinutesThisWeek(minutesToAdd);
      localStorage.setItem("ENGEZ_USER_WEEKLY_FOCUS_MINUTES", minutesToAdd.toString());
    } else {
      setFocusMinutesThisWeek((prev) => {
        const cleanPrev = prev === 145 ? 0 : Math.max(0, prev);
        const next = cleanPrev + minutesToAdd;
        localStorage.setItem("ENGEZ_USER_WEEKLY_FOCUS_MINUTES", next.toString());
        return next;
      });
    }

    setTotalFocusMinutes((prev) => {
      const cleanPrev = prev === 145 ? 0 : Math.max(0, prev);
      const next = cleanPrev + minutesToAdd;
      localStorage.setItem("ENGEZ_USER_TOTAL_FOCUS_MINUTES", next.toString());
      return next;
    });
  };

  const timerSecondsElapsedRef = useRef(0);
  const lastTickTimeRef = useRef<number>(Date.now());

  // Focus Timer interval effect: accurately records each 60 seconds passed towards real study minutes
  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;
    if (focusModeActive && focusSecondsRemaining > 0) {
      lastTickTimeRef.current = Date.now();
      interval = setInterval(() => {
        const now = Date.now();
        const deltaMs = now - lastTickTimeRef.current;
        lastTickTimeRef.current = now;
        
        // Accurate elapsed seconds calculation (resilient to tab switching & throttling)
        const secondsElapsed = Math.max(1, Math.round(deltaMs / 1000));

        setFocusSecondsRemaining((prev) => {
          const next = Math.max(0, prev - secondsElapsed);
          timerSecondsElapsedRef.current += secondsElapsed;
          
          if (timerSecondsElapsedRef.current >= 60) {
            const minutesCompleted = Math.floor(timerSecondsElapsedRef.current / 60);
            timerSecondsElapsedRef.current = timerSecondsElapsedRef.current % 60;
            handleRecordFocusMinute(minutesCompleted);
          }
          return next;
        });
      }, 1000);
    } else if (focusSecondsRemaining === 0 && focusModeActive) {
      setFocusModeActive(false);
      pauseSoundscape();
      
      // If there were >= 30 seconds of study remaining in this cycle, credit 1 full minute
      if (timerSecondsElapsedRef.current >= 30) {
        timerSecondsElapsedRef.current = 0;
        handleRecordFocusMinute(1);
      }
      
      setStreak((prev) => prev + 1);
      setFocusSessionsCount((prev) => prev + 1);
      setCelebrationVisible(true);
      setFocusSecondsRemaining(focusMinutesSelected * 60);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [focusModeActive, focusSecondsRemaining, focusMinutesSelected]);

  // STOPWATCH ENGINE: accurately ticks and records each 60 seconds passed towards real study minutes
  const swLastTickRef = useRef<number>(Date.now());
  const swSecondsElapsedRef = useRef<number>(0);

  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;
    if (stopwatchActive) {
      swLastTickRef.current = Date.now();
      interval = setInterval(() => {
        const now = Date.now();
        const deltaMs = now - swLastTickRef.current;
        swLastTickRef.current = now;
        const deltaSecs = Math.max(1, Math.round(deltaMs / 1000));

        setStopwatchSeconds((prev) => {
          const next = prev + deltaSecs;
          swSecondsElapsedRef.current += deltaSecs;
          if (swSecondsElapsedRef.current >= 60) {
            const mins = Math.floor(swSecondsElapsedRef.current / 60);
            swSecondsElapsedRef.current = swSecondsElapsedRef.current % 60;
            handleRecordFocusMinute(mins);
          }
          return next;
        });
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [stopwatchActive]);

  const handleStartStopwatch = () => {
    setStopwatchActive(true);
    setStopwatchPaused(false);
  };

  const handlePauseStopwatch = () => {
    setStopwatchActive(false);
    setStopwatchPaused(true);
    pauseSoundscape();
  };

  const handleResetStopwatch = () => {
    setStopwatchActive(false);
    setStopwatchPaused(false);
    setStopwatchSeconds(0);
    setStopwatchLaps([]);
    pauseSoundscape();
  };

  const handleLapStopwatch = () => {
    if (stopwatchSeconds === 0) return;
    const previousTotal = stopwatchLaps.length > 0 ? stopwatchLaps[0].splitSeconds : 0;
    const lapTime = stopwatchSeconds - previousTotal;
    const newLap: StopwatchLap = {
      id: "lap_" + Date.now(),
      lapNumber: stopwatchLaps.length + 1,
      splitSeconds: stopwatchSeconds,
      lapSeconds: Math.max(0, lapTime),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    };
    setStopwatchLaps([newLap, ...stopwatchLaps]);
  };

  const handleClearStopwatchLaps = () => {
    setStopwatchLaps([]);
  };

  const formatStopwatchTime = (totalSecs: number) => {
    const hours = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;
    return `${hours.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  const handleDurationChange = (mins: number) => {
    setFocusMinutesSelected(mins);
    setFocusSecondsRemaining(mins * 60);
    setFocusModeActive(false);
  };

  const handleStartFocus = () => {
    setFocusModeActive(true);
  };

  const handlePauseFocus = () => {
    setFocusModeActive(false);
    pauseSoundscape();
  };

  const handleResetFocus = () => {
    setFocusModeActive(false);
    setFocusSecondsRemaining(focusMinutesSelected * 60);
    pauseSoundscape();
  };

  const handleStopFocus = () => {
    setFocusModeActive(false);
    pauseSoundscape();
  };

  const formatFocusTime = () => {
    const hours = Math.floor(focusSecondsRemaining / 3600);
    const mins = Math.floor((focusSecondsRemaining % 3600) / 60);
    const secs = focusSecondsRemaining % 60;
    return `${hours.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  const isTimerPaused = !focusModeActive && focusSecondsRemaining < focusMinutesSelected * 60 && focusSecondsRemaining > 0;

  // 4. MAIN STATE: STUDY TASKS DATAPACK
  const [tasks, setTasks] = useState<Task[]>(() => {
    const saved = localStorage.getItem("ENGEZ_TASKS_V3");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const testSubjects = [
            "cambridge physics",
            "digital sat math",
            "college chemistry",
            "english literature"
          ];
          return parsed.filter((t: Task) => !testSubjects.includes((t.subject || "").trim().toLowerCase()));
        }
      } catch (e) {
        console.error("Failed to parse tasks:", e);
      }
    }
    return [];
  });

  useEffect(() => {
    localStorage.setItem("ENGEZ_TASKS_V3", JSON.stringify(tasks));
  }, [tasks]);

  // DYNAMIC CUSTOM SUBJECTS STATE (NO TEST SUBJECTS)
  const [subjects, setSubjects] = useState<string[]>(() => {
    const saved = localStorage.getItem("ENGEZ_SUBJECTS_V3");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const testSubjects = [
            "cambridge physics",
            "digital sat math",
            "college chemistry",
            "english literature"
          ];
          return parsed.filter((s: any) => typeof s === "string" && !testSubjects.includes(s.trim().toLowerCase()));
        }
      } catch (e) {
        console.error("Failed to parse subjects:", e);
      }
    }
    return [];
  });

  useEffect(() => {
    localStorage.setItem("ENGEZ_SUBJECTS_V3", JSON.stringify(subjects));
  }, [subjects]);

  const handleAddSubject = (newSubj: string) => {
    const trimmed = newSubj.trim();
    if (!trimmed) return;

    // Deep Threat Inspection
    const threatCheck = checkPayloadForThreats(trimmed);
    if (threatCheck.isThreat) {
      triggerSecurityLockdown(
        `Hostile injection detected in Subject creation: ${threatCheck.details || threatCheck.threatType}`
      );
      return;
    }

    if (!subjects.includes(trimmed)) {
      setSubjects((prev) => [...prev, trimmed]);
    }
  };

  const handleDeleteSubject = (subjToDelete: string) => {
    setSubjects((prev) => prev.filter((s) => s !== subjToDelete));
  };

  // SYSTEM LOGISTICS AND DISPLAY SETTINGS
  const [settings, setSettings] = useState(() => {
    // A saved explicit choice wins. Otherwise follow the system theme (index.html applies the same rule before first paint).
    const hasExplicitThemeChoice = localStorage.getItem("ENGEZ_THEME_USER_OVERRIDE");
    const systemTheme: "light" | "dark" =
      "light";
    const saved = localStorage.getItem("ENGEZ_SETTINGS_V3");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          ...parsed,
          themeMode: (hasExplicitThemeChoice && (parsed.themeMode === "light" || parsed.themeMode === "dark")
            ? parsed.themeMode
            : systemTheme) as "light" | "dark"
        };
      } catch (e) {
        console.error("Failed to parse settings:", e);
      }
    }
    return {
      timeSystem: "12" as "12" | "24",
      themeMode: systemTheme
    };
  });

  useEffect(() => {
    localStorage.setItem("ENGEZ_SETTINGS_V3", JSON.stringify(settings));
    const root = document.documentElement;
    if (settings.themeMode === "light") {
      root.classList.add("theme-light");
      root.classList.remove("theme-dark");
      root.setAttribute("data-theme", "engez-light");
    } else {
      root.classList.remove("theme-light");
      root.classList.add("theme-dark");
      root.setAttribute("data-theme", "engez-dark");
    }

    // Keep the browser chrome, favicon and touch icon in step with the active theme
    const themeColor = document.querySelector<HTMLMetaElement>("meta[name='theme-color']");
    if (themeColor) themeColor.content = settings.themeMode === "light" ? "#f5f1e8" : "#12110f";
    const favicon = document.querySelector<HTMLLinkElement>("link[rel*='icon']");
    const appleIcon = document.querySelector<HTMLLinkElement>("link[rel='apple-touch-icon']");
    const iconPath = settings.themeMode === "light"
      ? "/engez_brand_emblem.svg?v=5"
      : "/engez_brand_emblem_dark.svg?v=5";
    if (favicon) {
      favicon.href = iconPath;
    }
    if (appleIcon) {
      appleIcon.href = iconPath;
    }
  }, [settings]);

  const handleUpdateSettings = (newSettingsFields: Partial<typeof settings>) => {
    if (newSettingsFields.themeMode) {
      localStorage.setItem("ENGEZ_THEME_USER_OVERRIDE", "true");
    }
    setSettings((prev) => ({
      ...prev,
      ...newSettingsFields
    }));
  };

  const handleToggleTheme = () => {
    handleUpdateSettings({ themeMode: settings.themeMode === "light" ? "dark" : "light" });
  };

  // DAILY PLANNER TASKS live here, not inside the planner tab, so the planner, the overview,
  // the header count and the phone dock all show the same list.
  const [plannerTasks, setPlannerTasks] = useState<PlannerTask[]>(() => {
    try {
      const saved = localStorage.getItem("ENGEZ_DAILY_PLANNER_TASKS_V1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (t: PlannerTask) =>
              t.id !== "default_task_1" &&
              t.id !== "default_task_2" &&
              !t.title?.toLowerCase().includes("cambridge math past paper 4") &&
              !t.title?.toLowerCase().includes("biology chapter 5 cell division")
          );
        }
      }
    } catch {
      // fall back to an empty list
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem("ENGEZ_DAILY_PLANNER_TASKS_V1", JSON.stringify(plannerTasks));
    } catch (err) {
      console.warn("Could not save daily planner tasks to localStorage:", err);
    }
  }, [plannerTasks]);

  const handleTogglePlannerTask = (id: string) => {
    setPlannerTasks((prev) => prev.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t)));
  };

  const plannerTasksLeft = plannerTasks.filter((t) => !t.completed).length;

  // SEARCH PALETTE (Ctrl or Cmd + K)
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsPaletteOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Add new task on matrices: connects to express api server with WAF validation
  const handleAddTask = async (newTaskData: Omit<Task, "id" | "completed">) => {
    // Deep Threat Inspection across all fields
    const combinedPayload = `${newTaskData.title} ${newTaskData.subject} ${newTaskData.details} ${newTaskData.priority}`;
    const threatCheck = checkPayloadForThreats(combinedPayload);
    if (threatCheck.isThreat) {
      triggerSecurityLockdown(
        `Intrusion attempt blocked in Task creation: ${threatCheck.details || threatCheck.threatType}`
      );
      return;
    }

    const tempId = "task-" + Date.now();
    const tempTask: Task = {
      ...newTaskData,
      id: tempId,
      completed: false,
      isPrioritizing: true,
    };

    setTasks((prev) => [tempTask, ...prev]);

    try {
      const idToken = await getFirebaseIdToken();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (idToken) {
        headers["Authorization"] = `Bearer ${idToken}`;
      }

      const response = await fetch("/api/gemini/prioritize", {
        method: "POST",
        headers,
        body: JSON.stringify({
          title: newTaskData.title,
          subject: newTaskData.subject,
          examDate: newTaskData.examDate,
          priority: newTaskData.priority,
          details: newTaskData.details,
          dueDate: newTaskData.dueDate,
          dueTime: newTaskData.dueTime,
        }),
      });

      if (!response.ok) {
        if (response.status === 403) {
          const errJson = await response.json().catch(() => ({}));
          triggerSecurityLockdown(
            errJson.reason || "Access Quarantined by WAF Shield",
            errJson.incidentId
          );
          return;
        }
        throw new Error("Tutor API failed to prioritize.");
      }

      const rawAiData = await response.json();
      setTasks((prev) =>
        prev.map((t) =>
          t.id === tempId
            ? {
                ...t,
                estimatedMinutes: rawAiData.estimatedMinutes,
                difficulty: rawAiData.difficulty,
                aiTip: rawAiData.studyTip,
                aiBreakdown: rawAiData.breakdown,
                isPrioritizing: false,
              }
            : t
        )
      );
    } catch (err) {
      console.error("AI estimation fetch error, keeping default fallback values", err);
      setTasks((prev) =>
        prev.map((t) =>
          t.id === tempId
            ? {
                ...t,
                estimatedMinutes: 40,
                difficulty: "Medium",
                aiTip: "Ready in local mode. Check the mark scheme guidelines.",
                aiBreakdown: "Classified assessment assigned.",
                isPrioritizing: false,
              }
            : t
        )
      );
    }
  };

  const handleRefreshTaskAi = async (id: string) => {
    const task = tasks.find((t) => t.id === id);
    if (!task) return;

    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, isPrioritizing: true } : t))
    );

    try {
      const idToken = await getFirebaseIdToken();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (idToken) {
        headers["Authorization"] = `Bearer ${idToken}`;
      }

      const response = await fetch("/api/gemini/prioritize", {
        method: "POST",
        headers,
        body: JSON.stringify({
          title: task.title,
          subject: task.subject,
          examDate: task.examDate,
          priority: task.priority,
          details: task.details,
          dueDate: task.dueDate,
          dueTime: task.dueTime,
        }),
      });

      if (!response.ok) throw new Error("API prioritization fail");

      const rawAiData = await response.json();
      setTasks((prev) =>
        prev.map((t) =>
          t.id === id
            ? {
                ...t,
                estimatedMinutes: rawAiData.estimatedMinutes,
                difficulty: rawAiData.difficulty,
                aiTip: rawAiData.studyTip,
                aiBreakdown: rawAiData.breakdown,
                isPrioritizing: false,
              }
            : t
        )
      );
    } catch (err) {
      console.warn("Local refresh fallbacks active:", err);
      setTasks((prev) =>
        prev.map((t) => (t.id === id ? { ...t, isPrioritizing: false } : t))
      );
    }
  };

  const handleToggleTask = (id: string) => {
    setTasks((prev) => {
      const updated = prev.map((t) => {
        if (t.id === id) {
          const nextCompleted = !t.completed;
          if (nextCompleted) {
            setCelebrationVisible(true);
          }
          return { ...t, completed: nextCompleted };
        }
        return t;
      });
      return updated;
    });
  };

  const handleDeleteTask = (id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
  };

  const handleDeleteAllTasks = () => {
    setTasks([]);
  };

  // 5. MAIN STATE: PASTPAPERS & SCHEMES DATAPACK
  const [papers, setPapers] = useState<PastPaper[]>(() => {
    const saved = localStorage.getItem("ENGEZ_PAPERS_V4");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error("Failed to parse papers:", e);
      }
    }
    return [];
  });

  useEffect(() => {
    localStorage.setItem("ENGEZ_PAPERS_V4", JSON.stringify(papers));
  }, [papers]);

  const [selectedPaper, setSelectedPaper] = useState<PastPaper | null>(null);

  // 6. STUDY APPS DATA LIST (Stateful, Multi-tier Account Persistence)
  const DEFAULT_STUDY_APPS: StudyApp[] = [];

  const [appSavedNotice, setAppSavedNotice] = useState<string | null>(null);

  const [apps, setApps] = useState<StudyApp[]>(() => {
    // Check if there is an active simulated user stored
    try {
      const storedSimulated = localStorage.getItem("ENGEZ_SIMULATED_USER");
      if (storedSimulated) {
        const parsedUser = JSON.parse(storedSimulated);
        if (parsedUser?.uid) {
          const userApps = localStorage.getItem(`ENGEZ_USER_APPS_${parsedUser.uid}`);
          if (userApps) {
            const parsed = JSON.parse(userApps);
            if (Array.isArray(parsed) && parsed.length > 0) return parsed;
          }
        }
      }
    } catch (e) {}

    const saved = localStorage.getItem("ENGEZ_STUDY_APPS_V3");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch (e) {
        console.error("Failed to parse saved study apps:", e);
      }
    }
    return DEFAULT_STUDY_APPS;
  });

  useEffect(() => {
    localStorage.setItem("ENGEZ_STUDY_APPS_V3", JSON.stringify(apps));
    if (currentUser?.uid) {
      localStorage.setItem(`ENGEZ_USER_APPS_${currentUser.uid}`, JSON.stringify(apps));
    }
  }, [apps, currentUser]);

  const handleAddApp = async (newApp: Omit<StudyApp, "id">) => {
    const freshApp: StudyApp = {
      ...newApp,
      id: "app-" + Date.now()
    };
    const updatedApps = [...apps, freshApp];
    setApps(updatedApps);
    localStorage.setItem("ENGEZ_STUDY_APPS_V3", JSON.stringify(updatedApps));

    if (currentUser?.uid) {
      localStorage.setItem(`ENGEZ_USER_APPS_${currentUser.uid}`, JSON.stringify(updatedApps));
      await saveUserApps(currentUser.uid, updatedApps);
      saveUserWorkspace(currentUser.uid, {
        uid: currentUser.uid,
        email: currentUser.email || "",
        streak,
        subjects,
        tasks,
        classes: [],
        apps: updatedApps,
        papers
      }).catch((err) => console.warn("App workspace save notice:", err));
      setAppSavedNotice(
        isCloudAccount(currentUser)
          ? `"${freshApp.name}" saved to your account.`
          : `"${freshApp.name}" saved on this device. Sign in to keep it across devices.`
      );
    } else {
      setAppSavedNotice(`"${freshApp.name}" saved on this device. Sign in to keep it across devices.`);
    }

    setTimeout(() => setAppSavedNotice(null), 4000);
  };

  const handleDeleteApp = async (id: string) => {
    const appToDelete = apps.find(a => a.id === id);
    const updatedApps = apps.filter((app) => app.id !== id);
    setApps(updatedApps);
    localStorage.setItem("ENGEZ_STUDY_APPS_V3", JSON.stringify(updatedApps));

    if (currentUser?.uid) {
      localStorage.setItem(`ENGEZ_USER_APPS_${currentUser.uid}`, JSON.stringify(updatedApps));
      await saveUserApps(currentUser.uid, updatedApps);
      saveUserWorkspace(currentUser.uid, {
        uid: currentUser.uid,
        email: currentUser.email || "",
        streak,
        subjects,
        tasks,
        classes: [],
        apps: updatedApps,
        papers,
        habits,
        habitLogs,
        habitStartDate
      }).catch((err) => console.warn("App delete sync notice:", err));
    }
    if (appToDelete) {
      setAppSavedNotice(`Removed "${appToDelete.name}" from your apps.`);
      setTimeout(() => setAppSavedNotice(null), 3000);
    }
  };

  const handleEditApp = async (updatedApp: StudyApp) => {
    const updatedApps = apps.map((app) => (app.id === updatedApp.id ? updatedApp : app));
    setApps(updatedApps);
    localStorage.setItem("ENGEZ_STUDY_APPS_V3", JSON.stringify(updatedApps));

    if (currentUser?.uid) {
      localStorage.setItem(`ENGEZ_USER_APPS_${currentUser.uid}`, JSON.stringify(updatedApps));
      await saveUserApps(currentUser.uid, updatedApps);
      saveUserWorkspace(currentUser.uid, {
        uid: currentUser.uid,
        email: currentUser.email || "",
        streak,
        subjects,
        tasks,
        classes: [],
        apps: updatedApps,
        papers,
        habits,
        habitLogs,
        habitStartDate
      }).catch((err) => console.warn("App edit sync notice:", err));
    }
    setAppSavedNotice(`Updated portal "${updatedApp.name}".`);
    setTimeout(() => setAppSavedNotice(null), 3000);
  };

  const handleResetDefaultApps = async () => {
    setApps(DEFAULT_STUDY_APPS);
    localStorage.setItem("ENGEZ_STUDY_APPS_V3", JSON.stringify(DEFAULT_STUDY_APPS));
    if (currentUser?.uid) {
      localStorage.setItem(`ENGEZ_USER_APPS_${currentUser.uid}`, JSON.stringify(DEFAULT_STUDY_APPS));
      await saveUserApps(currentUser.uid, DEFAULT_STUDY_APPS);
      saveUserWorkspace(currentUser.uid, {
        uid: currentUser.uid,
        email: currentUser.email || "",
        streak,
        subjects,
        tasks,
        classes: [],
        apps: DEFAULT_STUDY_APPS,
        papers
      }).catch(() => {});
    }
    setAppSavedNotice("Reset to default study apps.");
    setTimeout(() => setAppSavedNotice(null), 3000);
  };

  // ---------------------------------------------------------------------------
  // HABIT TRACKER STATE & PERSISTENCE
  // ---------------------------------------------------------------------------
  // Empty default habits list - no test subjects or placeholder habits
  const DEFAULT_HABITS: HabitItem[] = [];

  // Helper to filter out any test subjects or placeholder habits
  const isTestSubjectHabit = (h: HabitItem) => {
    if (!h) return false;
    const testIds = ["habit_1", "habit_2", "habit_3", "habit_4"];
    const testNames = ["Workout", "Solve Chemistry", "Solve Math", "Solve CS"];
    return testIds.includes(h.id) || testNames.includes(h.name);
  };

  const [habits, setHabits] = useState<HabitItem[]>(() => {
    try {
      const storedSimulated = localStorage.getItem("ENGEZ_SIMULATED_USER");
      if (storedSimulated) {
        const parsedUser = JSON.parse(storedSimulated);
        if (parsedUser?.uid) {
          const userHabits = localStorage.getItem(`ENGEZ_USER_HABITS_${parsedUser.uid}`);
          if (userHabits) {
            const parsed = JSON.parse(userHabits);
            if (Array.isArray(parsed?.habits)) {
              return parsed.habits.filter((h: HabitItem) => !isTestSubjectHabit(h));
            }
          }
        }
      }
    } catch (e) {}

    const saved = localStorage.getItem("ENGEZ_HABITS_LIST_V1");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter((h: HabitItem) => !isTestSubjectHabit(h));
        }
      } catch (e) {}
    }
    return DEFAULT_HABITS;
  });

  const [habitLogs, setHabitLogs] = useState<Record<string, HabitDayLog>>(() => {
    try {
      const storedSimulated = localStorage.getItem("ENGEZ_SIMULATED_USER");
      if (storedSimulated) {
        const parsedUser = JSON.parse(storedSimulated);
        if (parsedUser?.uid) {
          const userHabits = localStorage.getItem(`ENGEZ_USER_HABITS_${parsedUser.uid}`);
          if (userHabits) {
            const parsed = JSON.parse(userHabits);
            if (parsed?.habitLogs && typeof parsed.habitLogs === "object") return parsed.habitLogs;
          }
        }
      }
    } catch (e) {}

    const saved = localStorage.getItem("ENGEZ_HABIT_LOGS_V1");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object") return parsed;
      } catch (e) {}
    }
    return {};
  });

  const [habitStartDate, setHabitStartDate] = useState<string>(() => {
    try {
      const storedSimulated = localStorage.getItem("ENGEZ_SIMULATED_USER");
      if (storedSimulated) {
        const parsedUser = JSON.parse(storedSimulated);
        if (parsedUser?.uid) {
          const userHabits = localStorage.getItem(`ENGEZ_USER_HABITS_${parsedUser.uid}`);
          if (userHabits) {
            const parsed = JSON.parse(userHabits);
            if (parsed?.habitStartDate) return parsed.habitStartDate;
          }
        }
      }
    } catch (e) {}

    const saved = localStorage.getItem("ENGEZ_HABIT_START_DATE_V1");
    if (saved) return saved;

    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  });

  // Local storage caching for habits
  useEffect(() => {
    localStorage.setItem("ENGEZ_HABITS_LIST_V1", JSON.stringify(habits));
    localStorage.setItem("ENGEZ_HABIT_LOGS_V1", JSON.stringify(habitLogs));
    localStorage.setItem("ENGEZ_HABIT_START_DATE_V1", habitStartDate);

    if (currentUser?.uid) {
      localStorage.setItem(`ENGEZ_USER_HABITS_${currentUser.uid}`, JSON.stringify({
        habits,
        habitLogs,
        habitStartDate
      }));
    }
  }, [habits, habitLogs, habitStartDate, currentUser]);

  const handleUpdateHabits = async (updatedHabits: HabitItem[]) => {
    setHabits(updatedHabits);
    localStorage.setItem("ENGEZ_HABITS_LIST_V1", JSON.stringify(updatedHabits));
    if (currentUser?.uid) {
      localStorage.setItem(`ENGEZ_USER_HABITS_${currentUser.uid}`, JSON.stringify({
        habits: updatedHabits,
        habitLogs,
        habitStartDate
      }));
      await saveUserHabits(currentUser.uid, updatedHabits, habitLogs, habitStartDate);
    }
  };

  const handleUpdateLogs = async (updatedLogs: Record<string, HabitDayLog>) => {
    setHabitLogs(updatedLogs);
    localStorage.setItem("ENGEZ_HABIT_LOGS_V1", JSON.stringify(updatedLogs));
    if (currentUser?.uid) {
      localStorage.setItem(`ENGEZ_USER_HABITS_${currentUser.uid}`, JSON.stringify({
        habits,
        habitLogs: updatedLogs,
        habitStartDate
      }));
      await saveUserHabits(currentUser.uid, habits, updatedLogs, habitStartDate);
    }
  };

  const handleUpdateStartDate = async (newStartDate: string) => {
    setHabitStartDate(newStartDate);
    localStorage.setItem("ENGEZ_HABIT_START_DATE_V1", newStartDate);
    if (currentUser?.uid) {
      localStorage.setItem(`ENGEZ_USER_HABITS_${currentUser.uid}`, JSON.stringify({
        habits,
        habitLogs,
        habitStartDate: newStartDate
      }));
      await saveUserHabits(currentUser.uid, habits, habitLogs, newStartDate);
    }
  };

  // 6. EXAM COUNTDOWNS & STUDY BUDDIES STATE
  const [exams, setExams] = useState<ExamItem[]>(() => {
    try {
      const storedSimulated = localStorage.getItem("ENGEZ_SIMULATED_USER");
      if (storedSimulated) {
        const parsedUser = JSON.parse(storedSimulated);
        if (parsedUser?.uid) {
          const userExams = localStorage.getItem(`ENGEZ_USER_EXAMS_${parsedUser.uid}`);
          if (userExams) {
            const parsed = JSON.parse(userExams);
            if (Array.isArray(parsed)) return parsed;
          }
        }
      }
    } catch (e) {}

    const saved = localStorage.getItem("ENGEZ_EXAM_COUNTDOWNS_V1");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch (e) {}
    }
    return [];
  });

  const sanitizeFriendItem = (f: any): FriendItem => {
    let minsThisWeek = typeof f.focusMinutesThisWeek === "number" && !isNaN(f.focusMinutesThisWeek) ? f.focusMinutesThisWeek : 0;
    if (minsThisWeek === 145) minsThisWeek = 0;
    let totalMins = typeof f.totalFocusMinutes === "number" && !isNaN(f.totalFocusMinutes) ? f.totalFocusMinutes : minsThisWeek;
    if (totalMins === 145) totalMins = 0;
    return {
      ...f,
      focusMinutesThisWeek: minsThisWeek,
      totalFocusMinutes: totalMins
    };
  };

  const [friends, setFriends] = useState<FriendItem[]>(() => {
    try {
      const storedSimulated = localStorage.getItem("ENGEZ_SIMULATED_USER");
      if (storedSimulated) {
        const parsedUser = JSON.parse(storedSimulated);
        if (parsedUser?.uid) {
          const userFriends = localStorage.getItem(`ENGEZ_USER_FRIENDS_${parsedUser.uid}`);
          if (userFriends) {
            const parsed = JSON.parse(userFriends);
            if (Array.isArray(parsed?.friends)) return parsed.friends.filter((f: any) => !isTestSubject(f)).map(sanitizeFriendItem);
          }
        }
      }
    } catch (e) {}

    const saved = localStorage.getItem("ENGEZ_STUDY_FRIENDS_V1");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed?.friends)) return parsed.friends.filter((f: any) => !isTestSubject(f)).map(sanitizeFriendItem);
        if (Array.isArray(parsed)) return parsed.filter((f: any) => !isTestSubject(f)).map(sanitizeFriendItem);
      } catch (e) {}
    }
    return [];
  });

  const [friendUsername, setFriendUsername] = useState<string>(() => {
    try {
      const saved = localStorage.getItem("ENGEZ_STUDY_FRIENDS_V1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.friendUsername) return parsed.friendUsername;
      }
    } catch (e) {}
    return "";
  });

  const [fiveDigitCode, setFiveDigitCode] = useState<string>(() => {
    try {
      const savedCode = localStorage.getItem("ENGEZ_USER_5DIGIT_CODE");
      if (savedCode && /^\d{5}$/.test(savedCode)) return savedCode;
      const saved = localStorage.getItem("ENGEZ_STUDY_FRIENDS_V1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.fiveDigitCode && /^\d{5}$/.test(parsed.fiveDigitCode)) return parsed.fiveDigitCode;
        if (parsed?.inviteCode && /^\d{5}$/.test(parsed.inviteCode)) return parsed.inviteCode;
      }
    } catch (e) {}
    return generateFiveDigitCode();
  });

  const [inviteCode, setInviteCode] = useState<string>(() => fiveDigitCode);

  useEffect(() => {
    if (currentUser?.uid) {
      const code = generateFiveDigitCode(currentUser.uid);
      setFiveDigitCode(code);
      setInviteCode(code);
      localStorage.setItem("ENGEZ_USER_5DIGIT_CODE", code);
    }
  }, [currentUser]);

  const [friendRequests, setFriendRequests] = useState<FriendRequestItem[]>(() => {
    try {
      const storedSimulated = localStorage.getItem("ENGEZ_SIMULATED_USER");
      if (storedSimulated) {
        const parsedUser = JSON.parse(storedSimulated);
        if (parsedUser?.uid) {
          const userFriends = localStorage.getItem(`ENGEZ_USER_FRIENDS_${parsedUser.uid}`);
          if (userFriends) {
            const parsed = JSON.parse(userFriends);
            if (Array.isArray(parsed?.friendRequests)) {
              return parsed.friendRequests.filter((r: any) => !isTestSubject(r));
            }
          }
        }
      }
    } catch (e) {}

    const saved = localStorage.getItem("ENGEZ_STUDY_FRIENDS_V1");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed?.friendRequests)) {
          return parsed.friendRequests.filter((r: any) => !isTestSubject(r));
        }
      } catch (e) {}
    }
    return [];
  });

  // Sync discoverable profile and subscribe to real friend requests & rooms across users via Firestore
  useEffect(() => {
    if (!currentUser?.uid || isGuestUid(currentUser.uid)) return;

    const userCode = fiveDigitCode || generateFiveDigitCode(currentUser.uid);

    // 1. Sync current user's discoverable public profile so other actual students can search and connect
    syncUserProfileToFirestore(
      currentUser,
      friendUsername || `@user_${currentUser.uid.slice(0, 5)}`,
      userCode,
      focusMinutesThisWeek,
      totalFocusMinutes,
      streak,
      exams.length,
      focusModeActive ? "studying" : "online"
    );

    // 2. Subscribe to incoming friend requests from actual students in real time (matches UID and 5-digit code, ZERO TEST SUBJECTS)
    const unsubIncoming = subscribeToRealFriendRequests(
      currentUser.uid, 
      (incoming) => {
        setFriendRequests((prev) => {
          const cleanPrev = (prev || []).filter((r) => !isTestSubject(r));
          const outgoing = cleanPrev.filter((r) => r.direction === "outgoing");
          const cleanIncoming = incoming.filter((r) => !isTestSubject(r));
          const incomingIds = new Set(cleanIncoming.map((r) => r.id));
          const nonDuplicatePrevIncoming = cleanPrev.filter((r) => r.direction === "incoming" && !incomingIds.has(r.id));
          return [...cleanIncoming, ...outgoing, ...nonDuplicatePrevIncoming];
        });
      },
      userCode
    );

    // 3. Subscribe to accepted friend requests: when friend accepts, sender automatically gets them in friends list!
    const unsubAccepted = subscribeToAcceptedFriendRequests(
      currentUser.uid, 
      (newAcceptedFriend) => {
        setFriends((prevFriends) => {
          if (prevFriends.some(f => f.username.toLowerCase() === newAcceptedFriend.username.toLowerCase() || f.id === newAcceptedFriend.id || (f.fiveDigitCode && f.fiveDigitCode === newAcceptedFriend.fiveDigitCode))) {
            return prevFriends;
          }
          return [newAcceptedFriend, ...prevFriends];
        });
      },
      userCode
    );

    // 4. Subscribe to collaborative study rooms user has created or joined
    const unsubRooms = subscribeToUserStudyRooms(currentUser.uid, (cloudRooms) => {
      setFriendGroups((prevGroups) => {
        const cloudRoomIds = new Set(cloudRooms.map(r => r.id));
        const nonDuplicateLocal = prevGroups.filter(g => !cloudRoomIds.has(g.id));
        return [...cloudRooms, ...nonDuplicateLocal];
      });
    });

    return () => {
      unsubIncoming();
      unsubAccepted();
      unsubRooms();
    };
  }, [currentUser, friendUsername, fiveDigitCode, focusMinutesThisWeek, totalFocusMinutes, streak, exams.length, focusModeActive]);

  useEffect(() => {
    localStorage.setItem("ENGEZ_EXAM_COUNTDOWNS_V1", JSON.stringify(exams));
    if (currentUser?.uid) {
      localStorage.setItem(`ENGEZ_USER_EXAMS_${currentUser.uid}`, JSON.stringify(exams));
    }
  }, [exams, currentUser]);

  // Helper to identify and purge test dummy group members / test subjects
  const isTestGroupMember = (m: any) => {
    return isTestSubject(m);
  };

  const sanitizeGroupMembers = (members: any[]): FriendGroupMember[] => {
    return (members || [])
      .filter((m: any) => !isTestGroupMember(m))
      .map((m: any) => ({
        id: m.id || "user_" + Math.random().toString(36).substring(2, 7),
        username: m.username || "@student",
        displayName: m.displayName || "Scholar",
        avatarUrl: m.avatarUrl || null,
        focusMinutesThisWeek: typeof m.focusMinutesThisWeek === "number" && !isNaN(m.focusMinutesThisWeek)
          ? m.focusMinutesThisWeek
          : (typeof m.focusMinutes === "number" && !isNaN(m.focusMinutes) ? m.focusMinutes : 0),
        streak: typeof m.streak === "number" ? m.streak : 1,
        isCurrentUser: !!m.isCurrentUser,
        status: m.status || "online",
        role: m.role || "member"
      }));
  };

  // FRIEND GROUPS WITH LEADERBOARDS & ACTUAL FOCUS READINGS (ZERO TEST SUBJECTS)
  const [friendGroups, setFriendGroups] = useState<FriendGroup[]>(() => {
    try {
      const storedSimulated = localStorage.getItem("ENGEZ_SIMULATED_USER");
      if (storedSimulated) {
        const parsed = JSON.parse(storedSimulated);
        if (parsed?.uid) {
          const userFriends = localStorage.getItem(`ENGEZ_USER_FRIENDS_${parsed.uid}`);
          if (userFriends) {
            const p = JSON.parse(userFriends);
            if (Array.isArray(p?.friendGroups) && p.friendGroups.length > 0) {
              return p.friendGroups.map((g: any) => ({
                ...g,
                weeklyGoalMinutes: typeof g.weeklyGoalMinutes === "number" ? g.weeklyGoalMinutes : 1500,
                members: sanitizeGroupMembers(g.members)
              }));
            }
          }
        }
      }
    } catch (e) {}

    const saved = localStorage.getItem("ENGEZ_STUDY_FRIEND_GROUPS_V1");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((g: any) => ({
            ...g,
            weeklyGoalMinutes: typeof g.weeklyGoalMinutes === "number" ? g.weeklyGoalMinutes : 1500,
            members: sanitizeGroupMembers(g.members)
          }));
        }
      } catch (e) {}
    }

    return [];
  });

  // Keep current user's actual focus minutes & activity synced across all group leaderboards (purging test subjects)
  useEffect(() => {
    setFriendGroups((prevGroups) =>
      prevGroups.map((grp) => {
        const cleanMembers = grp.members.filter((m) => !isTestGroupMember(m));
        const hasCurrentUser = cleanMembers.some((m) => m.isCurrentUser || m.id === currentUser?.uid || m.id === "mem_currentUser");

        const updatedMembers = cleanMembers.map((m) =>
          m.isCurrentUser || m.id === currentUser?.uid || m.id === "mem_currentUser"
            ? {
                ...m,
                focusMinutesThisWeek: focusMinutesThisWeek,
                totalFocusMinutes: totalFocusMinutes,
                streak: streak,
                displayName: currentUser?.displayName || (m.displayName !== "You" ? m.displayName : "You"),
                username: currentUser?.displayName
                  ? `@${currentUser.displayName.toLowerCase().replace(/\s+/g, "_")}`
                  : (friendUsername || m.username),
                status: focusModeActive ? ("studying" as const) : ("online" as const)
              }
            : {
                ...m,
                focusMinutesThisWeek: m.focusMinutesThisWeek === 145 ? 0 : (typeof m.focusMinutesThisWeek === "number" && !isNaN(m.focusMinutesThisWeek) ? m.focusMinutesThisWeek : 0),
                totalFocusMinutes: m.totalFocusMinutes === 145 ? 0 : (typeof m.totalFocusMinutes === "number" && !isNaN(m.totalFocusMinutes) ? m.totalFocusMinutes : 0)
              }
        );

        if (!hasCurrentUser) {
          updatedMembers.unshift({
            id: currentUser?.uid || "mem_currentUser",
            username: friendUsername || "@student",
            displayName: currentUser?.displayName || "You",
            focusMinutesThisWeek: focusMinutesThisWeek,
            totalFocusMinutes: totalFocusMinutes,
            streak: streak,
            isCurrentUser: true,
            status: focusModeActive ? "studying" : "online",
            role: "admin"
          });
        }

        return {
          ...grp,
          members: updatedMembers
        };
      })
    );
  }, [focusMinutesThisWeek, totalFocusMinutes, streak, currentUser, friendUsername, focusModeActive]);

  useEffect(() => {
    localStorage.setItem("ENGEZ_STUDY_FRIEND_GROUPS_V1", JSON.stringify(friendGroups));
    localStorage.setItem("ENGEZ_STUDY_FRIENDS_V1", JSON.stringify({
      friends,
      friendUsername,
      inviteCode,
      friendRequests,
      friendGroups,
      totalFocusMinutes
    }));
    const activeUid = currentUser?.uid;
    if (activeUid) {
      try {
        localStorage.setItem(`ENGEZ_USER_FRIENDS_${activeUid}`, JSON.stringify({
          friends,
          friendUsername,
          inviteCode,
          friendRequests,
          friendGroups,
          totalFocusMinutes
        }));
      } catch (e) {}

      // Save to Firestore and server API backup only for authenticated non-guest users
      if (!isGuestUid(activeUid)) {
        saveUserFriendsData(
          activeUid,
          friends,
          friendUsername,
          inviteCode,
          friendRequests,
          friendGroups,
          totalFocusMinutes
        );
      }
    }
  }, [friendGroups, friends, friendUsername, inviteCode, friendRequests, totalFocusMinutes, currentUser]);

  // Auth State & Cloud sync on mount
  useEffect(() => {
    const storedSimulated = localStorage.getItem("ENGEZ_SIMULATED_USER");
    if (storedSimulated) {
      setDismissedOnboarding(true);
    }

    const fallbackTimer = setTimeout(() => {
      setIsAuthLoading(false);
    }, 3000);

    // Coming back from Google: copy the Supabase session into the app's user record before the listener reads it.
    const sessionReady = syncSupabaseSession().catch(() => false);

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      await sessionReady;
      clearTimeout(fallbackTimer);
      
      const storedSimulated = localStorage.getItem("ENGEZ_SIMULATED_USER");
      let activeUser = user;
      let isSimulated = false;
      if (!user && storedSimulated) {
        try {
          activeUser = JSON.parse(storedSimulated);
          isSimulated = true;
        } catch (e) {
          console.error("Failed to parse simulated user:", e);
        }
      }

      setCurrentUser(activeUser);
      if (activeUser) {
        setIsAuthLoading(true);
        resetFirestoreOffline();

        // 1. Immediately check if this user has apps saved in user-scoped local cache
        let userHadCachedApps = false;
        try {
          const cachedUserAppsStr = localStorage.getItem(`ENGEZ_USER_APPS_${activeUser.uid}`);
          if (cachedUserAppsStr) {
            const parsedCachedApps = JSON.parse(cachedUserAppsStr);
            if (Array.isArray(parsedCachedApps) && parsedCachedApps.length > 0) {
              setApps(parsedCachedApps);
              userHadCachedApps = true;
            }
          }
        } catch (e) {}

        try {
          // Google users: bring their cloud copy down first so the loaders below find it
          await pullUserData(activeUser.uid);
          // Fetch user workspace (tries Firestore -> server API backup -> local cache)
          const cloudData = await fetchUserWorkspace(activeUser.uid);
          if (cloudData) {
            if (cloudData.streak !== undefined) setStreak(cloudData.streak);
            if (cloudData.subjects !== undefined) setSubjects(cloudData.subjects);
            if (cloudData.tasks !== undefined) setTasks(cloudData.tasks);
            if (cloudData.papers !== undefined) setPapers(cloudData.papers);
            if (Array.isArray(cloudData.exams)) setExams(cloudData.exams);
            // Merge friends from local storage and cloud so no added friends are ever lost
            let localFriends: FriendItem[] = [];
            try {
              const localSaved = JSON.parse(
                localStorage.getItem(`ENGEZ_USER_FRIENDS_${activeUser.uid}`) ||
                localStorage.getItem("ENGEZ_STUDY_FRIENDS_V1") ||
                "{}"
              );
              localFriends = Array.isArray(localSaved?.friends) ? localSaved.friends : (Array.isArray(localSaved) ? localSaved : []);
            } catch (e) {}

            const cloudFriends = Array.isArray(cloudData.friends) ? cloudData.friends : [];
            const friendMap = new Map<string, FriendItem>();
            localFriends.filter(f => !isTestSubject(f)).forEach(f => friendMap.set(f.id, f));
            cloudFriends.filter(f => !isTestSubject(f)).forEach(f => friendMap.set(f.id, f));
            const mergedFriends = Array.from(friendMap.values());
            if (mergedFriends.length > 0) {
              setFriends(mergedFriends);
            }

            if (Array.isArray(cloudData.friendRequests)) setFriendRequests(cloudData.friendRequests);
            if (cloudData.friendUsername) setFriendUsername(cloudData.friendUsername);
            if (cloudData.inviteCode) setInviteCode(cloudData.inviteCode);

            // If cloud has apps, load them
            if (Array.isArray(cloudData.apps) && cloudData.apps.length > 0) {
              setApps(cloudData.apps);
              localStorage.setItem(`ENGEZ_USER_APPS_${activeUser.uid}`, JSON.stringify(cloudData.apps));
              localStorage.setItem("ENGEZ_STUDY_APPS_V3", JSON.stringify(cloudData.apps));
            } else {
              // If cloud workspace had empty apps, but user had apps in local cache or current state:
              // persist them to cloud so user finds them every time they sign in!
              const currentOrCachedApps = userHadCachedApps && localStorage.getItem(`ENGEZ_USER_APPS_${activeUser.uid}`)
                ? JSON.parse(localStorage.getItem(`ENGEZ_USER_APPS_${activeUser.uid}`)!) 
                : (apps.length > 0 ? apps : DEFAULT_STUDY_APPS);
              
              setApps(currentOrCachedApps);
              await saveUserApps(activeUser.uid, currentOrCachedApps);
              await saveUserWorkspace(activeUser.uid, {
                uid: activeUser.uid,
                email: activeUser.email || "",
                streak: cloudData.streak ?? streak,
                subjects: cloudData.subjects ?? subjects,
                tasks: cloudData.tasks ?? tasks,
                classes: cloudData.classes ?? [],
                apps: currentOrCachedApps,
                papers: cloudData.papers ?? papers,
                habits,
                habitLogs,
                habitStartDate,
                exams,
                friends,
                friendRequests,
                friendUsername,
                inviteCode
              });
            }

            // If cloud has habits, load them (filtering out any test subjects)
            if (Array.isArray(cloudData.habits)) {
              const cleanedHabits = cloudData.habits.filter((h: HabitItem) => !isTestSubjectHabit(h));
              setHabits(cleanedHabits);
              if (cloudData.habitLogs) setHabitLogs(cloudData.habitLogs);
              if (cloudData.habitStartDate) setHabitStartDate(cloudData.habitStartDate);
              localStorage.setItem(`ENGEZ_USER_HABITS_${activeUser.uid}`, JSON.stringify({
                habits: cleanedHabits,
                habitLogs: cloudData.habitLogs || {},
                habitStartDate: cloudData.habitStartDate || habitStartDate
              }));
              if (cleanedHabits.length !== cloudData.habits.length) {
                await saveUserHabits(activeUser.uid, cleanedHabits, cloudData.habitLogs || {}, cloudData.habitStartDate || habitStartDate);
              }
            } else {
              const cachedHabits = localStorage.getItem(`ENGEZ_USER_HABITS_${activeUser.uid}`);
              if (cachedHabits) {
                try {
                  const parsedH = JSON.parse(cachedHabits);
                  if (Array.isArray(parsedH.habits)) {
                    const cleanedH = parsedH.habits.filter((h: HabitItem) => !isTestSubjectHabit(h));
                    setHabits(cleanedH);
                    if (parsedH.habitLogs) setHabitLogs(parsedH.habitLogs);
                    if (parsedH.habitStartDate) setHabitStartDate(parsedH.habitStartDate);
                    await saveUserHabits(activeUser.uid, cleanedH, parsedH.habitLogs || {}, parsedH.habitStartDate || habitStartDate);
                  }
                } catch (e) {}
              } else {
                await saveUserHabits(activeUser.uid, habits, habitLogs, habitStartDate);
              }
            }
          } else {
            // New user or offline: save current user workspace including apps & habits
            await saveUserWorkspace(activeUser.uid, {
              uid: activeUser.uid,
              email: activeUser.email || "",
              streak,
              subjects,
              tasks,
              classes: [],
              apps,
              papers,
              habits,
              habitLogs,
              habitStartDate,
              exams,
              friends,
              friendRequests,
              friendUsername,
              inviteCode
            });
            localStorage.setItem(`ENGEZ_USER_APPS_${activeUser.uid}`, JSON.stringify(apps));
            localStorage.setItem(`ENGEZ_USER_HABITS_${activeUser.uid}`, JSON.stringify({
              habits,
              habitLogs,
              habitStartDate
            }));
          }
        } catch (e) {
          console.error("Failed to sync cloud data for logged-in user:", e);
        } finally {
          setIsAuthLoading(false);
          setOfflineMode(isSimulated || isFirestoreOffline);
        }
      } else {
        setIsAuthLoading(false);
      }
    });
    return () => unsubscribe();
  }, []);

  // Keep onboarding dismissed when a user is loaded
  useEffect(() => {
    if (currentUser) {
      localStorage.setItem("ENGEZ_DISMISSED_ONBOARDING", "true");
      sessionStorage.setItem("ENGEZ_DISMISSED_ONBOARDING", "true");
      setDismissedOnboarding(true);
    }
  }, [currentUser]);

  // Sync state changes to cloud if logged in (debounced)
  useEffect(() => {
    const isSimulated = currentUser && currentUser.uid && (currentUser.uid.startsWith("local-") || currentUser.uid === "guest-simulated-workspace");
    
    if (currentUser && !isAuthLoading && !isFirestoreOffline && !isSimulated) {
      if (isFirstSyncRef.current) {
        isFirstSyncRef.current = false;
      } else {
        localStorage.setItem("ENGEZ_PENDING_CLOUD_SYNC", "true");
      }

      const syncToCloud = async () => {
        try {
          await saveUserWorkspace(currentUser.uid, {
            uid: currentUser.uid,
            email: currentUser.email || "",
            streak,
            subjects,
            tasks,
            classes: [],
            apps,
            papers,
            habits,
            habitLogs,
            habitStartDate,
            exams,
            friends,
            friendRequests,
            friendUsername,
            inviteCode
          });
          localStorage.removeItem("ENGEZ_PENDING_CLOUD_SYNC");
        } catch (err) {
          console.error("Auto sync to Firestore failed:", err);
        } finally {
          setOfflineMode(isFirestoreOffline);
        }
      };
      
      const timer = setTimeout(() => {
        syncToCloud();
      }, 800);
      return () => clearTimeout(timer);
    }
  }, [currentUser, streak, subjects, tasks, apps, papers, habits, habitLogs, habitStartDate, exams, friends, friendRequests, friendUsername, inviteCode, isAuthLoading]);

  // Guaranteed immediate saving when the window/tab is closed or refreshed
  useEffect(() => {
    const handleUnload = () => {
      const isSimulated = currentUser && currentUser.uid && (currentUser.uid.startsWith("local-") || currentUser.uid === "guest-simulated-workspace");
      if (currentUser && !isFirestoreOffline && !isSimulated) {
        localStorage.setItem("ENGEZ_TASKS_V3", JSON.stringify(tasks));
        localStorage.setItem("ENGEZ_STREAK_V4", streak.toString());
        localStorage.setItem("ENGEZ_SUBJECTS_V3", JSON.stringify(subjects));
        localStorage.setItem("ENGEZ_STUDY_APPS_V3", JSON.stringify(apps));
        localStorage.setItem("ENGEZ_PAPERS_V4", JSON.stringify(papers));
        localStorage.setItem("ENGEZ_HABITS_LIST_V1", JSON.stringify(habits));
        localStorage.setItem("ENGEZ_HABIT_LOGS_V1", JSON.stringify(habitLogs));
        localStorage.setItem("ENGEZ_EXAM_COUNTDOWNS_V1", JSON.stringify(exams));
        localStorage.setItem("ENGEZ_STUDY_FRIENDS_V1", JSON.stringify({ friends, friendUsername, inviteCode, friendRequests }));
        localStorage.setItem("ENGEZ_HABIT_START_DATE_V1", habitStartDate);

        if (localStorage.getItem("ENGEZ_PENDING_CLOUD_SYNC") === "true") {
          saveUserWorkspace(currentUser.uid, {
            uid: currentUser.uid,
            email: currentUser.email || "",
            streak,
            subjects,
            tasks,
            classes: [],
            apps,
            papers,
            habits,
            habitLogs,
            habitStartDate,
            exams,
            friends,
            friendRequests,
            friendUsername,
            inviteCode
          }).then(() => {
            localStorage.removeItem("ENGEZ_PENDING_CLOUD_SYNC");
          }).catch((err) => {
            console.error("Close-unload cloud sync failed:", err);
          });
        }
      }
    };

    window.addEventListener("beforeunload", handleUnload);
    window.addEventListener("pagehide", handleUnload);
    return () => {
      window.removeEventListener("beforeunload", handleUnload);
      window.removeEventListener("pagehide", handleUnload);
    };
  }, [currentUser, streak, subjects, tasks, apps, papers, habits, habitLogs, habitStartDate]);

  useEffect(() => {
    if (currentUser && !currentUser.isAnonymous) setSignInRequested(false);
  }, [currentUser]);

  const handleOpenAuthModal = async () => {
    setSignInRequested(true);
    setDismissedOnboarding(false);
    setEmail("");
    setPassword("");
    setDisplayName("");
    setAuthFormError(null);
    setAuthError(null);
  };

  const handleLogout = async () => {
    setIsAuthLoading(true);
    try {
      if (currentUser?.uid) {
        localStorage.setItem(`ENGEZ_USER_APPS_${currentUser.uid}`, JSON.stringify(apps));
      }
      localStorage.removeItem("ENGEZ_SIMULATED_USER");
      localStorage.removeItem("ENGEZ_DISMISSED_ONBOARDING");
      localStorage.removeItem("ENGEZ_PENDING_CLOUD_SYNC");
      sessionStorage.removeItem("GOOGLE_CLASSROOM_TOKEN");
      sessionStorage.removeItem("ENGEZ_DISMISSED_ONBOARDING");
      setDismissedOnboarding(false);
      setEmail("");
      setPassword("");
      setDisplayName("");
      await googleLogout();
      try { await supabase.auth.signOut(); } catch (e) {}
      setCurrentUser(null);
      setOfflineMode(false);
      setApps(DEFAULT_STUDY_APPS);
      localStorage.setItem("ENGEZ_STUDY_APPS_V3", JSON.stringify(DEFAULT_STUDY_APPS));
    } catch (err) {
      console.error("Sign-out issue:", err);
    } finally {
      setIsAuthLoading(false);
    }
  };

  // ---- Shell wiring ----
  const focusActive = focusModeActive || stopwatchActive;
  const focusLabel = focusToolMode === "stopwatch" ? formatStopwatchTime(stopwatchSeconds) : formatFocusTime();
  const pendingRequestsCount = friendRequests.filter((r) => r.status === "pending").length;

  const goTo = (tab: string) => {
    setCurrentTab(tab);
    window.scrollTo(0, 0);
  };

  const startTaskInTimer = (minutes: number, _taskTitle?: string) => {
    handleDurationChange(minutes);
    goTo("focus");
    handleStartFocus();
  };

  const paletteCommands: PaletteCommand[] = [
    ...ALL_TABS.map((t) => ({
      id: `go-${t.id}`,
      label: t.title,
      group: "Go to" as const,
      icon: t.icon,
      keywords: t.label,
      run: () => goTo(t.id),
    })),
    {
      id: "act-add-task",
      label: "Add a task",
      group: "Actions" as const,
      icon: Plus,
      keywords: "new todo planner write",
      run: () => {
        goTo("planner");
        window.setTimeout(() => document.getElementById("planner-task-input")?.focus(), 450);
      },
    },
    ...(focusToolMode === "timer"
      ? [
          {
            id: "act-timer",
            label: focusModeActive ? "Pause the timer" : "Start the timer",
            group: "Actions" as const,
            icon: focusModeActive ? Pause : Play,
            keywords: "focus study session countdown",
            hint: formatFocusTime(),
            run: () => (focusModeActive ? handlePauseFocus() : handleStartFocus()),
          },
        ]
      : []),
    {
      id: "act-theme",
      label: settings.themeMode === "light" ? "Switch to the dark theme" : "Switch to the light theme",
      group: "Actions" as const,
      icon: settings.themeMode === "light" ? Moon : Sun,
      keywords: "appearance dark light mode night",
      run: handleToggleTheme,
    },
    {
      id: "act-guide",
      label: "How it works",
      group: "Actions" as const,
      icon: HelpCircle,
      keywords: "guide help tour",
      run: () => setIsGuideOpen(true),
    },
    {
      id: "act-privacy",
      label: "Privacy policy",
      group: "Actions" as const,
      icon: ShieldCheck,
      keywords: "data terms",
      run: () => setIsPrivacyModalOpen(true),
    },
    currentUser
      ? {
          id: "act-signout",
          label: "Sign out",
          group: "Actions" as const,
          icon: LogOut,
          keywords: "log out account",
          run: handleLogout,
        }
      : {
          id: "act-signin",
          label: "Sign in",
          group: "Actions" as const,
          icon: LogIn,
          keywords: "log in account",
          run: handleOpenAuthModal,
        },
  ];

  const tabContent = (() => {
    switch (currentTab) {
      case "dashboard":
        return (
          <DashboardTab
            plannerTasks={plannerTasks}
            onTogglePlannerTask={handleTogglePlannerTask}
            onStartTaskInTimer={startTaskInTimer}
            exams={exams}
            habits={habits}
            habitLogs={habitLogs}
            onUpdateHabitLogs={handleUpdateLogs}
            focusModeActive={focusModeActive}
            focusTimeRemaining={formatFocusTime()}
            focusMinutesSelected={focusMinutesSelected}
            onStartFocus={handleStartFocus}
            onPauseFocus={handlePauseFocus}
            onResetFocus={handleResetFocus}
            onStopFocus={handleStopFocus}
            isPaused={isTimerPaused}
            focusSessionsCount={focusSessionsCount}
            focusMinutesThisWeek={focusMinutesThisWeek}
            onNavigateTab={goTo}
            streak={streak}
            subjectsCount={subjects.length}
            themeMode={settings.themeMode}
          />
        );
      case "planner":
        return (
          <DailyPlannerTab
            themeMode={settings.themeMode}
            currentUser={currentUser}
            tasks={plannerTasks}
            setTasks={setPlannerTasks}
            onStartInTimer={startTaskInTimer}
          />
        );
      case "countdown":
        return (
          <ExamCountdownTab
            currentUser={currentUser}
            exams={exams}
            setExams={setExams}
            friends={friends}
            setFriends={setFriends}
            friendRequests={friendRequests}
            setFriendRequests={setFriendRequests}
            friendUsername={friendUsername}
            setFriendUsername={setFriendUsername}
            inviteCode={fiveDigitCode || inviteCode}
            setInviteCode={setInviteCode}
            totalFocusMinutes={focusMinutesThisWeek || totalFocusMinutes}
            userStreak={streak}
            themeMode={settings.themeMode}
          />
        );
      case "friends":
        return (
          <FriendsTab
            currentUser={currentUser}
            friends={friends}
            setFriends={setFriends}
            friendRequests={friendRequests}
            setFriendRequests={setFriendRequests}
            friendUsername={friendUsername}
            setFriendUsername={setFriendUsername}
            inviteCode={fiveDigitCode || inviteCode}
            setInviteCode={setInviteCode}
            fiveDigitCode={fiveDigitCode}
            setFiveDigitCode={setFiveDigitCode}
            friendGroups={friendGroups}
            setFriendGroups={setFriendGroups}
            focusMinutesThisWeek={focusMinutesThisWeek}
            totalFocusMinutes={totalFocusMinutes}
            onRecordMinute={handleRecordFocusMinute}
            userStreak={streak}
            focusModeActive={focusModeActive}
            themeMode={settings.themeMode}
          />
        );
      case "habits":
        return (
          <HabitTrackerTab
            habits={habits}
            habitLogs={habitLogs}
            startDate={habitStartDate}
            themeMode={settings.themeMode}
            currentUser={currentUser}
            onUpdateHabits={handleUpdateHabits}
            onUpdateLogs={handleUpdateLogs}
            onUpdateStartDate={handleUpdateStartDate}
            onSaveNotice={(msg) => setAppSavedNotice(msg)}
          />
        );
      case "scholar":
        return (
          <AiScholarTab
            papers={papers}
            selectedPaper={selectedPaper}
            onSelectPaper={(paper) => setSelectedPaper(paper)}
            currentUser={currentUser}
            onLogin={handleOpenAuthModal}
            onOpenAuthModal={handleOpenAuthModal}
            onOpenPrivacyPolicy={() => setIsPrivacyModalOpen(true)}
            themeMode={settings.themeMode}
          />
        );
      case "focus":
        return (
          <FocusTab
            focusModeActive={focusModeActive}
            onStartFocus={handleStartFocus}
            onPauseFocus={handlePauseFocus}
            onResetFocus={handleResetFocus}
            onStopFocus={handleStopFocus}
            focusMinutesSelected={focusMinutesSelected}
            onDurationChange={handleDurationChange}
            focusTimeRemaining={formatFocusTime()}
            isPaused={isTimerPaused}
            themeMode={settings.themeMode}
            onFullScreenChange={setIsFocusFullscreen}
            onMinutePassed={handleRecordFocusMinute}
            focusToolMode={focusToolMode}
            onFocusToolModeChange={setFocusToolMode}
            stopwatchSeconds={stopwatchSeconds}
            stopwatchActive={stopwatchActive}
            stopwatchPaused={stopwatchPaused}
            stopwatchLaps={stopwatchLaps}
            onStartStopwatch={handleStartStopwatch}
            onPauseStopwatch={handlePauseStopwatch}
            onResetStopwatch={handleResetStopwatch}
            onLapStopwatch={handleLapStopwatch}
            onClearStopwatchLaps={handleClearStopwatchLaps}
          />
        );
      case "apps":
        return (
          <StudyAppsTab
            apps={apps}
            onAddApp={handleAddApp}
            onEditApp={handleEditApp}
            onDeleteApp={handleDeleteApp}
            themeMode={settings.themeMode}
            currentUser={currentUser}
            appSavedNotice={appSavedNotice}
            onResetDefaults={handleResetDefaultApps}
            onOpenLoginModal={handleOpenAuthModal}
          />
        );
      case "settings":
        return (
          <SettingsTab
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            subjects={subjects}
            onAddSubject={handleAddSubject}
            onDeleteSubject={handleDeleteSubject}
            focusMinutesSelected={focusMinutesSelected}
            onDurationChange={handleDurationChange}
            currentUser={currentUser}
            onLogout={handleLogout}
            onLogin={handleOpenAuthModal}
            onGoogleLogin={handleGoogleLogin}
            onOpenPrivacyPolicy={() => setIsPrivacyModalOpen(true)}
            onOpenDnsModal={() => setShowDnsModal(true)}
            onOpenUserGuide={() => setIsGuideOpen(true)}
            isGoogleLoading={isGoogleLoading}
            themeMode={settings.themeMode}
          />
        );
      default:
        return null;
    }
  })();

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-dvh flex-col bg-canvas font-sans text-ink">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[70] focus:rounded-lg focus:border focus:border-line-strong focus:bg-card focus:px-3 focus:py-2 focus:text-sm focus:text-ink focus:shadow-md"
        >
          Skip to content
        </a>

        <a href="#main" className="skip-link" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>Skip to content</a>
        <TopNav
          currentTab={currentTab}
          onTabChange={goTo}
          themeMode={settings.themeMode}
          onToggleTheme={handleToggleTheme}
          currentUser={currentUser}
          isAuthLoading={isAuthLoading || isGoogleLoading}
          isOffline={offlineMode}
          onLogin={handleOpenAuthModal}
          onLogout={handleLogout}
          onOpenGuide={() => setIsGuideOpen(true)}
          onOpenPrivacy={() => setIsPrivacyModalOpen(true)}
          onOpenPalette={() => setIsPaletteOpen(true)}
          focusActive={focusActive}
          focusLabel={focusLabel}
          streak={streak}
          pendingRequestsCount={pendingRequestsCount}
        />

        <main id="main" tabIndex={-1} className="mx-auto outline-none flex w-full max-w-[1280px] flex-1 flex-col px-4 pb-28 pt-6 sm:px-6 md:pb-12 md:pt-9">
          <div className="flex-1">
            <AnimatePresence mode="wait">
              <motion.div
                key={currentTab}
                variants={pageVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="flex w-full flex-col"
              >
                <React.Suspense fallback={<TabLoading />}>{tabContent}</React.Suspense>
              </motion.div>
            </AnimatePresence>
          </div>

          <footer className="mt-16 flex flex-col items-start justify-between gap-3 border-t border-line pt-6 text-xs text-ink-3 sm:flex-row sm:items-center">
            <p>
              Engez Nafsak <span className="font-arabic">إنجز نفسك</span>
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>Built for Cambridge, Edexcel and SAT students</span>
              <button
                type="button"
                onClick={() => setIsPrivacyModalOpen(true)}
                className="underline underline-offset-2 transition-colors duration-150 hover:text-ink-2"
              >
                Privacy policy
              </button>
            </div>
          </footer>
        </main>

        <CommandPalette open={isPaletteOpen} onClose={() => setIsPaletteOpen(false)} commands={paletteCommands} />

        <Celebration isVisible={celebrationVisible} onClose={() => setCelebrationVisible(false)} />

        {!isAuthLoading && !currentUser && !dismissedOnboarding && !landingPassed && (
          <Landing
            onGuest={handleGuestAccess}
            onSignIn={() => setLandingPassed(true)}
            onPrivacy={() => setIsPrivacyModalOpen(true)}
          />
        )}

        <AuthModal
          isVisible={!isAuthLoading && (!currentUser ? !dismissedOnboarding && landingPassed : signInRequested && !!currentUser.isAnonymous)}
          onClose={currentUser ? () => setSignInRequested(false) : undefined}
          authMethod={authMethod}
          setAuthMethod={setAuthMethod}
          email={email}
          setEmail={setEmail}
          password={password}
          setPassword={setPassword}
          displayName={displayName}
          setDisplayName={setDisplayName}
          showPassword={showPassword}
          setShowPassword={setShowPassword}
          isAuthSubmitLoading={isAuthSubmitLoading}
          isGoogleLoading={isGoogleLoading}
          authError={authError}
          authFormError={authFormError}
          setAuthFormError={setAuthFormError}
          unauthorizedDomain={unauthorizedDomain}
          isDomainCopied={isDomainCopied}
          setIsDomainCopied={setIsDomainCopied}
          onGoogleLogin={handleGoogleLogin}
          onEmailSignUp={handleEmailSignUp}
          onEmailSignIn={handleEmailSignIn}
          onGuest={handleGuestAccess}
          onOwnerQuickLogin={handleInstantHamzaLogin}
          onOpenDnsHub={() => setShowDnsModal(true)}
          onUseEmailInstead={() => {
            setUnauthorizedDomain(null);
            setAuthError(null);
            setAuthMethod("email_login");
          }}
        />

        <SecurityLockdownModal
          isOpen={securityLockdown.isOpen}
          incidentId={securityLockdown.incidentId}
          threatReason={securityLockdown.reason}
          onUnlocked={() => setSecurityLockdown((prev) => ({ ...prev, isOpen: false }))}
        />

        {!isFocusFullscreen && (
          <MobileBottomNav
            currentTab={currentTab}
            onTabChange={goTo}
            pendingRequestsCount={pendingRequestsCount}
            focusModeActive={focusActive}
            focusTimeRemaining={focusLabel}
            themeMode={settings.themeMode}
            onToggleTheme={handleToggleTheme}
            currentUser={currentUser}
            onLogin={handleOpenAuthModal}
            onLogout={handleLogout}
            onOpenGuide={() => setIsGuideOpen(true)}
            onOpenPrivacy={() => setIsPrivacyModalOpen(true)}
          />
        )}

        <PrivacyPolicyModal
          isOpen={isPrivacyModalOpen}
          onClose={() => setIsPrivacyModalOpen(false)}
          themeMode={settings.themeMode}
          currentUser={currentUser}
        />

        <DomainDnsModal isOpen={showDnsModal} onClose={() => setShowDnsModal(false)} themeMode={settings.themeMode} />

        <UserGuideModal
          isOpen={isGuideOpen}
          onClose={handleCloseGuide}
          onSkip={handleSkipGuide}
          themeMode={settings.themeMode}
          onNavigateTab={(tab) => {
            goTo(tab);
            handleCloseGuide();
          }}
        />
      </div>
    </MotionConfig>
  );
}
