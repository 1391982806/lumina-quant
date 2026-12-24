import { useEffect, useRef } from 'react';

export type MarketSkyMood = 'sunny' | 'sunset' | 'fog' | 'rain';

export function getMoodFromChange(changePct: number): MarketSkyMood {
  if (changePct >= 2.2) return 'sunny';
  if (changePct >= 0) return 'sunset';
  if (changePct > -1.5) return 'fog';
  return 'rain';
}

export const MOOD_PALETTES: Record<
  MarketSkyMood,
  {
    darkBg: string;
    lightBg: string;
    particleRgbDark: string;
    particleRgbLight: string;
    accent: string;
    label: string;
  }
> = {
  sunny: {
    darkBg:
      'radial-gradient(120% 80% at 50% 0%, #174978 0%, #0B2642 34%, #05111F 64%, #020408 100%)',
    lightBg:
      'radial-gradient(120% 80% at 50% 0%, #A9D4F5 0%, #CBE3F6 36%, #E6EFF8 68%, #EEF2F7 100%)',
    particleRgbDark: '242, 212, 146',
    particleRgbLight: '36, 98, 178',
    accent: '#F2D492',
    label: '强势多头',
  },
  sunset: {
    darkBg:
      'radial-gradient(120% 80% at 50% 0%, #4E3458 0%, #4A2B3A 32%, #170E16 64%, #040508 100%)',
    lightBg:
      'radial-gradient(120% 80% at 50% 0%, #D2B5CF 0%, #E6C9C1 34%, #F1E7E5 66%, #F4F1F3 100%)',
    particleRgbDark: '243, 192, 162',
    particleRgbLight: '152, 78, 118',
    accent: '#F2B494',
    label: '温和上行',
  },
  fog: {
    darkBg:
      'radial-gradient(120% 80% at 50% 0%, #273646 0%, #17212C 34%, #0A0F16 66%, #020305 100%)',
    lightBg:
      'radial-gradient(120% 80% at 50% 0%, #C2CFDC 0%, #D8E1EA 36%, #E8EEF3 68%, #EEF2F7 100%)',
    particleRgbDark: '217, 226, 242',
    particleRgbLight: '68, 92, 124',
    accent: '#D9D1BA',
    label: '震荡盘整',
  },
  rain: {
    darkBg:
      'radial-gradient(120% 80% at 50% 0%, #1B3754 0%, #0F2136 34%, #060E18 66%, #020305 100%)',
    lightBg:
      'radial-gradient(120% 80% at 50% 0%, #9EB6CF 0%, #C1D1E2 36%, #DFE7F0 68%, #EDF1F6 100%)',
    particleRgbDark: '169, 198, 240',
    particleRgbLight: '44, 88, 145',
    accent: '#A9C6F0',
    label: '承压回调',
  },
};

/**
 * Full-screen atmospheric gradient + 60fps multi-depth luminous particle motion canvas
 * (celestial sun/moon orb completely removed).
 */
