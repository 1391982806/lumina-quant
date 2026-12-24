import { memo, useId, useMemo } from 'react';
import { motion } from 'framer-motion';
import type { CandlePoint } from '../types/market';
import { IOS_SOFT_SPRING } from './LiquidGlass';

interface Props {
  symbol: string;
  data: number[];
  candles?: CandlePoint[];
  positive: boolean;
  accentColor: string;
}

interface SimpleBar {
  open: number;
  high: number;
  low: number;
  close: number;
}

function buildSmoothPath(points: Array<[number, number]>): string {
  if (points.length < 2) return '';
  let d = `M ${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    const mx = ((x0 + x1) / 2).toFixed(1);
    const my = ((y0 + y1) / 2).toFixed(1);
    d += ` Q ${x0.toFixed(1)} ${y0.toFixed(1)}, ${mx} ${my}`;
  }
  const last = points[points.length - 1];
  d += ` T ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
  return d;
}

/**
 * Interpolate a 12-point sparkline into 26 natural OHLC candlesticks as an instant 0ms fallback
 * before real 1H OHLCV candles arrive.
 */
function synthesizeBarsFromSparkline(spark: number[], seedStr: string): SimpleBar[] {
  const src = spark.length >= 3 ? spark : [100, 100.6, 100.3, 101.1];
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) seed = (seed * 31 + seedStr.charCodeAt(i)) | 0;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) | 0;
    return ((seed >>> 0) % 1000) / 1000;
  };

  const targetCount = 26;
  const closes: number[] = [];
  for (let i = 0; i < targetCount; i++) {
    const pos = (i / (targetCount - 1)) * (src.length - 1);
    const i0 = Math.floor(pos);
    const i1 = Math.min(src.length - 1, i0 + 1);
    const t = pos - i0;
    const base = src[i0] * (1 - t) + src[i1] * t;
    const span = Math.max(...src) - Math.min(...src) || base * 0.01;
    const jitter = i === targetCount - 1 ? 0 : (rand() - 0.5) * span * 0.14;
    closes.push(base + jitter);
  }

  return closes.map((close, i) => {
    const open = i === 0 ? close * (1 + (rand() - 0.5) * 0.004) : closes[i - 1];
    const body = Math.abs(close - open);
    const minRange = Math.max(body, close * 0.0022);
    const high = Math.max(open, close) + minRange * (0.35 + rand() * 0.95);
    const low = Math.min(open, close) - minRange * (0.35 + rand() * 0.95);
    return { open, high, low, close };
  });
}

/**
 * Z-0 Background K-Line Layer directly behind the giant iOS 27 Hero Price numeral.
 * Renders softly blurred OHLC candlesticks + a glowing moving-average ribbon so the
 * giant crystal price floats seamlessly on top of the live K-line canvas.
 */
