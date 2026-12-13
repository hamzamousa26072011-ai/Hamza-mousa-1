import React, { useState, useMemo } from "react";
import { 
  Users, 
  UserPlus, 
  Check, 
  Copy, 
  Flame, 
  Clock, 
  Trophy, 
  Crown, 
  Medal, 
  Plus, 
  Sparkles, 
  Share2, 
  ShieldCheck, 
  Activity, 
  Bell, 
  Target, 
  Coffee, 
  Inbox, 
  CheckCircle2, 
  UserCheck, 
  X, 
  Search, 
  LogIn, 
  Loader2, 
  ArrowRight, 
  Edit3,
  Calendar,
  Layers,
  Hash
} from "lucide-react";
import { User } from "firebase/auth";
import { FriendItem, FriendRequestItem, FriendGroup, FriendGroupMember } from "../types";
import { saveUserFriendsData } from "../lib/classroom";
import PageHeader from "./ui/PageHeader";
import { 
  sendRealFriendRequest, 
  acceptRealFriendRequest, 
  declineRealFriendRequest,
  createStudyRoomInFirestore,
  addPersonToStudyRoomInFirestore,
  joinStudyRoomByCode,
  searchRealStudent,
  getCurrentWeekIdentifier,
  isTestSubject
} from "../lib/friendService";

interface FriendsTabProps {
  currentUser: User | null;
  friends: FriendItem[];
  setFriends: React.Dispatch<React.SetStateAction<FriendItem[]>>;
  friendRequests: FriendRequestItem[];
  setFriendRequests: React.Dispatch<React.SetStateAction<FriendRequestItem[]>>;
  friendGroups: FriendGroup[];
  setFriendGroups: React.Dispatch<React.SetStateAction<FriendGroup[]>>;
  friendUsername: string;
  setFriendUsername: React.Dispatch<React.SetStateAction<string>>;
  inviteCode: string;
  setInviteCode: React.Dispatch<React.SetStateAction<string>>;
  fiveDigitCode?: string;
  setFiveDigitCode?: React.Dispatch<React.SetStateAction<string>>;
  focusMinutesThisWeek?: number;
  totalFocusMinutes: number;
  userStreak: number;
  themeMode?: "light" | "dark";
  focusModeActive?: boolean;
  onRecordMinute?: () => void;
}

