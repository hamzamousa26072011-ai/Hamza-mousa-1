import React, { useState, useEffect, useMemo } from "react";
import { 
  CalendarClock, 
  Plus, 
  Bell, 
  ExternalLink, 
  Trash2, 
  Edit3, 
  Pin, 
  Users, 
  Sparkles, 
  Clock, 
  Share2, 
  Copy, 
  Check, 
  X, 
  Flame, 
  Trophy, 
  Coffee, 
  UserPlus, 
  CheckCircle2, 
  AlertCircle,
  ChevronDown,
  BookOpen,
  Calendar,
  Layers,
  ArrowRight,
  UserCheck,
  UserX,
  Inbox
} from "lucide-react";
import { User } from "firebase/auth";
import { ExamItem, FriendItem, FriendLeaderboardEntry, FriendRequestItem } from "../types";
import { saveUserExams, saveUserFriendsData } from "../lib/classroom";
import PageHeader from "./ui/PageHeader";
import ConfirmDialog from "./ui/ConfirmDialog";
import { 
  sendRealFriendRequest, 
  acceptRealFriendRequest, 
  declineRealFriendRequest 
} from "../lib/friendService";

interface ExamCountdownTabProps {
  currentUser: User | null;
  exams: ExamItem[];
  setExams: React.Dispatch<React.SetStateAction<ExamItem[]>>;
  friends: FriendItem[];
  setFriends: React.Dispatch<React.SetStateAction<FriendItem[]>>;
  friendRequests?: FriendRequestItem[];
  setFriendRequests?: React.Dispatch<React.SetStateAction<FriendRequestItem[]>>;
  friendUsername: string;
  setFriendUsername: React.Dispatch<React.SetStateAction<string>>;
  inviteCode: string;
  setInviteCode: React.Dispatch<React.SetStateAction<string>>;
  totalFocusMinutes?: number;
  userStreak?: number;
  themeMode?: "light" | "dark";
}

interface TimeRemaining {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalMs: number;
  isPast: boolean;
}

export interface ExamUrgencyStyle {
  tierId: string;
  tierName: string;
  badgeLabel: string;
  badgeClasses: string;
  cardBg: string;
  borderColor: string;
  glowShadow: string;
  titleColor: string;
  subtitleColor: string;
  pillBg: string;
  pillBorder: string;
  digitColor: string;
  unitColor: string;
  dotColor: string;
}

export const URGENCY_TIERS_LEGEND = [
  { id: "critical", label: "< 24h", name: "Critical", dot: "bg-bad", lightDot: "bg-bad", darkDot: "bg-bad", lightBadge: "bg-bad-soft text-bad-text border-bad/30", darkBadge: "bg-bad/15 text-bad-text border-bad/30" },
  { id: "very-urgent", label: "1–2d", name: "Urgent", dot: "bg-bad", lightDot: "bg-bad", darkDot: "bg-bad", lightBadge: "bg-bad-soft text-bad-text border-bad/30", darkBadge: "bg-bad/15 text-bad-text border-bad/30" },
  { id: "high-urgency", label: "3–4d", name: "High", dot: "bg-warn", lightDot: "bg-warn", darkDot: "bg-warn", lightBadge: "bg-well text-accent-text border-warn/50", darkBadge: "bg-warn/15 text-warn-text border-warn/30" },
  { id: "this-week", label: "5–7d", name: "This Week", dot: "bg-warn", lightDot: "bg-warn", darkDot: "bg-warn", lightBadge: "bg-warn-soft text-warn-text border-warn/50", darkBadge: "bg-warn/15 text-warn-text border-warn/30" },
  { id: "next-week", label: "8–14d", name: "Next Week", dot: "bg-accent", lightDot: "bg-accent", darkDot: "bg-accent", lightBadge: "bg-accent-soft text-accent-text border-accent/30", darkBadge: "bg-accent/15 text-accent-text border-accent/30" },
  { id: "on-track", label: "15–21d", name: "On Track", dot: "bg-ok", lightDot: "bg-ok", darkDot: "bg-accent", lightBadge: "bg-ok-soft text-ok-text border-ok/30", darkBadge: "bg-accent/15 text-accent-text border-accent/30" },
  { id: "horizon", label: "22–35d", name: "Horizon", dot: "bg-ok", lightDot: "bg-ok", darkDot: "bg-info", lightBadge: "bg-ok-soft text-ok-text border-ok/30", darkBadge: "bg-info/15 text-info-text border-info/30" },
  { id: "distant", label: "> 35d", name: "Distant", dot: "bg-raised", lightDot: "bg-raised", darkDot: "bg-info", lightBadge: "bg-well text-ink-2 border-line", darkBadge: "bg-info/15 text-info-text border-info/30" }
];

