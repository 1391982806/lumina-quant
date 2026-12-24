import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Newspaper,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Star,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import type { AssetSummary, LLMConfig, NewsAIConfig } from '../types/market';
import { DEFAULT_NEWS_AI_CONFIG } from '../types/market';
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
  llmConfig: LLMConfig;
  newsAIConfig: NewsAIConfig;
  onUpdateNewsAIConfig: (patch: Partial<NewsAIConfig>) => void;
  onOpenAIConfig: () => void;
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

const HORIZON_PROMPT_PROFILES: Array<{
  id: string;
  name: string;
  desc: string;
  minRelevance: number;
  onlyHighImpact: boolean;
  focusTopics: string[];
  blockedKeywords: string[];
  systemPrompt: string;
}> = [
  {
    id: 'institutional',
    name: '硬核财报与机构',
    desc: '财报/指引/13F/评级',
    minRelevance: 72,
    onlyHighImpact: true,
    focusTopics: ['财报/指引', '机构/评级', '监管/宏观'],
    blockedKeywords: ['价格预测', 'Price Prediction', 'Top 5', 'Should You Buy', 'Meme'],
    systemPrompt:
      '你是买方机构基本面研究员。只保留财报业绩、盈利指引、华尔街目标价调整、SEC 13F/Form 4 及重大宏观监管变化，剔除所有短线情绪噪音。每条给出事件背景、估值预期差与机构主流分歧。',
  },
  {
    id: 'momentum',
    name: '短线热点与社区情绪',
    desc: 'Reddit/HN/ETF/博弈',
    minRelevance: 60,
    onlyHighImpact: false,
    focusTopics: ['ETF/资金流', '产品/合作', '链上/生态'],
    blockedKeywords: ['Price Prediction', 'Top 10', '盘点'],
    systemPrompt:
      '你是短线动量与事件驱动交易员。重点捕捉 Reddit、Hacker News 与权威媒体刚发酵的突发催化、ETF 资金流和新品发布，结合 24h 涨跌幅判断是否存在「买预期卖事实」的利好兑现风险。',
  },
  {
    id: 'crypto',
    name: '链上与加密催化',
    desc: '巨鲸/主网/解锁/ETF',
    minRelevance: 66,
    onlyHighImpact: true,
    focusTopics: ['ETF/资金流', '链上/生态', '监管/宏观'],
    blockedKeywords: ['Price Prediction', '百倍币', '暴涨10倍', 'Should You Buy'],
    systemPrompt:
      '你是资深加密量化研究员。聚焦现货 ETF 净流入、主网升级、代币解锁、交易所上币与安全漏洞、SEC 监管动向，过滤所有无根据币价预测文，指出链上与社区多空分歧。',
  },
];

