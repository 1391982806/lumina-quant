import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import type { ExchangeQuote, LiquidityHeatmapData } from '../../types/market';
import { formatCompactUsd, formatPrice } from '../../utils/format';

interface Props {
  heatmap: LiquidityHeatmapData;
  exchangeQuotes: ExchangeQuote[];
  imbalance: number;
  theme: 'dark' | 'light';
}

export function LiquidityHeatmapChart({
  heatmap,
  exchangeQuotes,
  imbalance,
  theme,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || heatmap.cells.length === 0) return;

    const isDark = theme === 'dark';
    const chart = echarts.init(el);

    chart.setOption({
      animationDuration: 650,
      tooltip: {
        position: 'top',
        backgroundColor: isDark ? 'rgba(12, 22, 44, 0.92)' : 'rgba(255, 255, 255, 0.95)',
        borderColor: 'rgba(90, 200, 250, 0.35)',
        textStyle: { color: isDark ? '#F3F7FF' : '#0E1B33', fontSize: 12 },
        formatter: (params: { value: [number, number, number] }) => {
          const [tIdx, pIdx, val] = params.value;
          return `时间 ${heatmap.times[tIdx]}<br/>价位 ${formatPrice(heatmap.prices[pIdx])}<br/>流动性深度指数 <b>${val}</b>`;
        },
      },
      grid: { top: 14, right: 20, bottom: 38, left: 66 },
      xAxis: {
        type: 'category',
        data: heatmap.times,
        axisLabel: {
          color: isDark ? 'rgba(210,224,248,0.62)' : 'rgba(22,38,68,0.65)',
          fontSize: 10,
        },
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.12)' } },
      },
      yAxis: {
        type: 'category',
        data: heatmap.prices.map((p) => formatPrice(p)),
        axisLabel: {
          color: isDark ? 'rgba(210,224,248,0.68)' : 'rgba(22,38,68,0.68)',
          fontSize: 10,
        },
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.12)' } },
      },
      visualMap: {
        min: 0,
        max: 100,
        show: false,
        inRange: {
          color: isDark
            ? ['#08142b', '#0d2b57', '#1a64a3', '#38bdf8', '#c084fc', '#facc15']
            : ['#e6f0ff', '#bae0ff', '#60a5fa', '#6366f1', '#a855f7', '#f59e0b'],
        },
      },
      series: [
        {
          name: 'Liquidity Depth',
          type: 'heatmap',
          data: heatmap.cells,
          itemStyle: { borderRadius: 3 },
          emphasis: {
            itemStyle: {
              borderColor: '#ffffff',
              borderWidth: 1,
            },
          },
        },
        {
          name: 'Spot Mid',
          type: 'line',
          data: heatmap.midLine,
          smooth: 0.35,
          showSymbol: false,
          lineStyle: {
            color: '#ffffff',
            width: 2.2,
            shadowColor: 'rgba(90, 200, 250, 0.85)',
            shadowBlur: 10,
          },
        },
      ],
    });

    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.dispose();
    };
  }, [heatmap, theme]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-3">
          <span style={{ color: 'var(--text-secondary)' }}>
            盘口买卖失衡度:{' '}
            <strong
              className="tabular-nums"
              style={{
                color: imbalance >= 0 ? 'var(--signal-bull)' : 'var(--signal-bear)',
              }}
            >
              {imbalance >= 0 ? '+' : ''}
              {(imbalance * 100).toFixed(1)}%
            </strong>
          </span>
          <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--text-tertiary)' }}>
            <span className="h-2 w-6 rounded-full bg-gradient-to-r from-[#0d2b57] via-[#38bdf8] to-[#facc15]" />
            挂单密集度（亮黄 = 巨鲸流动性墙）
          </span>
        </div>
        <span style={{ color: 'var(--text-tertiary)' }}>
          Engine · Apache ECharts + CCXT
        </span>
      </div>

      <div ref={containerRef} className="w-full h-[270px] rounded-2xl overflow-hidden" />

      {/* CCXT Multi-Exchange / Multi-Venue Spread Matrix */}
      <div
        className="rounded-2xl p-3"
        style={{
          background: 'rgba(255,255,255,0.04)',
          border: '1px solid var(--glass-border)',
        }}
      >
        <div className="mb-2 flex items-center justify-between text-xs font-medium">
          <span>CCXT 多交易所实时价差矩阵</span>
          <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
            跨所套利与深度聚合
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr style={{ color: 'var(--text-tertiary)' }}>
                <th className="py-1.5 font-medium">交易所 / 路由</th>
                <th className="py-1.5 font-medium">买一 Bid</th>
                <th className="py-1.5 font-medium">卖一 Ask</th>
                <th className="py-1.5 font-medium">点差</th>
                <th className="py-1.5 font-medium text-right">24h 成交额</th>
                <th className="py-1.5 font-medium text-right">延迟</th>
              </tr>
            </thead>
            <tbody>
              {exchangeQuotes.map((q) => (
                <tr
                  key={q.exchange}
                  className="border-t"
                  style={{ borderColor: 'rgba(255,255,255,0.06)' }}
                >
                  <td className="py-1.5 font-medium flex items-center gap-1.5">
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        background:
                          q.status === 'live' ? 'var(--signal-bull)' : 'var(--accent-liquid)',
                      }}
                    />
                    {q.exchange}
                  </td>
                  <td className="py-1.5" style={{ color: 'var(--signal-bull)' }}>
                    {formatPrice(q.bid)}
                  </td>
                  <td className="py-1.5" style={{ color: 'var(--signal-bear)' }}>
                    {formatPrice(q.ask)}
                  </td>
                  <td className="py-1.5" style={{ color: 'var(--text-secondary)' }}>
                    {q.spreadBps.toFixed(2)} bps
                  </td>
                  <td className="py-1.5 text-right" style={{ color: 'var(--text-secondary)' }}>
                    {formatCompactUsd(q.volume24h)}
                  </td>
                  <td className="py-1.5 text-right" style={{ color: 'var(--text-tertiary)' }}>
                    {q.latencyMs}ms
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