export const getExamUrgencyTheme = (
  countdown: TimeRemaining,
  isLight: boolean,
  cardColor?: string
): ExamUrgencyStyle => {
  // If user explicitly picked a manual custom color (not "automatic"), provide that customized theme:
  if (cardColor && cardColor !== "automatic") {
    switch (cardColor) {
      case "lavender":
        return {
          tierId: "lavender",
          tierName: "Lavender",
          badgeLabel: countdown.isPast ? "Completed" : `${countdown.days}d left`,
          badgeClasses: isLight 
            ? "bg-accent-soft text-accent-text border border-accent/30" 
            : "bg-accent/20 text-accent-text border border-accent/40 shadow-sm",
          cardBg: isLight ? "bg-card/95" : "bg-card/95",
          borderColor: isLight ? "border-accent/30 ring-1 ring-accent/20" : "border-accent/45 ring-1 ring-accent/25",
          glowShadow: isLight ? "shadow-md" : "shadow-md",
          titleColor: isLight ? "text-ink" : "text-ink",
          subtitleColor: isLight ? "text-ink-3" : "text-ink-3",
          pillBg: isLight ? "bg-well" : "bg-well",
          pillBorder: isLight ? "border-line" : "border-ink/[0.08]",
          digitColor: isLight ? "text-ink" : "text-ink",
          unitColor: isLight ? "text-ink-3" : "text-ink-2",
          dotColor: isLight ? "bg-accent" : "bg-accent"
        };
      case "sky":
        return {
          tierId: "sky",
          tierName: "Sky",
          badgeLabel: countdown.isPast ? "Completed" : `${countdown.days}d left`,
          badgeClasses: isLight ? "bg-raised text-info-text border border-info/30" : "bg-info/20 text-info-text border border-info/40 shadow-sm",
          cardBg: isLight ? "bg-card/95" : "bg-card/95",
          borderColor: isLight ? "border-info/30 ring-1 ring-info/20" : "border-info/40 ring-1 ring-info/25",
          glowShadow: isLight ? "shadow-md" : "shadow-md",
          titleColor: isLight ? "text-ink" : "text-ink",
          subtitleColor: isLight ? "text-ink-3" : "text-ink-3",
          pillBg: isLight ? "bg-well" : "bg-well",
          pillBorder: isLight ? "border-line" : "border-ink/[0.08]",
          digitColor: isLight ? "text-ink" : "text-ink",
          unitColor: isLight ? "text-ink-3" : "text-info-text",
          dotColor: "bg-info"
        };
      case "mint":
        return {
          tierId: "mint",
          tierName: "Mint",
          badgeLabel: countdown.isPast ? "Completed" : `${countdown.days}d left`,
          badgeClasses: isLight ? "bg-ok-soft text-ok-text border border-ok/30" : "bg-ok/20 text-ok-text border border-ok/40 shadow-sm",
          cardBg: isLight ? "bg-card/95" : "bg-card/95",
          borderColor: isLight ? "border-ok/30 ring-1 ring-ok/20" : "border-ok/40 ring-1 ring-ok/25",
          glowShadow: isLight ? "shadow-md" : "shadow-md",
          titleColor: isLight ? "text-ink" : "text-ink",
          subtitleColor: isLight ? "text-ink-3" : "text-ink-3",
          pillBg: isLight ? "bg-well" : "bg-well",
          pillBorder: isLight ? "border-line" : "border-ink/[0.08]",
          digitColor: isLight ? "text-ink" : "text-ink",
          unitColor: isLight ? "text-ink-3" : "text-ok-text",
          dotColor: "bg-ok"
        };
      case "sunset":
        return {
          tierId: "sunset",
          tierName: "Sunset",
          badgeLabel: countdown.isPast ? "Completed" : `${countdown.days}d left`,
          badgeClasses: isLight ? "bg-raised text-accent-text border border-warn/30" : "bg-warn/20 text-warn-text border border-warn/40 shadow-sm",
          cardBg: isLight ? "bg-card/95" : "bg-card/95",
          borderColor: isLight ? "border-warn/30 ring-1 ring-warn/20" : "border-warn/40 ring-1 ring-warn/25",
          glowShadow: isLight ? "shadow-md" : "shadow-md",
          titleColor: isLight ? "text-ink" : "text-ink",
          subtitleColor: isLight ? "text-ink-3" : "text-ink-3",
          pillBg: isLight ? "bg-well" : "bg-well",
          pillBorder: isLight ? "border-line" : "border-ink/[0.08]",
          digitColor: isLight ? "text-ink" : "text-ink",
          unitColor: isLight ? "text-ink-3" : "text-warn-text",
          dotColor: "bg-warn"
        };
      case "golden":
        return {
          tierId: "golden",
          tierName: "Golden",
          badgeLabel: countdown.isPast ? "Completed" : `${countdown.days}d left`,
          badgeClasses: isLight ? "bg-warn-soft text-warn-text border border-warn/50" : "bg-warn/20 text-warn-text border border-warn/40 shadow-sm",
          cardBg: isLight ? "bg-card/95" : "bg-card/95",
          borderColor: isLight ? "border-warn/50 ring-1 ring-warn/20" : "border-warn/40 ring-1 ring-warn/25",
          glowShadow: isLight ? "shadow-md" : "shadow-md",
          titleColor: isLight ? "text-ink" : "text-ink",
          subtitleColor: isLight ? "text-ink-3" : "text-ink-3",
          pillBg: isLight ? "bg-well" : "bg-well",
          pillBorder: isLight ? "border-line" : "border-ink/[0.08]",
          digitColor: isLight ? "text-ink" : "text-ink",
          unitColor: isLight ? "text-ink-3" : "text-warn-text",
          dotColor: "bg-warn"
        };
      case "coral":
        return {
          tierId: "coral",
          tierName: "Coral",
          badgeLabel: countdown.isPast ? "Completed" : `${countdown.days}d left`,
          badgeClasses: isLight ? "bg-bad-soft text-bad-text border border-bad/30" : "bg-bad/20 text-bad-text border border-bad/40 shadow-sm",
          cardBg: isLight ? "bg-card/95" : "bg-card/95",
          borderColor: isLight ? "border-bad/30 ring-1 ring-bad/20" : "border-bad/40 ring-1 ring-bad/25",
          glowShadow: isLight ? "shadow-md" : "shadow-md",
          titleColor: isLight ? "text-ink" : "text-ink",
          subtitleColor: isLight ? "text-ink-3" : "text-ink-3",
          pillBg: isLight ? "bg-well" : "bg-well",
          pillBorder: isLight ? "border-line" : "border-ink/[0.08]",
          digitColor: isLight ? "text-ink" : "text-ink",
          unitColor: isLight ? "text-ink-3" : "text-bad-text",
          dotColor: "bg-bad"
        };
      case "slate":
        return {
          tierId: "slate",
          tierName: "Slate",
          badgeLabel: countdown.isPast ? "Completed" : `${countdown.days}d left`,
          badgeClasses: isLight ? "bg-well text-ink-2 border border-line" : "bg-raised/20 text-ink-2 border border-line/40",
          cardBg: isLight ? "bg-card/95" : "bg-card/95",
          borderColor: isLight ? "border-line ring-1 ring-line-strong/20" : "border-line/30 ring-1 ring-line-strong/15",
          glowShadow: isLight ? "shadow-md" : "shadow-md",
          titleColor: isLight ? "text-ink" : "text-ink",
          subtitleColor: isLight ? "text-ink-3" : "text-ink-3",
          pillBg: isLight ? "bg-well" : "bg-well",
          pillBorder: isLight ? "border-line" : "border-ink/[0.08]",
          digitColor: isLight ? "text-ink" : "text-ink",
          unitColor: isLight ? "text-ink-3" : "text-ink-2",
          dotColor: "bg-raised"
        };
    }
  }

  // Completed / Past exams:
  if (countdown.isPast) {
    return {
      tierId: "completed",
      tierName: "Completed",
      badgeLabel: "Exam Completed",
      badgeClasses: isLight 
        ? "bg-raised text-ink-3 border border-line" 
        : "bg-ink/5 text-ink-3 border border-ink/10",
      cardBg: isLight ? "bg-card/80 opacity-80" : "bg-card/60 opacity-60 hover:opacity-90 transition-opacity",
      borderColor: isLight ? "border-line" : "border-ink/[0.08]",
      glowShadow: "shadow-none",
      titleColor: isLight ? "text-ink-3" : "text-ink-2",
      subtitleColor: isLight ? "text-ink-3" : "text-ink-3",
      pillBg: isLight ? "bg-well" : "bg-well/60",
      pillBorder: isLight ? "border-line" : "border-ink/5",
      digitColor: isLight ? "text-ink-3" : "text-ink-3",
      unitColor: isLight ? "text-ink-3" : "text-ink-3",
      dotColor: isLight ? "bg-raised" : "bg-raised"
    };
  }

  const { days, hours, minutes } = countdown;

  // 1. TIER: Critical (< 24 Hours / Today)
  if (days === 0) {
    const timeLabel = hours > 0 ? `${hours}h ${minutes}m left` : "Happening Today";
    return {
      tierId: "critical",
      tierName: "< 24 Hours",
      badgeLabel: `Critical • ${timeLabel}`,
      badgeClasses: isLight
        ? "bg-bad-soft text-bad-text border border-bad/30 shadow-xs animate-pulse"
        : "bg-bad/20 text-bad-text border border-bad/40 shadow-sm animate-pulse",
      cardBg: isLight ? "bg-card/95" : "bg-card/95",
      borderColor: isLight 
        ? "border-bad/30 ring-1 ring-bad/30" 
        : "border-bad/50 ring-1 ring-bad/30",
      glowShadow: isLight 
        ? "shadow-md" 
        : "shadow-md",
      titleColor: isLight ? "text-ink" : "text-ink",
      subtitleColor: isLight ? "text-ink-3" : "text-ink-3",
      pillBg: isLight ? "bg-well" : "bg-well",
      pillBorder: isLight ? "border-line" : "border-ink/[0.08]",
      digitColor: isLight ? "text-ink" : "text-ink",
      unitColor: isLight ? "text-ink-3" : "text-bad-text",
      dotColor: "bg-bad"
    };
  }

  // 2. TIER: Very Urgent (1 to 2 Days)
  if (days < 3) {
    return {
      tierId: "very-urgent",
      tierName: "1–2 Days",
      badgeLabel: `Urgent • ${days} ${days === 1 ? "day" : "days"} left`,
      badgeClasses: isLight
        ? "bg-bad-soft text-bad-text border border-bad/30 shadow-xs"
        : "bg-bad/20 text-bad-text border border-bad/40 shadow-sm",
      cardBg: isLight ? "bg-card/95" : "bg-card/95",
      borderColor: isLight 
        ? "border-bad/30 ring-1 ring-bad/25" 
        : "border-bad/40 ring-1 ring-bad/20",
      glowShadow: isLight 
        ? "shadow-md" 
        : "shadow-md",
      titleColor: isLight ? "text-ink" : "text-ink",
      subtitleColor: isLight ? "text-ink-3" : "text-ink-3",
      pillBg: isLight ? "bg-well" : "bg-well",
      pillBorder: isLight ? "border-line" : "border-ink/[0.08]",
      digitColor: isLight ? "text-ink" : "text-ink",
      unitColor: isLight ? "text-ink-3" : "text-bad-text",
      dotColor: "bg-bad"
    };
  }

  // 3. TIER: High Urgency (3 to 4 Days)
  if (days < 5) {
    return {
      tierId: "high-urgency",
      tierName: "3–4 Days",
      badgeLabel: `Approaching • ${days} days left`,
      badgeClasses: isLight
        ? "bg-well text-accent-text border border-warn/50 shadow-xs"
        : "bg-warn/20 text-warn-text border border-warn/40 shadow-sm",
      cardBg: isLight ? "bg-card/95" : "bg-card/95",
      borderColor: isLight 
        ? "border-warn/50 ring-1 ring-warn/25" 
        : "border-warn/40 ring-1 ring-warn/20",
      glowShadow: isLight 
        ? "shadow-md" 
        : "shadow-md",
      titleColor: isLight ? "text-ink" : "text-ink",
      subtitleColor: isLight ? "text-ink-3" : "text-ink-3",
      pillBg: isLight ? "bg-well" : "bg-well",
      pillBorder: isLight ? "border-line" : "border-ink/[0.08]",
      digitColor: isLight ? "text-ink" : "text-ink",
      unitColor: isLight ? "text-ink-3" : "text-warn-text",
      dotColor: "bg-warn"
    };
  }

  // 4. TIER: Approaching / This Week (5 to 7 Days)
  if (days < 8) {
    return {
      tierId: "this-week",
      tierName: "5–7 Days",
      badgeLabel: `This Week • ${days} days left`,
      badgeClasses: isLight
        ? "bg-warn-soft text-warn-text border border-warn/50 shadow-xs"
        : "bg-warn/20 text-warn-text border border-warn/40 shadow-sm",
      cardBg: isLight ? "bg-card/95" : "bg-card/95",
      borderColor: isLight 
        ? "border-warn/50 ring-1 ring-warn/25" 
        : "border-warn/40 ring-1 ring-warn/20",
      glowShadow: isLight 
        ? "shadow-md" 
        : "shadow-md",
      titleColor: isLight ? "text-ink" : "text-ink",
      subtitleColor: isLight ? "text-ink-3" : "text-ink-3",
      pillBg: isLight ? "bg-well" : "bg-well",
      pillBorder: isLight ? "border-line" : "border-ink/[0.08]",
      digitColor: isLight ? "text-ink" : "text-ink",
      unitColor: isLight ? "text-ink-3" : "text-warn-text",
      dotColor: "bg-warn"
    };
  }

  // 5. TIER: Upcoming / Next Week (8 to 14 Days) - Orange in Light Mode, Purple in Dark Mode
  if (days < 15) {
    return {
      tierId: "next-week",
      tierName: "8–14 Days",
      badgeLabel: `Next Week • ${days} days left`,
      badgeClasses: isLight
        ? "bg-accent-soft text-accent-text border border-accent/30 shadow-xs"
        : "bg-accent/20 text-accent-text border border-accent/40 shadow-sm",
      cardBg: isLight ? "bg-card/95" : "bg-card/95",
      borderColor: isLight 
        ? "border-accent/30 ring-1 ring-accent/25" 
        : "border-accent/45 ring-1 ring-accent/25",
      glowShadow: isLight 
        ? "shadow-md" 
        : "shadow-md",
      titleColor: isLight ? "text-ink" : "text-ink",
      subtitleColor: isLight ? "text-ink-3" : "text-ink-3",
      pillBg: isLight ? "bg-well" : "bg-well",
      pillBorder: isLight ? "border-line" : "border-ink/[0.08]",
      digitColor: isLight ? "text-ink" : "text-ink",
      unitColor: isLight ? "text-ink-3" : "text-accent-text",
      dotColor: isLight ? "bg-accent" : "bg-accent"
    };
  }

  // 6. TIER: On Track / 2–3 Weeks (15 to 21 Days) - Fresh Emerald Green in Light Mode
  if (days < 22) {
    return {
      tierId: "on-track",
      tierName: "15–21 Days",
      badgeLabel: `On Track • ${days} days left`,
      badgeClasses: isLight
        ? "bg-ok-soft text-ok-text border border-ok/30 shadow-xs"
        : "bg-accent/20 text-accent-text border border-accent/40 shadow-sm",
      cardBg: isLight ? "bg-card/95" : "bg-card/95",
      borderColor: isLight 
        ? "border-ok/30 ring-1 ring-ok/25" 
        : "border-accent/40 ring-1 ring-accent/20",
      glowShadow: isLight 
        ? "shadow-md" 
        : "shadow-md",
      titleColor: isLight ? "text-ink" : "text-ink",
      subtitleColor: isLight ? "text-ink-3" : "text-ink-3",
      pillBg: isLight ? "bg-well" : "bg-well",
      pillBorder: isLight ? "border-line" : "border-ink/[0.08]",
      digitColor: isLight ? "text-ink" : "text-ink",
      unitColor: isLight ? "text-ink-3" : "text-accent-text",
      dotColor: isLight ? "bg-ok" : "bg-accent"
    };
  }

  // 7. TIER: Planned Horizon / 3–5 Weeks (22 to 35 Days) - Forest Green in Light Mode
  if (days < 36) {
    return {
      tierId: "horizon",
      tierName: "22–35 Days",
      badgeLabel: `Horizon • ${days} days left`,
      badgeClasses: isLight
        ? "bg-ok-soft text-ok-text border border-ok/30 shadow-xs"
        : "bg-info/20 text-info-text border border-info/40 shadow-sm",
      cardBg: isLight ? "bg-card/95" : "bg-card/95",
      borderColor: isLight 
        ? "border-ok/30 ring-1 ring-ok/20" 
        : "border-info/35 ring-1 ring-info/15",
      glowShadow: isLight 
        ? "shadow-md" 
        : "shadow-md",
      titleColor: isLight ? "text-ink" : "text-ink",
      subtitleColor: isLight ? "text-ink-3" : "text-ink-3",
      pillBg: isLight ? "bg-well" : "bg-well",
      pillBorder: isLight ? "border-line" : "border-ink/[0.08]",
      digitColor: isLight ? "text-ink" : "text-ink",
      unitColor: isLight ? "text-ink-3" : "text-info-text",
      dotColor: isLight ? "bg-ok" : "bg-info"
    };
  }

  // 8. TIER: Distant (> 35 Days) - Calm Warm Stone in Light Mode
  return {
    tierId: "distant",
    tierName: "> 35 Days",
    badgeLabel: `Distant • ${days} days left`,
    badgeClasses: isLight
      ? "bg-well text-ink-2 border border-line shadow-xs"
      : "bg-info/15 text-info-text border border-info/30",
    cardBg: isLight ? "bg-card/95" : "bg-card/95",
    borderColor: isLight 
      ? "border-line ring-1 ring-line-strong/20" 
      : "border-info/30 ring-1 ring-info/15",
    glowShadow: isLight 
      ? "shadow-md" 
      : "shadow-md",
    titleColor: isLight ? "text-ink" : "text-ink",
    subtitleColor: isLight ? "text-ink-3" : "text-ink-3",
    pillBg: isLight ? "bg-well" : "bg-well",
    pillBorder: isLight ? "border-line" : "border-ink/[0.08]",
    digitColor: isLight ? "text-ink" : "text-ink",
    unitColor: isLight ? "text-ink-3" : "text-info-text",
    dotColor: isLight ? "bg-raised" : "bg-info"
  };
};

