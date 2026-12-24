import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ColorType,
  CrosshairMode,
  LineStyle,
  createChart,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { AIQuantAdvice, CandlePoint } from '../../types/market';

interface Props {
  candles: CandlePoint[];
  aiAdvice?: AIQuantAdvice;
  theme: 'dark' | 'light';
  showAILevels?: boolean;
  sourceLabel?: string;
  fxRate?: number;
  currencySymbol?: string;
}

function calcEMA(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const res = [values[0]];
  for (let i = 1; i < values.length; i++) {
    res.push(values[i] * k + res[i - 1] * (1 - k));
  }
  return res;
}

function fmtBarVal(v: number, sym = '$'): string {
  if (!Number.isFinite(v)) return '--';
  if (v >= 1000) return `${sym}${v.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;
  if (v >= 1) return `${sym}${v.toFixed(2)}`;
  return `${sym}${v.toFixed(4)}`;
}

export function LightweightCandleChart({
  candles,
  aiAdvice,
  theme,
  showAILevels = true,
  sourceLabel,
  fxRate = 1,
  currencySymbol = '$',
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [hoverCandle, setHoverCandle] = useState<CandlePoint | null>(null);

  const sorted = useMemo(() => {
    const uniqueMap = new Map<number, CandlePoint>();
    for (const c of candles) {
      uniqueMap.set(c.time, {
        ...c,
        open: Number((c.open * fxRate).toPrecision(6)),
        high: Number((c.high * fxRate).toPrecision(6)),
        low: Number((c.low * fxRate).toPrecision(6)),
        close: Number((c.close * fxRate).toPrecision(6)),
      });
    }
    return Array.from(uniqueMap.values()).sort((a, b) => a.time - b.time);
  }, [candles, fxRate]);

  useEffect(() => {
    setHoverCandle(null);
  }, [sorted]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || sorted.length === 0) return;

    const isDark = theme === 'dark';
    const chart = createChart(el, {
      width: el.clientWidth,
      height: 340,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: isDark ? 'rgba(215, 228, 250, 0.72)' : 'rgba(24, 38, 64, 0.74)',
        fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif',
      },
      grid: {
        vertLines: {
          color: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(20, 44, 88, 0.06)',
        },
        horzLines: {
          color: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(20, 44, 88, 0.07)',
        },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: 'rgba(242, 212, 146, 0.45)',
          labelBackgroundColor: isDark ? '#1a2d52' : '#007aff',
        },
        horzLine: {
          color: 'rgba(242, 212, 146, 0.45)',
          labelBackgroundColor: isDark ? '#1a2d52' : '#007aff',
        },
      },
      rightPriceScale: {
        borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(20, 44, 88, 0.1)',
      },
      timeScale: {
        borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(20, 44, 88, 0.1)',
        timeVisible: true,
        secondsVisible: false,
      },
    });

    const candleSeries = chart.addCandlestickSeries({
      upColor: '#30D158',
      downColor: '#FF453A',
      borderUpColor: '#30D158',
      borderDownColor: '#FF453A',
      wickUpColor: '#30D158',
      wickDownColor: '#FF453A',
    });

    const timeMap = new Map<number, CandlePoint>();
    for (const c of sorted) timeMap.set(c.time, c);

    candleSeries.setData(
      sorted.map((c) => ({
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );

    const volumeSeries = chart.addHistogramSeries({
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.78, bottom: 0 },
    });
    volumeSeries.setData(
      sorted.map((c) => ({
        time: c.time as UTCTimestamp,
        value: c.volume,
        color:
          c.close >= c.open
            ? 'rgba(48, 209, 88, 0.28)'
            : 'rgba(255, 69, 58, 0.28)',
      }))
    );

    // EMA 20 & EMA 50 overlays
    const closes = sorted.map((c) => c.close);
    const ema20 = calcEMA(closes, 20);
    const ema50 = calcEMA(closes, 50);

    const ema20Series = chart.addLineSeries({
      color: '#5AC8FA',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
    });
    ema20Series.setData(
      sorted.map((c, i) => ({ time: c.time as UTCTimestamp, value: ema20[i] }))
    );

    const ema50Series = chart.addLineSeries({
      color: '#BF5AF2',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
    });
    ema50Series.setData(
      sorted.map((c, i) => ({ time: c.time as UTCTimestamp, value: ema50[i] }))
    );

    // Overlay AI Stop-Loss & Take-Profit lines directly onto the chart
    if (showAILevels && aiAdvice) {
      candleSeries.createPriceLine({
        price: aiAdvice.tradePlan.takeProfit1 * fxRate,
        color: 'rgba(48, 209, 88, 0.85)',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'AI TP1',
      });
      candleSeries.createPriceLine({
        price: aiAdvice.tradePlan.stopLoss * fxRate,
        color: 'rgba(255, 69, 58, 0.85)',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'AI SL',
      });
    }

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || typeof param.time !== 'number') {
        setHoverCandle(null);
        return;
      }
      const found = timeMap.get(param.time);
      setHoverCandle(found ?? null);
    });

    chart.timeScale().fitContent();

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        chart.applyOptions({ width: Math.floor(entry.contentRect.width) });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [sorted, aiAdvice, theme, showAILevels, fxRate]);

  const activeBar = hoverCandle ?? sorted[sorted.length - 1];
  const barUp = activeBar ? activeBar.close >= activeBar.open : true;
  const barPct =
    activeBar && activeBar.open > 0
      ? ((activeBar.close - activeBar.open) / activeBar.open) * 100
      : 0;

  return (
    <div className="w-full">
      {activeBar && (
        <div
          className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl px-2.5 py-1.5 text-[11px] tabular-nums"
          style={{ background: 'rgba(255,255,255,0.04)' }}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <span>
              <span style={{ color: 'var(--text-tertiary)' }}>开 </span>
              <b>{fmtBarVal(activeBar.open, currencySymbol)}</b>
            </span>
            <span>
              <span style={{ color: 'var(--text-tertiary)' }}>高 </span>
              <b className="text-[#30D158]">{fmtBarVal(activeBar.high, currencySymbol)}</b>
            </span>
            <span>
              <span style={{ color: 'var(--text-tertiary)' }}>低 </span>
              <b className="text-[#FF453A]">{fmtBarVal(activeBar.low, currencySymbol)}</b>
            </span>
            <span>
              <span style={{ color: 'var(--text-tertiary)' }}>收 </span>
              <b style={{ color: barUp ? '#30D158' : '#FF453A' }}>
                {fmtBarVal(activeBar.close, currencySymbol)} ({barPct >= 0 ? '+' : ''}
                {barPct.toFixed(2)}%)
              </b>
            </span>
          </div>
          {sourceLabel && (
            <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
              K线源 · {sourceLabel}
            </span>
          )}
        </div>
      )}

      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px]">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#5AC8FA]" />
            <span style={{ color: 'var(--text-secondary)' }}>EMA 20</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#BF5AF2]" />
            <span style={{ color: 'var(--text-secondary)' }}>EMA 50</span>
          </span>
          {showAILevels && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#30D158]" />
              <span style={{ color: 'var(--text-secondary)' }}>AI 止盈 / 止损线</span>
            </span>
          )}
        </div>
        <span style={{ color: 'var(--text-tertiary)' }}>
          双指缩放 / 拖动十字星查看分时
        </span>
      </div>
      <div ref={containerRef} className="w-full h-[340px] rounded-2xl overflow-hidden" />
    </div>
  );
}
