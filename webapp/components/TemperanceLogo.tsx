import React from "react";

interface TemperanceLogoProps {
  size?: number;
  withBadge?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Canonical Temperance "Equilibrium Horizon" brand mark.
 * Shared across web, desktop, browser extensions, email headers, and Android.
 */
export function TemperanceLogo({
  size = 28,
  withBadge = true,
  className,
  style,
}: TemperanceLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Temperance"
      className={className}
      style={{ display: "inline-block", flexShrink: 0, ...style }}
    >
      <defs>
        <linearGradient id="tempBgGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#19233f" />
          <stop offset="100%" stopColor="#0d1324" />
        </linearGradient>
        <linearGradient id="tempGoldGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ebd07d" />
          <stop offset="55%" stopColor="#c9a84c" />
          <stop offset="100%" stopColor="#b48d36" />
        </linearGradient>
      </defs>
      {withBadge && (
        <>
          <rect x="2" y="2" width="60" height="60" rx="14" fill="url(#tempBgGrad)" />
          <rect
            x="2.75"
            y="2.75"
            width="58.5"
            height="58.5"
            rx="13.25"
            fill="none"
            stroke="#c9a84c"
            strokeOpacity="0.32"
            strokeWidth="1.5"
          />
        </>
      )}
      <path
        d="M 43.39 18.42 A 18.5 18.5 0 1 1 20.61 18.42"
        stroke="url(#tempGoldGrad)"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M 23.5 31.5 L 32 16.2 L 40.5 31.5"
        stroke="url(#tempGoldGrad)"
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line
        x1="21"
        y1="38.2"
        x2="43"
        y2="38.2"
        stroke="url(#tempGoldGrad)"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <circle cx="32" cy="44.8" r="2.5" fill="url(#tempGoldGrad)" />
    </svg>
  );
}
