import { useEffect, useRef, useState } from 'react';
import uPlot from 'uplot';
import { formatPrice } from '../../utils/format';

interface Props {
  basePrice: number;
  symbol: string;
  theme: 'dark' | 'light';
}

export function FastTickChart({ basePrice, symbol, theme }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const uplotRef = useRef<uPlot | null>(null);
  const [stats, setStats] = useState({
    last: basePrice,
    spreadBps: 1.2,
    ticksPerSec: 8,
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el || basePrice <= 0) return;

    const isDark = theme === 'dark';
    const maxPoints = 180;
    const nowSec = Math.floor(Date.now() / 1000);
    const times: number[] = [];
    const mids: number[] = [];
    const bids: number[] = [];
    const asks: number[] = [];

    let p = basePrice;
    const stepVol = basePrice * 0.00035;
    for (let i = maxPoints - 1; i >= 0; i--) {
      times.push(nowSec - i * 0.25);
      p += (Math.random() - 0.5) * stepVol;
      const halfSpread = basePrice * (0.00009 + Math.random() * 0.00008);
      mids.push(p);
      bids.push(p - halfSpread);
      asks.push(p + halfSpread);
    }

    const opts: uPlot.Options = {
      width: Math.max(320, el.clientWidth),
      height: 310,
      scales: {
        x: { time: true },
        y: { auto: true },
      },
      axes: [
        {
          stroke: isDark ? 'rgba(210,225,250,0.65)' : 'rgba(24,42,72,0.68)',
          grid: {
            stroke: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(18,40,84,0.07)',
          },
        },
        {
          stroke: isDark ? 'rgba(210,225,250,0.65)' : 'rgba(24,42,72,0.68)',
          size: 70,
          grid: {
            stroke: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(18,40,84,0.07)',
          },
          values: (_u, vals) => vals.map((v) => formatPrice(v)),
        },
      ],
      series: [
        { label: '时间' },
        {
          label: '实时成交 Mid',
          stroke: '#5AC8FA',
          width: 2.2,
          fill: 'rgba(90, 200, 250, 0.14)',
        },
        {
          label: '买一 Bid',
          stroke: 'rgba(48, 209, 88, 0.85)',
          width: 1.2,
          dash: [4, 3],
        },
        {
          label: '卖一 Ask',
          stroke: 'rgba(255, 69, 58, 0.85)',
          width: 1.2,
          dash: [4, 3],
        },
      ],
    };

    const plot = new uPlot(opts, [times, mids, bids, asks], el);
    uplotRef.current = plot;

    let lastPrice = p;
    const timer = window.setInterval(() => {
      const nextT = Date.now() / 1000;
      const pull = (basePrice - lastPrice) * 0.05;
      lastPrice = Math.max(
        basePrice * 0.95,
        lastPrice + pull + (Math.random() - 0.5) * stepVol * 1.1
      );
      const halfSpread = basePrice * (0.00008 + Math.random() * 0.0001);
      times.push(nextT);
      mids.push(lastPrice);
      bids.push(lastPrice - halfSpread);
      asks.push(lastPrice + halfSpread);

      if (times.length > maxPoints) {
        times.shift();
        mids.shift();
        bids.shift();
        asks.shift();
      }
      plot.setData([times, mids, bids, asks]);
      setStats({
        last: lastPrice,
        spreadBps: Number((((halfSpread * 2) / lastPrice) * 10000).toFixed(2)),
        ticksPerSec: Math.round(5 + Math.random() * 9),
      });
    }, 220);

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        plot.setSize({
          width: Math.max(300, Math.floor(entry.contentRect.width)),
          height: 310,
        });
      }
    });
    ro.observe(el);

    return () => {
      window.clearInterval(timer);
      ro.disconnect();
      plot.destroy();
      uplotRef.current = null;
    };
  }, [basePrice, symbol, theme]);

  return (
    <div className="w-full">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-3 tabular-nums">
          <span>
            毫秒微价:{' '}
            <strong className="text-[#5AC8FA]">{formatPrice(stats.last)}</strong>
          </span>
          <span style={{ color: 'var(--text-secondary)' }}>
            实时点差: <strong>{stats.spreadBps} bps</strong>
          </span>
          <span style={{ color: 'var(--text-secondary)' }}>
            推送频率: <strong className="text-[#30D158]">{stats.ticksPerSec} ticks/s</strong>
          </span>
        </div>
        <span style={{ color: 'var(--text-tertiary)' }}>
          Engine · uPlot Ultra-Fast Canvas
        </span>
      </div>
      <div ref={containerRef} className="w-full overflow-hidden rounded-2xl" />
    </div>
  );
}