export const ExamCountdownTab: React.FC<ExamCountdownTabProps> = ({
  currentUser,
  exams,
  setExams,
  friends,
  setFriends,
  friendRequests = [],
  setFriendRequests,
  friendUsername,
  setFriendUsername,
  inviteCode,
  setInviteCode,
  totalFocusMinutes = 120,
  userStreak = 5,
  themeMode = "dark"
}) => {
  const isLight = themeMode === "light";

  // Navigation mode: "exams" or "friends"
  const [activeSubView, setActiveSubView] = useState<"exams" | "friends">("exams");
  const [examFilter, setExamFilter] = useState<"all" | "upcoming" | "pinned" | "completed">("all");
  const [selectedUrgencyTier, setSelectedUrgencyTier] = useState<string | null>(null);

  // Live timer tick for accurate countdowns
  const [now, setNow] = useState<Date>(new Date());
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Modal states
  const [isAddExamOpen, setIsAddExamOpen] = useState(false);
  const [pendingDeleteExamId, setPendingDeleteExamId] = useState<string | null>(null);
  const [examFormError, setExamFormError] = useState<string | null>(null);
  useEffect(() => {
    if (!isAddExamOpen) setExamFormError(null);
  }, [isAddExamOpen]);
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [showFriendBanner, setShowFriendBanner] = useState(true);
  const [isChangingUsername, setIsChangingUsername] = useState(false);
  const [usernameInput, setUsernameInput] = useState(friendUsername || "");
  const [addFriendInput, setAddFriendInput] = useState("");
  const [friendFeedback, setFriendFeedback] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Exam Form State matching Screenshot 1
  const [examForm, setExamForm] = useState({
    title: "",
    subject: "",
    paperCode: "",
    examDate: "",
    examTime: "09:00",
    examHours: "09",
    examMinutes: "00",
    colorTheme: "amber" as ExamItem["colorTheme"],
    cardColor: "automatic" as NonNullable<ExamItem["cardColor"]>,
    description: "",
    isPinned: false,
    notes: "",
    roomNumber: "",
    targetGrade: ""
  });

  // Ensure user has default username & invite code if blank
  useEffect(() => {
    if (!friendUsername) {
      const generated = currentUser?.displayName
        ? `@${currentUser.displayName.toLowerCase().replace(/[^a-z0-9]/g, "")}`
        : currentUser?.email
        ? `@${currentUser.email.split("@")[0].replace(/[^a-z0-9]/g, "")}`
        : `@student_${Math.floor(1000 + Math.random() * 9000)}`;
      setFriendUsername(generated);
      setUsernameInput(generated);
    }
    if (!inviteCode) {
      const newCode = Math.random().toString(36).substring(2, 12) + Math.random().toString(36).substring(2, 10);
      setInviteCode(newCode);
    }
  }, [currentUser, friendUsername, inviteCode]);

  // Calculate live countdown for an exam
  const calculateCountdown = (examDateStr: string, examTimeStr?: string): TimeRemaining => {
    try {
      const timePart = examTimeStr || "09:00";
      const target = new Date(`${examDateStr}T${timePart}:00`);
      if (isNaN(target.getTime())) {
        return { days: 0, hours: 0, minutes: 0, seconds: 0, totalMs: 0, isPast: true };
      }
      const diffMs = target.getTime() - now.getTime();
      if (diffMs <= 0) {
        return { days: 0, hours: 0, minutes: 0, seconds: 0, totalMs: diffMs, isPast: true };
      }
      const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
      const hours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diffMs % (1000 * 60)) / 1000);
      return { days, hours, minutes, seconds, totalMs: diffMs, isPast: false };
    } catch {
      return { days: 0, hours: 0, minutes: 0, seconds: 0, totalMs: 0, isPast: true };
    }
  };

  // Format date readable: e.g. "Wednesday, 7 October 2026 at 15:00"
  const formatExamDateTime = (examDateStr: string, examTimeStr?: string): string => {
    try {
      const timePart = examTimeStr || "09:00";
      const date = new Date(`${examDateStr}T${timePart}:00`);
      if (isNaN(date.getTime())) return examDateStr;
      const options: Intl.DateTimeFormatOptions = { 
        weekday: "long", 
        day: "numeric", 
        month: "long", 
        year: "numeric" 
      };
      const dateFormatted = date.toLocaleDateString(undefined, options);
      return `${dateFormatted} at ${timePart}`;
    } catch {
      return `${examDateStr} at ${examTimeStr || "09:00"}`;
    }
  };

  // Save changes to user exams
  const persistExams = (newExams: ExamItem[]) => {
    setExams(newExams);
    if (currentUser?.uid) {
      saveUserExams(currentUser.uid, newExams);
    }
  };

  // Save changes to user friends
  const persistFriends = (
    newFriends: FriendItem[], 
    newUsername?: string, 
    newCode?: string,
    newRequests?: FriendRequestItem[]
  ) => {
    setFriends(newFriends);
    const un = newUsername !== undefined ? newUsername : friendUsername;
    const cd = newCode !== undefined ? newCode : inviteCode;
    const rq = newRequests !== undefined ? newRequests : (friendRequests || []);
    if (setFriendRequests && newRequests !== undefined) {
      setFriendRequests(newRequests);
    }
    if (currentUser?.uid) {
      saveUserFriendsData(currentUser.uid, newFriends, un, cd, rq);
    }
  };

  // Toggle Pin on an exam
  const handleTogglePin = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = exams.map(ex => ex.id === id ? { ...ex, isPinned: !ex.isPinned } : ex);
    persistExams(updated);
  };

  // Delete an exam
  const handleDeleteExam = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setPendingDeleteExamId(id);
  };

  const confirmDeleteExam = () => {
    if (pendingDeleteExamId) {
      persistExams(exams.filter(ex => ex.id !== pendingDeleteExamId));
    }
    setPendingDeleteExamId(null);
  };

  // Open Edit Exam
  const handleEditExam = (exam: ExamItem, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingExamId(exam.id);
    const [h, m] = (exam.examTime || "09:00").split(":");
    setExamForm({
      title: exam.title,
      subject: exam.subject || exam.title,
      paperCode: exam.paperCode || "",
      examDate: exam.examDate,
      examTime: exam.examTime || "09:00",
      examHours: h ? h.padStart(2, "0") : "09",
      examMinutes: m ? m.padStart(2, "0") : "00",
      colorTheme: (exam.colorTheme as any) || "amber",
      cardColor: (exam.cardColor as any) || "automatic",
      description: exam.description || exam.notes || "",
      isPinned: exam.isPinned || false,
      notes: exam.notes || exam.description || "",
      roomNumber: exam.roomNumber || "",
      targetGrade: exam.targetGrade || ""
    });
    setIsAddExamOpen(true);
  };

  // Submit Add / Edit Exam Form
  const handleSubmitExamForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!examForm.title.trim() || !examForm.examDate) {
      setExamFormError("Add an exam name and a date.");
      return;
    }

    const hours = (examForm.examHours || "09").trim().padStart(2, "0");
    const minutes = (examForm.examMinutes || "00").trim().padStart(2, "0");
    const formattedTime = `${hours}:${minutes}`;

    if (editingExamId) {
      const updated = exams.map(ex => ex.id === editingExamId ? {
        ...ex,
        title: examForm.title.trim(),
        subject: examForm.subject.trim() || examForm.title.trim(),
        paperCode: examForm.paperCode.trim(),
        examDate: examForm.examDate,
        examTime: formattedTime,
        colorTheme: examForm.cardColor === "automatic" ? "amber" : (examForm.cardColor as any),
        cardColor: examForm.cardColor,
        description: examForm.description.trim(),
        notes: examForm.description.trim(),
        isPinned: examForm.isPinned,
        roomNumber: examForm.roomNumber.trim(),
        targetGrade: examForm.targetGrade.trim()
      } : ex);
      persistExams(updated);
    } else {
      const newExam: ExamItem = {
        id: "exam_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7),
        title: examForm.title.trim(),
        subject: examForm.subject.trim() || examForm.title.trim(),
        paperCode: examForm.paperCode.trim(),
        examDate: examForm.examDate,
        examTime: formattedTime,
        colorTheme: examForm.cardColor === "automatic" ? "amber" : (examForm.cardColor as any),
        cardColor: examForm.cardColor,
        description: examForm.description.trim(),
        notes: examForm.description.trim(),
        isPinned: examForm.isPinned,
        roomNumber: examForm.roomNumber.trim(),
        targetGrade: examForm.targetGrade.trim(),
        createdAt: new Date().toISOString()
      };
      persistExams([newExam, ...exams]);
    }

    setIsAddExamOpen(false);
    setEditingExamId(null);
    setExamForm({
      title: "",
      subject: "",
      paperCode: "",
      examDate: "",
      examTime: "09:00",
      examHours: "09",
      examMinutes: "00",
      colorTheme: "amber",
      cardColor: "automatic",
      description: "",
      isPinned: false,
      notes: "",
      roomNumber: "",
      targetGrade: ""
    });
  };

  // Save new username
  const handleSaveUsername = () => {
    let clean = usernameInput.trim();
    if (!clean.startsWith("@")) clean = "@" + clean;
    if (clean.length < 2) return;
    setFriendUsername(clean);
    setIsChangingUsername(false);
    persistFriends(friends, clean, inviteCode);
  };

  // Copy personal invite link
  const inviteUrl = typeof window !== "undefined" 
    ? `${window.location.origin}/friends/join/${inviteCode}` 
    : `https://www.engeznafsak.com/friends/join/${inviteCode}`;

  const handleCopyInvite = () => {
    navigator.clipboard.writeText(inviteUrl);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2500);
  };

  // Add friend / send request to real student by @username, invite code, or email
  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = addFriendInput.trim();
    if (!query) return;

    if (!currentUser) {
      setFriendFeedback("Please log in to send real friend requests.");
      setTimeout(() => setFriendFeedback(null), 4000);
      return;
    }

    try {
      const activeHandle = friendUsername || `@student_${currentUser.uid.slice(0, 5)}`;
      const res = await sendRealFriendRequest(
        currentUser,
        activeHandle,
        {
          totalFocusMinutes: totalFocusMinutes || 0,
          streak: userStreak || 0,
          upcomingExamsCount: exams.length
        },
        query,
        friends
      );

      if (res.success) {
        if (res.request && setFriendRequests) {
          const currentRequests = friendRequests || [];
          const updatedRequests = [res.request, ...currentRequests.filter(r => r.id !== res.request!.id)];
          persistFriends(friends, undefined, undefined, updatedRequests);
        }
        setFriendFeedback(res.message);
        setAddFriendInput("");
      } else {
        setFriendFeedback(res.message);
      }
    } catch (err: any) {
      setFriendFeedback(`Could not send request: ${err?.message || "Please try again"}`);
    } finally {
      setTimeout(() => setFriendFeedback(null), 5000);
    }
  };

  // Remove a friend
  const handleRemoveFriend = (id: string) => {
    const updated = friends.filter(f => f.id !== id);
    persistFriends(updated);
  };

  // Pending incoming friend requests
  const pendingRequests = useMemo(() => {
    return (friendRequests || []).filter(r => (r.status === "pending" || !r.status) && r.direction !== "outgoing");
  }, [friendRequests]);

  // Accept incoming friend request from real student
  const handleAcceptRequest = async (requestId: string) => {
    const currentRequests = friendRequests || [];
    const targetReq = currentRequests.find(r => r.id === requestId);
    if (!targetReq) return;

    try {
      const newFriend = await acceptRealFriendRequest(requestId, targetReq, currentUser?.uid);

      const updatedFriends = [
        newFriend,
        ...friends.filter(f => f.username.toLowerCase() !== targetReq.senderUsername.toLowerCase())
      ];
      const updatedRequests = currentRequests.filter(r => r.id !== requestId);

      persistFriends(updatedFriends, undefined, undefined, updatedRequests);
      setFriendFeedback(`Accepted friend request from ${targetReq.senderDisplayName || targetReq.senderUsername}! They are now in your Study Circle.`);
    } catch (err: any) {
      setFriendFeedback(`Error accepting request: ${err?.message || "Please check connection"}`);
    } finally {
      setTimeout(() => setFriendFeedback(null), 5000);
    }
  };

  // Decline incoming friend request
  const handleDeclineRequest = async (requestId: string) => {
    const currentRequests = friendRequests || [];
    const targetReq = currentRequests.find(r => r.id === requestId);
    try {
      await declineRealFriendRequest(requestId, currentUser?.uid);
      const updatedRequests = currentRequests.filter(r => r.id !== requestId);
      persistFriends(friends, undefined, undefined, updatedRequests);
      if (targetReq) {
        setFriendFeedback(`Declined friend request from ${targetReq.senderDisplayName || targetReq.senderUsername}.`);
      }
    } catch (err: any) {
      setFriendFeedback(`Error declining request: ${err?.message || "Please check connection"}`);
    } finally {
      setTimeout(() => setFriendFeedback(null), 4000);
    }
  };

  // Sorted and filtered exams
  const filteredExams = useMemo(() => {
    return exams.filter(exam => {
      const countdown = calculateCountdown(exam.examDate, exam.examTime);
      if (examFilter === "pinned") return exam.isPinned;
      if (examFilter === "completed") return countdown.isPast;
      if (examFilter === "upcoming") return !countdown.isPast;
      if (selectedUrgencyTier) {
        const urgency = getExamUrgencyTheme(countdown, isLight, exam.cardColor);
        if (urgency.tierId !== selectedUrgencyTier) return false;
      }
      return true;
    }).sort((a, b) => {
      // Pinned items first
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      // Then by date ascending
      const dateA = new Date(`${a.examDate}T${a.examTime || "09:00"}`).getTime();
      const dateB = new Date(`${b.examDate}T${b.examTime || "09:00"}`).getTime();
      return dateA - dateB;
    });
  }, [exams, examFilter, selectedUrgencyTier, now, isLight]);

  // Overall Season Progress calculation (from Screenshot 1)
  const seasonStats = useMemo(() => {
    if (exams.length === 0) {
      return { percentage: 0, rangeLabel: "No exams scheduled", dots: [] };
    }
    const dates = exams.map(e => new Date(`${e.examDate}T${e.examTime || "09:00"}`).getTime()).filter(t => !isNaN(t));
    if (dates.length === 0) return { percentage: 0, rangeLabel: "No exams scheduled", dots: [] };

    const minDate = Math.min(...dates);
    const maxDate = Math.max(...dates);
    const nowTime = now.getTime();

    // Overall progress
    let pct = 0;
    if (maxDate > minDate) {
      const elapsed = nowTime - minDate;
      const totalSpan = maxDate - minDate;
      pct = Math.min(100, Math.max(0, Math.round((elapsed / totalSpan) * 100)));
    } else if (nowTime >= minDate) {
      pct = 100;
    }

    // Format range label: e.g. "30 Sep – 13 Nov"
    const minD = new Date(minDate);
    const maxD = new Date(maxDate);
    const rangeLabel = `${minD.toLocaleDateString(undefined, { day: "numeric", month: "short" })} – ${maxD.toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;

    // Dot positions along the timeline (0% to 100%)
    const span = maxDate - minDate || 1;
    const dots = exams.map(e => {
      const t = new Date(`${e.examDate}T${e.examTime || "09:00"}`).getTime();
      const pos = Math.min(100, Math.max(0, ((t - minDate) / span) * 100));
      const countdown = calculateCountdown(e.examDate, e.examTime);
      const urgency = getExamUrgencyTheme(countdown, isLight, e.cardColor);
      return { 
        id: e.id, 
        title: e.title, 
        pos, 
        isPast: countdown.isPast,
        dotColor: urgency.dotColor
      };
    });

    return { percentage: pct, rangeLabel, dots };
  }, [exams, now, isLight]);

  // Weekly Leaderboard with Current User + Friends
  const leaderboardEntries: FriendLeaderboardEntry[] = useMemo(() => {
    const list: FriendLeaderboardEntry[] = [
      {
        id: "current_user",
        rank: 1,
        username: friendUsername || "@you",
        displayName: currentUser?.displayName || "You",
        focusMinutes: totalFocusMinutes,
        streak: userStreak,
        isCurrentUser: true,
        badge: "Rising Scholar"
      },
      ...friends.map(f => ({
        id: f.id,
        rank: 1,
        username: f.username,
        displayName: f.displayName,
        focusMinutes: f.focusMinutesThisWeek,
        streak: f.streak,
        isCurrentUser: false,
        badge: f.focusMinutesThisWeek > 200 ? "Coffee Champ" : undefined
      }))
    ];

    // Sort descending by focus minutes
    list.sort((a, b) => b.focusMinutes - a.focusMinutes);
    return list.map((item, idx) => ({ ...item, rank: idx + 1 }));
  }, [friends, friendUsername, currentUser, totalFocusMinutes, userStreak]);

  return (
    <div className="space-y-6">
      {/* =========================================================================
          Page header and toolbar
      ========================================================================= */}
      <PageHeader
        title={activeSubView === "exams" ? "Exams" : "Friends"}
        description={
          activeSubView === "exams"
            ? "A countdown to every paper, with the closest first."
            : "Study together, log weekly focus minutes and compare on a friendly leaderboard."
        }
        actions={
          <>
            <div role="tablist" aria-label="Exams or friends" className="inline-flex rounded-xl border border-line bg-well p-0.5">
              {(
                [
                  { id: "exams", label: "My exams", Icon: CalendarClock, count: exams.length },
                  { id: "friends", label: "Friends", Icon: Users, count: friends.length },
                ] as const
              ).map(({ id, label, Icon, count }) => {
                const active = activeSubView === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveSubView(id)}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-[10px] border px-3.5 text-[13px] font-medium transition-colors duration-150 ${
                      active ? "border-line-strong bg-raised text-ink" : "border-transparent text-ink-3 hover:text-ink-2"
                    }`}
                  >
                    <Icon size={14} />
                    {label}
                    {count > 0 && <span className="tabular text-xs text-ink-3">{count}</span>}
                    {id === "friends" && pendingRequests.length > 0 && (
                      <span
                        className="grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-xs font-medium text-on-accent"
                        title={`${pendingRequests.length} pending friend request${pendingRequests.length > 1 ? "s" : ""}`}
                      >
                        {pendingRequests.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {activeSubView === "exams" && (
              <>
                <select
                  value={examFilter}
                  onChange={(e) => setExamFilter(e.target.value as any)}
                  aria-label="Filter exams"
                  className="h-9 cursor-pointer rounded-lg border border-line-strong bg-card px-3 text-[13px] text-ink"
                >
                  <option value="all">All exams</option>
                  <option value="upcoming">Upcoming</option>
                  <option value="pinned">Pinned only</option>
                  <option value="completed">Past and completed</option>
                </select>

                <button
                  type="button"
                  onClick={() => setActiveSubView("friends")}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong px-3 text-[13px] font-medium text-ink-2 transition-colors duration-150 hover:bg-well hover:text-ink"
                  title="Add a study buddy and compare focus scores"
                >
                  <UserPlus size={14} />
                  Add a friend
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setEditingExamId(null);
                    setExamForm({
                      title: "",
                      subject: "",
                      paperCode: "",
                      examDate: new Date(Date.now() + 86400000 * 7).toISOString().split("T")[0],
                      examTime: "09:00",
                      examHours: "09",
                      examMinutes: "00",
                      colorTheme: "amber",
                      cardColor: "automatic",
                      description: "",
                      isPinned: false,
                      notes: "",
                      roomNumber: "",
                      targetGrade: ""
                    });
                    setIsAddExamOpen(true);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-[13px] font-medium text-on-accent transition-colors duration-150 hover:bg-accent-hover active:scale-[0.98]"
                >
                  <Plus size={15} />
                  Add exam
                </button>
              </>
            )}

            {activeSubView === "friends" && (
              <button
                type="button"
                onClick={() => {
                  const el = document.getElementById("add-friend-input-box");
                  if (el) el.focus();
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-[13px] font-medium text-on-accent transition-colors duration-150 hover:bg-accent-hover active:scale-[0.98]"
              >
                <UserPlus size={15} />
                Add friend
              </button>
            )}
          </>
        }
      />

      {/* =========================================================================
          VIEW 1: EXAM COUNTDOWN GRID & TIMELINE (SCREENSHOT 1)
      ========================================================================= */}
      {activeSubView === "exams" && (
        <div className="space-y-6 animate-in fade-in duration-200">
          
          {/* URGENCY SPECTRUM LEGEND & FILTER BAR */}
          <div className={`p-3 sm:p-4 rounded-3xl border transition ${
            isLight ? "bg-card/90 border-line shadow-xs" : "bg-card/95 border-ink/10 shadow-xs"
          }`}>
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className={`text-xs font-mono font-bold uppercase tracking-wider ${isLight ? "text-ink-2" : "text-accent-text"}`}>
                  Urgency Spectrum:
                </span>
                {selectedUrgencyTier && (
                  <button
                    onClick={() => setSelectedUrgencyTier(null)}
                    className={`text-xs font-mono font-bold ${
                      isLight ? "text-accent-text hover:text-accent-text" : "text-accent-text hover:text-ink"
                    } underline cursor-pointer ml-1`}
                  >
                    Clear Filter
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                {URGENCY_TIERS_LEGEND.map((tier) => {
                  const isSelected = selectedUrgencyTier === tier.id;
                  return (
                    <button
                      key={tier.id}
                      onClick={() => setSelectedUrgencyTier(isSelected ? null : tier.id)}
                      className={`px-2.5 py-1 rounded-xl border text-xs font-mono font-bold flex items-center gap-1.5 transition cursor-pointer ${
                        isSelected
                          ? isLight 
                            ? "ring-2 ring-accent shadow-xs scale-105" 
                            : "ring-2 ring-accent shadow-xs scale-105"
                          : ""
                      } ${isLight ? tier.lightBadge : tier.darkBadge}`}
                      title={`Filter by ${tier.name} (${tier.label})`}
                    >
                      <span className={`w-2.5 h-2.5 rounded-full ${isLight ? tier.lightDot : tier.darkDot} shrink-0 shadow-xs`} />
                      <span>{tier.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* EXAM CARDS GRID */}
          {filteredExams.length === 0 ? (
            /* Empty State */
            <div className={`p-8 sm:p-12 rounded-3xl border text-center space-y-4 ${
              isLight ? "bg-card border-line" : "bg-card/95 border-ink/10 shadow-md"
            }`}>
              <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto ${
                isLight 
                  ? "bg-accent-soft border border-accent/30 text-accent-text" 
                  : "bg-accent/15 border border-accent/30 text-accent-text"
              }`}>
                <CalendarClock size={28} />
              </div>
              <div className="max-w-md mx-auto">
                <h3 className="text-lg font-extrabold font-sans">
                  {selectedUrgencyTier 
                    ? "No exams in this urgency tier" 
                    : examFilter === "all" 
                    ? "No Exam Countdowns Yet" 
                    : `No ${examFilter} exams found`}
                </h3>
                <p className={`text-xs sm:text-sm font-sans mt-1 ${isLight ? "text-ink-3" : "text-ink-3"}`}>
                  {selectedUrgencyTier 
                    ? "Try selecting another urgency range or show all exams." 
                    : "Stay ahead of your academic season. Track every paper with customized urgency timers, alerts, and target grades."}
                </p>
              </div>
              {selectedUrgencyTier ? (
                <button
                  onClick={() => setSelectedUrgencyTier(null)}
                  className={`px-5 py-2.5 rounded-xl text-xs font-bold ${
                    isLight ? "bg-accent hover:bg-accent-hover" : "bg-accent hover:bg-accent-hover"
                  } text-ink transition inline-flex items-center gap-2 cursor-pointer shadow-xs`}
                >
                  <span>Show All Urgency Tiers</span>
                </button>
              ) : (
                <button
                  onClick={() => {
                    setEditingExamId(null);
                    setExamForm({
                      title: "",
                      subject: "",
                      paperCode: "",
                      examDate: new Date(Date.now() + 86400000 * 7).toISOString().split("T")[0],
                      examTime: "09:00",
                      examHours: "09",
                      examMinutes: "00",
                      colorTheme: "amber",
                      cardColor: "automatic",
                      description: "",
                      isPinned: false,
                      notes: "",
                      roomNumber: "",
                      targetGrade: ""
                    });
                    setIsAddExamOpen(true);
                  }}
                  className={`px-5 py-2.5 rounded-xl text-xs font-bold ${
                    isLight ? "bg-accent hover:bg-accent-hover" : "bg-accent hover:bg-accent-hover shadow-lg shadow-sm/30"
                  } text-ink transition inline-flex items-center gap-2 cursor-pointer shadow-xs`}
                >
                  <Plus size={16} />
                  <span>Create Your First Exam</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {filteredExams.map((exam) => {
                const countdown = calculateCountdown(exam.examDate, exam.examTime);
                const urgency = getExamUrgencyTheme(countdown, isLight, exam.cardColor);

                return (
                  <div
                    key={exam.id}
                    className={`p-5 sm:p-6 rounded-3xl border transition duration-200 ${urgency.glowShadow} hover:shadow-lg flex flex-col justify-between gap-5 relative group ${urgency.cardBg} ${urgency.borderColor}`}
                  >
                    {/* Top Row: Title, Paper Code, Urgency Badge, Date & Actions */}
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className={`font-black text-lg sm:text-xl font-sans tracking-tight break-words min-w-0 ${urgency.titleColor}`}>
                              {exam.title}
                            </h3>
                            {exam.paperCode && (
                              <span className="px-1.5 py-0.5 rounded text-xs font-mono font-bold bg-black/10 dark:bg-ink/10 uppercase">
                                {exam.paperCode}
                              </span>
                            )}
                            {/* Distinctive Urgency Badge Pill */}
                            <span className={`px-2 py-0.5 rounded-full text-xs font-mono font-bold tracking-wide uppercase shrink-0 ${urgency.badgeClasses}`}>
                              {urgency.badgeLabel}
                            </span>
                          </div>
                          <p className={`text-xs font-sans mt-1.5 ${urgency.subtitleColor}`}>
                            {formatExamDateTime(exam.examDate, exam.examTime)}
                          </p>
                          {(exam.description || exam.notes) && (
                            <p className={`text-xs font-sans mt-2 line-clamp-2 leading-relaxed ${isLight ? "text-ink-2" : "text-ink-2"}`}>
                              {exam.description || exam.notes}
                            </p>
                          )}
                        </div>

                        {/* Top Action Icons: Pin & Options */}
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={(e) => handleTogglePin(exam.id, e)}
                            title={exam.isPinned ? "Unpin exam" : "Pin exam to top"}
                            className={`p-1.5 rounded-lg transition cursor-pointer ${
                              exam.isPinned
                                ? isLight ? "text-accent-text bg-accent/15" : "text-accent-text bg-accent/20"
                                : "text-ink-3 dark:text-ink-3 hover:bg-black/5 dark:hover:bg-ink/5"
                            }`}
                          >
                            <Pin size={14} className={exam.isPinned ? "fill-current" : ""} />
                          </button>
                          <button
                            onClick={(e) => handleEditExam(exam, e)}
                            title="Edit exam details"
                            className="p-1.5 rounded-lg text-ink-3 dark:text-ink-3 hover:bg-black/5 dark:hover:bg-ink/5 transition cursor-pointer"
                          >
                            <Edit3 size={14} />
                          </button>
                          <button
                            onClick={(e) => handleDeleteExam(exam.id, e)}
                            title="Delete exam countdown"
                            className="p-1.5 rounded-lg text-ink-3 dark:text-ink-3 hover:text-bad-text hover:bg-bad/10 transition cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>

                      {/* Optional metadata: target grade & room */}
                      {(exam.targetGrade || exam.roomNumber) && (
                        <div className="flex items-center gap-2 mt-2.5">
                          {exam.targetGrade && (
                            <span className={`px-2 py-0.5 rounded-md text-xs font-mono font-bold ${
                              isLight 
                                ? "bg-accent/15 text-accent-text border border-accent/20" 
                                : "bg-accent/20 text-accent-text border border-accent/30"
                            }`}>
                              Target: {exam.targetGrade}
                            </span>
                          )}
                          {exam.roomNumber && (
                            <span className="px-2 py-0.5 rounded-md text-xs font-mono text-ink-3 dark:text-ink-3 border border-black/10 dark:border-ink/10">
                              Room: {exam.roomNumber}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* COUNTDOWN DIGITS BLOCKS (DYNAMIC ACCORDING TO URGENCY THEME) */}
                    <div>
                      {countdown.isPast ? (
                        <div className={`p-3 rounded-2xl text-center border font-mono text-xs font-bold ${urgency.pillBg} ${urgency.pillBorder} ${urgency.titleColor} flex items-center justify-center gap-2`}>
                          <CheckCircle2 size={16} className="text-ok-text" />
                          <span>Exam Completed</span>
                        </div>
                      ) : (
                        <div className="grid grid-cols-3 gap-2 text-center">
                          {/* DAYS BLOCK */}
                          <div className={`p-3 rounded-2xl border ${urgency.pillBg} ${urgency.pillBorder} transition-colors`}>
                            <span className={`text-xl sm:text-2xl font-black font-mono block leading-none ${urgency.digitColor}`}>
                              {countdown.days}
                            </span>
                            <span className={`text-xs font-mono uppercase tracking-wider block mt-1 font-bold ${urgency.unitColor}`}>
                              days
                            </span>
                          </div>

                          {/* HOURS BLOCK */}
                          <div className={`p-3 rounded-2xl border ${urgency.pillBg} ${urgency.pillBorder} transition-colors`}>
                            <span className={`text-xl sm:text-2xl font-black font-mono block leading-none ${urgency.digitColor}`}>
                              {countdown.hours}
                            </span>
                            <span className={`text-xs font-mono uppercase tracking-wider block mt-1 font-bold ${urgency.unitColor}`}>
                              hours
                            </span>
                          </div>

                          {/* MINUTES BLOCK */}
                          <div className={`p-3 rounded-2xl border ${urgency.pillBg} ${urgency.pillBorder} transition-colors`}>
                            <span className={`text-xl sm:text-2xl font-black font-mono block leading-none ${urgency.digitColor}`}>
                              {countdown.minutes}
                            </span>
                            <span className={`text-xs font-mono uppercase tracking-wider block mt-1 font-bold ${urgency.unitColor}`}>
                              minutes
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* =========================================================================
              SEASON TIMELINE PROGRESS BAR (MATCHING SCREENSHOT 1 BOTTOM BAR)
          ========================================================================= */}
          {exams.length > 0 && (
            <div className={`p-4 sm:p-5 rounded-3xl border shadow-xs flex flex-col sm:flex-row items-center gap-4 ${
              isLight ? "bg-card border-line" : "bg-canvas/85 border-ink/10 shadow-md backdrop-blur-xl"
            }`}>
              {/* Progress Percentage & Dots Track */}
              <div className="flex-1 w-full flex items-center gap-3">
                <div className="relative flex-1 h-3 rounded-full bg-black/10 dark:bg-ink/10 overflow-visible flex items-center">
                  {/* Elapsed Fill */}
                  <div 
                    className={`h-full rounded-full transition duration-500 ${
                      isLight 
                        ? " bg-accent" 
                        : " bg-accent"
                    }`}
                    style={{ width: `${seasonStats.percentage}%` }}
                  />

                  {/* Current progress badge pill */}
                  <div 
                    className={`absolute -top-2.5 px-2 py-0.5 rounded-full text-xs font-mono font-bold text-ink shadow-xs transform -translate-x-1/2 ${
                      isLight ? "bg-accent" : "bg-accent"
                    }`}
                    style={{ left: `${Math.max(8, Math.min(92, seasonStats.percentage))}%` }}
                  >
                    {seasonStats.percentage}%
                  </div>

                  {/* Exam marker dots along timeline */}
                  {seasonStats.dots.map((dot) => (
                    <div
                      key={dot.id}
                      title={dot.title}
                      className={`absolute w-3.5 h-3.5 rounded-full border-2 transform -translate-x-1/2 transition-transform  cursor-pointer ${dot.dotColor} border-line dark:border-line shadow-xs`}
                      style={{ left: `${dot.pos}%` }}
                    />
                  ))}
                </div>
              </div>

              {/* Date Range Badge */}
              <div className={`px-3 py-1.5 rounded-xl border text-xs font-mono font-bold flex items-center gap-1.5 shrink-0 ${
                isLight 
                  ? "bg-well border-line text-ink" 
                  : "bg-card border-line text-ink"
              }`}>
                <Calendar size={13} className={isLight ? "text-accent-text" : "text-accent-text"} />
                <span>{seasonStats.rangeLabel}</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
          VIEW 2: FRIENDS & STUDY CIRCLE (SCREENSHOT 2)
      ========================================================================= */}
      {activeSubView === "friends" && (
        <div className="space-y-6 animate-in fade-in duration-200">
          
          {/* 1. THINK YOU'D WIN? BANNER CARD (MATCHING SCREENSHOT 2) */}
          {showFriendBanner && (
            <div className={`p-4 sm:p-5 rounded-3xl border relative transition shadow-xs ${
              isLight 
                ? " border-line bg-accent-soft" 
                : " border-accent/35 shadow-md bg-well"
            }`}>
              <button
                onClick={() => setShowFriendBanner(false)}
                className={`absolute top-3.5 right-3.5 p-1.5 rounded-lg transition cursor-pointer ${
                  isLight ? "text-ink-3 hover:bg-black/5" : "text-ink-2 hover:bg-ink/10"
                }`}
                title="Dismiss"
              >
                <X size={15} />
              </button>

              <div className="flex items-start gap-3.5 pr-8">
                <div className={`w-10 h-10 rounded-2xl ${
                  isLight ? "bg-accent-soft border-accent/30 text-accent-text" : "bg-accent/20 border-accent/40 text-accent-text"
                } border flex items-center justify-center shrink-0 mt-0.5`}>
                  <Coffee size={20} />
                </div>
                <div>
                  <h4 className={`font-extrabold text-sm sm:text-base font-sans tracking-tight ${isLight ? "text-ink" : "text-ink"}`}>
                    Think you'd win?
                  </h4>
                  <p className={`text-xs sm:text-sm font-sans mt-0.5 leading-relaxed ${
                    isLight ? "text-ink-3" : "text-ink-2/85"
                  }`}>
                    Add a friend with your invite link and find out. Focused minutes stack up on a weekly leaderboard — loser owes coffee.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* =========================================================================
              PENDING FRIEND REQUESTS SECTION (OPTION TO ACCEPT FRIEND REQUESTS)
          ========================================================================= */}
          <div className={`p-5 sm:p-6 rounded-3xl border shadow-xs space-y-4 ${
            isLight ? "bg-card border-line" : "bg-canvas/85 border-ink/10 shadow-md backdrop-blur-xl"
          }`}>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className={`w-9 h-9 rounded-2xl ${
                  isLight ? "bg-accent-soft border-accent/30 text-accent-text" : "bg-accent/20 border-accent/40 text-accent-text"
                } border flex items-center justify-center shrink-0`}>
                  <UserCheck size={18} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className={`font-extrabold text-base sm:text-lg font-sans tracking-tight ${isLight ? "text-ink" : "text-ink"}`}>
                      Friend Requests
                    </h3>
                    <span className={`px-2 py-0.5 rounded-full text-xs font-mono font-bold ${
                      pendingRequests.length > 0 
                        ? "bg-warn/15 text-warn-text dark:text-warn-text border border-warn/30" 
                        : isLight ? "bg-well text-ink-3 border border-line" : "bg-ink/5 text-ink-3 border border-ink/10"
                    }`}>
                      {pendingRequests.length} pending
                    </span>
                  </div>
                  <p className={`text-xs font-sans mt-0.5 ${isLight ? "text-ink-3" : "text-ink-2/75"}`}>
                    Accept incoming invites to battle focus minutes on the leaderboard
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-ok/10 text-ok-text dark:text-ok-text border border-ok/20">
                  ● Real-Time
                </span>
              </div>
            </div>

            {/* LIST OF PENDING REQUESTS */}
            {pendingRequests.length > 0 ? (
              <div className="space-y-3 pt-1">
                {pendingRequests.map((req) => {
                  const initials = (req.senderDisplayName || req.senderUsername || "F")
                    .replace("@", "")
                    .split(" ")
                    .map((n) => n[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase();

                  return (
                    <div
                      key={req.id}
                      className={`p-3.5 sm:p-4 rounded-2xl border transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isLight 
                          ? "bg-well border-line hover:border-accent/40" 
                          : "bg-well border-ink/10 hover:border-accent/30"
                      }`}
                    >
                      {/* Sender Details */}
                      <div className="flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-2xl font-mono font-bold text-xs flex items-center justify-center shrink-0 border ${
                          isLight 
                            ? "bg-accent-soft border-accent/30 text-accent-text" 
                            : "bg-accent/20 border-accent/40 text-accent-text"
                        }`}>
                          {initials}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className={`font-bold text-sm truncate ${isLight ? "text-ink" : "text-ink"}`}>
                              {req.senderDisplayName || req.senderUsername}
                            </span>
                            <span className={`font-mono text-xs ${isLight ? "text-accent-text" : "text-accent-text"}`}>
                              {req.senderUsername}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 mt-1 text-xs font-sans">
                            <span className={`flex items-center gap-1 ${isLight ? "text-ink-3" : "text-ink-2/70"}`}>
                              <Clock size={11} className={isLight ? "text-accent-text" : "text-accent-text"} />
                              {req.senderFocusMinutes ?? 0}m focus
                            </span>
                            <span className={`flex items-center gap-1 ${isLight ? "text-ink-3" : "text-ink-2/70"}`}>
                              <Flame size={11} className="text-warn-text" />
                              {req.senderStreak ?? 1}d streak
                            </span>
                            {req.upcomingExamsCount !== undefined && req.upcomingExamsCount > 0 && (
                              <span className={`flex items-center gap-1 ${isLight ? "text-ink-3" : "text-ink-2/70"}`}>
                                <BookOpen size={11} className="text-ok-text" />
                                {req.upcomingExamsCount} exam{req.upcomingExamsCount > 1 ? "s" : ""}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Action Buttons: ACCEPT and DECLINE */}
                      <div className="flex items-center gap-2 self-end sm:self-center shrink-0 pt-1 sm:pt-0">
                        <button
                          type="button"
                          onClick={() => handleAcceptRequest(req.id)}
                          className="px-4 py-2 rounded-xl text-xs font-bold bg-ok hover:bg-ok text-white transition flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-[0.97]"
                          title="Accept friend request and add to your Study Circle"
                        >
                          <Check size={14} className="stroke-[2.5]" />
                          <span>Accept</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeclineRequest(req.id)}
                          className={`px-3 py-2 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 cursor-pointer active:scale-[0.97] ${
                            isLight 
                              ? "border-line text-ink-3 hover:text-bad-text hover:border-bad/30 hover:bg-bad-soft" 
                              : "border-ink/10 text-ink-2/80 hover:text-bad-text hover:border-bad/40 hover:bg-bad/10"
                          }`}
                          title="Decline request"
                        >
                          <X size={14} />
                          <span>Decline</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className={`p-4 rounded-2xl border text-center space-y-1.5 ${
                isLight ? "bg-well border-line" : "bg-well/60 border-ink/5"
              }`}>
                <div className="flex items-center justify-center gap-2">
                  <Inbox size={15} className={isLight ? "text-accent-text" : "text-accent-text"} />
                  <span className={`text-xs font-bold ${isLight ? "text-ink" : "text-ink"}`}>
                    No pending friend requests
                  </span>
                </div>
                <p className={`text-xs ${isLight ? "text-ink-3" : "text-ink-2/70"}`}>
                  When study buddies send you a request or join via your invite link, they will appear here for you to accept.
                </p>
              </div>
            )}
          </div>

          {/* 2. PROFILE & INVITE CONTROLS CARD (MATCHING SCREENSHOT 2) */}
          <div className={`p-5 sm:p-6 rounded-3xl border shadow-xs space-y-5 ${
            isLight ? "bg-card border-line" : "bg-canvas/85 border-ink/10 shadow-md backdrop-blur-xl"
          }`}>
            
            {/* YOUR USERNAME ROW */}
            <div className="space-y-1.5">
              <label className={`text-xs font-mono font-bold uppercase tracking-wider block ${
                isLight ? "text-ink-3" : "text-ink-2/75"
              }`}>
                Your username
              </label>
              
              <div className={`p-3 rounded-2xl border flex items-center justify-between gap-3 ${
                isLight ? "bg-well border-line" : "bg-well border-ink/10"
              }`}>
                {isChangingUsername ? (
                  <div className="flex items-center gap-2 w-full">
                    <input
                      type="text"
                      value={usernameInput}
                      onChange={(e) => setUsernameInput(e.target.value)}
                      placeholder="@yourhandle"
                      className={`flex-1 px-3 py-1.5 rounded-xl border text-sm font-mono font-bold outline-none ${
                        isLight 
                          ? "bg-card border-line text-ink focus:border-accent" 
                          : "bg-well border-line text-ink focus:border-accent/50"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={handleSaveUsername}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold ${
                        isLight ? "bg-accent hover:bg-accent-hover" : "bg-accent hover:bg-accent-hover"
                      } text-ink transition cursor-pointer`}
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUsernameInput(friendUsername);
                        setIsChangingUsername(false);
                      }}
                      className="px-2.5 py-1.5 rounded-xl text-xs font-bold border border-black/10 dark:border-ink/10 hover:bg-black/5 dark:hover:bg-ink/5 transition cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <>
                    <span className={`font-mono font-bold text-sm sm:text-base ${isLight ? "text-accent-text" : "text-accent-text"}`}>
                      {friendUsername || "@student"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsChangingUsername(true)}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-sans font-bold flex items-center gap-1.5 transition cursor-pointer ${
                        isLight 
                          ? "bg-card border-line hover:bg-raised text-ink" 
                          : "bg-card border-line hover:bg-raised text-ink"
                      }`}
                    >
                      <Edit3 size={13} />
                      <span>Change</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* INVITE A FRIEND LINK */}
            <div className="space-y-1.5">
              <label className={`text-xs font-mono font-bold uppercase tracking-wider block ${
                isLight ? "text-ink-3" : "text-ink-2/75"
              }`}>
                Invite a friend
              </label>

              <div className={`p-3 rounded-2xl border flex items-center justify-between gap-3 ${
                isLight ? "bg-well border-line" : "bg-well border-ink/10"
              }`}>
                <span className={`font-mono text-xs sm:text-sm ${isLight ? "text-ink-3" : "text-ink-2/90"} truncate select-all`}>
                  {inviteUrl}
                </span>

                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-mono font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
                    copiedInvite
                      ? "bg-ok/15 border-ok/30 text-ok-text dark:text-ok-text"
                      : isLight 
                      ? "bg-card border-line hover:bg-raised text-ink" 
                      : "bg-card border-line hover:bg-raised text-ink"
                  }`}
                >
                  {copiedInvite ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedInvite ? "Copied" : "Copy"}</span>
                </button>
              </div>
            </div>

            {/* ADD BY USERNAME INPUT */}
            <form onSubmit={handleAddFriend} className="space-y-1.5">
              <label className={`text-xs font-mono font-bold uppercase tracking-wider block ${
                isLight ? "text-ink-3" : "text-ink-2/75"
              }`}>
                Add by username
              </label>

              <div className="flex items-center gap-2">
                <input
                  id="add-friend-input-box"
                  type="text"
                  value={addFriendInput}
                  onChange={(e) => setAddFriendInput(e.target.value)}
                  placeholder="@username"
                  className={`flex-1 px-4 py-2.5 rounded-2xl border text-sm font-mono font-medium outline-none transition ${
                    isLight 
                      ? "bg-well border-line text-ink focus:border-accent focus:bg-card" 
                      : "bg-well border-line text-ink focus:border-accent/50 focus:bg-raised"
                  }`}
                />
                <button
                  type="submit"
                  disabled={!addFriendInput.trim()}
                  className={`px-5 py-2.5 rounded-2xl text-xs font-bold ${
                    isLight ? "bg-accent hover:bg-accent-hover" : "bg-accent hover:bg-accent-hover shadow-lg shadow-sm/30"
                  } disabled:opacity-50 text-ink transition flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-[0.98]`}
                >
                  <span>Send</span>
                  <ArrowRight size={13} className={isLight ? "text-accent-text" : ""} />
                </button>
              </div>

              {friendFeedback && (
                <p className="text-xs font-sans text-ok-text font-bold mt-1 animate-in fade-in">
                  {friendFeedback}
                </p>
              )}
            </form>
          </div>

          {/* 3. LEADERBOARD CARD (MATCHING SCREENSHOT 2) */}
          <div className={`p-5 sm:p-6 rounded-3xl border shadow-xs space-y-4 ${
            isLight ? "bg-card border-line" : "bg-canvas/85 border-ink/10 shadow-md backdrop-blur-xl"
          }`}>
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <Trophy size={18} className="text-warn-text" />
                  <h3 className={`font-extrabold text-base sm:text-lg font-sans tracking-tight ${isLight ? "text-ink" : "text-ink"}`}>
                    Leaderboard
                  </h3>
                </div>
                <p className={`text-xs font-sans mt-0.5 ${isLight ? "text-ink-3" : "text-ink-2/75"}`}>
                  This week · resets Monday
                </p>
              </div>

              <span className={`px-2.5 py-1 rounded-full text-xs font-mono font-bold ${
                isLight ? "bg-accent-soft text-accent-text border-accent/30" : "bg-accent/15 text-accent-text border-accent/35"
              } border`}>
                Weekly Battle
              </span>
            </div>

            {/* Leaderboard entries */}
            <div className="space-y-2.5 pt-1">
              {leaderboardEntries.map((entry) => {
                const isFirst = entry.rank === 1;
                const isSecond = entry.rank === 2;
                const isThird = entry.rank === 3;

                return (
                  <div
                    key={entry.id}
                    className={`p-3.5 sm:p-4 rounded-2xl border flex items-center justify-between gap-3 transition ${
                      entry.isCurrentUser
                        ? isLight
                          ? "bg-accent-soft border-line"
                          : "bg-well border-accent/40 shadow-md"
                        : isLight
                        ? "bg-well border-line"
                        : "bg-well/90 border-ink/10"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {/* Rank Medal / Badge */}
                      <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-black font-mono text-xs shrink-0 ${
                        isFirst 
                          ? "bg-warn text-warn-text shadow-xs" 
                          : isSecond 
                          ? "bg-raised text-ink" 
                          : isThird 
                          ? "bg-warn/30 text-warn-text" 
                          : "bg-black/5 dark:bg-ink/5 text-ink-3 dark:text-ink-2/70"
                      }`}>
                        #{entry.rank}
                      </div>

                      {/* Username & details */}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className={`font-mono font-bold text-sm truncate ${
                            entry.isCurrentUser 
                              ? (isLight ? "text-accent-text" : "text-accent-text") 
                              : (isLight ? "text-ink" : "text-ink")
                          }`}>
                            {entry.username}
                          </span>
                          {entry.isCurrentUser && (
                            <span className={`px-1.5 py-0.2 rounded text-xs font-mono font-bold ${
                              isLight ? "bg-accent-soft text-accent-text border border-accent/30" : "bg-accent/25 text-ink-2"
                            }`}>
                              You
                            </span>
                          )}
                          {entry.badge && (
                            <span className="hidden sm:inline-block px-1.5 py-0.2 rounded text-xs font-mono font-bold bg-warn/15 text-warn-text">
                              {entry.badge}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2.5 mt-0.5 text-xs">
                          <span className="flex items-center gap-1 font-mono text-ok-text dark:text-ok-text">
                            <Clock size={11} />
                            {entry.focusMinutes} focused mins
                          </span>
                          <span className="flex items-center gap-1 font-mono text-warn-text">
                            <Flame size={11} />
                            {entry.streak}d streak
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Action or Coffee Status */}
                    {!entry.isCurrentUser && (
                      <button
                        onClick={() => handleRemoveFriend(entry.id)}
                        title="Remove friend from circle"
                        className="p-1.5 rounded-lg text-ink-3 dark:text-ink-2/60 hover:text-bad-text transition cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL: ADD / EDIT EXAM
      ========================================================================= */}
      {/* =========================================================================
          MODAL: ADD / EDIT EXAM (EXACTLY MATCHING SCREENSHOT 1)
      ========================================================================= */}
      {isAddExamOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-md overflow-y-auto animate-in fade-in duration-200">
          <div className={`w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-3xl sm:rounded-[32px] border shadow-2xl my-auto p-5 sm:p-8 space-y-5 transition ${
            isLight 
              ? "bg-well border-line text-ink" 
              : "bg-card border-line text-ink shadow-lg"
          }`}>
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-bold text-xl sm:text-2xl font-sans tracking-tight">
                  {editingExamId ? "Edit Exam" : "Add New Exam"}
                </h3>
                <p className={`text-xs sm:text-sm mt-1 font-medium ${isLight ? "text-ink-3" : "text-ink-3"}`}>
                  {editingExamId ? "Change anything below, then save." : "Add the paper and when it is on."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddExamOpen(false)}
                className="p-2 rounded-2xl border border-black/10 dark:border-ink/10 hover:bg-black/5 dark:hover:bg-ink/10 text-ink-3 hover:text-ink dark:text-ink-3 dark:hover:text-ink transition cursor-pointer"
                title="Close"
              >
                <X size={16} />
              </button>
            </div>

            {examFormError && (
              <p role="alert" className="rounded-lg border border-bad/30 bg-bad-soft px-3 py-2 text-sm text-bad-text">
                {examFormError}
              </p>
            )}

            {/* Modal Form */}
            <form onSubmit={handleSubmitExamForm} className="space-y-4">
              {/* Field 1: Exam name */}
              <div className="space-y-1.5">
                <label className="text-sm font-semibold block">
                  Exam name
                </label>
                <input
                  type="text"
                  required
                  value={examForm.title}
                  onChange={(e) => setExamForm({ ...examForm, title: e.target.value })}
                  placeholder="e.g. Mathematics Paper 1"
                  className={`w-full px-4 py-3 rounded-2xl border text-sm font-medium transition outline-none ${
                    isLight 
                      ? "bg-raised/60 border-line text-ink placeholder-ink-3 focus:border-accent focus:ring-2 focus:ring-accent/15" 
                      : "bg-well border-line text-ink placeholder-ink-3 focus:border-accent/50 focus:ring-2 focus:ring-accent/25"
                  }`}
                />
              </div>

              {/* Field 2: Exam Date */}
              <div className="space-y-1.5">
                <label className="text-sm font-semibold block">
                  Exam Date
                </label>
                <div className="relative flex items-center">
                  <Calendar size={18} className="absolute left-4 text-ink-3 dark:text-ink-3 pointer-events-none" />
                  <input
                    type="date"
                    required
                    value={examForm.examDate}
                    onChange={(e) => setExamForm({ ...examForm, examDate: e.target.value })}
                    className={`w-full pl-11 pr-4 py-3 rounded-2xl border text-sm font-medium transition outline-none cursor-pointer ${
                      isLight 
                        ? "bg-raised/60 border-line text-ink focus:border-accent focus:ring-2 focus:ring-accent/15" 
                        : "bg-well border-line text-ink focus:border-accent/50 focus:ring-2 focus:ring-accent/25"
                    }`}
                  />
                </div>
              </div>

              {/* Field 3: Exam Time */}
              <div className="space-y-1.5">
                <label className="text-sm font-semibold block">
                  Exam Time
                </label>
                <div className="flex items-center gap-2">
                  <Clock size={18} className="text-ink-3 dark:text-ink-3 shrink-0 mr-1" />
                  <input
                    type="text"
                    maxLength={2}
                    value={examForm.examHours}
                    onChange={(e) => {
                      const val = e.target.value.replace(/[^0-9]/g, "");
                      if (val.length <= 2) {
                        setExamForm({ ...examForm, examHours: val });
                      }
                    }}
                    onBlur={() => {
                      const num = parseInt(examForm.examHours || "0", 10);
                      const clamped = Math.max(0, Math.min(23, isNaN(num) ? 9 : num));
                      setExamForm({ ...examForm, examHours: clamped.toString().padStart(2, "0") });
                    }}
                    placeholder="09"
                    className={`w-14 text-center py-2.5 px-2 rounded-2xl border font-mono text-sm font-bold transition outline-none ${
                      isLight 
                        ? "bg-raised/80 border-line text-ink focus:border-accent focus:ring-2 focus:ring-accent/15" 
                        : "bg-well border-line text-ink focus:border-accent/50 focus:ring-2 focus:ring-accent/25"
                    }`}
                  />
                  <span className="font-bold text-base text-ink-3 dark:text-ink-3">:</span>
                  <input
                    type="text"
                    maxLength={2}
                    value={examForm.examMinutes}
                    onChange={(e) => {
                      const val = e.target.value.replace(/[^0-9]/g, "");
                      if (val.length <= 2) {
                        setExamForm({ ...examForm, examMinutes: val });
                      }
                    }}
                    onBlur={() => {
                      const num = parseInt(examForm.examMinutes || "0", 10);
                      const clamped = Math.max(0, Math.min(59, isNaN(num) ? 0 : num));
                      setExamForm({ ...examForm, examMinutes: clamped.toString().padStart(2, "0") });
                    }}
                    placeholder="00"
                    className={`w-14 text-center py-2.5 px-2 rounded-2xl border font-mono text-sm font-bold transition outline-none ${
                      isLight 
                        ? "bg-raised/80 border-line text-ink focus:border-accent focus:ring-2 focus:ring-accent/15" 
                        : "bg-well border-line text-ink focus:border-accent/50 focus:ring-2 focus:ring-accent/25"
                    }`}
                  />
                </div>
              </div>

              {/* Field 4: Description (Optional) */}
              <div className="space-y-1.5">
                <label className="text-sm font-semibold block">
                  Description (Optional)
                </label>
                <textarea
                  rows={3}
                  value={examForm.description}
                  onChange={(e) => setExamForm({ ...examForm, description: e.target.value })}
                  placeholder="Add any additional details about the exam. You can add line breaks."
                  className={`w-full px-4 py-3 rounded-2xl border text-sm font-medium transition outline-none resize-y ${
                    isLight 
                      ? "bg-raised/60 border-line text-ink placeholder-ink-3 focus:border-accent focus:ring-2 focus:ring-accent/15" 
                      : "bg-well border-line text-ink placeholder-ink-3 focus:border-accent/50 focus:ring-2 focus:ring-accent/25"
                  }`}
                />
              </div>

              {/* Field 5: Card color */}
              <div className="space-y-2">
                <label className="text-sm font-semibold block">
                  Card color
                </label>
                <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                  {[
                    { id: "automatic", label: "Automatic (Urgency)", isRainbow: true },
                    { id: "lavender", label: "Lavender", dotColor: "#C4B5FD" },
                    { id: "sky", label: "Sky", dotColor: "#93C5FD" },
                    { id: "mint", label: "Mint", dotColor: "#86EFAC" },
                    { id: "sunset", label: "Sunset", dotColor: "#FDBA74" },
                    { id: "golden", label: "Golden", dotColor: "#FDE047" },
                    { id: "coral", label: "Coral", dotColor: "#FCA5A5" },
                    { id: "slate", label: "Slate", dotColor: "#CBD5E1" }
                  ].map((colorOpt) => {
                    const isSelected = (examForm.cardColor || "automatic") === colorOpt.id;
                    return (
                      <button
                        key={colorOpt.id}
                        type="button"
                        onClick={() => setExamForm({ ...examForm, cardColor: colorOpt.id as any })}
                        className={`flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-medium transition cursor-pointer select-none ${
                          isSelected
                            ? isLight
                              ? "bg-accent text-on-accent shadow-md shadow-sm/25 border border-transparent font-semibold"
                              : "bg-accent text-on-accent shadow-md shadow-sm/25 border border-transparent font-semibold"
                            : isLight
                            ? "bg-card border border-line text-ink hover:bg-raised"
                            : "bg-well border border-ink/10 text-ink hover:bg-well"
                        }`}
                      >
                        {colorOpt.isRainbow ? (
                          <span className="w-3.5 h-3.5 rounded-full shrink-0 shadow-xs bg-warn" />
                        ) : (
                          <span
                            className="w-3.5 h-3.5 rounded-full shrink-0"
                            style={{ backgroundColor: colorOpt.dotColor }}
                          />
                        )}
                        <span>{colorOpt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Submit Buttons (Cancel & Save) */}
              <div className="flex items-center justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setIsAddExamOpen(false)}
                  className={`px-5 py-2.5 rounded-2xl border text-sm font-semibold transition cursor-pointer ${
                    isLight 
                      ? "border-black/10 bg-card/70 hover:bg-black/5 text-ink" 
                      : "border-ink/10 bg-ink/5 hover:bg-ink/10 text-ink"
                  }`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`px-6 py-2.5 rounded-2xl ${
                    isLight
                      ? "bg-accent hover:bg-accent-hover shadow-sm/30"
                      : "bg-accent hover:bg-accent-hover shadow-sm/30"
                  } text-ink text-sm font-semibold shadow-md active:scale-[0.97] transition cursor-pointer`}
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={pendingDeleteExamId !== null}
        title="Remove this exam?"
        message={
          <>
            {exams.find((x) => x.id === pendingDeleteExamId)?.title ?? "This exam"} and its countdown will be removed. This cannot be undone.
          </>
        }
        confirmLabel="Remove exam"
        tone="danger"
        onConfirm={confirmDeleteExam}
        onCancel={() => setPendingDeleteExamId(null)}
      />
    </div>
  );
};
