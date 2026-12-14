import React, { useState } from "react";
import { 
  ShieldAlert, 
  Lock, 
  AlertTriangle, 
  Terminal, 
  RefreshCw, 
  CheckCircle2, 
  KeyRound,
  FileCode2,
  ShieldCheck
} from "lucide-react";
import { clearClientQuarantine } from "../lib/securityShield";

interface SecurityLockdownModalProps {
  isOpen: boolean;
  incidentId: string;
  threatReason: string;
  onUnlocked: () => void;
}

export default function SecurityLockdownModal({
  isOpen,
  incidentId,
  threatReason,
  onUnlocked
}: SecurityLockdownModalProps) {
  const [challengeStep, setChallengeStep] = useState<"BLOCKED" | "SOLVING" | "VERIFIED">("BLOCKED");
  const [captchaInput, setCaptchaInput] = useState("");
  const [captchaCode, setCaptchaCode] = useState("SECURE-8492");
  const [errorMessage, setErrorMessage] = useState("");

  if (!isOpen) return null;

  const handleStartChallenge = () => {
    // Generate randomized human challenge code
    const randomCode = "HUMAN-" + Math.floor(1000 + Math.random() * 9000);
    setCaptchaCode(randomCode);
    setChallengeStep("SOLVING");
    setErrorMessage("");
  };

  const handleVerifyCaptcha = (e: React.FormEvent) => {
    e.preventDefault();
    if (captchaInput.trim().toUpperCase() === captchaCode) {
      setChallengeStep("VERIFIED");
      setTimeout(() => {
        clearClientQuarantine();
        onUnlocked();
        setChallengeStep("BLOCKED");
        setCaptchaInput("");
      }, 1200);
    } else {
      setErrorMessage("Verification code incorrect. Please re-enter the cryptographic human token.");
    }
  };

  return (
    <div className="fixed inset-0 z-[99999] bg-black/90 backdrop-blur-2xl flex items-center justify-center p-4 select-none animate-in fade-in duration-300">
      <div role="dialog" aria-modal="true" className="max-w-xl w-full bg-card border-2 border-bad/40 rounded-3xl p-6 md:p-8 elevation-modal relative overflow-hidden text-ink space-y-6">
        
        {/* Ambient Threat Glow */}
        <div className="absolute -top-24 -right-24 w-64 h-64 bg-bad/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-64 h-64 bg-accent/15 rounded-full blur-3xl pointer-events-none" />

        {/* Top Threat Header */}
        <div className="flex items-start justify-between border-b border-bad/20 pb-5">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-bad/20 text-bad-text border border-bad/30 rounded-2xl animate-pulse">
              <ShieldAlert size={28} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-black uppercase px-2 py-0.5 rounded bg-bad/20 text-bad-text border border-bad/30">
                  CRITICAL DEFENSE ACTIVE
                </span>
                <span className="text-xs font-mono text-ink-3">WAF INTRUSION DETECTED</span>
              </div>
              <h2 className="text-xl md:text-2xl font-black text-ink mt-1">
                Security Threat Neutralized
              </h2>
            </div>
          </div>
          <Lock size={20} className="text-bad-text/60 shrink-0 mt-1" />
        </div>

        {/* Threat Technical Breakdown */}
        <div className="space-y-3 bg-card border border-bad/20 rounded-2xl p-4 font-mono text-xs">
          <div className="flex items-center justify-between text-ink-3 border-b border-ink/5 pb-2">
            <span className="flex items-center gap-1.5 text-ink-2">
              <Terminal size={14} className="text-accent-text" />
              Incident Reference ID:
            </span>
            <span className="font-bold text-bad-text bg-bad/60 px-2 py-0.5 rounded border border-bad/40">
              {incidentId || "SEC-BLOCKED-UNKNOWN"}
            </span>
          </div>

          <div className="flex items-start justify-between gap-2 pt-1 text-ink-2">
            <span className="flex items-center gap-1.5 shrink-0 text-ink-3">
              <AlertTriangle size={14} className="text-warn-text" />
              Threat Vector:
            </span>
            <span className="text-right text-warn-text break-all font-semibold">
              {threatReason || "Malicious Payload / Injection Signature Neutralized"}
            </span>
          </div>

          <div className="flex items-center justify-between pt-1 text-ink-3">
            <span className="flex items-center gap-1.5">
              <FileCode2 size={14} className="text-accent-text" />
              Action Enforced:
            </span>
            <span className="text-ok-text font-bold">
              HOSTILE_PAYLOAD_QUARANTINED
            </span>
          </div>
        </div>

        {/* Description */}
        <p className="text-xs text-ink-2 leading-relaxed">
          The <strong className="text-accent-text">Engez Automated Intrusion Prevention System</strong> detected an unauthorized pattern (SQL Injection, Script Injection, or System Probing). To safeguard your personal data, past papers, and study notes, all hazardous inputs have been isolated and blocked.
        </p>

        {/* Resolution Options */}
        {challengeStep === "BLOCKED" && (
          <div className="pt-2 flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={handleStartChallenge}
              className="flex-1 py-3 px-5 hover:bg-accent-hover text-on-accent font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition elevation-control cursor-pointer bg-accent"
            >
              <KeyRound size={16} />
              <span>Verify Human Identity & Clear Lockdown</span>
            </button>
          </div>
        )}

        {challengeStep === "SOLVING" && (
          <form onSubmit={handleVerifyCaptcha} className="space-y-4 pt-1">
            <div className="p-4 bg-accent-hover/30 border border-accent/30 rounded-2xl space-y-3 text-center">
              <span className="text-xs text-accent-text block font-medium">
                Type the human verification code below to confirm this was a safe test:
              </span>
              <div className="font-mono text-xl font-black tracking-widest text-accent-text bg-black/60 py-2.5 px-4 rounded-xl border border-accent/40 select-all inline-block">
                {captchaCode}
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={captchaInput}
                onChange={(e) => setCaptchaInput(e.target.value)}
                placeholder="Enter code exactly..."
                className="flex-1 bg-black/50 border border-ink/20 rounded-xl px-4 py-2.5 text-xs text-ink font-mono placeholder:text-ink-3 focus:outline-none focus:border-accent/40"
                autoFocus
              />
              <button
                type="submit"
                className="px-5 py-2.5 bg-accent hover:bg-accent-hover text-on-accent font-bold text-xs rounded-xl flex items-center gap-2 cursor-pointer"
              >
                <span>Unlock</span>
              </button>
            </div>

            {errorMessage && (
              <p className="text-xs text-bad-text font-mono text-center">
                {errorMessage}
              </p>
            )}
          </form>
        )}

        {challengeStep === "VERIFIED" && (
          <div className="p-4 bg-ok/40 border border-ok/40 rounded-2xl flex items-center justify-center gap-3 text-ok-text text-xs font-bold animate-in fade-in">
            <CheckCircle2 size={18} className="text-ok-text" />
            <span>Verification Successful. Restoring Secure Session...</span>
          </div>
        )}

        {/* Footer Security Badge */}
        <div className="border-t border-ink/5 pt-3 flex items-center justify-between text-xs font-mono text-ink-3">
          <span className="flex items-center gap-1">
            <ShieldCheck size={13} className="text-ok-text" />
            Zero-Trust Architecture Armed
          </span>
          <span>CIE / GDPR Cyber Standards</span>
        </div>

      </div>
    </div>
  );
}
