import React, { useRef, useState } from 'react';
import { motion } from 'framer-motion';

export const IOS_SPRING = {
  type: 'spring' as const,
  stiffness: 400,
  damping: 34,
  mass: 0.82,
};

export const IOS_SOFT_SPRING = {
  type: 'spring' as const,
  stiffness: 280,
  damping: 28,
  mass: 0.88,
};

export const SHEET_SPRING = {
  type: 'spring' as const,
  stiffness: 340,
  damping: 33,
  mass: 0.9,
};

/**
 * Hidden SVG filter definitions for subtle Liquid Glass optical refraction.
 */
export function LiquidSVGFilters() {
  return (
    <svg
      aria-hidden="true"
      style={{ position: 'fixed', width: 0, height: 0, pointerEvents: 'none' }}
    >
      <defs>
        <filter id="liquid-glass-refract" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.012 0.018"
            numOctaves="2"
            seed="5"
            result="noise"
          />
          <feGaussianBlur in="noise" stdDeviation="2.5" result="smoothNoise" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="smoothNoise"
            scale="5"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
    </svg>
  );
}

/**
 * Overcast Atmospheric Backdrop:
 * Pure OLED black (or crisp Apple paper light) with a restrained warm tangerine-amber
 * ambient halo at the top that refracts softly through Liquid Glass floating controls.
 */
export function AuroraBackdrop({ theme }: { theme: 'dark' | 'light' }) {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-10 overflow-hidden pointer-events-none select-none"
      style={{
        backgroundColor: theme === 'dark' ? '#000000' : '#f2f2f7',
      }}
    >
      <div
        className="animate-overcast-1 absolute -top-[22vh] left-[8vw] h-[52vh] w-[72vw] rounded-full blur-[110px]"
        style={{ background: 'var(--bg-aurora-1)' }}
      />
      <div
        className="animate-overcast-2 absolute top-[26vh] -right-[16vw] h-[44vh] w-[52vw] rounded-full blur-[120px]"
        style={{ background: 'var(--bg-aurora-2)' }}
      />
      <div
        className="animate-overcast-1 absolute -bottom-[18vh] -left-[12vw] h-[40vh] w-[50vw] rounded-full blur-[120px]"
        style={{ background: 'var(--bg-aurora-3)', animationDelay: '-8s' }}
      />
    </div>
  );
}

interface LiquidCardProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  interactive?: boolean;
  strong?: boolean;
  style?: React.CSSProperties;
}

export function LiquidCard({
  children,
  className = '',
  onClick,
  interactive = false,
  strong = false,
  style,
}: LiquidCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [glint, setGlint] = useState<{ x: number; y: number; visible: boolean }>({
    x: 50,
    y: 50,
    visible: false,
  });

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setGlint({ x, y, visible: true });
  };

  return (
    <motion.div
      ref={cardRef}
      onClick={onClick}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setGlint((g) => ({ ...g, visible: false }))}
      whileTap={interactive ? { scale: 0.985 } : undefined}
      transition={IOS_SPRING}
      className={`${strong ? 'liquid-glass-strong' : 'liquid-glass'} liquid-rim-glint overflow-hidden rounded-[24px] ${interactive ? 'cursor-pointer' : ''} ${className}`}
      style={style}
    >
      {interactive && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-300"
          style={{
            opacity: glint.visible ? 1 : 0,
            background: `radial-gradient(320px circle at ${glint.x}% ${glint.y}%, rgba(252,126,15,0.16), rgba(255,255,255,0.06) 42%, transparent 72%)`,
          }}
        />
      )}
      <div className="relative z-10 h-full">{children}</div>
    </motion.div>
  );
}

interface LiquidSegmentOption<T extends string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  badge?: string | number;
}

interface LiquidSegmentProps<T extends string> {
  options: LiquidSegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  layoutGroupId: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function LiquidSegment<T extends string>({
  options,
  value,
  onChange,
  layoutGroupId,
  size = 'md',
  className = '',
}: LiquidSegmentProps<T>) {
  return (
    <div
      className={`liquid-glass inline-flex items-center gap-1 rounded-full p-1 ${className}`}
      role="tablist"
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.id)}
            className={`relative flex items-center justify-center gap-1.5 rounded-full font-medium transition-colors cursor-pointer select-none whitespace-nowrap ${
              size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-1.5 text-[13px]'
            }`}
            style={{
              color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            {active && (
              <motion.span
                layoutId={layoutGroupId}
                transition={IOS_SPRING}
                className="liquid-pill-active absolute inset-0 rounded-full"
              />
            )}
            <span className="relative z-10 flex items-center gap-1.5">
              {opt.icon}
              <span>{opt.label}</span>
              {opt.badge !== undefined && (
                <span
                  className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums"
                  style={{
                    background: active
                      ? 'var(--accent-orange-soft)'
                      : 'rgba(150, 150, 165, 0.12)',
                    color: active ? 'var(--accent-orange)' : 'var(--text-tertiary)',
                  }}
                >
                  {opt.badge}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Overcast Iconic Concentric Broadcast / Signal Pulse Mark
 */
export function OvercastPulseMark({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <circle cx="18" cy="18" r="16.5" stroke="#FC7E0F" strokeWidth="2.4" />
      <path
        d="M11.6 12.2C9.2 15.4 9.2 20.6 11.6 23.8M24.4 12.2C26.8 15.4 26.8 20.6 24.4 23.8"
        stroke="#FC7E0F"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M14.7 14.8C13.4 16.7 13.4 19.3 14.7 21.2M21.3 14.8C22.6 16.7 22.6 19.3 21.3 21.2"
        stroke="#FC7E0F"
        strokeWidth="2.1"
        strokeLinecap="round"
        opacity="0.82"
      />
      <circle cx="18" cy="18" r="2.7" fill="#FC7E0F" />
    </svg>
  );
}
