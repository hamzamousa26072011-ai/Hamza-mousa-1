import React from "react";

interface EngezBrandLogoProps {
  /** Kept for older call sites. Colour now comes from the theme tokens, so it is not needed. */
  themeMode?: "light" | "dark";
  className?: string;
  size?: number | string;
  withContainer?: boolean;
}

/**
 * The Engez Nafsak emblem: a flip-clock card with a tick, the day ticked off.
 * Flat shapes in theme colours so it reads in light and dark.
 */
export const EngezBrandLogo: React.FC<EngezBrandLogoProps> = ({
  className = "w-full h-full",
  size,
  withContainer = true
}) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={size || "100%"}
      height={size || "100%"}
      fill="none"
      className={className}
      role="img"
      aria-label="Engez Nafsak"
    >
      {withContainer && (
        <rect x="16" y="16" width="480" height="480" rx="120" className="fill-canvas stroke-line-strong" strokeWidth="4" />
      )}

      <path d="M120 248V150a54 54 0 0 1 54-54h164a54 54 0 0 1 54 54v98z" className="fill-ink" />
      <path d="M120 264v98a54 54 0 0 0 54 54h164a54 54 0 0 0 54-54v-98z" className="fill-ink-2" />
      <rect x="104" y="236" width="24" height="40" rx="12" className="fill-canvas" />
      <rect x="384" y="236" width="24" height="40" rx="12" className="fill-canvas" />
      <path d="M180 262l54 54 104-132" className="stroke-canvas" strokeWidth="62" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M180 262l54 54 104-132" className="stroke-accent" strokeWidth="38" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

export default EngezBrandLogo;