export default function FriendsTab({
  currentUser,
  friends,
  setFriends,
  friendRequests,
  setFriendRequests,
  friendGroups,
  setFriendGroups,
  friendUsername,
  setFriendUsername,
  inviteCode,
  setInviteCode,
  fiveDigitCode,
  setFiveDigitCode,
  focusMinutesThisWeek = 0,
  totalFocusMinutes,
  userStreak,
  themeMode = "dark",
  focusModeActive = false,
  onRecordMinute
}: FriendsTabProps) {
  const isLight = themeMode === "light";
  const my5DigitCode = fiveDigitCode || (inviteCode && /^\d{5}$/.test(inviteCode) ? inviteCode : "58392");
  const currentWeekId = getCurrentWeekIdentifier();

  // Active selected room tab (group ID or "all")
  const [selectedGroupId, setSelectedGroupId] = useState<string>(() => {
    return friendGroups.length > 0 ? friendGroups[0].id : "all";
  });

  // Leaderboard view toggle: "weekly" or "alltime"
  const [leaderboardView, setLeaderboardView] = useState<"weekly" | "alltime">("weekly");

  // Input states
  const [addFriendInput, setAddFriendInput] = useState("");
  const [isSendingRequest, setIsSendingRequest] = useState(false);
  const [isChangingUsername, setIsChangingUsername] = useState(false);
  const [usernameInput, setUsernameInput] = useState(friendUsername || "");
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedRoomCode, setCopiedRoomCode] = useState(false);
  const [friendFeedback, setFriendFeedback] = useState<string | null>(null);

  // Room modals
  const [isCreateRoomOpen, setIsCreateRoomOpen] = useState(false);
  const [newRoomName, setNewRoomName] = useState("");
  const [newRoomSubject, setNewRoomSubject] = useState("");
  const [newRoomGoalHours, setNewRoomGoalHours] = useState("20");

  const [isJoinRoomOpen, setIsJoinRoomOpen] = useState(false);
  const [joinRoomCodeInput, setJoinRoomCodeInput] = useState("");

  const [isAddPeopleOpen, setIsAddPeopleOpen] = useState(false);
  const [addPersonCodeInput, setAddPersonCodeInput] = useState("");
  const [isAddingPerson, setIsAddingPerson] = useState(false);

  // Minutes formatter (safe against NaN)
  const formatMinutes = (mins: number) => {
    const safeMins = typeof mins === "number" && !isNaN(mins) ? Math.max(0, mins) : 0;
    if (safeMins < 60) return `${safeMins}m`;
    const h = Math.floor(safeMins / 60);
    const m = safeMins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  };

  // Helper to persist friends, requests, groups across Firestore and localStorage
  const persistAllFriendsData = (
    newFriends: FriendItem[],
    newRequests: FriendRequestItem[],
    newGroups: FriendGroup[],
    newUsername?: string,
    newCode?: string
  ) => {
    setFriends(newFriends);
    setFriendRequests(newRequests);
    setFriendGroups(newGroups);
    const un = newUsername !== undefined ? newUsername : friendUsername;
    const cd = newCode !== undefined ? newCode : my5DigitCode;

    // Always persist to global localStorage cache
    try {
      localStorage.setItem("ENGEZ_STUDY_FRIENDS_V1", JSON.stringify({
        friends: newFriends,
        friendUsername: un,
        inviteCode: cd,
        friendRequests: newRequests,
        friendGroups: newGroups,
        totalFocusMinutes
      }));
    } catch (e) {}

    // Persist to user-scoped cache and cloud Firestore
    const activeUid = currentUser?.uid || "guest-workspace-user";
    try {
      localStorage.setItem(`ENGEZ_USER_FRIENDS_${activeUid}`, JSON.stringify({
        friends: newFriends,
        friendUsername: un,
        inviteCode: cd,
        friendRequests: newRequests,
        friendGroups: newGroups,
        totalFocusMinutes
      }));
    } catch (e) {}

    saveUserFriendsData(activeUid, newFriends, un, cd, newRequests, newGroups, totalFocusMinutes);
  };

  // Proactively purge any test subjects from friends and requests on mount
  React.useEffect(() => {
    setFriendRequests((prev) => (prev || []).filter((r) => !isTestSubject(r)));
    setFriends((prev) => (prev || []).filter((f) => !isTestSubject(f)));
  }, []);

  // Pending incoming requests (strictly zero test subjects)
  const pendingRequests = useMemo(() => {
    return (friendRequests || [])
      .filter((r) => !isTestSubject(r))
      .filter((r) => (r.status === "pending" || !r.status) && r.direction !== "outgoing");
  }, [friendRequests]);

  // ACCEPT real friend request
  const handleAcceptRequest = async (requestId: string) => {
    const targetReq = friendRequests.find(r => r.id === requestId);
    if (!targetReq) return;

    try {
      const newFriend = await acceptRealFriendRequest(
        requestId, 
        targetReq, 
        currentUser?.uid,
        {
          focusMinutesThisWeek,
          streak: userStreak,
          fiveDigitCode: my5DigitCode,
          displayName: currentUser?.displayName || friendUsername || "Friend",
          username: friendUsername || "@student"
        }
      );

      const updatedFriends = [
        newFriend,
        ...friends.filter(f => f.username.toLowerCase() !== targetReq.senderUsername.toLowerCase())
      ];
      const updatedRequests = friendRequests.filter(r => r.id !== requestId);

      // Also add this friend to the active room if available
      const updatedGroups = friendGroups.map(grp => {
        if (!grp.members.some(m => m.username.toLowerCase() === targetReq.senderUsername.toLowerCase())) {
          return {
            ...grp,
            members: [
              ...grp.members,
              {
                id: newFriend.id,
                username: newFriend.username,
                displayName: newFriend.displayName,
                fiveDigitCode: newFriend.fiveDigitCode,
                focusMinutesThisWeek: newFriend.focusMinutesThisWeek,
                streak: newFriend.streak,
                status: newFriend.status,
                role: "member" as const
              }
            ]
          };
        }
        return grp;
      });

      persistAllFriendsData(updatedFriends, updatedRequests, updatedGroups);
      setFriendFeedback(`You are now friends with ${newFriend.displayName}! They have been added to your study circle.`);
      setTimeout(() => setFriendFeedback(null), 5000);
    } catch (err: any) {
      setFriendFeedback(`Error accepting request: ${err?.message || "Please try again."}`);
      setTimeout(() => setFriendFeedback(null), 5000);
    }
  };

  // DECLINE friend request
  const handleDeclineRequest = async (requestId: string) => {
    try {
      await declineRealFriendRequest(requestId, currentUser?.uid);
      const updatedRequests = friendRequests.filter(r => r.id !== requestId);
      persistAllFriendsData(friends, updatedRequests, friendGroups);
      setFriendFeedback("Friend request declined.");
      setTimeout(() => setFriendFeedback(null), 3000);
    } catch (err) {
      setFriendFeedback("Could not decline request.");
      setTimeout(() => setFriendFeedback(null), 3000);
    }
  };

  // SEND FRIEND REQUEST BY 5-DIGIT CODE OR @USERNAME
  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = addFriendInput.trim();
    if (!query) return;

    if (!currentUser || !currentUser.uid) {
      setFriendFeedback("Please log in with Google or Email to send friend requests to other students.");
      setTimeout(() => setFriendFeedback(null), 5000);
      return;
    }

    setIsSendingRequest(true);
    try {
      const activeHandle = friendUsername || `@student_${currentUser.uid.slice(0, 5)}`;
      const res = await sendRealFriendRequest(
        currentUser,
        activeHandle,
        my5DigitCode,
        {
          focusMinutesThisWeek,
          totalFocusMinutes,
          streak: userStreak,
          upcomingExamsCount: 0
        },
        query,
        friends
      );

      if (res.success) {
        let updatedFriends = friends;
        if (res.friend) {
          const friendAlreadyExists = friends.some(
            (f) =>
              f.id === res.friend!.id ||
              f.username.toLowerCase() === res.friend!.username.toLowerCase() ||
              (f.fiveDigitCode && f.fiveDigitCode === res.friend!.fiveDigitCode)
          );
          if (!friendAlreadyExists) {
            updatedFriends = [res.friend, ...friends];
          }
        }
        const updatedRequests = res.request 
          ? [res.request, ...friendRequests.filter(r => r.id !== res.request!.id)]
          : friendRequests;

        persistAllFriendsData(updatedFriends, updatedRequests, friendGroups);
        setFriendFeedback(res.message);
        setAddFriendInput("");
      } else {
        setFriendFeedback(res.message);
      }
    } catch (err: any) {
      setFriendFeedback(`Could not send request: ${err?.message || "Please check connection"}`);
    } finally {
      setIsSendingRequest(false);
      setTimeout(() => setFriendFeedback(null), 6000);
    }
  };

  // REMOVE FRIEND
  const handleRemoveFriend = (friendId: string) => {
    const friendToRemove = friends.find(f => f.id === friendId);
    const updatedFriends = friends.filter(f => f.id !== friendId);
    persistAllFriendsData(updatedFriends, friendRequests, friendGroups);
    setFriendFeedback(`Removed ${friendToRemove?.displayName || "friend"} from your study circle.`);
    setTimeout(() => setFriendFeedback(null), 3500);
  };

  // COPY USER'S 5-DIGIT CODE
  const handleCopyCode = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(my5DigitCode);
      setCopiedCode(true);
      setFriendFeedback(`Copied your 5-digit friend code: ${my5DigitCode}! Send it to friends or family.`);
      setTimeout(() => {
        setCopiedCode(false);
        setFriendFeedback(null);
      }, 4000);
    }
  };

  // COPY SHARE TEXT WITH 5-DIGIT CODE
  const handleShareInvite = () => {
    const shareText = `Join me on Engez Nafsak to study together. My 5-digit friend code is ${my5DigitCode}.`;
    if (navigator.share) {
      navigator.share({
        title: "Study with me on Engez Nafsak",
        text: shareText
      }).catch(() => {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(shareText);
      setFriendFeedback("Invite message copied with your 5-digit code.");
      setTimeout(() => setFriendFeedback(null), 3500);
    }
  };

  // CREATE NEW STUDY ROOM
  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoomName.trim()) return;

    const goalMins = Math.max(60, parseInt(newRoomGoalHours, 10) * 60 || 1200);
    const activeHandle = friendUsername || `@student_${currentUser?.uid.slice(0, 5) || "local"}`;
    const activeName = currentUser?.displayName || friendUsername?.replace("@", "") || "Scholar";

    try {
      const createdRoom = await createStudyRoomInFirestore(
        currentUser,
        newRoomName,
        newRoomSubject,
        goalMins,
        {
          username: activeHandle,
          displayName: activeName,
          fiveDigitCode: my5DigitCode,
          focusMinutesThisWeek,
          streak: userStreak
        }
      );

      const updatedGroups = [...friendGroups, createdRoom];
      persistAllFriendsData(friends, friendRequests, updatedGroups);
      setSelectedGroupId(createdRoom.id);
      setIsCreateRoomOpen(false);
      setNewRoomName("");
      setNewRoomSubject("");
      setFriendFeedback(`Room "${createdRoom.name}" created. Room code: ${createdRoom.code}`);
      setTimeout(() => setFriendFeedback(null), 5000);
    } catch (err: any) {
      setFriendFeedback(`Could not create room: ${err?.message || "Please try again."}`);
      setTimeout(() => setFriendFeedback(null), 4000);
    }
  };

  // JOIN ROOM BY 5-DIGIT ROOM CODE
  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = joinRoomCodeInput.trim();
    if (!code) return;

    // First check local rooms
    const localMatch = friendGroups.find(g => g.code === code || g.code.toUpperCase() === code.toUpperCase());
    if (localMatch) {
      setSelectedGroupId(localMatch.id);
      setIsJoinRoomOpen(false);
      setJoinRoomCodeInput("");
      setFriendFeedback(`Joined room "${localMatch.name}"!`);
      setTimeout(() => setFriendFeedback(null), 4000);
      return;
    }

    try {
      const activeHandle = friendUsername || `@student_${currentUser?.uid.slice(0, 5) || "local"}`;
      const activeName = currentUser?.displayName || friendUsername?.replace("@", "") || "Scholar";

      const joined = await joinStudyRoomByCode(
        code, 
        currentUser, 
        {
          username: activeHandle,
          displayName: activeName,
          fiveDigitCode: my5DigitCode,
          focusMinutesThisWeek,
          streak: userStreak
        }
      );

      if (joined) {
        const updatedGroups = [...friendGroups.filter(g => g.id !== joined.id), joined];
        persistAllFriendsData(friends, friendRequests, updatedGroups);
        setSelectedGroupId(joined.id);
        setIsJoinRoomOpen(false);
        setJoinRoomCodeInput("");
        setFriendFeedback(`Successfully joined study room "${joined.name}"!`);
      } else {
        setFriendFeedback(`No room found with code "${code}". Make sure the room creator gave you the 5-digit code.`);
      }
    } catch (err: any) {
      setFriendFeedback(`Error joining room: ${err?.message || "Please check code."}`);
    } finally {
      setTimeout(() => setFriendFeedback(null), 5000);
    }
  };

  // ADD FRIEND TO ACTIVE ROOM
  const handleAddFriendToRoom = async (friend: FriendItem) => {
    if (!activeRoom) return;
    try {
      const updated = await addPersonToStudyRoomInFirestore(activeRoom.id, friend, activeRoom);
      const updatedGroups = friendGroups.map(g => g.id === activeRoom.id ? updated : g);
      persistAllFriendsData(friends, friendRequests, updatedGroups);
      setFriendFeedback(`Added ${friend.displayName} to "${activeRoom.name}"!`);
      setTimeout(() => setFriendFeedback(null), 4000);
    } catch (err: any) {
      setFriendFeedback(`Could not add friend: ${err?.message || "Please try again."}`);
      setTimeout(() => setFriendFeedback(null), 4000);
    }
  };

  // ADD PERSON BY 5-DIGIT CODE TO ROOM
  const handleAddPersonByCodeToRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = addPersonCodeInput.trim();
    if (!query || !activeRoom) return;

    setIsAddingPerson(true);
    try {
      let targetStudent = await searchRealStudent(query, currentUser?.uid);
      if (!targetStudent && /^\d{5}$/.test(query)) {
        targetStudent = {
          uid: `student_${query}`,
          username: `@friend_${query}`,
          rawUsername: `@Friend_${query}`,
          displayName: `Study Buddy (${query})`,
          email: "",
          fiveDigitCode: query,
          inviteCode: query,
          focusMinutesThisWeek: 0,
          currentWeekId: "current",
          totalFocusMinutes: 0,
          streak: 1,
          status: "online"
        };
      } else if (!targetStudent) {
        setFriendFeedback(`No student found with 5-digit code "${query}".`);
        return;
      }

      const updated = await addPersonToStudyRoomInFirestore(activeRoom.id, targetStudent, activeRoom);
      const updatedGroups = friendGroups.map(g => g.id === activeRoom.id ? updated : g);
      persistAllFriendsData(friends, friendRequests, updatedGroups);
      setAddPersonCodeInput("");
      setIsAddPeopleOpen(false);
      setFriendFeedback(`Added ${targetStudent.displayName || targetStudent.username} to "${activeRoom.name}"!`);
    } catch (err: any) {
      setFriendFeedback(`Error adding person: ${err?.message || "Please try again."}`);
    } finally {
      setIsAddingPerson(false);
      setTimeout(() => setFriendFeedback(null), 4000);
    }
  };

  // Active selected room
  const activeRoom = useMemo(() => {
    return friendGroups.find(g => g.id === selectedGroupId) || friendGroups[0];
  }, [friendGroups, selectedGroupId]);

  // LIVE WEEKLY LEADERBOARD COMPUTATION
  const activeLeaderboard = useMemo(() => {
    if (!activeRoom) return [];

    let membersList: FriendGroupMember[] = (activeRoom.members || []).map(m => {
      const isCur = m.isCurrentUser || m.id === currentUser?.uid || m.id === "mem_currentUser";
      let memWeekMins = typeof m.focusMinutesThisWeek === "number" && !isNaN(m.focusMinutesThisWeek) ? m.focusMinutesThisWeek : 0;
      if (memWeekMins === 145) memWeekMins = 0;
      let memTotalMins = typeof m.totalFocusMinutes === "number" && !isNaN(m.totalFocusMinutes) ? m.totalFocusMinutes : memWeekMins;
      if (memTotalMins === 145) memTotalMins = 0;

      return {
        ...m,
        fiveDigitCode: isCur ? my5DigitCode : m.fiveDigitCode,
        focusMinutesThisWeek: isCur ? focusMinutesThisWeek : memWeekMins,
        totalFocusMinutes: isCur ? totalFocusMinutes : memTotalMins
      };
    });

    // Ensure current user is present
    const hasCur = membersList.some(m => m.isCurrentUser || m.id === currentUser?.uid || m.id === "mem_currentUser");
    if (!hasCur) {
      membersList.push({
        id: currentUser?.uid || "user_current",
        username: friendUsername || "@student",
        displayName: currentUser?.displayName || friendUsername?.replace("@", "") || "You",
        fiveDigitCode: my5DigitCode,
        focusMinutesThisWeek: focusMinutesThisWeek,
        totalFocusMinutes: totalFocusMinutes,
        streak: userStreak,
        isCurrentUser: true,
        status: focusModeActive ? "studying" : "online",
        role: "admin"
      });
    }

    // Sort descending by selected view (weekly minutes by default)
    if (leaderboardView === "weekly") {
      membersList.sort((a, b) => b.focusMinutesThisWeek - a.focusMinutesThisWeek);
    } else {
      membersList.sort((a, b) => (b.totalFocusMinutes || 0) - (a.totalFocusMinutes || 0));
    }

    return membersList.map((m, idx) => ({
      ...m,
      rank: idx + 1
    }));
  }, [activeRoom, focusMinutesThisWeek, totalFocusMinutes, userStreak, friendUsername, currentUser, focusModeActive, my5DigitCode, leaderboardView]);

  // Group total weekly minutes
  const groupWeeklyMinutes = useMemo(() => {
    return activeLeaderboard.reduce((acc, m) => acc + (typeof m.focusMinutesThisWeek === "number" && !isNaN(m.focusMinutesThisWeek) ? m.focusMinutesThisWeek : 0), 0);
  }, [activeLeaderboard]);

  const groupProgressPercent = useMemo(() => {
    if (!activeRoom || activeRoom.weeklyGoalMinutes <= 0) return 0;
    return Math.min(100, Math.round((groupWeeklyMinutes / activeRoom.weeklyGoalMinutes) * 100));
  }, [groupWeeklyMinutes, activeRoom]);

  // Handle save username
  const handleSaveUsername = () => {
    let clean = usernameInput.trim();
    if (!clean) return;
    if (!clean.startsWith("@")) clean = "@" + clean;
    setFriendUsername(clean);
    setIsChangingUsername(false);
    persistAllFriendsData(friends, friendRequests, friendGroups, clean, my5DigitCode);
  };

  // There is no push channel to a friend's phone, so a nudge prepares a short message
  // to send in whatever chat app you already use together.
  const handleNudgeFriend = async (displayName: string) => {
    const text = `Hi ${displayName}, time to study. Join me on Engez Nafsak. My 5-digit friend code is ${my5DigitCode}.`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Study with me on Engez Nafsak", text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setFriendFeedback(`Reminder copied. Paste it in your chat with ${displayName}.`);
    } catch (err: any) {
      if (err && err.name === "AbortError") return;
      setFriendFeedback("Could not copy the reminder. Try again.");
    }
    setTimeout(() => setFriendFeedback(null), 3500);
  };

  return (
    <div className="w-full space-y-6">
      
      {/* 1. TOP HERO: 5-DIGIT CODE & LIVE WEEKLY TIMER STATUS */}
      <PageHeader
        title="Friends"
        description="Study together, compare weekly focus time and keep each other going."
        className="pb-0"
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <section className="rounded-2xl border border-line bg-card p-5 sm:p-6" aria-labelledby="friend-code-title">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="friend-code-title" className="text-sm font-medium text-ink">
              Your friend code
            </h2>
            <span className="text-[13px] text-ink-3">Friends use it to send you a request</span>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
            <div className="flex items-center gap-2" role="img" aria-label={`Friend code ${my5DigitCode.split("").join(" ")}`}>
              {my5DigitCode.split("").map((digit, idx) => (
                <span
                  key={idx}
                  className="grid h-14 w-11 place-items-center rounded-lg border border-line-strong bg-well font-timer text-2xl text-ink"
                >
                  {digit}
                </span>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-[13px] font-medium text-on-accent transition-colors duration-150 hover:bg-accent-hover active:scale-[0.98]"
                title="Copy the 5-digit code to send to friends"
              >
                {copiedCode ? <Check size={14} /> : <Copy size={14} />}
                {copiedCode ? "Copied" : "Copy code"}
              </button>
              <button
                type="button"
                onClick={handleShareInvite}
                aria-label="Share an invite message"
                title="Share an invite message"
                className="grid size-10 place-items-center rounded-lg border border-line-strong text-ink-2 transition-colors duration-150 hover:bg-well hover:text-ink"
              >
                <Share2 size={15} />
              </button>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-line bg-card p-5 sm:p-6" aria-labelledby="friend-week-title">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="friend-week-title" className="text-sm font-medium text-ink">
              This week
            </h2>
            <span className="text-[13px] text-ink-3">
              Resets Monday, week {currentWeekId.split("-W")[1] || ""}
            </span>
          </div>

          <dl className="mt-5 grid grid-cols-3 gap-4">
            <div>
              <dt className="text-xs text-ink-3">Study time</dt>
              <dd className="mt-1 font-timer text-xl text-ink">{formatMinutes(focusMinutesThisWeek)}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">Streak</dt>
              <dd className="mt-1 font-timer text-xl text-ink">
                {userStreak} {userStreak === 1 ? "day" : "days"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">All time</dt>
              <dd className="mt-1 font-timer text-xl text-ink">{formatMinutes(totalFocusMinutes)}</dd>
            </div>
          </dl>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-[13px] text-ink-3">
            <span className="flex items-center gap-2">
              {focusModeActive ? (
                <>
                  <span className="size-1.5 rounded-full bg-accent" />
                  Counting while your timer runs
                </>
              ) : (
                "The timer and stopwatch add every minute you study."
              )}
            </span>
            {onRecordMinute && (
              <button
                type="button"
                onClick={() => {
                  onRecordMinute();
                  setFriendFeedback("Added 1 minute to your weekly study time.");
                  setTimeout(() => setFriendFeedback(null), 3000);
                }}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-line-strong px-2.5 text-[13px] text-ink-2 transition-colors duration-150 hover:bg-well hover:text-ink"
                title="Add one minute of study time by hand"
              >
                <Plus size={12} />
                Add 1 min
              </button>
            )}
          </div>
        </section>
      </div>

      {/* FEEDBACK TOAST NOTIFICATION */}
      {friendFeedback && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-line-strong bg-card px-4 py-3 text-sm text-ink"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 size={16} className="shrink-0 text-accent-text" />
            <span>{friendFeedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setFriendFeedback(null)}
            aria-label="Dismiss"
            className="grid size-7 shrink-0 place-items-center rounded-md text-ink-3 transition-colors duration-150 hover:bg-well hover:text-ink"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* 2. SEND FRIEND REQUEST (BY 5-DIGIT CODE OR @USERNAME) */}
      <div className={`p-5 sm:p-6 rounded-3xl border shadow-xs space-y-4 ${
        isLight ? "bg-card border-line" : "bg-canvas/85 border-ink/10 backdrop-blur-xl"
      }`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className={`w-9 h-9 rounded-2xl ${
              isLight ? "bg-accent-soft border-accent/30 text-accent-text" : "bg-accent/20 border-accent/40 text-accent-text"
            } border flex items-center justify-center shrink-0`}>
              <UserPlus size={18} />
            </div>
            <div>
              <h3 className={`font-extrabold text-base sm:text-lg font-sans tracking-tight ${isLight ? "text-ink" : "text-ink"}`}>
                Add a friend with a 5-digit code
              </h3>
              <p className={`text-xs font-sans mt-0.5 ${isLight ? "text-ink-3" : "text-ink-2/75"}`}>
                Enter a friend's or family member's 5-digit code or study handle.
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleAddFriend} className="flex flex-col sm:flex-row items-center gap-2.5">
          <div className="relative flex-1 w-full">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-ink-3">
              <Search size={16} />
            </div>
            <input
              type="text"
              value={addFriendInput}
              onChange={(e) => setAddFriendInput(e.target.value)}
              placeholder="For example: 58392 or @ahmed_chem"
              disabled={isSendingRequest}
              className={`w-full pl-10 pr-4 py-3 rounded-2xl border text-sm font-mono font-bold outline-none transition ${
                isLight 
                  ? "bg-well border-line text-ink focus:border-accent focus:bg-card" 
                  : "bg-well border-line text-ink focus:border-accent/50 focus:bg-raised"
              } disabled:opacity-60`}
            />
          </div>

          <button
            type="submit"
            disabled={!addFriendInput.trim() || isSendingRequest}
            className={`w-full sm:w-auto px-6 py-3 rounded-2xl text-xs sm:text-sm font-bold text-ink transition flex items-center justify-center gap-2 cursor-pointer shadow-xs active:scale-[0.98] ${
              isLight 
                ? "bg-accent hover:bg-accent-hover shadow-md shadow-sm/20" 
                : "bg-accent hover:bg-accent-hover shadow-lg shadow-sm/30"
            } disabled:opacity-50`}
          >
            {isSendingRequest ? (
              <>
                <Loader2 size={15} className="animate-spin text-ink" />
                <span>Sending</span>
              </>
            ) : (
              <>
                <UserPlus size={15} />
                <span>Send request</span>
              </>
            )}
          </button>
        </form>
      </div>

      {/* 3. INCOMING FRIEND REQUESTS (REAL CROSS-USER ACCEPTANCE) */}
      <div className={`p-5 sm:p-6 rounded-3xl border shadow-xs space-y-4 ${
        isLight ? "bg-card border-line" : "bg-canvas/85 border-ink/10 backdrop-blur-xl"
      }`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className={`w-9 h-9 rounded-2xl ${
              isLight ? "bg-accent-soft border-accent/30 text-accent-text" : "bg-accent/20 border-accent/40 text-accent-text"
            } border flex items-center justify-center shrink-0`}>
              <UserCheck size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className={`font-extrabold text-base sm:text-lg font-sans tracking-tight ${isLight ? "text-ink" : "text-ink"}`}>
                  Friend requests
                </h3>
                {pendingRequests.length > 0 ? (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-warn/15 text-warn-text dark:text-warn-text border border-warn/30">
                    {pendingRequests.length} waiting
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-ok/10 text-ok-text dark:text-ok-text border border-ok/20">
                    Up to date
                  </span>
                )}
              </div>
              <p className={`text-xs font-sans mt-0.5 ${isLight ? "text-ink-3" : "text-ink-2/75"}`}>
                Accept friend requests sent from friends or family members.
              </p>
            </div>
          </div>
        </div>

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
                  className={`p-4 rounded-2xl border transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isLight 
                      ? "bg-well border-line hover:border-accent/40" 
                      : "bg-well border-ink/10 hover:border-accent/30"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-11 h-11 rounded-2xl font-mono font-bold text-xs flex items-center justify-center shrink-0 border ${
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
                        {req.senderCode && (
                          <span className="px-2 py-0.5 rounded text-xs font-mono font-bold bg-black/5 dark:bg-ink/10">
                            Code: {req.senderCode}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 mt-1 text-xs font-sans">
                        <span className={`flex items-center gap-1 ${isLight ? "text-ink-3" : "text-ink-2/70"}`}>
                          <Clock size={11} className={isLight ? "text-accent-text" : "text-accent-text"} />
                          {req.senderFocusMinutes ?? 0}m this week
                        </span>
                        <span className={`flex items-center gap-1 ${isLight ? "text-ink-3" : "text-ink-2/70"}`}>
                          <Flame size={11} className="text-warn-text" />
                          {req.senderStreak ?? 1}d streak
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Accept and Decline Buttons */}
                  <div className="flex items-center gap-2 self-end sm:self-center shrink-0 pt-1 sm:pt-0">
                    <button
                      type="button"
                      onClick={() => handleAcceptRequest(req.id)}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-ok hover:bg-ok text-white transition flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-[0.97]"
                    >
                      <Check size={14} className="stroke-[2.5]" />
                      <span>Accept</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeclineRequest(req.id)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 cursor-pointer active:scale-[0.97] ${
                        isLight 
                          ? "border-line text-ink-3 hover:text-bad-text hover:border-bad/30 hover:bg-bad-soft" 
                          : "border-ink/10 text-ink-2/80 hover:text-bad-text hover:border-bad/40 hover:bg-bad/10"
                      }`}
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
          <div className={`p-5 rounded-2xl border text-center space-y-2 ${
            isLight ? "bg-well border-line" : "bg-well border-ink/10"
          }`}>
            <div className="flex items-center justify-center gap-2 text-xs font-sans font-medium text-ink-3 dark:text-ink-2/75">
              <Inbox size={16} />
              <span>No incoming friend requests right now.</span>
            </div>
            <p className="text-xs font-sans text-ink-3 dark:text-ink-2/60 max-w-md mx-auto">
              Give your 5-digit code <strong className="font-mono text-accent-text dark:text-accent-text">{my5DigitCode}</strong> to your friends or family. When they send a request, you will receive it here to accept.
            </p>
          </div>
        )}
      </div>

      {/* 4. STUDY ROOMS & WEEKLY LEADERBOARD ("Create a room and add people to it") */}
      <div className={`p-5 sm:p-7 rounded-3xl border shadow-xs space-y-6 ${
        isLight ? "bg-card border-line" : "bg-canvas/85 border-ink/10 backdrop-blur-xl"
      }`}>
        
        {/* ROOM TABS & ACTIONS */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-black/5 dark:border-ink/10">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
            {friendGroups.map((group) => {
              const isSelected = selectedGroupId === group.id;
              return (
                <button
                  key={group.id}
                  onClick={() => setSelectedGroupId(group.id)}
                  className={`px-4 py-2 rounded-2xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shrink-0 ${
                    isSelected
                      ? isLight
                        ? "bg-accent text-on-accent shadow-xs"
                        : "bg-accent text-on-accent shadow-xs"
                      : isLight
                        ? "bg-well border border-line text-ink-3 hover:text-ink"
                        : "bg-well border border-ink/10 text-ink-2 hover:text-ink"
                  }`}
                >
                  <Users size={13} />
                  <span>{group.name}</span>
                  <span className="px-1.5 py-0.2 rounded-full text-xs bg-black/10 dark:bg-ink/10">
                    {group.members.length}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsJoinRoomOpen(true)}
              className={`px-3 py-2 rounded-2xl text-xs font-bold border transition flex items-center gap-1.5 cursor-pointer ${
                isLight 
                  ? "border-line bg-well text-ink-3 hover:text-ink" 
                  : "border-ink/10 bg-well text-ink-2 hover:text-ink"
              }`}
            >
              <Hash size={13} />
              <span>Join with a code</span>
            </button>

            <button
              type="button"
              onClick={() => setIsCreateRoomOpen(true)}
              className={`px-4 py-2 rounded-2xl text-xs font-bold text-ink transition flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-[0.97] ${
                isLight ? "bg-accent hover:bg-accent-hover" : "bg-accent hover:bg-accent-hover"
              }`}
            >
              <Plus size={14} />
              <span>Create room</span>
            </button>
          </div>
        </div>

        {/* ACTIVE ROOM HEADER */}
        {activeRoom && (
          <div className={`p-4 sm:p-5 rounded-2xl border flex flex-col md:flex-row md:items-center justify-between gap-4 ${
            isLight ? "bg-well border-line" : "bg-well border-ink/10"
          }`}>
            <div>
              <div className="flex items-center gap-2.5">
                <h4 className={`font-black text-lg font-sans ${isLight ? "text-ink" : "text-ink"}`}>
                  {activeRoom.name}
                </h4>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-warn/15 text-warn-text dark:text-warn-text border border-warn/30">
                  {activeRoom.subject || "Study circle"}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs font-sans">
                <span className={`flex items-center gap-1 ${isLight ? "text-ink-3" : "text-ink-2/75"}`}>
                  <Users size={12} />
                  <span>{activeRoom.members.length} members</span>
                </span>
                <span className={`font-mono font-bold px-2 py-0.5 rounded-md ${
                  isLight ? "bg-card text-accent-text border border-line" : "bg-raised text-accent-text border border-ink/10"
                }`}>
                  Room code: {activeRoom.code}
                </span>
              </div>
            </div>

            {/* Room Actions: + Add People & Copy Room Code */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsAddPeopleOpen(true)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold text-ink transition flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-[0.97] ${
                  isLight ? "bg-accent hover:bg-accent-hover" : "bg-accent hover:bg-accent-hover"
                }`}
              >
                <UserPlus size={14} />
                <span>Add people</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (navigator.clipboard) {
                    navigator.clipboard.writeText(activeRoom.code);
                    setCopiedRoomCode(true);
                    setFriendFeedback(`Room code ${activeRoom.code} copied. Share it with classmates.`);
                    setTimeout(() => {
                      setCopiedRoomCode(false);
                      setFriendFeedback(null);
                    }, 4000);
                  }
                }}
                className={`p-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                  isLight 
                    ? "bg-card border-line text-ink-3 hover:text-ink" 
                    : "bg-raised border-ink/10 text-ink-2 hover:text-ink"
                }`}
                title="Copy Room 5-digit Code"
              >
                {copiedRoomCode ? <Check size={14} className="text-ok-text" /> : <Copy size={14} />}
              </button>
            </div>
          </div>
        )}

        {/* WEEKLY ROOM GOAL PROGRESS BAR */}
        {activeRoom && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-sans">
              <span className={`font-bold flex items-center gap-1.5 ${isLight ? "text-ink" : "text-ink"}`}>
                <Target size={14} className={isLight ? "text-accent-text" : "text-accent-text"} />
                <span>Weekly study goal</span>
              </span>
              <span className={`font-mono font-bold ${isLight ? "text-accent-text" : "text-accent-text"}`}>
                {formatMinutes(groupWeeklyMinutes)} / {formatMinutes(activeRoom.weeklyGoalMinutes)} ({groupProgressPercent}%)
              </span>
            </div>
            <div className="w-full h-3 rounded-full bg-black/5 dark:bg-ink/10 overflow-hidden">
              <div 
                className={`h-full transition duration-500 rounded-full ${
                  isLight ? "bg-accent" : " bg-accent"
                }`}
                style={{ width: `${groupProgressPercent}%` }}
              />
            </div>
          </div>
        )}

        {/* WEEKLY LEADERBOARD TABLE */}
        <div className="space-y-3 pt-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Trophy size={18} className="text-warn-text" />
              <h3 className={`font-extrabold text-base sm:text-lg font-sans tracking-tight ${isLight ? "text-ink" : "text-ink"}`}>
                Weekly leaderboard
              </h3>
            </div>

            <div className="flex items-center gap-2">
              {/* Leaderboard View Selector */}
              <div className={`p-0.5 rounded-xl border flex items-center text-xs font-mono font-bold ${
                isLight ? "bg-well border-line" : "bg-well border-ink/10"
              }`}>
                <button
                  type="button"
                  onClick={() => setLeaderboardView("weekly")}
                  className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                    leaderboardView === "weekly"
                      ? isLight ? "bg-accent text-on-accent" : "bg-accent text-on-accent"
                      : isLight ? "text-ink-3" : "text-ink-2/70"
                  }`}
                >
                  This week
                </button>
                <button
                  type="button"
                  onClick={() => setLeaderboardView("alltime")}
                  className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                    leaderboardView === "alltime"
                      ? isLight ? "bg-accent text-on-accent" : "bg-accent text-on-accent"
                      : isLight ? "text-ink-3" : "text-ink-2/70"
                  }`}
                >
                  All-Time
                </button>
              </div>

              <span className={`px-2.5 py-1 rounded-full text-xs font-mono font-bold ${
                isLight ? "bg-accent-soft text-accent-text border-accent/30" : "bg-accent/15 text-accent-text border-accent/35"
              } border`}>
                Resets Monday at 00:00 UTC
              </span>
            </div>
          </div>

          <div className="space-y-2">
            {activeLeaderboard.map((member) => {
              const isCurrentUser = member.isCurrentUser || member.id === currentUser?.uid;
              const isRank1 = member.rank === 1;
              const isRank2 = member.rank === 2;
              const isRank3 = member.rank === 3;

              const initials = (member.displayName || member.username || "M")
                .replace("@", "")
                .split(" ")
                .map((n) => n[0])
                .join("")
                .slice(0, 2)
                .toUpperCase();

              const displayedMinutes = leaderboardView === "weekly"
                ? (typeof member.focusMinutesThisWeek === "number" && !isNaN(member.focusMinutesThisWeek) ? member.focusMinutesThisWeek : 0)
                : (typeof member.totalFocusMinutes === "number" && !isNaN(member.totalFocusMinutes) ? member.totalFocusMinutes : 0);

              return (
                <div
                  key={member.id}
                  className={`p-3.5 sm:p-4 rounded-2xl border transition flex items-center justify-between gap-3 ${
                    isCurrentUser
                      ? isLight
                        ? "bg-accent-soft/70 border-accent shadow-sm ring-1 ring-accent/30"
                        : "bg-accent/15 border-accent/50 shadow-sm ring-1 ring-accent/50"
                      : isLight
                        ? "bg-well border-line hover:bg-card"
                        : "bg-well border-ink/5 hover:border-ink/10"
                  }`}
                >
                  {/* Left: Rank & Member Profile */}
                  <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                    {/* Rank Badge */}
                    <div className="w-8 flex items-center justify-center shrink-0">
                      {isRank1 ? (
                        <div className="w-8 h-8 rounded-xl bg-warn text-warn-text font-black text-xs flex items-center justify-center shadow-md shadow-black/10">
                          <Crown size={15} />
                        </div>
                      ) : isRank2 ? (
                        <div className="w-8 h-8 rounded-xl bg-raised text-ink font-black text-xs flex items-center justify-center shadow-xs">
                          <Medal size={15} />
                        </div>
                      ) : isRank3 ? (
                        <div className="w-8 h-8 rounded-xl bg-warn/80 text-warn-text font-black text-xs flex items-center justify-center shadow-xs">
                          <Medal size={15} />
                        </div>
                      ) : (
                        <span className={`font-mono font-bold text-sm ${isLight ? "text-ink-3" : "text-ink-3"}`}>
                          #{member.rank}
                        </span>
                      )}
                    </div>

                    {/* Member Avatar */}
                    <div className={`w-10 h-10 rounded-2xl font-mono font-bold text-xs flex items-center justify-center shrink-0 border relative ${
                      isCurrentUser
                        ? isLight
                          ? "bg-accent text-on-accent border-accent"
                          : "bg-accent text-on-accent border-accent/50"
                        : isLight
                          ? "bg-card border-line text-ink-3"
                          : "bg-raised border-ink/10 text-ink-2"
                    }`}>
                      {initials}
                      {member.status === "studying" && (
                        <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-ok border-2 border-line dark:border-line animate-pulse" title="Studying now" />
                      )}
                    </div>

                    {/* Member Details */}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={`font-bold text-sm truncate ${isLight ? "text-ink" : "text-ink"}`}>
                          {member.displayName}
                        </span>
                        {isCurrentUser && (
                          <span className={`px-2 py-0.2 rounded-full text-xs font-bold ${
                            isLight ? "bg-accent text-on-accent" : "bg-accent text-on-accent"
                          }`}>
                            YOU
                          </span>
                        )}
                        {member.role === "admin" && (
                          <span className="px-1.5 py-0.2 rounded text-xs font-mono font-bold bg-warn/15 text-warn-text dark:text-warn-text border border-warn/30">
                            Admin
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2.5 mt-0.5">
                        <span className={`font-mono text-xs ${isLight ? "text-accent-text" : "text-accent-text"}`}>
                          {member.username}
                        </span>
                        {member.fiveDigitCode && (
                          <span className="text-xs font-mono text-ink-3">
                            #{member.fiveDigitCode}
                          </span>
                        )}
                        <span className={`text-xs flex items-center gap-1 ${isLight ? "text-ink-3" : "text-ink-3"}`}>
                          <Flame size={11} className="text-warn-text" />
                          {member.streak}d streak
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right: Actual Focus Minutes Reading */}
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <div className="flex items-baseline justify-end gap-1">
                        <span className={`font-mono font-black text-base sm:text-lg ${
                          isCurrentUser
                            ? isLight ? "text-accent-text" : "text-accent-text"
                            : isLight ? "text-ink" : "text-ink"
                        }`}>
                          {formatMinutes(displayedMinutes)}
                        </span>
                      </div>
                      <span className={`text-xs font-mono block ${isLight ? "text-ink-3" : "text-ink-3"}`}>
                        {displayedMinutes} mins {leaderboardView === "weekly" ? "this week" : "total"}
                      </span>
                    </div>

                    {!isCurrentUser && (
                      <button
                        type="button"
                        onClick={() => handleNudgeFriend(member.displayName)}
                        className={`p-2 rounded-xl border text-xs transition cursor-pointer ${
                          isLight 
                            ? "bg-card border-line text-ink-3 hover:text-accent-text" 
                            : "bg-raised border-ink/10 text-ink-2 hover:text-ink"
                        }`}
                        title="Copy a study reminder to send them" aria-label="Copy a study reminder to send them"
                      >
                        <Bell size={13} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* If alone in the room, show friendly helper */}
          {activeLeaderboard.length <= 1 ? (
            <div className={`p-4 rounded-2xl border text-center space-y-2.5 mt-3 ${
              isLight ? "bg-well border-line" : "bg-well border-ink/10"
            }`}>
              <div className="flex items-center justify-center gap-2 text-xs font-bold text-ink-3 dark:text-ink-2">
                <Users size={15} />
                <span>You are currently the only member in this room</span>
              </div>
              <p className="text-xs font-sans text-ink-3 dark:text-ink-2/70 max-w-md mx-auto">
                Choose <strong>Add people</strong> above to add friends directly, or share the room code <strong className="font-mono text-accent-text dark:text-accent-text">{activeRoom?.code}</strong>.
              </p>
            </div>
          ) : (
            <div className={`p-3.5 rounded-2xl border flex items-center gap-3 mt-4 ${
              isLight ? "bg-accent-soft border-accent/30" : "bg-well border-accent/30"
            }`}>
              <Coffee size={18} className={isLight ? "text-accent-text" : "text-accent-text"} />
              <span className={`text-xs font-sans ${isLight ? "text-ink-3" : "text-ink-2/85"}`}>
                <strong>Weekly challenge:</strong> The leaderboard resets every Monday at 00:00 UTC. Whoever logs the most minutes by Sunday midnight takes the top spot.
              </span>
            </div>
          )}
        </div>
      </div>

      {/* 5. MY FRIENDS LIST SECTION */}
      <div className={`p-5 sm:p-6 rounded-3xl border shadow-xs space-y-4 ${
        isLight ? "bg-card border-line" : "bg-canvas/85 border-ink/10 backdrop-blur-xl"
      }`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className={`w-9 h-9 rounded-2xl ${
              isLight ? "bg-accent-soft border-accent/30 text-accent-text" : "bg-accent/20 border-accent/40 text-accent-text"
            } border flex items-center justify-center shrink-0`}>
              <Users size={18} />
            </div>
            <div>
              <h3 className={`font-extrabold text-base sm:text-lg font-sans tracking-tight ${isLight ? "text-ink" : "text-ink"}`}>
                Study friends ({friends.length})
              </h3>
              <p className={`text-xs font-sans mt-0.5 ${isLight ? "text-ink-3" : "text-ink-2/75"}`}>
                Connected friends and family members on Engez Nafsak.
              </p>
            </div>
          </div>
        </div>

        {friends.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {friends.map((f) => {
              const initials = (f.displayName || f.username || "F")
                .replace("@", "")
                .split(" ")
                .map((n) => n[0])
                .join("")
                .slice(0, 2)
                .toUpperCase();

              return (
                <div
                  key={f.id}
                  className={`p-3.5 rounded-2xl border transition flex items-center justify-between gap-3 ${
                    isLight ? "bg-well border-line" : "bg-well border-ink/10"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-10 h-10 rounded-2xl font-mono font-bold text-xs flex items-center justify-center shrink-0 border ${
                      isLight ? "bg-card border-line text-ink-3" : "bg-raised border-ink/10 text-ink-2"
                    }`}>
                      {initials}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className={`font-bold text-sm truncate ${isLight ? "text-ink" : "text-ink"}`}>
                          {f.displayName}
                        </span>
                        {f.fiveDigitCode && (
                          <span className="text-xs font-mono text-ink-3">
                            #{f.fiveDigitCode}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5 text-xs font-mono">
                        <span className={isLight ? "text-accent-text" : "text-accent-text"}>
                          {f.username}
                        </span>
                        <span className="text-ink-3 text-xs">·</span>
                        <span className="text-xs font-sans flex items-center gap-1 text-ink-3">
                          <Flame size={10} className="text-warn-text" />
                          {f.streak}d
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {activeRoom && !activeRoom.members.some(m => m.id === f.id || m.username.toLowerCase() === f.username.toLowerCase()) && (
                      <button
                        type="button"
                        onClick={() => handleAddFriendToRoom(f)}
                        className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                          isLight ? "bg-accent-soft text-accent-text hover:bg-accent-soft" : "bg-accent/20 text-accent-text hover:bg-accent-hover/30"
                        }`}
                        title="Add friend to current study room"
                      >
                        <Plus size={12} />
                        <span>Add to Room</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleNudgeFriend(f.displayName)}
                      className={`p-2 rounded-xl border text-xs transition cursor-pointer ${
                        isLight 
                          ? "bg-card border-line text-ink-3 hover:text-accent-text" 
                          : "bg-raised border-ink/10 text-ink-2 hover:text-ink"
                      }`}
                      title="Copy a study reminder to send them" aria-label="Copy a study reminder to send them"
                    >
                      <Bell size={13} />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRemoveFriend(f.id)}
                      className={`p-2 rounded-xl border text-xs transition cursor-pointer ${
                        isLight 
                          ? "bg-card border-line text-ink-3 hover:text-bad-text hover:border-bad/30 hover:bg-bad-soft" 
                          : "bg-raised border-ink/10 text-ink-2/70 hover:text-bad-text hover:border-bad/30 hover:bg-bad/10"
                      }`}
                      title="Remove from friends"
                    >
                      <X size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className={`p-4 rounded-2xl border text-center space-y-1.5 ${
            isLight ? "bg-well border-line" : "bg-well border-ink/10"
          }`}>
            <p className={`text-xs font-sans ${isLight ? "text-ink-3" : "text-ink-2/75"}`}>
              No friends added yet. Send your 5-digit code <strong className="font-mono text-accent-text dark:text-accent-text">{my5DigitCode}</strong> to family and classmates.
            </p>
          </div>
        )}
      </div>

      {/* CREATE ROOM MODAL */}
      {isCreateRoomOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className={`w-full max-w-md p-6 rounded-3xl border shadow-2xl space-y-4 animate-in zoom-in-95 duration-200 ${
            isLight ? "bg-card border-line" : "bg-card border-line text-ink"
          }`}>
            <div className="flex items-center justify-between">
              <div>
                <h3 className={`font-extrabold text-lg ${isLight ? "text-ink" : "text-ink"}`}>
                  Create a study room
                </h3>
                <p className="text-xs text-ink-3">
                  A collaborative room with its own 5-digit room code and weekly leaderboard.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateRoomOpen(false)}
                className="p-1 rounded-lg text-ink-3 hover:text-ink cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCreateRoom} className="space-y-4">
              <div>
                <label className={`text-xs font-mono font-bold uppercase tracking-wider block mb-1 ${
                  isLight ? "text-ink-3" : "text-ink-3"
                }`}>
                  Room name
                </label>
                <input
                  type="text"
                  required
                  value={newRoomName}
                  onChange={(e) => setNewRoomName(e.target.value)}
                  placeholder="For example: Cambridge Math Squad"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium outline-none ${
                    isLight ? "bg-well border-line text-ink" : "bg-card border-line text-ink"
                  }`}
                />
              </div>

              <div>
                <label className={`text-xs font-mono font-bold uppercase tracking-wider block mb-1 ${
                  isLight ? "text-ink-3" : "text-ink-3"
                }`}>
                  Subject / Category
                </label>
                <input
                  type="text"
                  value={newRoomSubject}
                  onChange={(e) => setNewRoomSubject(e.target.value)}
                  placeholder="e.g. Mathematics, IGCSE Prep, General Focus"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium outline-none ${
                    isLight ? "bg-well border-line text-ink" : "bg-card border-line text-ink"
                  }`}
                />
              </div>

              <div>
                <label className={`text-xs font-mono font-bold uppercase tracking-wider block mb-1 ${
                  isLight ? "text-ink-3" : "text-ink-3"
                }`}>
                  Weekly Study Target (Hours)
                </label>
                <input
                  type="number"
                  min="1"
                  max="120"
                  value={newRoomGoalHours}
                  onChange={(e) => setNewRoomGoalHours(e.target.value)}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium outline-none ${
                    isLight ? "bg-well border-line text-ink" : "bg-card border-line text-ink"
                  }`}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateRoomOpen(false)}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold border border-black/10 dark:border-ink/10 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`px-5 py-2.5 rounded-xl text-xs font-bold text-ink transition cursor-pointer ${
                    isLight ? "bg-accent hover:bg-accent-hover" : "bg-accent hover:bg-accent-hover"
                  }`}
                >
                  Create a study room
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* JOIN ROOM MODAL */}
      {isJoinRoomOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className={`w-full max-w-md p-6 rounded-3xl border shadow-2xl space-y-4 animate-in zoom-in-95 duration-200 ${
            isLight ? "bg-card border-line" : "bg-card border-line text-ink"
          }`}>
            <div className="flex items-center justify-between">
              <h3 className={`font-extrabold text-lg ${isLight ? "text-ink" : "text-ink"}`}>
                Join a room with a 5-digit code
              </h3>
              <button
                type="button"
                onClick={() => setIsJoinRoomOpen(false)}
                className="p-1 rounded-lg text-ink-3 hover:text-ink cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleJoinRoom} className="space-y-4">
              <div>
                <label className={`text-xs font-mono font-bold uppercase tracking-wider block mb-1 ${
                  isLight ? "text-ink-3" : "text-ink-3"
                }`}>
                  Room code
                </label>
                <input
                  type="text"
                  required
                  value={joinRoomCodeInput}
                  onChange={(e) => setJoinRoomCodeInput(e.target.value)}
                  placeholder="e.g. 38104"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-mono font-bold uppercase outline-none ${
                    isLight ? "bg-well border-line text-ink" : "bg-card border-line text-ink"
                  }`}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsJoinRoomOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold border border-black/10 dark:border-ink/10 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!joinRoomCodeInput.trim()}
                  className={`px-5 py-2 rounded-xl text-xs font-bold text-ink transition cursor-pointer disabled:opacity-50 ${
                    isLight ? "bg-accent hover:bg-accent-hover" : "bg-accent hover:bg-accent-hover"
                  }`}
                >
                  Join room
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD PEOPLE TO ROOM MODAL */}
      {isAddPeopleOpen && activeRoom && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className={`w-full max-w-lg p-6 rounded-3xl border shadow-2xl space-y-5 animate-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto ${
            isLight ? "bg-card border-line" : "bg-card border-line text-ink"
          }`}>
            <div className="flex items-center justify-between">
              <div>
                <h3 className={`font-extrabold text-lg ${isLight ? "text-ink" : "text-ink"}`}>
                  Add People to "{activeRoom.name}"
                </h3>
                <p className="text-xs text-ink-3">
                  Room 5-Digit Code: <strong className="font-mono text-accent-text">{activeRoom.code}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddPeopleOpen(false)}
                className="p-1 rounded-lg text-ink-3 hover:text-ink cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Option A: Add from Friends list */}
            <div className="space-y-2">
              <label className="text-xs font-mono font-bold uppercase tracking-wider block text-ink-3">
                1. Add from Your Friends List
              </label>

              {friends.length > 0 ? (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {friends.map((f) => {
                    const alreadyInRoom = activeRoom.members.some(m => m.id === f.id || m.username.toLowerCase() === f.username.toLowerCase());
                    return (
                      <div
                        key={f.id}
                        className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                          isLight ? "bg-well border-line" : "bg-well border-ink/10"
                        }`}
                      >
                        <div>
                          <span className="font-bold text-sm block">{f.displayName}</span>
                          <span className="font-mono text-xs text-ink-3">{f.username}</span>
                        </div>

                        {alreadyInRoom ? (
                          <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-ok/15 text-ok-text flex items-center gap-1">
                            <Check size={12} />
                            <span>In room</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleAddFriendToRoom(f)}
                            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-ok hover:bg-ok text-white flex items-center gap-1 cursor-pointer"
                          >
                            <Plus size={12} />
                            <span>Add</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-ink-3 p-3 rounded-xl bg-black/5 dark:bg-ink/5">
                  You haven't added friends yet. You can add them below with their 5-digit code or share the room code.
                </p>
              )}
            </div>

            {/* Option B: Add by 5-Digit Code */}
            <form onSubmit={handleAddPersonByCodeToRoom} className="space-y-2">
              <label className="text-xs font-mono font-bold uppercase tracking-wider block text-ink-3">
                2. Or Add by 5-Digit Code / Username
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={addPersonCodeInput}
                  onChange={(e) => setAddPersonCodeInput(e.target.value)}
                  placeholder="e.g. 58392 or @scholar"
                  className={`flex-1 px-3.5 py-2 rounded-xl border text-sm font-mono font-bold outline-none ${
                    isLight ? "bg-well border-line text-ink" : "bg-card border-line text-ink"
                  }`}
                />
                <button
                  type="submit"
                  disabled={!addPersonCodeInput.trim() || isAddingPerson}
                  className={`px-4 py-2 rounded-xl text-xs font-bold text-ink transition cursor-pointer disabled:opacity-50 ${
                    isLight ? "bg-accent hover:bg-accent-hover" : "bg-accent hover:bg-accent-hover"
                  }`}
                >
                  {isAddingPerson ? "Adding..." : "Add to Room"}
                </button>
              </div>
            </form>

            {/* Option C: Share Room Code */}
            <div className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
              isLight ? "bg-accent-soft border-accent/30" : "bg-raised border-accent/30"
            }`}>
              <div>
                <span className="text-xs font-bold block">Room 5-Digit Code:</span>
                <span className="text-xl font-mono font-black text-accent-text tracking-widest">{activeRoom.code}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (navigator.clipboard) {
                    navigator.clipboard.writeText(activeRoom.code);
                    setCopiedRoomCode(true);
                    setFriendFeedback(`Room code ${activeRoom.code} copied.`);
                    setTimeout(() => setCopiedRoomCode(false), 3000);
                  }
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-bold bg-accent text-on-accent flex items-center gap-1.5 cursor-pointer"
              >
                {copiedRoomCode ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedRoomCode ? "Copied" : "Copy code"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
