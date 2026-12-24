import { useEffect, useRef, useState } from 'react';
import { init, dispose, type Chart } from 'klinecharts';
import type { CandlePoint } from '../../types/market';

interface Props {
  candles: CandlePoint[];
  theme: 'dark' | 'light';
}

const MAIN_INDICATORS = ['MA', 'EMA', 'BOLL', 'SAR'] as const;
const SUB_INDICATORS = ['MACD', 'RSI', 'KDJ', 'VOL'] as const;

export function KLineIndicatorChart({ candles, theme }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<Chart | null>(null);
  const [mainInd, setMainInd] = useState<(typeof MAIN_INDICATORS)[number]>('BOLL');
  const [subInd, setSubInd] = useState<(typeof SUB_INDICATORS)[number]>('MACD');

  useEffect(() => {
    const el = containerRef.current;
    if (!el || candles.length === 0) return;

    const isDark = theme === 'dark';
    const chart = init(el, {
      styles: {
        grid: {
          horizontal: {
            color: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(18,38,76,0.07)',
          },
          vertical: {
            color: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(18,38,76,0.06)',
          },
        },
        candle: {
          bar: {
            upColor: '#30D158',
            downColor: '#FF453A',
            upBorderColor: '#30D158',
            downBorderColor: '#FF453A',
            upWickColor: '#30D158',
            downWickColor: '#FF453A',
          },
          tooltip: {
            text: {
              color: isDark ? '#E8F0FF' : '#12213C',
            },
          },
        },
        xAxis: {
          tickText: {
            color: isDark ? 'rgba(210,225,250,0.68)' : 'rgba(24,40,68,0.68)',
          },
        },
        yAxis: {
          tickText: {
            color: isDark ? 'rgba(210,225,250,0.68)' : 'rgba(24,40,68,0.68)',
          },
        },
        indicator: {
          tooltip: {
            text: {
              color: isDark ? '#D9E8FF' : '#1B2F52',
            },
          },
        },
      },
    });

    if (!chart) return;
    chartRef.current = chart;

    chart.applyNewData(
      candles.map((c) => ({
        timestamp: c.time * 1000,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      }))
    );

    chart.createIndicator(mainInd, false, { id: 'candle_pane' });
    chart.createIndicator(subInd, false, { height: 115 });

    const ro = new ResizeObserver(() => {
      chart.resize();
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chartRef.current = null;
      dispose(el);
    };
  }, [candles, mainInd, subInd, theme]);

  return (
    <div className="w-full">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] mr-1" style={{ color: 'var(--text-tertiary)' }}>
            主图指标
          </span>
          {MAIN_INDICATORS.map((ind) => (
            <button
              key={ind}
              type="button"
              onClick={() => setMainInd(ind)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-all ${
                mainInd === ind ? 'liquid-pill-active' : ''
              }`}
              style={{
                color: mainInd === ind ? 'var(--accent-liquid)' : 'var(--text-secondary)',
                background: mainInd === ind ? undefined : 'rgba(255,255,255,0.06)',
              }}
            >
              {ind}
            </button>
          ))}
          <span className="mx-1.5 text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
            副图
          </span>
          {SUB_INDICATORS.map((ind) => (
            <button
              key={ind}
              type="button"
              onClick={() => setSubInd(ind)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-all ${
                subInd === ind ? 'liquid-pill-active' : ''
              }`}
              style={{
                color: subInd === ind ? 'var(--accent-ai)' : 'var(--text-secondary)',
                background: subInd === ind ? undefined : 'rgba(255,255,255,0.06)',
              }}
            >
              {ind}
            </button>
          ))}
        </div>
        <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
          Engine · KLineChart Pro
        </span>
      </div>
      <div ref={containerRef} className="w-full h-[380px] rounded-2xl overflow-hidden" />
    </div>
  );
}
