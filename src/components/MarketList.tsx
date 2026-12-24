import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowUpDown,
  ChevronRight,
  Search,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { AssetSummary } from '../types/market';
import { formatCompactUsd, formatPct, formatPrice, signalStyle } from '../utils/format';
import { IOS_SPRING, LiquidCard } from './LiquidGlass';
import { Sparkline } from './Sparkline';

interface Props {
  assets: AssetSummary[];
  categoryFilter: 'all' | 'stock' | 'crypto';
  tickFlash: Record<string, 'up' | 'down' | undefined>;
  onSelect: (asset: AssetSummary) => void;
}

type SortKey = 'aiScore' | 'change' | 'volume' | 'marketCap';

export function MarketList({
  assets,
  categoryFilter,
  tickFlash,
  onSelect,
}: Props) {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('aiScore');

  const visibleAssets = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = assets.filter((a) => {
      if (categoryFilter !== 'all' && a.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        a.displaySymbol.toLowerCase().includes(q) ||
        a.symbol.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        a.zhName.toLowerCase().includes(q) ||
        a.sector.toLowerCase().includes(q)
      );
    });

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'aiScore':
          return b.aiSignal.score - a.aiSignal.score;
        case 'change':
          return b.changePercent24h - a.changePercent24h;
        case 'volume':
          return b.volume24h - a.volume24h;
        case 'marketCap':
          return b.marketCap - a.marketCap;
      }
    });
  }, [assets, categoryFilter, query, sortBy]);

  return (
    <div className="space-y-4">
      {/* Search + Sort Glass Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="liquid-glass flex items-center gap-2.5 rounded-full px-4 py-2.5 sm:w-[340px]">
          <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--text-tertiary)' }} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索代码、名称或赛道 (如 NVDA / BTC / AI)..."
            className="w-full bg-transparent text-sm outline-none placeholder:text-[color:var(--text-tertiary)]"
            style={{ color: 'var(--text-primary)' }}
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <ArrowUpDown className="h-3.5 w-3.5 mr-1 shrink-0" style={{ color: 'var(--text-tertiary)' }} />
          {(
            [
              { id: 'aiScore', label: 'AI 综合评分' },
              { id: 'change', label: '24h 涨幅' },
              { id: 'volume', label: '成交额' },
              { id: 'marketCap', label: '总市值' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSortBy(item.id)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium cursor-pointer transition-all whitespace-nowrap ${
                sortBy === item.id ? 'liquid-pill-active' : ''
              }`}
              style={{
                color: sortBy === item.id ? 'var(--text-primary)' : 'var(--text-secondary)',
                background: sortBy === item.id ? undefined : 'rgba(255,255,255,0.05)',
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Responsive Liquid Glass Asset Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {visibleAssets.map((asset, index) => {
          const positive = asset.changePercent24h >= 0;
          const sig = signalStyle(asset.aiSignal.rating);
          const flash = tickFlash[asset.symbol];

          return (
            <motion.div
              key={asset.symbol}
              layout
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...IOS_SPRING, delay: Math.min(index * 0.03, 0.25) }}
            >
              <LiquidCard
                interactive
                onClick={() => onSelect(asset)}
                className="p-4 h-full"
              >
                <div className="flex items-start justify-between gap-3">
                  {/* Asset Identity */}
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-sm font-bold tracking-tight"
                      style={{
                        background:
                          asset.category === 'stock'
                            ? 'linear-gradient(145deg, rgba(90,200,250,0.28), rgba(64,120,255,0.16))'
                            : 'linear-gradient(145deg, rgba(191,90,242,0.28), rgba(255,159,10,0.18))',
                        border: '1px solid var(--glass-border-top)',
                        boxShadow: 'inset 0 1px 1px rgba(255,255,255,0.4)',
                      }}
                    >
                      {asset.displaySymbol.slice(0, 4)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-[15px] tracking-tight truncate">
                          {asset.zhName}
                        </span>
                        <span
                          className="rounded-md px-1.5 py-0.5 text-[10px] font-medium"
                          style={{
                            background: 'rgba(255,255,255,0.08)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {asset.displaySymbol}
                        </span>
                      </div>
                      <div
                        className="mt-0.5 flex items-center gap-1.5 text-[11px] truncate"
                        style={{ color: 'var(--text-tertiary)' }}
                      >
                        <span>{asset.category === 'stock' ? '美股' : '加密'}</span>
                        <span>·</span>
                        <span className="truncate">{asset.sector}</span>
                      </div>
                    </div>
                  </div>

                  {/* AI Signal Badge */}
                  <div
                    className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold flex items-center gap-1"
                    style={{
                      background: sig.bg,
                      color: sig.text,
                      border: `1px solid ${sig.border}`,
                      boxShadow: `0 4px 14px -4px ${sig.glow}`,
                    }}
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>{asset.aiSignal.label}</span>
                  </div>
                </div>

                {/* Middle Row: Price + Sparkline */}
                <div className="mt-4 flex items-end justify-between gap-2">
                  <div>
                    <div
                      className={`inline-block rounded-lg px-1 -ml-1 text-[23px] font-bold tracking-tight tabular-nums ${
                        flash === 'up' ? 'tick-up' : flash === 'down' ? 'tick-down' : ''
                      }`}
                    >
                      {formatPrice(asset.price)}
                    </div>
                    <div className="mt-1 flex items-center gap-2 tabular-nums">
                      <span
                        className="inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-semibold"
                        style={{
                          background: positive
                            ? 'var(--signal-bull-soft)'
                            : 'var(--signal-bear-soft)',
                          color: positive ? 'var(--signal-bull)' : 'var(--signal-bear)',
                        }}
                      >
                        {positive ? (
                          <TrendingUp className="h-3 w-3" />
                        ) : (
                          <TrendingDown className="h-3 w-3" />
                        )}
                        {formatPct(asset.changePercent24h)}
                      </span>
                      <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                        IV {asset.iv30d.toFixed(0)}%
                      </span>
                    </div>
                  </div>

                  <Sparkline data={asset.sparkline} positive={positive} />
                </div>

                {/* Bottom Quant Telemetry Bar */}
                <div
                  className="mt-3.5 flex items-center justify-between border-t pt-2.5 text-[11px] tabular-nums"
                  style={{
                    borderColor: 'var(--glass-border)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <div className="flex items-center gap-3">
                    <span>额 {formatCompactUsd(asset.volume24h)}</span>
                    {asset.category === 'stock' && asset.peRatio ? (
                      <span>PE {asset.peRatio.toFixed(1)}x</span>
                    ) : asset.fundingRate !== undefined ? (
                      <span>费率 {(asset.fundingRate * 100).toFixed(3)}%</span>
                    ) : null}
                  </div>

                  <span className="inline-flex items-center gap-0.5 font-medium text-[#5AC8FA]">
                    AI 置信 {asset.aiSignal.confidence}%
                    <ChevronRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </LiquidCard>
            </motion.div>
          );
        })}
      </div>

      {visibleAssets.length === 0 && (
        <LiquidCard className="p-10 text-center">
          <p className="text-sm font-medium">没有匹配 “{query}” 的标的</p>
          <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
            尝试清空搜索词，或切换美股 / 虚拟货币分类查看全部资产。
          </p>
        </LiquidCard>
      )}
    </div>
  );
}
