import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Building2,
  Check,
  ExternalLink,
  Newspaper,
  Plus,
  RefreshCw,
  Sparkles,
  Star,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import type { AssetSummary } from '../types/market';
import {
  fetchWatchlistNews,
  type WatchlistNewsItem,
  type WatchlistNewsPayload,
} from '../services/api';
import { IOS_SOFT_SPRING, IOS_SPRING } from './LiquidGlass';

interface Props {
  assets: AssetSummary[];
  watchlist: string[];
  refreshKey?: number;
  onToggleWatchlist: (symbol: string) => void;
  onOpenAsset: (asset: AssetSummary) => void;
}

function verdictStyle(sentiment: WatchlistNewsItem['aiVerdict']['sentiment']) {
  switch (sentiment) {
    case 'STRONG_BULL':
      return { bg: 'rgba(110, 231, 168, 0.2)', color: 'var(--signal-bull)' };
    case 'BULL':
      return { bg: 'rgba(110, 231, 168, 0.13)', color: 'var(--signal-bull)' };
    case 'STRONG_BEAR':
      return { bg: 'rgba(255, 123, 114, 0.2)', color: 'var(--signal-bear)' };
    case 'BEAR':
      return { bg: 'rgba(255, 123, 114, 0.13)', color: 'var(--signal-bear)' };
    default:
      return { bg: 'rgba(242, 212, 146, 0.15)', color: 'var(--accent-warm)' };
  }
}

function relativeTime(iso: string): string {
  const diffMin = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const hrs = Math.round(diffMin / 60);
  if (hrs < 24) return `${hrs} 小时前`;
  return `${Math.round(hrs / 24)} 天前`;
}

