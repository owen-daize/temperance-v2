import React from "react";

interface TemperanceLogoProps {
  size?: number;
  withBadge?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Canonical Temperance minimalist geometric "T" brand mark.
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
          <stop offset="0%" stopColor="#18223d" />
          <stop offset="100%" stopColor="#0b1020" />
        </linearGradient>
        <linearGradient id="tempGoldGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f0d78c" />
          <stop offset="55%" stopColor="#d4b254" />
          <stop offset="100%" stopColor="#b99238" />
        </linearGradient>
      </defs>
      {withBadge && (
        <>
          <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#tempBgGrad)" />
          <rect
            x="2.75"
            y="2.75"
            width="58.5"
            height="58.5"
            rx="14.25"
            fill="none"
            stroke="#d4b254"
            strokeOpacity="0.28"
            strokeWidth="1.5"
          />
        </>
      )}
      <rect x="15" y="17" width="34" height="7.5" rx="3.75" fill="url(#tempGoldGrad)" />
      <rect x="28.25" y="29" width="7.5" height="20" rx="3.75" fill="url(#tempGoldGrad)" />
    </svg>
  );
}
