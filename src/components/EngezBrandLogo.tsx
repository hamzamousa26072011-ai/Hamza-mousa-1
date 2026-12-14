import React from "react";
import { COVER_LEFT, COVER_RIGHT, ORBIT, PAGE_LEFT, PAGE_RIGHT, STAR } from "../lib/logoPaths";

interface EngezBrandLogoProps {
  /** Kept for older call sites. Colour now comes from the theme tokens, so it is not needed. */
  themeMode?: "light" | "dark";
  className?: string;
  size?: number | string;
  /** Draws the mark on a rounded tile, as in the app icon. */
  withContainer?: boolean;
}

/**
 * The Engez Nafsak mark: an open book circled by an orbit, with a star above it.
 * Colours come from the --logo-* variables, so it follows the light and dark themes.
 * The orbit is outlined in the colour behind the logo (--logo-bg) where it crosses the book.
 */
export const EngezBrandLogo: React.FC<EngezBrandLogoProps> = ({
  className = "w-full h-full",
  size,
  withContainer = true,
}) => {
  const gap = withContainer ? "var(--card)" : "var(--logo-bg, var(--canvas))";
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={withContainer ? "0 0 512 512" : "43 21 440 440"}
      width={size || "100%"}
      height={size || "100%"}
      fill="none"
      className={className}
      role="img"
      aria-label="Engez Nafsak"
    >
      {withContainer && (
        <rect x="8" y="8" width="496" height="496" rx="112" fill="var(--card)" stroke="var(--line-strong)" strokeWidth="4" />
      )}
      <g transform={withContainer ? "translate(-20 3) scale(1.05)" : undefined}>
        <path d={COVER_LEFT} fill="var(--logo-cover)" />
        <path d={COVER_RIGHT} fill="var(--logo-cover)" />
        <path d={PAGE_LEFT} fill="var(--logo-page)" stroke="var(--logo-page-edge)" strokeWidth="5" strokeLinejoin="round" />
        <path d={PAGE_RIGHT} fill="var(--logo-page)" stroke="var(--logo-page-edge)" strokeWidth="5" strokeLinejoin="round" />
        <path d={ORBIT} fill="var(--logo-orbit)" stroke={gap} strokeWidth="10" strokeLinejoin="round" paintOrder="stroke" />
        <path d={STAR} fill="var(--logo-orbit)" />
      </g>
    </svg>
  );
};

/** The name set beside the mark: "Engez" in ink, "Nafsak" in the orbit's blue, as in the logo. */
export const EngezWordmark: React.FC<{ className?: string }> = ({ className = "" }) => (
  <span className={className}>
    <span className="text-ink">Engez</span> <span className="text-[var(--logo-word)]">Nafsak</span>
  </span>
);

export default EngezBrandLogo;