export const LiveBlurredChart = memo(function LiveBlurredChart({
  symbol,
  data,
  candles,
  positive,
  accentColor,
}: Props) {
  const uid = useId().replace(/:/g, '');

  const { bars, maLineD, areaD, barWidth } = useMemo(() => {
    const rawBars: SimpleBar[] =
      candles && candles.length >= 16
        ? candles.slice(-28).map((c) => ({
            open: c.open,
            high: c.high,
            low: c.low,
            close: c.close,
          }))
        : synthesizeBarsFromSparkline(data, symbol);

    const w = 440;
    const h = 220;
    const padX = 16;
    const padTop = 26;
    const padBottom = 26;

    const minP = Math.min(...rawBars.map((b) => b.low));
    const maxP = Math.max(...rawBars.map((b) => b.high));
    const span = maxP - minP || 1;
    const toY = (p: number) => padTop + (1 - (p - minP) / span) * (h - padTop - padBottom);

    const step = (w - padX * 2) / rawBars.length;
    const bw = Math.max(4.5, Math.min(9.5, step * 0.56));

    const mapped = rawBars.map((b, idx) => {
      const cx = padX + idx * step + step * 0.5;
      const up = b.close >= b.open;
      const yOpen = toY(b.open);
      const yClose = toY(b.close);
      const bodyTop = Math.min(yOpen, yClose);
      const bodyHeight = Math.max(3, Math.abs(yClose - yOpen));
      return {
        cx,
        yHigh: toY(b.high),
        yLow: toY(b.low),
        bodyTop,
        bodyHeight,
        yClose,
        up,
      };
    });

    // Smooth 4-bar rolling average ribbon through the candles
    const maPts: Array<[number, number]> = mapped.map((m, i) => {
      const start = Math.max(0, i - 3);
      const slice = mapped.slice(start, i + 1);
      const avgY = slice.reduce((s, x) => s + x.yClose, 0) / slice.length;
      return [m.cx, avgY];
    });

    const line = buildSmoothPath(maPts);
    const first = maPts[0];
    const last = maPts[maPts.length - 1];
    const area = `${line} L ${last[0].toFixed(1)} ${h} L ${first[0].toFixed(1)} ${h} Z`;

    return { bars: mapped, maLineD: line, areaD: area, barWidth: bw };
  }, [candles, data, symbol]);

  const strokeMain = positive ? '#6EE7A8' : '#FF7B72';

  return (
    <motion.div
      key={symbol}
      aria-hidden="true"
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={IOS_SOFT_SPRING}
      className="pointer-events-none absolute inset-x-[-20px] sm:inset-x-[-44px] top-1/2 -translate-y-1/2 h-[220px] sm:h-[260px] z-0 overflow-visible"
    >
      <svg
        viewBox="0 0 440 220"
        preserveAspectRatio="none"
        className="w-full h-full overflow-visible"
      >
        <defs>
          <linearGradient id={`kfill-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeMain} stopOpacity="0.26" />
            <stop offset="60%" stopColor={accentColor} stopOpacity="0.08" />
            <stop offset="100%" stopColor={strokeMain} stopOpacity="0" />
          </linearGradient>

          {/* Horizontal edge vignette so candlesticks melt softly into both sides */}
          <linearGradient id={`kmask-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="black" />
            <stop offset="11%" stopColor="white" />
            <stop offset="89%" stopColor="white" />
            <stop offset="100%" stopColor="black" />
          </linearGradient>
          <mask id={`kfade-${uid}`}>
            <rect x="0" y="0" width="440" height="220" fill={`url(#kmask-${uid})`} />
          </mask>

          {/* Optical depth-of-field blur so K-lines form a rich translucent backdrop */}
          <filter id={`kcandle-blur-${uid}`} x="-15%" y="-25%" width="130%" height="150%">
            <feGaussianBlur stdDeviation="1.85" />
          </filter>
          <filter id={`kglow-blur-${uid}`} x="-25%" y="-40%" width="150%" height="180%">
            <feGaussianBlur stdDeviation="9" />
          </filter>
        </defs>

        <g mask={`url(#kfade-${uid})`}>
          {/* Deep ambient mist fill */}
          <path
            d={areaD}
            fill={`url(#kfill-${uid})`}
            filter={`url(#kglow-blur-${uid})`}
          />

          {/* Soft glowing MA trend ribbon behind candles */}
          <path
            d={maLineD}
            fill="none"
            stroke={strokeMain}
            strokeWidth="7"
            strokeLinecap="round"
            opacity="0.26"
            filter={`url(#kglow-blur-${uid})`}
          />

          {/* Softly defocused OHLC Candlesticks (wicks + bodies) */}
          <g filter={`url(#kcandle-blur-${uid})`} opacity="0.62">
            {bars.map((b, idx) => {
              const col = b.up ? '#30D158' : '#FF453A';
              return (
                <g key={idx}>
                  <line
                    x1={b.cx}
                    x2={b.cx}
                    y1={b.yHigh}
                    y2={b.yLow}
                    stroke={col}
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                  <rect
                    x={b.cx - barWidth / 2}
                    y={b.bodyTop}
                    width={barWidth}
                    height={b.bodyHeight}
                    rx={barWidth * 0.28}
                    fill={col}
                  />
                </g>
              );
            })}
          </g>

          {/* Delicate moving-average thread tying the candles together */}
          <path
            d={maLineD}
            fill="none"
            stroke={accentColor}
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.45"
            filter={`url(#kcandle-blur-${uid})`}
          />
        </g>
      </svg>
    </motion.div>
  );
});