export function NewsIntelView({
  assets,
  watchlist,
  refreshKey = 0,
  onToggleWatchlist,
  onOpenAsset,
}: Props) {
  const [payload, setPayload] = useState<WatchlistNewsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [filterSym, setFilterSym] = useState<string>('ALL');
  const [feedType, setFeedType] = useState<'all' | 'news' | 'sec'>('all');

  const watchlistKey = watchlist.join(',');

  const loadNews = useCallback(
    async (manual = false) => {
      if (manual) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await fetchWatchlistNews(watchlist);
        setPayload(res);
      } catch (err) {
        console.error('Failed to fetch news:', err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [watchlistKey]
  );

  useEffect(() => {
    void loadNews(refreshKey > 0);
  }, [loadNews, refreshKey]);

  const watchAssets = useMemo(
    () => assets.filter((a) => watchlist.includes(a.symbol)),
    [assets, watchlist]
  );

  const visibleItems = useMemo(() => {
    if (!payload || feedType === 'sec') return [];
    if (filterSym === 'ALL') return payload.items;
    return payload.items.filter((i) => i.symbol === filterSym);
  }, [payload, filterSym, feedType]);

  const visibleSec = useMemo(() => {
    if (!payload?.secFilings || feedType === 'news') return [];
    if (filterSym === 'ALL') return payload.secFilings;
    return payload.secFilings.filter((f) => f.symbol === filterSym);
  }, [payload, filterSym, feedType]);

  return (
    <div className="space-y-4 pb-6">
      {/* Header + Manage Watchlist Bar */}
      <div className="flex items-center justify-between gap-2 pt-2">
        <div>
          <h2 className="text-xl font-bold tracking-tight">消息面与 AI 评判</h2>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
            实时搜集自选标的新闻动态，由 AI 量化评判多空影响
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPickerOpen((v) => !v)}
            className="liquid-pill-active inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer active:scale-95 transition-transform"
          >
            <Plus className="h-3.5 w-3.5 text-[#F2D492]" />
            <span>管理自选</span>
          </button>
          <button
            type="button"
            onClick={() => void loadNews(true)}
            aria-label="刷新消息面"
            className="liquid-glass flex h-8 w-8 items-center justify-center rounded-full cursor-pointer active:scale-90 transition-transform"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Expandable Watchlist Picker Drawer */}
      <AnimatePresence>
        {pickerOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={IOS_SOFT_SPRING}
            className="overflow-hidden"
          >
            <div className="overcast-group p-4 space-y-3">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="flex items-center gap-1.5">
                  <Star className="h-3.5 w-3.5 text-[#F2D492]" />
                  选择要追踪消息面的自选标的（已选 {watchlist.length}）
                </span>
                <button
                  type="button"
                  onClick={() => setPickerOpen(false)}
                  className="text-[#F2D492] cursor-pointer"
                >
                  完成
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {assets.map((a) => {
                  const selected = watchlist.includes(a.symbol);
                  return (
                    <button
                      key={a.symbol}
                      type="button"
                      onClick={() => onToggleWatchlist(a.symbol)}
                      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium cursor-pointer transition-all"
                      style={{
                        background: selected
                          ? 'rgba(242, 212, 146, 0.2)'
                          : 'rgba(255,255,255,0.06)',
                        color: selected ? '#F2D492' : 'var(--text-secondary)',
                        border: selected
                          ? '1px solid rgba(242, 212, 146, 0.45)'
                          : '1px solid var(--hairline)',
                      }}
                    >
                      {selected && <Check className="h-3 w-3" />}
                      <span>
                        {a.zhName} {a.displaySymbol}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Active Watchlist Filter Chips */}
      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5">
        <button
          type="button"
          onClick={() => setFilterSym('ALL')}
          className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium cursor-pointer ${
            filterSym === 'ALL' ? 'liquid-pill-active' : 'overcast-pill-card'
          }`}
          style={{
            color: filterSym === 'ALL' ? 'var(--text-primary)' : 'var(--text-secondary)',
          }}
        >
          全部自选 ({watchAssets.length})
        </button>
        {watchAssets.map((a) => {
          const active = filterSym === a.symbol;
          return (
            <div
              key={a.symbol}
              className={`shrink-0 inline-flex items-center gap-1 rounded-full pl-3 pr-2 py-1.5 text-xs font-medium ${
                active ? 'liquid-pill-active' : 'overcast-pill-card'
              }`}
            >
              <button
                type="button"
                onClick={() => setFilterSym(a.symbol)}
                className="cursor-pointer"
                style={{
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                {a.zhName} {a.displaySymbol}
              </button>
              {watchlist.length > 1 && (
                <button
                  type="button"
                  aria-label={`移除 ${a.zhName}`}
                  onClick={() => {
                    if (filterSym === a.symbol) setFilterSym('ALL');
                    onToggleWatchlist(a.symbol);
                  }}
                  className="ml-0.5 rounded-full p-0.5 opacity-55 hover:opacity-100 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Watchlist AI Sentiment Overview Strip */}
      {payload && (
        <div className="grid grid-cols-3 gap-2.5 tabular-nums">
          <div className="overcast-pill-card rounded-[22px] px-3.5 py-3">
            <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
              自选综合舆情分
            </div>
            <div
              className="mt-1 text-lg font-bold"
              style={{
                color:
                  payload.summary.avgScore >= 10
                    ? 'var(--signal-bull)'
                    : payload.summary.avgScore <= -10
                      ? 'var(--signal-bear)'
                      : 'var(--accent-warm)',
              }}
            >
              {payload.summary.avgScore > 0 ? '+' : ''}
              {payload.summary.avgScore}
            </div>
          </div>

          <div className="overcast-pill-card rounded-[22px] px-3.5 py-3">
            <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
              AI 判定利好
            </div>
            <div className="mt-1 flex items-center gap-1 text-lg font-bold text-[#6EE7A8]">
              <TrendingUp className="h-4 w-4" />
              {payload.summary.bullCount} 条
            </div>
          </div>

          <div className="overcast-pill-card rounded-[22px] px-3.5 py-3">
            <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
              AI 判定利空
            </div>
            <div className="mt-1 flex items-center gap-1 text-lg font-bold text-[#FF7B72]">
              <TrendingDown className="h-4 w-4" />
              {payload.summary.bearCount} 条
            </div>
          </div>
        </div>
      )}

      {/* Feed Source Type Switcher (News vs SEC EDGAR Filings) */}
      <div className="flex items-center gap-1.5">
        {(
          [
            { id: 'all', label: '全部情报' },
            { id: 'news', label: `实时新闻 (${payload?.items.length ?? 0})` },
            {
              id: 'sec',
              label: `SEC 内部人/13F (${payload?.secFilings?.length ?? 0})`,
            },
          ] as const
        ).map((t) => {
          const active = feedType === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setFeedType(t.id)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium cursor-pointer transition-all ${
                active ? 'liquid-pill-active' : 'overcast-pill-card'
              }`}
              style={{
                color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* News Cards + SEC EDGAR Cards with AI Verdict */}
      {loading && !payload ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="overcast-pill-card h-[142px] rounded-[24px] animate-pulse"
            />
          ))}
        </div>
      ) : visibleItems.length === 0 && visibleSec.length === 0 ? (
        <div className="overcast-group py-14 text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
          <Newspaper className="mx-auto mb-2 h-6 w-6 opacity-50" />
          当前筛选下暂无情报数据，点击右上角「管理自选」添加更多标的。
        </div>
      ) : (
        <div className="space-y-3">
          {/* Official SEC EDGAR Form 4 / 10-Q / 8-K Filings Cards */}
          {visibleSec.map((sec, idx) => {
            const matchedAsset = assets.find((a) => a.symbol === sec.symbol);
            const col =
              sec.aiVerdict.sentiment === 'BULL'
                ? 'var(--signal-bull)'
                : sec.aiVerdict.sentiment === 'BEAR'
                  ? 'var(--signal-bear)'
                  : 'var(--accent-warm)';
            const bg =
              sec.aiVerdict.sentiment === 'BULL'
                ? 'rgba(110, 231, 168, 0.15)'
                : sec.aiVerdict.sentiment === 'BEAR'
                  ? 'rgba(255, 123, 114, 0.15)'
                  : 'rgba(242, 212, 146, 0.15)';
            return (
              <motion.article
                key={sec.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...IOS_SPRING, delay: Math.min(idx * 0.03, 0.15) }}
                className="overcast-group p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => matchedAsset && onOpenAsset(matchedAsset)}
                      className="shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold cursor-pointer"
                      style={{
                        background: 'rgba(169, 198, 240, 0.16)',
                        color: '#A9C6F0',
                      }}
                    >
                      <Building2 className="h-3 w-3" />
                      {sec.zhName} · {sec.symbol}
                    </button>
                    <span
                      className="text-[11px] truncate"
                      style={{ color: 'var(--text-tertiary)' }}
                    >
                      SEC EDGAR {sec.isLiveSec ? '官方' : ''} · {sec.filingDate}
                    </span>
                  </div>
                  <a
                    href={sec.url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="查看 SEC 官方申报原文"
                    className="shrink-0 opacity-60 hover:opacity-100"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>

                <h3 className="text-[14px] font-semibold leading-snug">
                  {sec.formLabel} — {sec.description}
                </h3>

                <div
                  className="rounded-2xl p-3 space-y-1.5"
                  style={{
                    background: 'rgba(255, 255, 255, 0.045)',
                    border: '1px solid var(--hairline)',
                  }}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <Sparkles className="h-3.5 w-3.5 text-[#F2D492]" />
                      <span>AI 评判</span>
                      <span
                        className="rounded-full px-2 py-0.5 font-bold"
                        style={{ background: bg, color: col }}
                      >
                        {sec.aiVerdict.label}
                      </span>
                    </div>
                    <span className="font-bold tabular-nums" style={{ color: col }}>
                      影响分 {sec.aiVerdict.score > 0 ? '+' : ''}
                      {sec.aiVerdict.score}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {sec.aiVerdict.analysis}
                  </p>
                </div>
              </motion.article>
            );
          })}
          {visibleItems.map((item, idx) => {
            const vs = verdictStyle(item.aiVerdict.sentiment);
            const matchedAsset = assets.find((a) => a.symbol === item.symbol);

            return (
              <motion.article
                key={item.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...IOS_SPRING, delay: Math.min(idx * 0.03, 0.2) }}
                className="overcast-group p-4 space-y-3"
              >
                {/* Top Meta Row */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => matchedAsset && onOpenAsset(matchedAsset)}
                      className="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold cursor-pointer transition-opacity hover:opacity-85"
                      style={{
                        background: 'rgba(242, 212, 146, 0.16)',
                        color: 'var(--accent-warm)',
                      }}
                    >
                      {item.zhName} · {item.displaySymbol}
                    </button>
                    <span
                      className="text-[11px] truncate"
                      style={{ color: 'var(--text-tertiary)' }}
                    >
                      {item.source} · {relativeTime(item.publishedAt)}
                    </span>
                  </div>

                  {item.url && item.url !== '#' && (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="查看原文"
                      className="shrink-0 opacity-60 hover:opacity-100"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>

                {/* Headline */}
                <h3 className="text-[15px] font-semibold leading-snug tracking-tight">
                  {item.title}
                </h3>

                {/* AI Verdict Frosted Inner Card */}
                <div
                  className="rounded-2xl p-3 space-y-1.5"
                  style={{
                    background: 'rgba(255, 255, 255, 0.045)',
                    border: '1px solid var(--hairline)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <Sparkles className="h-3.5 w-3.5 text-[#F2D492]" />
                      <span>AI 评判</span>
                      <span
                        className="rounded-full px-2 py-0.5 font-bold"
                        style={{ background: vs.bg, color: vs.color }}
                      >
                        {item.aiVerdict.label}
                      </span>
                      <span
                        className="rounded-full px-2 py-0.5"
                        style={{
                          background: 'rgba(255,255,255,0.08)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {item.aiVerdict.horizon}
                      </span>
                    </div>

                    <span
                      className="font-bold tabular-nums"
                      style={{ color: vs.color }}
                    >
                      影响分 {item.aiVerdict.score > 0 ? '+' : ''}
                      {item.aiVerdict.score}
                    </span>
                  </div>

                  <p
                    className="text-xs leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {item.aiVerdict.analysis}
                  </p>
                </div>
              </motion.article>
            );
          })}
        </div>
      )}
    </div>
  );
}