export function OvercastAtmosphere({
  mood,
  theme,
  paused = false,
}: {
  mood: MarketSkyMood;
  theme: 'dark' | 'light';
  paused?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const palette = MOOD_PALETTES[mood];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = Math.max(window.innerWidth, document.documentElement.clientWidth, 360);
    let h = Math.max(window.innerHeight, document.documentElement.clientHeight, 640);

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = Math.max(window.innerWidth, document.documentElement.clientWidth, 360);
      h = Math.max(window.innerHeight, document.documentElement.clientHeight, 640);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('resize', resize);

    // Subtle pointer parallax
    let targetPx = 0;
    let targetPy = 0;
    let curPx = 0;
    let curPy = 0;
    const onMove = (e: PointerEvent) => {
      targetPx = (e.clientX / Math.max(1, w) - 0.5) * 22;
      targetPy = (e.clientY / Math.max(1, h) - 0.5) * 16;
    };
    window.addEventListener('pointermove', onMove, { passive: true });

    const count = Math.min(84, Math.max(52, Math.floor((w * h) / 11000)));
    const particles = Array.from({ length: count }, (_, idx) => {
      const depth = idx % 3 === 0 ? 1 : idx % 3 === 1 ? 0.65 : 0.36; // 3 depth layers
      return {
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * (0.24 + depth * 0.3),
        vy: -(0.18 + Math.random() * 0.4) * (0.55 + depth * 0.72),
        r: 1.1 + depth * (1.4 + Math.random() * 2.2),
        baseAlpha: 0.24 + depth * 0.44,
        phase: Math.random() * Math.PI * 2,
        twinkleSpeed: 0.014 + Math.random() * 0.025,
        depth,
        isBokeh: idx % 6 === 0,
      };
    });

    const rgb = theme === 'dark' ? palette.particleRgbDark : palette.particleRgbLight;

    // Pre-render soft bokeh glow sprite once onto a tiny offscreen canvas (10x faster on Android GPU)
    const bokehSprite = document.createElement('canvas');
    bokehSprite.width = 48;
    bokehSprite.height = 48;
    const bCtx = bokehSprite.getContext('2d');
    if (bCtx) {
      const grad = bCtx.createRadialGradient(24, 24, 0, 24, 24, 24);
      grad.addColorStop(0, `rgba(${rgb}, 0.85)`);
      grad.addColorStop(0.45, `rgba(${rgb}, 0.28)`);
      grad.addColorStop(1, `rgba(${rgb}, 0)`);
      bCtx.fillStyle = grad;
      bCtx.fillRect(0, 0, 48, 48);
    }

    let lastTs = performance.now();

    const draw = (now: number) => {
      rafId = requestAnimationFrame(draw);
      if (pausedRef.current || document.hidden) {
        lastTs = now;
        return;
      }
      // Delta-time normalized to 60Hz baseline so 120Hz/144Hz screens render true 120fps at identical physical speed
      const dt = Math.min(2.2, Math.max(0.25, (now - lastTs) / 16.6667));
      lastTs = now;

      ctx.clearRect(0, 0, w, h);

      const lerp = 1 - Math.pow(0.95, dt);
      curPx += (targetPx - curPx) * lerp;
      curPy += (targetPy - curPy) * lerp;

      // Update & render particles
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.phase += p.twinkleSpeed * dt;
        p.x += (p.vx + Math.sin(p.phase * 0.7) * 0.12) * dt;
        p.y += p.vy * dt;

        if (p.y < -24) {
          p.y = h + 24;
          p.x = Math.random() * w;
        } else if (p.y > h + 24) {
          p.y = -24;
          p.x = Math.random() * w;
        }
        if (p.x < -24) p.x = w + 24;
        if (p.x > w + 24) p.x = -24;

        const drawX = p.x + curPx * p.depth;
        const drawY = p.y + curPy * p.depth;
        const alpha = p.baseAlpha * (0.65 + 0.35 * Math.sin(p.phase));

        if (p.isBokeh) {
          const glowR = p.r * 3.8;
          ctx.globalAlpha = Math.min(1, alpha);
          ctx.drawImage(bokehSprite, drawX - glowR, drawY - glowR, glowR * 2, glowR * 2);
          ctx.globalAlpha = 1;
        } else {
          ctx.fillStyle =
            theme === 'dark'
              ? `rgba(255, 250, 242, ${alpha.toFixed(3)})`
              : `rgba(${rgb}, ${(alpha * 0.75).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(drawX, drawY, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Gossamer subtle constellation threads between nearby foreground particles
      ctx.lineWidth = 0.7;
      for (let i = 0; i < particles.length; i++) {
        const a = particles[i];
        if (a.depth < 0.6) continue;
        const ax = a.x + curPx * a.depth;
        const ay = a.y + curPy * a.depth;
        for (let j = i + 1; j < particles.length; j++) {
          const b = particles[j];
          if (b.depth < 0.6) continue;
          const bx = b.x + curPx * b.depth;
          const by = b.y + curPy * b.depth;
          const dist = Math.hypot(ax - bx, ay - by);
          if (dist < 88) {
            const lineAlpha = (1 - dist / 88) * (theme === 'dark' ? 0.11 : 0.08);
            ctx.strokeStyle = `rgba(${rgb}, ${lineAlpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.lineTo(bx, by);
            ctx.stroke();
          }
        }
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.visualViewport?.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
    };
  }, [mood, theme, palette.particleRgbDark, palette.particleRgbLight]);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none transition-all duration-700"
      style={{
        background: theme === 'dark' ? palette.darkBg : palette.lightBg,
      }}
    >
      <canvas ref={canvasRef} className="absolute inset-0 block w-full h-full" />
    </div>
  );
}
