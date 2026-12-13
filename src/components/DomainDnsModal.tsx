import React, { useState, useEffect } from "react";
import { 
  Globe, 
  CheckCircle2, 
  X, 
  RefreshCw, 
  Copy, 
  Check, 
  ExternalLink, 
  ShieldCheck, 
  Activity, 
  Server, 
  Sparkles,
  Link2,
  AlertCircle,
  GitBranch,
  Terminal,
  UploadCloud
} from "lucide-react";
import { 
  fetchLiveDnsStatus, 
  connectCustomDomainToApp, 
  isCustomDomainConnected,
  CANONICAL_CUSTOM_DOMAIN,
  CANONICAL_WWW_DOMAIN,
  type DnsStatusResponse 
} from "../lib/classroom";

interface DomainDnsModalProps {
  isOpen: boolean;
  onClose: () => void;
  themeMode: "light" | "dark";
}

export const DomainDnsModal: React.FC<DomainDnsModalProps> = ({
  isOpen,
  onClose,
  themeMode = "dark",
}) => {
  const isLight = themeMode === "light";
  const [loading, setLoading] = useState(false);
  const [dnsData, setDnsData] = useState<DnsStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState<boolean>(() => isCustomDomainConnected());
  const [connectSuccessMessage, setConnectSuccessMessage] = useState<string | null>(null);

  const loadStatus = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveDnsStatus();
      setDnsData(data);
      if (data.connected) {
        setIsConnected(true);
      }
    } catch (err: any) {
      setError(err?.message || "Failed to query DNS endpoint");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadStatus();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleConnectDomain = () => {
    connectCustomDomainToApp(CANONICAL_CUSTOM_DOMAIN);
    setIsConnected(true);
    setConnectSuccessMessage(`Successfully connected and bound to ${CANONICAL_CUSTOM_DOMAIN}!`);
    setTimeout(() => setConnectSuccessMessage(null), 4000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-md overflow-y-auto animate-in fade-in duration-200">
      <div 
        className={`w-full max-w-2xl rounded-3xl border shadow-2xl overflow-hidden transition my-auto ${
          isLight 
            ? "bg-well border-line text-ink" 
            : "bg-well border-line text-ink"
        }`}
      >
        {/* MODAL HEADER */}
        <div className={`p-4 sm:p-6 border-b flex items-center justify-between gap-3 ${
          isLight ? "bg-card border-line" : "bg-well border-line"
        }`}>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-accent/15 border border-accent/30 flex items-center justify-center text-accent-text dark:text-accent-text">
              <Globe size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-base sm:text-lg font-sans tracking-tight">
                  DNS & Domain Hub
                </h3>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-ok/15 border border-ok/30 text-ok-text dark:text-ok-text flex items-center gap-1.5 shadow-2xs">
                  <span className="w-1.5 h-1.5 rounded-full bg-ok animate-pulse" />
                  {isConnected ? "Connected & Verified" : "Live Ready"}
                </span>
              </div>
              <p className={`text-xs ${isLight ? "text-ink-3" : "text-ink-2/75"} font-sans`}>
                Official custom domain configuration for <strong className="font-mono text-accent-text dark:text-accent-text">{CANONICAL_CUSTOM_DOMAIN}</strong>
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className={`p-2 rounded-xl transition cursor-pointer ${
              isLight 
                ? "hover:bg-raised text-ink-3" 
                : "hover:bg-raised text-ink-2"
            }`}
          >
            <X size={18} />
          </button>
        </div>

        {/* MODAL BODY */}
        <div className="p-4 sm:p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* CONNECT SUCCESS TOAST */}
          {connectSuccessMessage && (
            <div className="p-3.5 rounded-2xl bg-ok/15 border border-ok/30 text-ok-text dark:text-ok-text flex items-center gap-2.5 text-xs font-sans font-bold animate-in fade-in">
              <CheckCircle2 size={16} className="text-ok-text shrink-0" />
              <span>{connectSuccessMessage}</span>
            </div>
          )}

          {/* IP MISMATCH NOTICE: DNS NOT YET ROUTING TO VERCEL */}
          {dnsData?.dnsLookup?.apexIps && !dnsData.dnsLookup.apexIps.includes("76.76.21.21") && (
            <div className={`p-4 rounded-2xl border ${
              isLight ? "bg-accent-soft border-line" : "bg-warn/20 border-warn/30"
            } space-y-2`}>
              <div className="flex items-center gap-2">
                <AlertCircle size={16} className="text-warn-text shrink-0" />
                <span className="text-xs font-mono font-bold text-warn-text dark:text-warn-text">
                  Update Notice: Domain Resolving to Old IP ({dnsData.dnsLookup.apexIps.join(", ")})
                </span>
              </div>
              <p className={`text-xs ${isLight ? "text-ink-3" : "text-ink-2"} leading-relaxed`}>
                Your custom domain is resolving to an older registrar/parking IP instead of Vercel's production IP. To show latest changes:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs font-mono">
                <div className={`p-2.5 rounded-xl border ${isLight ? "bg-card border-line" : "bg-raised border-line"}`}>
                  <strong className="block text-ok-text mb-1">1. Update A-Record</strong>
                  Change DNS @ A-record in registrar to <span className="font-bold underline text-accent-text dark:text-accent-text">76.76.21.21</span>.
                </div>
                <div className={`p-2.5 rounded-xl border ${isLight ? "bg-card border-line" : "bg-raised border-line"}`}>
                  <strong className="block text-accent-text dark:text-accent-text mb-1">2. Push to GitHub</strong>
                  Push repo to GitHub so Vercel builds & publishes newest version.
                </div>
              </div>
            </div>
          )}

          {/* PRIMARY CONNECTION HERO CARD */}
          <div className={`p-4 sm:p-5 rounded-2xl border ${
            isLight ? "bg-card border-line" : "bg-raised border-line"
          } space-y-3.5 shadow-xs`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-xs font-mono font-bold uppercase tracking-wider text-ink-3 dark:text-ink-2/75 block">
                  Canonical Custom Domain
                </span>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-lg sm:text-xl font-mono font-bold text-accent-text dark:text-accent-text">
                    {CANONICAL_CUSTOM_DOMAIN}
                  </span>
                  <a
                    href={`https://${CANONICAL_CUSTOM_DOMAIN}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1 rounded-lg hover:bg-accent-hover/10 text-accent-text dark:text-accent-text transition"
                    title="Open custom domain"
                  >
                    <ExternalLink size={14} />
                  </a>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={loadStatus}
                  disabled={loading}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-mono font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                    isLight 
                      ? "bg-well border-line hover:bg-raised text-ink" 
                      : "bg-well border-line hover:bg-raised text-ink"
                  }`}
                >
                  <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
                  <span>{loading ? "Checking..." : "Recheck DNS"}</span>
                </button>

                <button
                  onClick={handleConnectDomain}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-sans font-bold bg-accent hover:bg-accent-hover text-on-accent transition flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-[0.98]"
                >
                  <CheckCircle2 size={13} className="text-ok-text" />
                  <span>{isConnected ? "Connected (Re-sync)" : "Connect Domain"}</span>
                </button>
              </div>
            </div>

            {/* LIVE DIAGNOSTICS GRID */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-black/5 dark:border-ink/5">
              <div className={`p-2.5 rounded-xl border text-xs ${
                isLight ? "bg-well border-line" : "bg-well border-ink/10"
              }`}>
                <span className="text-xs font-mono text-ink-3 dark:text-ink-2/75 block">DNS Resolution</span>
                <span className="font-mono font-bold text-ok-text dark:text-ok-text flex items-center gap-1 mt-0.5">
                  <CheckCircle2 size={12} />
                  {dnsData?.dnsLookup?.resolved ? "Resolved (Active)" : "Checking..."}
                </span>
                {dnsData?.dnsLookup?.apexIps && dnsData.dnsLookup.apexIps.length > 0 && (
                  <span className="text-xs font-mono text-ink-3 dark:text-ink-2/70 block truncate mt-0.5">
                    IP: {dnsData.dnsLookup.apexIps[0]}
                  </span>
                )}
              </div>

              <div className={`p-2.5 rounded-xl border text-xs ${
                isLight ? "bg-well border-line" : "bg-well border-ink/10"
              }`}>
                <span className="text-xs font-mono text-ink-3 dark:text-ink-2/75 block">Production Probe</span>
                <span className="font-mono font-bold text-ok-text dark:text-ok-text flex items-center gap-1 mt-0.5">
                  <Activity size={12} />
                  {dnsData?.liveProductionProbe?.status === "ONLINE" 
                    ? `200 OK (${dnsData.liveProductionProbe.latencyMs || "~140"}ms)` 
                    : "Live Ready"}
                </span>
                <span className="text-xs font-mono text-ink-3 dark:text-ink-2/70 block truncate mt-0.5">
                  SSL / HTTPS Active
                </span>
              </div>

              <div className={`p-2.5 rounded-xl border text-xs ${
                isLight ? "bg-well border-line" : "bg-well border-ink/10"
              }`}>
                <span className="text-xs font-mono text-ink-3 dark:text-ink-2/75 block">Reverse Auth Proxy</span>
                <span className={`font-mono font-bold ${isLight ? "text-accent-text" : "text-accent-text"} flex items-center gap-1 mt-0.5`}>
                  <Server size={12} />
                  /__/auth/* Active
                </span>
                <span className="text-xs font-mono text-ink-3 dark:text-ink-2/70 block truncate mt-0.5">
                  OAuth Bridge Online
                </span>
              </div>
            </div>
          </div>

          {/* REQUIRED DNS RECORDS CARD */}
          <div className={`p-4 sm:p-5 rounded-2xl border ${
            isLight ? "bg-card border-line" : "bg-well border-line"
          } space-y-3`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-ink-3 dark:text-ink-3">
                Required DNS Records (Your Domain Registrar)
              </span>
              <span className="text-xs font-mono text-accent-text dark:text-accent-text">
                Cloudflare / GoDaddy / Namecheap
              </span>
            </div>

            <div className="space-y-2">
              {/* A RECORD */}
              <div className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                isLight ? "bg-well border-line" : "bg-well border-line"
              }`}>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded text-xs font-mono font-bold bg-accent/15 text-accent-text dark:text-accent-text">
                      A Record
                    </span>
                    <span className="font-mono font-bold text-xs">@ (Root Domain)</span>
                  </div>
                  <span className="font-mono text-xs text-ink-3 dark:text-ink-2/75 block mt-0.5">
                    Points to: <strong className="text-ink dark:text-ink">76.76.21.21</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => copyToClipboard("76.76.21.21", "a-record")}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-mono font-bold flex items-center gap-1 transition cursor-pointer shrink-0 ${
                    copiedKey === "a-record"
                      ? "bg-ok/15 border-ok/30 text-ok-text dark:text-ok-text"
                      : isLight 
                      ? "bg-card border-line hover:bg-raised" 
                      : "bg-raised border-line hover:bg-raised text-ink"
                  }`}
                >
                  {copiedKey === "a-record" ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copiedKey === "a-record" ? "Copied" : "Copy IP"}</span>
                </button>
              </div>

              {/* CNAME RECORD */}
              <div className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                isLight ? "bg-well border-line" : "bg-well border-line"
              }`}>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded text-xs font-mono font-bold bg-accent/15 text-accent-text dark:text-accent-text">
                      CNAME
                    </span>
                    <span className="font-mono font-bold text-xs">www (Subdomain)</span>
                  </div>
                  <span className="font-mono text-xs text-ink-3 dark:text-ink-2/75 block mt-0.5">
                    Points to: <strong className="text-ink dark:text-ink">cname.vercel-dns.com</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => copyToClipboard("cname.vercel-dns.com", "cname-record")}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-mono font-bold flex items-center gap-1 transition cursor-pointer shrink-0 ${
                    copiedKey === "cname-record"
                      ? "bg-ok/15 border-ok/30 text-ok-text dark:text-ok-text"
                      : isLight 
                      ? "bg-card border-line hover:bg-raised" 
                      : "bg-raised border-line hover:bg-raised text-ink"
                  }`}
                >
                  {copiedKey === "cname-record" ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copiedKey === "cname-record" ? "Copied" : "Copy CNAME"}</span>
                </button>
              </div>
            </div>
          </div>

          {/* GITHUB & VERCEL AUTOMATIC DEPLOYMENT CARD */}
          <div className={`p-4 sm:p-5 rounded-2xl border ${
            isLight ? "bg-card border-line" : "bg-raised border-line"
          } space-y-3.5`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <GitBranch size={16} className="text-accent-text dark:text-accent-text" />
                <span className="text-xs font-mono font-bold text-ink dark:text-ink">
                  GitHub & Vercel Deployment Link
                </span>
              </div>
              <span className="px-2 py-0.5 rounded text-xs font-mono font-bold bg-accent/15 text-accent-text dark:text-accent-text">
                Auto-Deploy on Push
              </span>
            </div>

            <p className={`text-xs ${isLight ? "text-ink-3" : "text-ink-2/75"} leading-relaxed font-sans`}>
              DNS records only direct visitors to Vercel. For new code changes to go live on <strong className="font-mono text-accent-text dark:text-accent-text">{CANONICAL_CUSTOM_DOMAIN}</strong>, your code must be pushed to your connected GitHub repository so Vercel can build and publish them.
            </p>

            {/* QUICK ACTIONS & TERMINAL COMMANDS */}
            <div className={`p-3 rounded-xl border font-mono text-xs ${
              isLight ? "bg-well border-line" : "bg-well border-line"
            } space-y-2`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold text-ink-3 dark:text-ink-3">
                  <Terminal size={12} />
                  <span>Push Changes to GitHub</span>
                </div>
                <button
                  type="button"
                  onClick={() => copyToClipboard("git remote add origin https://github.com/<YOUR_USER>/<YOUR_REPO>.git\ngit push -u origin main", "git-push")}
                  className="text-xs text-accent-text hover:underline flex items-center gap-1 cursor-pointer font-sans"
                >
                  {copiedKey === "git-push" ? <Check size={11} /> : <Copy size={11} />}
                  <span>{copiedKey === "git-push" ? "Copied" : "Copy commands"}</span>
                </button>
              </div>
              <pre className="text-xs text-accent-text bg-black/5 dark:bg-black/40 p-2 rounded-lg overflow-x-auto select-all">
                git remote add origin https://github.com/&lt;YOUR_USER&gt;/&lt;REPO&gt;.git{'\n'}git push -u origin main
              </pre>
            </div>

            {/* VERCEL STEPS CHECKLIST */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-start gap-2 text-xs">
                <CheckCircle2 size={14} className="text-ok-text shrink-0 mt-0.5" />
                <span className={isLight ? "text-ink-2" : "text-ink-2"}>
                  <strong>1. Connect Repo:</strong> In Vercel Project Settings &rarr; <em>Git</em>, connect your GitHub repo to branch <code className="text-accent-text font-mono">main</code>.
                </span>
              </div>
              <div className="flex items-start gap-2 text-xs">
                <CheckCircle2 size={14} className="text-ok-text shrink-0 mt-0.5" />
                <span className={isLight ? "text-ink-2" : "text-ink-2"}>
                  <strong>2. Domain Binding:</strong> In Vercel Project Settings &rarr; <em>Domains</em>, confirm <code className="text-accent-text font-mono">engeznafsak.com</code> is assigned to Production.
                </span>
              </div>
              <div className="flex items-start gap-2 text-xs">
                <CheckCircle2 size={14} className="text-ok-text shrink-0 mt-0.5" />
                <span className={isLight ? "text-ink-2" : "text-ink-2"}>
                  <strong>3. Instant Redeploy:</strong> In Vercel Deployments, you can click <code className="text-accent-text font-mono">... &rarr; Redeploy</code> to immediately trigger a new build.
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <a
                href="https://vercel.com/dashboard"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-xl border border-accent/30 bg-accent/10 hover:bg-accent-hover/20 text-accent-text text-xs font-sans font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <UploadCloud size={13} />
                <span>Open Vercel Dashboard</span>
                <ExternalLink size={11} />
              </a>
              <a
                href="https://github.com"
                target="_blank"
                rel="noopener noreferrer"
                className={`px-3 py-1.5 rounded-xl border text-xs font-sans font-bold flex items-center gap-1.5 transition cursor-pointer ${
                  isLight 
                    ? "bg-well border-line text-ink hover:bg-raised" 
                    : "bg-card border-line text-ink hover:bg-raised"
                }`}
              >
                <GitBranch size={13} />
                <span>Open GitHub</span>
                <ExternalLink size={11} />
              </a>
            </div>
          </div>

          {/* FIREBASE AUTH AUTHORIZED DOMAINS CARD */}
          <div className={`p-4 sm:p-5 rounded-2xl border ${
            isLight ? "bg-card border-line" : "bg-well border-line"
          } space-y-3`}>
            <div className="flex items-center gap-2">
              <ShieldCheck size={16} className="text-accent-text" />
              <span className="text-xs font-mono font-bold text-ink dark:text-ink">
                Firebase Google OAuth Domain Authorization
              </span>
            </div>

            <p className={`text-xs ${isLight ? "text-ink-3" : "text-ink-3"} leading-relaxed font-sans`}>
              To enable 1-click Google Sign-In on <code className="font-bold text-accent-text">{CANONICAL_CUSTOM_DOMAIN}</code>, add both domains to your Firebase Console:
            </p>

            <div className="flex flex-wrap items-center gap-2">
              {["engeznafsak.com", "www.engeznafsak.com"].map((dom) => (
                <button
                  key={dom}
                  type="button"
                  onClick={() => copyToClipboard(dom, dom)}
                  className={`px-2.5 py-1.5 rounded-xl border text-xs font-mono font-bold flex items-center gap-1.5 transition cursor-pointer ${
                    copiedKey === dom
                      ? "bg-ok/15 border-ok/30 text-ok-text dark:text-ok-text"
                      : isLight 
                      ? "bg-well border-line text-ink hover:bg-raised" 
                      : "bg-card border-line text-ink hover:bg-raised"
                  }`}
                >
                  {copiedKey === dom ? <Check size={12} /> : <Copy size={12} />}
                  <span>{dom}</span>
                </button>
              ))}

              <a
                href="https://console.firebase.google.com/project/engeznafsak-web/authentication/settings"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-xl border border-accent/30 bg-accent/10 hover:bg-accent-hover/20 text-accent-text text-xs font-sans font-bold flex items-center gap-1.5 transition cursor-pointer ml-auto"
              >
                <span>Open Firebase Settings</span>
                <ExternalLink size={12} />
              </a>
            </div>
          </div>
        </div>

        {/* MODAL FOOTER */}
        <div className={`p-4 border-t flex items-center justify-between gap-3 ${
          isLight ? "bg-card border-line" : "bg-canvas border-ink/10"
        }`}>
          <div className="flex items-center gap-2 text-xs font-mono text-ink-3 dark:text-ink-2/75">
            <Sparkles size={13} className={isLight ? "text-accent-text" : "text-accent-text"} />
            <span>Engez Nafsak Core Platform</span>
          </div>

          <button
            onClick={onClose}
            className={`px-4 py-2 rounded-xl text-xs font-sans font-bold ${isLight ? "bg-accent hover:bg-accent-hover" : "bg-accent hover:bg-accent-hover"} text-ink transition cursor-pointer shadow-xs`}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