export function NewsIntelView({
  assets,
  watchlist,
  refreshKey = 0,
  llmConfig,
  newsAIConfig,
  onUpdateNewsAIConfig,
  onOpenAIConfig,
  onToggleWatchlist,
  onOpenAsset,
}: Props) {
  const [payload, setPayload] = useState<WatchlistNewsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [promptPanelOpen, setPromptPanelOpen] = useState(false);
  const [draftPrompt, setDraftPrompt] = useState(newsAIConfig.systemPrompt);
  const [draftMinRel, setDraftMinRel] = useState(newsAIConfig.minRelevance);
  const [draftOnlyHigh, setDraftOnlyHigh] = useState(newsAIConfig.onlyHighImpact);
  const [draftBlocked, setDraftBlocked] = useState(newsAIConfig.blockedKeywords.join('，'));
  const [draftTopics, setDraftTopics] = useState(newsAIConfig.focusTopics.join('，'));
  const [filterSym, setFilterSym] = useState<string>('ALL');
  const [feedType, setFeedType] = useState<'all' | 'news' | 'sec'>('all');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const toggleExpand = (id: string) =>
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));

  useEffect(() => {
    setDraftPrompt(newsAIConfig.systemPrompt);
    setDraftMinRel(newsAIConfig.minRelevance);
    setDraftOnlyHigh(newsAIConfig.onlyHighImpact);
    setDraftBlocked(newsAIConfig.blockedKeywords.join('，'));
    setDraftTopics(newsAIConfig.focusTopics.join('，'));
  }, [newsAIConfig]);

  const watchlistKey = watchlist.join(',');
  const configSig = JSON.stringify({
    p: newsAIConfig.systemPrompt,
    r: newsAIConfig.minRelevance,
    h: newsAIConfig.onlyHighImpact,
    b: newsAIConfig.blockedKeywords,
    t: newsAIConfig.focusTopics,
    s: newsAIConfig.focusSymbols,
    aiOn: llmConfig.enabled && Boolean(llmConfig.apiKey),
    aiModel: llmConfig.model,
  });

  const loadNews = useCallback(
    async (manual = false) => {
      if (!manual) setLoading(true);
      try {
        const res = await fetchWatchlistNews(watchlist, newsAIConfig, llmConfig);
        setPayload(res);
      } catch (err) {
        console.error('Failed to fetch news:', err);
      } finally {
        setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [watchlistKey, configSig]
  );

  useEffect(() => {
    void loadNews(refreshKey > 0);
  }, [loadNews, refreshKey]);

  const isBoundAI = llmConfig.enabled && Boolean(llmConfig.apiKey.trim());

  const handleSavePromptConfig = () => {
    const parseTags = (raw: string) =>
      raw
        .split(/[,，、\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
    onUpdateNewsAIConfig({
      systemPrompt: draftPrompt.trim() || DEFAULT_NEWS_AI_CONFIG.systemPrompt,
      minRelevance: draftMinRel,
      onlyHighImpact: draftOnlyHigh,
      blockedKeywords: parseTags(draftBlocked),
      focusTopics: parseTags(draftTopics),
      lastUpdatedBy: 'user',
      lastActionNote: isBoundAI
        ? `已保存提示词，正交由 ${llmConfig.model} 重新筛选评判`
        : '已保存消息面筛选规则并刷新',
    });
    setPromptPanelOpen(false);
  };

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
            onClick={() => {
              setPickerOpen(false);
              setPromptPanelOpen((v) => !v);
            }}
            className="liquid-glass inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer active:scale-95 transition-transform"
            style={{
              borderColor: promptPanelOpen ? '#F2D492' : undefined,
              color: promptPanelOpen ? '#F2D492' : 'var(--text-primary)',
            }}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#F2D492]" />
            <span>AI 提示词</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPromptPanelOpen(false);
              setPickerOpen((v) => !v);
            }}
            className="liquid-pill-active inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer active:scale-95 transition-transform"
          >
            <Plus className="h-3.5 w-3.5 text-[#F2D492]" />
            <span>自选</span>
          </button>
        </div>
      </div>

      {/* Bound AI Status & Curated Filter Banner */}
      <div className="overcast-pill-card rounded-[20px] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ background: isBoundAI ? '#6EE7A8' : '#F2D492' }}
          />
          <span className="truncate" style={{ color: 'var(--text-secondary)' }}>
            {payload?.usedCustomAI
              ? `当前由你绑定的 AI（${llmConfig.model}）按提示词筛选评判`
              : isBoundAI
                ? `已绑定 ${llmConfig.model}（刷新即由你的 AI 接管评判）`
                : '当前使用内置多源强相关过滤 · 绑定你的 AI 后将自动接管评判'}
          </span>
        </div>
        {!isBoundAI ? (
          <button
            type="button"
            onClick={onOpenAIConfig}
            className="shrink-0 rounded-full px-2.5 py-0.5 font-semibold text-[#11151E] cursor-pointer"
            style={{ background: 'linear-gradient(135deg, #F5DC9F, #EAB875)' }}
          >
            去绑定 AI
          </button>
        ) : (
          <span className="shrink-0 text-[10px] text-[#6EE7A8] font-medium">
            {payload?.summary.filteredOutCount
              ? `已过滤 ${payload.summary.filteredOutCount} 条水文`
              : '强相关模式已开启'}
          </span>
        )}
      </div>

      {payload?.aiSummaryNote && (
        <div
          className="rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed flex items-start gap-2"
          style={{
            background: 'rgba(110, 231, 168, 0.1)',
            border: '1px solid rgba(110, 231, 168, 0.28)',
          }}
        >
          <Sparkles className="h-3.5 w-3.5 mt-0.5 shrink-0 text-[#6EE7A8]" />
          <div>
            <span className="font-semibold text-[#6EE7A8] mr-1.5">你的 AI 主线简报：</span>
            <span>{payload.aiSummaryNote}</span>
          </div>
        </div>
      )}

      {newsAIConfig.lastActionNote && (
        <div
          className="flex items-center justify-between gap-2 rounded-2xl px-3 py-1.5 text-[11px]"
          style={{
            background: 'rgba(242, 212, 146, 0.1)',
            border: '1px solid rgba(242, 212, 146, 0.25)',
            color: '#F2D492',
          }}
        >
          <span className="truncate">
            {newsAIConfig.lastUpdatedBy === 'ai' ? 'AI 协作已生效：' : '自定义规则：'}
            {newsAIConfig.lastActionNote}
          </span>
          {newsAIConfig.focusSymbols.length > 0 && (
            <button
              type="button"
              onClick={() =>
                onUpdateNewsAIConfig({
                  focusSymbols: [],
                  lastActionNote: '已恢复追踪全部自选标的',
                })
              }
              className="shrink-0 underline cursor-pointer"
            >
              恢复全自选
            </button>
          )}
        </div>
      )}

      {/* Editable AI Task Prompt & High-Signal Filter Drawer */}
      <AnimatePresence>
        {promptPanelOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={IOS_SOFT_SPRING}
            className="overflow-hidden"
          >
            <div className="overcast-group p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-[#F2D492]" />
                  消息面 AI 筛选与评判任务提示词
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateNewsAIConfig({
                      ...DEFAULT_NEWS_AI_CONFIG,
                      lastUpdatedBy: 'user',
                      lastActionNote: '已重置为默认高相关筛选规则',
                    });
                    setPromptPanelOpen(false);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] opacity-75 hover:opacity-100 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  恢复默认
                </button>
              </div>

              {/* Horizon v2.0 Style One-Tap Processing Profiles */}
              <div className="space-y-1.5">
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  一键切换场景模板（参考 Horizon Profiles）
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {HORIZON_PROMPT_PROFILES.map((prof) => (
                    <button
                      key={prof.id}
                      type="button"
                      onClick={() => {
                        setDraftPrompt(prof.systemPrompt);
                        setDraftMinRel(prof.minRelevance);
                        setDraftOnlyHigh(prof.onlyHighImpact);
                        setDraftTopics(prof.focusTopics.join('，'));
                        setDraftBlocked(prof.blockedKeywords.join('，'));
                      }}
                      className="rounded-xl p-2 text-left cursor-pointer transition-colors hover:bg-white/10"
                      style={{
                        background: 'rgba(255,255,255,0.05)',
                        border: '1px solid var(--hairline)',
                      }}
                    >
                      <div className="text-[11px] font-bold text-[#F2D492] truncate">
                        {prof.name}
                      </div>
                      <div
                        className="text-[9px] truncate mt-0.5"
                        style={{ color: 'var(--text-tertiary)' }}
                      >
                        {prof.desc}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                rows={4}
                value={draftPrompt}
                onChange={(e) => setDraftPrompt(e.target.value)}
                placeholder="输入给绑定 AI 的筛选与评判指令..."
                className="w-full rounded-2xl p-3 bg-white/[0.06] border border-white/15 outline-none text-xs leading-relaxed resize-none"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="rounded-xl p-2.5 bg-white/[0.04] space-y-1.5">
                  <div className="flex justify-between text-[11px]">
                    <span style={{ color: 'var(--text-secondary)' }}>最低强相关度门槛</span>
                    <span className="font-bold text-[#F2D492] tabular-nums">{draftMinRel}%</span>
                  </div>
                  <input
                    type="range"
                    min={40}
                    max={88}
                    step={2}
                    value={draftMinRel}
                    onChange={(e) => setDraftMinRel(Number(e.target.value))}
                    className="w-full accent-[#F2D492]"
                  />
                </label>

                <label className="rounded-xl p-2.5 bg-white/[0.04] flex items-center justify-between cursor-pointer">
                  <div>
                    <div className="text-[11px] font-medium">仅保留硬核催化事件</div>
                    <div className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                      自动剔除纯口水动态
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={draftOnlyHigh}
                    onChange={(e) => setDraftOnlyHigh(e.target.checked)}
                    className="h-4 w-4 accent-[#F2D492]"
                  />
                </label>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  重点关注主题（逗号分隔）
                </div>
                <input
                  type="text"
                  value={draftTopics}
                  onChange={(e) => setDraftTopics(e.target.value)}
                  placeholder="财报指引，ETF资金流，监管/SEC，主网升级"
                  className="w-full rounded-xl px-3 py-2 bg-white/[0.06] border border-white/15 outline-none text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  水文屏蔽关键词（逗号分隔）
                </div>
                <input
                  type="text"
                  value={draftBlocked}
                  onChange={(e) => setDraftBlocked(e.target.value)}
                  placeholder="价格预测，Top 5，Should You Buy"
                  className="w-full rounded-xl px-3 py-2 bg-white/[0.06] border border-white/15 outline-none text-xs"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                  提示：也可直接在底部「AI」对话里让 AI 帮你改这些规则
                </span>
                <button
                  type="button"
                  onClick={handleSavePromptConfig}
                  className="shrink-0 rounded-full px-4 py-1.5 font-semibold text-[#11151E] cursor-pointer"
                  style={{ background: 'linear-gradient(135deg, #F5DC9F, #EAB875)' }}
                >
                  保存并重新评判
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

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
                {/* Top Meta Row with Relevance Score + Source Tier + Event Type */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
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
                      className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                      style={{
                        background:
                          item.sourceTier === 'S'
                            ? 'rgba(110, 231, 168, 0.18)'
                            : item.sourceTier === 'A'
                              ? 'rgba(169, 198, 240, 0.16)'
                              : 'rgba(255, 255, 255, 0.08)',
                        color:
                          item.sourceTier === 'S'
                            ? '#6EE7A8'
                            : item.sourceTier === 'A'
                              ? '#A9C6F0'
                              : 'var(--text-secondary)',
                      }}
                    >
                      {item.sourceTier}级 · {item.eventType}
                    </span>
                    <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums bg-white/[0.06] text-[#F2D492]">
                      相关 {item.relevanceScore}%
                    </span>
                    {item.corroborationCount > 1 && (
                      <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] bg-[#6EE7A8]/12 text-[#6EE7A8]">
                        {item.corroborationCount}源共振
                      </span>
                    )}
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

                <div className="text-[11px] -mt-1" style={{ color: 'var(--text-tertiary)' }}>
                  {item.source} · {relativeTime(item.publishedAt)}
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
                    <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                      <Sparkles className="h-3.5 w-3.5 text-[#F2D492]" />
                      <span>
                        {item.isCustomAIEvaluated
                          ? `你的 AI (${item.evaluatedBy})`
                          : 'AI 评判'}
                      </span>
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
                      {item.aiVerdict.pricedInHint && (
                        <span
                          className="rounded-full px-2 py-0.5 text-[10px]"
                          style={{
                            background: 'rgba(242, 212, 146, 0.12)',
                            color: '#F2D492',
                          }}
                        >
                          {item.aiVerdict.pricedInHint}
                        </span>
                      )}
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

                  {(item.aiVerdict.background || item.aiVerdict.communityView) && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => toggleExpand(item.id)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#F2D492]/90 cursor-pointer hover:opacity-100"
                      >
                        <span>{expandedIds[item.id] ? '收起深度背景与社区观点' : '展开背景与社区观点'}</span>
                        {expandedIds[item.id] ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>

                      {expandedIds[item.id] && (
                        <div
                          className="mt-2 space-y-1.5 rounded-xl p-2.5 text-[11px] leading-relaxed"
                          style={{
                            background: 'rgba(255,255,255,0.035)',
                            border: '1px solid var(--hairline)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {item.aiVerdict.background && (
                            <div>
                              <span className="font-semibold text-[#A9C6F0]">事件背景：</span>
                              {item.aiVerdict.background}
                            </div>
                          )}
                          {item.aiVerdict.communityView && (
                            <div>
                              <span className="font-semibold text-[#6EE7A8]">社区/市场观点：</span>
                              {item.aiVerdict.communityView}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </motion.article>
            );
          })}
        </div>
      )}
    </div>
  );
}
